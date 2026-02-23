import rateLimit, { type Options } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { config } from '../config.js';

function rateLimitHandler(message: string) {
  return (req: Request, res: Response) => {
    if (req.path.startsWith('/api/')) {
      res.status(429).json({ error: message });
      return;
    }
    res.status(429).render('error', {
      statusCode: 429,
      title: 'Too Many Requests',
      message,
      detail: 'You\'ve sent too many requests in a short period. Please wait a moment and try again.',
      retryUrl: null,
    });
  };
}

function getClientIpKey(req: Request): string {
  return req.ip || 'unknown';
}

export const globalRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many requests, please try again later.'),
  keyGenerator: getClientIpKey,
});

// Per IP:email rate limit for auth endpoints
export const authRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.AUTH_RATE_LIMIT_MAX,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many authentication attempts, please try again later.'),
  keyGenerator: (req) => {
    const ip = getClientIpKey(req);
    const email = req.body?.email || '';
    return `${ip}:${email}`;
  },
  skipSuccessfulRequests: true,
});

// Per-email rate limit (prevents brute force across rotating IPs)
export const emailRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.AUTH_RATE_LIMIT_MAX * 3,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many authentication attempts for this account, please try again later.'),
  keyGenerator: (req) => {
    const email = (req.body?.email || '').toLowerCase().trim();
    return `email:${email}`;
  },
  skipSuccessfulRequests: true,
});

export const strictRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: false,
  legacyHeaders: false,
  handler: rateLimitHandler('Too many attempts, please try again in an hour.'),
  keyGenerator: getClientIpKey,
});
