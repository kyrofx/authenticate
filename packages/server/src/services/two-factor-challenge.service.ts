import crypto from 'crypto';

// Proof that the first step of a dashboard sign-in (captcha + password) was
// completed, handed to the browser when a second factor is still required.
//
// A Turnstile token is single-use: Cloudflare rejects it the second time it
// is sent to siteverify. The code step used to re-send the token from the
// password step, so every two-step sign-in failed the captcha. The code step
// now presents this challenge instead, and the captcha runs exactly once.
//
// The challenge is a 256-bit random value. Only its SHA-256 digest is kept,
// it is bound to one account, it expires on a fixed deadline, and it allows a
// bounded number of wrong codes before the captcha has to be solved again.

interface TwoFactorChallenge {
  userId: string;
  expiresAt: number;
  attempts: number;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
// Upper bound on live challenges so the map cannot be grown without limit.
// Issuing one already requires a solved captcha and a correct password.
const MAX_CHALLENGES = 10_000;

const challenges = new Map<string, TwoFactorChallenge>();

function digest(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function evictExpired(now = Date.now()): void {
  for (const [key, entry] of challenges) {
    if (now > entry.expiresAt) challenges.delete(key);
  }
}

setInterval(() => evictExpired(), 60 * 1000).unref?.();

export function issueTwoFactorChallenge(userId: string): string {
  if (challenges.size >= MAX_CHALLENGES) {
    evictExpired();
    if (challenges.size >= MAX_CHALLENGES) {
      // Drop the oldest entry; Map iteration is insertion-ordered.
      const oldest = challenges.keys().next().value;
      if (oldest !== undefined) challenges.delete(oldest);
    }
  }
  const token = crypto.randomBytes(32).toString('base64url');
  challenges.set(digest(token), {
    userId,
    expiresAt: Date.now() + CHALLENGE_TTL_MS,
    attempts: 0,
  });
  return token;
}

// True when the token is a live challenge issued for this account.
export function isTwoFactorChallengeValid(token: string, userId: string): boolean {
  const key = digest(token);
  const entry = challenges.get(key);
  if (!entry) return false;
  if (Date.now() > entry.expiresAt) {
    challenges.delete(key);
    return false;
  }
  return entry.userId === userId;
}

// Count a wrong second-factor code. Returns false once the challenge is used
// up, at which point it is gone and the password step must be repeated.
export function recordTwoFactorChallengeFailure(token: string): boolean {
  const key = digest(token);
  const entry = challenges.get(key);
  if (!entry) return false;
  entry.attempts += 1;
  if (entry.attempts >= MAX_ATTEMPTS) {
    challenges.delete(key);
    return false;
  }
  return true;
}

export function consumeTwoFactorChallenge(token: string): void {
  challenges.delete(digest(token));
}

// Test hook.
export function _resetTwoFactorChallenges(): void {
  challenges.clear();
}
