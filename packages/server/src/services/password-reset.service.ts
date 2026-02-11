import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { PasswordResetToken, User } from '../types/index.js';

const TOKEN_LENGTH = 48;
const TOKEN_EXPIRY = 60 * 60;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createPasswordResetToken(userId: string): string {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(
    'DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL'
  ).run(userId);

  const id = nanoid();
  const token = nanoid(TOKEN_LENGTH);
  const tokenHash = hashToken(token);
  const expiresAt = now + TOKEN_EXPIRY;

  db.prepare(`
    INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, userId, tokenHash, expiresAt, now);

  return token;
}

export function validatePasswordResetToken(token: string): {
  resetToken: PasswordResetToken;
  user: User;
} | null {
  const db = getDb();
  const tokenHash = hashToken(token);
  const now = Math.floor(Date.now() / 1000);

  const resetToken = db
    .prepare(
      'SELECT * FROM password_reset_tokens WHERE token_hash = ? AND expires_at > ? AND used_at IS NULL'
    )
    .get(tokenHash, now) as PasswordResetToken | undefined;

  if (!resetToken) return null;

  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(resetToken.user_id) as User | undefined;

  if (!user || user.is_disabled) return null;

  return { resetToken, user };
}

export function markTokenUsed(tokenId: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(
    now,
    tokenId
  );
}

export function cleanupExpiredTokens(): number {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const result = db
    .prepare('DELETE FROM password_reset_tokens WHERE expires_at < ?')
    .run(now);

  return result.changes;
}
