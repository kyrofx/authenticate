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
