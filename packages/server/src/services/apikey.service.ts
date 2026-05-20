import { nanoid } from 'nanoid';
import crypto from 'crypto';
import { getDb } from '../db/index.js';
import type { ApiKey, PublicApiKey } from '../types/index.js';

function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

export function createApiKey(options: {
  name: string;
  clientId?: string;
  scopes?: string[];
  expiresInDays?: number;
  createdBy: string;
}): { apiKey: ApiKey; key: string } {
  const db = getDb();
  const id = nanoid();
  const key = `ak_${nanoid(32)}`;
  const keyPrefix = key.slice(0, 10);
  const keyHash = hashApiKey(key);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = options.expiresInDays
    ? now + options.expiresInDays * 24 * 60 * 60
    : null;

  db.prepare(`
    INSERT INTO api_keys (id, name, key_hash, key_prefix, client_id, scopes, expires_at, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    options.name,
    keyHash,
    keyPrefix,
    options.clientId || null,
    JSON.stringify(options.scopes || ['user:read']),
    expiresAt,
    options.createdBy,
    now
  );

  const apiKey = db.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as ApiKey;
  return { apiKey, key };
}

export function validateApiKey(key: string): ApiKey | null {
  const db = getDb();
  const keyHash = hashApiKey(key);
  const now = Math.floor(Date.now() / 1000);

  const apiKey = db
    .prepare(`
      SELECT * FROM api_keys
      WHERE key_hash = ?
        AND is_disabled = 0
        AND (expires_at IS NULL OR expires_at > ?)
    `)
    .get(keyHash, now) as ApiKey | undefined;

  if (!apiKey) return null;

  // Update last used timestamp
  db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(now, apiKey.id);

  return apiKey;
}

export function getApiKeyById(id: string): ApiKey | null {
  const db = getDb();
  return (db.prepare('SELECT * FROM api_keys WHERE id = ?').get(id) as ApiKey) || null;
}

export function listApiKeys(options: {
  limit?: number;
  offset?: number;
  clientId?: string;
  createdBy?: string;
  includeDisabled?: boolean;
}): { apiKeys: ApiKey[]; total: number } {
  const db = getDb();
  const { limit = 20, offset = 0, clientId, createdBy, includeDisabled = false } = options;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (!includeDisabled) {
    conditions.push('is_disabled = 0');
  }

  if (clientId) {
    conditions.push('client_id = ?');
    params.push(clientId);
  }

  if (createdBy) {
    conditions.push('created_by = ?');
    params.push(createdBy);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const { total } = db
    .prepare(`SELECT COUNT(*) as total FROM api_keys ${whereClause}`)
    .get(...params) as { total: number };

  const apiKeys = db
    .prepare(`
      SELECT * FROM api_keys ${whereClause}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?
    `)
    .all(...params, limit, offset) as ApiKey[];

  return { apiKeys, total };
}

export function toPublicApiKey(apiKey: ApiKey): PublicApiKey {
  return {
    id: apiKey.id,
    name: apiKey.name,
    keyPrefix: apiKey.key_prefix,
    scopes: JSON.parse(apiKey.scopes),
    lastUsedAt: apiKey.last_used_at,
    expiresAt: apiKey.expires_at,
    isDisabled: Boolean(apiKey.is_disabled),
    createdAt: apiKey.created_at,
  };
}

export function disableApiKey(id: string): void {
  const db = getDb();
  db.prepare('UPDATE api_keys SET is_disabled = 1 WHERE id = ?').run(id);
}

export function deleteApiKey(id: string): void {
  const db = getDb();
  db.prepare('DELETE FROM api_keys WHERE id = ?').run(id);
}

export function hasScope(apiKey: ApiKey, requiredScope: string): boolean {
  const scopes = JSON.parse(apiKey.scopes) as string[];

  // `*` is a legacy synonym for `admin:*`. Renamed because a bare `*` in the
  // admin UI was easy to grant accidentally; `admin:*` makes the intent
  // explicit. Both names are still accepted on validation.
  if (scopes.includes('admin:*') || scopes.includes('*')) return true;

  if (scopes.includes(requiredScope)) return true;

  // Prefix match (e.g., `user:*` matches `user:read`)
  const [resource] = requiredScope.split(':');
  if (scopes.includes(`${resource}:*`)) return true;

  return false;
}
