import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { nanoid } from 'nanoid';
import {
  createUser,
  getUserByEmail,
  getUserByVerificationToken,
  verifyEmail,
  verifyPassword,
  updatePassword,
  recordFailedLogin,
  recordSuccessfulLogin,
  isUserLocked,
  getLockoutRemaining,
  regenerateEmailVerification,
  updateUserProfile,
} from '../services/user.service.js';
import {
  getInviteByCode,
  isInviteValid,
  useInvite,
} from '../services/invite.service.js';
import {
  generateTotpSecret,
  generateQrCode,
  verifyTotp,
  enableTotp,
  disableTotp,
  generateRecoveryCodes,
  verifyRecoveryCode,
  regenerateRecoveryCodes,
  storePendingTotpSecret,
  getPendingTotpSecret,
  clearPendingTotpSecret,
  getDecryptedTotpSecret,
} from '../services/totp.service.js';
import {
  createSession,
  invalidateSession,
  invalidateSessionByToken,
  invalidateAllUserSessions,
  invalidateOtherSessions,
  getUserSessions,
} from '../services/session.service.js';
import {
  createPasswordResetToken,
  validatePasswordResetToken,
  markTokenUsed,
} from '../services/password-reset.service.js';
import { createAuditLog } from '../services/audit.service.js';
import { recordLoginEvent } from '../services/analytics.service.js';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendLockoutNotificationEmail,
} from '../services/email.service.js';
import {
  authMiddleware,
  setSessionCookie,
  clearSessionCookie,
} from '../middleware/auth.middleware.js';
import { authRateLimit, emailRateLimit, strictRateLimit } from '../middleware/rate-limit.middleware.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import { config } from '../config.js';
import { getTurnstileSettings } from '../services/app-settings.service.js';
import { revokeAllUserOidcGrants } from '../oidc/adapter.js';

const router = Router();

const dataDir = path.dirname(config.resolvePath(config.DATABASE_PATH));
const avatarsDir = path.resolve(dataDir, 'uploads/avatars');

function safeDeleteFile(baseDir: string, storedPath: string): void {
  const resolved = path.resolve(dataDir, storedPath.replace(/^\//, ''));
  const expectedBase = path.resolve(baseDir);
  if (!resolved.startsWith(expectedBase + path.sep) && resolved !== expectedBase) return;
  if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
}

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(avatarsDir, { recursive: true });
      cb(null, avatarsDir);
    },
    filename: (req, file, cb) => {
      const allowedExtensions: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/gif': '.gif',
        'image/webp': '.webp',
      };
      const ext = allowedExtensions[file.mimetype] || '.png';
      // Random suffix so the filename isn't enumerable from user_id + Date.now().
      cb(null, `${req.user!.id}-${nanoid(12)}${ext}`);
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, GIF, and WebP images are allowed'));
    }
  },
});

const passwordSchema = z.string().min(8).max(128).refine(
  (pw) => {
    const hasUpper = /[A-Z]/.test(pw);
    const hasLower = /[a-z]/.test(pw);
    const hasDigit = /[0-9]/.test(pw);
    return hasUpper && hasLower && hasDigit;
  },
  { message: 'Password must contain at least one uppercase letter, one lowercase letter, and one digit' }
);

// Bound every auth field. Argon2id hashes the entire password input
// (memory=64MB, time=3, parallelism=4), so without a cap an attacker can
// burn ~64MB+CPU per request submitting a 100KB password.
const emailField = z.string().email().max(254); // RFC 5321 SMTP path max
const passwordInputField = z.string().min(1).max(128);
const totpCodeField = z.string().max(20);
const turnstileTokenField = z.string().max(4096);

const registerSchema = z.object({
  email: emailField,
  password: passwordSchema,
  inviteCode: z.string().max(128),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  displayName: z.string().max(100).optional(),
  firstName: z.string().max(50).optional(),
  lastName: z.string().max(50).optional(),
});

const loginSchema = z.object({
  email: emailField,
  password: passwordInputField,
  totpCode: totpCodeField.optional(),
  turnstileToken: turnstileTokenField.optional(),
});

const passwordResetRequestSchema = z.object({
  email: emailField,
});

const passwordResetSchema = z.object({
  token: z.string().max(256),
  password: passwordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: passwordInputField,
  newPassword: passwordSchema,
});

const totpSetupSchema = z.object({
  code: z.string().length(6),
});

const totpVerifySchema = z.object({
  code: totpCodeField,
});

// Public Turnstile config (just the site key for the frontend)
router.get('/turnstile', (_req: Request, res: Response) => {
  const settings = getTurnstileSettings();
  res.json({
    enabled: settings.enabled,
    siteKey: settings.enabled ? settings.siteKey : null,
  });
});

// Validate an invite code
router.get('/invite/:code', (req: Request, res: Response) => {
  const invite = getInviteByCode(req.params.code as string);

  if (!invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }

  const validity = isInviteValid(invite);
  if (!validity.valid) {
    res.status(400).json({ error: validity.reason });
    return;
  }

  res.json({
    valid: true,
    email: invite.email,
    expiresAt: invite.expires_at,
    title: invite.title,
    description: invite.description,
  });
});

router.post('/register', authRateLimit, async (req: Request, res: Response) => {
  try {
    const data = registerSchema.parse(req.body);
    const ipAddress = getClientIp(req);
    const userAgent = getUserAgent(req);

    // Require a valid invite code
    if (!data.inviteCode) {
      res.status(400).json({ error: 'Invite code is required' });
      return;
    }

    const invite = getInviteByCode(data.inviteCode);
    if (!invite) {
      res.status(400).json({ error: 'Invalid invite code' });
      return;
    }

    const validity = isInviteValid(invite);
    if (!validity.valid) {
      res.status(400).json({ error: validity.reason });
      return;
    }

    // If invite is email-locked, verify it matches
    if (invite.email && invite.email.normalize('NFC').toLowerCase() !== data.email.normalize('NFC').toLowerCase()) {
      res.status(400).json({ error: 'This invite is for a different email address' });
      return;
    }

    const user = await createUser(data.email, data.password);

    // Update profile fields if provided
    if (data.username || data.displayName || data.firstName || data.lastName) {
      updateUserProfile(user.id, {
        username: data.username,
        display_name: data.displayName,
        first_name: data.firstName,
        last_name: data.lastName,
      });
    }

    useInvite(invite.id, user.id);

    await sendVerificationEmail(
      user.email,
      user.email_verification_token!
    );

    createAuditLog({
      userId: user.id,
      action: 'user.register',
      details: { inviteId: invite.id },
      ipAddress: ipAddress || undefined,
      userAgent: userAgent || undefined,
    });

    res.status(201).json({
      message: 'Registration successful. Please check your email to verify your account.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    if (error instanceof Error && error.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    if (error instanceof Error && error.message === 'USERNAME_EXISTS') {
      res.status(409).json({ error: 'Username already taken' });
      return;
    }

    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

router.get('/verify-email', async (req: Request, res: Response) => {
  try {
    const token = req.query.token as string;
    if (!token) {
      res.status(400).json({ error: 'Token required' });
      return;
    }

    const user = getUserByVerificationToken(token);
    if (!user) {
      res.status(400).json({ error: 'Invalid or expired token' });
      return;
    }

    verifyEmail(user.id);

    createAuditLog({
      userId: user.id,
      action: 'user.email_verify',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ message: 'Email verified successfully' });
  } catch (error) {
    console.error('Email verification error:', error);
    res.status(500).json({ error: 'Verification failed' });
  }
});

router.post('/resend-verification', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user = req.user!;

    if (user.email_verified) {
      res.status(400).json({ error: 'Email already verified' });
      return;
    }

    const token = regenerateEmailVerification(user.id);
    await sendVerificationEmail(user.email, token);

    res.json({ message: 'Verification email sent' });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Failed to send verification email' });
  }
});

router.post('/login', authRateLimit, emailRateLimit, async (req: Request, res: Response) => {
  try {
    const data = loginSchema.parse(req.body);
    const ipAddress = getClientIp(req);
    const userAgent = getUserAgent(req);

    // Validate Cloudflare Turnstile if configured
    const turnstile = getTurnstileSettings();
    if (turnstile.enabled) {
      if (!data.turnstileToken) {
        res.status(400).json({ error: 'Captcha verification required' });
        return;
      }
      try {
        const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            secret: turnstile.secretKey,
            response: data.turnstileToken,
            remoteip: ipAddress || '',
          }),
        });
        const verifyData = await verifyRes.json() as { success: boolean; 'error-codes'?: string[] };
        if (!verifyData.success) {
          console.error('Turnstile verification failed:', JSON.stringify(verifyData));
          res.status(400).json({ error: 'Captcha verification failed' });
          return;
        }
      } catch (err) {
        console.error('Turnstile verification error:', err);
        res.status(400).json({ error: 'Captcha verification failed' });
        return;
      }
    }

    const user = getUserByEmail(data.email);
    if (!user) {
      recordLoginEvent({
        success: false,
        failureReason: 'user_not_found',
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    if (user.is_disabled) {
      recordLoginEvent({
        userId: user.id,
        success: false,
        failureReason: 'account_disabled',
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });
      res.status(401).json({ error: 'Account disabled' });
      return;
    }

    if (isUserLocked(user)) {
      const remaining = getLockoutRemaining(user);
      recordLoginEvent({
        userId: user.id,
        success: false,
        failureReason: 'account_locked',
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });
      res.status(423).json({
        error: 'Account locked',
        lockoutRemaining: remaining,
      });
      return;
    }

    const passwordValid = await verifyPassword(user, data.password);
    if (!passwordValid) {
      const lockout = recordFailedLogin(user);

      recordLoginEvent({
        userId: user.id,
        success: false,
        failureReason: 'invalid_password',
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });

      createAuditLog({
        userId: user.id,
        action: 'user.login_failed',
        details: { reason: 'invalid_password' },
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });

      if (lockout.isLocked && lockout.lockoutDuration) {
        await sendLockoutNotificationEmail(user.email, lockout.lockoutDuration);

        createAuditLog({
          userId: user.id,
          action: 'user.lockout',
          details: { duration: lockout.lockoutDuration },
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });
      }

      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    if (user.totp_enabled && user.totp_secret) {
      if (!data.totpCode) {
        res.status(200).json({ requiresTwoFactor: true });
        return;
      }

      const decryptedSecret = getDecryptedTotpSecret(user);
      const totpValid = decryptedSecret ? verifyTotp(decryptedSecret, data.totpCode) : false;
      const recoveryValid = !totpValid && verifyRecoveryCode(user, data.totpCode);

      if (!totpValid && !recoveryValid) {
        recordFailedLogin(user);

        recordLoginEvent({
          userId: user.id,
          success: false,
          failureReason: 'invalid_totp',
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });

        createAuditLog({
          userId: user.id,
          action: 'user.login_failed',
          details: { reason: 'invalid_totp' },
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });

        res.status(401).json({ error: 'Invalid two-factor code' });
        return;
      }
    }

    const { token } = createSession(user.id, {
      ipAddress: ipAddress || undefined,
      userAgent: userAgent || undefined,
      maxAge: config.ADMIN_SESSION_MAX_AGE / 1000,
    });

    recordSuccessfulLogin(user.id, ipAddress);

    recordLoginEvent({
      userId: user.id,
      success: true,
      ipAddress: ipAddress || undefined,
      userAgent: userAgent || undefined,
    });

    createAuditLog({
      userId: user.id,
      action: 'user.login',
      ipAddress: ipAddress || undefined,
      userAgent: userAgent || undefined,
    });

    setSessionCookie(res, token, config.ADMIN_SESSION_MAX_AGE);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        emailVerified: Boolean(user.email_verified),
        totpEnabled: Boolean(user.totp_enabled),
        isAdmin: Boolean(user.is_admin),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

router.post('/logout', authMiddleware, (req: Request, res: Response) => {
  try {
    const token = req.cookies?.admin_session;
    if (token) {
      invalidateSessionByToken(token);
    }

    createAuditLog({
      userId: req.user!.id,
      action: 'user.logout',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    clearSessionCookie(res);
    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Logout failed' });
  }
});

router.post('/password-reset/request', strictRateLimit, async (req: Request, res: Response) => {
  try {
    const data = passwordResetRequestSchema.parse(req.body);

    const user = getUserByEmail(data.email);
    if (user && !user.is_disabled) {
      const token = createPasswordResetToken(user.id);
      await sendPasswordResetEmail(user.email, token);

      createAuditLog({
        userId: user.id,
        action: 'user.password_reset_request',
        ipAddress: getClientIp(req) || undefined,
        userAgent: getUserAgent(req) || undefined,
      });
    }

    res.json({
      message: 'If an account exists with this email, a password reset link has been sent.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Password reset request error:', error);
    res.status(500).json({ error: 'Password reset request failed' });
  }
});

router.post('/password-reset', strictRateLimit, async (req: Request, res: Response) => {
  try {
    const data = passwordResetSchema.parse(req.body);

    const result = validatePasswordResetToken(data.token);
    if (!result) {
      res.status(400).json({ error: 'Invalid or expired token' });
      return;
    }

    await updatePassword(result.user.id, data.password);
    markTokenUsed(result.resetToken.id);
    invalidateAllUserSessions(result.user.id);

    createAuditLog({
      userId: result.user.id,
      action: 'user.password_reset_complete',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ message: 'Password reset successfully' });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Password reset error:', error);
    res.status(500).json({ error: 'Password reset failed' });
  }
});

router.post('/password/change', authMiddleware, async (req: Request, res: Response) => {
  try {
    const data = changePasswordSchema.parse(req.body);
    const user = req.user!;

    const passwordValid = await verifyPassword(user, data.currentPassword);
    if (!passwordValid) {
      res.status(401).json({ error: 'Current password is incorrect' });
      return;
    }

    await updatePassword(user.id, data.newPassword);
    invalidateOtherSessions(user.id, req.session!.id);

    createAuditLog({
      userId: user.id,
      action: 'user.password_change',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Password change error:', error);
    res.status(500).json({ error: 'Password change failed' });
  }
});

router.get('/me', authMiddleware, (req: Request, res: Response) => {
  const user = req.user!;

  res.json({
    id: user.id,
    email: user.email,
    emailVerified: Boolean(user.email_verified),
    totpEnabled: Boolean(user.totp_enabled),
    isAdmin: Boolean(user.is_admin),
    createdAt: user.created_at,
    lastLoginAt: user.last_login_at,
    username: user.username || null,
    displayName: user.display_name || null,
    firstName: user.first_name || null,
    lastName: user.last_name || null,
    avatarUrl: user.avatar_url || null,
    bio: user.bio || null,
    phone: user.phone || null,
    locale: user.locale || null,
    timezone: user.timezone || null,
  });
});

const profileUpdateSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_-]+$/).optional().nullable(),
  displayName: z.string().max(100).optional().nullable(),
  firstName: z.string().max(50).optional().nullable(),
  lastName: z.string().max(50).optional().nullable(),
  bio: z.string().max(500).optional().nullable(),
  phone: z.string().max(20).optional().nullable(),
  locale: z.string().max(10).optional().nullable(),
  timezone: z.string().max(50).optional().nullable(),
});

router.patch('/profile', authMiddleware, (req: Request, res: Response) => {
  try {
    const data = profileUpdateSchema.parse(req.body);
    const user = req.user!;

    const updated = updateUserProfile(user.id, {
      username: data.username ?? undefined,
      display_name: data.displayName ?? undefined,
      first_name: data.firstName ?? undefined,
      last_name: data.lastName ?? undefined,
      bio: data.bio ?? undefined,
      phone: data.phone ?? undefined,
      locale: data.locale ?? undefined,
      timezone: data.timezone ?? undefined,
    });

    if (!updated) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    createAuditLog({
      userId: user.id,
      action: 'user.profile_update',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({
      id: updated.id,
      email: updated.email,
      emailVerified: Boolean(updated.email_verified),
      totpEnabled: Boolean(updated.totp_enabled),
      isAdmin: Boolean(updated.is_admin),
      createdAt: updated.created_at,
      lastLoginAt: updated.last_login_at,
      username: updated.username || null,
      displayName: updated.display_name || null,
      firstName: updated.first_name || null,
      lastName: updated.last_name || null,
      avatarUrl: updated.avatar_url || null,
      bio: updated.bio || null,
      phone: updated.phone || null,
      locale: updated.locale || null,
      timezone: updated.timezone || null,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    if (error instanceof Error && error.message === 'USERNAME_EXISTS') {
      res.status(409).json({ error: 'Username already taken' });
      return;
    }

    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Profile update failed' });
  }
});

router.get('/sessions', authMiddleware, (req: Request, res: Response) => {
  const sessions = getUserSessions(req.user!.id);

  res.json(
    sessions.map((s) => ({
      id: s.id,
      ipAddress: s.ip_address,
      userAgent: s.user_agent,
      createdAt: s.created_at,
      lastUsedAt: s.last_used_at,
      expiresAt: s.expires_at,
      isCurrent: s.id === req.session!.id,
    }))
  );
});

router.delete('/sessions/:id', authMiddleware, (req: Request, res: Response) => {
  const id = req.params.id as string;

  const sessions = getUserSessions(req.user!.id);
  const session = sessions.find((s) => s.id === id);

  if (!session) {
    res.status(404).json({ error: 'Session not found' });
    return;
  }

  invalidateSession(id);

  res.json({ message: 'Session revoked' });
});

router.delete('/sessions', authMiddleware, (req: Request, res: Response) => {
  try {
    const currentSessionId = req.session!.id;
    const revoked = invalidateOtherSessions(req.user!.id, currentSessionId);

    // Also revoke the user's OIDC grants so "sign out everywhere" actually
    // signs them out everywhere — without this the dashboard session ends but
    // any refresh tokens issued to relying parties keep working.
    const grantsRevoked = revokeAllUserOidcGrants(req.user!.id);

    createAuditLog({
      userId: req.user!.id,
      action: 'user.sessions_revoke_all',
      details: { revokedCount: revoked, grantsRevoked },
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({
      message: `Revoked ${revoked} session(s) and ${grantsRevoked} OIDC grant payload(s)`,
      revoked,
      grantsRevoked,
    });
  } catch (error) {
    console.error('Revoke all sessions error:', error);
    res.status(500).json({ error: 'Failed to revoke sessions' });
  }
});

router.post('/avatar', authMiddleware, avatarUpload.single('file'), (req: Request, res: Response) => {
  try {
    const user = req.user!;

    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    // Remove old avatar file if it exists
    if (user.avatar_url) {
      safeDeleteFile(avatarsDir, user.avatar_url);
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    updateUserProfile(user.id, { avatar_url: avatarUrl });

    createAuditLog({
      userId: user.id,
      action: 'user.avatar_upload',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ avatarUrl });
  } catch (error) {
    console.error('Avatar upload error:', error);
    res.status(500).json({ error: 'Failed to upload avatar' });
  }
});

router.delete('/avatar', authMiddleware, (req: Request, res: Response) => {
  try {
    const user = req.user!;

    if (user.avatar_url) {
      safeDeleteFile(avatarsDir, user.avatar_url);
    }

    updateUserProfile(user.id, { avatar_url: '' });

    createAuditLog({
      userId: user.id,
      action: 'user.avatar_remove',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ message: 'Avatar removed' });
  } catch (error) {
    console.error('Avatar remove error:', error);
    res.status(500).json({ error: 'Failed to remove avatar' });
  }
});

router.post('/totp/setup', authMiddleware, async (req: Request, res: Response) => {
  try {
    const user = req.user!;

    if (user.totp_enabled) {
      res.status(400).json({ error: 'TOTP already enabled' });
      return;
    }

    const { secret, uri } = generateTotpSecret(user);
    const qrCode = await generateQrCode(uri);

    storePendingTotpSecret(user.id, secret);

    res.json({ secret, qrCode });
  } catch (error) {
    console.error('TOTP setup error:', error);
    res.status(500).json({ error: 'TOTP setup failed' });
  }
});

router.post('/totp/enable', authMiddleware, async (req: Request, res: Response) => {
  try {
    const data = totpSetupSchema.parse(req.body);
    const user = req.user!;

    if (user.totp_enabled) {
      res.status(400).json({ error: 'TOTP already enabled' });
      return;
    }

    const secret = getPendingTotpSecret(user.id);
    if (!secret) {
      res.status(400).json({ error: 'No pending TOTP setup. Please start setup again.' });
      return;
    }

    const valid = verifyTotp(secret, data.code);
    if (!valid) {
      res.status(400).json({ error: 'Invalid TOTP code' });
      return;
    }

    const recoveryCodes = generateRecoveryCodes();
    enableTotp(user.id, secret, recoveryCodes);
    clearPendingTotpSecret(user.id);

    createAuditLog({
      userId: user.id,
      action: 'user.totp_enable',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ recoveryCodes });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('TOTP enable error:', error);
    res.status(500).json({ error: 'TOTP enable failed' });
  }
});

router.post('/totp/disable', authMiddleware, async (req: Request, res: Response) => {
  try {
    const data = totpVerifySchema.parse(req.body);
    const user = req.user!;

    if (!user.totp_enabled || !user.totp_secret) {
      res.status(400).json({ error: 'TOTP not enabled' });
      return;
    }

    const decryptedSecret = getDecryptedTotpSecret(user);
    const valid = decryptedSecret ? verifyTotp(decryptedSecret, data.code) : false;
    if (!valid) {
      res.status(400).json({ error: 'Invalid TOTP code' });
      return;
    }

    disableTotp(user.id);
    invalidateOtherSessions(user.id, req.session!.id);

    createAuditLog({
      userId: user.id,
      action: 'user.totp_disable',
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ message: 'TOTP disabled successfully' });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('TOTP disable error:', error);
    res.status(500).json({ error: 'TOTP disable failed' });
  }
});

router.post('/totp/recovery-codes/regenerate', authMiddleware, async (req: Request, res: Response) => {
  try {
    const data = totpVerifySchema.parse(req.body);
    const user = req.user!;

    if (!user.totp_enabled || !user.totp_secret) {
      res.status(400).json({ error: 'TOTP not enabled' });
      return;
    }

    const decryptedSecret = getDecryptedTotpSecret(user);
    const valid = decryptedSecret ? verifyTotp(decryptedSecret, data.code) : false;
    if (!valid) {
      res.status(400).json({ error: 'Invalid TOTP code' });
      return;
    }

    const recoveryCodes = regenerateRecoveryCodes(user.id);

    res.json({ recoveryCodes });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Recovery codes regeneration error:', error);
    res.status(500).json({ error: 'Recovery codes regeneration failed' });
  }
});

export default router;
