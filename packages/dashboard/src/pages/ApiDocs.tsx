import { Link } from 'react-router-dom';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
  CopyButton,
  PageHeader,
} from '@/components/ui';

function CodeBlock({ children, label }: { children: string; label: string }) {
  return (
    <div className="code-well relative">
      <pre className="scrollbar-thin overflow-x-auto whitespace-pre p-3.5 pr-12" tabIndex={0} aria-label={label}>
        {children}
      </pre>
      <CopyButton value={children} label={label.toLowerCase()} className="absolute right-1.5 top-1.5" />
    </div>
  );
}

function MethodBadge({ method }: { method: string }) {
  const variant = method === 'GET' ? 'success' : 'warning';
  return (
    <Badge variant={variant} className="font-mono">
      {method}
    </Badge>
  );
}

interface EndpointProps {
  method: string;
  path: string;
  scope: string;
  description: string;
  exampleResponse: string;
}

function endpointAnchor(method: string, path: string) {
  return `${method}-${path}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '');
}

function Endpoint({ method, path, scope, description, exampleResponse }: EndpointProps) {
  const anchor = endpointAnchor(method, path);

  return (
    <Card id={anchor} className="scroll-mt-6">
      <CardHeader>
        <h3 className="flex flex-wrap items-center gap-2.5 font-sans tracking-normal">
          <MethodBadge method={method} />
          <code className="break-all font-mono text-sm text-fg">{path}</code>
        </h3>
        <CardDescription className="mt-3">{description}</CardDescription>
        <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          Required scope:
          <Badge variant="muted" className="font-mono">{scope}</Badge>
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-subtle">Example request</p>
          <CodeBlock label="Example request">{`curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  ${window.location.origin}${path}`}</CodeBlock>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-subtle">Example response</p>
          <CodeBlock label="Example response">{exampleResponse}</CodeBlock>
        </div>
      </CardContent>
    </Card>
  );
}

const ENDPOINT_INDEX: Array<{ method: string; path: string }> = [
  { method: 'GET', path: '/api/v1/users/:identifier' },
  { method: 'GET', path: '/api/v1/users/:id/roles' },
  { method: 'POST', path: '/api/v1/users/batch' },
  { method: 'GET', path: '/api/v1/users/:id/exists' },
  { method: 'POST', path: '/api/v1/verify-token' },
  { method: 'GET', path: '/api/v1/clients' },
  { method: 'GET', path: '/api/v1/clients/:client_id' },
];

export function ApiDocsPage() {
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="API documentation" description="Reference for the Aegis public API" />

      <Card>
        <CardHeader>
          <CardTitle>Authentication</CardTitle>
          <CardDescription>
            All API requests require a Bearer token. Create an API key from the{' '}
            <Link to="/dashboard/api-keys" className="font-medium text-accent-text underline-offset-2 hover:underline">
              API Keys page
            </Link>{' '}
            and include it in the Authorization header.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CodeBlock label="Example request">{`curl -H "Authorization: Bearer aegis_xxxxxxxxxxxx" \\\n  ${window.location.origin}/api/v1/users/me`}</CodeBlock>
          <p className="mt-3 max-w-prose text-sm text-fg-muted">
            Each API key has scopes that control which endpoints it can access. If a key is missing the required scope, the request will return <code className="code-inline">403 Forbidden</code>.
          </p>
        </CardContent>
      </Card>

      <nav aria-label="Endpoints" className="rounded-lg border border-border bg-bg-surface p-4 sm:p-5">
        <h2 className="font-sans text-base font-medium tracking-normal text-fg">Endpoints</h2>
        <ul className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {ENDPOINT_INDEX.map((endpoint) => (
            <li key={`${endpoint.method} ${endpoint.path}`}>
              <a
                href={`#${endpointAnchor(endpoint.method, endpoint.path)}`}
                className="group flex items-center gap-2 rounded-sm py-0.5 text-xs"
              >
                <span className="w-9 shrink-0 font-mono text-fg-subtle">{endpoint.method}</span>
                <code className="truncate font-mono text-fg-muted underline-offset-2 group-hover:text-fg group-hover:underline">
                  {endpoint.path}
                </code>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-4">
        <Endpoint
          method="GET"
          path="/api/v1/users/:identifier"
          scope="user:read"
          description="Get a user by ID or username. Disabled users return 404. The base scope returns the basic profile only: email, email_verified and phone are included (and lookup by email is allowed) only with user:read:email, and roles only with user:read:roles."
          exampleResponse={JSON.stringify({
            id: "usr_abc123",
            username: "johndoe",
            display_name: "John Doe",
            avatar_url: null,
            created_at: 1700000000,
          }, null, 2)}
        />

        <Endpoint
          method="GET"
          path="/api/v1/users/:id/roles"
          scope="user:read:roles"
          description="Get the roles assigned to a user."
          exampleResponse={JSON.stringify({
            roles: ["admin", "editor"],
          }, null, 2)}
        />

        <Endpoint
          method="POST"
          path="/api/v1/users/batch"
          scope="user:batch"
          description="Get multiple users by their IDs. Send a JSON body with an array of IDs (max 100). Email and role fields follow the same scope rules as the single-user lookup."
          exampleResponse={JSON.stringify({
            users: [
              {
                id: "usr_abc123",
                username: "johndoe",
                display_name: "John Doe",
              },
            ],
          }, null, 2)}
        />

        <Endpoint
          method="GET"
          path="/api/v1/users/:id/exists"
          scope="user:read"
          description="Check if a user exists by their ID. Returns a boolean."
          exampleResponse={JSON.stringify({
            exists: true,
          }, null, 2)}
        />

        <Endpoint
          method="POST"
          path="/api/v1/verify-token"
          scope="token:verify"
          description="Verify an Aegis-issued access token. Send a JSON body with the token and, ideally, the clientId you expect it to have been issued to (and audience if you use a custom resource). ID tokens, tokens for another audience or client, and tokens whose user, client, or grant has been disabled or revoked all return { active: false }."
          exampleResponse={JSON.stringify({
            active: true,
            token_type: "access_token",
            sub: "usr_abc123",
            client_id: "client_xyz",
            scope: "openid profile email",
            exp: 1700003600,
            iat: 1700000000,
            iss: "https://auth.example.com",
            aud: "https://auth.example.com",
          }, null, 2)}
        />

        <Endpoint
          method="GET"
          path="/api/v1/clients"
          scope="client:read"
          description="List all OAuth clients. Supports pagination with limit (1-100) and offset query params and an optional search filter."
          exampleResponse={JSON.stringify({
            clients: [
              {
                id: "clt_abc123",
                client_id: "my-app",
                name: "My App",
                description: "An example application",
                logo_uri: null,
                redirect_uris: ["https://app.example.com/callback"],
                post_logout_redirect_uris: ["https://app.example.com"],
                grant_types: ["authorization_code", "refresh_token"],
                scope: "openid profile email",
                require_pkce: true,
                is_first_party: false,
                is_disabled: false,
                created_at: 1700000000,
              },
            ],
            total: 1,
            limit: 20,
            offset: 0,
          }, null, 2)}
        />

        <Endpoint
          method="GET"
          path="/api/v1/clients/:client_id"
          scope="client:read"
          description="Get public details of an OAuth client/application by its client_id."
          exampleResponse={JSON.stringify({
            id: "clt_abc123",
            client_id: "my-app",
            name: "My App",
            description: "An example application",
            logo_uri: null,
            redirect_uris: ["https://app.example.com/callback"],
            post_logout_redirect_uris: ["https://app.example.com"],
            grant_types: ["authorization_code", "refresh_token"],
            scope: "openid profile email",
            require_pkce: true,
            is_first_party: false,
            is_disabled: false,
            created_at: 1700000000,
          }, null, 2)}
        />
      </div>
    </div>
  );
}
