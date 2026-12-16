import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { RowDataPacket } from 'mysql2';
import { getPool } from './db.ts';
import type { MemberRole } from '../src/types/domain.ts';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string;
  photoUrl?: string | null;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

const COOKIE_NAME = 'meridian_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  const seed = process.env.DATABASE_URL || 'meridian-wms-local-dev-secret';
  return crypto.createHash('sha256').update(`meridian-session::${seed}`).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function signToken(payload: { uid: string; exp: number }): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): { uid: string; exp: number } | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { uid?: string; exp?: number };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return { uid: parsed.uid, exp: parsed.exp };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

export function setSessionCookie(res: Response, uid: string) {
  const token = signToken({ uid, exp: Date.now() + SESSION_TTL_MS });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export async function getSessionUser(req: Request): Promise<AuthUser | null> {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  const verified = verifyToken(token);
  if (!verified) return null;

  const [rows] = await getPool().execute<RowDataPacket[]>(
    'SELECT uid, email, display_name, photo_url FROM users WHERE uid = ? LIMIT 1',
    [verified.uid],
  );
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    uid: String(row.uid),
    email: String(row.email),
    displayName: String(row.display_name),
    photoUrl: row.photo_url ? String(row.photo_url) : null,
  };
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    next(err);
  }
}

export async function isSuperAdminUser(user: AuthUser): Promise<boolean> {
  if (user.email.toLowerCase() === 'malipratik533@gmail.com') return true;
  const [rows] = await getPool().execute<RowDataPacket[]>(
    'SELECT uid FROM admins WHERE uid = ? LIMIT 1',
    [user.uid],
  );
  return rows.length > 0;
}

export async function assertTenantRole(
  tenantId: string,
  uid: string,
  allowedRoles: MemberRole[],
): Promise<MemberRole> {
  const [rows] = await getPool().execute<RowDataPacket[]>(
    'SELECT role, status FROM tenant_members WHERE tenant_id = ? AND uid = ? LIMIT 1',
    [tenantId, uid],
  );
  if (rows.length === 0) {
    const err = new Error('Access denied: not a member of this workspace.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  const row = rows[0];
  if (row.status !== 'active') {
    const err = new Error('Access denied: workspace membership is not active.');
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  const role = String(row.role) as MemberRole;
  if (!allowedRoles.includes(role)) {
    const err = new Error(`Access denied: requires role ${allowedRoles.join(' or ')}.`);
    (err as Error & { status?: number }).status = 403;
    throw err;
  }
  return role;
}
