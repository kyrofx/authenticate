import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { AuditLog } from '../types/index.js';

export type AuditAction =
  | 'user.login'
  | 'user.login_failed'
  | 'user.logout'
  | 'user.register'
  | 'user.password_reset_request'
  | 'user.password_reset_complete'
  | 'user.password_change'
  | 'user.email_verify'
  | 'user.totp_enable'
  | 'user.totp_disable'
  | 'user.profile_update'
  | 'user.sessions_revoke_all'
  | 'session.binding_mismatch'
  | 'user.avatar_upload'
  | 'user.avatar_remove'
  | 'user.lockout'
  | 'admin.user_create'
  | 'admin.user_update'
  | 'admin.user_delete'
  | 'admin.user_disable'
  | 'admin.user_enable'
  | 'admin.user_profile_update'
  | 'admin.user_role_assign'
  | 'admin.user_role_remove'
  | 'admin.client_create'
  | 'admin.client_update'
  | 'admin.client_authorize_user'
  | 'admin.client_revoke_user'
  | 'admin.settings_update_cors'
  | 'admin.client_delete'
  | 'admin.client_secret_rotate'
  | 'admin.client_background_upload'
  | 'admin.client_background_remove'
  | 'admin.settings_update_turnstile'
  | 'admin.invite_create'
  | 'admin.invite_delete'
  | 'admin.invite_disable'
  | 'admin.apikey_create'
  | 'admin.apikey_delete'
  | 'admin.apikey_disable'
  | 'oauth.authorize'
  | 'oauth.token'
  | 'oauth.revoke';

export interface AuditLogInput {
  userId?: string;
  action: AuditAction;
  resourceType?: string;
  resourceId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}

export function createAuditLog(input: AuditLogInput): AuditLog {
  const db = getDb();
  const id = nanoid();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, details, ip_address, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.userId || null,
    input.action,
    input.resourceType || null,
    input.resourceId || null,
    input.details ? JSON.stringify(input.details) : null,
    input.ipAddress || null,
    input.userAgent || null,
    now
  );

  return db.prepare('SELECT * FROM audit_logs WHERE id = ?').get(id) as AuditLog;
}

export function listAuditLogs(options: {
  limit?: number;
  offset?: number;
  userId?: string;
  action?: string;
  resourceType?: string;
  startDate?: number;
  endDate?: number;
}): { logs: AuditLog[]; total: number } {
  const db = getDb();
  const { limit = 50, offset = 0, userId, action, resourceType, startDate, endDate } =
    options;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (userId) {
    conditions.push('user_id = ?');
    params.push(userId);
  }

  if (action) {
    conditions.push('action LIKE ?');
    params.push(`${action}%`);
  }

  if (resourceType) {
    conditions.push('resource_type = ?');
    params.push(resourceType);
  }

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(endDate);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  const countQuery = `SELECT COUNT(*) as total FROM audit_logs ${whereClause}`;
  const { total } = db.prepare(countQuery).get(...params) as { total: number };

  const query = `
    SELECT * FROM audit_logs ${whereClause}
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);

  const logs = db.prepare(query).all(...params) as AuditLog[];

  return { logs, total };
}

export function getAuditLogById(id: string): AuditLog | null {
  const db = getDb();
  return (
    (db.prepare('SELECT * FROM audit_logs WHERE id = ?').get(id) as AuditLog) ||
    null
  );
}

export function cleanupOldAuditLogs(retentionDays: number = 90): number {
  const db = getDb();
  const cutoff = Math.floor(Date.now() / 1000) - retentionDays * 24 * 60 * 60;

  const result = db
    .prepare('DELETE FROM audit_logs WHERE created_at < ?')
    .run(cutoff);

  return result.changes;
}
