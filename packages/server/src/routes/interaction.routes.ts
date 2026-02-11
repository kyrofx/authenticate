import { Router, Request, Response } from 'express';
import type Provider from 'oidc-provider';
import {
  getUserByEmail,
  verifyPassword,
  recordFailedLogin,
  recordSuccessfulLogin,
  isUserLocked,
  getLockoutRemaining,
} from '../services/user.service.js';
import { verifyTotp, verifyRecoveryCode } from '../services/totp.service.js';
import { createAuditLog } from '../services/audit.service.js';
import { recordLoginEvent } from '../services/analytics.service.js';
import { sendLockoutNotificationEmail } from '../services/email.service.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import { getClientByClientId } from '../services/client.service.js';

export function createInteractionRoutes(provider: Provider): Router {
  const router = Router();

  router.get('/:uid', async (req: Request, res: Response) => {
    try {
      const { uid } = req.params;
      const details = await provider.interactionDetails(req, res);
      const { prompt, params } = details;

      const clientId = params.client_id as string;
      const client = getClientByClientId(clientId);

      if (prompt.name === 'login') {
        res.render('login', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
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

        res.render('consent', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
          scope: (params.scope as string || '').split(' ').filter(Boolean),
        });
        return;
      }

      res.status(400).send('Unknown interaction');
    } catch (error) {
      console.error('Interaction error:', error);
      res.status(500).send('Interaction error');
    }
  });

  router.post('/:uid/login', async (req: Request, res: Response) => {
    try {
      const { uid } = req.params;
      const { email, password, totpCode } = req.body;
      const ipAddress = getClientIp(req);
      const userAgent = getUserAgent(req);

      const details = await provider.interactionDetails(req, res);
      const { params } = details;
      const clientId = params.client_id as string;
      const client = getClientByClientId(clientId);

      const renderError = (error: string, requiresTwoFactor = false) => {
        res.render('login', {
          uid,
          clientName: client?.name || 'Application',
          clientLogo: client?.logo_uri,
          error,
          email,
          requiresTwoFactor,
        });
      };

      if (!email || !password) {
        renderError('Email and password are required');
        return;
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

        const totpValid = verifyTotp(user.totp_secret, totpCode);
        const recoveryValid = !totpValid && verifyRecoveryCode(user, totpCode);

        if (!totpValid && !recoveryValid) {
          recordLoginEvent({
            userId: user.id,
            clientId,
            success: false,
            failureReason: 'invalid_totp',
            ipAddress: ipAddress || undefined,
            userAgent: userAgent || undefined,
          });
          renderError('Invalid two-factor code', true);
          return;
        }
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
    } catch (error) {
      console.error('Login interaction error:', error);
      res.status(500).send('Login failed');
    }
  });

  router.post('/:uid/consent', async (req: Request, res: Response) => {
    try {
      const details = await provider.interactionDetails(req, res);
      const { prompt, params, session } = details;
      const clientId = params.client_id as string;

      if (!session) {
        res.redirect(`/interaction/${req.params.uid}/login`);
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
    } catch (error) {
      console.error('Consent interaction error:', error);
      res.status(500).send('Consent failed');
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
      res.status(500).send('Abort failed');
    }
  });

  return router;
}
