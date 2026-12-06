import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import * as OTPAuth from 'otpauth';
import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import { createInteractionRoutes } from '../interaction.routes.js';
import { createUser, getUserById } from '../../services/user.service.js';
import { enableTotp, generateRecoveryCodes } from '../../services/totp.service.js';
import { createClient } from '../../services/client.service.js';
import { setTurnstileSettings } from '../../services/app-settings.service.js';
import { authorizeUserForClient } from '../../services/client-authorization.service.js';
import type { OAuthClient, User } from '../../types/index.js';

// Drives the real login interaction route over HTTP with a stub provider.
// AUTH_RATE_LIMIT_MAX is 3 in the test environment (see __tests__/setup.ts).

const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const PASSWORD = 'Passw0rd-Interaction';

function currentTotp(): string {
  return new OTPAuth.TOTP({
    algorithm: 'SHA1', digits: 6, period: 30,
    secret: OTPAuth.Secret.fromBase32(TOTP_SECRET),
  }).generate();
}

// A syntactically valid code that is not the current, previous or next one.
function wrongTotp(): string {
  const totp = new OTPAuth.TOTP({
    algorithm: 'SHA1', digits: 6, period: 30,
    secret: OTPAuth.Secret.fromBase32(TOTP_SECRET),
  });
  for (let n = 0; ; n++) {
    const candidate = String(n).padStart(6, '0');
    if (totp.validate({ token: candidate, window: 2 }) === null) return candidate;
  }
}

describe('POST /interaction/:uid/login', () => {
  let server: Server;
  let base: string;
  let client: OAuthClient;
  let viewsDir: string;
  let uidCounter = 0;

  beforeAll(async () => {
    // Minimal view engine: echo the locals the handler rendered with.
    viewsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-test-views-'));
    fs.writeFileSync(path.join(viewsDir, 'login.ejs'), '');
    fs.writeFileSync(path.join(viewsDir, 'error.ejs'), '');

    const provider = {
      interactionDetails: async (req: express.Request) => ({
        uid: req.params.uid,
        params: { client_id: client.client_id },
        prompt: { name: 'login', details: {} },
      }),
      interactionFinished: async (_req: express.Request, res: express.Response) => {
        res.status(302).set('Location', '/finished').end();
      },
    };

    const app = express();
    app.set('views', viewsDir);
    app.set('view engine', 'ejs');
    app.engine('ejs', (_file: string, options: object, cb: (err: Error | null, html?: string) => void) => {
      const locals = options as Record<string, unknown>;
      cb(null, JSON.stringify({
        error: locals.error ?? null,
        requiresTwoFactor: locals.requiresTwoFactor ?? null,
        turnstileSiteKey: locals.turnstileSiteKey ?? null,
        title: locals.title ?? null,
      }));
    });
    app.use('/interaction', createInteractionRoutes(provider as never));

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(viewsDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    setupTestDb();
    client = createClient({ name: 'RP', redirectUris: ['https://rp.example/cb'] }).client;
  });

  afterEach(() => {
    teardownTestDb();
  });

  async function totpUser(email: string): Promise<User> {
    const user = await createUser(email, PASSWORD, { emailVerified: true });
    enableTotp(user.id, TOTP_SECRET, generateRecoveryCodes());
    authorizeUserForClient(client.id, user.id);
    return getUserById(user.id)!;
  }

  async function post(uid: string, fields: Record<string, string>) {
    const res = await fetch(`${base}/interaction/${uid}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields),
      redirect: 'manual',
    });
    const text = await res.text();
    let body: { error?: string; requiresTwoFactor?: boolean; turnstileSiteKey?: string | null } = {};
    try { body = JSON.parse(text); } catch { /* redirect / empty */ }
    return { status: res.status, body };
  }

  const nextUid = () => `uid-${++uidCounter}`;

  it('completes a two-step login with a valid code', async () => {
    const user = await totpUser('ok@example.com');
    const uid = nextUid();

    const step1 = await post(uid, { email: user.email, password: PASSWORD });
    expect(step1.status).toBe(200);
    expect(step1.body.requiresTwoFactor).toBe(true);

    const step2 = await post(uid, { totpCode: currentTotp() });
    expect(step2.status).toBe(302);
  });

  it('checks the captcha once: the code step neither shows nor verifies it', async () => {
    setTurnstileSettings({ siteKey: 'site-key', secretKey: 'secret-key' });
    const user = await totpUser('captcha@example.com');
    const uid = nextUid();

    // Cloudflare accepts each token once, as the real siteverify does.
    const realFetch = globalThis.fetch;
    const seen = new Set<string>();
    let verifications = 0;
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/turnstile/v0/siteverify')) {
        verifications++;
        const token = (init!.body as URLSearchParams).get('response')!;
        const success = !seen.has(token);
        seen.add(token);
        return new Response(JSON.stringify({ success }), { status: 200 });
      }
      return realFetch(input as never, init);
    });

    try {
      const step1 = await post(uid, {
        email: user.email, password: PASSWORD, 'cf-turnstile-response': 'token-1',
      });
      expect(step1.status).toBe(200);
      expect(step1.body.requiresTwoFactor).toBe(true);
      // No widget on the code step.
      expect(step1.body.turnstileSiteKey).toBeNull();

      const wrong = await post(uid, { totpCode: wrongTotp() });
      expect(wrong.status).toBe(401);
      expect(wrong.body.turnstileSiteKey).toBeNull();

      const step2 = await post(uid, { totpCode: currentTotp() });
      expect(step2.status).toBe(302);
      expect(verifications).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('answers failed second-factor attempts with 4xx and locks the account', async () => {
    const user = await totpUser('lock@example.com');
    // Three earlier failures: two more reach the first lockout threshold (5).
    getTestDb().prepare('UPDATE users SET failed_login_attempts = 3 WHERE id = ?').run(user.id);
    const uid = nextUid();

    expect((await post(uid, { email: user.email, password: PASSWORD })).status).toBe(200);

    const first = await post(uid, { totpCode: wrongTotp() });
    expect(first.status).toBe(401);
    expect(first.body.requiresTwoFactor).toBe(true);

    const second = await post(uid, { totpCode: wrongTotp() });
    expect(second.status).toBe(423);
    expect(second.body.requiresTwoFactor).toBe(false);

    const locked = getUserById(user.id)!;
    expect(locked.failed_login_attempts).toBe(5);
    expect(locked.lockout_until).toBeGreaterThan(Math.floor(Date.now() / 1000));

    // The password-verified marker is gone: even the correct code is no
    // longer accepted for this interaction.
    const replay = await post(uid, { totpCode: currentTotp() });
    expect(replay.status).not.toBe(302);
    expect(replay.status).toBeGreaterThanOrEqual(400);
  });

  it('refuses the second factor once the account is locked elsewhere', async () => {
    const user = await totpUser('lock2@example.com');
    const uid = nextUid();
    expect((await post(uid, { email: user.email, password: PASSWORD })).status).toBe(200);

    getTestDb()
      .prepare('UPDATE users SET lockout_until = ? WHERE id = ?')
      .run(Math.floor(Date.now() / 1000) + 600, user.id);

    const attempt = await post(uid, { totpCode: currentTotp() });
    expect(attempt.status).toBe(423);
  });

  it('applies the per-account rate limit to second-factor guesses', async () => {
    const user = await totpUser('limit@example.com');
    const uid = nextUid();
    expect((await post(uid, { email: user.email, password: PASSWORD })).status).toBe(200);

    // AUTH_RATE_LIMIT_MAX = 3 failed attempts per IP+account.
    for (let i = 0; i < 3; i++) {
      expect((await post(uid, { totpCode: wrongTotp() })).status).toBe(401);
    }
    const limited = await post(uid, { totpCode: currentTotp() });
    expect(limited.status).toBe(429);
  });

  it('does not let account-less requests exhaust a shared bucket for TOTP steps', async () => {
    const user = await totpUser('shared@example.com');

    // Flood with submissions that name no account.
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      statuses.push((await post(nextUid(), { totpCode: '000000' })).status);
    }
    expect(statuses).toContain(429);

    // A genuine second-factor step is bucketed under its own account.
    const uid = nextUid();
    expect((await post(uid, { email: user.email, password: PASSWORD })).status).toBe(200);
    expect((await post(uid, { totpCode: currentTotp() })).status).toBe(302);
  });

  it('rejects a UID that does not match the interaction session', async () => {
    const provider = {
      interactionDetails: async () => ({ uid: 'real-uid', params: { client_id: client.client_id }, prompt: { name: 'login', details: {} } }),
      interactionFinished: async () => undefined,
    };
    const app = express();
    app.set('views', viewsDir);
    app.set('view engine', 'ejs');
    app.engine('ejs', (_f: string, _l: object, cb: (err: Error | null, html?: string) => void) => cb(null, ''));
    app.use('/interaction', createInteractionRoutes(provider as never));
    const other = await new Promise<Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const res = await fetch(`http://127.0.0.1:${(other.address() as AddressInfo).port}/interaction/forged-uid/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ email: 'x@example.com', password: 'whatever' }),
      });
      expect(res.status).toBe(400);
    } finally {
      await new Promise((resolve) => other.close(resolve));
    }
  });
});
