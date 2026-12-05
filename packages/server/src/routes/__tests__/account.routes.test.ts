import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import fs from 'fs';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import * as jose from 'jose';
import { nanoid } from 'nanoid';

// Before ../../config is imported: keep avatar uploads out of the
// repository's data/ folder.
vi.hoisted(() => {
  process.env.DATABASE_PATH = `${process.env.TMPDIR || '/tmp'}/aegis-test-account-${process.pid}/auth.db`;
});

import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import { config } from '../../config.js';
import { loadSigningKeyPair } from '../../oidc/keys.js';
import { SQLiteAdapter } from '../../oidc/adapter.js';
import { createUser, disableUser, getUserById, publicAvatarUrl, updateUserProfile } from '../../services/user.service.js';
import { createClient } from '../../services/client.service.js';
import { authorizeUserForClient } from '../../services/client-authorization.service.js';
import accountRoutes, { detectImageExtension } from '../account.routes.js';
import { avatarsDir } from '../auth.routes.js';
import type { OAuthClient, User } from '../../types/index.js';

const now = () => Math.floor(Date.now() / 1000);

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex'),
]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);

async function sign(
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { typ: 'at+jwt' },
  key = loadSigningKeyPair().privateKey
): Promise<string> {
  return new jose.SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', ...header })
    .sign(key);
}

describe('account API', () => {
  let server: Server;
  let base: string;
  let user: User;
  let other: User;
  let client: OAuthClient;

  beforeAll(async () => {
    const app = express();
    app.use('/api/account', accountRoutes);
    app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: err.message });
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(path.dirname(path.dirname(avatarsDir)), { recursive: true, force: true });
  });

  beforeEach(async () => {
    setupTestDb();
    user = await createUser('account@example.com', 'Passw0rd-Account', { emailVerified: true });
    other = await createUser('other@example.com', 'Passw0rd-Other', { emailVerified: true });
    updateUserProfile(other.id, { username: 'taken' });
    client = createClient({
      name: 'Panoptes',
      redirectUris: ['dog.kyro.panoptes://oauth/callback'],
      tokenEndpointAuthMethod: 'none',
      scope: 'openid profile email offline_access profile:write',
    }).client;
    authorizeUserForClient(client.id, user.id);
    const grantId = nanoid();
    await new SQLiteAdapter('Grant').upsert(
      grantId,
      { accountId: user.id, clientId: client.client_id, kind: 'Grant', jti: grantId },
      3600
    );
  });

  afterEach(() => {
    teardownTestDb();
  });

  function claims(overrides: Record<string, unknown> = {}) {
    return {
      iss: config.OIDC_ISSUER,
      aud: config.OIDC_ISSUER,
      sub: user.id,
      client_id: client.client_id,
      scope: 'openid profile email offline_access profile:write',
      jti: nanoid(),
      iat: now(),
      exp: now() + 600,
      ...overrides,
    };
  }

  function call(method: string, urlPath: string, token: string | null, init: RequestInit = {}) {
    return fetch(`${base}/api/account${urlPath}`, {
      method,
      ...init,
      headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
    });
  }

  function patch(token: string, body: unknown) {
    return call('PATCH', '/profile', token, {
      headers: { 'content-type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  }

  function upload(token: string, data: Buffer, type = 'image/jpeg', field = 'file') {
    const form = new FormData();
    form.append(field, new Blob([data], { type }), 'avatar.jpg');
    return call('POST', '/avatar', token, { body: form });
  }

  async function expectInvalidToken(res: Response) {
    expect(res.status).toBe(401);
    expect(res.headers.get('www-authenticate')).toBe('Bearer error="invalid_token"');
    expect(await res.json()).toEqual({ error: 'invalid_token' });
  }

  describe('authentication', () => {
    it('accepts a valid token and returns the profile', async () => {
      updateUserProfile(user.id, { display_name: 'Ada', avatar_url: '/uploads/avatars/a.png' });
      const res = await call('GET', '/profile', await sign(claims()));
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
      const body = await res.json() as Record<string, unknown>;
      expect(Object.keys(body)).toEqual([
        'id', 'email', 'emailVerified', 'username', 'displayName', 'firstName', 'lastName', 'bio', 'avatarUrl', 'updatedAt',
      ]);
      expect(body).toMatchObject({
        id: user.id,
        email: 'account@example.com',
        emailVerified: true,
        displayName: 'Ada',
        avatarUrl: 'https://auth.test/uploads/avatars/a.png',
      });
      expect(new Date(body.updatedAt as string).toISOString()).toBe(body.updatedAt);
    });

    it('leaves out the email for tokens without the email scope', async () => {
      const res = await call('GET', '/profile', await sign(claims({ scope: 'openid profile' })));
      expect(res.status).toBe(200);
      const body = await res.json() as Record<string, unknown>;
      expect(body).not.toHaveProperty('email');
      expect(body).not.toHaveProperty('emailVerified');
    });

    it('rejects a missing or malformed Authorization header', async () => {
      const missing = await call('GET', '/profile', null);
      expect(missing.status).toBe(401);
      expect(missing.headers.get('www-authenticate')).toBe('Bearer');
      await expectInvalidToken(await call('GET', '/profile', null, { headers: { authorization: 'Basic abc' } }));
      await expectInvalidToken(await call('GET', '/profile', null, {
        headers: { authorization: `Bearer ${await sign(claims())} extra` },
      }));
    });

    it('rejects a token for another audience', async () => {
      await expectInvalidToken(await call('GET', '/profile', await sign(claims({ aud: 'https://panoptes.kyro.dog' }))));
    });

    it('rejects a token from another issuer', async () => {
      await expectInvalidToken(await call('GET', '/profile', await sign(claims({ iss: 'https://evil.example' }))));
    });

    it('rejects an expired token, allowing 30 seconds of clock skew', async () => {
      await expectInvalidToken(await call('GET', '/profile', await sign(claims({ iat: now() - 7200, exp: now() - 60 }))));
      const withinLeeway = await call('GET', '/profile', await sign(claims({ iat: now() - 600, exp: now() - 5 })));
      expect(withinLeeway.status).toBe(200);
      await expectInvalidToken(await call('GET', '/profile', await sign(claims({ nbf: now() + 120 }))));
    });

    it('rejects ID tokens (typ other than at+jwt)', async () => {
      await expectInvalidToken(await call('GET', '/profile', await sign(claims(), { typ: 'JWT' })));
    });

    it('rejects alg none and HS256 signed with the public key', async () => {
      const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const unsigned = `${b64({ alg: 'none', typ: 'at+jwt' })}.${b64(claims())}.`;
      await expectInvalidToken(await call('GET', '/profile', unsigned));

      const publicPem = loadSigningKeyPair().publicKey.export({ type: 'spki', format: 'pem' }) as string;
      const confused = await new jose.SignJWT(claims())
        .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
        .sign(new TextEncoder().encode(publicPem));
      await expectInvalidToken(await call('GET', '/profile', confused));
    });

    it('rejects a tampered token and one signed by another key', async () => {
      const [header, , signature] = (await sign(claims())).split('.');
      const forgedPayload = Buffer.from(JSON.stringify(claims({ sub: other.id }))).toString('base64url');
      await expectInvalidToken(await call('GET', '/profile', `${header}.${forgedPayload}.${signature}`));

      const { privateKey } = await jose.generateKeyPair('RS256');
      await expectInvalidToken(await call('GET', '/profile', await sign(claims(), { typ: 'at+jwt' }, privateKey as never)));
    });

    it('rejects deleted, disabled and locked accounts', async () => {
      const token = await sign(claims());
      getTestDb().prepare('UPDATE users SET lockout_until = ? WHERE id = ?').run(now() + 600, user.id);
      await expectInvalidToken(await call('GET', '/profile', token));
      getTestDb().prepare('UPDATE users SET lockout_until = NULL WHERE id = ?').run(user.id);

      disableUser(user.id);
      await expectInvalidToken(await call('GET', '/profile', token));

      getTestDb().pragma('foreign_keys = OFF');
      getTestDb().prepare('DELETE FROM users WHERE id = ?').run(user.id);
      await expectInvalidToken(await call('GET', '/profile', token));
    });

    it('rejects client-credentials and sender-constrained tokens', async () => {
      await expectInvalidToken(await call('GET', '/profile', await sign(claims({ sub: client.client_id }))));
      await expectInvalidToken(await call('GET', '/profile', await sign(claims({ cnf: { jkt: 'thumbprint' } }))));
    });

    it('answers a missing scope with 403 insufficient_scope', async () => {
      const readOnly = await sign(claims({ scope: 'openid email' }));
      const get = await call('GET', '/profile', readOnly);
      expect(get.status).toBe(403);
      expect(get.headers.get('www-authenticate')).toBe('Bearer error="insufficient_scope", scope="profile"');
      expect(await get.json()).toEqual({ error: 'insufficient_scope', scope: 'profile' });

      const profileOnly = await sign(claims({ scope: 'openid profile email' }));
      for (const res of [
        await patch(profileOnly, { bio: 'x' }),
        await upload(profileOnly, JPEG),
        await call('DELETE', '/avatar', profileOnly),
      ]) {
        expect(res.status).toBe(403);
        expect(res.headers.get('www-authenticate')).toBe('Bearer error="insufficient_scope", scope="profile:write"');
      }
    });
  });

  describe('PATCH /profile', () => {
    it('updates the given fields, clears null ones and audit-logs the client', async () => {
      updateUserProfile(user.id, { first_name: 'Old', last_name: 'Name' });
      const token = await sign(claims());
      const res = await patch(token, { username: 'Ada_1', displayName: 'Ada', bio: 'Hi', firstName: null });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        username: 'ada_1',
        displayName: 'Ada',
        bio: 'Hi',
        firstName: null,
        lastName: 'Name',
      });

      const log = getTestDb()
        .prepare("SELECT * FROM audit_logs WHERE action = 'user.profile_update' AND user_id = ?")
        .get(user.id) as { details: string };
      const details = JSON.parse(log.details);
      expect(details).toEqual({
        via: 'account_api',
        clientId: client.client_id,
        fields: ['username', 'displayName', 'firstName', 'bio'],
      });
      expect(log.details).not.toContain(token);
    });

    it('validates input with the dashboard limits and rejects unknown keys', async () => {
      const token = await sign(claims());
      for (const body of [
        { displayName: 'x'.repeat(101) },
        { firstName: 'x'.repeat(51) },
        { bio: 'x'.repeat(501) },
        { username: 'ab' },
        { username: 'has space' },
        { bio: 42 },
        { phone: '123' },
        { isAdmin: true },
        ['bio'],
      ]) {
        const res = await patch(token, body);
        expect(res.status, JSON.stringify(body)).toBe(400);
        const json = await res.json() as { error: string; details: unknown[] };
        expect(json.error).toBe('Invalid input');
        expect(Array.isArray(json.details)).toBe(true);
      }
      const malformed = await patch(token, '{"bio":');
      expect(malformed.status).toBe(400);
      expect(getUserById(user.id)!.bio).toBeNull();
    });

    it('answers a username that is taken with 409', async () => {
      const res = await patch(await sign(claims()), { username: 'Taken' });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'Username already taken' });
    });
  });

  describe('avatar', () => {
    it('stores a valid image under the detected type and replaces the old one', async () => {
      const token = await sign(claims());
      const first = await upload(token, PNG, 'image/jpeg');
      expect(first.status).toBe(200);
      const firstUrl = (await first.json() as { avatarUrl: string }).avatarUrl;
      expect(firstUrl).toMatch(new RegExp(`^https://auth\\.test/uploads/avatars/${user.id}-[A-Za-z0-9_-]{12}\\.png$`));
      const firstFile = path.join(avatarsDir, path.basename(firstUrl));
      expect(fs.readFileSync(firstFile)).toEqual(PNG);

      const second = await upload(token, JPEG, 'image/png');
      expect(second.status).toBe(200);
      const secondUrl = (await second.json() as { avatarUrl: string }).avatarUrl;
      expect(secondUrl.endsWith('.jpg')).toBe(true);
      expect(fs.existsSync(firstFile)).toBe(false);

      const log = getTestDb()
        .prepare("SELECT details FROM audit_logs WHERE action = 'user.avatar_upload' AND user_id = ?")
        .get(user.id) as { details: string };
      expect(JSON.parse(log.details)).toEqual({ via: 'account_api', clientId: client.client_id });

      const removed = await call('DELETE', '/avatar', token);
      expect(removed.status).toBe(200);
      expect((await removed.json() as { avatarUrl: unknown }).avatarUrl).toBeNull();
      expect(fs.existsSync(path.join(avatarsDir, path.basename(secondUrl)))).toBe(false);
    });

    it('rejects files whose bytes are not an accepted image, whatever the declared type', async () => {
      const token = await sign(claims());
      for (const data of [
        Buffer.from('<html><script>alert(1)</script></html>'),
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        Buffer.from([0xff, 0xd8]),
      ]) {
        const res = await upload(token, data, 'image/png');
        expect(res.status).toBe(400);
        expect((await res.json() as { error: string }).error).toBe('Invalid input');
      }
      expect(getUserById(user.id)!.avatar_url).toBeNull();
      expect(fs.existsSync(avatarsDir) ? fs.readdirSync(avatarsDir).filter((f) => f.startsWith(user.id)) : []).toEqual([]);
    });

    it('rejects a missing file, another field name and an oversized file', async () => {
      const token = await sign(claims());
      expect((await call('POST', '/avatar', token)).status).toBe(400);
      expect((await upload(token, JPEG, 'image/jpeg', 'avatar')).status).toBe(400);
      const big = Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]);
      const res = await upload(token, big);
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'Invalid input' });
    });

    it('detects image types from magic bytes', () => {
      expect(detectImageExtension(JPEG)).toBe('.jpg');
      expect(detectImageExtension(PNG)).toBe('.png');
      expect(detectImageExtension(Buffer.from('GIF89a......'))).toBe('.gif');
      expect(detectImageExtension(Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe('.webp');
      expect(detectImageExtension(Buffer.from('RIFF\u0000\u0000\u0000\u0000WAVEfmt '))).toBeNull();
      expect(detectImageExtension(Buffer.alloc(0))).toBeNull();
    });
  });

  describe('publicAvatarUrl (picture claim)', () => {
    it('makes stored avatar paths absolute against BASE_URL', () => {
      expect(publicAvatarUrl('/uploads/avatars/a.png')).toBe('https://auth.test/uploads/avatars/a.png');
      expect(publicAvatarUrl('https://cdn.example/a.png')).toBe('https://cdn.example/a.png');
      expect(publicAvatarUrl('http://cdn.example/a.png')).toBeNull();
      expect(publicAvatarUrl('javascript:alert(1)')).toBeNull();
      expect(publicAvatarUrl(null)).toBeNull();
      expect(publicAvatarUrl('')).toBeNull();
    });
  });

  // Last: the limiter's counters live for the whole file.
  describe('rate limiting', () => {
    it('answers with JSON 429 once the per-IP budget is spent', async () => {
      const token = await sign(claims());
      let res: Response | undefined;
      for (let i = 0; i <= config.RATE_LIMIT_MAX_REQUESTS; i++) {
        res = await call('GET', '/profile', token);
        if (res.status === 429) break;
      }
      expect(res!.status).toBe(429);
      expect(await res!.json()).toEqual({ error: 'Too many requests. Try again later.' });
    });
  });
});
