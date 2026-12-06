import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import https from 'https';
import path from 'path';
import { fileURLToPath } from 'url';
import cron from 'node-cron';

import { config } from './config.js';
import { initDb } from './db/index.js';
import { runMigrations } from './db/schema.js';
import { createOidcProvider } from './oidc/provider.js';
import { applyOutboundKeyExchange, describeKeyExchange, keyExchangeGroups } from './utils/pq-tls.js';
import { listBlogPosts, getBlogPost, formatBlogDate, PQ_DEFAULT_POST_SLUG } from './blog/posts.js';
import { cleanupExpiredPayloads } from './oidc/adapter.js';
import { cleanupExpiredSessions } from './services/session.service.js';
import { cleanupExpiredTokens } from './services/password-reset.service.js';
import { initEmailService } from './services/email.service.js';
import { initGeoIp } from './services/analytics.service.js';
import { globalRateLimit, avatarRateLimit } from './middleware/rate-limit.middleware.js';
import { cleanupOldAuditLogs, createAuditLog } from './services/audit.service.js';
import { getUserById, getUserByVerificationToken } from './services/user.service.js';
import { encryptLegacyPlaintextClientSecrets } from './services/client.service.js';
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import publicApiRoutes from './routes/public-api.routes.js';
import accountRoutes from './routes/account.routes.js';
import { createInteractionRoutes } from './routes/interaction.routes.js';
import { getInviteByCode, isInviteValid, completeEmailVerification } from './services/invite.service.js';
import { getCorsOriginsSetting, isOriginAllowed } from './services/app-settings.service.js';
import { themeFromRequest } from './utils/theme.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  console.log('Starting Aegis server...');

  // Before anything opens a connection: sockets keep the settings they were
  // created with.
  console.log(describeKeyExchange(applyOutboundKeyExchange(config.TLS_KEY_EXCHANGE)));

  const db = initDb(config.DATABASE_PATH);
  runMigrations(db);
  const dbFiles = db.pragma('database_list', { simple: false }) as Array<{
    file: string;
  }>;
  const mainDbPath = dbFiles.find((entry) => entry.file)?.file || '(unknown)';
  console.log(`SQLite main DB: ${mainDbPath}`);
  console.log('Database initialized');

  const migratedSecrets = encryptLegacyPlaintextClientSecrets();
  if (migratedSecrets > 0) {
    console.log(`Encrypted ${migratedSecrets} client secret(s) that were stored in plaintext.`);
  }

  initEmailService();

  if (config.GEOIP_DB_PATH) {
    await initGeoIp(config.resolvePath(config.GEOIP_DB_PATH));
  }

  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.resolve(__dirname, '../views'));

  // Forwarded headers are honoured only for the proxies the operator
  // declared via TRUST_PROXY; by default none are and req.ip is the socket
  // peer address.
  app.set('trust proxy', config.TRUST_PROXY);
  if (config.TRUST_PROXY === false) {
    console.log('TRUST_PROXY is off: X-Forwarded-* headers are ignored.');
    if (config.isProd && config.OIDC_ISSUER.startsWith('https://')) {
      console.warn(
        'OIDC_ISSUER is https but no reverse proxy is trusted. If TLS is terminated by a proxy in ' +
        'front of this server, set TRUST_PROXY to the number of proxy hops (usually 1); otherwise ' +
        'secure cookies cannot be set and client IPs will be the proxy address.'
      );
    }
  } else {
    console.log(`Trusting reverse proxy: ${JSON.stringify(config.TRUST_PROXY)}`);
  }

  const enforceBrowserSecurityHeaders = config.isProd && !config.INSECURE_COOKIES;

  // Per-request CSP nonce — exposed to templates as res.locals.cspNonce.
  // Inline <script> blocks must declare nonce="<%= cspNonce %>" so we can
  // drop 'unsafe-inline' from script-src.
  app.use((_req, res, next) => {
    res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: enforceBrowserSecurityHeaders
        ? {
            directives: {
              defaultSrc: ["'self'"],
              formAction: ["'self'", 'https:'],
              // Inline style="..." attributes still require 'unsafe-inline';
              // <style> blocks also accept a nonce.
              styleSrc: [
                "'self'",
                "'unsafe-inline'",
                (_req, res) => `'nonce-${(res as express.Response).locals.cspNonce}'`,
              ],
              // Fonts are the KyroNET files served from this origin.
              fontSrc: ["'self'", 'data:'],
              imgSrc: ["'self'", 'data:', 'https:'],
              scriptSrc: [
                "'self'",
                (_req, res) => `'nonce-${(res as express.Response).locals.cspNonce}'`,
                'https://challenges.cloudflare.com',
                'https://static.cloudflareinsights.com',
              ],
              connectSrc: ["'self'", 'https://challenges.cloudflare.com', 'https://cloudflareinsights.com'],
              frameSrc: ["'self'", 'https://challenges.cloudflare.com'],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      strictTransportSecurity: enforceBrowserSecurityHeaders
        ? undefined
        : false,
      // Pin Referrer-Policy explicitly so token-bearing GETs never leak via
      // Referer even if Helmet's default changes in a future release.
      referrerPolicy: { policy: 'no-referrer' },
    })
  );

  // No page served here uses a device capability; deny them outright so an
  // injected script or embedded frame cannot ask for one.
  app.use((_req, res, next) => {
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), ' +
      'display-capture=(), browsing-topics=()'
    );
    next();
  });

  // Account API for OAuth clients. It authenticates with bearer tokens only,
  // so it is mounted ahead of the credentialed CORS middleware and the cookie
  // parser: no CORS headers, no cookies. It sets its own rate limit and
  // Cache-Control.
  app.use('/api/account', accountRoutes);

  app.use(
    cors({
      origin: (origin, callback) => {
        try {
          // Non-browser clients may omit Origin (server-to-server, curl, health probes).
          if (!origin) {
            callback(null, true);
            return;
          }

          // Origin: null is sent by sandboxed iframes, data: URLs, and some
          // file:// contexts. Combined with credentials: true this would expose
          // cookied responses to documents the user never authorized — reject.
          if (origin === 'null') {
            callback(null, false);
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

  // Interface theme for server-rendered pages, from the shared kn_theme
  // cookie. Templates write it onto <html data-theme>, so no script runs
  // before first paint and the page does not flash.
  app.use((req, res, next) => {
    res.locals.theme = themeFromRequest(req);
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
      '/verify-email',
      '/register',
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

  // Serve uploaded files (avatars, backgrounds, etc.) with cross-origin headers.
  // Avatars and backgrounds are user-replaceable; do NOT use `immutable` —
  // that would let CDNs hang on to a stale image after the user replaces it.
  const dataDir = path.dirname(config.resolvePath(config.DATABASE_PATH));
  app.use('/uploads', (_req, res, next) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.set('Cache-Control', 'public, max-age=300');
    next();
  }, express.static(path.resolve(dataDir, 'uploads')));

  // Public avatar endpoint — opaque ID lookup only. Email/username lookup was
  // removed because it allowed unauthenticated user enumeration via the 404 vs
  // 302 response differential. Apps that need email-based avatars should
  // proxy through their own backend with an API key.
  app.get('/avatar/:identifier', avatarRateLimit, (req, res) => {
    const identifier = req.params.identifier as string;
    const user = getUserById(identifier);

    if (!user || user.is_disabled || !user.avatar_url) {
      // Same status for "no avatar" and "no user" so existence isn't leaked.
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
      res.render('register', { inviteCode: null, invite: null, error: 'That invite code is not valid or has expired. Check the code and try again.' });
      return;
    }
    res.render('register', {
      inviteCode: code,
      invite: {
        email: found.email,
        title: found.title,
        description: found.description,
      },
    });
  });

  // Linked from the registration page's post-quantum note.
  app.locals.pqDefaultPostUrl = `/blog/${PQ_DEFAULT_POST_SLUG}`;

  // Blog: short public posts explaining how accounts are protected.
  app.get('/blog', (_req, res) => {
    res.render('blog-index', { posts: listBlogPosts(), formatDate: formatBlogDate });
  });

  app.get('/blog/:slug', (req, res) => {
    const post = getBlogPost(req.params.slug);
    if (!post) {
      res.status(404).render('error', {
        statusCode: 404,
        title: 'Post not found',
        message: 'There is no blog post at this address.',
        detail: 'See all posts at /blog.',
        retryUrl: null,
      });
      return;
    }
    res.render('blog-post', {
      post,
      others: listBlogPosts().filter((other) => other.slug !== post.slug),
      formatDate: formatBlogDate,
    });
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
      completeEmailVerification(user.id);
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

  function redactError(err: unknown): Record<string, unknown> {
    const e = err as { name?: string; message?: string; stack?: string; code?: string };
    return {
      name: e?.name,
      message: e?.message,
      code: e?.code,
      stack: typeof e?.stack === 'string' ? e.stack.split('\n').slice(0, 5).join('\n') : undefined,
    };
  }

  app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    // Never log request bodies, headers, or full err objects — they may carry
    // OAuth codes, bearer tokens, client_secrets, or user credentials.
    console.error('Unhandled error:', JSON.stringify({
      path: req.path,
      method: req.method,
      err: redactError(err),
    }));

    if (req.path.startsWith('/api/')) {
      res.status(500).json({ error: 'Internal server error' });
      return;
    }

    res.status(500).render('error', {
      statusCode: 500,
      title: 'Something went wrong',
      message: 'The server could not process this request.',
      detail: 'Try again later. If it keeps happening, contact an accounts administrator.',
      retryUrl: null,
    });
  });

  // Plain HTTP behind a TLS-terminating proxy by default. With a certificate
  // configured the server terminates TLS itself: TLS 1.3 only, with the
  // hybrid post-quantum group first.
  const tlsEnabled = Boolean(config.TLS_CERT_PATH && config.TLS_KEY_PATH);
  const scheme = tlsEnabled ? 'https' : 'http';
  const httpServer = tlsEnabled
    ? https.createServer(
        {
          cert: fs.readFileSync(config.resolvePath(config.TLS_CERT_PATH!)),
          key: fs.readFileSync(config.resolvePath(config.TLS_KEY_PATH!)),
          minVersion: 'TLSv1.3',
          ecdhCurve: keyExchangeGroups(config.TLS_KEY_EXCHANGE),
        },
        app
      )
    : http.createServer(app);

  const server = httpServer.listen(config.PORT, config.HOST, () => {
    console.log(`Server running at ${scheme}://${config.HOST}:${config.PORT}`);
    console.log(`OIDC discovery: ${scheme}://${config.HOST}:${config.PORT}/.well-known/openid-configuration`);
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
