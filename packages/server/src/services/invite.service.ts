import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { Invite, PublicInvite, User } from '../types/index.js';
import { assignRoleToUser } from './user.service.js';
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

export function useInvite(inviteId: string, userId: string, grantedBy?: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const invite = getInviteById(inviteId);

  if (!invite) {
    throw new Error('INVITE_NOT_FOUND');
  }

  const validity = isInviteValid(invite);
  if (!validity.valid) {
    throw new Error(validity.reason || 'INVITE_INVALID');
  }

  db.transaction(() => {
    // Record invite use
    db.prepare(`
      INSERT INTO invite_uses (id, invite_id, user_id, used_at)
      VALUES (?, ?, ?, ?)
    `).run(nanoid(), inviteId, userId, now);

    // Increment uses counter
    db.prepare('UPDATE invites SET uses = uses + 1 WHERE id = ?').run(inviteId);

    // Update user's invited_by field
    db.prepare('UPDATE users SET invited_by = ? WHERE id = ?').run(invite.created_by, userId);

    // Assign roles from invite
    const roleIds = JSON.parse(invite.role_ids) as string[];
    for (const roleId of roleIds) {
      assignRoleToUser(userId, roleId, grantedBy || invite.created_by);
    }

    // Auto-authorize user for specified OAuth clients
    const clientIds = JSON.parse(invite.client_ids || '[]') as string[];
    for (const clientId of clientIds) {
      authorizeUserForClient(clientId, userId, invite.created_by);
    }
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
