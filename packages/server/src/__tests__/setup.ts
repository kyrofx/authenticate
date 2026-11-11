import fs from 'fs';
import os from 'os';
import path from 'path';

// Deterministic, self-contained environment for the test suite. Set before
// any module imports ../config (dotenv never overrides existing variables).
const keyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aegis-test-keys-'));

process.env.OIDC_COOKIE_KEYS = 'test-cookie-key-1,test-cookie-key-2';
process.env.ADMIN_SESSION_SECRET = 'test-admin-session-secret-0123456789';
process.env.OIDC_ISSUER = 'https://auth.test';
process.env.BASE_URL = 'https://auth.test';
process.env.JWT_PRIVATE_KEY_PATH = path.join(keyDir, 'private.pem');
process.env.JWT_PUBLIC_KEY_PATH = path.join(keyDir, 'public.pem');
process.env.RATE_LIMIT_WINDOW_MS = '900000';
process.env.AUTH_RATE_LIMIT_MAX = '3';
process.env.TRUST_PROXY = 'false';
