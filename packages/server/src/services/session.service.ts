import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { Session, User } from '../types/index.js';

const SESSION_TOKEN_LENGTH = 48;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Coarse client fingerprint: hash of UA family + IP /24 (IPv4) or /48 (IPv6).
// Coarse so mobile clients on a rotating cellular IP don't get logged out by
// minor address shifts, but a wholly-different network (or stolen cookie used
// from an attacker's machine) doesn't match.
function uaFamily(userAgent: string | null | undefined): string {
  if (!userAgent) return '';
  // Strip versions and minor build numbers — keep major engine/browser names only.
  return userAgent
    .replace(/\d+/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .slice(0, 128);
}

function ipPrefix(ip: string | null | undefined): string {
  if (!ip) return '';
  // Unmap IPv4-mapped IPv6 (::ffff:1.2.3.4) to its v4 form first. Express's
  // req.ip can switch between the mapped and unmapped form depending on
  // socket family and `trust proxy` config; bucketing on the mapped form
  // would invalidate the session whenever that representation changes.
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  const normalized = mapped ? mapped[1] : ip;
  if (!normalized.includes(':') && normalized.includes('.')) {
    const parts = normalized.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
    return normalized;
  }
  if (normalized.includes(':')) {
    // IPv6 → /48
    const colonStripped = normalized.split('%')[0];
    const parts = colonStripped.split(':');
    return `${parts.slice(0, 3).join(':')}::/48`;
  }
  return normalized;
}

function computeFingerprint(userAgent: string | null | undefined, ip: string | null | undefined): string {
  const material = `${uaFamily(userAgent)}|${ipPrefix(ip)}`;
  return crypto.createHash('sha256').update(material).digest('hex');
}

// Set by validateSession() so callers can distinguish a fingerprint mismatch
// (worth auditing) from a normal cookie expiry (not worth auditing). The
// caller reads this immediately after a falsy validateSession() return and
// before any other validateSession() call.
export type SessionValidationOutcome =
  | 'ok'
  | 'not_found'
  | 'expired'
  | 'user_disabled'
  | 'fingerprint_mismatch';

let lastValidationOutcome: SessionValidationOutcome = 'ok';
export function consumeLastValidationOutcome(): SessionValidationOutcome {
  const out = lastValidationOutcome;
  lastValidationOutcome = 'ok';
  return out;
}

export function createSession(
  userId: string,
  options: {
    ipAddress?: string;
    userAgent?: string;
    maxAge?: number;
  } = {}
): { session: Session; token: string } {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const maxAge = options.maxAge || 24 * 60 * 60;

  const sessionId = nanoid();
  const token = nanoid(SESSION_TOKEN_LENGTH);
  const tokenHash = hashToken(token);
  const expiresAt = now + maxAge;
  const fingerprint = options.ipAddress || options.userAgent
    ? computeFingerprint(options.userAgent, options.ipAddress)
    : null;

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, client_fingerprint, expires_at, created_at, last_used_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    userId,
    tokenHash,
    options.ipAddress || null,
    options.userAgent || null,
    fingerprint,
    expiresAt,
    now,
    now
  );

  const session = db
    .prepare('SELECT * FROM sessions WHERE id = ?')
    .get(sessionId) as Session;

  return { session, token };
}

export function validateSession(
  token: string,
  context?: { ipAddress?: string | null; userAgent?: string | null }
): { session: Session; user: User } | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const now = Math.floor(Date.now() / 1000);

  const session = db
    .prepare(
      'SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?'
    )
    .get(tokenHash, now) as Session | undefined;

  if (!session) {
    lastValidationOutcome = 'not_found';
    return null;
  }

  // Bind sessions to a coarse client fingerprint (UA family + IP /24).
  // A mismatch suggests the cookie has been replayed from a different network
  // or by a different browser — invalidate and force re-auth. We don't audit
  // here (it would require an audit_service import); the caller can detect a
  // fingerprint failure by validating again with no context and seeing the
  // session vanish, but the more pragmatic path is to surface this via the
  // normal 401 — the session is now gone and the user must re-auth.
  if (session.client_fingerprint && context && (context.ipAddress || context.userAgent)) {
    const current = computeFingerprint(context.userAgent, context.ipAddress);
    if (current !== session.client_fingerprint) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
      lastValidationOutcome = 'fingerprint_mismatch';
      return null;
    }
  }

  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(session.user_id) as User | undefined;

  if (!user || user.is_disabled) {
    lastValidationOutcome = 'user_disabled';
    return null;
  }

  db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?').run(
    now,
    session.id
  );

  lastValidationOutcome = 'ok';
  return { session, user };
}

export function invalidateSession(sessionId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function invalidateSessionByToken(token: string): void {
  const db = getDb();
  const tokenHash = hashToken(token);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function invalidateAllUserSessions(userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function invalidateOtherSessions(userId: string, currentSessionId: string): number {
  const db = getDb();
  const result = db.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').run(userId, currentSessionId);
  return result.changes;
}

export function getUserSessions(userId: string): Session[] {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  return db
    .prepare(
      'SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC'
    )
    .all(userId, now) as Session[];
}

export function cleanupExpiredSessions(): number {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const result = db
    .prepare('DELETE FROM sessions WHERE expires_at < ?')
    .run(now);

  return result.changes;
}
