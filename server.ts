import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import {
  attachOptionalAuth,
  hasEnvOwnerConfigured,
  hashPassword,
  isOwnerClaimed,
  requireAuth,
  requireOwner,
  signSessionToken,
  verifyEnvOwnerAndSync,
  verifyPassword,
} from './server/auth.ts';
import { db, getSetting, initDatabase, setSetting } from './server/db.ts';
import {
  createRazorpayOrder,
  createRazorpayRefund,
  fetchRazorpayPaymentDetails,
  getRazorpayConfig,
  getRazorpayStatus,
  isValidRazorpayOrderId,
  isValidRazorpayPaymentId,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './server/razorpay.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

app.set('trust proxy', 1);

// Security headers (preserve iframe embedding compatibility for preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Strict optional origin allowlist for split frontend/backend deployments (never wildcard *)
const configuredOrigins = new Set(
  [
    process.env.APP_URL?.trim() || '',
    ...(process.env.ALLOWED_ORIGINS?.split(',') || []).map((s) => s.trim()),
  ]
    .filter(Boolean)
    .map((url) => url.replace(/\/+$/, ''))
);

app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && configuredOrigins.has(origin.replace(/\/+$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Rate limiters
const generalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait 15 minutes and try again.' },
});

const orderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many order or payment attempts. Please wait a few minutes.' },
});

const supportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many support requests submitted. Please wait before trying again.' },
});

// Razorpay Webhook MUST receive raw body BEFORE express.json()
app.post(
  '/api/webhooks/razorpay',
  express.raw({ type: 'application/json', limit: '256kb' }),
  (req: Request, res: Response) => {
    try {
      const { webhookSecret } = getRazorpayConfig();
      if (!webhookSecret) {
        res.status(503).json({
          error: 'Razorpay webhook secret is not configured on this server yet.',
        });
        return;
      }

      const signature = req.headers['x-razorpay-signature'] as string | undefined;
      const eventIdHeader = (req.headers['x-razorpay-event-id'] as string | undefined)?.trim();
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

      if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }

      const event = JSON.parse(rawBody.toString('utf8')) as {
        event?: string;
        payload?: {
          payment?: {
            entity?: {
              id?: string;
              order_id?: string;
              amount?: number;
              currency?: string;
              method?: string;
              status?: string;
            };
          };
          order?: {
            entity?: {
              id?: string;
              amount?: number;
              amount_paid?: number;
              currency?: string;
              status?: string;
            };
          };
          refund?: {
            entity?: {
              id?: string;
              payment_id?: string;
              amount?: number;
            };
          };
        };
      };

      const eventType = event.event || '';

      // Replay / duplicate delivery idempotency check via Razorpay event ID
      if (eventIdHeader && /^[A-Za-z0-9_.-]{4,120}$/.test(eventIdHeader)) {
        const existingEvent = db
          .prepare('SELECT event_id FROM webhook_events WHERE event_id = ?')
          .get(eventIdHeader);
        if (existingEvent) {
          res.status(200).json({ received: true, duplicate: true });
          return;
        }
      }

      const processEventTx = db.transaction(() => {
        if (eventIdHeader && /^[A-Za-z0-9_.-]{4,120}$/.test(eventIdHeader)) {
          db.prepare(
            'INSERT OR IGNORE INTO webhook_events (event_id, event_type) VALUES (?, ?)'
          ).run(eventIdHeader, eventType.slice(0, 80));
        }

        const markPaymentVerified = (
          orderId: string,
          paymentId: string | null,
          amountPaise: number | undefined,
          currency: string | undefined,
          method: string | null,
          nextPaymentStatus: 'authorized' | 'captured'
        ) => {
          if (!isValidRazorpayOrderId(orderId) || currency !== 'INR') return;
          if (paymentId && !isValidRazorpayPaymentId(paymentId)) return;

          const paymentRow = db
            .prepare('SELECT * FROM payments WHERE gateway_order_id = ?')
            .get(orderId) as
            | {
                id: number;
                order_id: number;
                amount_inr: number;
                status: string;
                gateway_payment_id: string | null;
              }
            | undefined;
          if (!paymentRow) return;

          // Never modify refunded payments via late payment webhooks
          if (paymentRow.status === 'refunded') return;

          // Verify exact paise match
          if (amountPaise !== paymentRow.amount_inr * 100) return;

          // Duplicate payment protection across all orders
          if (paymentId) {
            const existingByPaymentId = db
              .prepare('SELECT id FROM payments WHERE gateway_payment_id = ? AND id != ?')
              .get(paymentId, paymentRow.id);
            if (existingByPaymentId) return;
          }

          // Never downgrade a captured payment back to authorized
          const resolvedStatus =
            paymentRow.status === 'captured' ? 'captured' : nextPaymentStatus;

          db.prepare(
            `UPDATE payments
             SET gateway_payment_id = COALESCE(?, gateway_payment_id),
                 method = COALESCE(?, method),
                 status = ?,
                 verified_via = COALESCE(verified_via, 'webhook'),
                 raw_event_summary = ?,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            paymentId,
            method,
            resolvedStatus,
            JSON.stringify({ event: eventType, recorded_at: new Date().toISOString() }),
            paymentRow.id
          );

          db.prepare(
            `UPDATE orders
             SET status = CASE WHEN status IN ('pending', 'payment_pending', 'failed') THEN 'paid' ELSE status END,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(paymentRow.order_id);
        };

        if (eventType === 'payment.captured') {
          const entity = event.payload?.payment?.entity;
          if (entity?.id && entity?.order_id) {
            markPaymentVerified(
              entity.order_id,
              entity.id,
              entity.amount,
              entity.currency,
              entity.method || null,
              'captured'
            );
          }
        } else if (eventType === 'payment.authorized') {
          const entity = event.payload?.payment?.entity;
          if (entity?.id && entity?.order_id) {
            markPaymentVerified(
              entity.order_id,
              entity.id,
              entity.amount,
              entity.currency,
              entity.method || null,
              'authorized'
            );
          }
        } else if (eventType === 'order.paid') {
          const paymentEntity = event.payload?.payment?.entity;
          const orderEntity = event.payload?.order?.entity;
          const orderId = orderEntity?.id || paymentEntity?.order_id;
          if (orderId) {
            markPaymentVerified(
              orderId,
              paymentEntity?.id || null,
              paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount,
              paymentEntity?.currency || orderEntity?.currency,
              paymentEntity?.method || null,
              'captured'
            );
          }
        } else if (eventType === 'payment.failed') {
          const entity = event.payload?.payment?.entity;
          if (entity?.order_id && isValidRazorpayOrderId(entity.order_id)) {
            const paymentRow = db
              .prepare('SELECT * FROM payments WHERE gateway_order_id = ?')
              .get(entity.order_id) as { id: number; order_id: number; status: string } | undefined;
            if (
              paymentRow &&
              paymentRow.status !== 'captured' &&
              paymentRow.status !== 'refunded'
            ) {
              db.prepare(
                `UPDATE payments SET status = 'failed', raw_event_summary = ?, updated_at = datetime('now') WHERE id = ?`
              ).run(JSON.stringify({ event: eventType, recorded_at: new Date().toISOString() }), paymentRow.id);

              db.prepare(
                `UPDATE orders
                 SET status = CASE WHEN status IN ('pending', 'payment_pending') THEN 'failed' ELSE status END,
                     updated_at = datetime('now')
                 WHERE id = ?`
              ).run(paymentRow.order_id);
            }
          }
        } else if (eventType === 'refund.processed') {
          const entity = event.payload?.refund?.entity;
          if (entity?.payment_id && entity?.id && isValidRazorpayPaymentId(entity.payment_id)) {
            const paymentRow = db
              .prepare('SELECT * FROM payments WHERE gateway_payment_id = ?')
              .get(entity.payment_id) as { id: number; order_id: number; amount_inr: number } | undefined;
            if (paymentRow) {
              const refundInr = Math.round((entity.amount || 0) / 100);
              db.prepare(
                `UPDATE payments
                 SET status = 'refunded', refund_id = ?, refund_amount_inr = ?,
                     raw_event_summary = ?, updated_at = datetime('now')
                 WHERE id = ?`
              ).run(
                entity.id,
                refundInr > 0 ? refundInr : paymentRow.amount_inr,
                JSON.stringify({ event: eventType, recorded_at: new Date().toISOString() }),
                paymentRow.id
              );

              db.prepare(
                `UPDATE orders SET status = 'refunded', updated_at = datetime('now') WHERE id = ?`
              ).run(paymentRow.order_id);
            }
          }
        }
      });

      processEventTx();
      res.status(200).json({ received: true });
    } catch (err) {
      console.error('Webhook processing error:', err);
      res.status(400).json({ error: 'Invalid webhook payload.' });
    }
  }
);

app.use(express.json({ limit: '1mb' }));
app.use('/api', generalApiLimiter);

// Safe serving of uploaded game banners with strict path confinement
app.get('/uploads/:filename', (req: Request, res: Response) => {
  const filename = req.params.filename;
  if (!/^(logo-)?[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i.test(filename)) {
    res.status(400).json({ error: 'Invalid file name.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'File not found.' });
    return;
  }
  res.sendFile(resolved);
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024 }, // 3MB max
});

function detectImageExtension(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function generateOrderNumber(): string {
  const now = new Date();
  const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `SNG-${datePart}-${randPart}`;
}

function generateTicketNumber(): string {
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `TKT-${randPart}`;
}

function maskPlayerId(playerId: string): string {
  const clean = playerId.trim();
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 2)}${'•'.repeat(Math.min(5, clean.length - 4))}${clean.slice(-2)}`;
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/images/') || url.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getPublicSettings() {
  const rzp = getRazorpayStatus();
  let methods: string[] = ['UPI', 'Cards', 'Net Banking', 'Wallets'];
  try {
    const parsed = JSON.parse(getSetting('enabled_payment_methods', '[]'));
    if (Array.isArray(parsed) && parsed.length > 0) methods = parsed;
  } catch {
    // keep defaults
  }

  return {
    store_name: getSetting('store_name', 'SENGRA TOP-UP'),
    whatsapp_number: getSetting('whatsapp_number', '919800000000'),
    whatsapp_message: getSetting(
      'whatsapp_message',
      'Hello SENGRA TOP-UP Support, I need assistance with my order.'
    ),
    support_email: getSetting('support_email', 'support@sengratopup.in'),
    fulfillment_notice: getSetting(
      'fulfillment_notice',
      'Orders are verified via Razorpay and fulfilled manually by our team.'
    ),
    announcement_text: getSetting('announcement_text', ''),
    enabled_payment_methods: methods,
    razorpay_configured: rzp.configured,
    razorpay_mode: rzp.mode,
    webhook_configured: rzp.webhookConfigured,
    owner_claimed: isOwnerClaimed(),
  };
}

function evaluateDiscount(code: string, productPriceInr: number, gameId: number) {
  const normalized = code.trim().toUpperCase();
  const discount = db
    .prepare('SELECT * FROM discounts WHERE code = ? AND is_active = 1')
    .get(normalized) as
    | {
        id: number;
        code: string;
        description: string;
        discount_type: 'percent' | 'flat';
        discount_value: number;
        min_order_inr: number;
        max_discount_inr: number | null;
        game_id: number | null;
        usage_limit: number | null;
        used_count: number;
        expires_at: string | null;
      }
    | undefined;

  if (!discount) {
    return { valid: false as const, error: 'Promo code is invalid or no longer active.' };
  }
  if (discount.expires_at && new Date(discount.expires_at).getTime() < Date.now()) {
    return { valid: false as const, error: 'This promo code has expired.' };
  }
  if (discount.usage_limit !== null && discount.used_count >= discount.usage_limit) {
    return { valid: false as const, error: 'This promo code has reached its usage limit.' };
  }
  if (discount.game_id !== null && discount.game_id !== gameId) {
    return { valid: false as const, error: 'This promo code is not valid for the selected game.' };
  }
  if (productPriceInr < discount.min_order_inr) {
    return {
      valid: false as const,
      error: `Minimum order value of ₹${discount.min_order_inr} is required for code ${discount.code}.`,
    };
  }

  let amount = 0;
  if (discount.discount_type === 'percent') {
    amount = Math.floor((productPriceInr * discount.discount_value) / 100);
    if (discount.max_discount_inr !== null) {
      amount = Math.min(amount, discount.max_discount_inr);
    }
  } else {
    amount = discount.discount_value;
  }

  amount = Math.max(0, Math.min(amount, productPriceInr - 1));
  return {
    valid: true as const,
    discount,
    discountAmountInr: amount,
    finalTotalInr: productPriceInr - amount,
  };
}

// ============================================================================
// PUBLIC STOREFRONT ROUTES
// ============================================================================

app.get('/api/bootstrap', (_req, res) => {
  const games = db
    .prepare(
      `SELECT g.*,
        (SELECT COUNT(*) FROM products p WHERE p.game_id = g.id AND p.is_active = 1) AS product_count,
        (SELECT MIN(p.price_inr) FROM products p WHERE p.game_id = g.id AND p.is_active = 1) AS min_price_inr
       FROM games g
       WHERE g.is_active = 1
       ORDER BY g.sort_order ASC, g.id ASC`
    )
    .all();

  const popularProducts = db
    .prepare(
      `SELECT p.*, g.name AS game_name, g.slug AS game_slug, g.currency_name
       FROM products p
       JOIN games g ON g.id = p.game_id
       WHERE p.is_active = 1 AND g.is_active = 1 AND p.is_popular = 1
       ORDER BY p.sort_order ASC, p.price_inr ASC
       LIMIT 8`
    )
    .all();

  const discounts = db
    .prepare(
      `SELECT d.*, g.name AS game_name
       FROM discounts d
       LEFT JOIN games g ON g.id = d.game_id
       WHERE d.is_active = 1
         AND (d.expires_at IS NULL OR d.expires_at > datetime('now'))
         AND (d.usage_limit IS NULL OR d.used_count < d.usage_limit)
       ORDER BY d.id DESC
       LIMIT 6`
    )
    .all();

  const recentRaw = db
    .prepare(
      `SELECT order_number, game_name, product_name, total_inr, status, player_id, created_at
       FROM orders
       ORDER BY id DESC
       LIMIT 8`
    )
    .all() as Array<{
    order_number: string;
    game_name: string;
    product_name: string;
    total_inr: number;
    status: string;
    player_id: string;
    created_at: string;
  }>;

  const recentOrders = recentRaw.map((o) => ({
    order_number: o.order_number,
    game_name: o.game_name,
    product_name: o.product_name,
    total_inr: o.total_inr,
    status: o.status,
    masked_player_id: maskPlayerId(o.player_id),
    created_at: o.created_at,
  }));

  const reviews = db
    .prepare('SELECT * FROM reviews ORDER BY id DESC LIMIT 6')
    .all();

  res.json({
    games,
    popular_products: popularProducts,
    discounts,
    recent_orders: recentOrders,
    reviews,
    settings: getPublicSettings(),
  });
});

app.get('/api/games', (_req, res) => {
  const games = db
    .prepare(
      `SELECT g.*,
        (SELECT COUNT(*) FROM products p WHERE p.game_id = g.id AND p.is_active = 1) AS product_count,
        (SELECT MIN(p.price_inr) FROM products p WHERE p.game_id = g.id AND p.is_active = 1) AS min_price_inr
       FROM games g
       WHERE g.is_active = 1
       ORDER BY g.sort_order ASC, g.id ASC`
    )
    .all();
  res.json({ games });
});

app.get('/api/games/:slug', (req, res) => {
  const slug = req.params.slug;
  const game = db
    .prepare('SELECT * FROM games WHERE slug = ? AND is_active = 1')
    .get(slug) as Record<string, unknown> | undefined;

  if (!game) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }

  const products = db
    .prepare(
      'SELECT * FROM products WHERE game_id = ? AND is_active = 1 ORDER BY sort_order ASC, price_inr ASC'
    )
    .all(game.id);

  res.json({ game: { ...game, products } });
});

const validateDiscountSchema = z.object({
  code: z.string().trim().min(2).max(40),
  product_id: z.number().int().positive(),
});

app.post('/api/discounts/validate', (req, res) => {
  const parsed = validateDiscountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid promo code and product.' });
    return;
  }

  const product = db
    .prepare('SELECT id, game_id, price_inr FROM products WHERE id = ? AND is_active = 1')
    .get(parsed.data.product_id) as { id: number; game_id: number; price_inr: number } | undefined;

  if (!product) {
    res.status(404).json({ error: 'Selected package is unavailable.' });
    return;
  }

  const result = evaluateDiscount(parsed.data.code, product.price_inr, product.game_id);
  if (!result.valid) {
    res.status(400).json({ error: result.error });
    return;
  }

  res.json({
    code: result.discount.code,
    description: result.discount.description,
    discount_amount_inr: result.discountAmountInr,
    final_total_inr: result.finalTotalInr,
  });
});

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

app.get('/api/auth/owner-status', (_req, res) => {
  res.json({
    owner_claimed: isOwnerClaimed(),
    env_managed: hasEnvOwnerConfigured(),
  });
});

const claimOwnerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8, 'Owner password must be at least 8 characters.').max(128),
});

app.post('/api/auth/claim-owner', authLimiter, async (req, res) => {
  if (isOwnerClaimed()) {
    res.status(403).json({
      error: 'Owner account has already been configured. Please sign in with your owner credentials.',
    });
    return;
  }

  const parsed = claimOwnerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid owner setup details.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existingEmail) {
    res.status(409).json({ error: 'An account with this email already exists. Use a dedicated owner email.' });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);

  const claimTx = db.transaction(() => {
    const ownerCount = (
      db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'owner'").get() as {
        count: number;
      }
    ).count;
    if (ownerCount > 0) {
      throw new Error('ALREADY_CLAIMED');
    }

    const result = db
      .prepare(
        `INSERT INTO users (name, email, phone, password_hash, role)
         VALUES (?, ?, NULL, ?, 'owner')`
      )
      .run(parsed.data.name, email, passwordHash);

    return db
      .prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?')
      .get(result.lastInsertRowid) as {
      id: number;
      name: string;
      email: string;
      phone: string | null;
      role: 'owner';
      created_at: string;
    };
  });

  try {
    const user = claimTx();
    const token = signSessionToken({ id: user.id, role: user.role });
    res.status(201).json({ token, user });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
      res.status(403).json({ error: 'Owner account was already claimed.' });
      return;
    }
    res.status(500).json({ error: 'Failed to set up owner account.' });
  }
});

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

app.post('/api/auth/signup', authLimiter, async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup input.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const inserted = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES (?, ?, ?, ?, 'customer')`
    )
    .run(parsed.data.name, email, parsed.data.phone || null, passwordHash);

  const user = db
    .prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?')
    .get(inserted.lastInsertRowid) as {
    id: number;
    name: string;
    email: string;
    phone: string | null;
    role: 'customer';
    created_at: string;
  };

  const token = signSessionToken({ id: user.id, role: user.role });
  res.status(201).json({ token, user });
});

const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(1).max(128),
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email and password.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();

  // Check server-configured env owner override first
  const envOwner = await verifyEnvOwnerAndSync(email, parsed.data.password);
  if (envOwner) {
    const token = signSessionToken({ id: envOwner.id, role: envOwner.role });
    res.json({ token, user: envOwner });
    return;
  }

  const row = db
    .prepare('SELECT id, name, email, phone, role, password_hash, created_at FROM users WHERE email = ?')
    .get(email) as
    | {
        id: number;
        name: string;
        email: string;
        phone: string | null;
        role: 'customer' | 'owner';
        password_hash: string;
        created_at: string;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const valid = await verifyPassword(parsed.data.password, row.password_hash);
  if (!valid) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    created_at: row.created_at,
  };
  const token = signSessionToken({ id: user.id, role: user.role });
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

const forgotSchema = z.object({
  email: z.string().trim().email().max(120),
});

app.post('/api/auth/forgot-password', authLimiter, (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: number }
    | undefined;

  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES (?, ?, ?)`
    ).run(user.id, tokenHash, expiresAt);
  }

  // Never reveal whether an email exists and never expose reset tokens in HTTP response
  res.json({
    message:
      'If an account matches that email address, a secure 30-minute reset token has been generated. Configure your outbound SMTP provider in production to deliver reset links automatically, or contact store support for verified manual recovery.',
  });
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16).max(128),
  new_password: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

app.post('/api/auth/reset-password', authLimiter, async (req, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request.' });
    return;
  }

  const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');
  const row = db
    .prepare(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?`
    )
    .get(tokenHash) as
    | { id: number; user_id: number; expires_at: string; used_at: string | null }
    | undefined;

  if (!row || row.used_at || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    return;
  }

  const newHash = await hashPassword(parsed.data.new_password);
  const updateTx = db.transaction(() => {
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
      newHash,
      row.user_id
    );
    db.prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?").run(
      row.id
    );
  });
  updateTx();

  res.json({ message: 'Your password has been updated. You may now sign in.' });
});

// ============================================================================
// AUTHENTICATED USER ACCOUNT ROUTES
// ============================================================================

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().max(20).optional().or(z.literal('')),
});

app.patch('/api/account/profile', requireAuth, (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
    return;
  }

  db.prepare(
    "UPDATE users SET name = ?, phone = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(parsed.data.name, parsed.data.phone || null, req.user!.id);

  const user = db
    .prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?')
    .get(req.user!.id);

  res.json({ user });
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

app.post('/api/account/password', requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    return;
  }

  const row = db
    .prepare('SELECT password_hash FROM users WHERE id = ?')
    .get(req.user!.id) as { password_hash: string };

  const valid = await verifyPassword(parsed.data.current_password, row.password_hash);
  if (!valid) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }

  const newHash = await hashPassword(parsed.data.new_password);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(
    newHash,
    req.user!.id
  );
  res.json({ message: 'Password updated successfully.' });
});

app.get('/api/account/orders', requireAuth, (req, res) => {
  const orders = db
    .prepare(
      `SELECT o.*, g.slug AS game_slug
       FROM orders o
       LEFT JOIN games g ON g.id = o.game_id
       WHERE o.user_id = ?
       ORDER BY o.id DESC`
    )
    .all(req.user!.id) as Array<Record<string, unknown>>;

  const getPayment = db.prepare(
    `SELECT id, order_id, gateway, gateway_order_id, gateway_payment_id, method,
            amount_inr, currency, status, verified_via, refund_id, refund_amount_inr,
            refund_reason, created_at, updated_at
     FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1`
  );

  const enriched = orders.map((o) => ({
    ...o,
    payment: getPayment.get(o.id) ?? null,
  }));

  res.json({ orders: enriched });
});

app.get('/api/account/player-ids', requireAuth, (req, res) => {
  const saved = db
    .prepare(
      `SELECT sp.*, g.name AS game_name, g.slug AS game_slug
       FROM saved_player_ids sp
       JOIN games g ON g.id = sp.game_id
       WHERE sp.user_id = ?
       ORDER BY sp.id DESC`
    )
    .all(req.user!.id);

  res.json({ player_ids: saved });
});

const savedPlayerIdSchema = z.object({
  game_id: z.number().int().positive(),
  label: z.string().trim().min(1).max(60),
  player_id: z.string().trim().min(3).max(64),
  server_zone: z.string().trim().max(32).optional().or(z.literal('')),
});

app.post('/api/account/player-ids', requireAuth, (req, res) => {
  const parsed = savedPlayerIdSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Player ID entry.' });
    return;
  }

  const game = db.prepare('SELECT id FROM games WHERE id = ? AND is_active = 1').get(parsed.data.game_id);
  if (!game) {
    res.status(404).json({ error: 'Selected game does not exist.' });
    return;
  }

  const inserted = db
    .prepare(
      `INSERT INTO saved_player_ids (user_id, game_id, label, player_id, server_zone)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      req.user!.id,
      parsed.data.game_id,
      parsed.data.label,
      parsed.data.player_id,
      parsed.data.server_zone || null
    );

  const record = db
    .prepare(
      `SELECT sp.*, g.name AS game_name, g.slug AS game_slug
       FROM saved_player_ids sp
       JOIN games g ON g.id = sp.game_id
       WHERE sp.id = ?`
    )
    .get(inserted.lastInsertRowid);

  res.status(201).json({ player_id: record });
});

app.delete('/api/account/player-ids/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ID.' });
    return;
  }
  const result = db
    .prepare('DELETE FROM saved_player_ids WHERE id = ? AND user_id = ?')
    .run(id, req.user!.id);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Saved Player ID not found.' });
    return;
  }
  res.json({ deleted: true });
});

app.get('/api/account/tickets', requireAuth, (req, res) => {
  const tickets = db
    .prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY id DESC')
    .all(req.user!.id);
  res.json({ tickets });
});

// ============================================================================
// ORDER & PAYMENT WORKFLOW ROUTES
// ============================================================================

const createOrderSchema = z.object({
  game_id: z.number().int().positive(),
  product_id: z.number().int().positive(),
  player_id: z.string().trim().min(3, 'Enter a valid Player ID / Username.').max(64),
  server_zone: z.string().trim().max(32).optional().or(z.literal('')),
  customer_name: z.string().trim().min(2, 'Enter your name.').max(80),
  customer_email: z.string().trim().email('Enter a valid email address.').max(120),
  customer_phone: z.string().trim().max(20).optional().or(z.literal('')),
  discount_code: z.string().trim().max(40).optional().or(z.literal('')),
  idempotency_key: z.string().trim().min(8).max(80).optional(),
});

app.post('/api/orders', orderLimiter, attachOptionalAuth, (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid order details.' });
    return;
  }

  const data = parsed.data;

  // Duplicate order submission protection via idempotency_key
  if (data.idempotency_key) {
    const existingOrder = db
      .prepare('SELECT * FROM orders WHERE idempotency_key = ?')
      .get(data.idempotency_key) as Record<string, unknown> | undefined;
    if (existingOrder) {
      res.status(200).json({ order: existingOrder, duplicate_prevented: true });
      return;
    }
  }

  const game = db
    .prepare('SELECT * FROM games WHERE id = ? AND is_active = 1')
    .get(data.game_id) as
    | {
        id: number;
        name: string;
        slug: string;
        requires_server_id: number;
      }
    | undefined;

  if (!game) {
    res.status(404).json({ error: 'Selected game is not available.' });
    return;
  }

  if (game.requires_server_id && (!data.server_zone || data.server_zone.trim().length < 1)) {
    res.status(400).json({ error: 'Server / Zone ID is required for this game.' });
    return;
  }

  const product = db
    .prepare('SELECT * FROM products WHERE id = ? AND game_id = ? AND is_active = 1')
    .get(data.product_id, data.game_id) as
    | {
        id: number;
        name: string;
        currency_amount: number;
        bonus_amount: number;
        price_inr: number;
      }
    | undefined;

  if (!product) {
    res.status(404).json({ error: 'Selected top-up package is not available.' });
    return;
  }

  let discountCode: string | null = null;
  let discountAmountInr = 0;
  let discountIdToIncrement: number | null = null;

  if (data.discount_code && data.discount_code.trim().length > 0) {
    const evalResult = evaluateDiscount(data.discount_code, product.price_inr, game.id);
    if (!evalResult.valid) {
      res.status(400).json({ error: evalResult.error });
      return;
    }
    discountCode = evalResult.discount.code;
    discountAmountInr = evalResult.discountAmountInr;
    discountIdToIncrement = evalResult.discount.id;
  }

  const totalInr = Math.max(1, product.price_inr - discountAmountInr);
  const orderNumber = generateOrderNumber();

  const createTx = db.transaction(() => {
    const inserted = db
      .prepare(
        `INSERT INTO orders (
          order_number, user_id, game_id, product_id, game_name, product_name,
          currency_amount, player_id, server_zone, customer_name, customer_email,
          customer_phone, subtotal_inr, discount_code, discount_amount_inr,
          total_inr, status, fulfillment_mode, idempotency_key
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'manual', ?)`
      )
      .run(
        orderNumber,
        req.user?.id ?? null,
        game.id,
        product.id,
        game.name,
        product.name,
        product.currency_amount + product.bonus_amount,
        data.player_id,
        data.server_zone || null,
        data.customer_name,
        data.customer_email.toLowerCase(),
        data.customer_phone || null,
        product.price_inr,
        discountCode,
        discountAmountInr,
        totalInr,
        data.idempotency_key || null
      );

    if (discountIdToIncrement) {
      db.prepare('UPDATE discounts SET used_count = used_count + 1 WHERE id = ?').run(
        discountIdToIncrement
      );
    }

    return db
      .prepare('SELECT * FROM orders WHERE id = ?')
      .get(inserted.lastInsertRowid) as Record<string, unknown>;
  });

  const order = createTx();
  res.status(201).json({
    order,
    razorpay: getRazorpayStatus(),
  });
});

// Public / authenticated order tracking (requires order_number + matching email or player_id unless owner/order owner)
app.get('/api/orders/track', attachOptionalAuth, (req, res) => {
  const orderNumber = String(req.query.order_number || '').trim().toUpperCase();
  const verification = String(req.query.verification || '').trim();

  if (!orderNumber) {
    res.status(400).json({ error: 'Order number is required.' });
    return;
  }

  const order = db
    .prepare(
      `SELECT o.*, g.slug AS game_slug
       FROM orders o
       LEFT JOIN games g ON g.id = o.game_id
       WHERE o.order_number = ?`
    )
    .get(orderNumber) as
    | {
        id: number;
        user_id: number | null;
        customer_email: string;
        player_id: string;
        [key: string]: unknown;
      }
    | undefined;

  if (!order) {
    res.status(404).json({ error: 'No order found matching that Order ID.' });
    return;
  }

  const isOwnerUser = req.user?.role === 'owner';
  const isOrderOwner = req.user && order.user_id === req.user.id;
  const matchesEmail =
    verification.length > 0 &&
    order.customer_email.toLowerCase() === verification.toLowerCase();
  const matchesPlayerId =
    verification.length > 0 && order.player_id.toLowerCase() === verification.toLowerCase();

  if (!isOwnerUser && !isOrderOwner && !matchesEmail && !matchesPlayerId) {
    res.status(403).json({
      error:
        'Please enter the Email address or Player ID used for this order to view full tracking details.',
    });
    return;
  }

  const payment = db
    .prepare(
      `SELECT id, order_id, gateway, gateway_order_id, gateway_payment_id, method,
              amount_inr, currency, status, verified_via, refund_id, refund_amount_inr,
              refund_reason, created_at, updated_at
       FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1`
    )
    .get(order.id);

  res.json({
    order: {
      ...order,
      payment: payment ?? null,
    },
    razorpay: getRazorpayStatus(),
  });
});

// Public non-secret Razorpay readiness status (never exposes secret keys)
app.get('/api/payments/razorpay/status', (_req, res) => {
  const status = getRazorpayStatus();
  res.json({
    configured: status.configured,
    mode: status.mode,
    webhook_configured: status.webhookConfigured,
    key_id_public: status.keyIdPublic,
    webhook_path: '/api/webhooks/razorpay',
  });
});

// Create Razorpay gateway order for an existing unpaid order
const createRazorpayPaymentSchema = z.object({
  order_number: z.string().trim().min(5).max(40),
  customer_email: z.string().trim().email().max(120),
});

app.post('/api/payments/razorpay/create-order', orderLimiter, attachOptionalAuth, async (req, res) => {
  const parsed = createRazorpayPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid order number and customer email are required.' });
    return;
  }

  const rzpStatus = getRazorpayStatus();
  if (!rzpStatus.configured || !rzpStatus.keyIdPublic) {
    res.status(503).json({
      error:
        'Razorpay payment gateway is not configured on this server yet. Configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment variables to accept live or test payments.',
      gateway_configured: false,
    });
    return;
  }

  const order = db
    .prepare('SELECT * FROM orders WHERE order_number = ?')
    .get(parsed.data.order_number.toUpperCase()) as
    | {
        id: number;
        order_number: string;
        user_id: number | null;
        customer_name: string;
        customer_email: string;
        customer_phone: string | null;
        game_name: string;
        product_name: string;
        total_inr: number;
        status: string;
      }
    | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const emailMatches =
    order.customer_email.toLowerCase() === parsed.data.customer_email.toLowerCase();
  const userMatches = req.user && order.user_id === req.user.id;
  if (!emailMatches && !userMatches && req.user?.role !== 'owner') {
    res.status(403).json({ error: 'You are not authorized to initiate payment for this order.' });
    return;
  }

  // Duplicate payment protection
  if (['paid', 'processing', 'completed'].includes(order.status)) {
    res.status(409).json({ error: 'This order has already been paid.' });
    return;
  }
  if (order.status === 'refunded') {
    res.status(400).json({ error: 'This order has been refunded and cannot be paid.' });
    return;
  }

  // Reuse an existing created Razorpay order if amount still matches
  const existingPayment = db
    .prepare(
      `SELECT * FROM payments
       WHERE order_id = ? AND gateway = 'razorpay' AND status = 'created' AND amount_inr = ?
       ORDER BY id DESC LIMIT 1`
    )
    .get(order.id, order.total_inr) as
    | { gateway_order_id: string; amount_inr: number }
    | undefined;

  if (existingPayment?.gateway_order_id) {
    db.prepare(
      "UPDATE orders SET status = 'payment_pending', updated_at = datetime('now') WHERE id = ? AND status = 'pending'"
    ).run(order.id);
    res.json({
      key_id: rzpStatus.keyIdPublic,
      razorpay_order_id: existingPayment.gateway_order_id,
      amount_paise: existingPayment.amount_inr * 100,
      currency: 'INR',
      order_number: order.order_number,
      prefill: {
        name: order.customer_name,
        email: order.customer_email,
        contact: order.customer_phone || undefined,
      },
    });
    return;
  }

  try {
    const rzpOrder = await createRazorpayOrder({
      amountInr: order.total_inr,
      receipt: order.order_number,
      notes: {
        order_number: order.order_number,
        game: order.game_name,
        package: order.product_name,
      },
    });

    const saveTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO payments (order_id, gateway, gateway_order_id, amount_inr, currency, status)
         VALUES (?, 'razorpay', ?, ?, 'INR', 'created')`
      ).run(order.id, rzpOrder.id, order.total_inr);

      db.prepare(
        "UPDATE orders SET status = 'payment_pending', updated_at = datetime('now') WHERE id = ?"
      ).run(order.id);
    });
    saveTx();

    res.json({
      key_id: rzpStatus.keyIdPublic,
      razorpay_order_id: rzpOrder.id,
      amount_paise: rzpOrder.amount,
      currency: rzpOrder.currency,
      order_number: order.order_number,
      prefill: {
        name: order.customer_name,
        email: order.customer_email,
        contact: order.customer_phone || undefined,
      },
    });
  } catch (err) {
    console.error('Razorpay order error:', err);
    res.status(502).json({
      error: 'Unable to reach Razorpay payment gateway right now. Please try again in a moment.',
    });
  }
});

// Server-side Razorpay payment verification (NEVER trusts client-only success)
const verifyRazorpaySchema = z.object({
  order_number: z.string().trim().min(5).max(40),
  razorpay_order_id: z
    .string()
    .trim()
    .regex(/^order_[A-Za-z0-9]+$/, 'Invalid Razorpay order ID format.'),
  razorpay_payment_id: z
    .string()
    .trim()
    .regex(/^pay_[A-Za-z0-9]+$/, 'Invalid Razorpay payment ID format.'),
  razorpay_signature: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/i, 'Invalid Razorpay signature format.'),
});

app.post('/api/payments/razorpay/verify', orderLimiter, async (req, res) => {
  const parsed = verifyRazorpaySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Missing required payment verification parameters.',
    });
    return;
  }

  const { order_number, razorpay_order_id, razorpay_payment_id, razorpay_signature } = parsed.data;

  // 1. Cryptographic HMAC-SHA256 signature verification
  const signatureValid = verifyRazorpayPaymentSignature({
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature,
  });

  if (!signatureValid) {
    res.status(400).json({ error: 'Payment signature verification failed. Order was NOT marked as paid.' });
    return;
  }

  // 2. Locate local order & payment record
  const order = db
    .prepare('SELECT * FROM orders WHERE order_number = ?')
    .get(order_number.toUpperCase()) as { id: number; total_inr: number; status: string } | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const paymentRow = db
    .prepare('SELECT * FROM payments WHERE order_id = ? AND gateway_order_id = ?')
    .get(order.id, razorpay_order_id) as
    | { id: number; amount_inr: number; status: string; gateway_payment_id: string | null }
    | undefined;

  if (!paymentRow) {
    res.status(400).json({ error: 'Payment record does not match the specified order.' });
    return;
  }

  if (paymentRow.status === 'refunded' || order.status === 'refunded') {
    res.status(409).json({ error: 'This order has already been refunded.' });
    return;
  }

  // Idempotent return if this exact payment was already verified & captured
  const selectVerifiedOrder = () =>
    db
      .prepare(
        `SELECT id, order_number, game_id, product_id, game_name, product_name,
                currency_amount, player_id, server_zone, customer_email,
                subtotal_inr, discount_code, discount_amount_inr, total_inr,
                status, fulfillment_mode, fulfillment_note, created_at, updated_at
         FROM orders WHERE id = ?`
      )
      .get(order.id);

  if (paymentRow.status === 'captured' && paymentRow.gateway_payment_id === razorpay_payment_id) {
    res.json({
      verified: true,
      order: selectVerifiedOrder(),
      message: 'Payment already verified with Razorpay. Your order is queued for manual fulfillment.',
    });
    return;
  }

  // 3. Duplicate payment ID protection across all orders
  const duplicatePayment = db
    .prepare('SELECT id FROM payments WHERE gateway_payment_id = ? AND id != ?')
    .get(razorpay_payment_id, paymentRow.id);

  if (duplicatePayment) {
    res.status(409).json({ error: 'This payment reference has already been used for another order.' });
    return;
  }

  // 4. Direct server-to-server verification against Razorpay Payments API
  try {
    const rzpPayment = await fetchRazorpayPaymentDetails(razorpay_payment_id);
    if (
      rzpPayment.order_id !== razorpay_order_id ||
      rzpPayment.currency !== 'INR' ||
      rzpPayment.amount !== paymentRow.amount_inr * 100 ||
      (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized')
    ) {
      res.status(400).json({
        error: 'Gateway verification mismatch (amount, currency, or capture state did not match).',
      });
      return;
    }

    const finalizeTx = db.transaction(() => {
      const nextStatus =
        paymentRow.status === 'captured'
          ? 'captured'
          : rzpPayment.status === 'captured'
            ? 'captured'
            : 'authorized';

      db.prepare(
        `UPDATE payments
         SET gateway_payment_id = ?, gateway_signature = ?, method = ?,
             status = ?, verified_via = 'signature', updated_at = datetime('now')
         WHERE id = ? AND status != 'refunded'`
      ).run(
        razorpay_payment_id,
        razorpay_signature,
        rzpPayment.method || null,
        nextStatus,
        paymentRow.id
      );

      db.prepare(
        `UPDATE orders
         SET status = CASE WHEN status IN ('pending', 'payment_pending', 'failed') THEN 'paid' ELSE status END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(order.id);
    });
    finalizeTx();

    res.json({
      verified: true,
      order: selectVerifiedOrder(),
      message: 'Payment verified with Razorpay. Your order is now queued for manual fulfillment.',
    });
  } catch (err) {
    console.error('Razorpay server verification error:', err);
    res.status(502).json({
      error: 'Unable to confirm capture status with Razorpay. If debited, our webhook will update your order automatically.',
    });
  }
});

// ============================================================================
// CUSTOMER SUPPORT TICKETS
// ============================================================================

const createTicketSchema = z.object({
  order_number: z.string().trim().max(40).optional().or(z.literal('')),
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  category: z.enum(['Order Issue', 'Payment Inquiry', 'Wrong Player ID', 'Refund Request', 'General Support']),
  subject: z.string().trim().min(4).max(140),
  message: z.string().trim().min(10).max(2000),
});

app.post('/api/support/tickets', supportLimiter, attachOptionalAuth, (req, res) => {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required support fields.' });
    return;
  }

  const ticketNumber = generateTicketNumber();
  const inserted = db
    .prepare(
      `INSERT INTO support_tickets (
        ticket_number, user_id, order_number, name, email, category, subject, message, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')`
    )
    .run(
      ticketNumber,
      req.user?.id ?? null,
      parsed.data.order_number ? parsed.data.order_number.toUpperCase() : null,
      parsed.data.name,
      parsed.data.email.toLowerCase(),
      parsed.data.category,
      parsed.data.subject,
      parsed.data.message
    );

  const ticket = db
    .prepare('SELECT * FROM support_tickets WHERE id = ?')
    .get(inserted.lastInsertRowid);

  res.status(201).json({ ticket });
});

// ============================================================================
// PRIVATE OWNER DASHBOARD ROUTES (Server-side RBAC enforced)
// ============================================================================

app.get('/api/owner/analytics', requireOwner, (_req, res) => {
  const totals = db
    .prepare(
      `SELECT
        COALESCE(SUM(total_inr), 0) AS total_revenue_inr,
        COALESCE(SUM(CASE WHEN status IN ('paid', 'processing', 'completed') THEN total_inr ELSE 0 END), 0) AS paid_revenue_inr,
        COALESCE(SUM(CASE WHEN status = 'refunded' THEN total_inr ELSE 0 END), 0) AS refunded_amount_inr,
        COUNT(*) AS total_orders,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_orders,
        SUM(CASE WHEN status IN ('paid', 'processing') THEN 1 ELSE 0 END) AS pending_fulfillment_orders
       FROM orders`
    )
    .get() as Record<string, number>;

  const totalUsers = (
    db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'customer'").get() as {
      count: number;
    }
  ).count;

  const openTickets = (
    db
      .prepare("SELECT COUNT(*) as count FROM support_tickets WHERE status IN ('open', 'in_progress')")
      .get() as { count: number }
  ).count;

  const ordersByStatus = db
    .prepare(
      `SELECT status, COUNT(*) as count, COALESCE(SUM(total_inr), 0) as total_inr
       FROM orders GROUP BY status`
    )
    .all();

  const revenueByGame = db
    .prepare(
      `SELECT game_name, COUNT(*) as orders,
        COALESCE(SUM(CASE WHEN status IN ('paid', 'processing', 'completed') THEN total_inr ELSE 0 END), 0) as revenue_inr
       FROM orders
       GROUP BY game_name
       ORDER BY revenue_inr DESC, orders DESC`
    )
    .all();

  const dailyRevenue = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS date,
        COALESCE(SUM(CASE WHEN status IN ('paid', 'processing', 'completed') THEN total_inr ELSE 0 END), 0) AS revenue_inr,
        COUNT(*) AS orders
       FROM orders
       GROUP BY substr(created_at, 1, 10)
       ORDER BY date DESC
       LIMIT 14`
    )
    .all()
    .reverse();

  res.json({
    ...totals,
    total_users: totalUsers,
    open_tickets: openTickets,
    orders_by_status: ordersByStatus,
    revenue_by_game: revenueByGame,
    daily_revenue: dailyRevenue,
  });
});

// Owner Games CRUD + Banner Upload
app.get('/api/owner/games', requireOwner, (_req, res) => {
  const games = db
    .prepare(
      `SELECT g.*,
        (SELECT COUNT(*) FROM products p WHERE p.game_id = g.id) AS product_count
       FROM games g
       ORDER BY g.sort_order ASC, g.id ASC`
    )
    .all();
  res.json({ games });
});

const gameSchema = z.object({
  name: z.string().trim().min(2).max(80),
  short_name: z.string().trim().min(2).max(40),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug must contain only lowercase letters, numbers, and hyphens.'),
  category: z.string().trim().min(2).max(50),
  currency_name: z.string().trim().min(1).max(40),
  publisher_note: z.string().trim().min(4).max(200),
  description: z.string().trim().min(10).max(800),
  banner_url: z.string().trim().max(300).optional().default(''),
  logo_url: z.string().trim().max(300).optional().default(''),
  accent_color: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/).default('#2563EB'),
  player_id_label: z.string().trim().min(2).max(50).default('Player ID'),
  player_id_hint: z.string().trim().min(4).max(240),
  requires_server_id: z.boolean().default(false),
  server_id_label: z.string().trim().max(50).nullable().optional(),
  is_featured: z.boolean().default(true),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(999).default(10),
});

app.post('/api/owner/games', requireOwner, (req, res) => {
  const parsed = gameSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid game data.' });
    return;
  }
  const d = parsed.data;
  if (!isSafeImageUrl(d.banner_url)) {
    res.status(400).json({ error: 'Banner URL must be a valid HTTPS URL or uploaded asset path.' });
    return;
  }
  if (!isSafeImageUrl(d.logo_url)) {
    res.status(400).json({ error: 'Logo URL must be a valid HTTPS URL or uploaded asset path.' });
    return;
  }

  try {
    const inserted = db
      .prepare(
        `INSERT INTO games (
          slug, name, short_name, category, currency_name, publisher_note, description,
          banner_url, logo_url, accent_color, player_id_label, player_id_hint, requires_server_id,
          server_id_label, is_featured, is_active, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.slug,
        d.name,
        d.short_name,
        d.category,
        d.currency_name,
        d.publisher_note,
        d.description,
        d.banner_url,
        d.logo_url,
        d.accent_color,
        d.player_id_label,
        d.player_id_hint,
        d.requires_server_id ? 1 : 0,
        d.requires_server_id ? d.server_id_label || 'Server / Zone ID' : null,
        d.is_featured ? 1 : 0,
        d.is_active ? 1 : 0,
        d.sort_order
      );
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(inserted.lastInsertRowid);
    res.status(201).json({ game });
  } catch (err) {
    if (err instanceof Error && err.message.includes('UNIQUE')) {
      res.status(409).json({ error: 'A game with this slug already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create game.' });
  }
});

app.put('/api/owner/games/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  const parsed = gameSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid game data.' });
    return;
  }
  const d = parsed.data;
  if (!isSafeImageUrl(d.banner_url)) {
    res.status(400).json({ error: 'Banner URL must be a valid HTTPS URL or uploaded asset path.' });
    return;
  }
  if (!isSafeImageUrl(d.logo_url)) {
    res.status(400).json({ error: 'Logo URL must be a valid HTTPS URL or uploaded asset path.' });
    return;
  }

  try {
    const result = db
      .prepare(
        `UPDATE games SET
          slug = ?, name = ?, short_name = ?, category = ?, currency_name = ?,
          publisher_note = ?, description = ?, banner_url = ?, logo_url = ?, accent_color = ?,
          player_id_label = ?, player_id_hint = ?, requires_server_id = ?,
          server_id_label = ?, is_featured = ?, is_active = ?, sort_order = ?,
          updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        d.slug,
        d.name,
        d.short_name,
        d.category,
        d.currency_name,
        d.publisher_note,
        d.description,
        d.banner_url,
        d.logo_url,
        d.accent_color,
        d.player_id_label,
        d.player_id_hint,
        d.requires_server_id ? 1 : 0,
        d.requires_server_id ? d.server_id_label || 'Server / Zone ID' : null,
        d.is_featured ? 1 : 0,
        d.is_active ? 1 : 0,
        d.sort_order,
        id
      );

    if (result.changes === 0) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(id);
    res.json({ game });
  } catch (err) {
    if (err instanceof Error && err.message.includes('UNIQUE')) {
      res.status(409).json({ error: 'Another game already uses that slug.' });
      return;
    }
    res.status(500).json({ error: 'Failed to update game.' });
  }
});

app.delete('/api/owner/games/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  const orderCount = (
    db.prepare('SELECT COUNT(*) as count FROM orders WHERE game_id = ?').get(id) as {
      count: number;
    }
  ).count;

  if (orderCount > 0) {
    db.prepare("UPDATE games SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(id);
    res.json({
      archived: true,
      message: 'Game has historical orders so it was deactivated instead of permanently deleted.',
    });
    return;
  }

  db.prepare('DELETE FROM games WHERE id = ?').run(id);
  res.json({ deleted: true });
});

app.post('/api/owner/games/:id/banner', requireOwner, upload.single('banner'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  const game = db.prepare('SELECT id FROM games WHERE id = ?').get(id);
  if (!game) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: 'Please select an image file (JPG, PNG, or WebP, max 3MB).' });
    return;
  }

  const ext = detectImageExtension(req.file.buffer);
  if (!ext) {
    res.status(400).json({ error: 'Unsupported file format. Upload a valid JPG, PNG, or WebP image.' });
    return;
  }

  const filename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }

  fs.writeFileSync(targetPath, req.file.buffer);
  const bannerUrl = `/uploads/${filename}`;
  db.prepare("UPDATE games SET banner_url = ?, updated_at = datetime('now') WHERE id = ?").run(
    bannerUrl,
    id
  );

  res.json({ banner_url: bannerUrl });
});

app.post('/api/owner/games/:id/logo', requireOwner, upload.single('logo'), (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  const game = db.prepare('SELECT id, logo_url FROM games WHERE id = ?').get(id) as
    | { id: number; logo_url: string }
    | undefined;
  if (!game) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: 'Please select a logo image file (transparent PNG, WebP, or JPG, max 3MB).' });
    return;
  }

  const ext = detectImageExtension(req.file.buffer);
  if (!ext) {
    res.status(400).json({
      error: 'Unsupported file format. Upload a valid PNG, WebP, or JPG official logo file.',
    });
    return;
  }

  const filename = `logo-${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload destination.' });
    return;
  }

  fs.writeFileSync(targetPath, req.file.buffer);
  const logoUrl = `/uploads/${filename}`;
  db.prepare("UPDATE games SET logo_url = ?, updated_at = datetime('now') WHERE id = ?").run(
    logoUrl,
    id
  );

  res.json({ logo_url: logoUrl });
});

app.delete('/api/owner/games/:id/logo', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  const result = db
    .prepare("UPDATE games SET logo_url = '', updated_at = datetime('now') WHERE id = ?")
    .run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Game not found.' });
    return;
  }
  res.json({ logo_url: '' });
});

// Owner Products CRUD
app.get('/api/owner/products', requireOwner, (_req, res) => {
  const products = db
    .prepare(
      `SELECT p.*, g.name AS game_name, g.slug AS game_slug, g.currency_name
       FROM products p
       JOIN games g ON g.id = p.game_id
       ORDER BY g.sort_order ASC, p.sort_order ASC, p.price_inr ASC`
    )
    .all();
  res.json({ products });
});

const productSchema = z.object({
  game_id: z.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  currency_amount: z.number().int().positive().max(1000000),
  bonus_amount: z.number().int().min(0).max(500000).default(0),
  price_inr: z.number().int().positive().max(500000),
  original_price_inr: z.number().int().positive().max(600000).nullable().optional(),
  discount_percent: z.number().int().min(0).max(90).default(0),
  is_popular: z.boolean().default(false),
  is_custom: z.boolean().default(false),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(999).default(10),
});

app.post('/api/owner/products', requireOwner, (req, res) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid package details.' });
    return;
  }
  const d = parsed.data;
  const computedDiscount =
    d.original_price_inr && d.original_price_inr > d.price_inr
      ? Math.round(((d.original_price_inr - d.price_inr) / d.original_price_inr) * 100)
      : d.discount_percent;

  const inserted = db
    .prepare(
      `INSERT INTO products (
        game_id, name, currency_amount, bonus_amount, price_inr, original_price_inr,
        discount_percent, is_popular, is_custom, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      d.game_id,
      d.name,
      d.currency_amount,
      d.bonus_amount,
      d.price_inr,
      d.original_price_inr ?? null,
      computedDiscount,
      d.is_popular ? 1 : 0,
      d.is_custom ? 1 : 0,
      d.is_active ? 1 : 0,
      d.sort_order
    );

  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(inserted.lastInsertRowid);
  res.status(201).json({ product });
});

app.put('/api/owner/products/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid package ID.' });
    return;
  }
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid package details.' });
    return;
  }
  const d = parsed.data;
  const computedDiscount =
    d.original_price_inr && d.original_price_inr > d.price_inr
      ? Math.round(((d.original_price_inr - d.price_inr) / d.original_price_inr) * 100)
      : d.discount_percent;

  const result = db
    .prepare(
      `UPDATE products SET
        game_id = ?, name = ?, currency_amount = ?, bonus_amount = ?, price_inr = ?,
        original_price_inr = ?, discount_percent = ?, is_popular = ?, is_custom = ?,
        is_active = ?, sort_order = ?, updated_at = datetime('now')
       WHERE id = ?`
    )
    .run(
      d.game_id,
      d.name,
      d.currency_amount,
      d.bonus_amount,
      d.price_inr,
      d.original_price_inr ?? null,
      computedDiscount,
      d.is_popular ? 1 : 0,
      d.is_custom ? 1 : 0,
      d.is_active ? 1 : 0,
      d.sort_order,
      id
    );

  if (result.changes === 0) {
    res.status(404).json({ error: 'Package not found.' });
    return;
  }
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json({ product });
});

app.delete('/api/owner/products/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid package ID.' });
    return;
  }
  const orderCount = (
    db.prepare('SELECT COUNT(*) as count FROM orders WHERE product_id = ?').get(id) as {
      count: number;
    }
  ).count;

  if (orderCount > 0) {
    db.prepare("UPDATE products SET is_active = 0, updated_at = datetime('now') WHERE id = ?").run(
      id
    );
    res.json({ archived: true, message: 'Package has order history and was deactivated.' });
    return;
  }

  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  res.json({ deleted: true });
});

// Owner Orders & Refunds
app.get('/api/owner/orders', requireOwner, (_req, res) => {
  const orders = db
    .prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 200')
    .all() as Array<Record<string, unknown>>;

  const getPayment = db.prepare(
    `SELECT id, order_id, gateway, gateway_order_id, gateway_payment_id, method,
            amount_inr, currency, status, verified_via, refund_id, refund_amount_inr,
            refund_reason, created_at, updated_at
     FROM payments WHERE order_id = ? ORDER BY id DESC LIMIT 1`
  );

  res.json({
    orders: orders.map((o) => ({
      ...o,
      payment: getPayment.get(o.id) ?? null,
    })),
  });
});

const updateOrderStatusSchema = z.object({
  status: z.enum([
    'pending',
    'payment_pending',
    'paid',
    'processing',
    'completed',
    'failed',
    'refunded',
  ]),
  fulfillment_note: z.string().trim().max(500).optional().default(''),
});

app.patch('/api/owner/orders/:id/status', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  const parsed = updateOrderStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid order status.' });
    return;
  }

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
    | { id: number; status: string }
    | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const verifiedPayment = db
    .prepare(
      `SELECT id FROM payments
       WHERE order_id = ? AND status IN ('captured', 'authorized') AND verified_via IS NOT NULL`
    )
    .get(id);

  // Strict enforcement: NEVER mark an order paid/processing/completed without verified payment
  if (
    ['paid', 'processing', 'completed'].includes(parsed.data.status) &&
    !verifiedPayment
  ) {
    res.status(400).json({
      error:
        'Cannot mark an unpaid order as Paid, Processing, or Completed without verified Razorpay payment confirmation.',
    });
    return;
  }

  if (parsed.data.status === 'refunded' && !verifiedPayment) {
    res.status(400).json({
      error: 'Only orders with a verified payment can be marked as Refunded.',
    });
    return;
  }

  db.prepare(
    `UPDATE orders
     SET status = ?, fulfillment_note = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.status, parsed.data.fulfillment_note || null, id);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  res.json({ order: updated });
});

const refundSchema = z.object({
  reason: z.string().trim().min(4).max(240),
});

app.post('/api/owner/orders/:id/refund', requireOwner, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  const parsed = refundSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a refund reason (at least 4 characters).' });
    return;
  }

  const payment = db
    .prepare(
      `SELECT * FROM payments
       WHERE order_id = ? AND status = 'captured' AND gateway_payment_id IS NOT NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(id) as
    | { id: number; gateway_payment_id: string; amount_inr: number }
    | undefined;

  if (!payment) {
    res.status(400).json({
      error: 'No captured Razorpay payment exists for this order to refund.',
    });
    return;
  }

  if (!getRazorpayStatus().configured) {
    res.status(503).json({
      error: 'Razorpay credentials are not configured on the server to process gateway refunds.',
    });
    return;
  }

  try {
    const refund = await createRazorpayRefund({
      paymentId: payment.gateway_payment_id,
      amountInr: payment.amount_inr,
      reason: parsed.data.reason,
    });

    const tx = db.transaction(() => {
      db.prepare(
        `UPDATE payments
         SET status = 'refunded', refund_id = ?, refund_amount_inr = ?, refund_reason = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(refund.id, payment.amount_inr, parsed.data.reason, payment.id);

      db.prepare(
        `UPDATE orders
         SET status = 'refunded', fulfillment_note = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(`Refunded (${refund.id}): ${parsed.data.reason}`, id);
    });
    tx();

    res.json({ refunded: true, refund_id: refund.id });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Razorpay refund failed.',
    });
  }
});

// Owner Users
app.get('/api/owner/users', requireOwner, (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.created_at,
        (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
        (SELECT COALESCE(SUM(o.total_inr), 0) FROM orders o WHERE o.user_id = u.id AND o.status IN ('paid','processing','completed')) AS total_spent_inr
       FROM users u
       ORDER BY u.id DESC`
    )
    .all();
  res.json({ users });
});

// Owner Discounts CRUD
app.get('/api/owner/discounts', requireOwner, (_req, res) => {
  const discounts = db
    .prepare(
      `SELECT d.*, g.name AS game_name
       FROM discounts d
       LEFT JOIN games g ON g.id = d.game_id
       ORDER BY d.id DESC`
    )
    .all();
  res.json({ discounts });
});

const discountSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, 'Promo code can only contain letters, numbers, underscores, and hyphens.'),
  description: z.string().trim().min(4).max(200),
  discount_type: z.enum(['percent', 'flat']),
  discount_value: z.number().int().positive().max(10000),
  min_order_inr: z.number().int().min(0).max(100000).default(0),
  max_discount_inr: z.number().int().positive().max(50000).nullable().optional(),
  game_id: z.number().int().positive().nullable().optional(),
  usage_limit: z.number().int().positive().max(100000).nullable().optional(),
  is_active: z.boolean().default(true),
  expires_at: z.string().trim().nullable().optional(),
});

app.post('/api/owner/discounts', requireOwner, (req, res) => {
  const parsed = discountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid discount data.' });
    return;
  }
  const d = parsed.data;
  if (d.discount_type === 'percent' && d.discount_value > 90) {
    res.status(400).json({ error: 'Percentage discount cannot exceed 90%.' });
    return;
  }

  try {
    const inserted = db
      .prepare(
        `INSERT INTO discounts (
          code, description, discount_type, discount_value, min_order_inr,
          max_discount_inr, game_id, usage_limit, is_active, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.code.toUpperCase(),
        d.description,
        d.discount_type,
        d.discount_value,
        d.min_order_inr,
        d.max_discount_inr ?? null,
        d.game_id ?? null,
        d.usage_limit ?? null,
        d.is_active ? 1 : 0,
        d.expires_at || null
      );
    const discount = db.prepare('SELECT * FROM discounts WHERE id = ?').get(inserted.lastInsertRowid);
    res.status(201).json({ discount });
  } catch (err) {
    if (err instanceof Error && err.message.includes('UNIQUE')) {
      res.status(409).json({ error: 'A promo code with that code already exists.' });
      return;
    }
    res.status(500).json({ error: 'Failed to create promo code.' });
  }
});

app.put('/api/owner/discounts/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid discount ID.' });
    return;
  }
  const parsed = discountSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid discount data.' });
    return;
  }
  const d = parsed.data;
  db.prepare(
    `UPDATE discounts SET
      code = ?, description = ?, discount_type = ?, discount_value = ?,
      min_order_inr = ?, max_discount_inr = ?, game_id = ?, usage_limit = ?,
      is_active = ?, expires_at = ?
     WHERE id = ?`
  ).run(
    d.code.toUpperCase(),
    d.description,
    d.discount_type,
    d.discount_value,
    d.min_order_inr,
    d.max_discount_inr ?? null,
    d.game_id ?? null,
    d.usage_limit ?? null,
    d.is_active ? 1 : 0,
    d.expires_at || null,
    id
  );
  const discount = db.prepare('SELECT * FROM discounts WHERE id = ?').get(id);
  res.json({ discount });
});

app.delete('/api/owner/discounts/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid discount ID.' });
    return;
  }
  db.prepare('DELETE FROM discounts WHERE id = ?').run(id);
  res.json({ deleted: true });
});

// Owner Support Tickets
app.get('/api/owner/tickets', requireOwner, (_req, res) => {
  const tickets = db.prepare('SELECT * FROM support_tickets ORDER BY id DESC').all();
  res.json({ tickets });
});

const updateTicketSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']),
  admin_reply: z.string().trim().max(2000).optional().default(''),
});

app.patch('/api/owner/tickets/:id', requireOwner, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid ticket ID.' });
    return;
  }
  const parsed = updateTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ticket update.' });
    return;
  }

  db.prepare(
    `UPDATE support_tickets
     SET status = ?, admin_reply = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.status, parsed.data.admin_reply || null, id);

  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id);
  res.json({ ticket });
});

// Owner Settings & Payment Gateway Status
app.get('/api/owner/settings', requireOwner, (_req, res) => {
  const rzp = getRazorpayStatus();
  res.json({
    settings: getPublicSettings(),
    gateway_diagnostics: {
      provider: 'Razorpay',
      razorpay_key_id_set: Boolean(process.env.RAZORPAY_KEY_ID?.trim()),
      razorpay_key_secret_set: Boolean(process.env.RAZORPAY_KEY_SECRET?.trim()),
      razorpay_webhook_secret_set: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET?.trim()),
      mode: rzp.mode,
      webhook_endpoint: '/api/webhooks/razorpay',
    },
  });
});

const updateSettingsSchema = z.object({
  whatsapp_number: z
    .string()
    .trim()
    .regex(/^[0-9]{8,15}$/, 'WhatsApp number should contain 8 to 15 digits with country code (e.g. 919876543210).'),
  whatsapp_message: z.string().trim().min(4).max(300),
  support_email: z.string().trim().email().max(120),
  fulfillment_notice: z.string().trim().min(10).max(500),
  announcement_text: z.string().trim().max(240),
  enabled_payment_methods: z.array(z.enum(['UPI', 'Cards', 'Net Banking', 'Wallets'])).min(1),
});

app.put('/api/owner/settings', requireOwner, (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
    return;
  }

  const d = parsed.data;
  const tx = db.transaction(() => {
    setSetting('whatsapp_number', d.whatsapp_number);
    setSetting('whatsapp_message', d.whatsapp_message);
    setSetting('support_email', d.support_email);
    setSetting('fulfillment_notice', d.fulfillment_notice);
    setSetting('announcement_text', d.announcement_text);
    setSetting('enabled_payment_methods', JSON.stringify(d.enabled_payment_methods));
  });
  tx();

  res.json({ settings: getPublicSettings() });
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING
// ============================================================================

app.get('/favicon.ico', (_req, res) => {
  const iconPath = path.resolve(process.cwd(), 'public', 'favicon.png');
  if (fs.existsSync(iconPath)) {
    res.type('image/png').sendFile(iconPath);
    return;
  }
  res.status(204).end();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
        ws: process.env.DISABLE_HMR === 'true' ? (false as const) : undefined,
      },
      appType: 'spa',
    });
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
    data: {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, () => {
    console.log(`SENGRA TOP-UP server running on http://localhost:${PORT}`);
  });
  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL') {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`SENGRA TOP-UP server running on http://localhost:${PORT} (0.0.0.0:${PORT})`);
      });
      return;
    }
    console.error('Server listen error:', err);
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start SENGRA TOP-UP server:', err);
  process.exit(1);
});
