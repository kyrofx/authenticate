import { Router, Request, Response } from 'express';
import { z } from 'zod';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { nanoid } from 'nanoid';
import {
  listUsers,
  getUserById,
  toPublicUser,
  disableUser,
  enableUser,
  deleteUser,
  updateUserAdmin,
  createUser,
} from '../services/user.service.js';
import {
  listClients,
  getClientById,
  toPublicClient,
  createClient,
  updateClient,
  rotateClientSecret,
  deleteClient,
} from '../services/client.service.js';
import {
  authorizeUserForClient,
  listAuthorizedUsersForClient,
  revokeUserAuthorizationForClient,
} from '../services/client-authorization.service.js';
import {
  getCorsOriginsSetting,
  setCorsOriginsSetting,
  getTurnstileSettings,
  setTurnstileSettings,
} from '../services/app-settings.service.js';
import { listAuditLogs } from '../services/audit.service.js';
import {
  getLoginStats,
  getLoginsByTime,
  getLoginsByCountry,
  getLoginsByDevice,
  getLoginsByBrowser,
  getRecentLogins,
} from '../services/analytics.service.js';
import {
  createInvite,
  getInviteById,
  listInvites,
  toPublicInvite,
  disableInvite,
  deleteInvite,
} from '../services/invite.service.js';
import {
  createApiKey,
  getApiKeyById,
  listApiKeys,
  toPublicApiKey,
  disableApiKey,
  deleteApiKey,
} from '../services/apikey.service.js';
import {
  updateUserProfile,
  getAllRoles,
  assignRoleToUser,
  removeRoleFromUser,
} from '../services/user.service.js';
import { createAuditLog } from '../services/audit.service.js';
import { authMiddleware, adminMiddleware } from '../middleware/auth.middleware.js';
import { getClientIp, getUserAgent } from '../utils/request.js';
import { config } from '../config.js';

const dataDir = path.dirname(config.resolvePath(config.DATABASE_PATH));
const backgroundsDir = path.resolve(dataDir, 'uploads/backgrounds');

function safeDeleteFile(baseDir: string, storedPath: string): void {
  const resolved = path.resolve(dataDir, storedPath.replace(/^\//, ''));
  const expectedBase = path.resolve(baseDir);
  if (!resolved.startsWith(expectedBase + path.sep) && resolved !== expectedBase) return;
  if (fs.existsSync(resolved)) fs.unlinkSync(resolved);
}

const backgroundUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(backgroundsDir, { recursive: true });
      cb(null, backgroundsDir);
    },
    filename: (req, file, cb) => {
      const allowedExtensions: Record<string, string> = {
        'image/jpeg': '.jpg',
        'image/png': '.png',
        'image/gif': '.gif',
        'image/webp': '.webp',
      };
      const ext = allowedExtensions[file.mimetype] || '.png';
      cb(null, `${req.params.id}-${nanoid(12)}${ext}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowedMimes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPEG, PNG, GIF, and WebP images are allowed'));
    }
  },
});

const router = Router();

router.use(authMiddleware);
router.use(adminMiddleware);

const paginationSchema = z.object({
  limit: z.coerce.number().min(1).max(100).optional().default(20),
  offset: z.coerce.number().min(0).optional().default(0),
  search: z.string().optional(),
});

const passwordSchema = z.string().min(8).max(128).refine(
  (pw) => /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw),
  { message: 'Password must contain at least one uppercase letter, one lowercase letter, and one digit' }
);

const createUserSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  isAdmin: z.boolean().optional().default(false),
  emailVerified: z.boolean().optional().default(true),
});

const updateUserSchema = z.object({
  isAdmin: z.boolean().optional(),
  isDisabled: z.boolean().optional(),
});

const VALID_GRANT_TYPES = [
  'authorization_code', 'implicit', 'refresh_token',
  'client_credentials', 'urn:ietf:params:oauth:grant-type:device_code',
  'urn:openid:params:grant-type:ciba',
] as const;

// Only the authorization-code flow is permitted at the AS level. Implicit
// and hybrid flows (id_token, code id_token, etc.) are deprecated by OAuth 2.1
// and the Security BCP because tokens leak via the URL fragment.
const VALID_RESPONSE_TYPES = ['code', 'none'] as const;

// Private IPv4/IPv6 ranges blocked for client-registered callbacks. The
// `oidc-provider` library will GET jwks_uri and POST to backchannel_logout_uri
// without restriction, so we filter at registration to prevent SSRF.
function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === 'ip6-localhost' || lower === 'ip6-loopback') return true;

  // IPv4 dotted-quad
  const v4 = lower.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const o = v4.slice(1).map((n) => Number.parseInt(n, 10));
    if (o.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
    const [a, b] = o;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local + AWS/GCP metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 0) return true;
    if (a >= 224) return true; // multicast + reserved
    return false;
  }

  // IPv6 (rudimentary)
  if (lower.includes(':')) {
    const v6 = lower.replace(/^\[|\]$/g, '');
    if (v6 === '::1' || v6 === '::' || v6 === '0:0:0:0:0:0:0:1' || v6 === '0:0:0:0:0:0:0:0') return true;
    if (v6.startsWith('fc') || v6.startsWith('fd')) return true; // ULA fc00::/7
    if (v6.startsWith('fe8') || v6.startsWith('fe9') || v6.startsWith('fea') || v6.startsWith('feb')) return true; // link-local fe80::/10
    if (v6.startsWith('::ffff:')) {
      // IPv4-mapped — recurse
      return isPrivateOrLoopbackHost(v6.slice(7));
    }
    // 6to4 prefix 2002::/16 embeds an IPv4 address in bits 16-47.
    if (v6.startsWith('2002:')) {
      const parts = v6.split(':');
      if (parts.length >= 3) {
        const hi = parseInt(parts[1], 16);
        const lo = parseInt(parts[2], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          if (isPrivateOrLoopbackHost(dotted)) return true;
        }
      }
    }
    return false;
  }

  return false;
}

function isSafeExternalHttpsUrl(value: string): boolean {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (!u.hostname) return false;
    if (isPrivateOrLoopbackHost(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

const httpsUrlNoSsrf = z.string().refine(isSafeExternalHttpsUrl, {
  message: 'Must be an HTTPS URL pointing to a non-private host',
});

// HTTPS web redirect URI or a custom-scheme native URI (e.g. `myapp://callback`).
// Rejects http:, javascript:, data:, file:, plus fragments and userinfo.
const ALLOWED_NATIVE_SCHEMES = /^[a-z][a-z0-9+.-]*:/i;
function isValidRedirectUri(value: string): boolean {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (u.hash) return false;
  if (u.protocol === 'https:') {
    if (!u.hostname) return false;
    return true;
  }
  if (u.protocol === 'http:') {
    // Allow http only for localhost loopback (RFC 8252 §7.3 native apps).
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  }
  // Native custom schemes (e.g. com.example.app:/callback) — must not be a
  // dangerous scheme. Reject javascript:, data:, file:, vbscript:.
  const proto = u.protocol.toLowerCase();
  if (proto === 'javascript:' || proto === 'data:' || proto === 'file:' || proto === 'vbscript:') return false;
  return ALLOWED_NATIVE_SCHEMES.test(value);
}

const redirectUriField = z.string().refine(isValidRedirectUri, {
  message: 'Each redirect_uri must be https://, http://localhost, or a non-dangerous custom scheme. No fragments or userinfo.',
});

const postLogoutUriField = z.string().refine(
  (v) => {
    try {
      const u = new URL(v);
      if (u.protocol !== 'https:') {
        return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
      }
      return !u.username && !u.password && !u.hash;
    } catch {
      return false;
    }
  },
  { message: 'post_logout_redirect_uri must be HTTPS (or http://localhost)' }
);

const VALID_AUTH_METHODS = [
  'client_secret_basic', 'client_secret_post', 'client_secret_jwt',
  'private_key_jwt', 'none',
] as const;

const httpsOnlyUrl = z.string().url().refine(
  (v) => {
    try { return new URL(v).protocol === 'https:'; } catch { return false; }
  },
  { message: 'URL must use HTTPS' }
);

const createClientSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(2000).optional(),
  logoUri: httpsOnlyUrl.optional(),
  redirectUris: z.array(redirectUriField).min(1),
  postLogoutRedirectUris: z.array(postLogoutUriField).optional(),
  grantTypes: z.array(z.enum(VALID_GRANT_TYPES)).optional(),
  responseTypes: z.array(z.enum(VALID_RESPONSE_TYPES)).optional(),
  scope: z.string().max(1024).optional(),
  tokenEndpointAuthMethod: z.enum(VALID_AUTH_METHODS).optional(),
  isFirstParty: z.boolean().optional(),
  applicationType: z.enum(['web', 'native']).optional(),
  accessTokenTtl: z.number().int().min(60).max(86400).nullable().optional(),
  refreshTokenTtl: z.number().int().min(3600).max(31536000).nullable().optional(),
  // jwks_uri / backchannel_logout_uri are fetched/POSTed by oidc-provider;
  // restrict to HTTPS + non-private hostnames to prevent SSRF.
  jwksUri: httpsUrlNoSsrf.nullable().optional(),
  backchannelLogoutUri: httpsUrlNoSsrf.nullable().optional(),
});

const updateClientSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(2000).optional(),
  logoUri: httpsOnlyUrl.optional(),
  redirectUris: z.array(redirectUriField).optional(),
  postLogoutRedirectUris: z.array(postLogoutUriField).optional(),
  grantTypes: z.array(z.enum(VALID_GRANT_TYPES)).optional(),
  responseTypes: z.array(z.enum(VALID_RESPONSE_TYPES)).optional(),
  scope: z.string().max(1024).optional(),
  tokenEndpointAuthMethod: z.enum(VALID_AUTH_METHODS).optional(),
  isFirstParty: z.boolean().optional(),
  isDisabled: z.boolean().optional(),
  applicationType: z.enum(['web', 'native']).optional(),
  accessTokenTtl: z.number().int().min(60).max(86400).nullable().optional(),
  refreshTokenTtl: z.number().int().min(3600).max(31536000).nullable().optional(),
  jwksUri: httpsUrlNoSsrf.nullable().optional(),
  backchannelLogoutUri: httpsUrlNoSsrf.nullable().optional(),
});

const analyticsQuerySchema = z.object({
  startDate: z.coerce.number().optional(),
  endDate: z.coerce.number().optional(),
  clientId: z.string().optional(),
  interval: z.enum(['hour', 'day']).optional().default('day'),
  limit: z.coerce.number().min(1).max(100).optional().default(10),
});

router.get('/users', (req: Request, res: Response) => {
  try {
    const query = paginationSchema.parse(req.query);
    const { users, total } = listUsers({
      limit: query.limit,
      offset: query.offset,
      search: query.search,
    });

    res.json({
      users: users.map(toPublicUser),
      total,
      limit: query.limit,
      offset: query.offset,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('List users error:', error);
    res.status(500).json({ error: 'Failed to list users' });
  }
});

router.get('/users/:id', (req: Request, res: Response) => {
  const user = getUserById(req.params.id as string);

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json(toPublicUser(user));
});

router.post('/users', async (req: Request, res: Response) => {
  try {
    const data = createUserSchema.parse(req.body);

    const user = await createUser(data.email, data.password, {
      isAdmin: data.isAdmin,
      emailVerified: data.emailVerified,
    });

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.user_create',
      resourceType: 'user',
      resourceId: user.id,
      details: { email: data.email, isAdmin: data.isAdmin },
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.status(201).json(toPublicUser(user));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    if (error instanceof Error && error.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    console.error('Create user error:', error);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

router.patch('/users/:id', (req: Request, res: Response) => {
  try {
    const data = updateUserSchema.parse(req.body);
    const user = getUserById(req.params.id as string);

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (user.id === req.user!.id && data.isAdmin === false) {
      res.status(400).json({ error: 'Cannot remove your own admin status' });
      return;
    }

    if (data.isAdmin !== undefined) {
      updateUserAdmin(user.id, data.isAdmin);
    }

    if (data.isDisabled !== undefined) {
      if (data.isDisabled) {
        disableUser(user.id);
      } else {
        enableUser(user.id);
      }
    }

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.user_update',
      resourceType: 'user',
      resourceId: user.id,
      details: data,
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    const updatedUser = getUserById(user.id)!;
    res.json(toPublicUser(updatedUser));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Update user error:', error);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

router.delete('/users/:id', (req: Request, res: Response) => {
  const user = getUserById(req.params.id as string);

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  if (user.id === req.user!.id) {
    res.status(400).json({ error: 'Cannot delete yourself' });
    return;
  }

  deleteUser(user.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.user_delete',
    resourceType: 'user',
    resourceId: user.id,
    details: { email: user.email },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.get('/clients', (req: Request, res: Response) => {
  try {
    const query = paginationSchema.parse(req.query);
    const { clients, total } = listClients({
      limit: query.limit,
      offset: query.offset,
      search: query.search,
      includeDisabled: true,
    });

    res.json({
      clients: clients.map(toPublicClient),
      total,
      limit: query.limit,
      offset: query.offset,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('List clients error:', error);
    res.status(500).json({ error: 'Failed to list clients' });
  }
});

router.get('/clients/:id', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);

  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  res.json({
    ...toPublicClient(client),
    clientSecret: client.client_secret ? '••••••••' : null,
  });
});

router.post('/clients', (req: Request, res: Response) => {
  try {
    const data = createClientSchema.parse(req.body);

    const { client, clientSecret } = createClient({
      ...data,
      createdBy: req.user!.id,
    });

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.client_create',
      resourceType: 'oauth_client',
      resourceId: client.id,
      details: { name: data.name },
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.status(201).json({
      ...toPublicClient(client),
      clientSecret,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Create client error:', error);
    res.status(500).json({ error: 'Failed to create client' });
  }
});

router.patch('/clients/:id', (req: Request, res: Response) => {
  try {
    const data = updateClientSchema.parse(req.body);
    const client = getClientById(req.params.id as string);

    if (!client) {
      res.status(404).json({ error: 'Client not found' });
      return;
    }

    const updated = updateClient(client.id, data);

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.client_update',
      resourceType: 'oauth_client',
      resourceId: client.id,
      details: data,
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json(toPublicClient(updated!));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Update client error:', error);
    res.status(500).json({ error: 'Failed to update client' });
  }
});

router.post('/clients/:id/rotate-secret', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);

  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  const result = rotateClientSecret(client.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.client_secret_rotate',
    resourceType: 'oauth_client',
    resourceId: client.id,
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.json({
    ...toPublicClient(result!.client),
    clientSecret: result!.clientSecret,
  });
});

router.delete('/clients/:id', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);

  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  deleteClient(client.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.client_delete',
    resourceType: 'oauth_client',
    resourceId: client.id,
    details: { name: client.name },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.get('/clients/:id/authorizations', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  const users = listAuthorizedUsersForClient(client.id);
  res.json({ users });
});

router.post('/clients/:id/authorizations', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  const parsed = z.object({ userId: z.string() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.errors });
    return;
  }

  const user = getUserById(parsed.data.userId);
  if (!user || user.is_disabled) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  authorizeUserForClient(client.id, user.id, req.user!.id);
  createAuditLog({
    userId: req.user!.id,
    action: 'admin.client_authorize_user',
    resourceType: 'oauth_client',
    resourceId: client.id,
    details: { targetUserId: user.id, targetUserEmail: user.email },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.delete('/clients/:id/authorizations/:userId', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  revokeUserAuthorizationForClient(client.id, req.params.userId as string);
  createAuditLog({
    userId: req.user!.id,
    action: 'admin.client_revoke_user',
    resourceType: 'oauth_client',
    resourceId: client.id,
    details: { targetUserId: req.params.userId },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.get('/settings/cors-origins', (_req: Request, res: Response) => {
  const setting = getCorsOriginsSetting();
  res.json(setting);
});

router.put('/settings/cors-origins', (req: Request, res: Response) => {
  const parsed = z.object({ corsOrigins: z.array(z.string()).min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.errors });
    return;
  }

  setCorsOriginsSetting(parsed.data.corsOrigins);
  createAuditLog({
    userId: req.user!.id,
    action: 'admin.settings_update_cors',
    resourceType: 'settings',
    resourceId: 'cors-origins',
    details: { corsOrigins: parsed.data.corsOrigins },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

// ==================== Turnstile Settings Routes ====================

router.get('/settings/turnstile', (_req: Request, res: Response) => {
  const settings = getTurnstileSettings();
  res.json({
    enabled: settings.enabled,
    siteKey: settings.siteKey,
    hasSecretKey: Boolean(settings.secretKey),
  });
});

router.put('/settings/turnstile', (req: Request, res: Response) => {
  const parsed = z
    .object({
      siteKey: z.string(),
      secretKey: z.string(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input', details: parsed.error.errors });
    return;
  }

  // If secretKey is empty, preserve the existing one
  const existing = getTurnstileSettings();
  const secretKey = parsed.data.secretKey || existing.secretKey;
  setTurnstileSettings({ siteKey: parsed.data.siteKey, secretKey });
  createAuditLog({
    userId: req.user!.id,
    action: 'admin.settings_update_turnstile',
    resourceType: 'settings',
    resourceId: 'turnstile',
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  const updated = getTurnstileSettings();
  res.json({
    enabled: updated.enabled,
    siteKey: updated.siteKey,
    hasSecretKey: Boolean(updated.secretKey),
  });
});

// ==================== Client Background Image Routes ====================

router.post('/clients/:id/background', (req: Request, res: Response) => {
  backgroundUpload.single('file')(req, res, (err: unknown) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ error: 'File too large. Maximum size is 10 MB' });
          return;
        }
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error) {
        res.status(400).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Upload failed' });
      return;
    }

    try {
      const client = getClientById(req.params.id as string);
      if (!client) {
        res.status(404).json({ error: 'Client not found' });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No file uploaded' });
        return;
      }

      // Remove old background file if it exists
      if (client.login_background_uri) {
        safeDeleteFile(backgroundsDir, client.login_background_uri);
      }

      const uri = `/uploads/backgrounds/${req.file.filename}`;
      updateClient(client.id, { loginBackgroundUri: uri });

      createAuditLog({
        userId: req.user!.id,
        action: 'admin.client_background_upload',
        resourceType: 'oauth_client',
        resourceId: client.id,
        ipAddress: getClientIp(req) || undefined,
        userAgent: getUserAgent(req) || undefined,
      });

      res.json({ login_background_uri: uri });
    } catch (error) {
      console.error('Upload background error:', error);
      res.status(500).json({ error: 'Failed to upload background' });
    }
  });
});

router.delete('/clients/:id/background', (req: Request, res: Response) => {
  const client = getClientById(req.params.id as string);
  if (!client) {
    res.status(404).json({ error: 'Client not found' });
    return;
  }

  if (client.login_background_uri) {
    safeDeleteFile(backgroundsDir, client.login_background_uri);
  }

  updateClient(client.id, { loginBackgroundUri: null });

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.client_background_remove',
    resourceType: 'oauth_client',
    resourceId: client.id,
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.get('/audit-logs', (req: Request, res: Response) => {
  try {
    const query = z
      .object({
        ...paginationSchema.shape,
        userId: z.string().optional(),
        action: z.string().optional(),
        resourceType: z.string().optional(),
        startDate: z.coerce.number().optional(),
        endDate: z.coerce.number().optional(),
      })
      .parse(req.query);

    const { logs, total } = listAuditLogs({
      limit: query.limit,
      offset: query.offset,
      userId: query.userId,
      action: query.action,
      resourceType: query.resourceType,
      startDate: query.startDate,
      endDate: query.endDate,
    });

    res.json({
      logs: logs.map((log) => ({
        ...log,
        details: log.details ? JSON.parse(log.details) : null,
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('List audit logs error:', error);
    res.status(500).json({ error: 'Failed to list audit logs' });
  }
});

router.get('/analytics/overview', (req: Request, res: Response) => {
  try {
    const query = analyticsQuerySchema.parse(req.query);
    const now = Math.floor(Date.now() / 1000);
    const startDate = query.startDate || now - 30 * 24 * 60 * 60;
    const endDate = query.endDate || now;

    const stats = getLoginStats({ startDate, endDate, clientId: query.clientId });

    res.json(stats);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Analytics overview error:', error);
    res.status(500).json({ error: 'Failed to get analytics' });
  }
});

router.get('/analytics/logins-over-time', (req: Request, res: Response) => {
  try {
    const query = analyticsQuerySchema.parse(req.query);
    const now = Math.floor(Date.now() / 1000);
    const startDate = query.startDate || now - 30 * 24 * 60 * 60;
    const endDate = query.endDate || now;

    const data = getLoginsByTime({ startDate, endDate, interval: query.interval });

    res.json(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Logins over time error:', error);
    res.status(500).json({ error: 'Failed to get login data' });
  }
});

router.get('/analytics/logins-by-country', (req: Request, res: Response) => {
  try {
    const query = analyticsQuerySchema.parse(req.query);
    const data = getLoginsByCountry({
      startDate: query.startDate,
      endDate: query.endDate,
      limit: query.limit,
    });

    res.json(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Logins by country error:', error);
    res.status(500).json({ error: 'Failed to get country data' });
  }
});

router.get('/analytics/logins-by-device', (req: Request, res: Response) => {
  try {
    const query = analyticsQuerySchema.parse(req.query);
    const data = getLoginsByDevice({
      startDate: query.startDate,
      endDate: query.endDate,
    });

    res.json(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Logins by device error:', error);
    res.status(500).json({ error: 'Failed to get device data' });
  }
});

router.get('/analytics/logins-by-browser', (req: Request, res: Response) => {
  try {
    const query = analyticsQuerySchema.parse(req.query);
    const data = getLoginsByBrowser({
      startDate: query.startDate,
      endDate: query.endDate,
      limit: query.limit,
    });

    res.json(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Logins by browser error:', error);
    res.status(500).json({ error: 'Failed to get browser data' });
  }
});

router.get('/analytics/recent-logins', (req: Request, res: Response) => {
  try {
    const query = z
      .object({
        limit: z.coerce.number().min(1).max(100).optional().default(20),
        userId: z.string().optional(),
      })
      .parse(req.query);

    const data = getRecentLogins({
      limit: query.limit,
      userId: query.userId,
    });

    res.json(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Recent logins error:', error);
    res.status(500).json({ error: 'Failed to get recent logins' });
  }
});

// ==================== User Profile Routes ====================

const updateProfileSchema = z.object({
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_-]+$/).optional(),
  display_name: z.string().max(100).optional(),
  first_name: z.string().max(50).optional(),
  last_name: z.string().max(50).optional(),
  avatar_url: z.string().url().refine((u) => u.startsWith('https://'), { message: 'Avatar URL must use HTTPS' }).optional(),
  bio: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
  locale: z.string().max(10).optional(),
  timezone: z.string().max(50).optional(),
  metadata: z.record(z.unknown()).optional().refine(
    (val) => !val || JSON.stringify(val).length <= 16384,
    { message: 'Metadata must be under 16KB' }
  ),
});

router.patch('/users/:id/profile', (req: Request, res: Response) => {
  try {
    const data = updateProfileSchema.parse(req.body);
    const user = getUserById(req.params.id as string);

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const updated = updateUserProfile(user.id, data);

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.user_profile_update',
      resourceType: 'user',
      resourceId: user.id,
      details: data,
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json(toPublicUser(updated!));
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    if (error instanceof Error && error.message === 'USERNAME_EXISTS') {
      res.status(409).json({ error: 'Username already taken' });
      return;
    }

    console.error('Update user profile error:', error);
    res.status(500).json({ error: 'Failed to update user profile' });
  }
});

// ==================== Roles Routes ====================

router.get('/roles', (_req: Request, res: Response) => {
  const roles = getAllRoles();
  res.json({ roles });
});

router.post('/users/:id/roles', (req: Request, res: Response) => {
  try {
    const { roleId } = z.object({ roleId: z.string() }).parse(req.body);
    const user = getUserById(req.params.id as string);

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    assignRoleToUser(user.id, roleId, req.user!.id);

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.user_role_assign',
      resourceType: 'user',
      resourceId: user.id,
      details: { roleId },
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.json({ message: 'Role assigned' });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Assign role error:', error);
    res.status(500).json({ error: 'Failed to assign role' });
  }
});

router.delete('/users/:id/roles/:roleId', (req: Request, res: Response) => {
  const user = getUserById(req.params.id as string);

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  removeRoleFromUser(user.id, req.params.roleId as string);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.user_role_remove',
    resourceType: 'user',
    resourceId: user.id,
    details: { roleId: req.params.roleId },
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

// ==================== Invite Routes ====================

const createInviteSchema = z.object({
  email: z.string().email().optional(),
  roleIds: z.array(z.string()).optional(),
  maxUses: z.number().min(1).max(1000).optional(),
  expiresInDays: z.number().min(1).max(365).optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(2000).optional(),
  clientIds: z.array(z.string()).optional(),
});

router.get('/invites', (req: Request, res: Response) => {
  try {
    const query = paginationSchema.parse(req.query);
    const { invites, total } = listInvites({
      limit: query.limit,
      offset: query.offset,
      includeDisabled: true,
    });

    res.json({
      invites: invites.map(toPublicInvite),
      total,
      limit: query.limit,
      offset: query.offset,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('List invites error:', error);
    res.status(500).json({ error: 'Failed to list invites' });
  }
});

router.post('/invites', (req: Request, res: Response) => {
  try {
    const data = createInviteSchema.parse(req.body);

    const { invite, code } = createInvite({
      ...data,
      createdBy: req.user!.id,
    });

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.invite_create',
      resourceType: 'invite',
      resourceId: invite.id,
      details: { email: data.email, maxUses: data.maxUses },
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.status(201).json({
      ...toPublicInvite(invite),
      code,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Create invite error:', error);
    res.status(500).json({ error: 'Failed to create invite' });
  }
});

router.get('/invites/:id', (req: Request, res: Response) => {
  const invite = getInviteById(req.params.id as string);

  if (!invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }

  res.json(toPublicInvite(invite));
});

router.delete('/invites/:id', (req: Request, res: Response) => {
  const invite = getInviteById(req.params.id as string);

  if (!invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }

  deleteInvite(invite.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.invite_delete',
    resourceType: 'invite',
    resourceId: invite.id,
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.post('/invites/:id/disable', (req: Request, res: Response) => {
  const invite = getInviteById(req.params.id as string);

  if (!invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }

  disableInvite(invite.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.invite_disable',
    resourceType: 'invite',
    resourceId: invite.id,
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.json({ message: 'Invite disabled' });
});

// ==================== API Key Routes ====================

const createApiKeySchema = z.object({
  name: z.string().min(1).max(100),
  clientId: z.string().optional(),
  scopes: z.array(z.string()).optional(),
  expiresInDays: z.number().min(1).max(365).optional(),
});

router.get('/api-keys', (req: Request, res: Response) => {
  try {
    const query = paginationSchema.parse(req.query);
    const { apiKeys, total } = listApiKeys({
      limit: query.limit,
      offset: query.offset,
      includeDisabled: true,
    });

    res.json({
      apiKeys: apiKeys.map(toPublicApiKey),
      total,
      limit: query.limit,
      offset: query.offset,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('List API keys error:', error);
    res.status(500).json({ error: 'Failed to list API keys' });
  }
});

router.post('/api-keys', (req: Request, res: Response) => {
  try {
    const data = createApiKeySchema.parse(req.body);

    const { apiKey, key } = createApiKey({
      ...data,
      createdBy: req.user!.id,
    });

    createAuditLog({
      userId: req.user!.id,
      action: 'admin.apikey_create',
      resourceType: 'api_key',
      resourceId: apiKey.id,
      details: { name: data.name, scopes: data.scopes },
      ipAddress: getClientIp(req) || undefined,
      userAgent: getUserAgent(req) || undefined,
    });

    res.status(201).json({
      ...toPublicApiKey(apiKey),
      key, // Only returned once!
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid input', details: error.errors });
      return;
    }

    console.error('Create API key error:', error);
    res.status(500).json({ error: 'Failed to create API key' });
  }
});

router.get('/api-keys/:id', (req: Request, res: Response) => {
  const apiKey = getApiKeyById(req.params.id as string);

  if (!apiKey) {
    res.status(404).json({ error: 'API key not found' });
    return;
  }

  res.json(toPublicApiKey(apiKey));
});

router.delete('/api-keys/:id', (req: Request, res: Response) => {
  const apiKey = getApiKeyById(req.params.id as string);

  if (!apiKey) {
    res.status(404).json({ error: 'API key not found' });
    return;
  }

  deleteApiKey(apiKey.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.apikey_delete',
    resourceType: 'api_key',
    resourceId: apiKey.id,
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.status(204).send();
});

router.post('/api-keys/:id/disable', (req: Request, res: Response) => {
  const apiKey = getApiKeyById(req.params.id as string);

  if (!apiKey) {
    res.status(404).json({ error: 'API key not found' });
    return;
  }

  disableApiKey(apiKey.id);

  createAuditLog({
    userId: req.user!.id,
    action: 'admin.apikey_disable',
    resourceType: 'api_key',
    resourceId: apiKey.id,
    ipAddress: getClientIp(req) || undefined,
    userAgent: getUserAgent(req) || undefined,
  });

  res.json({ message: 'API key disabled' });
});

export default router;
