import { Router, Request, Response, NextFunction, urlencoded } from 'express';
import { z } from 'zod';
import type Provider from 'oidc-provider';
import {
  getUserByEmail,
  getUserById,
  verifyPassword,
  recordFailedLogin,
  recordSuccessfulLogin,
  isUserLocked,
  getLockoutRemaining,
  isEmailVerificationPending,
} from '../services/user.service.js';
import { verifyTotp, verifyRecoveryCode, getDecryptedTotpSecret } from '../services/totp.service.js';
import { createAuditLog } from '../services/audit.service.js';
import { recordLoginEvent } from '../services/analytics.service.js';
import { sendLockoutNotificationEmail } from '../services/email.service.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import { getClientByClientId } from '../services/client.service.js';
import { isUserAuthorizedForClient } from '../services/client-authorization.service.js';
import { getTurnstileSettings } from '../services/app-settings.service.js';
import { authRateLimit, emailRateLimit } from '../middleware/rate-limit.middleware.js';

function renderErrorPage(
  res: Response,
  statusCode: number,
  title: string,
  message: string,
  detail?: string,
  retryUrl?: string
) {
  res.status(statusCode).render('error', {
    statusCode,
    title,
    message,
    detail: detail || null,
    retryUrl: retryUrl || null,
  });
}

// Server-side cache of password-verified interactions awaiting TOTP. Replaces
// the previous behavior of round-tripping the plaintext password through a
// hidden DOM field in the rendered login form.
interface PendingTwoFactor {
  userId: string;
  // Absolute deadline fixed when the password was verified. Retries never
  // extend it.
  expiresAt: number;
  // Invalid second-factor submissions made against this password
  // verification.
  attempts: number;
}

const pendingTwoFactor = new Map<string, PendingTwoFactor>();
const PENDING_TTL_MS = 5 * 60 * 1000;
// One correct password buys at most this many second-factor guesses. After
// that the marker is dropped and the password step must be repeated, which
// re-runs the account lockout check and the captcha.
const MAX_TOTP_ATTEMPTS_PER_PASSWORD = 5;

function rememberPasswordVerified(uid: string, userId: string): void {
  pendingTwoFactor.set(uid, { userId, expiresAt: Date.now() + PENDING_TTL_MS, attempts: 0 });
}

// Put a consumed marker back for another attempt, preserving its original
// deadline and attempt count.
function rearmPasswordVerified(uid: string, entry: PendingTwoFactor): void {
  pendingTwoFactor.set(uid, entry);
}

function peekPasswordVerified(uid: string): PendingTwoFactor | null {
  const entry = pendingTwoFactor.get(uid);
  if (!entry || Date.now() > entry.expiresAt) return null;
  return entry;
}

function consumePasswordVerified(uid: string): PendingTwoFactor | null {
  // Consume-on-read: any caller that wants to keep the cached state alive
  // (the TOTP retry path) must explicitly re-arm via rearmPasswordVerified.
  // Without this, an unhandled exception between the read and a missing
  // explicit clear would leave the entry alive for the rest of the TTL, which
  // is a replay window we don't want.
  const entry = pendingTwoFactor.get(uid);
  if (!entry) return null;
  pendingTwoFactor.delete(uid);
  if (Date.now() > entry.expiresAt) return null;
  return entry;
}

// Runs after the body parser and before the auth rate limiters. A
// second-factor submission carries no email, so without this the limiters
// would bucket it under an empty account: per-account limiting would not
// apply to TOTP guessing at all, and every such request would share one
// global bucket. Bind the limiter to the account whose password was verified.
function bindRateLimitAccount(req: Request, _res: Response, next: NextFunction): void {
  const pending = peekPasswordVerified(req.params.uid as string);
  if (pending) {
    const user = getUserById(pending.userId);
    if (user) req.rateLimitAccount = user.email;
  }
  next();
}

// Periodically evict expired entries so the map doesn't grow unboundedly.
setInterval(() => {
  const now = Date.now();
  for (const [uid, entry] of pendingTwoFactor) {
    if (now > entry.expiresAt) pendingTwoFactor.delete(uid);
  }
}, 60 * 1000).unref?.();

function lockedMessage(user: Parameters<typeof getLockoutRemaining>[0]): string {
  const minutes = Math.max(1, Math.ceil(getLockoutRemaining(user) / 60));
  return `Account locked. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
}

const loginBodySchema = z.object({
  email: z.string().email().max(254).optional(),
  password: z.string().min(1).max(128).optional(),
  totpCode: z.string().max(20).optional(),
  'cf-turnstile-response': z.string().max(4096).optional(),
});

export function createInteractionRoutes(provider: Provider): Router {
  const router = Router();
  const formParser = urlencoded({ extended: true });

  router.get('/:uid', async (req: Request, res: Response) => {
    try {
      const details = await provider.interactionDetails(req, res);
      const { uid, prompt, params } = details as typeof details & { uid: string };

      res.set('Cache-Control', 'no-store');
      res.set('Pragma', 'no-cache');

      if (req.params.uid !== uid) {
        res.redirect(`/interaction/${uid}`);
        return;
      }

      const clientId = params.client_id as string;
      const client = getClientByClientId(clientId);

      if (prompt.name === 'login') {
        const turnstile = getTurnstileSettings();
        const isNativeClient = client?.application_type === 'native';
        res.render('login', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
          loginBackground: client?.login_background_uri || null,
          turnstileSiteKey: turnstile.enabled && !isNativeClient ? turnstile.siteKey : null,
          error: null,
          email: '',
          requiresTwoFactor: false,
        });
        return;
      }

      if (prompt.name === 'consent') {
        const session = details.session as { accountId: string } | undefined;
        if (!session) {
          res.redirect(`/interaction/${uid}/login`);
          return;
        }

        const user = getUserById(session.accountId);
        if (!user || user.is_disabled) {
          res.redirect(`/interaction/${uid}/login`);
          return;
        }

        if (!user.is_admin && client && !isUserAuthorizedForClient(client.id, user.id)) {
          renderErrorPage(
            res, 403, 'Access Denied',
            'Your account is not authorized to use this application.',
            'Contact your administrator to request access to this application.'
          );
          return;
        }

        res.render('consent', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
          requestedScopes: (params.scope as string || '').split(' ').filter(Boolean),
        });
        return;
      }

      renderErrorPage(
        res, 400, 'Bad Request',
        'The server received an interaction type it doesn\'t understand.',
        'This usually means the authorization request was malformed. Go back to the application and try again.'
      );
    } catch (error: any) {
      console.error('Interaction error:', error);
      if (error?.name === 'SessionNotFound') {
        renderErrorPage(
          res, 400, 'Session Expired',
          'Your interaction session has expired or is no longer valid.',
          'Please go back to the application you were trying to sign into and start the authorization process again.'
        );
        return;
      }
      renderErrorPage(
        res, 500, 'Something Went Wrong',
        'An unexpected error occurred while processing the interaction.',
        'Please try again. If the problem persists, contact your administrator.'
      );
    }
  });

  // formParser MUST run before the rate limiters: authRateLimit and
  // emailRateLimit derive their bucket key from the submitted email, or from
  // the account bindRateLimitAccount resolves for a second-factor step.
  //
  // Every failed attempt below is rendered with a 4xx status. Both limiters
  // use skipSuccessfulRequests, so a failure answered with 200 would be
  // dropped from the count and could be retried without limit.
  router.post('/:uid/login', formParser, bindRateLimitAccount, authRateLimit, emailRateLimit, async (req: Request, res: Response) => {
    try {
      const parsedBody = loginBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        res.status(400).render('error', {
          statusCode: 400,
          title: 'Bad Request',
          message: 'Your login submission was malformed.',
          detail: 'Please return to the application and try again.',
          retryUrl: null,
        });
        return;
      }
      const { email, password, totpCode } = parsedBody.data;
      const turnstileToken = parsedBody.data['cf-turnstile-response'];
      const ipAddress = getClientIp(req);
      const userAgent = getUserAgent(req);

      const details = await provider.interactionDetails(req, res);
      const { uid, params } = details as typeof details & { uid: string };
      const clientId = params.client_id as string;
      const client = getClientByClientId(clientId);

      // The pending second-factor state and the rate-limit binding are both
      // keyed by interaction UID; make sure the UID in the URL is the one the
      // interaction cookie actually belongs to.
      if (req.params.uid !== uid) {
        renderErrorPage(
          res, 400, 'Bad Request',
          'This sign-in request does not match your current session.',
          'Please go back to the application and start the sign-in process again.'
        );
        return;
      }

      const turnstile = getTurnstileSettings();
      // Skip Turnstile for native OAuth clients (ASWebAuthenticationSession can't render it)
      const isNativeClient = client?.application_type === 'native';

      const renderLogin = (
        statusCode: number,
        error: string,
        requiresTwoFactor = false,
        displayEmail = ''
      ) => {
        res.status(statusCode).render('login', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
          loginBackground: client?.login_background_uri || null,
          turnstileSiteKey: turnstile.enabled && !isNativeClient ? turnstile.siteKey : null,
          error,
          email: displayEmail,
          requiresTwoFactor,
        });
      };

      const loginEvent = (userId: string | undefined, success: boolean, failureReason?: string) =>
        recordLoginEvent({
          userId,
          clientId,
          success,
          failureReason,
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });

      const audit = (userId: string, action: Parameters<typeof createAuditLog>[0]['action'], auditDetails: Record<string, unknown>) =>
        createAuditLog({
          userId,
          action,
          details: auditDetails,
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });

      // Detect step 2: an in-flight password-verified state already exists for
      // this interaction UID. We never re-read the plaintext password from the
      // client — it was already validated on the first POST.
      const pending = consumePasswordVerified(uid);

      if (pending) {
        // Step 2: TOTP verification
        const user = getUserById(pending.userId);
        if (!user || user.is_disabled) {
          renderLogin(401, 'Session expired, please sign in again');
          return;
        }

        // The account may have been locked since the password was verified,
        // by this flow's own failures or by a parallel one. A locked account
        // gets no further second-factor guesses.
        if (isUserLocked(user)) {
          loginEvent(user.id, false, 'account_locked');
          renderLogin(423, lockedMessage(user));
          return;
        }

        if (!totpCode) {
          rearmPasswordVerified(uid, pending);
          renderLogin(400, 'Two-factor authentication code required', true);
          return;
        }

        const decryptedSecret = getDecryptedTotpSecret(user);
        const totpValid = decryptedSecret ? verifyTotp(decryptedSecret, totpCode) : false;
        const recoveryValid = !totpValid && verifyRecoveryCode(user, totpCode);

        if (!totpValid && !recoveryValid) {
          const lockout = recordFailedLogin(user);
          loginEvent(user.id, false, 'invalid_totp');
          audit(user.id, 'user.login_failed', { reason: 'invalid_totp', clientId });

          if (lockout.isLocked && lockout.lockoutDuration) {
            // Lockout reached: the password-verified marker stays consumed.
            await sendLockoutNotificationEmail(user.email, lockout.lockoutDuration);
            audit(user.id, 'user.lockout', { duration: lockout.lockoutDuration });
            const minutes = Math.ceil(lockout.lockoutDuration / 60);
            renderLogin(423, `Account locked. Try again in ${minutes} minutes.`);
            return;
          }

          const attempts = pending.attempts + 1;
          if (attempts >= MAX_TOTP_ATTEMPTS_PER_PASSWORD) {
            renderLogin(401, 'Too many invalid codes. Please sign in again.');
            return;
          }

          rearmPasswordVerified(uid, { ...pending, attempts });
          renderLogin(401, 'Invalid two-factor code', true);
          return;
        }

        if (!user.is_admin && client && !isUserAuthorizedForClient(client.id, user.id)) {
          renderLogin(403, 'Your account is not authorized to use this application');
          return;
        }

        recordSuccessfulLogin(user.id, ipAddress);
        loginEvent(user.id, true);
        audit(user.id, 'user.login', { clientId });

        await provider.interactionFinished(req, res, { login: { accountId: user.id } }, {
          mergeWithLastSubmission: false,
        });
        return;
      }

      // Step 1: email + password
      if (!email || !password) {
        renderLogin(400, 'Email and password are required', false, email || '');
        return;
      }

      if (turnstile.enabled && !isNativeClient) {
        if (!turnstileToken) {
          renderLogin(400, 'Please complete the captcha verification', false, email);
          return;
        }
        try {
          const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              secret: turnstile.secretKey,
              response: turnstileToken,
              remoteip: ipAddress || '',
            }),
          });
          const verifyData = await verifyRes.json() as { success: boolean; 'error-codes'?: string[] };
          if (!verifyData.success) {
            console.error('Turnstile verification failed:', JSON.stringify(verifyData));
            renderLogin(400, 'Captcha verification failed. Please try again.', false, email);
            return;
          }
        } catch (err) {
          console.error('Turnstile verification error:', err);
          renderLogin(400, 'Captcha verification failed. Please try again.', false, email);
          return;
        }
      }

      const user = getUserByEmail(email);
      if (!user) {
        loginEvent(undefined, false, 'user_not_found');
        renderLogin(401, 'Invalid credentials', false, email);
        return;
      }

      if (user.is_disabled) {
        loginEvent(user.id, false, 'account_disabled');
        renderLogin(403, 'Account disabled', false, email);
        return;
      }

      if (isUserLocked(user)) {
        loginEvent(user.id, false, 'account_locked');
        renderLogin(423, lockedMessage(user), false, email);
        return;
      }

      const passwordValid = await verifyPassword(user, password);
      if (!passwordValid) {
        const lockout = recordFailedLogin(user);
        loginEvent(user.id, false, 'invalid_password');
        audit(user.id, 'user.login_failed', { reason: 'invalid_password', clientId });

        if (lockout.isLocked && lockout.lockoutDuration) {
          await sendLockoutNotificationEmail(user.email, lockout.lockoutDuration);
          audit(user.id, 'user.lockout', { duration: lockout.lockoutDuration });
        }

        renderLogin(401, 'Invalid credentials', false, email);
        return;
      }

      // Accounts created through an email-locked invite stay unusable until
      // the mailbox is verified. Checked only after the password, so it does
      // not reveal anything to someone who doesn't hold the credentials.
      if (isEmailVerificationPending(user)) {
        loginEvent(user.id, false, 'email_unverified');
        renderLogin(403, 'Please verify your email address before signing in. Check your inbox for the verification link.', false, email);
        return;
      }

      if (user.totp_enabled && user.totp_secret) {
        // Stash a server-side "password verified" marker keyed by interaction
        // UID so the next POST only needs the TOTP code. The previous design
        // round-tripped the plaintext password through a hidden DOM field.
        rememberPasswordVerified(uid, user.id);
        renderLogin(200, 'Enter your two-factor code', true, email);
        return;
      }

      if (!user.is_admin && client && !isUserAuthorizedForClient(client.id, user.id)) {
        renderLogin(403, 'Your account is not authorized to use this application', false, email);
        return;
      }

      recordSuccessfulLogin(user.id, ipAddress);
      loginEvent(user.id, true);
      audit(user.id, 'user.login', { clientId });

      await provider.interactionFinished(req, res, { login: { accountId: user.id } }, {
        mergeWithLastSubmission: false,
      });
    } catch (error: any) {
      console.error('Login interaction error:', error);
      if (error?.name === 'SessionNotFound') {
        renderErrorPage(
          res, 400, 'Session Expired',
          'Your login session has expired or is no longer valid.',
          'Please go back to the application you were trying to sign into and start the login process again.'
        );
        return;
      }
      renderErrorPage(
        res, 500, 'Login Failed',
        'An unexpected error occurred while processing your login.',
        'Please try again. If the problem persists, contact your administrator.'
      );
    }
  });

  router.post('/:uid/consent', async (req: Request, res: Response) => {
    try {
      const details = await provider.interactionDetails(req, res);
      const { uid, prompt, params, session } = details as typeof details & { uid: string };
      const clientId = params.client_id as string;

      if (req.params.uid !== uid) {
        res.redirect(`/interaction/${uid}`);
        return;
      }

      if (!session) {
        res.redirect(`/interaction/${uid}/login`);
        return;
      }

      const user = getUserById(session.accountId);
      const oauthClient = getClientByClientId(clientId);
      if (!user || user.is_disabled) {
        res.redirect(`/interaction/${uid}/login`);
        return;
      }

      if (!user.is_admin && oauthClient && !isUserAuthorizedForClient(oauthClient.id, user.id)) {
        renderErrorPage(
          res, 403, 'Access Denied',
          'Your account is not authorized to use this application.',
          'Contact your administrator to request access to this application.'
        );
        return;
      }

      const grant = new provider.Grant({
        accountId: session.accountId,
        clientId,
      });

      if (prompt.details.missingOIDCScope) {
        const scopes = prompt.details.missingOIDCScope as string[];
        grant.addOIDCScope(scopes.join(' '));
      }

      if (prompt.details.missingOIDCClaims) {
        const claims = prompt.details.missingOIDCClaims as string[];
        grant.addOIDCClaims(claims);
      }

      if (prompt.details.missingResourceScopes) {
        const resourceScopes = prompt.details.missingResourceScopes as Record<
          string,
          string[]
        >;
        for (const [indicator, scopes] of Object.entries(resourceScopes)) {
          grant.addResourceScope(indicator, scopes.join(' '));
        }
      }

      const grantId = await grant.save();

      createAuditLog({
        userId: session.accountId,
        action: 'oauth.authorize',
        details: { clientId, scope: params.scope },
        ipAddress: getClientIp(req) || undefined,
        userAgent: getUserAgent(req) || undefined,
      });

      const result = {
        consent: {
          grantId,
        },
      };

      await provider.interactionFinished(req, res, result, {
        mergeWithLastSubmission: true,
      });
    } catch (error: any) {
      console.error('Consent interaction error:', error);
      if (error?.name === 'SessionNotFound') {
        renderErrorPage(
          res, 400, 'Session Expired',
          'Your consent session has expired or is no longer valid.',
          'Please go back to the application and start the authorization process again.'
        );
        return;
      }
      renderErrorPage(
        res, 500, 'Consent Failed',
        'An unexpected error occurred while processing your authorization.',
        'Please try again. If the problem persists, contact your administrator.'
      );
    }
  });

  router.get('/:uid/abort', async (req: Request, res: Response) => {
    try {
      const result = {
        error: 'access_denied',
        error_description: 'User cancelled the authorization',
      };

      await provider.interactionFinished(req, res, result, {
        mergeWithLastSubmission: false,
      });
    } catch (error) {
      console.error('Abort interaction error:', error);
      renderErrorPage(
        res, 500, 'Abort Failed',
        'An unexpected error occurred while cancelling the authorization.',
        'You can close this tab and return to the application.'
      );
    }
  });

  return router;
}
