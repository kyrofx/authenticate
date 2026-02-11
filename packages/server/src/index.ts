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
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import publicApiRoutes from './routes/public-api.routes.js';
import { createInteractionRoutes } from './routes/interaction.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  console.log('Starting auth server...');

  const db = initDb(config.DATABASE_PATH);
  runMigrations(db);
  console.log('Database initialized');

  initEmailService();

  if (config.GEOIP_DB_PATH) {
    await initGeoIp(config.resolvePath(config.GEOIP_DB_PATH));
  }

  const app = express();

  app.set('view engine', 'ejs');
  app.set('views', path.resolve(__dirname, '../views'));

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'https:'],
          scriptSrc: ["'self'"],
        },
      },
    })
  );

  app.use(
    cors({
      origin: config.CORS_ORIGINS,
      credentials: true,
    })
  );

  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use(globalRateLimit);

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/v1', publicApiRoutes);

  // Serve dashboard static files (before OIDC provider)
  const dashboardPath = path.resolve(__dirname, '../../dashboard/dist');
  app.use('/dashboard', express.static(dashboardPath));
  app.get('/dashboard/*', (req, res) => {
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
    console.log(`Cleaned up: ${payloads} payloads, ${sessions} sessions, ${tokens} tokens`);
  });

  app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  const server = app.listen(config.PORT, config.HOST, () => {
    console.log(`Server running at http://${config.HOST}:${config.PORT}`);
    console.log(`OIDC discovery: http://${config.HOST}:${config.PORT}/.well-known/openid-configuration`);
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
