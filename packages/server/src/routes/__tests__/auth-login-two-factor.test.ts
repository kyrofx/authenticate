import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import * as OTPAuth from 'otpauth';
import { setupTestDb, teardownTestDb } from '../../__tests__/helpers.js';
import authRoutes from '../auth.routes.js';
import { createUser } from '../../services/user.service.js';
import { enableTotp, generateRecoveryCodes } from '../../services/totp.service.js';
import { setTurnstileSettings } from '../../services/app-settings.service.js';
import { _resetTwoFactorChallenges } from '../../services/two-factor-challenge.service.js';

// Dashboard sign-in (POST /api/auth/login) with Turnstile enabled and a
// second factor. Cloudflare verifies a Turnstile token only once; the code
// step must therefore not depend on the token from the password step.
// AUTH_RATE_LIMIT_MAX is 3 in the test environment, so each test uses its
// own account.

const TOTP_SECRET = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
const PASSWORD = 'Passw0rd-Dashboard';

const totp = () => new OTPAuth.TOTP({
  algorithm: 'SHA1', digits: 6, period: 30,
  secret: OTPAuth.Secret.fromBase32(TOTP_SECRET),
});

function wrongTotp(): string {
  const generator = totp();
  for (let n = 0; ; n++) {
    const candidate = String(n).padStart(6, '0');
    if (generator.validate({ token: candidate, window: 2 }) === null) return candidate;
  }
}

describe('POST /api/auth/login with Turnstile and two-step verification', () => {
  let server: Server;
  let base: string;
  let verifications: number;
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/auth', authRoutes);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    setupTestDb();
    _resetTwoFactorChallenges();
    setTurnstileSettings({ siteKey: 'site-key', secretKey: 'secret-key' });

    // Stand-in for siteverify with its real single-use behaviour.
    const realFetch = globalThis.fetch;
    const seen = new Set<string>();
    verifications = 0;
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/turnstile/v0/siteverify')) {
        verifications++;
        const token = (init!.body as URLSearchParams).get('response')!;
        const success = !seen.has(token);
        seen.add(token);
        return new Response(
          JSON.stringify(success ? { success } : { success, 'error-codes': ['timeout-or-duplicate'] }),
          { status: 200 }
        );
      }
      return realFetch(input as never, init);
    });
  });

  afterEach(() => {
    fetchSpy.mockRestore();
    teardownTestDb();
  });

  async function totpUser(email: string) {
    const user = await createUser(email, PASSWORD, { emailVerified: true });
    enableTotp(user.id, TOTP_SECRET, generateRecoveryCodes());
    return user;
  }

  async function login(body: Record<string, unknown>) {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      body: await res.json() as {
        error?: string; code?: string; requiresTwoFactor?: boolean; twoFactorToken?: string;
        user?: { email: string };
      },
    };
  }

  it('verifies the captcha once across both steps', async () => {
    const user = await totpUser('once@example.com');

    const step1 = await login({ email: user.email, password: PASSWORD, turnstileToken: 'token-1' });
    expect(step1.status).toBe(200);
    expect(step1.body.requiresTwoFactor).toBe(true);
    expect(step1.body.twoFactorToken).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const step2 = await login({
      email: user.email,
      password: PASSWORD,
      totpCode: totp().generate(),
      twoFactorToken: step1.body.twoFactorToken,
    });
    expect(step2.status).toBe(200);
    expect(step2.body.user?.email).toBe(user.email);
    expect(verifications).toBe(1);

    // The challenge is single-use once sign-in has succeeded.
    const replay = await login({
      email: user.email,
      password: PASSWORD,
      totpCode: totp().generate(),
      twoFactorToken: step1.body.twoFactorToken,
    });
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('two_factor_restart');
  });

  it('still requires a fresh captcha when no challenge is presented', async () => {
    const user = await totpUser('reuse@example.com');

    const step1 = await login({ email: user.email, password: PASSWORD, turnstileToken: 'token-1' });
    expect(step1.body.requiresTwoFactor).toBe(true);

    // The spent captcha token on its own does not get past the captcha.
    const step2 = await login({
      email: user.email, password: PASSWORD, totpCode: totp().generate(), turnstileToken: 'token-1',
    });
    expect(step2.status).toBe(400);

    const none = await login({ email: user.email, password: PASSWORD, totpCode: totp().generate() });
    expect(none.status).toBe(400);
  });

  it('keeps the challenge across a wrong code', async () => {
    const user = await totpUser('retry@example.com');
    const step1 = await login({ email: user.email, password: PASSWORD, turnstileToken: 'token-1' });
    const twoFactorToken = step1.body.twoFactorToken;

    const wrong = await login({ email: user.email, password: PASSWORD, totpCode: wrongTotp(), twoFactorToken });
    expect(wrong.status).toBe(401);
    expect(wrong.body.code).toBeUndefined();

    const right = await login({ email: user.email, password: PASSWORD, totpCode: totp().generate(), twoFactorToken });
    expect(right.status).toBe(200);
    expect(verifications).toBe(1);
  });

  it('refuses a challenge that is unknown or belongs to another account', async () => {
    const alice = await totpUser('alice@example.com');
    const bob = await totpUser('bob@example.com');
    const step1 = await login({ email: alice.email, password: PASSWORD, turnstileToken: 'token-1' });

    const crossed = await login({
      email: bob.email, password: PASSWORD, totpCode: totp().generate(),
      twoFactorToken: step1.body.twoFactorToken,
    });
    expect(crossed.status).toBe(401);
    expect(crossed.body.code).toBe('two_factor_restart');

    const bogus = await login({
      email: alice.email, password: PASSWORD, totpCode: totp().generate(), twoFactorToken: 'not-a-challenge',
    });
    expect(bogus.status).toBe(401);
    expect(bogus.body.code).toBe('two_factor_restart');
  });

  it('does not let a challenge stand in for the password', async () => {
    const user = await totpUser('password@example.com');
    const step1 = await login({ email: user.email, password: PASSWORD, turnstileToken: 'token-1' });

    const attempt = await login({
      email: user.email, password: 'wrong-password', totpCode: totp().generate(),
      twoFactorToken: step1.body.twoFactorToken,
    });
    expect(attempt.status).toBe(401);
  });
});
