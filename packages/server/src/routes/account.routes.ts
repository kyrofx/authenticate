import express, { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { nanoid } from 'nanoid';
import { config } from '../config.js';
import { verifyAccessToken } from '../services/token-verification.service.js';
import { isUserLocked, publicAvatarUrl, updateUserProfile } from '../services/user.service.js';
import { createAuditLog } from '../services/audit.service.js';
import { accountApiRateLimit } from '../middleware/rate-limit.middleware.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import { avatarsDir, profileUpdateSchema, safeDeleteFile } from './auth.routes.js';
import type { User } from '../types/index.js';

// Account API: the signed-in user's own profile, for OAuth clients holding an
// Aegis access token whose audience is the issuer.
//
//   GET    /api/account/profile   scope `profile`
//   PATCH  /api/account/profile   scope `profile:write`
//   POST   /api/account/avatar    scope `profile:write`
//   DELETE /api/account/avatar    scope `profile:write`
//
// Bearer tokens only. index.ts mounts this router ahead of the CORS middleware
// and the cookie parser, so it sends no CORS headers and never sees cookies.

interface AccountApiAuth {
  user: User;
  clientId: string;
  scopes: Set<string>;
}

declare module 'express-serve-static-core' {
  interface Request {
    accountApi?: AccountApiAuth;
  }
}

const router = Router();

// RFC 6750 b64token.
const BEARER_PATTERN = /^Bearer +([A-Za-z0-9\-._~+/]+=*)$/i;
const MAX_TOKEN_LENGTH = 8192;
const CLOCK_TOLERANCE_SECONDS = 30;
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

function rejectToken(res: Response, credentialsPresent: boolean): void {
  // RFC 6750 3.1: no error code when the request carried no credentials.
  res.set('WWW-Authenticate', credentialsPresent ? 'Bearer error="invalid_token"' : 'Bearer');
  res.status(401).json({ error: 'invalid_token' });
}

function requireScope(scope: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const header = req.headers.authorization;
      const match = header ? BEARER_PATTERN.exec(header) : null;
      if (!match || match[1].length > MAX_TOKEN_LENGTH) {
        rejectToken(res, Boolean(header));
        return;
      }

      // Signature (RS256 or ML-DSA-65, provider keys only), typ at+jwt, iss, aud = issuer, exp/nbf, and the
      // live state of the client, account, per-client authorization, grant and
      // token-revocation cut-off.
      const verified = await verifyAccessToken(match[1], {
        audience: config.OIDC_ISSUER,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
      });

      // No user: a client-credentials token. cnf: a sender-constrained (DPoP)
      // token, which this API cannot accept without checking the proof.
      if (!verified || !verified.user || verified.cnf || isUserLocked(verified.user)) {
        rejectToken(res, true);
        return;
      }

      const scopes = new Set((verified.scope ?? '').split(' ').filter(Boolean));
      if (!scopes.has(scope)) {
        res.set('WWW-Authenticate', `Bearer error="insufficient_scope", scope="${scope}"`);
        res.status(403).json({ error: 'insufficient_scope', scope });
        return;
      }

      req.accountApi = { user: verified.user, clientId: verified.clientId, scopes };
      next();
    } catch (error) {
      next(error);
    }
  };
}

function toAccountProfile(user: User, scopes: Set<string>) {
  return {
    id: user.id,
    // Contact data only for tokens that were granted it.
    ...(scopes.has('email') ? { email: user.email, emailVerified: Boolean(user.email_verified) } : {}),
    username: user.username || null,
    displayName: user.display_name || null,
    firstName: user.first_name || null,
    lastName: user.last_name || null,
    bio: user.bio || null,
    avatarUrl: publicAvatarUrl(user.avatar_url),
    updatedAt: new Date(user.updated_at * 1000).toISOString(),
  };
}

function invalidInput(res: Response, details: unknown): void {
  res.status(400).json({ error: 'Invalid input', details });
}

function audit(req: Request, action: 'user.profile_update' | 'user.avatar_upload' | 'user.avatar_remove', details: Record<string, unknown> = {}): void {
  const { user, clientId } = req.accountApi!;
  createAuditLog({
    userId: user.id,
    action,
    details: { via: 'account_api', clientId, ...details },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });
}

const jsonParser = express.json({ limit: '16kb' });

function parseJson(req: Request, res: Response, next: NextFunction): void {
  jsonParser(req, res, (error?: unknown) => {
    if (error) {
      invalidInput(res, [{ message: 'Request body must be valid JSON' }]);
      return;
    }
    next();
  });
}

const accountProfileSchema = profileUpdateSchema
  .pick({ username: true, displayName: true, firstName: true, lastName: true, bio: true })
  .strict();

// Buffered in memory and checked before anything is written to the uploads
// directory; the client's Content-Type and filename are ignored.
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 5, fieldSize: 1024 },
}).single('file');

function receiveAvatar(req: Request, res: Response, next: NextFunction): void {
  avatarUpload(req, res, (error?: unknown) => {
    if (error) {
      const message = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE'
        ? `File must be ${MAX_AVATAR_BYTES / (1024 * 1024)} MB or smaller`
        : 'Send one image in the multipart field "file"';
      invalidInput(res, [{ message }]);
      return;
    }
    next();
  });
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// File extension for an accepted image format, from its leading bytes.
// express.static serves the file with the Content-Type of that extension.
export function detectImageExtension(data: Buffer): string | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return '.jpg';
  if (data.length >= 8 && data.subarray(0, 8).equals(PNG_SIGNATURE)) return '.png';
  const head = data.subarray(0, 12).toString('latin1');
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return '.gif';
  if (data.length >= 12 && head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return '.webp';
  return null;
}

router.use(accountApiRateLimit);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/profile', requireScope('profile'), (req: Request, res: Response) => {
  const { user, scopes } = req.accountApi!;
  res.json(toAccountProfile(user, scopes));
});

router.patch('/profile', requireScope('profile:write'), parseJson, (req: Request, res: Response) => {
  const parsed = accountProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    invalidInput(res, parsed.error.errors);
    return;
  }

  const { user, scopes } = req.accountApi!;
  const data = parsed.data;
  const fields = Object.keys(data);
  if (fields.length === 0) {
    res.json(toAccountProfile(user, scopes));
    return;
  }

  // null clears a field. updateUserProfile skips undefined and clears on ''.
  const value = (v: string | null | undefined) => (v === null ? '' : v);

  let updated: User | null;
  try {
    updated = updateUserProfile(user.id, {
      username: value(data.username),
      display_name: value(data.displayName),
      first_name: value(data.firstName),
      last_name: value(data.lastName),
      bio: value(data.bio),
    });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if ((error instanceof Error && error.message === 'USERNAME_EXISTS') || code === 'SQLITE_CONSTRAINT_UNIQUE') {
      res.status(409).json({ error: 'Username already taken' });
      return;
    }
    throw error;
  }

  if (!updated) {
    rejectToken(res, true);
    return;
  }

  audit(req, 'user.profile_update', { fields });
  res.json(toAccountProfile(updated, scopes));
});

router.post('/avatar', requireScope('profile:write'), receiveAvatar, (req: Request, res: Response) => {
  const { user, scopes } = req.accountApi!;

  if (!req.file) {
    invalidInput(res, [{ message: 'Send one image in the multipart field "file"' }]);
    return;
  }

  const ext = detectImageExtension(req.file.buffer);
  if (!ext) {
    invalidInput(res, [{ message: 'The file must be a JPEG, PNG, GIF or WebP image' }]);
    return;
  }

  const filename = `${user.id}-${nanoid(12)}${ext}`;
  const avatarUrl = `/uploads/avatars/${filename}`;
  fs.mkdirSync(avatarsDir, { recursive: true });
  fs.writeFileSync(path.join(avatarsDir, filename), req.file.buffer, { flag: 'wx', mode: 0o644 });

  let updated: User | null;
  try {
    updated = updateUserProfile(user.id, { avatar_url: avatarUrl });
  } catch (error) {
    safeDeleteFile(avatarsDir, avatarUrl);
    throw error;
  }

  if (!updated) {
    safeDeleteFile(avatarsDir, avatarUrl);
    rejectToken(res, true);
    return;
  }

  if (user.avatar_url && user.avatar_url !== avatarUrl) {
    safeDeleteFile(avatarsDir, user.avatar_url);
  }

  audit(req, 'user.avatar_upload');
  res.json(toAccountProfile(updated, scopes));
});

router.delete('/avatar', requireScope('profile:write'), (req: Request, res: Response) => {
  const { user, scopes } = req.accountApi!;

  const updated = updateUserProfile(user.id, { avatar_url: '' });
  if (!updated) {
    rejectToken(res, true);
    return;
  }

  if (user.avatar_url) {
    safeDeleteFile(avatarsDir, user.avatar_url);
  }

  audit(req, 'user.avatar_remove');
  res.json(toAccountProfile(updated, scopes));
});

export default router;
