import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { Adapter, AdapterPayload } from 'oidc-provider';

const types = [
  'Session',
  'AccessToken',
  'AuthorizationCode',
  'RefreshToken',
  'DeviceCode',
  'ClientCredentials',
  'Client',
  'InitialAccessToken',
  'RegistrationAccessToken',
  'Interaction',
  'ReplayDetection',
  'PushedAuthorizationRequest',
  'Grant',
  'BackchannelAuthenticationRequest',
] as const;

type ModelType = (typeof types)[number];

function grantKeyFor(id: string): string {
  return `grant:${id}`;
}

function userCodeKeyFor(userCode: string): string {
  return `userCode:${userCode}`;
}

function uidKeyFor(uid: string): string {
  return `uid:${uid}`;
}

export class SQLiteAdapter implements Adapter {
  private type: ModelType;

  constructor(name: string) {
    this.type = name as ModelType;
  }

  async upsert(
    id: string,
    payload: AdapterPayload,
    expiresIn?: number
  ): Promise<void> {
    const db = getDb();
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = expiresIn ? now + expiresIn : null;

    const existing = db
      .prepare('SELECT id FROM oidc_payloads WHERE id = ? AND type = ?')
      .get(id, this.type);

    if (existing) {
      db.prepare(
        `
        UPDATE oidc_payloads SET
          payload = ?,
          grant_id = ?,
          user_code = ?,
          uid = ?,
          expires_at = ?
        WHERE id = ? AND type = ?
      `
      ).run(
        JSON.stringify(payload),
        payload.grantId || null,
        payload.userCode || null,
        payload.uid || null,
        expiresAt,
        id,
        this.type
      );
    } else {
      db.prepare(
        `
        INSERT INTO oidc_payloads (id, type, payload, grant_id, user_code, uid, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        id,
        this.type,
        JSON.stringify(payload),
        payload.grantId || null,
        payload.userCode || null,
        payload.uid || null,
        expiresAt,
        now
      );
    }
  }

  async find(id: string): Promise<AdapterPayload | undefined> {
    const db = getDb();
    const now = Math.floor(Date.now() / 1000);

    const row = db
      .prepare(
        `
      SELECT payload, consumed_at FROM oidc_payloads
      WHERE id = ? AND type = ? AND (expires_at IS NULL OR expires_at > ?)
    `
      )
      .get(id, this.type, now) as
      | { payload: string; consumed_at: number | null }
      | undefined;

    if (!row) return undefined;

    const payload = JSON.parse(row.payload) as AdapterPayload;
    if (row.consumed_at) {
      payload.consumed = true;
    }

    return payload;
  }

  async findByUserCode(userCode: string): Promise<AdapterPayload | undefined> {
    const db = getDb();
    const now = Math.floor(Date.now() / 1000);

    const row = db
      .prepare(
        `
      SELECT payload, consumed_at FROM oidc_payloads
      WHERE user_code = ? AND type = ? AND (expires_at IS NULL OR expires_at > ?)
    `
      )
      .get(userCode, this.type, now) as
      | { payload: string; consumed_at: number | null }
      | undefined;

    if (!row) return undefined;

    const payload = JSON.parse(row.payload) as AdapterPayload;
    if (row.consumed_at) {
      payload.consumed = true;
    }

    return payload;
  }

  async findByUid(uid: string): Promise<AdapterPayload | undefined> {
    const db = getDb();
    const now = Math.floor(Date.now() / 1000);

    const row = db
      .prepare(
        `
      SELECT payload, consumed_at FROM oidc_payloads
      WHERE uid = ? AND type = ? AND (expires_at IS NULL OR expires_at > ?)
    `
      )
      .get(uid, this.type, now) as
      | { payload: string; consumed_at: number | null }
      | undefined;

    if (!row) return undefined;

    const payload = JSON.parse(row.payload) as AdapterPayload;
    if (row.consumed_at) {
      payload.consumed = true;
    }

    return payload;
  }

  async consume(id: string): Promise<void> {
    const db = getDb();
    const now = Math.floor(Date.now() / 1000);

    db.prepare(
      'UPDATE oidc_payloads SET consumed_at = ? WHERE id = ? AND type = ?'
    ).run(now, id, this.type);
  }

  async destroy(id: string): Promise<void> {
    const db = getDb();
    db.prepare('DELETE FROM oidc_payloads WHERE id = ? AND type = ?').run(
      id,
      this.type
    );
  }

  async revokeByGrantId(grantId: string): Promise<void> {
    const db = getDb();
    db.prepare('DELETE FROM oidc_payloads WHERE grant_id = ?').run(grantId);
  }
}

export function cleanupExpiredPayloads(): number {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const result = db
    .prepare('DELETE FROM oidc_payloads WHERE expires_at IS NOT NULL AND expires_at < ?')
    .run(now);

  return result.changes;
}

// Revoke every OIDC grant (and therefore every refresh token / access token
// bound to those grants) belonging to a given account. Used by "sign out
// everywhere", password reset and password change so that recovering an
// account also cuts off tokens already handed to relying parties.
export function revokeAllUserOidcGrants(userId: string): number {
  const db = getDb();
  // Single transaction: collapse the previous N+1 per-grant delete loop into
  // set-based DELETEs against a sub-select on accountId. better-sqlite3 is
  // synchronous, and the original loop blocked the event loop for users with
  // many issued grants.
  const txn = db.transaction((accountId: string) => {
    const tokensByGrant = db
      .prepare(`
        DELETE FROM oidc_payloads
        WHERE grant_id IN (
          SELECT id FROM oidc_payloads
          WHERE type = 'Grant' AND json_extract(payload, '$.accountId') = ?
        )
      `)
      .run(accountId);

    const grants = db
      .prepare("DELETE FROM oidc_payloads WHERE type = 'Grant' AND json_extract(payload, '$.accountId') = ?")
      .run(accountId);

    // Defense in depth: any payload that references the account directly
    // (Session / tokens / codes without a grant_id back-reference).
    const direct = db
      .prepare(`DELETE FROM oidc_payloads WHERE type IN (${ACCOUNT_BOUND_TYPES}) AND json_extract(payload, '$.accountId') = ?`)
      .run(accountId);

    // JWT access tokens are stateless, so deleting rows cannot recall them.
    // Record a cut-off: token verification treats anything issued at or
    // before this instant as revoked.
    db.prepare('UPDATE users SET tokens_revoked_at = ? WHERE id = ?')
      .run(Math.floor(Date.now() / 1000), accountId);

    return tokensByGrant.changes + grants.changes + direct.changes;
  });

  return txn(userId) as number;
}

const ACCOUNT_BOUND_TYPES =
  "'Session','RefreshToken','AccessToken','AuthorizationCode','DeviceCode','BackchannelAuthenticationRequest'";
const CLIENT_BOUND_TOKEN_TYPES =
  "'RefreshToken','AccessToken','AuthorizationCode','DeviceCode','BackchannelAuthenticationRequest'";

// Revoke one account's grants and tokens for a single client. Called when an
// administrator withdraws the user's authorization for that client, so
// existing refresh tokens stop working immediately instead of at expiry.
// `oauthClientId` is the public OAuth client_id, not the internal row id.
export function revokeUserOidcGrantsForClient(userId: string, oauthClientId: string): number {
  const db = getDb();
  const txn = db.transaction((accountId: string, clientId: string) => {
    const tokensByGrant = db
      .prepare(`
        DELETE FROM oidc_payloads
        WHERE grant_id IN (
          SELECT id FROM oidc_payloads
          WHERE type = 'Grant'
            AND json_extract(payload, '$.accountId') = ?
            AND json_extract(payload, '$.clientId') = ?
        )
      `)
      .run(accountId, clientId);

    const grants = db
      .prepare(`
        DELETE FROM oidc_payloads
        WHERE type = 'Grant'
          AND json_extract(payload, '$.accountId') = ?
          AND json_extract(payload, '$.clientId') = ?
      `)
      .run(accountId, clientId);

    const direct = db
      .prepare(`
        DELETE FROM oidc_payloads
        WHERE type IN (${CLIENT_BOUND_TOKEN_TYPES})
          AND json_extract(payload, '$.accountId') = ?
          AND json_extract(payload, '$.clientId') = ?
      `)
      .run(accountId, clientId);

    return tokensByGrant.changes + grants.changes + direct.changes;
  });

  return txn(userId, oauthClientId) as number;
}

// Whether the account still holds an unexpired grant for the client.
export function hasActiveGrant(userId: string, oauthClientId: string): boolean {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const row = db
    .prepare(`
      SELECT 1 FROM oidc_payloads
      WHERE type = 'Grant'
        AND (expires_at IS NULL OR expires_at > ?)
        AND json_extract(payload, '$.accountId') = ?
        AND json_extract(payload, '$.clientId') = ?
      LIMIT 1
    `)
    .get(now, userId, oauthClientId);
  return Boolean(row);
}
