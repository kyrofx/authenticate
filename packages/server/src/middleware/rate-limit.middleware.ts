import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

export const globalRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
  keyGenerator: (req) => {
    return (
      req.ip ||
      req.headers['x-forwarded-for']?.toString().split(',')[0] ||
      'unknown'
    );
  },
});

export const authRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS,
  max: config.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later.' },
  keyGenerator: (req) => {
    const ip =
      req.ip ||
      req.headers['x-forwarded-for']?.toString().split(',')[0] ||
      'unknown';
    const email = req.body?.email || '';
    return `${ip}:${email}`;
  },
  skipSuccessfulRequests: true,
});

export const strictRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts, please try again in an hour.' },
  keyGenerator: (req) => {
    return (
      req.ip ||
      req.headers['x-forwarded-for']?.toString().split(',')[0] ||
      'unknown'
    );
  },
});
