import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';

const app = express();
app.use(cookieParser());

const AUTH_SERVER = process.env.AUTH_SERVER_URL || 'http://localhost:3000';
const CLIENT_ID = process.env.CLIENT_ID!;
const CLIENT_SECRET = process.env.CLIENT_SECRET!;
const API_KEY = process.env.API_KEY!;
const PORT = parseInt(process.env.PORT || '3001', 10);
const REDIRECT_URI = `http://localhost:${PORT}/callback`;

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing CLIENT_ID or CLIENT_SECRET. Run `npm run setup` first.');
  process.exit(1);
}

// --- Session store ---

interface SessionData {
  accessToken?: string;
  refreshToken?: string;
  idToken?: string;
  tokenType?: string;
  expiresIn?: number;
  scope?: string;
  codeVerifier?: string;
  state?: string;
}

const sessions = new Map<string, SessionData>();

function getSession(req: express.Request): { id: string; data: SessionData } {
  let id = req.cookies?.session_id;
  if (id && sessions.has(id)) {
    return { id, data: sessions.get(id)! };
  }
  id = crypto.randomBytes(16).toString('hex');
  const data: SessionData = {};
  sessions.set(id, data);
  return { id, data };
}

function setSessionCookie(res: express.Response, id: string) {
  res.cookie('session_id', id, { httpOnly: true, sameSite: 'lax', maxAge: 3600_000 });
}

// --- Helpers ---

function decodeJwt(token: string): { header: any; payload: any } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    return { header, payload };
  } catch {
    return null;
  }
}

// Everything that reaches a template below is attacker-influenced: callback
// query parameters (error, error_description, state), claims decoded from
// tokens, and upstream response bodies. All of it is HTML-escaped; the only
// unescaped interpolations are markup this file builds itself.
function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function json(value: unknown): string {
  return esc(JSON.stringify(value, null, 2));
}

// `title` is escaped here; `content` must already be safe HTML.
function renderPage(title: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)} - OAuth Test App</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0f0f0f; color: #e0e0e0; line-height: 1.6; padding: 2rem; max-width: 900px; margin: 0 auto; }
    h1 { color: #fff; margin-bottom: 0.5rem; }
    h2 { color: #ccc; margin: 1.5rem 0 0.5rem; font-size: 1.1rem; }
    a { color: #7eb8ff; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .nav { display: flex; gap: 1rem; flex-wrap: wrap; margin: 1rem 0; padding: 1rem; background: #1a1a1a; border-radius: 8px; }
    .nav a { padding: 0.4rem 0.8rem; background: #2a2a2a; border-radius: 4px; font-size: 0.9rem; }
    .nav a:hover { background: #333; }
    pre { background: #1a1a1a; padding: 1rem; border-radius: 8px; overflow-x: auto; font-size: 0.85rem; line-height: 1.5; margin: 0.5rem 0; white-space: pre-wrap; word-break: break-all; }
    .card { background: #1a1a1a; padding: 1.5rem; border-radius: 8px; margin: 1rem 0; }
    .btn { display: inline-block; padding: 0.6rem 1.5rem; background: #2563eb; color: #fff; border-radius: 6px; font-size: 1rem; margin: 0.5rem 0; }
    .btn:hover { background: #1d4ed8; text-decoration: none; }
    .btn-danger { background: #dc2626; }
    .btn-danger:hover { background: #b91c1c; }
    .label { color: #888; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.05em; }
    .success { color: #4ade80; }
    .error { color: #f87171; }
    .muted { color: #666; }
    hr { border: none; border-top: 1px solid #2a2a2a; margin: 1.5rem 0; }
  </style>
</head>
<body>
  <h1>${esc(title)}</h1>
  ${content}
</body>
</html>`;
}

function navBar(loggedIn: boolean): string {
  const links = ['<a href="/">Home</a>'];
  if (loggedIn) {
    links.push(
      '<a href="/profile">Profile</a>',
      '<a href="/refresh">Refresh Token</a>',
      '<a href="/api-test">API Verify</a>',
      '<a href="/logout">Logout</a>',
    );
  } else {
    links.push('<a href="/login">Login</a>');
  }
  return `<div class="nav">${links.join('')}</div>`;
}

// --- Routes ---

app.get('/', (req, res) => {
  const { id, data } = getSession(req);
  setSessionCookie(res, id);
  const loggedIn = !!data.accessToken;

  let body = navBar(loggedIn);
  if (loggedIn) {
    const decoded = decodeJwt(data.accessToken!);
    body += `
      <div class="card">
        <p class="success">Authenticated</p>
        <p>Subject: <strong>${esc(decoded?.payload?.sub ?? 'unknown')}</strong></p>
        <p>Scope: <strong>${esc(data.scope ?? '')}</strong></p>
        <p>Expires in: <strong>${esc(data.expiresIn)}s</strong></p>
      </div>
    `;
  } else {
    body += `
      <div class="card">
        <p>Not logged in.</p>
        <a href="/login" class="btn">Login with OAuth</a>
      </div>
    `;
  }

  body += `
    <hr>
    <p class="muted">Auth Server: ${esc(AUTH_SERVER)}</p>
    <p class="muted">Client ID: ${esc(CLIENT_ID)}</p>
  `;

  res.send(renderPage('Home', body));
});

app.get('/login', (req, res) => {
  const { id, data } = getSession(req);
  setSessionCookie(res, id);

  // Generate PKCE
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(16).toString('hex');

  data.codeVerifier = codeVerifier;
  data.state = state;

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: 'openid profile email',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });

  res.redirect(`${AUTH_SERVER}/auth?${params}`);
});

app.get('/callback', async (req, res) => {
  const { id, data } = getSession(req);
  setSessionCookie(res, id);

  const { code, state, error, error_description } = req.query as Record<string, string>;

  // Handle errors from auth server
  if (error) {
    const body = navBar(false) + `
      <div class="card">
        <p class="error">Authorization Error</p>
        <p><strong>${esc(error)}</strong>: ${esc(error_description || 'No description')}</p>
        <a href="/login" class="btn">Try Again</a>
      </div>
    `;
    res.send(renderPage('Error', body));
    return;
  }

  // Validate state
  if (!state || state !== data.state) {
    const body = navBar(false) + `
      <div class="card">
        <p class="error">State mismatch -- possible CSRF attack</p>
        <p>Expected: ${esc(data.state)}</p>
        <p>Received: ${esc(state)}</p>
        <a href="/login" class="btn">Try Again</a>
      </div>
    `;
    res.send(renderPage('Error', body));
    return;
  }

  if (!code) {
    const body = navBar(false) + `
      <div class="card">
        <p class="error">No authorization code received</p>
        <a href="/login" class="btn">Try Again</a>
      </div>
    `;
    res.send(renderPage('Error', body));
    return;
  }

  // Exchange code for tokens
  const basicAuth = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');

  try {
    const tokenRes = await fetch(`${AUTH_SERVER}/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: data.codeVerifier!,
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text();
      const body = navBar(false) + `
        <div class="card">
          <p class="error">Token exchange failed (${esc(tokenRes.status)})</p>
          <pre>${esc(errBody)}</pre>
          <a href="/login" class="btn">Try Again</a>
        </div>
      `;
      res.send(renderPage('Token Error', body));
      return;
    }

    const tokens = await tokenRes.json();
    data.accessToken = tokens.access_token;
    data.refreshToken = tokens.refresh_token;
    data.idToken = tokens.id_token;
    data.tokenType = tokens.token_type;
    data.expiresIn = tokens.expires_in;
    data.scope = tokens.scope;

    // Clear PKCE/state
    delete data.codeVerifier;
    delete data.state;

    res.redirect('/profile');
  } catch (err: any) {
    const body = navBar(false) + `
      <div class="card">
        <p class="error">Token exchange error</p>
        <pre>${esc(err?.message)}</pre>
        <a href="/login" class="btn">Try Again</a>
      </div>
    `;
    res.send(renderPage('Error', body));
  }
});

app.get('/profile', async (req, res) => {
  const { id, data } = getSession(req);
  setSessionCookie(res, id);

  if (!data.accessToken) {
    res.redirect('/login');
    return;
  }

  let body = navBar(true);

  // Fetch userinfo
  let userinfo: any = null;
  try {
    const userinfoRes = await fetch(`${AUTH_SERVER}/userinfo`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    });
    if (userinfoRes.ok) {
      userinfo = await userinfoRes.json();
    }
  } catch {}

  if (userinfo) {
    body += `
      <h2>UserInfo</h2>
      <pre>${json(userinfo)}</pre>
    `;
  }

  // Decode tokens
  const accessDecoded = decodeJwt(data.accessToken);
  if (accessDecoded) {
    body += `
      <h2>Access Token</h2>
      <p class="label">Header</p>
      <pre>${json(accessDecoded.header)}</pre>
      <p class="label">Payload</p>
      <pre>${json(accessDecoded.payload)}</pre>
    `;
  }

  if (data.idToken) {
    const idDecoded = decodeJwt(data.idToken);
    if (idDecoded) {
      body += `
        <h2>ID Token</h2>
        <p class="label">Header</p>
        <pre>${json(idDecoded.header)}</pre>
        <p class="label">Payload</p>
        <pre>${json(idDecoded.payload)}</pre>
      `;
    }
  }

  if (data.refreshToken) {
    body += `
      <h2>Refresh Token</h2>
      <pre>${esc(data.refreshToken)}</pre>
    `;
  }

  body += `
    <h2>Raw Token Response</h2>
    <pre>${json({
      access_token: data.accessToken?.substring(0, 20) + '...',
      refresh_token: data.refreshToken?.substring(0, 20) + '...',
      id_token: data.idToken?.substring(0, 20) + '...',
      token_type: data.tokenType,
      expires_in: data.expiresIn,
      scope: data.scope,
    })}</pre>
  `;

  res.send(renderPage('Profile', body));
});

app.get('/refresh', async (req, res) => {
  const { id, data } = getSession(req);
  setSessionCookie(res, id);

  if (!data.refreshToken) {
    res.redirect('/');
    return;
  }

  const basicAuth = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');

  try {
    const tokenRes = await fetch(`${AUTH_SERVER}/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basicAuth}`,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: data.refreshToken,
      }),
    });

    const result = await tokenRes.json();
    let body = navBar(true);

    if (tokenRes.ok) {
      // Update session with new tokens
      const oldAccess = data.accessToken?.substring(0, 20);
      data.accessToken = result.access_token;
      if (result.refresh_token) data.refreshToken = result.refresh_token;
      if (result.id_token) data.idToken = result.id_token;
      data.expiresIn = result.expires_in;
      data.scope = result.scope;

      body += `
        <div class="card">
          <p class="success">Tokens refreshed successfully</p>
          <p>Old access token started with: <code>${esc(oldAccess)}...</code></p>
          <p>New access token starts with: <code>${esc(data.accessToken?.substring(0, 20))}...</code></p>
        </div>
        <h2>New Token Response</h2>
        <pre>${json(result)}</pre>
      `;
    } else {
      body += `
        <div class="card">
          <p class="error">Refresh failed (${esc(tokenRes.status)})</p>
          <pre>${json(result)}</pre>
        </div>
      `;
    }

    res.send(renderPage('Refresh Token', body));
  } catch (err: any) {
    const body = navBar(true) + `
      <div class="card">
        <p class="error">Refresh error: ${esc(err?.message)}</p>
      </div>
    `;
    res.send(renderPage('Refresh Token', body));
  }
});

app.get('/api-test', async (req, res) => {
  const { id, data } = getSession(req);
  setSessionCookie(res, id);

  if (!data.accessToken) {
    res.redirect('/');
    return;
  }

  let body = navBar(true);

  try {
    const basic = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');
    const verifyRes = await fetch(`${AUTH_SERVER}/token/introspection`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: `Basic ${basic}`,
      },
      body: new URLSearchParams({
        token: data.accessToken,
        token_type_hint: 'access_token',
      }),
    });

    const result = await verifyRes.json();

    body += `
      <div class="card">
        <p class="${result.active ? 'success' : 'error'}">
          Token is ${result.active ? 'ACTIVE' : 'INACTIVE'}
        </p>
      </div>
      <h2>Verify Response</h2>
      <pre>${json(result)}</pre>
    `;
  } catch (err: any) {
    body += `
      <div class="card">
        <p class="error">Verify error: ${esc(err?.message)}</p>
      </div>
    `;
  }

  res.send(renderPage('API Token Verify', body));
});

app.get('/logout', (req, res) => {
  const { id, data } = getSession(req);
  const idToken = data.idToken;

  // Clear session
  sessions.delete(id);
  res.clearCookie('session_id');

  // Redirect to auth server logout
  if (idToken) {
    const params = new URLSearchParams({
      id_token_hint: idToken,
      post_logout_redirect_uri: `http://localhost:${PORT}`,
    });
    res.redirect(`${AUTH_SERVER}/session/end?${params}`);
  } else {
    res.redirect('/');
  }
});

// --- Start ---

app.listen(PORT, () => {
  console.log(`OAuth Test App running at http://localhost:${PORT}`);
  console.log(`Auth Server: ${AUTH_SERVER}`);
  console.log(`Client ID:   ${CLIENT_ID}`);
});
