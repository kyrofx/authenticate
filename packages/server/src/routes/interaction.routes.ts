import { Router, Request, Response, urlencoded } from 'express';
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
import { getDb } from '../db/index.js';
import { isUserAuthorizedForClient } from '../services/client-authorization.service.js';
import { getTurnstileSettings } from '../services/app-settings.service.js';
import { authRateLimit, emailRateLimit } from '../middleware/rate-limit.middleware.js';
import { config } from '../config.js';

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

function debugInteractionCookie(req: Request) {
  const raw = req.cookies?._interaction_v2 || req.cookies?._interaction;
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  console.error(`[interaction-debug] Request path: ${req.path}`);
  console.error(`[interaction-debug] Cookie _interaction_v2: ${raw ? raw.substring(0, 16) + '...' : 'MISSING'}`);
  console.error(`[interaction-debug] Cookie _interaction_v2.sig: ${req.cookies?.['_interaction_v2.sig'] ? 'present' : 'MISSING'}`);

  // Check if the interaction record exists in the DB (ignoring expiry)
  if (raw) {
    const exact = db.prepare(
      'SELECT id, type, expires_at, created_at FROM oidc_payloads WHERE id = ? AND type = ?'
    ).get(raw, 'Interaction') as any;
    const withExpiry = db.prepare(
      'SELECT id, expires_at FROM oidc_payloads WHERE id = ? AND type = ? AND (expires_at IS NULL OR expires_at > ?)'
    ).get(raw, 'Interaction', now) as any;
    console.error(`[interaction-debug] DB lookup (no expiry check): ${exact ? `FOUND (expires_at=${exact.expires_at}, created_at=${exact.created_at})` : 'NOT FOUND'}`);
    console.error(`[interaction-debug] DB lookup (with expiry check): ${withExpiry ? 'FOUND' : 'NOT FOUND (expired or missing)'}`);
  }

  // Show recent interactions
  const recent = db.prepare(
    'SELECT id, expires_at, created_at FROM oidc_payloads WHERE type = ? ORDER BY created_at DESC LIMIT 5'
  ).all('Interaction') as any[];
  console.error(`[interaction-debug] Recent Interactions in DB: ${recent.length === 0 ? 'NONE' : JSON.stringify(recent.map((r: any) => ({ id: r.id.substring(0, 12) + '...', age: now - r.created_at + 's', expired: r.expires_at ? r.expires_at < now : false })))}`);

  // Show total interaction count
  const count = db.prepare('SELECT COUNT(*) as c FROM oidc_payloads WHERE type = ?').get('Interaction') as any;
  console.error(`[interaction-debug] Total Interaction records: ${count?.c || 0}`);
}

export function createInteractionRoutes(provider: Provider): Router {
  const router = Router();
  const formParser = urlencoded({ extended: true });

  router.get('/:uid', async (req: Request, res: Response) => {
    try {
      console.error(`[GET /interaction] uid=${req.params.uid}, x-forwarded-proto=${req.headers['x-forwarded-proto']}, host=${req.headers.host}, user-agent=${(req.headers['user-agent'] || '').substring(0, 80)}`);
      debugInteractionCookie(req);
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
          password: '',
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
        console.error('SessionNotFound debug — cookies present:', req.headers.cookie ? req.headers.cookie.replace(/=([^;]{8})[^;]*/g, '=$1...') : '(none)');
        debugInteractionCookie(req);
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

  router.post('/:uid/login', authRateLimit, emailRateLimit, formParser, async (req: Request, res: Response) => {
    try {
      console.error(`[POST /login] uid=${req.params.uid}, x-forwarded-proto=${req.headers['x-forwarded-proto']}, host=${req.headers.host}, user-agent=${(req.headers['user-agent'] || '').substring(0, 80)}`);
      debugInteractionCookie(req);

      const { email, password, totpCode } = req.body;
      const ipAddress = getClientIp(req);
      const userAgent = getUserAgent(req);

      const details = await provider.interactionDetails(req, res);
      const { uid, params } = details as typeof details & { uid: string };
      const clientId = params.client_id as string;
      const client = getClientByClientId(clientId);

      const turnstile = getTurnstileSettings();
      // Skip Turnstile for native OAuth clients (ASWebAuthenticationSession can't render it)
      const isNativeClient = client?.application_type === 'native';

      const renderError = (error: string, requiresTwoFactor = false) => {
        res.render('login', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
          loginBackground: client?.login_background_uri || null,
          turnstileSiteKey: turnstile.enabled && !isNativeClient ? turnstile.siteKey : null,
          error,
          email,
          password: requiresTwoFactor ? password : '',
          requiresTwoFactor,
        });
      };

      if (!email || !password) {
        renderError('Email and password are required');
        return;
      }

      if (turnstile.enabled && !isNativeClient) {
        const turnstileToken = req.body['cf-turnstile-response'];
        if (!turnstileToken) {
          renderError('Please complete the captcha verification');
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
            renderError('Captcha verification failed. Please try again.');
            return;
          }
        } catch (err) {
          console.error('Turnstile verification error:', err);
          renderError('Captcha verification failed. Please try again.');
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
        renderError('Invalid credentials');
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
        renderError('Account disabled');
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
        renderError(`Account locked. Try again in ${minutes} minutes.`);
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

        renderError('Invalid credentials');
        return;
      }

      if (user.totp_enabled && user.totp_secret) {
        if (!totpCode) {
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

          renderError('Invalid two-factor code', true);
          return;
        }
      }

      const oauthClient = getClientByClientId(clientId);
      if (!user.is_admin && oauthClient && !isUserAuthorizedForClient(oauthClient.id, user.id)) {
        renderError('Your account is not authorized to use this application');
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
        console.error('SessionNotFound debug — cookies present:', req.headers.cookie ? req.headers.cookie.replace(/=([^;]{8})[^;]*/g, '=$1...') : '(none)');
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
        console.error('SessionNotFound debug — cookies present:', req.headers.cookie ? req.headers.cookie.replace(/=([^;]{8})[^;]*/g, '=$1...') : '(none)');
        debugInteractionCookie(req);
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
