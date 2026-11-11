import { initDb, closeDb } from './index.js';
import { runMigrations } from './schema.js';
import { config } from '../config.js';
import argon2 from 'argon2';
import crypto from 'crypto';
import { nanoid } from 'nanoid';
import { encrypt } from '../utils/crypto.js';
import { passwordPolicyProblem } from '../utils/password.js';
import { encryptLegacyPlaintextClientSecrets } from '../services/client.service.js';

// A random bootstrap password that satisfies the password policy.
function generateBootstrapPassword(): string {
  for (;;) {
    const candidate = crypto.randomBytes(18).toString('base64url');
    if (!passwordPolicyProblem(candidate)) return candidate;
  }
}

async function seed() {
  console.log('Starting database seed...');

  const db = initDb(config.DATABASE_PATH);
  runMigrations(db);

  const migratedSecrets = encryptLegacyPlaintextClientSecrets();
  if (migratedSecrets > 0) {
    console.log(`Encrypted ${migratedSecrets} client secret(s) that were stored in plaintext.`);
  }

  const existingAdmin = db
    .prepare('SELECT id, email FROM users WHERE is_admin = 1 ORDER BY created_at ASC LIMIT 5')
    .all() as { id: string; email: string }[];

  if (existingAdmin.length > 0) {
    console.log('Admin user already exists, skipping seed.');
    console.log(
      `Existing admin emails: ${existingAdmin.map((u) => u.email).join(', ')}`
    );
    if (existingAdmin.some((u) => u.email === 'admin@example.com')) {
      console.warn(
        'Detected default admin email (admin@example.com). Consider rotating to a real admin account.'
      );
    }
    closeDb();
    return;
  }

  const adminEmail = process.env.ADMIN_EMAIL || 'admin@example.com';
  const configuredPassword = process.env.ADMIN_PASSWORD;
  let adminPassword: string;
  let generatedPassword = false;

  if (configuredPassword) {
    // The bootstrap administrator is held to the same policy as every other
    // password, in every environment, and can never be a default or a value
    // published in this repository (admin123, the `replace-with-...`
    // placeholders from the example env files, ...).
    const problem = passwordPolicyProblem(configuredPassword);
    if (problem) {
      console.error(
        `Bootstrap skipped: ADMIN_PASSWORD was rejected (${problem}). ` +
        'Set a strong, unique ADMIN_PASSWORD to create the initial admin user.'
      );
      closeDb();
      return;
    }
    adminPassword = configuredPassword;
  } else if (config.isProd) {
    console.warn(`Configured ADMIN_EMAIL for bootstrap: ${adminEmail}`);
    console.error(
      'Production bootstrap skipped: ADMIN_PASSWORD is not set. Set a strong ADMIN_PASSWORD to create the initial admin user.'
    );
    closeDb();
    return;
  } else {
    // Development convenience without a repository-known credential: mint a
    // one-off password and show it once.
    adminPassword = generateBootstrapPassword();
    generatedPassword = true;
  }

  console.log(`Creating admin user with email: ${adminEmail}`);

  const passwordHash = await argon2.hash(adminPassword, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  });

  const userId = nanoid();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    INSERT INTO users (id, email, email_verified, password_hash, is_admin, created_at, updated_at)
    VALUES (?, ?, 1, ?, 1, ?, ?)
  `).run(userId, adminEmail, passwordHash, now, now);

  console.log('Admin user created successfully.');
  console.log('');
  console.log('Login credentials:');
  console.log(`  Email: ${adminEmail}`);
  if (generatedPassword) {
    console.log(`  Password: ${adminPassword}`);
    console.log('  (generated because ADMIN_PASSWORD was not set; shown only this once)');
  } else {
    console.log('  Password: (the ADMIN_PASSWORD you configured)');
  }
  console.log('');
  console.log('IMPORTANT: Change this password after first login!');

  const demoClientId = nanoid();
  const clientId = nanoid(32);
  const clientSecret = nanoid(48);

  db.prepare(`
    INSERT INTO oauth_clients (
      id, client_id, client_secret, name, description,
      redirect_uris, grant_types, response_types, scope,
      is_first_party, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `).run(
    demoClientId,
    clientId,
    // Encrypted at rest exactly like secrets created through the admin API.
    encrypt(clientSecret, 'client-secret'),
    'Demo Application',
    'A demo OAuth client for testing',
    JSON.stringify(['http://localhost:5173/callback']),
    JSON.stringify(['authorization_code', 'refresh_token']),
    JSON.stringify(['code']),
    'openid profile email',
    now,
    now,
    userId
  );

  console.log('Demo OAuth client created:');
  console.log(`  Client ID: ${clientId}`);
  console.log(`  Client Secret: ${clientSecret.slice(0, 8)}${'*'.repeat(clientSecret.length - 8)}`);

  closeDb();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
