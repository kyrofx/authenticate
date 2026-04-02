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

async function loadJwksAsync(): Promise<{ keys: crypto.JsonWebKey[] }> {
  const privateKeyPath = config.resolvePath(config.JWT_PRIVATE_KEY_PATH);

  if (!fs.existsSync(privateKeyPath)) {
    console.log('Generating new RSA key pair...');
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
    });

    const keyDir = path.dirname(privateKeyPath);
    if (!fs.existsSync(keyDir)) {
      fs.mkdirSync(keyDir, { recursive: true });
    }

    fs.writeFileSync(
      privateKeyPath,
      privateKey.export({ type: 'pkcs8', format: 'pem' })
    );
    fs.writeFileSync(
      config.resolvePath(config.JWT_PUBLIC_KEY_PATH),
      publicKey.export({ type: 'spki', format: 'pem' })
    );
    console.log('Key pair generated');
  }

  const privateKeyPem = fs.readFileSync(privateKeyPath, 'utf-8');
  const keyObject = crypto.createPrivateKey(privateKeyPem);
  const jwk = keyObject.export({ format: 'jwk' });

  return {
    keys: [
      {
        ...jwk,
        use: 'sig',
        alg: 'RS256',
        kid: 'main-signing-key',
      },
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

    responseTypes: [
      'code',
      'id_token',
      'id_token token',
      'code id_token',
      'code token',
      'code id_token token',
      'none',
    ],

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
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Device Authorized</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style>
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
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Device Authorization</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style>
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
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Sign out</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style>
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
          ctx.body = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Signed out</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Instrument+Serif&family=Inter:wght@400;500&display=swap" rel="stylesheet">
  <style>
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
      required: (_ctx, client) => {
        // PKCE required for authorization_code grant unless the client explicitly opted out
        const grantTypes: string[] = client.grantTypes || [];
        // If client only does implicit or device, PKCE isn't applicable
        if (!grantTypes.includes('authorization_code')) return false;
        // Check if client metadata says require_pkce
        return (client as any).require_pkce !== false;
      },
      methods: ['S256'],
    },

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

      // Auto-approve consent for first-party clients
      const dbClient = getClientByClientId(clientId);

      if (dbClient && (dbClient.is_first_party || dbClient.application_type === 'native')) {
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
      ctx.type = 'html';
      ctx.body = `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Error</title>
            <style>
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
      properties: ['logo_uri', 'require_pkce'],
    },

    enabledJWA: {
      authorizationSigningAlgValues: ['RS256', 'ES256'],
      idTokenSigningAlgValues: ['RS256', 'ES256'],
      clientAuthSigningAlgValues: ['RS256', 'ES256'],
    },
  };

  const provider = new Provider(config.OIDC_ISSUER, configuration);
  provider.proxy = true;

  provider.on('server_error', (_ctx, err) => {
    console.error('OIDC server error:', err);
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
