import fs from 'fs';

const AUTH_SERVER_URL = process.env.AUTH_SERVER_URL || 'http://localhost:3000';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@example.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';

async function setup() {
  console.log('--- OAuth Test App Setup ---\n');

  // 1. Health check
  console.log(`Checking auth server at ${AUTH_SERVER_URL}...`);
  try {
    const health = await fetch(`${AUTH_SERVER_URL}/health`);
    if (!health.ok) throw new Error(`Status ${health.status}`);
    const data = await health.json();
    console.log(`  Server is up: ${JSON.stringify(data)}\n`);
  } catch (err) {
    console.error(`  Failed to reach auth server at ${AUTH_SERVER_URL}`);
    console.error('  Make sure the auth server is running (docker compose up)\n');
    process.exit(1);
  }

  // 2. Login as admin
  console.log('Logging in as admin...');
  const loginRes = await fetch(`${AUTH_SERVER_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    redirect: 'manual',
  });

  if (!loginRes.ok) {
    console.error(`  Login failed: ${loginRes.status} ${await loginRes.text()}`);
    process.exit(1);
  }

  // Extract session cookie from Set-Cookie header
  const setCookies = loginRes.headers.getSetCookie?.() ?? [];
  const sessionCookie = setCookies
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('admin_session='));

  if (!sessionCookie) {
    console.error('  Could not extract admin_session cookie');
    console.error('  Set-Cookie headers:', setCookies);
    process.exit(1);
  }

  console.log('  Logged in successfully\n');

  // 3. Create OAuth client
  console.log('Creating OAuth client...');
  const clientRes = await fetch(`${AUTH_SERVER_URL}/api/admin/clients`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
    },
    body: JSON.stringify({
      name: 'OAuth Test App',
      redirectUris: ['http://localhost:3001/callback'],
      postLogoutRedirectUris: ['http://localhost:3001'],
      grantTypes: ['authorization_code', 'refresh_token'],
      scope: 'openid profile email',
    }),
  });

  if (!clientRes.ok) {
    const body = await clientRes.text();
    console.error(`  Failed to create client: ${clientRes.status} ${body}`);
    process.exit(1);
  }

  const client = await clientRes.json();
  console.log(`  Client ID:     ${client.client_id}`);
  console.log(`  Client Secret: ${client.clientSecret}`);
  console.log();

  // 4. Create API key
  console.log('Creating API key...');
  const apiKeyRes = await fetch(`${AUTH_SERVER_URL}/api/admin/api-keys`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
    },
    body: JSON.stringify({
      name: 'Test App Verify Key',
      scopes: ['token:verify'],
    }),
  });

  if (!apiKeyRes.ok) {
    const body = await apiKeyRes.text();
    console.error(`  Failed to create API key: ${apiKeyRes.status} ${body}`);
    process.exit(1);
  }

  const apiKey = await apiKeyRes.json();
  console.log(`  API Key:       ${apiKey.key}`);
  console.log();

  // 5. Write .env
  const envContent = [
    `AUTH_SERVER_URL=${AUTH_SERVER_URL}`,
    `CLIENT_ID=${client.client_id}`,
    `CLIENT_SECRET=${client.clientSecret}`,
    `API_KEY=${apiKey.key}`,
    `PORT=3001`,
    '',
  ].join('\n');

  fs.writeFileSync('.env', envContent);
  console.log('Wrote .env file\n');

  // 6. Summary
  console.log('--- Setup Complete ---');
  console.log('Start the test app with: npm start');
  console.log('Then open http://localhost:3001 in your browser');
}

setup().catch((err) => {
  console.error('Setup failed:', err);
  process.exit(1);
});
