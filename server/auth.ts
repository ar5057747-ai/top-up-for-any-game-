import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: 'customer' | 'owner';
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signSessionToken(user: { id: number; role: 'customer' | 'owner' }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64UrlEncode(
    JSON.stringify({
      sub: user.id,
      role: user.role,
      iat: now,
      exp: now + TOKEN_TTL_SECONDS,
    })
  );
  const data = `${header}.${payload}`;
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(data).digest()
  );
  return `${data}.${signature}`;
}

export function verifySessionToken(
  token: string
): { sub: number; role: 'customer' | 'owner'; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;
    const data = `${header}.${payload}`;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', SESSION_SECRET).update(data).digest()
    );
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payload)) as {
      sub?: number;
      role?: 'customer' | 'owner';
      exp?: number;
    };
    if (
      typeof decoded.sub !== 'number' ||
      typeof decoded.exp !== 'number' ||
      (decoded.role !== 'customer' && decoded.role !== 'owner')
    ) {
      return null;
    }
    if (decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { sub: decoded.sub, role: decoded.role, exp: decoded.exp };
  } catch {
    return null;
  }
}

export function extractAuthUser(req: Request): AuthUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) return null;

  const user = db
    .prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?')
    .get(payload.sub) as AuthUser | undefined;

  return user ?? null;
}

export function attachOptionalAuth(req: Request, _res: Response, next: NextFunction): void {
  const user = extractAuthUser(req);
  if (user) {
    req.user = user;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const user = extractAuthUser(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required. Please sign in to continue.' });
    return;
  }
  req.user = user;
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction): void {
  const user = extractAuthUser(req);
  if (!user) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }
  if (user.role !== 'owner') {
    res.status(403).json({ error: 'Forbidden. Owner authorization is required for this route.' });
    return;
  }
  req.user = user;
  next();
}

export function hasEnvOwnerConfigured(): boolean {
  return Boolean(
    process.env.OWNER_EMAIL &&
      process.env.OWNER_EMAIL.trim().length > 3 &&
      process.env.OWNER_PASSWORD &&
      process.env.OWNER_PASSWORD.trim().length >= 8
  );
}

export function isOwnerClaimed(): boolean {
  if (hasEnvOwnerConfigured()) return true;
  const row = db
    .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'owner'")
    .get() as { count: number };
  return row.count > 0;
}

export async function verifyEnvOwnerAndSync(
  email: string,
  password: string
): Promise<AuthUser | null> {
  if (!hasEnvOwnerConfigured()) return null;
  const envEmail = process.env.OWNER_EMAIL!.trim().toLowerCase();
  const envPass = process.env.OWNER_PASSWORD!.trim();

  if (email.trim().toLowerCase() !== envEmail) return null;

  const providedHash = crypto.createHash('sha256').update(password).digest();
  const expectedHash = crypto.createHash('sha256').update(envPass).digest();
  if (!crypto.timingSafeEqual(providedHash, expectedHash)) {
    return null;
  }

  const existing = db
    .prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE email = ?')
    .get(envEmail) as AuthUser | undefined;

  const passwordHash = await hashPassword(envPass);
  if (existing) {
    db.prepare(
      "UPDATE users SET role = 'owner', password_hash = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(passwordHash, existing.id);
    return { ...existing, role: 'owner' };
  }

  const inserted = db
    .prepare(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES (?, ?, NULL, ?, 'owner')`
    )
    .run('SENGRA Store Owner', envEmail, passwordHash);

  return db
    .prepare('SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?')
    .get(inserted.lastInsertRowid) as AuthUser;
}
