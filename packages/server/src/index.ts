import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import cron from 'node-cron';

import { config } from './config.js';
import { initDb } from './db/index.js';
import { runMigrations } from './db/schema.js';
import { createOidcProvider } from './oidc/provider.js';
import { cleanupExpiredPayloads } from './oidc/adapter.js';
import { cleanupExpiredSessions } from './services/session.service.js';
import { cleanupExpiredTokens } from './services/password-reset.service.js';
import { initEmailService } from './services/email.service.js';
import { initGeoIp } from './services/analytics.service.js';
import { globalRateLimit } from './middleware/rate-limit.middleware.js';
import { cleanupOldAuditLogs, createAuditLog } from './services/audit.service.js';
import { getUserById, getUserByEmail, getUserByUsername, getUserByVerificationToken, verifyEmail } from './services/user.service.js';
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import publicApiRoutes from './routes/public-api.routes.js';
import { createInteractionRoutes } from './routes/interaction.routes.js';
import { getInviteByCode, isInviteValid } from './services/invite.service.js';
import { getCorsOriginsSetting, isOriginAllowed } from './services/app-settings.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  console.log('Starting Aegis server...');

  const db = initDb(config.DATABASE_PATH);
  runMigrations(db);
  const dbFiles = db.pragma('database_list', { simple: false }) as Array<{
    file: string;
  }>;
  const mainDbPath = dbFiles.find((entry) => entry.file)?.file || '(unknown)';
  console.log(`SQLite main DB: ${mainDbPath}`);
  console.log('Database initialized');

  initEmailService();

  if (config.GEOIP_DB_PATH) {
    await initGeoIp(config.resolvePath(config.GEOIP_DB_PATH));
  }

  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.resolve(__dirname, '../views'));

  app.set('trust proxy', 1);

  const enforceBrowserSecurityHeaders = config.isProd && !config.INSECURE_COOKIES;

  app.use(
    helmet({
      contentSecurityPolicy: enforceBrowserSecurityHeaders
        ? {
            directives: {
              defaultSrc: ["'self'"],
              formAction: ["'self'", 'https:'],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'data:', 'https:'],
              scriptSrc: ["'self'", "'unsafe-inline'", 'https://challenges.cloudflare.com', 'https://static.cloudflareinsights.com'],
              connectSrc: ["'self'", 'https://challenges.cloudflare.com', 'https://cloudflareinsights.com'],
              frameSrc: ["'self'", 'https://challenges.cloudflare.com'],
            },
          }
        : false,
      strictTransportSecurity: enforceBrowserSecurityHeaders
        ? undefined
        : false,
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        try {
          // Non-browser clients may omit Origin (server-to-server, curl, health probes).
          if (!origin) {
            callback(null, true);
            return;
          }

          // Origin: null comes from sandboxed iframes (e.g. Cloudflare Turnstile challenges).
          // Allow it — CORS alone is not a security boundary; auth cookies + SameSite enforce access.
          if (origin === 'null') {
            callback(null, true);
            return;
          }

          const { corsOrigins } = getCorsOriginsSetting();
          if (isOriginAllowed(origin, corsOrigins)) {
            callback(null, true);
            return;
          }

          // Reject without throwing — browser enforces CORS via missing headers
          console.warn(`CORS rejected origin: ${origin}`);
          callback(null, false);
        } catch (error) {
          callback(error as Error);
        }
      },
      credentials: true,
    })
  );

  app.use(cookieParser());

  // Debug: log token endpoint requests to diagnose 403s from external callers
  app.use('/token', (req, _res, next) => {
    console.log('[token-debug]', {
      method: req.method,
      origin: req.get('Origin') || '(none)',
      contentType: req.get('Content-Type'),
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      cfRay: req.get('CF-Ray') || '(none)',
      cfConnectingIp: req.get('CF-Connecting-IP') || '(none)',
    });
    _res.on('finish', () => {
      console.log('[token-debug] response:', _res.statusCode);
    });
    next();
  });

  // Compatibility alias: some clients are hardcoded to /userinfo while oidc-provider
  // serves UserInfo at /me by default.
  app.use((req, _res, next) => {
    if (req.path === '/userinfo') {
      const queryIndex = req.url.indexOf('?');
      const query = queryIndex >= 0 ? req.url.slice(queryIndex) : '';
      req.url = `/me${query}`;
    }
    next();
  });

  // Authentication/OIDC endpoints must never be cached by intermediaries.
  app.use((req, res, next) => {
    const noStorePrefixes = [
      '/auth',
      '/interaction',
      '/token',
      '/me',
      '/userinfo',
      '/revocation',
      '/introspection',
      '/session',
      '/device',
      '/.well-known',
    ];

    if (noStorePrefixes.some((prefix) => req.path === prefix || req.path.startsWith(`${prefix}/`))) {
      res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.set('Pragma', 'no-cache');
      res.set('Expires', '0');
      res.vary('Cookie');
    }

    next();
  });

  // Serve static assets (logos, etc.)
  app.use('/static', express.static(path.resolve(__dirname, '../public')));

  // Serve uploaded files (avatars, backgrounds, etc.) with cross-origin headers
  const dataDir = path.dirname(config.resolvePath(config.DATABASE_PATH));
  app.use('/uploads', (_req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.set('Cache-Control', 'public, max-age=3600, immutable');
    next();
  }, express.static(path.resolve(dataDir, 'uploads')));

  // Public avatar endpoint — redirects to the user's avatar by ID, email, or username.
  // No authentication required. Returns 302 to the actual file or 404 if none set.
  app.get('/avatar/:identifier', (req, res) => {
    const identifier = req.params.identifier as string;

    let user = getUserById(identifier);
    if (!user && identifier.includes('@')) {
      user = getUserByEmail(identifier);
    }
    if (!user) {
      user = getUserByUsername(identifier);
    }

    if (!user || user.is_disabled || !user.avatar_url) {
      res.status(404).json({ error: 'Avatar not found' });
      return;
    }

    res.set('Access-Control-Allow-Origin', '*');
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.set('Cache-Control', 'public, max-age=300');
    res.redirect(302, user.avatar_url);
  });

  app.use(globalRateLimit);

  // Body parsers scoped to routes that need them.
  // oidc-provider handles its own body parsing; upstream parsers break
  // interaction cookie / session lookup (causes SessionNotFound).
  const jsonParser = express.json({ limit: '100kb' });
  const formParser = express.urlencoded({ extended: true });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', jsonParser, formParser, authRoutes);
  app.use('/api/admin', jsonParser, formParser, adminRoutes);
  app.use('/api/v1', jsonParser, formParser, publicApiRoutes);

  // Serve dashboard/portal SPA static files under /panel
  const dashboardPath = path.resolve(__dirname, '../../dashboard/dist');
  app.use('/panel', express.static(dashboardPath, { index: false }));

  // Registration page - requires a valid invite code
  app.get('/register', (req, res) => {
    const code = req.query.invite as string | undefined;
    if (!code) {
      res.render('register', { inviteCode: null, invite: null });
      return;
    }
    const found = getInviteByCode(code);
    if (!found || !isInviteValid(found).valid) {
      res.render('register', { inviteCode: null, invite: null, error: 'Invalid or expired invite code' });
      return;
    }
    res.render('register', { inviteCode: code, invite: { email: found.email } });
  });

  // Handle email verification links directly
  app.get('/verify-email', (req, res) => {
    const token = req.query.token as string;
    if (!token) {
      res.redirect('/panel/login');
      return;
    }
    try {
      const user = getUserByVerificationToken(token);
      if (!user) {
        res.redirect('/panel/login?verified=0');
        return;
      }
      verifyEmail(user.id);
      createAuditLog({
        userId: user.id,
        action: 'user.email_verify',
        ipAddress: req.ip || undefined,
        userAgent: req.get('user-agent') || undefined,
      });
      res.redirect('/panel/login?verified=1');
    } catch {
      res.redirect('/panel/login?verified=0');
    }
  });

  // Root redirect to aegis.kyro.dog
  app.get('/', (req, res) => {
    res.redirect('https://aegis.kyro.dog');
  });

  // SPA fallback for panel routes
  const panelSpaRoutes = ['/panel', '/panel/login', '/panel/security', '/panel/sessions', '/panel/dashboard'];
  app.get(panelSpaRoutes, (req, res) => {
    res.sendFile(path.join(dashboardPath, 'index.html'));
  });
  app.get('/panel/dashboard/*', (req, res) => {
    res.sendFile(path.join(dashboardPath, 'index.html'));
  });

  const provider = await createOidcProvider();

  const interactionRoutes = createInteractionRoutes(provider);
  app.use('/interaction', interactionRoutes);

  app.use(provider.callback());

  cron.schedule('0 * * * *', () => {
    console.log('Running cleanup tasks...');
    const payloads = cleanupExpiredPayloads();
    const sessions = cleanupExpiredSessions();
    const tokens = cleanupExpiredTokens();
    const auditLogs = cleanupOldAuditLogs();
    console.log(`Cleaned up: ${payloads} payloads, ${sessions} sessions, ${tokens} tokens, ${auditLogs} audit logs`);
  });

  app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled error:', err);

    // API routes get JSON errors
    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'Internal server error' });
      return;
    }

    // Everything else gets the error page
    res.status(500).render('error', {
      statusCode: 500,
      title: 'Internal Server Error',
      message: 'The server encountered an unexpected error while processing your request.',
      detail: 'Please try again later. If the problem persists, contact your administrator.',
      retryUrl: null,
    });
  });

  const server = app.listen(config.PORT, config.HOST, () => {
    console.log(`Server running at http://${config.HOST}:${config.PORT}`);
    console.log(`OIDC discovery: http://${config.HOST}:${config.PORT}/.well-known/openid-configuration`);
    if (config.INSECURE_COOKIES) {
      console.log('INSECURE_COOKIES is enabled — cookies will not use the Secure flag');
    }
  });

  const shutdown = () => {
    console.log('Shutting down...');
    server.close(() => {
      console.log('Server closed');
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
