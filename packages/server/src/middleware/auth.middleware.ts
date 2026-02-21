import type { Request, Response, NextFunction } from 'express';
import { validateSession } from '../services/session.service.js';
import { config } from '../config.js';
import type { User, Session } from '../types/index.js';

declare global {
  namespace Express {
    interface Request {
      user?: User;
      session?: Session;
    }
  }
}

const SESSION_COOKIE_NAME = 'admin_session';

export function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const result = validateSession(token);

  if (!result) {
    res.clearCookie(SESSION_COOKIE_NAME);
    res.status(401).json({ error: 'Session expired' });
    return;
  }

  req.user = result.user;
  req.session = result.session;
  next();
}

export function adminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user?.is_admin) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  next();
}

export function optionalAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const token = req.cookies?.[SESSION_COOKIE_NAME];

  if (token) {
    const result = validateSession(token);
    if (result) {
      req.user = result.user;
      req.session = result.session;
    }
  }

  next();
}

export function setSessionCookie(
  res: Response,
  token: string,
  maxAge: number = 24 * 60 * 60 * 1000
): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.isProd && !config.INSECURE_COOKIES,
    sameSite: 'lax',
    maxAge,
    path: '/',
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: config.isProd && !config.INSECURE_COOKIES,
    sameSite: 'lax',
    path: '/',
  });
}
