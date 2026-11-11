import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { validateApiKey, hasScope } from '../services/apikey.service.js';
import { apiKeyRateLimit } from '../middleware/rate-limit.middleware.js';
import {
  getUserById,
  getUserByEmail,
  getUserByUsername,
  toApiUser,
  getUserRoles,
} from '../services/user.service.js';
import { getClientByClientId, listClients, toPublicClient } from '../services/client.service.js';
import { verifyAccessToken } from '../services/token-verification.service.js';
import type { ApiKey, User } from '../types/index.js';

const router = Router();

// Extend Express Request to include apiKey
declare module 'express-serve-static-core' {
  interface Request {
    apiKey?: ApiKey;
  }
}

// API Key authentication middleware
function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid authorization header' });
    return;
  }

  const key = authHeader.slice(7);
  const apiKey = validateApiKey(key);

  if (!apiKey) {
    res.status(401).json({ error: 'Invalid or expired API key' });
    return;
  }

  req.apiKey = apiKey;
  next();
}

// Scope checking middleware factory
function requireScope(scope: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.apiKey) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    if (!hasScope(req.apiKey, scope)) {
      res.status(403).json({ error: `Missing required scope: ${scope}` });
      return;
    }

    next();
  };
}

// Apply API key auth + per-key rate limit to all routes
router.use(apiKeyRateLimit);
router.use(apiKeyAuth);

// Shape a user for this key. `user:read` exposes the basic profile only;
// contact data (email, email_verified, phone) needs `user:read:email` and role
// assignments need `user:read:roles`.
function presentUser(apiKey: ApiKey, user: User) {
  return toApiUser(user, {
    includeContact: hasScope(apiKey, 'user:read:email'),
    includeRoles: hasScope(apiKey, 'user:read:roles'),
  });
}

/**
 * GET /api/v1/users/:identifier
 * Get user by ID or username; by email only with user:read:email
 * Requires scope: user:read
 */
router.get('/users/:identifier', requireScope('user:read'), (req: Request, res: Response) => {
  const identifier = req.params.identifier as string;

  let user = getUserById(identifier);

  // Resolving an email address to an account is itself disclosure of contact
  // data, so it is only available to keys that may read emails.
  if (!user && identifier.includes('@') && hasScope(req.apiKey!, 'user:read:email')) {
    user = getUserByEmail(identifier);
  }

  if (!user) {
    user = getUserByUsername(identifier);
  }

  if (!user || user.is_disabled) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json(presentUser(req.apiKey!, user));
});

/**
 * GET /api/v1/users/:id/roles
 * Get user roles
 * Requires scope: user:read:roles
 */
router.get('/users/:id/roles', requireScope('user:read:roles'), (req: Request, res: Response) => {
  const user = getUserById(req.params.id as string);

  if (!user || user.is_disabled) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const roles = getUserRoles(user.id);
  res.json({ roles });
});

/**
 * POST /api/v1/users/batch
 * Get multiple users by IDs
 * Requires scope: user:batch
 */
const batchUsersSchema = z.object({
  ids: z.array(z.string().max(128)).max(100),
});

router.post('/users/batch', requireScope('user:batch'), (req: Request, res: Response) => {
  try {
    const { ids } = batchUsersSchema.parse(req.body);

    const users = ids
      .map((id) => getUserById(id))
      .filter((user): user is User => Boolean(user) && !user!.is_disabled)
      .map((user) => presentUser(req.apiKey!, user));

    res.json({ users });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

/**
 * GET /api/v1/users/:id/exists
 * Check if a user exists
 * Requires scope: user:read
 */
router.get('/users/:id/exists', requireScope('user:read'), (req: Request, res: Response) => {
  const user = getUserById(req.params.id as string);
  res.json({ exists: user !== null && !user.is_disabled });
});

const verifyTokenSchema = z.object({
  token: z.string().min(1).max(8192),
  // Audience the caller expects. JWT access tokens are checked against the
  // issuer when this is omitted; it is never optional for them.
  audience: z.string().min(1).max(256).optional(),
  // client_id the token must have been issued to. Callers should always send
  // their own client_id so a token minted for a different application is
  // not accepted.
  clientId: z.string().min(1).max(256).optional(),
});

/**
 * POST /api/v1/verify-token
 * Verify an access token against signature, type, audience, client and the
 * current state of the user, client and grant.
 * Requires scope: token:verify
 */
router.post('/verify-token', requireScope('token:verify'), async (req: Request, res: Response) => {
  const parsed = verifyTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.errors });
    return;
  }
  const { token, audience, clientId } = parsed.data;

  try {
    const verified = await verifyAccessToken(token, { audience, clientId });
    if (!verified) {
      res.json({ active: false });
      return;
    }

    const includeContact = verified.user !== null && hasScope(req.apiKey!, 'user:read:email');

    res.json({
      active: true,
      token_type: 'access_token',
      sub: verified.sub,
      client_id: verified.clientId,
      scope: verified.scope,
      exp: verified.exp,
      iat: verified.iat,
      iss: verified.iss,
      aud: verified.aud,
      ...(verified.cnf ? { cnf: verified.cnf } : {}),
      ...(includeContact
        ? { email: verified.user!.email, email_verified: Boolean(verified.user!.email_verified) }
        : {}),
    });
  } catch (error) {
    console.error('Token verification error:', (error as Error)?.message);
    res.json({ active: false });
  }
});

function boundedInt(raw: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

/**
 * GET /api/v1/clients
 * List all clients (public details only)
 * Requires scope: client:read
 */
router.get('/clients', requireScope('client:read'), (req: Request, res: Response) => {
  // Bounded on both ends: a negative LIMIT reaches SQLite as "no limit" and
  // would return the whole client inventory in one response.
  const limit = boundedInt(req.query.limit, 20, 1, 100);
  const offset = boundedInt(req.query.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 200) : undefined;

  const { clients, total } = listClients({ limit, offset, search });

  res.json({
    clients: clients.map(toPublicClient),
    total,
    limit,
    offset,
  });
});

/**
 * GET /api/v1/clients/:client_id
 * Get public client details by client_id
 * Requires scope: client:read
 */
router.get('/clients/:client_id', requireScope('client:read'), (req: Request, res: Response) => {
  const client = getClientByClientId(req.params.client_id as string);

  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  res.json(toPublicClient(client));
});

export default router;
