import Provider, { Configuration } from 'oidc-provider';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from '../config.js';
import { SQLiteAdapter } from './adapter.js';
import { findClient } from './client-adapter.js';
import { getUserById } from '../services/user.service.js';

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

  const configuration: Configuration = {
    adapter: SQLiteAdapter,

    clients: [],

    findAccount: async (_ctx, id) => {
      const user = getUserById(id);
      if (!user || user.is_disabled) return undefined;

      return {
        accountId: user.id,
        async claims() {
          return {
            sub: user.id,
            email: user.email,
            email_verified: Boolean(user.email_verified),
          };
        },
      };
    },

    clientBasedCORS: () => true,

    claims: {
      openid: ['sub'],
      email: ['email', 'email_verified'],
      profile: ['name', 'picture'],
    },

    features: {
      devInteractions: { enabled: false },
      clientCredentials: { enabled: true },
      introspection: { enabled: true },
      revocation: { enabled: true },
      rpInitiatedLogout: { enabled: true },
      resourceIndicators: {
        enabled: true,
        defaultResource: () => config.OIDC_ISSUER,
        getResourceServerInfo: () => ({
          scope: 'openid profile email',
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
      keys: config.OIDC_COOKIE_KEYS,
      long: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.isProd,
      },
      short: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.isProd,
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
      url: (_ctx, interaction) => `/interaction/${interaction.uid}`,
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
              <p>${out.error_description || 'An error occurred during authentication.'}</p>
              <code>${out.error}</code>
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
