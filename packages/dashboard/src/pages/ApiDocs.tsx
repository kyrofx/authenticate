import { Link } from 'react-router-dom';
import { Panel, PanelHead, PanelTitle, PanelBody, Badge, CopyButton, PageHeader } from '@/components/ui';

function CodeBlock({ children, label }: { children: string; label: string }) {
  return (
    <div className="relative">
      <pre className="code-block overflow-x-auto whitespace-pre pr-12" tabIndex={0} aria-label={label}>
        {children}
      </pre>
      <span className="absolute right-1 top-1">
        <CopyButton value={children} label={label.toLowerCase()} />
      </span>
    </div>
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
    <Panel id={anchor} className="scroll-mt-6">
      <PanelHead>
        <h3 className="flex min-w-0 flex-wrap items-center gap-2 font-normal">
          <Badge>{method}</Badge>
          <code className="type-code break-all">{path}</code>
        </h3>
        <span className="flex items-center gap-2">
          <span className="type-label">Required scope</span>
          <code className="chip">{scope}</code>
        </span>
      </PanelHead>
      <PanelBody className="grid gap-4">
        <p className="max-w-measure">{description}</p>
        <div className="grid gap-1">
          <p className="type-label">Example request</p>
          <CodeBlock label="Example request">{`curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  ${window.location.origin}${path}`}</CodeBlock>
        </div>
        <div className="grid gap-1">
          <p className="type-label">Example response</p>
          <CodeBlock label="Example response">{exampleResponse}</CodeBlock>
        </div>
      </PanelBody>
    </Panel>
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
    <div className="space-y-6">
      <PageHeader title="API documentation" />

      <Panel>
        <PanelHead>
          <PanelTitle>Authentication</PanelTitle>
        </PanelHead>
        <PanelBody className="grid gap-4">
          <p className="max-w-measure">
            All API requests require a Bearer token. Create an API key from the{' '}
            <Link to="/dashboard/api-keys" className="type-link">
              API keys page
            </Link>{' '}
            and include it in the Authorization header.
          </p>
          <CodeBlock label="Example request">{`curl -H "Authorization: Bearer ak_xxxxxxxxxxxx" \\\n  ${window.location.origin}/api/v1/users/<user-id>`}</CodeBlock>
          <p className="max-w-measure text-text-muted">
            Each API key has scopes that control which endpoints it can access. If a key is missing the required scope, the request will return <code className="chip">403 Forbidden</code>.
          </p>
        </PanelBody>
      </Panel>

      <Panel>
        <PanelHead>
          <PanelTitle>Endpoints</PanelTitle>
          <span className="type-data text-text-muted">{ENDPOINT_INDEX.length}</span>
        </PanelHead>
        <nav aria-label="Endpoints">
          <ul>
            {ENDPOINT_INDEX.map((endpoint) => (
              <li key={`${endpoint.method} ${endpoint.path}`} className="border-b last:border-b-0">
                <a
                  href={`#${endpointAnchor(endpoint.method, endpoint.path)}`}
                  className="flex h-row items-center gap-3 px-4 hover:bg-bg-hover"
                >
                  <span className="type-label w-12">{endpoint.method}</span>
                  <code className="type-code truncate underline underline-offset-4">{endpoint.path}</code>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </Panel>

      <div className="space-y-6">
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
