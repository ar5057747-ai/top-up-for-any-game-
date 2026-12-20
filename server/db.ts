import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'sengra.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer', 'owner')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      category TEXT NOT NULL,
      currency_name TEXT NOT NULL,
      publisher_note TEXT NOT NULL DEFAULT 'Independent manual top-up service',
      description TEXT NOT NULL,
      banner_url TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      accent_color TEXT NOT NULL DEFAULT '#2563EB',
      player_id_label TEXT NOT NULL DEFAULT 'Player ID (UID)',
      player_id_hint TEXT NOT NULL DEFAULT 'Find your UID inside your in-game profile screen.',
      requires_server_id INTEGER NOT NULL DEFAULT 0,
      server_id_label TEXT,
      is_featured INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      currency_amount INTEGER NOT NULL,
      bonus_amount INTEGER NOT NULL DEFAULT 0,
      price_inr INTEGER NOT NULL,
      original_price_inr INTEGER,
      discount_percent INTEGER NOT NULL DEFAULT 0,
      is_popular INTEGER NOT NULL DEFAULT 0,
      is_custom INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS saved_player_ids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      player_id TEXT NOT NULL,
      server_zone TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS discounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      description TEXT NOT NULL,
      discount_type TEXT NOT NULL CHECK(discount_type IN ('percent', 'flat')),
      discount_value INTEGER NOT NULL,
      min_order_inr INTEGER NOT NULL DEFAULT 0,
      max_discount_inr INTEGER,
      game_id INTEGER REFERENCES games(id) ON DELETE SET NULL,
      usage_limit INTEGER,
      used_count INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      game_id INTEGER NOT NULL REFERENCES games(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      game_name TEXT NOT NULL,
      product_name TEXT NOT NULL,
      currency_amount INTEGER NOT NULL,
      player_id TEXT NOT NULL,
      server_zone TEXT,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT,
      subtotal_inr INTEGER NOT NULL,
      discount_code TEXT,
      discount_amount_inr INTEGER NOT NULL DEFAULT 0,
      total_inr INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
        'pending',
        'payment_pending',
        'paid',
        'processing',
        'completed',
        'failed',
        'refunded'
      )),
      fulfillment_mode TEXT NOT NULL DEFAULT 'manual',
      fulfillment_note TEXT,
      idempotency_key TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      gateway TEXT NOT NULL DEFAULT 'razorpay',
      gateway_order_id TEXT UNIQUE,
      gateway_payment_id TEXT UNIQUE,
      gateway_signature TEXT,
      method TEXT,
      amount_inr INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'created' CHECK(status IN (
        'created',
        'authorized',
        'captured',
        'failed',
        'refunded'
      )),
      verified_via TEXT,
      refund_id TEXT,
      refund_amount_inr INTEGER,
      refund_reason TEXT,
      raw_event_summary TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_number TEXT NOT NULL UNIQUE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      order_number TEXT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      category TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved', 'closed')),
      admin_reply TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      author_name TEXT NOT NULL,
      role_tag TEXT NOT NULL,
      game_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      received_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_products_game_id ON products(game_id);
    CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_user_id ON support_tickets(user_id);
  `);

  // Safe idempotent migration for existing databases created before logo_url
  const gameColumns = db.prepare('PRAGMA table_info(games)').all() as Array<{ name: string }>;
  if (!gameColumns.some((col) => col.name === 'logo_url')) {
    db.exec("ALTER TABLE games ADD COLUMN logo_url TEXT NOT NULL DEFAULT ''");
  }

  seedInitialData();
}

function seedInitialData(): void {
  const settingsDefaults: Record<string, string> = {
    store_name: 'SENGRA TOP-UP',
    whatsapp_number: '919800000000',
    whatsapp_message: 'Hello SENGRA TOP-UP Support, I need assistance with my top-up order.',
    support_email: 'support@sengratopup.in',
    fulfillment_notice:
      'Orders are verified via Razorpay and fulfilled manually by our operations team within 5 to 20 minutes during active hours (09:00–23:30 IST).',
    announcement_text:
      'INR pricing across all titles · Manual verified fulfillment · Use code SENGRA10 for 10% off eligible orders',
    enabled_payment_methods: JSON.stringify(['UPI', 'Cards', 'Net Banking', 'Wallets']),
  };

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO admin_settings (key, value) VALUES (?, ?)'
  );
  for (const [key, value] of Object.entries(settingsDefaults)) {
    insertSetting.run(key, value);
  }

  const gameCount = (db.prepare('SELECT COUNT(*) as count FROM games').get() as { count: number })
    .count;

  if (gameCount === 0) {
    const insertGame = db.prepare(`
      INSERT INTO games (
        slug, name, short_name, category, currency_name, publisher_note, description,
        banner_url, accent_color, player_id_label, player_id_hint, requires_server_id,
        server_id_label, is_featured, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const insertProduct = db.prepare(`
      INSERT INTO products (
        game_id, name, currency_amount, bonus_amount, price_inr, original_price_inr,
        discount_percent, is_popular, is_custom, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const seedGames = db.transaction(() => {
      const ffId = insertGame.run(
        'free-fire-diamonds',
        'Free Fire Diamonds',
        'Free Fire',
        'Battle Royale',
        'Diamonds',
        'Independent INR top-up desk · Manual UID fulfillment after payment verification',
        'Top up Free Fire Diamonds directly to your Player UID in INR. Choose standard bundles or custom tournament packs with transparent manual order fulfillment.',
        '/src/assets/images/game_free_fire_banner_1797652551015.jpg',
        '#2563EB',
        'Player UID',
        'Open Free Fire, tap your profile banner in the top-left corner, and copy your numeric UID.',
        0,
        null,
        1,
        1
      ).lastInsertRowid as number;

      insertProduct.run(ffId, '100 Diamonds', 100, 0, 80, 89, 10, 0, 0, 1);
      insertProduct.run(ffId, '310 Diamonds', 310, 0, 240, 269, 11, 1, 0, 2);
      insertProduct.run(ffId, '520 Diamonds', 520, 0, 395, 449, 12, 1, 0, 3);
      insertProduct.run(ffId, '1060 Diamonds', 1060, 0, 790, 899, 12, 1, 0, 4);
      insertProduct.run(ffId, '2180 Diamonds', 2180, 40, 1590, 1799, 12, 0, 0, 5);
      insertProduct.run(ffId, 'Custom Squad Bundle (5600 Diamonds)', 5600, 200, 3999, 4499, 11, 0, 1, 6);

      const bgmiId = insertGame.run(
        'bgmi-uc',
        'BGMI UC',
        'BGMI',
        'Tactical Shooter',
        'UC',
        'Independent INR top-up desk · Manual Character ID fulfillment after payment verification',
        'Purchase Battlegrounds Mobile India Unknown Cash (UC) in INR for Royale Pass upgrades, crate openings, and seasonal outfits with verified payment tracking.',
        '/src/assets/images/game_bgmi_banner_1797652552832.jpg',
        '#3B82F6',
        'Character ID',
        'Tap your avatar in the BGMI lobby to locate your 10-digit Character ID above your nickname.',
        0,
        null,
        1,
        2
      ).lastInsertRowid as number;

      insertProduct.run(bgmiId, '60 UC', 60, 0, 75, 85, 12, 0, 0, 1);
      insertProduct.run(bgmiId, '325 UC (300 + 25)', 300, 25, 380, 420, 10, 1, 0, 2);
      insertProduct.run(bgmiId, '660 UC (600 + 60)', 600, 60, 750, 830, 10, 1, 0, 3);
      insertProduct.run(bgmiId, '1800 UC (1500 + 300)', 1500, 300, 1900, 2150, 12, 0, 0, 4);
      insertProduct.run(bgmiId, '3850 UC (3000 + 850)', 3000, 850, 3800, 4299, 12, 0, 0, 5);
      insertProduct.run(bgmiId, '8100 UC Pro Pack', 6000, 2100, 7500, 8499, 12, 0, 1, 6);

      const pubgId = insertGame.run(
        'pubg-mobile-uc',
        'PUBG Mobile UC',
        'PUBG Mobile',
        'Tactical Shooter',
        'UC',
        'Independent INR top-up desk · Global Player ID manual fulfillment',
        'Order PUBG Mobile Global Unknown Cash (UC) with transparent INR checkout. Enter your numeric Player ID and track every stage from payment to manual delivery.',
        '/src/assets/images/game_pubg_banner_1797652552259.jpg',
        '#6366F1',
        'Player ID',
        'Open PUBG Mobile Global, select your profile icon, and copy your numeric Player ID.',
        0,
        null,
        1,
        3
      ).lastInsertRowid as number;

      insertProduct.run(pubgId, '60 UC', 60, 0, 85, 95, 11, 0, 0, 1);
      insertProduct.run(pubgId, '325 UC', 325, 0, 410, 460, 11, 1, 0, 2);
      insertProduct.run(pubgId, '660 UC', 660, 0, 810, 899, 10, 1, 0, 3);
      insertProduct.run(pubgId, '1800 UC', 1800, 0, 2050, 2299, 11, 0, 0, 4);
      insertProduct.run(pubgId, '3850 UC', 3850, 0, 4099, 4599, 11, 0, 0, 5);

      const mlbbId = insertGame.run(
        'mobile-legends-diamonds',
        'Mobile Legends Diamonds',
        'Mobile Legends',
        'MOBA Arena',
        'Diamonds',
        'Independent INR top-up desk · Requires User ID and Zone ID for manual fulfillment',
        'Recharge Mobile Legends: Bang Bang Diamonds in INR for Starlight memberships, epic skins, and tournament passes. Supply both User ID and Server Zone ID.',
        '/src/assets/images/game_mlbb_banner_1797652555527.jpg',
        '#7C3AED',
        'User ID',
        'Tap your avatar in the top-left of the MLBB lobby. Your User ID and 4-digit Zone ID appear on the right.',
        1,
        'Zone ID (e.g. 1234)',
        1,
        4
      ).lastInsertRowid as number;

      insertProduct.run(mlbbId, '86 Diamonds (78 + 8)', 78, 8, 125, 140, 11, 0, 0, 1);
      insertProduct.run(mlbbId, '172 Diamonds (156 + 16)', 156, 16, 245, 275, 11, 1, 0, 2);
      insertProduct.run(mlbbId, '257 Diamonds (234 + 23)', 234, 23, 365, 410, 11, 0, 0, 3);
      insertProduct.run(mlbbId, '706 Diamonds (625 + 81)', 625, 81, 975, 1099, 11, 1, 0, 4);
      insertProduct.run(mlbbId, '2195 Diamonds (1860 + 335)', 1860, 335, 2950, 3299, 11, 0, 0, 5);

      const robloxId = insertGame.run(
        'roblox-robux',
        'Roblox Robux',
        'Roblox',
        'Sandbox Platform',
        'Robux',
        'Independent INR top-up desk · Manual account/voucher fulfillment after verification',
        'Top up Roblox Robux in INR for avatar accessories, creator game passes, and private servers. Provide your exact Roblox Username for manual fulfillment coordination.',
        '/src/assets/images/game_roblox_banner_1797652555274.jpg',
        '#8B5CF6',
        'Roblox Username',
        'Enter your exact @username (not display name) so our fulfillment desk can process your package accurately.',
        0,
        null,
        1,
        5
      ).lastInsertRowid as number;

      insertProduct.run(robloxId, '400 Robux', 400, 0, 449, 499, 10, 0, 0, 1);
      insertProduct.run(robloxId, '800 Robux', 800, 0, 869, 969, 10, 1, 0, 2);
      insertProduct.run(robloxId, '1700 Robux', 1700, 0, 1799, 1999, 10, 0, 0, 3);
      insertProduct.run(robloxId, '4500 Robux Creator Pack', 4500, 0, 4499, 4999, 10, 0, 1, 4);
    });

    seedGames();
  }

  const discountCount = (
    db.prepare('SELECT COUNT(*) as count FROM discounts').get() as { count: number }
  ).count;

  if (discountCount === 0) {
    const insertDiscount = db.prepare(`
      INSERT INTO discounts (
        code, description, discount_type, discount_value, min_order_inr,
        max_discount_inr, game_id, usage_limit, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 1)
    `);
    insertDiscount.run(
      'SENGRA10',
      '10% off orders above ₹240 (up to ₹150 savings)',
      'percent',
      10,
      240,
      150,
      500
    );
    insertDiscount.run(
      'WELCOME50',
      'Flat ₹50 off on top-up bundles ₹395 and above',
      'flat',
      50,
      395,
      50,
      300
    );
    insertDiscount.run(
      'SQUAD100',
      'Flat ₹100 off on pro bundles ₹1500 and above',
      'flat',
      100,
      1500,
      100,
      150
    );
  }

  const reviewCount = (
    db.prepare('SELECT COUNT(*) as count FROM reviews').get() as { count: number }
  ).count;

  if (reviewCount === 0) {
    const insertReview = db.prepare(`
      INSERT INTO reviews (author_name, role_tag, game_name, rating, comment)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertReview.run(
      'Aarav Kulkarni',
      'Ranked Squad Captain · Pune',
      'Free Fire Diamonds',
      5,
      'Clear INR pricing without surprise checkout fees. I saved my UID to my account and tracked the manual fulfillment status step by step until my 520 Diamonds arrived.'
    );
    insertReview.run(
      'Rohan Deshmukh',
      'Competitive Scrims Player · Bengaluru',
      'BGMI UC',
      5,
      'Ordered 660 UC before the new Royale Pass launch. Payment confirmation was clean, and support answered my question on WhatsApp within minutes.'
    );
    insertReview.run(
      'Meera Nair',
      'Mythic Glory Support Main · Kochi',
      'Mobile Legends Diamonds',
      5,
      'Having separate User ID and Zone ID validation prevented the usual recharge mistake. Receipt, promo code deduction, and order timeline were completely transparent.'
    );
  }
}

export function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM admin_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO admin_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}
