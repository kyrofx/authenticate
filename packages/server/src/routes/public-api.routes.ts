import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as jose from 'jose';
import fs from 'fs';
import path from 'path';
import { validateApiKey, hasScope } from '../services/apikey.service.js';
import {
  getUserById,
  getUserByEmail,
  getUserByUsername,
  toPublicUser,
  getUserRoles,
} from '../services/user.service.js';
import { getClientByClientId, listClients, toPublicClient } from '../services/client.service.js';
import { config } from '../config.js';
import type { ApiKey } from '../types/index.js';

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

// Apply API key auth to all routes
router.use(apiKeyAuth);

/**
 * GET /api/v1/users/:identifier
 * Get user by ID, email, or username
 * Requires scope: user:read
 */
router.get('/users/:identifier', requireScope('user:read'), (req: Request, res: Response) => {
  const identifier = req.params.identifier as string;

  let user = getUserById(identifier);

  if (!user && identifier.includes('@')) {
    user = getUserByEmail(identifier);
  }

  if (!user) {
    user = getUserByUsername(identifier);
  }

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  if (user.is_disabled) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json(toPublicUser(user));
});

/**
 * GET /api/v1/users/:id/roles
 * Get user roles
 * Requires scope: user:read
 */
router.get('/users/:id/roles', requireScope('user:read'), (req: Request, res: Response) => {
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
 * Requires scope: user:read
 */
const batchUsersSchema = z.object({
  ids: z.array(z.string()).max(100),
});

router.post('/users/batch', requireScope('user:read'), (req: Request, res: Response) => {
  try {
    const { ids } = batchUsersSchema.parse(req.body);

    const users = ids
      .map((id) => getUserById(id))
      .filter((user) => user && !user.is_disabled)
      .map((user) => toPublicUser(user!));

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

/**
 * POST /api/v1/verify-token
 * Verify an access token and return user info
 * Requires scope: token:verify
 */
router.post('/verify-token', requireScope('token:verify'), async (req: Request, res: Response) => {
  const { token } = req.body;

  if (!token) {
    res.status(400).json({ error: 'Token is required' });
    return;
  }

  try {
    const publicKeyPath = path.resolve(config.resolvePath(config.JWT_PUBLIC_KEY_PATH));
    const publicKeyPem = fs.readFileSync(publicKeyPath, 'utf-8');
    const publicKey = await jose.importSPKI(publicKeyPem, 'RS256');

    const { payload } = await jose.jwtVerify(token, publicKey, {
      issuer: config.OIDC_ISSUER,
    });

    res.json({
      active: true,
      sub: payload.sub,
      email: payload.email,
      email_verified: payload.email_verified,
      exp: payload.exp,
      iat: payload.iat,
      iss: payload.iss,
      aud: payload.aud,
    });
  } catch {
    res.json({ active: false });
  }
});

/**
 * GET /api/v1/clients
 * List all clients (public details only)
 * Requires scope: client:read
 */
router.get('/clients', requireScope('client:read'), (req: Request, res: Response) => {
  const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
  const offset = parseInt(req.query.offset as string) || 0;
  const search = req.query.search as string | undefined;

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
