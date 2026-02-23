import { config as dotenvConfig } from 'dotenv';
import { z } from 'zod';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

dotenvConfig({ path: path.resolve(__dirname, '../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default('localhost'),
  BASE_URL: z.string().url().default('http://localhost:3000'),

  DATABASE_PATH: z.string().default('../../data/auth.db'),

  OIDC_ISSUER: z.string().url().default('http://localhost:3000'),
  OIDC_COOKIE_KEYS: z.string().transform((s) => s.split(',')),

  JWT_PRIVATE_KEY_PATH: z.string().default('../../data/keys/private.pem'),
  JWT_PUBLIC_KEY_PATH: z.string().default('../../data/keys/public.pem'),

  ADMIN_SESSION_SECRET: z.string().min(16),
  ADMIN_SESSION_MAX_AGE: z.coerce.number().default(86400000),

  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z.coerce.boolean().default(false),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().email().optional(),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().default(100),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(10),

  GEOIP_DB_PATH: z.string().optional(),

  CORS_ORIGINS: z.string().transform((s) => s.split(',')).default('http://localhost:5173'),

  INSECURE_COOKIES: z.string().default('false').transform(v => v === 'true' || v === '1'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:');
  console.error(parsed.error.format());
  process.exit(1);
}

export const config = {
  ...parsed.data,
  isDev: parsed.data.NODE_ENV === 'development',
  isProd: parsed.data.NODE_ENV === 'production',
  resolvePath: (p: string) => path.resolve(__dirname, '..', p),
};

export type Config = typeof config;
