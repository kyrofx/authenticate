import { getDb } from '../db/index.js';
import { getUserById, toPublicUser } from './user.service.js';
import type { PublicUser } from '../types/index.js';

export function isUserAuthorizedForClient(clientId: string, userId: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      'SELECT 1 FROM client_user_authorizations WHERE client_id = ? AND user_id = ? LIMIT 1'
    )
    .get(clientId, userId) as { 1: number } | undefined;
  return Boolean(row);
}

export function authorizeUserForClient(
  clientId: string,
  userId: string,
  authorizedBy?: string
): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO client_user_authorizations (client_id, user_id, authorized_by, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(client_id, user_id) DO UPDATE SET
      authorized_by = excluded.authorized_by,
      created_at = excluded.created_at
  `).run(clientId, userId, authorizedBy || null, now);
}

export function revokeUserAuthorizationForClient(clientId: string, userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM client_user_authorizations WHERE client_id = ? AND user_id = ?').run(
    clientId,
    userId
  );
}

export function listAuthorizedUsersForClient(clientId: string): PublicUser[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT user_id FROM client_user_authorizations WHERE client_id = ? ORDER BY created_at DESC`
    )
    .all(clientId) as { user_id: string }[];

  return rows
    .map((row) => getUserById(row.user_id))
    .filter((user): user is NonNullable<typeof user> => Boolean(user && !user.is_disabled))
    .map((user) => toPublicUser(user));
}
