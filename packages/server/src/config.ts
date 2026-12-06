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

  // Resource indicators (RFC 8707), besides the issuer itself, that clients
  // may request access tokens for. Comma-separated absolute URLs, compared
  // exactly (no trailing-slash normalisation); each becomes the `aud` of the
  // tokens issued for it. Any other `resource` is refused with invalid_target.
  OIDC_RESOURCE_SERVERS: z
    .string()
    .default('')
    .transform((s) => s.split(',').map((entry) => entry.trim()).filter(Boolean))
    .refine(
      (list) => list.every((entry) => {
        try { return !new URL(entry).href.includes('#'); } catch { return false; }
      }),
      'must be a comma-separated list of absolute URLs without fragments'
    ),

  JWT_PRIVATE_KEY_PATH: z.string().default('../../data/keys/private.pem'),
  JWT_PUBLIC_KEY_PATH: z.string().default('../../data/keys/public.pem'),

  // Post-quantum signing key (ML-DSA-65, FIPS 204). Generated on first start
  // next to the RSA key unless a path is given. Needs Node.js 24.7 or later;
  // on older runtimes the key is skipped and only RS256 is offered.
  JWT_PQ_PRIVATE_KEY_PATH: z.string().optional(),

  // Algorithm for JWT access tokens. RS256 keeps every existing resource
  // server working. ML-DSA-65 signs them with the post-quantum key; switch
  // only once every API that verifies these tokens supports it. Aegis's own
  // account API and /api/v1/verify-token accept both.
  OIDC_ACCESS_TOKEN_SIGNING_ALG: z.enum(['RS256', 'ML-DSA-65']).default('RS256'),

  // TLS key exchange for connections this server makes (Turnstile, email,
  // client JWKS and logout endpoints) and, with TLS_CERT_PATH, accepts.
  //   prefer-pq   hybrid post-quantum X25519MLKEM768 first, classical fallback
  //   require-pq  X25519MLKEM768 only; peers without it are refused
  //   default     whatever the Node.js runtime does
  TLS_KEY_EXCHANGE: z.enum(['prefer-pq', 'require-pq', 'default']).default('prefer-pq'),

  // Optional: serve HTTPS directly (TLS 1.3 only) instead of plain HTTP.
  // Leave unset when a reverse proxy terminates TLS and reaches this server
  // over HTTP. Set both or neither.
  TLS_CERT_PATH: z.string().optional(),
  TLS_KEY_PATH: z.string().optional(),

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

  // Reverse-proxy trust. See resolveTrustProxy() below.
  TRUST_PROXY: z.string().optional(),

  // Parent domain for the shared `kn_theme` cookie (e.g. `kyro.dog`). Unset:
  // the cookie is scoped to this host only.
  THEME_COOKIE_DOMAIN: z
    .string()
    .regex(/^\.?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i, 'must be a bare domain name')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

export type TrustProxySetting = false | number | string[];

// How many reverse-proxy hops (or which proxy addresses) may set
// X-Forwarded-For / X-Forwarded-Proto.
//
// Default: none. The server used to trust one hop unconditionally, so when
// its port was reachable directly a client could send its own
// X-Forwarded-For and choose req.ip, which keys the rate limiters, is
// recorded in audit logs, is sent to Turnstile, and is part of the dashboard
// session fingerprint.
//
//   unset / false / 0     trust nothing; req.ip is the socket peer
//   N (integer)           trust the last N hops, e.g. 1 behind a single proxy
//   comma-separated list  proxy IPs / CIDRs / loopback|linklocal|uniquelocal
//
// `true` (trust every hop) is refused: it makes the left-most, fully
// client-controlled address authoritative.
//
// On Railway the container is only reachable through Railway's edge proxy,
// so when TRUST_PROXY is unset there the previous single-hop behaviour is
// kept. Set TRUST_PROXY explicitly to override.
function resolveTrustProxy(raw: string | undefined): TrustProxySetting {
  const value = raw?.trim();
  if (!value) {
    const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
    return onRailway ? 1 : false;
  }
  if (/^(false|off|no|0)$/i.test(value)) return false;
  if (/^\d+$/.test(value)) return Number(value);
  if (/^(true|on|yes)$/i.test(value)) {
    console.error(
      'TRUST_PROXY=true would trust every X-Forwarded-For hop, including client-supplied ones. ' +
      'Set the number of proxies in front of the server (e.g. TRUST_PROXY=1) or a list of proxy addresses.'
    );
    process.exit(1);
  }
  return value.split(',').map((entry) => entry.trim()).filter(Boolean);
}

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:');
  console.error(parsed.error.format());
  process.exit(1);
}

if (Boolean(parsed.data.TLS_CERT_PATH) !== Boolean(parsed.data.TLS_KEY_PATH)) {
  console.error('TLS_CERT_PATH and TLS_KEY_PATH must be set together.');
  process.exit(1);
}

export const config = {
  ...parsed.data,
  TRUST_PROXY: resolveTrustProxy(parsed.data.TRUST_PROXY),
  isDev: parsed.data.NODE_ENV === 'development',
  isProd: parsed.data.NODE_ENV === 'production',
  resolvePath: (p: string) => path.resolve(__dirname, '..', p),
};

export type Config = typeof config;
