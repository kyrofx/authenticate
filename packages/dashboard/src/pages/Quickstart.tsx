import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Globe, Smartphone, Server, Tv, Monitor, Copy, Check,
  ChevronRight, Wand2, ArrowLeft,
} from 'lucide-react';
import {
  Alert, Button, Input, Card, CardHeader, CardTitle, CardDescription, CardContent, Badge,
  ConfirmDialog, CopyField, IconTile, PageHeader, SecretPanel, toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { cn, copyText, getErrorMessage } from '@/lib/utils';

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
    // Unused by the device flow, but native clients may only register loopback
    // http, custom-scheme, or non-localhost https redirect URIs.
    defaultRedirect: 'http://127.0.0.1/callback',
  },
};

// Least privilege for generated keys: enough to look up a user and verify a
// token, and they expire. Broader scopes are an explicit choice on the API
// Keys page.
const QUICKSTART_API_KEY_SCOPES = ['user:read', 'token:verify'];
const QUICKSTART_API_KEY_TTL_DAYS = 90;

function getIssuerUrl(): string {
  // In production, the issuer is the auth server origin (not the dashboard)
  // The dashboard is served from the same origin as the auth server
  return window.location.origin;
}

function generatePrompt(opts: {
  scenario: Scenario;
  appName: string;
  clientId: string;
  hasClientSecret: boolean;
  hasApiKey: boolean;
  redirectUri: string;
  issuer: string;
}): string {
  // SECURITY: this prompt is meant to be pasted into third-party AI tools, so
  // it must never contain a live secret. Only public identifiers (issuer,
  // client ID, redirect URI) are embedded; secrets are referenced by the name
  // of the environment variable the developer sets locally.
  const { scenario, appName, clientId, hasClientSecret, hasApiKey, redirectUri, issuer } = opts;
  const cfg = SCENARIOS[scenario];

  let prompt = `# Auth Integration Instructions for "${appName}"

You are integrating an application with an OAuth 2.0 / OpenID Connect identity provider called Aegis.

## Connection Details

| Setting | Value |
|---------|-------|
| OIDC Issuer | \`${issuer}\` |
| Discovery URL | \`${issuer}/.well-known/openid-configuration\` |
| Client ID | \`${clientId}\` |`;

  if (hasClientSecret) {
    prompt += `\n| Client Secret | read from the \`AUTH_CLIENT_SECRET\` environment variable (never hardcode it) |`;
  }

  if (hasApiKey) {
    prompt += `\n| API Key | read from the \`AUTH_API_KEY\` environment variable (never hardcode it) |`;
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

  if (hasApiKey) {
    prompt += `
| Verify Token (API, scope \`token:verify\`) | \`${issuer}/api/v1/verify-token\` |
| User Lookup (API, scope \`user:read\`) | \`${issuer}/api/v1/users/:identifier\` |`;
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

{ "token": "{USER_ACCESS_TOKEN}", "clientId": "${clientId}" }
\`\`\`

The generated API key carries only \`user:read\` and \`token:verify\`. Emails, roles, batch lookups and
client listings need the additional scopes \`user:read:email\`, \`user:read:roles\`, \`user:batch\`, \`client:read\`.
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
AUTH_CLIENT_ID=${clientId}${hasClientSecret ? '\nAUTH_CLIENT_SECRET=<set locally - do not paste the real value into this conversation>' : ''}${hasApiKey ? '\nAUTH_API_KEY=<set locally - do not paste the real value into this conversation>' : ''}
AUTH_REDIRECT_URI=${redirectUri}
\`\`\`

Use these exact non-secret values. The client has already been created and configured on the auth server.
Secrets live only in the developer's local environment: read them from the environment variables above,
never ask for them, and never write them into source files, logs, or commits.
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
  const [confirmReset, setConfirmReset] = useState(false);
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
          scopes: QUICKSTART_API_KEY_SCOPES,
          expiresInDays: QUICKSTART_API_KEY_TTL_DAYS,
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
        hasClientSecret: Boolean(creds.clientSecret),
        hasApiKey: Boolean(creds.apiKey),
        redirectUri: redirectUri || cfg.defaultRedirect,
        issuer: getIssuerUrl(),
      });
      setGeneratedPrompt(prompt);
      setStep('result');
    },
  });

  const copyToClipboard = async (text: string, type: 'prompt' | 'env') => {
    const ok = await copyText(text);
    if (!ok) {
      toast.error('Could not copy', { description: 'Select the text and copy it manually.' });
      return;
    }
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

  const stepIndex = step === 'choose' ? 0 : step === 'configure' ? 1 : 2;
  const stepLabels = ['Choose a type', 'Configure', 'Credentials and prompt'];

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Quickstart"
        description="Create an OAuth client and get a secret-free integration prompt for AI coding assistants"
      />

      <ol className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs" aria-label="Quickstart progress">
        {stepLabels.map((label, index) => {
          const done = index < stepIndex;
          const current = index === stepIndex;
          return (
            <li key={label} className="flex items-center gap-2" aria-current={current ? 'step' : undefined}>
              <span
                className={cn(
                  'tabular flex h-5 w-5 items-center justify-center rounded-full border text-2xs font-medium',
                  current
                    ? 'border-accent bg-accent text-accent-fg'
                    : done
                      ? 'border-accent-border bg-accent-muted text-accent-text'
                      : 'border-border text-fg-subtle'
                )}
                aria-hidden="true"
              >
                {done ? <Check className="h-3 w-3" strokeWidth={3} /> : index + 1}
              </span>
              <span className={current ? 'font-medium text-fg' : 'text-fg-muted'}>
                <span className="sr-only">
                  Step {index + 1}{done ? ', completed' : ''}:{' '}
                </span>
                {label}
              </span>
              {index < stepLabels.length - 1 && <span className="ml-1 h-px w-6 bg-border" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      {step === 'choose' && (
        <div className="space-y-4">
          <p className="max-w-prose text-sm text-fg-muted">
            Choose your application type. This will create an OAuth client with the correct settings
            and generate an integration prompt for AI coding assistants. The prompt contains no secrets:
            credentials stay in your local environment file.
          </p>
          <ul className="grid grid-cols-1 gap-3">
            {(Object.entries(SCENARIOS) as [Scenario, ScenarioConfig][]).map(([key, cfg]) => (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => {
                    setScenario(key);
                    setRedirectUri(cfg.defaultRedirect);
                    setStep('configure');
                  }}
                  className={cn(
                    'group flex w-full items-start gap-4 rounded-lg border p-4 text-left transition-colors duration-normal',
                    'hover:border-accent-border hover:bg-bg-elevated',
                    scenario === key ? 'border-accent-border bg-bg-elevated' : 'border-border bg-bg-surface'
                  )}
                >
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border-muted bg-bg-subtle text-fg-muted group-hover:text-accent-text"
                    aria-hidden="true"
                  >
                    <cfg.icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-fg">{cfg.label}</span>
                    <span className="mt-0.5 block text-sm text-fg-muted">{cfg.description}</span>
                    <span className="mt-2.5 flex flex-wrap gap-1.5">
                      {cfg.grantTypes.map((gt) => (
                        <Badge key={gt} variant="muted">
                          {gt === 'authorization_code' ? 'Auth Code' :
                           gt === 'client_credentials' ? 'Client Creds' :
                           gt === 'refresh_token' ? 'Refresh' :
                           gt.includes('device_code') ? 'Device Code' :
                           gt.includes('ciba') ? 'CIBA' : gt}
                        </Badge>
                      ))}
                      {cfg.requirePkce && <Badge variant="default">PKCE</Badge>}
                      {cfg.tokenEndpointAuthMethod === 'none' && <Badge variant="muted">Public Client</Badge>}
                    </span>
                  </span>
                  <ChevronRight
                    className="mt-1 h-4 w-4 shrink-0 text-fg-subtle transition-transform duration-normal group-hover:translate-x-0.5 group-hover:text-fg"
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 'configure' && scenario && (
        <div className="space-y-4">
          <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={() => setStep('choose')} className="-ml-2">
            Back
          </Button>

          <Card>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
            >
              <CardHeader className="flex items-start gap-3">
                {(() => {
                  const Icon = SCENARIOS[scenario].icon;
                  return (
                    <IconTile className="h-10 w-10 border-accent-border bg-accent-muted text-accent-text">
                      <Icon />
                    </IconTile>
                  );
                })()}
                <div>
                  <CardTitle>{SCENARIOS[scenario].label}</CardTitle>
                  <CardDescription>{SCENARIOS[scenario].description}</CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <Input
                  label="Application name"
                  optional
                  value={appName}
                  onChange={(e) => setAppName(e.target.value)}
                  placeholder={`My ${SCENARIOS[scenario].label}`}
                  hint={`Defaults to "${SCENARIOS[scenario].label} Client" when left empty.`}
                  autoComplete="off"
                />
                <Input
                  label="Redirect URI"
                  value={redirectUri}
                  onChange={(e) => setRedirectUri(e.target.value)}
                  placeholder={SCENARIOS[scenario].defaultRedirect}
                  className="font-mono text-xs"
                  hint="Where users return after authentication. Use your local dev URL for now."
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  inputMode="url"
                />

                <div className="rounded-md border border-border-muted bg-bg-subtle p-3.5">
                  <p className="text-xs font-medium text-fg">This will create:</p>
                  <ul className="mt-2 space-y-1.5 text-xs text-fg-muted">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-accent-text" aria-hidden="true" />
                      <span className="min-w-0 break-words">
                        OAuth client ({SCENARIOS[scenario].grantTypes.join(', ')})
                      </span>
                    </li>
                    {SCENARIOS[scenario].needsApiKey && (
                      <li className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3 w-3 shrink-0 text-accent-text" aria-hidden="true" />
                        <span>
                          API key limited to {QUICKSTART_API_KEY_SCOPES.join(' + ')}, expiring in {QUICKSTART_API_KEY_TTL_DAYS} days
                        </span>
                      </li>
                    )}
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-accent-text" aria-hidden="true" />
                      <span>Integration prompt (no secrets) and a local .env block</span>
                    </li>
                  </ul>
                </div>

                {createMutation.isError && (
                  <Alert variant="error" title="Failed to create resources.">
                    {getErrorMessage(createMutation.error, (createMutation.error as Error)?.message || 'Try again.')}
                  </Alert>
                )}

                <Button type="submit" size="lg" icon={<Wand2 />} isLoading={createMutation.isPending} className="w-full">
                  Generate client and prompt
                </Button>
              </CardContent>
            </form>
          </Card>
        </div>
      )}

      {step === 'result' && credentials && (
        <div className="space-y-6">
          <Button
            variant="ghost"
            size="sm"
            icon={<ArrowLeft />}
            onClick={() => setConfirmReset(true)}
            className="-ml-2"
          >
            Start over
          </Button>

          <Card>
            <CardHeader>
              <CardTitle>Credentials</CardTitle>
              <CardDescription>The client has been created and is ready to use.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <CopyField label="Client ID" value={credentials.clientId} copyLabel="client ID" />
              {(credentials.clientSecret || credentials.apiKey) && (
                <SecretPanel
                  title="Shown once"
                  message="Save these now. The client secret and API key won't be shown again."
                >
                  {credentials.clientSecret && (
                    <CopyField label="Client secret" value={credentials.clientSecret} copyLabel="client secret" />
                  )}
                  {credentials.apiKey && (
                    <CopyField label="API key" value={credentials.apiKey} copyLabel="API key" />
                  )}
                </SecretPanel>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle>
                  <code className="font-mono text-sm">.env</code>
                </CardTitle>
                <CardDescription>For your project's local environment file.</CardDescription>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={copiedEnv ? <Check className="text-success" /> : <Copy />}
                onClick={() => copyToClipboard(envBlock, 'env')}
              >
                <span aria-live="polite">{copiedEnv ? 'Copied' : 'Copy'}</span>
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              <Alert variant="warning" title="Contains live secrets.">
                Paste into your project's local environment file only, never into
                an AI assistant, chat, ticket, or commit.
              </Alert>
              <pre className="code-well scrollbar-thin overflow-x-auto whitespace-pre p-3.5" tabIndex={0} aria-label=".env contents">
                {envBlock}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <CardTitle>AI prompt</CardTitle>
                <CardDescription>
                  Safe to share with an AI assistant: it references secrets by environment variable name
                  and contains none of the values above.
                </CardDescription>
              </div>
              <Button
                variant="secondary"
                size="sm"
                icon={copiedPrompt ? <Check className="text-success" /> : <Copy />}
                onClick={() => copyToClipboard(generatedPrompt, 'prompt')}
              >
                <span aria-live="polite">{copiedPrompt ? 'Copied' : 'Copy prompt'}</span>
              </Button>
            </CardHeader>
            <CardContent>
              <pre
                className="code-well scrollbar-thin max-h-96 overflow-auto whitespace-pre-wrap break-words p-4"
                tabIndex={0}
                aria-label="Integration prompt"
              >
                {generatedPrompt}
              </pre>
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          reset();
        }}
        title="Start over?"
        description="The client secret and API key on this page will not be shown again. Make sure you have stored them. The client you created is kept."
        confirmLabel="Start over"
      />
    </div>
  );
}
