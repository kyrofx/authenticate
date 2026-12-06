import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import * as jose from 'jose';

// Before ../../config is imported: one extra API besides the issuer, and an
// uploads directory that is not the repository's data/ folder.
vi.hoisted(() => {
  process.env.OIDC_RESOURCE_SERVERS = 'https://panoptes.test';
  process.env.DATABASE_PATH = `${process.env.TMPDIR || '/tmp'}/aegis-test-ri-${process.pid}/auth.db`;
});

import { setupTestDb, teardownTestDb } from '../../__tests__/helpers.js';
import { config } from '../../config.js';
import { createOidcProvider, resourceServerScope } from '../provider.js';
import { createInteractionRoutes } from '../../routes/interaction.routes.js';
import accountRoutes from '../../routes/account.routes.js';
import { createUser, updateUserProfile } from '../../services/user.service.js';
import { createClient } from '../../services/client.service.js';
import { authorizeUserForClient } from '../../services/client-authorization.service.js';
import type { OAuthClient, User } from '../../types/index.js';

// Drives the real provider, interaction routes and account API over HTTP the
// way the Panoptes app does: public PKCE client, two resource indicators.

const ISSUER = 'https://auth.test';
const PANOPTES = 'https://panoptes.test';
const REDIRECT_URI = 'dog.kyro.panoptes://oauth/callback';
const PASSWORD = 'Passw0rd-Resource';
const SCOPE = 'openid profile email offline_access profile:write';

class CookieJar {
  private cookies = new Map<string, string>();

  store(res: Response): void {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attrs.some((a) => /^\s*expires=Thu, 01 Jan 1970/i.test(a) || /^\s*max-age=0\b/i.test(a));
      if (expired || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  header(): string {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  }
}

describe('resource indicators and the account API (end to end)', () => {
  let server: Server;
  let base: string;
  let user: User;
  let client: OAuthClient;
  let viewsDir: string;

  beforeAll(async () => {
    setupTestDb();
    user = await createUser('panoptes@example.com', PASSWORD, { emailVerified: true });
    updateUserProfile(user.id, { avatar_url: '/uploads/avatars/existing.png', display_name: 'Pan' });
    client = createClient({
      name: 'Panoptes',
      redirectUris: [REDIRECT_URI],
      grantTypes: ['authorization_code', 'refresh_token'],
      responseTypes: ['code'],
      scope: SCOPE,
      tokenEndpointAuthMethod: 'none',
      isFirstParty: true,
      applicationType: 'native',
    }).client;
    authorizeUserForClient(client.id, user.id);

    // Minimal view engine: report which page was rendered.
    viewsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-test-views-'));
    for (const view of ['login', 'consent', 'error']) fs.writeFileSync(path.join(viewsDir, `${view}.ejs`), '');
    const provider = await createOidcProvider();
    const app = express();
    app.set('views', viewsDir);
    app.set('view engine', 'ejs');
    app.engine('ejs', (file: string, options: object, cb: (err: Error | null, html?: string) => void) => {
      const locals = options as Record<string, unknown>;
      cb(null, JSON.stringify({ view: path.basename(file, '.ejs'), message: locals.message ?? locals.error ?? null }));
    });
    app.use('/api/account', accountRoutes);
    app.use('/interaction', createInteractionRoutes(provider));
    app.use(provider.callback());

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    teardownTestDb();
    fs.rmSync(viewsDir, { recursive: true, force: true });
  });

  // Same-origin path for a Location the provider built from the issuer.
  function local(location: string): string {
    const url = new URL(location, ISSUER);
    return `${base}${url.pathname}${url.search}`;
  }

  async function get(jar: CookieJar, url: string): Promise<Response> {
    const res = await fetch(url, { redirect: 'manual', headers: { cookie: jar.header() } });
    jar.store(res);
    return res;
  }

  async function postForm(jar: CookieJar, url: string, body: Record<string, string>): Promise<Response> {
    const res = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { cookie: jar.header(), 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
    });
    jar.store(res);
    return res;
  }

  function token(params: Record<string, string | string[]>): Promise<Response> {
    const body = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      for (const v of Array.isArray(value) ? value : [value]) body.append(key, v);
    }
    return fetch(`${base}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
  }

  // Runs /authorize through sign-in (and consent when prompted) and returns
  // the authorization code, the PKCE verifier and how many consent screens
  // were shown.
  async function authorize(options: { resources?: string[]; prompt?: string; scope?: string } = {}) {
    const jar = new CookieJar();
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const params = new URLSearchParams({
      client_id: client.client_id,
      response_type: 'code',
      redirect_uri: REDIRECT_URI,
      scope: options.scope ?? SCOPE,
      state: 'state-1',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    if (options.prompt) params.set('prompt', options.prompt);
    for (const r of options.resources ?? []) params.append('resource', r);

    let res = await get(jar, `${base}/auth?${params}`);
    let consentScreens = 0;
    for (let step = 0; step < 10; step++) {
      expect([302, 303]).toContain(res.status);
      const location = res.headers.get('location')!;
      if (location.startsWith(REDIRECT_URI)) {
        const callback = new URL(location);
        return { callback, verifier, consentScreens };
      }
      const interaction = /\/interaction\/([^/?]+)/.exec(location);
      if (interaction) {
        const uid = interaction[1];
        const page = await get(jar, local(location));
        const rendered = JSON.parse(await page.text()) as { view: string; message: string | null };
        expect(page.status, JSON.stringify(rendered)).toBe(200);
        if (rendered.view === 'login') {
          const login = await postForm(jar, `${base}/interaction/${uid}/login`, { email: user.email, password: PASSWORD });
          expect([302, 303], await login.clone().text()).toContain(login.status);
          res = await get(jar, local(login.headers.get('location')!));
          continue;
        }
        expect(rendered.view).toBe('consent');
        consentScreens += 1;
        const consent = await postForm(jar, `${base}/interaction/${uid}/consent`, {});
        expect([302, 303]).toContain(consent.status);
        res = await get(jar, local(consent.headers.get('location')!));
        continue;
      }
      res = await get(jar, local(location));
    }
    throw new Error('authorization did not complete');
  }

  async function exchange(code: string, verifier: string, resource?: string) {
    const res = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: REDIRECT_URI,
      client_id: client.client_id,
      ...(resource ? { resource } : {}),
    });
    return { status: res.status, body: await res.json() as Record<string, string> };
  }

  async function refresh(refreshToken: string, resource?: string) {
    const res = await token({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: client.client_id,
      ...(resource ? { resource } : {}),
    });
    return { status: res.status, body: await res.json() as Record<string, string> };
  }

  function account(accessToken: string, init: RequestInit = {}) {
    return fetch(`${base}/api/account/profile`, {
      ...init,
      headers: { authorization: `Bearer ${accessToken}`, ...(init.headers ?? {}) },
    });
  }

  it('allowlists resource servers', () => {
    expect(config.OIDC_ISSUER).toBe(ISSUER);
    expect(resourceServerScope(ISSUER)).toContain('profile:write');
    expect(resourceServerScope(PANOPTES)).toBe('openid profile email offline_access');
    expect(resourceServerScope(`${PANOPTES}/`)).toBeUndefined();
    expect(resourceServerScope('https://evil.example')).toBeUndefined();
  });

  it('refuses an unknown resource at the authorization endpoint', async () => {
    const jar = new CookieJar();
    const params = new URLSearchParams({
      client_id: client.client_id,
      response_type: 'code',
      redirect_uri: REDIRECT_URI,
      scope: 'openid profile',
      code_challenge: crypto.createHash('sha256').update('x'.repeat(43)).digest('base64url'),
      code_challenge_method: 'S256',
      resource: 'https://evil.example',
    });
    const res = await get(jar, `${base}/auth?${params}`);
    const location = new URL(res.headers.get('location')!);
    expect(location.href.startsWith(REDIRECT_URI)).toBe(true);
    expect(location.searchParams.get('error')).toBe('invalid_target');
  });

  it('refuses an unknown resource at the token endpoint', async () => {
    const { client: service, clientSecret } = createClient({
      name: 'Service',
      redirectUris: ['https://service.example/cb'],
      grantTypes: ['authorization_code', 'client_credentials'],
    });
    const basic = Buffer.from(`${service.client_id}:${clientSecret}`).toString('base64');
    const call = (resource: string) => fetch(`${base}/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${basic}` },
      body: new URLSearchParams({ grant_type: 'client_credentials', resource }),
    });

    const rejected = await call('https://evil.example');
    expect(rejected.status).toBe(400);
    expect((await rejected.json() as { error: string }).error).toBe('invalid_target');

    const allowed = await call(PANOPTES);
    expect(allowed.status).toBe(200);
    const { access_token } = await allowed.json() as { access_token: string };
    expect(jose.decodeJwt(access_token).aud).toBe(PANOPTES);
  });

  it('issues one audience per token; the refresh token can mint either', async () => {
    const { callback, verifier, consentScreens } = await authorize({ resources: [PANOPTES, ISSUER], prompt: 'consent' });
    expect(consentScreens).toBeGreaterThanOrEqual(1);
    const code = callback.searchParams.get('code')!;
    expect(code).toBeTruthy();

    // Code exchange for the Panoptes API.
    const first = await exchange(code, verifier, PANOPTES);
    expect(first.status).toBe(200);
    expect(first.body.refresh_token).toBeTruthy();
    const panoptesToken = jose.decodeJwt(first.body.access_token);
    expect(jose.decodeProtectedHeader(first.body.access_token).typ).toBe('at+jwt');
    expect(panoptesToken.aud).toBe(PANOPTES);
    expect(panoptesToken.scope).toBe('openid profile email offline_access');
    expect((await account(first.body.access_token)).status).toBe(401);

    // Refresh for the account API.
    const second = await refresh(first.body.refresh_token, ISSUER);
    expect(second.status).toBe(200);
    const accountToken = jose.decodeJwt(second.body.access_token);
    expect(accountToken.aud).toBe(ISSUER);
    expect(String(accountToken.scope).split(' ')).toEqual(expect.arrayContaining(['profile', 'profile:write', 'email']));
    expect(accountToken.exp! - accountToken.iat!).toBe(3600);

    const profile = await account(second.body.access_token);
    expect(profile.status).toBe(200);
    expect(await profile.json()).toMatchObject({
      id: user.id,
      email: user.email,
      displayName: 'Pan',
      avatarUrl: `${ISSUER}/uploads/avatars/existing.png`,
    });

    const patched = await account(second.body.access_token, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bio: 'Watching.' }),
    });
    expect(patched.status).toBe(200);
    expect((await patched.json() as { bio: string }).bio).toBe('Watching.');

    // And back to the Panoptes API with the rotated refresh token.
    const third = await refresh(second.body.refresh_token, PANOPTES);
    expect(third.status).toBe(200);
    expect(jose.decodeJwt(third.body.access_token).aud).toBe(PANOPTES);

    // Without `resource` the openid scope yields an opaque UserInfo token.
    const fourth = await refresh(third.body.refresh_token);
    expect(fourth.status, JSON.stringify(fourth.body)).toBe(200);
    expect(fourth.body.access_token.split('.')).toHaveLength(1);

    // A resource that was not requested at /authorize is refused. The
    // provider resolves the resource before it rotates the refresh token, so
    // the refused request does not spend the token.
    const notGranted = await refresh(fourth.body.refresh_token, 'https://other.test');
    expect(notGranted.status).toBe(400);
    expect(notGranted.body.error).toBe('invalid_target');
    const retry = await refresh(fourth.body.refresh_token, ISSUER);
    expect(retry.status).toBe(200);
    expect(jose.decodeJwt(retry.body.access_token).aud).toBe(ISSUER);

    // Replaying a refresh token that was already rotated revokes the grant.
    const replay = await refresh(first.body.refresh_token, ISSUER);
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe('invalid_grant');
    const afterReplay = await refresh(retry.body.refresh_token, ISSUER);
    expect(afterReplay.status).toBe(400);
    expect(afterReplay.body.error).toBe('invalid_grant');
  });

  it('revokes the grant when a rotated refresh token is replayed', async () => {
    const { callback, verifier } = await authorize({ resources: [PANOPTES, ISSUER], prompt: 'consent' });
    const first = await exchange(callback.searchParams.get('code')!, verifier, ISSUER);
    expect(first.status).toBe(200);
    const second = await refresh(first.body.refresh_token, PANOPTES);
    expect(second.status).toBe(200);

    const replay = await refresh(first.body.refresh_token, PANOPTES);
    expect(replay.status).toBe(400);
    expect(replay.body.error).toBe('invalid_grant');
    expect((await refresh(second.body.refresh_token, ISSUER)).status).toBe(400);
  });

  it('auto-grants first-party clients only the scopes each resource server defines', async () => {
    // No prompt=consent: the first-party grant is created in loadExistingGrant.
    // (offline_access is dropped without prompt=consent, so no refresh token.)
    const { callback, verifier, consentScreens } = await authorize({ resources: [PANOPTES, ISSUER] });
    expect(consentScreens).toBe(0);
    const result = await exchange(callback.searchParams.get('code')!, verifier, PANOPTES);
    expect(result.status).toBe(200);
    const claims = jose.decodeJwt(result.body.access_token);
    expect(claims.aud).toBe(PANOPTES);
    expect(String(claims.scope).split(' ')).not.toContain('profile:write');
    expect(result.body.refresh_token).toBeUndefined();
  });

  it('emits an absolute picture claim from the UserInfo endpoint', async () => {
    const { callback, verifier } = await authorize({ scope: 'openid profile' });
    const result = await exchange(callback.searchParams.get('code')!, verifier);
    expect(result.status).toBe(200);
    const userinfo = await fetch(`${base}/me`, { headers: { authorization: `Bearer ${result.body.access_token}` } });
    expect(userinfo.status).toBe(200);
    expect((await userinfo.json() as { picture: string }).picture).toBe(`${ISSUER}/uploads/avatars/existing.png`);
  });
});
