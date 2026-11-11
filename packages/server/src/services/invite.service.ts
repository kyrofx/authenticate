import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { Invite, PublicInvite } from '../types/index.js';
import { assignRoleToUser, verifyEmail } from './user.service.js';
import { authorizeUserForClient } from './client-authorization.service.js';

export function createInvite(options: {
  email?: string;
  roleIds?: string[];
  maxUses?: number;
  expiresInDays?: number;
  createdBy: string;
  title?: string;
  description?: string;
  clientIds?: string[];
}): { invite: Invite; code: string } {
  const db = getDb();
  const id = nanoid();
  const code = nanoid(12);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = options.expiresInDays
    ? now + options.expiresInDays * 24 * 60 * 60
    : null;

  db.prepare(`
    INSERT INTO invites (id, code, email, role_ids, max_uses, expires_at, created_by, created_at, title, description, client_ids)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    code,
    options.email?.toLowerCase() || null,
    JSON.stringify(options.roleIds || []),
    options.maxUses || 1,
    expiresAt,
    options.createdBy,
    now,
    options.title || null,
    options.description || null,
    JSON.stringify(options.clientIds || [])
  );

  const invite = db.prepare('SELECT * FROM invites WHERE id = ?').get(id) as Invite;
  return { invite, code };
}

export function getInviteByCode(code: string): Invite | null {
  const db = getDb();
  return (db.prepare('SELECT * FROM invites WHERE code = ?').get(code) as Invite) || null;
}

export function getInviteById(id: string): Invite | null {
  const db = getDb();
  return (db.prepare('SELECT * FROM invites WHERE id = ?').get(id) as Invite) || null;
}

export function isInviteValid(invite: Invite): { valid: boolean; reason?: string } {
  const now = Math.floor(Date.now() / 1000);

  if (invite.is_disabled) {
    return { valid: false, reason: 'Invite has been disabled' };
  }

  if (invite.expires_at && invite.expires_at < now) {
    return { valid: false, reason: 'Invite has expired' };
  }

  if (invite.max_uses > 0 && invite.uses >= invite.max_uses) {
    return { valid: false, reason: 'Invite has reached maximum uses' };
  }

  return { valid: true };
}

export class InviteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InviteError';
  }
}

function applyInviteGrants(invite: Invite, userId: string, grantedBy?: string): void {
  const roleIds = JSON.parse(invite.role_ids || '[]') as string[];
  for (const roleId of roleIds) {
    assignRoleToUser(userId, roleId, grantedBy || invite.created_by);
  }

  const clientIds = JSON.parse(invite.client_ids || '[]') as string[];
  for (const clientId of clientIds) {
    authorizeUserForClient(clientId, userId, invite.created_by);
  }
}

// Consume one use of an invite for `userId`.
//
// The claim is a single conditional UPDATE, so the validity check and the
// increment cannot be separated by another request: when N registrations race
// for the last use, exactly one UPDATE reports a changed row and the others
// throw. Callers run this in the same transaction that inserts the user so a
// losing request leaves no account behind.
//
// With `deferGrants` (email-locked invites) the use is recorded but the
// invite's roles and client authorizations are withheld until
// completeEmailVerification() proves the registrant controls the mailbox.
export function useInvite(
  inviteId: string,
  userId: string,
  options: { grantedBy?: string; deferGrants?: boolean } = {}
): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.transaction(() => {
    const claimed = db
      .prepare(`
        UPDATE invites SET uses = uses + 1
        WHERE id = ?
          AND is_disabled = 0
          AND (expires_at IS NULL OR expires_at >= ?)
          AND (max_uses <= 0 OR uses < max_uses)
      `)
      .run(inviteId, now);

    if (claimed.changes !== 1) {
      const current = getInviteById(inviteId);
      if (!current) throw new InviteError('Invite not found');
      throw new InviteError(isInviteValid(current).reason || 'Invite is no longer valid');
    }

    const invite = getInviteById(inviteId)!;

    db.prepare(`
      INSERT INTO invite_uses (id, invite_id, user_id, used_at, grants_pending)
      VALUES (?, ?, ?, ?, ?)
    `).run(nanoid(), inviteId, userId, now, options.deferGrants ? 1 : 0);

    db.prepare('UPDATE users SET invited_by = ? WHERE id = ?').run(invite.created_by, userId);

    if (!options.deferGrants) {
      applyInviteGrants(invite, userId, options.grantedBy);
    }
  })();
}

// Grant whatever invites were held back for this user at registration.
// Invites that were disabled or deleted in the meantime grant nothing.
export function applyPendingInviteGrants(userId: string): number {
  const db = getDb();
  return db.transaction(() => {
    const pending = db
      .prepare('SELECT id, invite_id FROM invite_uses WHERE user_id = ? AND grants_pending = 1')
      .all(userId) as { id: string; invite_id: string }[];

    let applied = 0;
    for (const use of pending) {
      const invite = getInviteById(use.invite_id);
      if (invite && !invite.is_disabled) {
        applyInviteGrants(invite, userId);
        applied++;
      }
      db.prepare('UPDATE invite_uses SET grants_pending = 0 WHERE id = ?').run(use.id);
    }
    return applied;
  })();
}

// Mark the mailbox verified and release any invite grants that were waiting
// on it. Every email-verification path must go through this.
export function completeEmailVerification(userId: string): void {
  const db = getDb();
  db.transaction(() => {
    verifyEmail(userId);
    applyPendingInviteGrants(userId);
  })();
}

export function listInvites(options: {
  limit?: number;
  offset?: number;
  createdBy?: string;
  includeDisabled?: boolean;
}): { invites: Invite[]; total: number } {
  const db = getDb();
  const { limit = 20, offset = 0, createdBy, includeDisabled = false } = options;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (!includeDisabled) {
    conditions.push('is_disabled = 0');
  }

  if (createdBy) {
    conditions.push('created_by = ?');
    params.push(createdBy);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const { total } = db
    .prepare(`SELECT COUNT(*) as total FROM invites ${whereClause}`)
    .get(...params) as { total: number };

  const invites = db
    .prepare(`
      SELECT * FROM invites ${whereClause}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as Invite[];

  return { invites, total };
}

export function toPublicInvite(invite: Invite): PublicInvite {
  const db = getDb();
  const creator = db
    .prepare('SELECT id, email, display_name FROM users WHERE id = ?')
    .get(invite.created_by) as { id: string; email: string; display_name: string | null } | undefined;

  return {
    id: invite.id,
    code: invite.code,
    email: invite.email,
    roles: JSON.parse(invite.role_ids),
    maxUses: invite.max_uses,
    uses: invite.uses,
    expiresAt: invite.expires_at,
    createdAt: invite.created_at,
    isDisabled: Boolean(invite.is_disabled),
    title: invite.title,
    description: invite.description,
    clientIds: JSON.parse(invite.client_ids || '[]'),
    createdBy: creator
      ? { id: creator.id, email: creator.email, displayName: creator.display_name }
      : { id: invite.created_by, email: 'unknown', displayName: null },
  };
}

export function disableInvite(inviteId: string): void {
  const db = getDb();
  db.prepare('UPDATE invites SET is_disabled = 1 WHERE id = ?').run(inviteId);
}

export function enableInvite(inviteId: string): void {
  const db = getDb();
  db.prepare('UPDATE invites SET is_disabled = 0 WHERE id = ?').run(inviteId);
}

export function deleteInvite(inviteId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM invites WHERE id = ?').run(inviteId);
}

export function getInviteUses(inviteId: string): {
  userId: string;
  email: string;
  usedAt: number;
}[] {
  const db = getDb();
  return db
    .prepare(`
      SELECT iu.user_id, u.email, iu.used_at
      FROM invite_uses iu
      JOIN users u ON u.id = iu.user_id
      WHERE iu.invite_id = ?
      ORDER BY iu.used_at DESC
    `)
    .all(inviteId) as { userId: string; email: string; usedAt: number }[];
}
