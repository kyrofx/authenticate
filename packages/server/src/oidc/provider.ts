import Provider, { Configuration, interactionPolicy } from 'oidc-provider';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
import { SQLiteAdapter } from './adapter.js';
import { findClient } from './client-adapter.js';
import { getUserById, getUserByEmail } from '../services/user.service.js';
import { getClientByClientId } from '../services/client.service.js';
import { escapeHtml } from '../utils/crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function isPrivateOrLoopbackHostname(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || h === 'ip6-localhost' || h === 'ip6-loopback') return true;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = v4.slice(1).map((n) => Number.parseInt(n, 10));
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (h.includes(':')) {
    const v6 = h.replace(/^\[|\]$/g, '');
    if (v6 === '::1' || v6 === '::' || v6 === '0:0:0:0:0:0:0:1' || v6 === '0:0:0:0:0:0:0:0') return true;
    if (v6.startsWith('fc') || v6.startsWith('fd')) return true;
    if (v6.startsWith('fe8') || v6.startsWith('fe9') || v6.startsWith('fea') || v6.startsWith('feb')) return true;
    if (v6.startsWith('::ffff:')) return isPrivateOrLoopbackHostname(v6.slice(7));
    // 6to4 prefix 2002::/16 embeds an IPv4 address in bits 16-47. An
    // attacker could write `[2002:a9fe:fefe::1]` to reach 169.254.254.254
    // (AWS/GCP metadata) via 6to4 routing. Decode and re-check.
    if (v6.startsWith('2002:')) {
      const parts = v6.split(':');
      if (parts.length >= 3) {
        const hi = parseInt(parts[1], 16);
        const lo = parseInt(parts[2], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const dotted = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          if (isPrivateOrLoopbackHostname(dotted)) return true;
        }
      }
    }
    return false;
  }
  return false;
}

function computeJwkThumbprint(jwk: crypto.JsonWebKey): string {
  // RFC 7638 JWK thumbprint: SHA-256 of canonical JSON with required members in order.
  const required: Record<string, string> = {};
  if (jwk.kty === 'RSA') {
    required.e = jwk.e as string;
    required.kty = jwk.kty;
    required.n = jwk.n as string;
  } else if (jwk.kty === 'EC') {
    required.crv = jwk.crv as string;
    required.kty = jwk.kty;
    required.x = jwk.x as string;
    required.y = jwk.y as string;
  } else {
    required.kty = jwk.kty as string;
  }
  const canonical = JSON.stringify(required);
  return crypto.createHash('sha256').update(canonical).digest('base64url');
}

async function loadJwksAsync(): Promise<{ keys: crypto.JsonWebKey[] }> {
  const privateKeyPath = config.resolvePath(config.JWT_PRIVATE_KEY_PATH);
  const publicKeyPath = config.resolvePath(config.JWT_PUBLIC_KEY_PATH);

  if (!fs.existsSync(privateKeyPath)) {
    console.log('Generating new RSA key pair...');
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });

    const keyDir = path.dirname(privateKeyPath);
    if (!fs.existsSync(keyDir)) {
      fs.mkdirSync(keyDir, { recursive: true, mode: 0o700 });
    }

    fs.writeFileSync(
      privateKeyPath,
      privateKey.export({ type: 'pkcs8', format: 'pem' }),
      { mode: 0o600 }
    );
    fs.writeFileSync(
      publicKeyPath,
      publicKey.export({ type: 'spki', format: 'pem' }),
      { mode: 0o644 }
    );
    // Some platforms ignore mode on file creation; enforce explicitly.
    try { fs.chmodSync(privateKeyPath, 0o600); } catch {}
    try { fs.chmodSync(publicKeyPath, 0o644); } catch {}
    console.log('Key pair generated');
  } else {
    // Tighten permissions on an existing private key written by an older build.
    try { fs.chmodSync(privateKeyPath, 0o600); } catch {}
  }

  const privateKeyPem = fs.readFileSync(privateKeyPath, 'utf-8');
  const keyObject = crypto.createPrivateKey(privateKeyPem);
  const jwk = keyObject.export({ format: 'jwk' });
  const kid = computeJwkThumbprint(jwk);

  // The legacy hardcoded kid is published as a second entry pointing at the
  // same key material. Without this, every token issued before this change
  // would fail verification on restart because the JWKS would no longer
  // advertise `main-signing-key`. Drop the alias once any RP that had cached
  // the JWKS has rolled their cache (typical TTL: 1 hour).
  return {
    keys: [
      { ...jwk, use: 'sig', alg: 'RS256', kid },
      { ...jwk, use: 'sig', alg: 'RS256', kid: 'main-signing-key' },
    ],
  };
}

export async function createOidcProvider(): Promise<Provider> {
  const jwks = await loadJwksAsync();

  // Remove the native_client_prompt check which forces consent for all native
  // clients. First-party native apps (iOS/watchOS) don't need user consent,
  // and the extra redirect breaks the flow behind Cloudflare.
  const policy = interactionPolicy.base();
  const consentPrompt = policy.get('consent');
  consentPrompt!.checks.remove('native_client_prompt');

  // Guard: if the session has an accountId but findAccount returns undefined
  // (user deleted/disabled), the login 'no_session' check still passes since
  // session.accountId is truthy. But ctx.oidc.account is falsy, so load_grant
  // never sets ctx.oidc.grant, and the consent checks crash with:
  //   TypeError: Cannot read properties of undefined (reading 'getOIDCScopeEncountered')
  // Fix: add a login check that requires re-authentication when account can't
  // be resolved. Since prompts are evaluated sequentially, triggering login
  // prevents the consent checks from ever running.
  const { Check } = interactionPolicy as any;
  if (Check) {
    const loginPrompt = policy.get('login');
    loginPrompt!.checks.add(
      new Check(
        'account_not_found',
        'previously authenticated account no longer exists',
        'login_required',
        (ctx: any) => {
          if (ctx.oidc.session?.accountId && !ctx.oidc.account) {
            return Check.REQUEST_PROMPT;
          }
          return Check.NO_NEED_TO_PROMPT;
        },
      ),
    );
  }

  const configuration: Configuration = {
    adapter: SQLiteAdapter,

    clients: [],

    findAccount: async (_ctx, id) => {
      const user = getUserById(id);
      if (!user || user.is_disabled) return undefined;

      const profileName =
        user.display_name ||
        [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
        user.username ||
        user.email;

      return {
        accountId: user.id,
        async claims() {
          return {
            sub: user.id,
            email: user.email,
            email_verified: Boolean(user.email_verified),
            name: profileName,
            preferred_username: user.username || undefined,
            given_name: user.first_name || undefined,
            family_name: user.last_name || undefined,
            picture: user.avatar_url || undefined,
          };
        },
      };
    },

    clientBasedCORS: (_ctx, _origin, client) => {
      const origin = _ctx.get('Origin');
      // Server-to-server requests (no Origin header) should always be allowed
      if (!origin) return true;

      const redirectUris: string[] = client.redirectUris || [];
      const allowedOrigins = new Set<string>();
      for (const uri of redirectUris) {
        try { allowedOrigins.add(new URL(uri).origin); } catch {}
      }
      return allowedOrigins.has(origin);
    },

    claims: {
      openid: ['sub'],
      email: ['email', 'email_verified'],
      profile: ['name', 'preferred_username', 'given_name', 'family_name', 'picture'],
    },

    // Implicit and hybrid response types that emit tokens in the URL fragment
    // are deprecated by OAuth 2.1 / Security BCP — they leak via referer, cache,
    // and browser history. Only the auth-code flow is permitted.
    responseTypes: ['code', 'none'],

    features: {
      devInteractions: { enabled: false },
      clientCredentials: { enabled: true },
      introspection: { enabled: true },
      revocation: { enabled: true },
      deviceFlow: {
        enabled: true,
        charset: 'base-20',
        mask: '****-****',
        successSource: async (ctx) => {
          const nonce = escapeHtml((ctx.res as any)?.locals?.cspNonce || '');
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Device Authorized</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style nonce="${nonce}">
    :root { --bg-base: #0a0a0a; --bg-surface: #111111; --fg-default: #fafafa; --fg-muted: #a1a1a1; --border-default: #262626; --accent: #f97316; --radius-md: 4px; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Inter', system-ui, sans-serif; background-color: var(--bg-base); color: var(--fg-default); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; line-height: 1.5; }
    .container { width: 100%; max-width: 400px; }
    .card { background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 32px; text-align: center; }
    h1 { font-family: 'Instrument Serif', Georgia, serif; font-size: 24px; font-weight: 400; margin-bottom: 8px; }
    .subtitle { color: var(--fg-muted); font-size: 14px; }
    .check { color: var(--accent); font-size: 48px; margin-bottom: 16px; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <div class="check">&#10003;</div>
      <h1>Device Authorized</h1>
      <p class="subtitle">You have successfully authorized the device. You can close this window.</p>
    </div>
  </div>
</body>
</html>`;
        },
        userCodeInputSource: async (ctx, form, _out, _err) => {
          const nonce = escapeHtml((ctx.res as any)?.locals?.cspNonce || '');
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Device Authorization</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style nonce="${nonce}">
    :root { --bg-base: #0a0a0a; --bg-surface: #111111; --bg-subtle: #1f1f1f; --fg-default: #fafafa; --fg-muted: #a1a1a1; --border-default: #262626; --accent: #f97316; --accent-hover: #ea580c; --accent-fg: #0a0a0a; --radius-sm: 2px; --radius-md: 4px; }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Inter', system-ui, sans-serif; background-color: var(--bg-base); color: var(--fg-default); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; line-height: 1.5; }
    .container { width: 100%; max-width: 400px; }
    .card { background-color: var(--bg-surface); border: 1px solid var(--border-default); border-radius: var(--radius-md); padding: 32px; }
    h1 { font-family: 'Instrument Serif', Georgia, serif; font-size: 24px; font-weight: 400; margin-bottom: 8px; text-align: center; }
    .subtitle { color: var(--fg-muted); font-size: 14px; text-align: center; margin-bottom: 24px; }
    input[type="text"] { width: 100%; padding: 10px 12px; background: var(--bg-subtle); border: 1px solid var(--border-default); border-radius: var(--radius-sm); color: var(--fg-default); font-size: 18px; font-family: monospace; text-align: center; letter-spacing: 4px; text-transform: uppercase; }
    input[type="text"]:focus { outline: none; border-color: var(--accent); }
    .btn { display: block; width: 100%; padding: 10px 16px; font-size: 14px; font-weight: 500; font-family: inherit; border-radius: var(--radius-sm); cursor: pointer; transition: all 150ms; background-color: var(--accent); color: var(--accent-fg); border: none; margin-top: 16px; }
    .btn:hover { background-color: var(--accent-hover); }
    .error { color: #ef4444; font-size: 13px; margin-top: 8px; text-align: center; }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <h1>Device Authorization</h1>
      <p class="subtitle">Enter the code displayed on your device</p>
      ${form}
      ${_err ? `<p class="error">${escapeHtml((_err as any).error_description || 'Invalid code')}</p>` : ''}
    </div>
  </div>
</body>
</html>`;
        },
      },
      pushedAuthorizationRequests: {
        enabled: true,
        requirePushedAuthorizationRequests: false,
      },
      ciba: {
        enabled: true,
        deliveryModes: ['poll'],
        processLoginHint: async (_ctx, loginHint) => {
          if (!loginHint) return undefined;
          const user = getUserByEmail(loginHint);
          return user ? user.id : undefined;
        },
      },
      dPoP: {
        enabled: true,
      },
      jwtResponseModes: { enabled: true },
      rpInitiatedLogout: {
        enabled: true,
        logoutSource: async (ctx, form) => {
          const nonce = escapeHtml((ctx.res as any)?.locals?.cspNonce || '');
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign out</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style nonce="${nonce}">
    :root {
      --bg-base: #0a0a0a;
      --bg-surface: #111111;
      --bg-subtle: #1f1f1f;
      --fg-default: #fafafa;
      --fg-muted: #a1a1a1;
      --border-default: #262626;
      --accent: #f97316;
      --accent-hover: #ea580c;
      --accent-fg: #0a0a0a;
      --radius-sm: 2px;
      --radius-md: 4px;
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Inter', system-ui, sans-serif;
      background-color: var(--bg-base);
      color: var(--fg-default);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      line-height: 1.5;
    }
    .container { width: 100%; max-width: 400px; }
    .card {
      background-color: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 32px;
      text-align: center;
    }
    h1 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 24px;
      font-weight: 400;
      margin-bottom: 8px;
    }
    .subtitle {
      color: var(--fg-muted);
      font-size: 14px;
      margin-bottom: 24px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 10px 16px;
      font-size: 14px;
      font-weight: 500;
      font-family: inherit;
      border-radius: var(--radius-sm);
      cursor: pointer;
      transition: all 150ms;
      width: 100%;
    }
    .btn-primary {
      background-color: var(--accent);
      color: var(--accent-fg);
      border: none;
    }
    .btn-primary:hover { background-color: var(--accent-hover); }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <h1>Sign out</h1>
      <p class="subtitle">Are you sure you want to sign out?</p>
      ${form}
      <div style="display: flex; gap: 12px; margin-top: 24px;">
        <button type="submit" form="op.logoutForm" class="btn" style="background:transparent;color:var(--fg-muted);border:1px solid var(--border-default);width:50%">Stay signed in</button>
        <button type="submit" form="op.logoutForm" value="yes" name="logout" class="btn btn-primary" style="width:50%">Sign out</button>
      </div>
    </div>
  </div>
</body>
</html>`;
        },
        postLogoutSuccessSource: async (ctx) => {
          const nonce = escapeHtml((ctx.res as any)?.locals?.cspNonce || '');
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Signed out</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style nonce="${nonce}">
    :root {
      --bg-base: #0a0a0a;
      --bg-surface: #111111;
      --fg-default: #fafafa;
      --fg-muted: #a1a1a1;
      --border-default: #262626;
      --radius-md: 4px;
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: 'Inter', system-ui, sans-serif;
      background-color: var(--bg-base);
      color: var(--fg-default);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      line-height: 1.5;
    }
    .container { width: 100%; max-width: 400px; }
    .card {
      background-color: var(--bg-surface);
      border: 1px solid var(--border-default);
      border-radius: var(--radius-md);
      padding: 32px;
      text-align: center;
    }
    h1 {
      font-family: 'Instrument Serif', Georgia, serif;
      font-size: 24px;
      font-weight: 400;
      margin-bottom: 8px;
    }
    .subtitle {
      color: var(--fg-muted);
      font-size: 14px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="card">
      <h1>Signed out</h1>
      <p class="subtitle">You have been signed out successfully.</p>
    </div>
  </div>
</body>
</html>`;
        },
      },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => config.OIDC_ISSUER,
        getResourceServerInfo: () => ({
          scope: 'openid profile email offline_access',
          accessTokenTTL: 60 * 60,
          accessTokenFormat: 'jwt',
        }),
      },
    },

    pkce: {
      // PKCE is required for every authorization_code client. No opt-out — the
      // legacy `require_pkce: false` escape hatch was removed.
      required: (_ctx, client) => {
        const grantTypes: string[] = client.grantTypes || [];
        return grantTypes.includes('authorization_code');
      },
      methods: ['S256'],
    },

    rotateRefreshToken: true,

    cookies: {
      names: {
        interaction: '_interaction_v2',
        resume: '_interaction_resume_v2',
      },
      keys: config.OIDC_COOKIE_KEYS,
      long: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.isProd && !config.INSECURE_COOKIES,
      },
      short: {
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        secure: config.isProd && !config.INSECURE_COOKIES,
      },
    },

    jwks,

    ttl: {
      AccessToken: 60 * 60,
      AuthorizationCode: 60,
      IdToken: 60 * 60,
      RefreshToken: 14 * 24 * 60 * 60,
      Interaction: 60 * 60,
      Session: 14 * 24 * 60 * 60,
      Grant: 14 * 24 * 60 * 60,
      DeviceCode: 600, // 10 minutes
      BackchannelAuthenticationRequest: 600,
      ClientCredentials: 60 * 60,
    },

    interactions: {
      policy,
      url: (_ctx, interaction) => `/interaction/${interaction.uid}`,
    },

    loadExistingGrant: async (ctx) => {
      const clientId = ctx.oidc.client!.clientId;
      const grantId = ctx.oidc.result?.consent?.grantId
        || ctx.oidc.session!.grantIdFor(clientId);

      if (grantId) {
        const grant = await ctx.oidc.provider.Grant.find(grantId);
        if (grant) {
          return grant;
        }
      }

      // Auto-approve consent for first-party clients only. application_type
      // is a UI hint (native vs web) and is NOT a trust signal — any admin can
      // tick "native" on a third-party client.
      const dbClient = getClientByClientId(clientId);

      if (dbClient && dbClient.is_first_party) {
        const grant = new ctx.oidc.provider.Grant({
          accountId: ctx.oidc.session!.accountId,
          clientId,
        });

        const scope = ctx.oidc.params?.scope as string | undefined;
        if (scope) {
          grant.addOIDCScope(scope);
        }
        const claims = ctx.oidc.claims;
        if (claims) {
          grant.addOIDCClaims(Object.keys(claims));
        }

        // Cover resource indicator scopes so rs_scopes_missing doesn't trigger consent
        const resource = ctx.oidc.params?.resource as string | string[] | undefined;
        const resources = Array.isArray(resource) ? resource : resource ? [resource] : [config.OIDC_ISSUER];
        for (const r of resources) {
          if (scope) {
            grant.addResourceScope(r, scope);
          }
        }

        await grant.save();
        return grant;
      }
      return undefined;
    },

    renderError: async (ctx, out, _error) => {
      const nonce = escapeHtml((ctx.res as any)?.locals?.cspNonce || '');
      ctx.type = 'html';
      ctx.body = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Error</title>
            <style nonce="${nonce}">
              body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                background-color: #0a0a0a;
                color: #fafafa;
                display: flex;
                align-items: center;
                justify-content: center;
                min-height: 100vh;
                margin: 0;
                padding: 20px;
              }
              .error-container {
                max-width: 400px;
                text-align: center;
              }
              h1 {
                font-size: 24px;
                font-weight: 500;
                margin-bottom: 16px;
              }
              p {
                color: #a1a1a1;
              }
              code {
                display: block;
                margin-top: 16px;
                padding: 12px;
                background: #111111;
                border-radius: 4px;
                font-size: 14px;
                color: #ef4444;
              }
            </style>
          </head>
          <body>
            <div class="error-container">
              <h1>Authentication Error</h1>
              <p>${escapeHtml(out.error_description || 'An error occurred during authentication.')}</p>
              <code>${escapeHtml(out.error || '')}</code>
            </div>
          </body>
        </html>
      `;
    },

    extraClientMetadata: {
      properties: ['logo_uri'],
    },

    enabledJWA: {
      authorizationSigningAlgValues: ['RS256', 'ES256'],
      idTokenSigningAlgValues: ['RS256', 'ES256'],
      clientAuthSigningAlgValues: ['RS256', 'ES256'],
    },

    // Defense-in-depth SSRF guard. `oidc-provider` calls this hook before
    // dispatching any outbound request (JWKS fetch, backchannel logout). If
    // a client's URL slipped past the admin schema validator, we still refuse
    // to send the request to a private or loopback host.
    httpOptions: (url) => {
      const host = (url.hostname || '').toLowerCase();
      if (url.protocol !== 'https:') {
        throw new Error(`oidc-provider outbound request blocked: non-HTTPS scheme (${url.protocol})`);
      }
      if (isPrivateOrLoopbackHostname(host)) {
        throw new Error(`oidc-provider outbound request blocked: private/loopback host (${host})`);
      }
      // Set a short timeout via AbortSignal so a slow target host can't tie
      // up oidc-provider's request loop.
      return { signal: AbortSignal.timeout(5000) };
    },
  };

  const provider = new Provider(config.OIDC_ISSUER, configuration);
  provider.proxy = true;

  provider.on('server_error', (ctx, err) => {
    // Log only safe fields; oidc-provider errors can attach request bodies,
    // tokens, or headers, none of which belong in logs.
    const safe = {
      name: (err as any)?.name,
      message: (err as any)?.message,
      error: (err as any)?.error,
      error_description: (err as any)?.error_description,
      route: ctx?.oidc?.route,
    };
    console.error('OIDC server error:', JSON.stringify(safe));
  });

  const originalFindClient = provider.Client.find.bind(provider.Client);
  provider.Client.find = async function (clientId: string) {
    const staticClient = await originalFindClient(clientId);
    if (staticClient) return staticClient;

    const clientMetadata = findClient(clientId);
    if (!clientMetadata) return undefined;

    return new (provider.Client as unknown as new (metadata: typeof clientMetadata) => InstanceType<typeof provider.Client>)(clientMetadata);
  };

  return provider;
}
