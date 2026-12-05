import rateLimit, { type Options } from 'express-rate-limit';
import type { Request, Response } from 'express';
import crypto from 'crypto';
import { config } from '../config.js';

function rateLimitHandler(message: string) {
  return (req: Request, res: Response) => {
    if (req.path.startsWith('/api/')) {
      res.status(429).json({ error: message });
      return;
    }
    res.status(429).render('error', {
      statusCode: 429,
      title: 'Too many requests',
      message,
      detail: 'Wait a few minutes, then try again.',
      retryUrl: null,
    });
  };
}

function getClientIpKey(req: Request): string {
  return req.ip || 'unknown';
}

declare module 'express-serve-static-core' {
  interface Request {
    // Account the request authenticates against when it is not carried in
    // the body, e.g. the second step of a two-step login where only the TOTP
    // code is posted. Set by the route before the auth limiters run.
    rateLimitAccount?: string;
  }
}

// Identity the auth limiters bucket on: the explicitly bound account if the
// route resolved one, otherwise the submitted email. Returns '' when the
// request names no account at all.
export function getRateLimitAccount(req: Request): string {
  if (req.rateLimitAccount) return req.rateLimitAccount;
  const email = (req.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string') return '';
  return email.normalize('NFC').trim().toLowerCase();
}

export const globalRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many requests. Try again later.'),
  keyGenerator: getClientIpKey,
});

// Per IP:email rate limit for auth endpoints
export const authRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.AUTH_RATE_LIMIT_MAX,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many sign-in attempts. Try again later.'),
  keyGenerator: (req) => `${getClientIpKey(req)}:${getRateLimitAccount(req)}`,
  // Only responses with a status < 400 are forgiven. Every failed
  // authentication attempt must therefore be answered with a 4xx, including
  // server-rendered HTML error pages; a failure rendered with 200 would be
  // silently removed from the count.
  skipSuccessfulRequests: true,
});

// Per-email rate limit (prevents brute force across rotating IPs)
export const emailRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.AUTH_RATE_LIMIT_MAX * 3,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many sign-in attempts for this account. Try again later.'),
  keyGenerator: (req) => `email:${getRateLimitAccount(req)}`,
  // A request that names no account cannot be a guess against one, and
  // letting such requests share a single `email:` bucket allowed anyone to
  // exhaust it and lock every account-less submission out. They remain
  // subject to the per-IP authRateLimit.
  skip: (req) => getRateLimitAccount(req) === '',
  skipSuccessfulRequests: true,
});

export const strictRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many attempts. Try again in an hour.'),
  keyGenerator: getClientIpKey,
});

// Per-IP rate limit for unauthenticated public lookups (e.g. /avatar/:id).
// Tighter than the global limit so a single IP can't enumerate accounts.
export const avatarRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many requests. Try again later.'),
  keyGenerator: getClientIpKey,
});

// Per-API-key rate limit. A leaked `admin:*` key shouldn't be able to
// exhaust the AS budget by riding the IP limit alone.
export const apiKeyRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('API key rate limit exceeded.'),
  keyGenerator: (req) => {
    const auth = req.headers.authorization;
    if (auth && auth.startsWith('Bearer ')) {
      // Hash so the raw key never lands in rate-limit memory or logs.
      const fp = crypto
        .createHash('sha256')
        .update(auth.slice(7))
        .digest('hex');
      return `apikey:${fp}`;
    }
    return getClientIpKey(req);
  },
});

// Per-IP limit for the bearer-token account API (/api/account). It answers in
// JSON itself: rateLimitHandler picks JSON by req.path, which is relative to
// the mount point inside a router and so never starts with /api/ there.
export const accountApiRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req: Request, res: Response) => {
    res.status(429).json({ error: 'Too many requests. Try again later.' });
  },
  keyGenerator: getClientIpKey,
});
