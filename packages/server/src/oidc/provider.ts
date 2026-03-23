import Provider, { Configuration, interactionPolicy } from 'oidc-provider';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
import { SQLiteAdapter } from './adapter.js';
import { findClient } from './client-adapter.js';
import { getUserById } from '../services/user.service.js';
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
      const redirectUris: string[] = client.redirectUris || [];
      const allowedOrigins = new Set<string>();
      for (const uri of redirectUris) {
        try { allowedOrigins.add(new URL(uri).origin); } catch {}
      }
      const origin = _ctx.get('Origin') || '';
      return allowedOrigins.has(origin);
    },

    claims: {
      openid: ['sub'],
      email: ['email', 'email_verified'],
      profile: ['name', 'preferred_username', 'given_name', 'family_name', 'picture'],
    },

    features: {
      devInteractions: { enabled: false },
      clientCredentials: { enabled: true },
      introspection: { enabled: true },
      revocation: { enabled: true },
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
      required: () => true,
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
    },

    interactions: {
      policy,
      url: (_ctx, interaction) => `/interaction/${interaction.uid}`,
    },

    loadExistingGrant: async (ctx) => {
      const clientId = ctx.oidc.client!.clientId;
      const grantId = ctx.oidc.result?.consent?.grantId
        || ctx.oidc.session!.grantIdFor(clientId);

      console.error(`[loadExistingGrant] clientId=${clientId}, grantId=${grantId || 'none'}`);

      if (grantId) {
        const grant = await ctx.oidc.provider.Grant.find(grantId);
        if (grant) {
          console.error(`[loadExistingGrant] Found existing grant ${grantId}`);
          return grant;
        }
        console.error(`[loadExistingGrant] Grant ${grantId} not found in DB`);
      }

      // Auto-approve consent for first-party clients
      const dbClient = getClientByClientId(clientId);
      console.error(`[loadExistingGrant] DB client: is_first_party=${dbClient?.is_first_party} (type=${typeof dbClient?.is_first_party}), application_type=${dbClient?.application_type}`);

      if (dbClient && (dbClient.is_first_party || dbClient.application_type === 'native')) {
        console.error(`[loadExistingGrant] Auto-granting for first-party/native client`);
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
        console.error(`[loadExistingGrant] Grant saved, auto-approved`);
        return grant;
      }

      console.error(`[loadExistingGrant] No auto-grant, returning undefined (will show consent)`);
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
      properties: ['logo_uri'],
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
