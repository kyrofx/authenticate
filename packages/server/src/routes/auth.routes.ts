import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { nanoid } from 'nanoid';
import {
  hashPassword,
  insertUser,
  setPasswordHash,
  markAccountPqSecured,
  isAccountPqSecured,
  getUserByEmail,
  getUserByVerificationToken,
  verifyPassword,
  isEmailVerificationPending,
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
  completeEmailVerification,
  InviteError,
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
  claimPasswordResetToken,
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
import { verifyTurnstileToken } from '../services/turnstile.service.js';
import {
  issueTwoFactorChallenge,
  isTwoFactorChallengeValid,
  recordTwoFactorChallengeFailure,
  consumeTwoFactorChallenge,
} from '../services/two-factor-challenge.service.js';
import { revokeAllUserOidcGrants } from '../oidc/adapter.js';
import { passwordSchema } from '../utils/password.js';
import { getDb } from '../db/index.js';
import { THEME_COOKIE_NAME } from '../utils/theme.js';

const router = Router();

const dataDir = path.dirname(config.resolvePath(config.DATABASE_PATH));
export const avatarsDir = path.resolve(dataDir, 'uploads/avatars');

export function safeDeleteFile(baseDir: string, storedPath: string): void {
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
  // Returned by the password step when a second factor is required; sent
  // back with the code so the captcha is not asked for (or verified) twice.
  twoFactorToken: z.string().max(128).optional(),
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

// Remember the interface theme. The choice lives in one cookie, `kn_theme`,
// that every KyroNET tool and Aegis read, so the sign-in page opens in the
// theme the person was just using. It is deliberately readable by scripts
// (not HttpOnly) and carries nothing but `dark` or `light`. Set
// THEME_COOKIE_DOMAIN to the parent domain the tools share (for example
// `kyro.dog`) to share it across them; unset, it is scoped to this host.
const themeSchema = z.object({ theme: z.enum(['dark', 'light']) });

router.post('/theme', (req: Request, res: Response) => {
  const parsed = themeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Theme must be dark or light.' });
    return;
  }

  res.cookie(THEME_COOKIE_NAME, parsed.data.theme, {
    path: '/',
    maxAge: 365 * 24 * 60 * 60 * 1000,
    sameSite: 'lax',
    httpOnly: false,
    secure: config.isProd && !config.INSECURE_COOKIES,
    ...(config.THEME_COOKIE_DOMAIN ? { domain: config.THEME_COOKIE_DOMAIN } : {}),
  });
  res.status(204).send();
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
    const emailLocked = Boolean(invite.email);
    if (invite.email && invite.email.normalize('NFC').toLowerCase() !== data.email.normalize('NFC').toLowerCase()) {
      res.status(400).json({ error: 'This invite is for a different email address' });
      return;
    }

    if (getUserByEmail(data.email)) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    // Argon2 is the only asynchronous step. Everything that follows runs in
    // one synchronous SQLite transaction: the invite is claimed with a
    // conditional UPDATE and the user row is inserted in the same unit, so a
    // request that loses the race for the last invite use rolls back and
    // leaves no account behind. (Previously the validity check above ran
    // before the hash and the invite was consumed in a separate transaction
    // after the user already existed.)
    const passwordHash = await hashPassword(data.password);

    const user = getDb().transaction(() => {
      // An email-locked invite only proves someone typed the right address.
      // Such accounts cannot sign in, and receive none of the invite's roles
      // or client authorizations, until the mailbox is verified.
      const created = insertUser(data.email, passwordHash, {
        emailVerificationRequired: emailLocked,
      });

      if (data.username || data.displayName || data.firstName || data.lastName) {
        updateUserProfile(created.id, {
          username: data.username,
          display_name: data.displayName,
          first_name: data.firstName,
          last_name: data.lastName,
        });
      }

      useInvite(invite.id, created.id, { deferGrants: emailLocked });
      return created;
    })();

    await sendVerificationEmail(
      user.email,
      user.email_verification_token!
    );

    createAuditLog({
      userId: user.id,
      action: 'user.register',
      details: { inviteId: invite.id, emailVerificationRequired: emailLocked },
      ipAddress: ipAddress || undefined,
      userAgent: userAgent || undefined,
    });

    res.status(201).json({
      message: emailLocked
        ? 'Registration successful. Verify your email address to activate your account; you cannot sign in until you do.'
        : 'Registration successful. Please check your email to verify your account.',
      emailVerificationRequired: emailLocked,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    if (error instanceof InviteError) {
      res.status(400).json({ error: error.message });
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

    completeEmailVerification(user.id);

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

// Unauthenticated resend for accounts that cannot sign in until verified
// (email-locked invites). Always answers identically so it cannot be used to
// probe which addresses have accounts.
router.post('/verification/resend', strictRateLimit, async (req: Request, res: Response) => {
  try {
    const data = passwordResetRequestSchema.parse(req.body);
    const user = getUserByEmail(data.email);

    if (user && !user.is_disabled && !user.email_verified) {
      const token = regenerateEmailVerification(user.id);
      await sendVerificationEmail(user.email, token);
    }

    res.json({
      message: 'If an unverified account exists for this email, a new verification link has been sent.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Failed to send verification email' });
  }
});

router.post('/login', authRateLimit, emailRateLimit, async (req: Request, res: Response) => {
  try {
    const data = loginSchema.parse(req.body);
    const ipAddress = getClientIp(req);
    const userAgent = getUserAgent(req);

    // A code-step request carries the challenge issued by the password step
    // instead of a captcha token. Turnstile tokens are single-use, so the one
    // from the password step cannot be verified again here.
    const challengeUser = data.twoFactorToken ? getUserByEmail(data.email) : null;
    const hasChallenge = Boolean(
      data.twoFactorToken && challengeUser &&
      isTwoFactorChallengeValid(data.twoFactorToken, challengeUser.id)
    );
    if (data.twoFactorToken && !hasChallenge) {
      res.status(401).json({
        error: 'Your sign-in session expired. Sign in again.',
        code: 'two_factor_restart',
      });
      return;
    }

    // Validate Cloudflare Turnstile if configured
    const turnstile = getTurnstileSettings();
    if (turnstile.enabled && !hasChallenge) {
      if (!data.turnstileToken) {
        res.status(400).json({ error: 'Complete the captcha check, then sign in again.' });
        return;
      }
      if (!(await verifyTurnstileToken(data.turnstileToken, ipAddress))) {
        res.status(400).json({ error: 'The captcha check failed. Try again.' });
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
      res.status(401).json({ error: 'Email or password is incorrect. Check both and try again.' });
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
      res.status(401).json({ error: 'This account is disabled. Ask an accounts administrator.' });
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

      res.status(401).json({ error: 'Email or password is incorrect. Check both and try again.' });
      return;
    }

    // Accounts created through an email-locked invite stay unusable until
    // the mailbox is verified. Checked after the password so it reveals
    // nothing to a caller who does not hold the credentials.
    if (isEmailVerificationPending(user)) {
      recordLoginEvent({
        userId: user.id,
        success: false,
        failureReason: 'email_unverified',
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });
      res.status(403).json({
        error: 'Verify your email address before signing in. Check your inbox for the link.',
        code: 'email_verification_required',
      });
      return;
    }

    if (user.totp_enabled && user.totp_secret) {
      if (!data.totpCode) {
        res.status(200).json({
          requiresTwoFactor: true,
          twoFactorToken: hasChallenge ? data.twoFactorToken : issueTwoFactorChallenge(user.id),
        });
        return;
      }

      const decryptedSecret = getDecryptedTotpSecret(user);
      const totpValid = decryptedSecret ? verifyTotp(decryptedSecret, data.totpCode) : false;
      const recoveryValid = !totpValid && verifyRecoveryCode(user, data.totpCode);

      if (!totpValid && !recoveryValid) {
        const lockout = recordFailedLogin(user);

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

        // The challenge allows a bounded number of wrong codes. Once it is
        // used up (or the account locked) the password step, captcha
        // included, has to be repeated.
        const canRetry = hasChallenge && !lockout.isLocked &&
          recordTwoFactorChallengeFailure(data.twoFactorToken!);
        if (hasChallenge && !canRetry) {
          consumeTwoFactorChallenge(data.twoFactorToken!);
          res.status(401).json({
            error: lockout.isLocked
              ? 'Account locked. Try again later.'
              : 'Too many invalid codes. Sign in again.',
            code: 'two_factor_restart',
          });
          return;
        }

        res.status(401).json({ error: 'That code is not valid. Enter the current code from your app.' });
        return;
      }
    }

    if (data.twoFactorToken) consumeTwoFactorChallenge(data.twoFactorToken);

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
        pqSecured: isAccountPqSecured(user),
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

    // Hash first (the only await), then claim the token and apply every
    // effect in one synchronous transaction. The claim is a conditional
    // UPDATE, so of two overlapping requests holding the same token exactly
    // one proceeds; the other changes nothing.
    const passwordHash = await hashPassword(data.password);

    const outcome = getDb().transaction(() => {
      if (!claimPasswordResetToken(result.resetToken.id)) {
        return null;
      }
      setPasswordHash(result.user.id, passwordHash);
      markAccountPqSecured(result.user.id);
      invalidateAllUserSessions(result.user.id);
      // Recovering the account must also cut off whoever prompted the
      // recovery: revoke delegated OIDC grants, refresh tokens and sessions,
      // not just dashboard sessions.
      return { grantsRevoked: revokeAllUserOidcGrants(result.user.id) };
    })();

    if (!outcome) {
      res.status(400).json({ error: 'Invalid or expired token' });
      return;
    }

    createAuditLog({
      userId: result.user.id,
      action: 'user.password_reset_complete',
      details: { grantsRevoked: outcome.grantsRevoked },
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

    const passwordHash = await hashPassword(data.newPassword);

    // Keep this dashboard session, end every other one, and revoke all
    // delegated OIDC grants and refresh tokens: a password change is how a
    // user evicts someone who obtained their old credentials or tokens.
    const grantsRevoked = getDb().transaction(() => {
      setPasswordHash(user.id, passwordHash);
      markAccountPqSecured(user.id);
      invalidateOtherSessions(user.id, req.session!.id);
      return revokeAllUserOidcGrants(user.id);
    })();

    createAuditLog({
      userId: user.id,
      action: 'user.password_change',
      details: { grantsRevoked },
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
    // False for an account that predates the post-quantum rollout and has
    // not changed its password since; the dashboard asks the owner to.
    pqSecured: isAccountPqSecured(user),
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

export const profileUpdateSchema = z.object({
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
