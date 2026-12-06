import { getTurnstileSettings } from './app-settings.service.js';

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const SITEVERIFY_TIMEOUT_MS = 5000;

// Verify a Turnstile token with Cloudflare. A token can be verified exactly
// once: a second siteverify call for the same token fails with
// `timeout-or-duplicate`. Callers must therefore verify it on the password
// step only and carry their own proof into any later step.
//
// Fails closed: a network error, a timeout or a malformed answer is a failed
// check. Only Cloudflare's error codes are logged, never the token or secret.
export async function verifyTurnstileToken(token: string, remoteIp: string | null): Promise<boolean> {
  const { secretKey } = getTurnstileSettings();
  try {
    const body = new URLSearchParams({ secret: secretKey, response: token });
    if (remoteIp) body.set('remoteip', remoteIp);

    const response = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(SITEVERIFY_TIMEOUT_MS),
    });
    const data = (await response.json()) as { success?: unknown; 'error-codes'?: unknown };
    if (data.success === true) return true;

    const codes = Array.isArray(data['error-codes']) ? data['error-codes'].map(String).join(',') : 'none';
    console.error(`Turnstile verification failed: ${codes}`);
    return false;
  } catch (error) {
    console.error('Turnstile verification error:', (error as Error)?.name || 'unknown');
    return false;
  }
}
