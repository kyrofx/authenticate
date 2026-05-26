import { Router, Request, Response, urlencoded } from 'express';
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
const pendingTwoFactor = new Map<string, { userId: string; expiresAt: number }>();
const PENDING_TTL_MS = 5 * 60 * 1000;

function rememberPasswordVerified(uid: string, userId: string): void {
  pendingTwoFactor.set(uid, { userId, expiresAt: Date.now() + PENDING_TTL_MS });
}

function consumePasswordVerified(uid: string): string | null {
  // Consume-on-read: any caller that wants to keep the cached state alive
  // (e.g. TOTP retry path) must explicitly re-arm via rememberPasswordVerified.
  // Without this, an unhandled exception between the read and a missing
  // explicit clear would leave the entry alive for the rest of the TTL, which
  // is a replay window we don't want.
  const entry = pendingTwoFactor.get(uid);
  if (!entry) return null;
  pendingTwoFactor.delete(uid);
  if (Date.now() > entry.expiresAt) return null;
  return entry.userId;
}

function clearPasswordVerified(uid: string): void {
  pendingTwoFactor.delete(uid);
}

// Periodically evict expired entries so the map doesn't grow unboundedly.
setInterval(() => {
  const now = Date.now();
  for (const [uid, entry] of pendingTwoFactor) {
    if (now > entry.expiresAt) pendingTwoFactor.delete(uid);
  }
}, 60 * 1000).unref?.();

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

  // formParser MUST run before the rate limiters. authRateLimit and
  // emailRateLimit derive their bucket key from req.body.email — if the body
  // isn't parsed yet, every login attempt collapses to the same key
  // (`${ip}:` for authRateLimit, `email:` globally for emailRateLimit),
  // which turns emailRateLimit into a global DoS vector instead of a
  // per-account brute-force defense.
  router.post('/:uid/login', formParser, authRateLimit, emailRateLimit, async (req: Request, res: Response) => {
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

      const turnstile = getTurnstileSettings();
      // Skip Turnstile for native OAuth clients (ASWebAuthenticationSession can't render it)
      const isNativeClient = client?.application_type === 'native';

      const renderError = (error: string, requiresTwoFactor = false, displayEmail = '') => {
        res.render('login', {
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

      // Detect step 2: an in-flight password-verified state already exists for
      // this interaction UID. We never re-read the plaintext password from the
      // client — it was already validated on the first POST.
      const cachedUserId = consumePasswordVerified(uid);

      if (cachedUserId) {
        // Step 2: TOTP verification
        const user = getUserById(cachedUserId);
        if (!user || user.is_disabled) {
          clearPasswordVerified(uid);
          renderError('Session expired, please sign in again');
          return;
        }
        if (!totpCode) {
          // Re-arm the pending state so the user can retry
          rememberPasswordVerified(uid, user.id);
          renderError('Two-factor authentication code required', true);
          return;
        }

        const decryptedSecret = getDecryptedTotpSecret(user);
        const totpValid = decryptedSecret ? verifyTotp(decryptedSecret, totpCode) : false;
        const recoveryValid = !totpValid && verifyRecoveryCode(user, totpCode);

        if (!totpValid && !recoveryValid) {
          recordFailedLogin(user);
          recordLoginEvent({
            userId: user.id,
            clientId,
            success: false,
            failureReason: 'invalid_totp',
            ipAddress: ipAddress || undefined,
            userAgent: userAgent || undefined,
          });
          createAuditLog({
            userId: user.id,
            action: 'user.login_failed',
            details: { reason: 'invalid_totp', clientId },
            ipAddress: ipAddress || undefined,
            userAgent: userAgent || undefined,
          });
          rememberPasswordVerified(uid, user.id);
          renderError('Invalid two-factor code', true);
          return;
        }

        const oauthClient = getClientByClientId(clientId);
        if (!user.is_admin && oauthClient && !isUserAuthorizedForClient(oauthClient.id, user.id)) {
          clearPasswordVerified(uid);
          renderError('Your account is not authorized to use this application');
          return;
        }

        clearPasswordVerified(uid);
        recordSuccessfulLogin(user.id, ipAddress);
        recordLoginEvent({
          userId: user.id,
          clientId,
          success: true,
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });
        createAuditLog({
          userId: user.id,
          action: 'user.login',
          details: { clientId },
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });

        await provider.interactionFinished(req, res, { login: { accountId: user.id } }, {
          mergeWithLastSubmission: false,
        });
        return;
      }

      // Step 1: email + password
      if (!email || !password) {
        renderError('Email and password are required', false, email || '');
        return;
      }

      if (turnstile.enabled && !isNativeClient) {
        if (!turnstileToken) {
          renderError('Please complete the captcha verification', false, email);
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
            renderError('Captcha verification failed. Please try again.', false, email);
            return;
          }
        } catch (err) {
          console.error('Turnstile verification error:', err);
          renderError('Captcha verification failed. Please try again.', false, email);
          return;
        }
      }

      const user = getUserByEmail(email);
      if (!user) {
        recordLoginEvent({
          clientId,
          success: false,
          failureReason: 'user_not_found',
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });
        renderError('Invalid credentials', false, email);
        return;
      }

      if (user.is_disabled) {
        recordLoginEvent({
          userId: user.id,
          clientId,
          success: false,
          failureReason: 'account_disabled',
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });
        renderError('Account disabled', false, email);
        return;
      }

      if (isUserLocked(user)) {
        const remaining = getLockoutRemaining(user);
        const minutes = Math.ceil(remaining / 60);
        recordLoginEvent({
          userId: user.id,
          clientId,
          success: false,
          failureReason: 'account_locked',
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });
        renderError(`Account locked. Try again in ${minutes} minutes.`, false, email);
        return;
      }

      const passwordValid = await verifyPassword(user, password);
      if (!passwordValid) {
        const lockout = recordFailedLogin(user);

        recordLoginEvent({
          userId: user.id,
          clientId,
          success: false,
          failureReason: 'invalid_password',
          ipAddress: ipAddress || undefined,
          userAgent: userAgent || undefined,
        });

        createAuditLog({
          userId: user.id,
          action: 'user.login_failed',
          details: { reason: 'invalid_password', clientId },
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

        renderError('Invalid credentials', false, email);
        return;
      }

      if (user.totp_enabled && user.totp_secret) {
        // Stash a server-side "password verified" marker keyed by interaction
        // UID so the next POST only needs the TOTP code. The previous design
        // round-tripped the plaintext password through a hidden DOM field.
        rememberPasswordVerified(uid, user.id);
        renderError('Enter your two-factor code', true, email);
        return;
      }

      const oauthClient = getClientByClientId(clientId);
      if (!user.is_admin && oauthClient && !isUserAuthorizedForClient(oauthClient.id, user.id)) {
        renderError('Your account is not authorized to use this application', false, email);
        return;
      }

      recordSuccessfulLogin(user.id, ipAddress);

      recordLoginEvent({
        userId: user.id,
        clientId,
        success: true,
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });

      createAuditLog({
        userId: user.id,
        action: 'user.login',
        details: { clientId },
        ipAddress: ipAddress || undefined,
        userAgent: userAgent || undefined,
      });

      const result = {
        login: {
          accountId: user.id,
        },
      };

      await provider.interactionFinished(req, res, result, {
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
