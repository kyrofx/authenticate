import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Globe, Smartphone, Server, Tv, Monitor, Copy, Check,
  ChevronRight, Wand2, ArrowLeft, Loader2,
} from 'lucide-react';
import { Button, Input, Card, CardHeader, CardTitle, CardContent, Badge, Modal } from '@/components/ui';
import { api } from '@/lib/api';

type Scenario = 'web-app' | 'spa' | 'm2m' | 'mobile' | 'device';

interface ScenarioConfig {
  label: string;
  description: string;
  icon: typeof Globe;
  grantTypes: string[];
  responseTypes: string[];
  tokenEndpointAuthMethod: string;
  applicationType: 'web' | 'native';
  requirePkce: boolean;
  scope: string;
  needsApiKey: boolean;
  defaultRedirect: string;
}

const SCENARIOS: Record<Scenario, ScenarioConfig> = {
  'web-app': {
    label: 'Web Application',
    description: 'Server-rendered app (Next.js, Rails, Django, Express). Has a backend that can keep secrets.',
    icon: Globe,
    grantTypes: ['authorization_code', 'refresh_token'],
    responseTypes: ['code'],
    tokenEndpointAuthMethod: 'client_secret_basic',
    applicationType: 'web',
    requirePkce: true,
    scope: 'openid profile email offline_access',
    needsApiKey: true,
    defaultRedirect: 'http://localhost:3000/api/auth/callback',
  },
  'spa': {
    label: 'Single-Page App',
    description: 'Browser-only app (React, Vue, Svelte). No backend secrets -- uses public client with PKCE.',
    icon: Monitor,
    grantTypes: ['authorization_code', 'refresh_token'],
    responseTypes: ['code'],
    tokenEndpointAuthMethod: 'none',
    applicationType: 'web',
    requirePkce: true,
    scope: 'openid profile email offline_access',
    needsApiKey: false,
    defaultRedirect: 'http://localhost:5173/callback',
  },
  'm2m': {
    label: 'Server-to-Server (M2M)',
    description: 'Backend service, cron job, or API consumer. No user interaction -- uses client credentials.',
    icon: Server,
    grantTypes: ['client_credentials'],
    responseTypes: ['none'],
    tokenEndpointAuthMethod: 'client_secret_basic',
    applicationType: 'web',
    requirePkce: false,
    scope: 'openid',
    needsApiKey: true,
    defaultRedirect: 'https://localhost',
  },
  'mobile': {
    label: 'Mobile / Desktop App',
    description: 'iOS, Android, or Electron app. Uses custom URI scheme with PKCE.',
    icon: Smartphone,
    grantTypes: ['authorization_code', 'refresh_token'],
    responseTypes: ['code'],
    tokenEndpointAuthMethod: 'none',
    applicationType: 'native',
    requirePkce: true,
    scope: 'openid profile email offline_access',
    needsApiKey: false,
    defaultRedirect: 'com.example.app://callback',
  },
  'device': {
    label: 'Device / CLI / TV',
    description: 'TV app, CLI tool, or IoT device. User authorizes on a separate screen.',
    icon: Tv,
    grantTypes: ['urn:ietf:params:oauth:grant-type:device_code', 'refresh_token'],
    responseTypes: ['none'],
    tokenEndpointAuthMethod: 'none',
    applicationType: 'native',
    requirePkce: false,
    scope: 'openid profile email offline_access',
    needsApiKey: false,
    defaultRedirect: 'https://localhost',
  },
};

function getIssuerUrl(): string {
  // In production, the issuer is the auth server origin (not the dashboard)
  // The dashboard is served from the same origin as the auth server
  return window.location.origin;
}

function generatePrompt(opts: {
  scenario: Scenario;
  appName: string;
  clientId: string;
  clientSecret: string | null;
  apiKey: string | null;
  redirectUri: string;
  issuer: string;
}): string {
  const { scenario, appName, clientId, clientSecret, apiKey, redirectUri, issuer } = opts;
  const cfg = SCENARIOS[scenario];

  let prompt = `# Auth Integration Instructions for "${appName}"

You are integrating an application with an OAuth 2.0 / OpenID Connect identity provider called Aegis.

## Connection Details

| Setting | Value |
|---------|-------|
| OIDC Issuer | \`${issuer}\` |
| Discovery URL | \`${issuer}/.well-known/openid-configuration\` |
| Client ID | \`${clientId}\` |`;

  if (clientSecret) {
    prompt += `\n| Client Secret | \`${clientSecret}\` |`;
  }

  if (apiKey) {
    prompt += `\n| API Key (M2M) | \`${apiKey}\` |`;
  }

  prompt += `
| Redirect URI | \`${redirectUri}\` |
| Grant Types | ${cfg.grantTypes.map(g => `\`${g}\``).join(', ')} |
| Scopes | \`${cfg.scope}\` |
| Token Auth Method | \`${cfg.tokenEndpointAuthMethod}\` |
| PKCE Required | ${cfg.requirePkce ? 'Yes (S256)' : 'No'} |

## Key Endpoints

| Endpoint | URL |
|----------|-----|
| Authorization | \`${issuer}/auth\` |
| Token | \`${issuer}/token\` |
| UserInfo | \`${issuer}/me\` |
| JWKS | \`${issuer}/jwks\` |
| Logout | \`${issuer}/session/end\` |
| Revocation | \`${issuer}/revocation\` |
| Introspection | \`${issuer}/introspection\` |`;

  if (scenario === 'device') {
    prompt += `\n| Device Authorization | \`${issuer}/device/auth\` |`;
  }

  if (apiKey) {
    prompt += `
| Verify Token (API) | \`${issuer}/api/v1/verify-token\` |
| User Lookup (API) | \`${issuer}/api/v1/users/:identifier\` |
| User Roles (API) | \`${issuer}/api/v1/users/:id/roles\` |
| Batch Users (API) | \`${issuer}/api/v1/users/batch\` |`;
  }

  prompt += `

## Token Lifetimes

| Token | Lifetime |
|-------|----------|
| Access Token | 1 hour (JWT RS256) |
| ID Token | 1 hour (JWT RS256) |
| Refresh Token | 14 days |
| Authorization Code | 60 seconds |`;

  if (scenario === 'device') {
    prompt += `\n| Device Code | 10 minutes |`;
  }

  prompt += `

## Available Claims

| Scope | Claims |
|-------|--------|
| \`openid\` | \`sub\` |
| \`email\` | \`email\`, \`email_verified\` |
| \`profile\` | \`name\`, \`preferred_username\`, \`given_name\`, \`family_name\`, \`picture\` |
`;

  // Flow-specific instructions
  if (scenario === 'web-app') {
    prompt += `
## Integration Flow (Authorization Code + PKCE)

This is a server-side web application. The client secret is confidential and stored on the server.

### Step 1: Redirect to Login

Generate a PKCE code verifier + challenge. Store the verifier in the server session.

\`\`\`
GET ${issuer}/auth?
  response_type=code
  &client_id=${clientId}
  &redirect_uri=${redirectUri}
  &scope=${encodeURIComponent(cfg.scope)}
  &state={RANDOM_STATE}
  &code_challenge={SHA256_BASE64URL_OF_VERIFIER}
  &code_challenge_method=S256
\`\`\`

### Step 2: Exchange Code for Tokens

\`\`\`
POST ${issuer}/token
Content-Type: application/x-www-form-urlencoded
Authorization: Basic base64(${clientId}:CLIENT_SECRET)

grant_type=authorization_code
&code={AUTH_CODE}
&redirect_uri=${redirectUri}
&code_verifier={CODE_VERIFIER}
\`\`\`

### Step 3: Get User Info

\`\`\`
GET ${issuer}/me
Authorization: Bearer {ACCESS_TOKEN}
\`\`\`

### Step 4: Refresh Tokens

\`\`\`
POST ${issuer}/token
Content-Type: application/x-www-form-urlencoded
Authorization: Basic base64(${clientId}:CLIENT_SECRET)

grant_type=refresh_token
&refresh_token={REFRESH_TOKEN}
\`\`\`

### Step 5: Logout

\`\`\`
GET ${issuer}/session/end?
  id_token_hint={ID_TOKEN}
  &post_logout_redirect_uri={YOUR_APP_URL}
\`\`\`
`;
  } else if (scenario === 'spa') {
    prompt += `
## Integration Flow (Authorization Code + PKCE, Public Client)

This is a public client (SPA). There is NO client secret. PKCE is mandatory.
Do NOT include a client secret anywhere in the frontend code.

### Step 1: Redirect to Login

Generate PKCE in the browser using Web Crypto API. Store verifier in sessionStorage.

\`\`\`
GET ${issuer}/auth?
  response_type=code
  &client_id=${clientId}
  &redirect_uri=${redirectUri}
  &scope=${encodeURIComponent(cfg.scope)}
  &state={RANDOM_STATE}
  &code_challenge={SHA256_BASE64URL_OF_VERIFIER}
  &code_challenge_method=S256
\`\`\`

### Step 2: Exchange Code (no secret)

\`\`\`
POST ${issuer}/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code={AUTH_CODE}
&redirect_uri=${redirectUri}
&client_id=${clientId}
&code_verifier={CODE_VERIFIER}
\`\`\`

### PKCE Implementation (JavaScript)

\`\`\`javascript
async function generatePKCE() {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  const verifier = btoa(String.fromCharCode(...array))
    .replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  return { verifier, challenge };
}
\`\`\`
`;
  } else if (scenario === 'm2m') {
    prompt += `
## Integration Flow (Client Credentials)

This is a machine-to-machine flow. No user is involved. The service authenticates with its own credentials.

### Get an Access Token

\`\`\`
POST ${issuer}/token
Content-Type: application/x-www-form-urlencoded
Authorization: Basic base64(${clientId}:CLIENT_SECRET)

grant_type=client_credentials
&scope=openid
\`\`\`

### Use the API Key for Server-Side Operations

For user lookups, token verification, and other server-side operations, use the API key:

\`\`\`
GET ${issuer}/api/v1/users/{identifier}
Authorization: Bearer {API_KEY}
\`\`\`

\`\`\`
POST ${issuer}/api/v1/verify-token
Authorization: Bearer {API_KEY}
Content-Type: application/json

{ "token": "{USER_ACCESS_TOKEN}" }
\`\`\`

API Key scopes: \`user:read\`, \`user:read:email\`, \`user:read:roles\`, \`user:batch\`, \`token:verify\`, \`client:read\`
`;
  } else if (scenario === 'mobile') {
    prompt += `
## Integration Flow (Authorization Code + PKCE, Native App)

This is a native mobile/desktop app. It is a public client (no secret).
Uses a custom URI scheme for the redirect.

### Step 1: Open System Browser

Launch the system browser (ASWebAuthenticationSession on iOS, Chrome Custom Tabs on Android) to:

\`\`\`
GET ${issuer}/auth?
  response_type=code
  &client_id=${clientId}
  &redirect_uri=${redirectUri}
  &scope=${encodeURIComponent(cfg.scope)}
  &state={RANDOM_STATE}
  &code_challenge={SHA256_BASE64URL_OF_VERIFIER}
  &code_challenge_method=S256
\`\`\`

### Step 2: Handle the Deep Link Callback

The system browser redirects to your custom URI scheme. Extract the code and exchange it:

\`\`\`
POST ${issuer}/token
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code
&code={AUTH_CODE}
&redirect_uri=${redirectUri}
&client_id=${clientId}
&code_verifier={CODE_VERIFIER}
\`\`\`

### Step 3: Store Tokens Securely

Store access and refresh tokens in the platform's secure storage (Keychain on iOS, Keystore on Android).
`;
  } else if (scenario === 'device') {
    prompt += `
## Integration Flow (Device Authorization)

The device displays a code. The user visits a URL on their phone/computer to authorize.

### Step 1: Request Device Code

\`\`\`
POST ${issuer}/device/auth
Content-Type: application/x-www-form-urlencoded

client_id=${clientId}
&scope=${encodeURIComponent(cfg.scope)}
\`\`\`

Response:
\`\`\`json
{
  "device_code": "...",
  "user_code": "ABCD-EFGH",
  "verification_uri": "${issuer}/device",
  "verification_uri_complete": "${issuer}/device?user_code=ABCD-EFGH",
  "expires_in": 600,
  "interval": 5
}
\`\`\`

### Step 2: Display to User

Show the user:
- The \`user_code\` (e.g. "ABCD-EFGH")
- The \`verification_uri\` (e.g. "${issuer}/device")
- Or a QR code for \`verification_uri_complete\`

### Step 3: Poll for Token

Poll the token endpoint every \`interval\` seconds:

\`\`\`
POST ${issuer}/token
Content-Type: application/x-www-form-urlencoded

grant_type=urn:ietf:params:oauth:grant-type:device_code
&device_code={DEVICE_CODE}
&client_id=${clientId}
\`\`\`

Keep polling until you get tokens (200) or an error other than \`authorization_pending\` / \`slow_down\`.
`;
  }

  prompt += `
## Security Requirements

- Always validate the \`state\` parameter to prevent CSRF
- Verify JWT \`iss\` claim matches \`${issuer}\`
- Verify JWT \`aud\` claim matches your client ID or the issuer
- Use HTTPS in production
- Store tokens securely (httpOnly cookies server-side, secure storage on mobile)
- Never expose client secrets in client-side code
${cfg.requirePkce ? '- PKCE (S256) is mandatory for this flow\n' : ''}
## Environment Variables

Set these in your application:

\`\`\`env
AUTH_ISSUER=${issuer}
AUTH_CLIENT_ID=${clientId}${clientSecret ? `\nAUTH_CLIENT_SECRET=${clientSecret}` : ''}${apiKey ? `\nAUTH_API_KEY=${apiKey}` : ''}
AUTH_REDIRECT_URI=${redirectUri}
\`\`\`

Use these exact values. The client has already been created and configured on the auth server.
Write production-ready code that handles errors, token refresh, and session management.`;

  return prompt;
}

export function QuickstartPage() {
  const [step, setStep] = useState<'choose' | 'configure' | 'result'>('choose');
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [appName, setAppName] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [generatedPrompt, setGeneratedPrompt] = useState('');
  const [credentials, setCredentials] = useState<{
    clientId: string;
    clientSecret: string | null;
    apiKey: string | null;
  } | null>(null);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!scenario) throw new Error('No scenario selected');
      const cfg = SCENARIOS[scenario];

      // Create the OAuth client
      const client = await api.admin.clients.create({
        name: appName || `${cfg.label} Client`,
        description: `Auto-created via Quickstart for ${cfg.label} integration`,
        redirectUris: [redirectUri || cfg.defaultRedirect],
        grantTypes: cfg.grantTypes,
        responseTypes: cfg.responseTypes,
        scope: cfg.scope,
        tokenEndpointAuthMethod: cfg.tokenEndpointAuthMethod,
        requirePkce: cfg.requirePkce,
        isFirstParty: false,
        applicationType: cfg.applicationType,
      });

      let generatedApiKey: string | null = null;

      if (cfg.needsApiKey) {
        const apiKeyResult = await api.admin.apiKeys.create({
          name: `${appName || cfg.label} API Key`,
          scopes: ['user:read', 'user:read:email', 'user:read:roles', 'user:batch', 'token:verify', 'client:read'],
        });
        generatedApiKey = apiKeyResult.key || null;
      }

      return {
        clientId: client.client_id,
        clientSecret: client.clientSecret || null,
        apiKey: generatedApiKey,
      };
    },
    onSuccess: (creds) => {
      setCredentials(creds);
      const cfg = SCENARIOS[scenario!];
      const prompt = generatePrompt({
        scenario: scenario!,
        appName: appName || `${cfg.label} Client`,
        clientId: creds.clientId,
        clientSecret: creds.clientSecret,
        apiKey: creds.apiKey,
        redirectUri: redirectUri || cfg.defaultRedirect,
        issuer: getIssuerUrl(),
      });
      setGeneratedPrompt(prompt);
      setStep('result');
    },
  });

  const copyToClipboard = async (text: string, type: 'prompt' | 'env') => {
    await navigator.clipboard.writeText(text);
    if (type === 'prompt') {
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2000);
    } else {
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    }
  };

  const envBlock = credentials
    ? [
        `AUTH_ISSUER=${getIssuerUrl()}`,
        `AUTH_CLIENT_ID=${credentials.clientId}`,
        credentials.clientSecret ? `AUTH_CLIENT_SECRET=${credentials.clientSecret}` : null,
        credentials.apiKey ? `AUTH_API_KEY=${credentials.apiKey}` : null,
        `AUTH_REDIRECT_URI=${redirectUri || SCENARIOS[scenario!]?.defaultRedirect || ''}`,
      ]
        .filter(Boolean)
        .join('\n')
    : '';

  const reset = () => {
    setStep('choose');
    setScenario(null);
    setAppName('');
    setRedirectUri('');
    setGeneratedPrompt('');
    setCredentials(null);
    setCopiedPrompt(false);
    setCopiedEnv(false);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-3xl font-serif">Quickstart</h1>
        <p className="text-fg-muted mt-1">
          Generate a ready-to-paste prompt for AI coding assistants with real credentials
        </p>
      </div>

      {step === 'choose' && (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">
            Choose your application type. This will create an OAuth client with the correct settings
            and generate an integration prompt you can paste into Claude, ChatGPT, Cursor, or any AI assistant.
          </p>
          <div className="grid grid-cols-1 gap-3">
            {(Object.entries(SCENARIOS) as [Scenario, ScenarioConfig][]).map(([key, cfg]) => (
              <button
                key={key}
                onClick={() => {
                  setScenario(key);
                  setRedirectUri(cfg.defaultRedirect);
                  setStep('configure');
                }}
                className={`flex items-start gap-4 p-4 rounded-lg border text-left transition-all hover:border-accent hover:bg-accent-muted/30 ${
                  scenario === key ? 'border-accent bg-accent-muted/30' : 'border-border-default bg-bg-surface'
                }`}
              >
                <div className="w-10 h-10 rounded bg-bg-subtle flex items-center justify-center shrink-0">
                  <cfg.icon className="h-5 w-5 text-fg-muted" />
                </div>
                <div className="flex-1">
                  <div className="font-medium text-sm">{cfg.label}</div>
                  <div className="text-xs text-fg-muted mt-0.5">{cfg.description}</div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {cfg.grantTypes.map((gt) => (
                      <span key={gt} className="text-[10px] px-1.5 py-0.5 rounded bg-bg-subtle text-fg-subtle border border-border-muted">
                        {gt === 'authorization_code' ? 'Auth Code' :
                         gt === 'client_credentials' ? 'Client Creds' :
                         gt === 'refresh_token' ? 'Refresh' :
                         gt.includes('device_code') ? 'Device Code' :
                         gt.includes('ciba') ? 'CIBA' : gt}
                      </span>
                    ))}
                    {cfg.requirePkce && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-muted text-accent border border-accent">
                        PKCE
                      </span>
                    )}
                    {cfg.tokenEndpointAuthMethod === 'none' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-subtle text-fg-subtle border border-border-muted">
                        Public Client
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-fg-subtle mt-1 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 'configure' && scenario && (
        <div className="space-y-6">
          <button
            onClick={() => setStep('choose')}
            className="flex items-center gap-1 text-sm text-fg-muted hover:text-fg transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                {(() => {
                  const Icon = SCENARIOS[scenario].icon;
                  return (
                    <div className="w-10 h-10 rounded bg-accent-muted flex items-center justify-center">
                      <Icon className="h-5 w-5 text-accent" />
                    </div>
                  );
                })()}
                <div>
                  <CardTitle>{SCENARIOS[scenario].label}</CardTitle>
                  <p className="text-xs text-fg-muted mt-0.5">{SCENARIOS[scenario].description}</p>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <Input
                  label="Application Name"
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder={`My ${SCENARIOS[scenario].label}`}
                />
                <div>
                  <Input
                    label="Redirect URI"
                    value={redirectUri}
                    onChange={(e) => setRedirectUri(e.target.value)}
                    placeholder={SCENARIOS[scenario].defaultRedirect}
                    className="font-mono text-xs"
                  />
                  <p className="text-xs text-fg-subtle mt-1">
                    Where users return after authentication. Use your local dev URL for now.
                  </p>
                </div>

                <div className="bg-bg-subtle rounded p-3 space-y-2">
                  <p className="text-xs font-medium text-fg-muted">This will create:</p>
                  <ul className="text-xs text-fg-muted space-y-1">
                    <li className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-accent" />
                      OAuth client ({SCENARIOS[scenario].grantTypes.join(', ')})
                    </li>
                    {SCENARIOS[scenario].needsApiKey && (
                      <li className="flex items-center gap-2">
                        <div className="w-1 h-1 rounded-full bg-accent" />
                        API key with full read scopes
                      </li>
                    )}
                    <li className="flex items-center gap-2">
                      <div className="w-1 h-1 rounded-full bg-accent" />
                      AI prompt with credentials and integration guide
                    </li>
                  </ul>
                </div>

                {createMutation.isError && (
                  <div className="bg-error-muted border border-error rounded p-3 text-sm text-error">
                    Failed to create resources. {(createMutation.error as Error)?.message}
                  </div>
                )}

                <Button
                  onClick={() => createMutation.mutate()}
                  isLoading={createMutation.isPending}
                  className="w-full"
                >
                  <Wand2 className="h-4 w-4 mr-2" />
                  Generate Client + Prompt
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {step === 'result' && credentials && (
        <div className="space-y-6">
          <button
            onClick={reset}
            className="flex items-center gap-1 text-sm text-fg-muted hover:text-fg transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Start over
          </button>

          <Card>
            <CardHeader>
              <CardTitle>Credentials</CardTitle>
              <p className="text-xs text-fg-muted">
                Save these now. The client secret and API key won't be shown again.
              </p>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div>
                  <label className="text-xs text-fg-subtle uppercase tracking-wide">Client ID</label>
                  <code className="block mt-1 text-xs font-mono bg-bg-subtle px-3 py-2 rounded break-all">
                    {credentials.clientId}
                  </code>
                </div>
                {credentials.clientSecret && (
                  <div>
                    <label className="text-xs text-fg-subtle uppercase tracking-wide">Client Secret</label>
                    <code className="block mt-1 text-xs font-mono bg-bg-subtle px-3 py-2 rounded break-all">
                      {credentials.clientSecret}
                    </code>
                  </div>
                )}
                {credentials.apiKey && (
                  <div>
                    <label className="text-xs text-fg-subtle uppercase tracking-wide">API Key</label>
                    <code className="block mt-1 text-xs font-mono bg-bg-subtle px-3 py-2 rounded break-all">
                      {credentials.apiKey}
                    </code>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>.env</CardTitle>
                  <p className="text-xs text-fg-muted mt-0.5">Paste into your project's environment</p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => copyToClipboard(envBlock, 'env')}
                >
                  {copiedEnv ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
                  {copiedEnv ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="text-xs font-mono bg-bg-subtle p-3 rounded overflow-x-auto whitespace-pre">
                {envBlock}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>AI Prompt</CardTitle>
                  <p className="text-xs text-fg-muted mt-0.5">
                    Paste this into Claude, ChatGPT, Cursor, or any AI assistant
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => copyToClipboard(generatedPrompt, 'prompt')}
                >
                  {copiedPrompt ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
                  {copiedPrompt ? 'Copied' : 'Copy prompt'}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="text-xs font-mono bg-bg-subtle p-4 rounded overflow-auto max-h-96 whitespace-pre-wrap break-words leading-relaxed">
                {generatedPrompt}
              </pre>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
