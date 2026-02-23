import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { Session, User } from '../types/index.js';

const SESSION_TOKEN_LENGTH = 48;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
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

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, expires_at, created_at, last_used_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    sessionId,
    userId,
    tokenHash,
    options.ipAddress || null,
    options.userAgent || null,
    expiresAt,
    now,
    now
  );

  const session = db
    .prepare('SELECT * FROM sessions WHERE id = ?')
    .get(sessionId) as Session;

  return { session, token };
}

export function validateSession(token: string): {
  session: Session;
  user: User;
} | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const now = Math.floor(Date.now() / 1000);

  const session = db
    .prepare(
      'SELECT * FROM sessions WHERE token_hash = ? AND expires_at > ?'
    )
    .get(tokenHash, now) as Session | undefined;

  if (!session) return null;

  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(session.user_id) as User | undefined;

  if (!user || user.is_disabled) return null;

  db.prepare('UPDATE sessions SET last_used_at = ? WHERE id = ?').run(
    now,
    session.id
  );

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
