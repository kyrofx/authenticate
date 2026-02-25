import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
} from '@/components/ui';

function CodeBlock({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    navigator.clipboard.writeText(children);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group">
      <pre className="bg-bg-subtle border border-border rounded-sm p-4 text-sm font-mono overflow-x-auto whitespace-pre">
        {children}
      </pre>
      <button
        onClick={copy}
        className="absolute top-2 right-2 p-1.5 rounded bg-bg-elevated border border-border opacity-0 group-hover:opacity-100 transition-opacity"
        title="Copy"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-success" />
        ) : (
          <Copy className="h-3.5 w-3.5 text-fg-muted" />
        )}
      </button>
    </div>
  );
}

function MethodBadge({ method }: { method: string }) {
  const variant = method === 'GET' ? 'success' : 'warning';
  return <Badge variant={variant}>{method}</Badge>;
}

interface EndpointProps {
  method: string;
  path: string;
  scope: string;
  description: string;
  exampleResponse: string;
}

function Endpoint({ method, path, scope, description, exampleResponse }: EndpointProps) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <MethodBadge method={method} />
          <code className="text-sm font-mono">{path}</code>
        </div>
        <CardDescription>{description}</CardDescription>
        <div className="pt-1">
          <span className="text-xs text-fg-muted">Required scope: </span>
          <Badge variant="muted" className="text-xs">{scope}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xs font-medium text-fg-muted uppercase tracking-wide">Example Request</p>
        <CodeBlock>{`curl -H "Authorization: Bearer YOUR_API_KEY" \\\n  ${window.location.origin}${path}`}</CodeBlock>
        <p className="text-xs font-medium text-fg-muted uppercase tracking-wide">Example Response</p>
        <CodeBlock>{exampleResponse}</CodeBlock>
      </CardContent>
    </Card>
  );
}

export function ApiDocsPage() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-serif">API Documentation</h1>
        <p className="text-fg-muted mt-1">Reference for the Aegis public API</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Authentication</CardTitle>
          <CardDescription>
            All API requests require a Bearer token. Create an API key from the API Keys page and include it in the Authorization header.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CodeBlock>{`curl -H "Authorization: Bearer aegis_xxxxxxxxxxxx" \\\n  ${window.location.origin}/api/v1/users/me`}</CodeBlock>
          <p className="text-sm text-fg-muted mt-3">
            Each API key has scopes that control which endpoints it can access. If a key is missing the required scope, the request will return <code className="bg-bg-subtle px-1.5 py-0.5 rounded text-xs">403 Forbidden</code>.
          </p>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h2 className="text-xl font-serif">Endpoints</h2>

        <Endpoint
          method="GET"
          path="/api/v1/users/:identifier"
          scope="user:read"
          description="Get a user by ID, email, or username. Disabled users return 404."
          exampleResponse={JSON.stringify({
            id: "usr_abc123",
            email: "user@example.com",
            username: "johndoe",
            display_name: "John Doe",
            avatar_uri: null,
            email_verified: true,
            created_at: 1700000000,
          }, null, 2)}
        />

        <Endpoint
          method="GET"
          path="/api/v1/users/:id/roles"
          scope="user:read"
          description="Get the roles assigned to a user."
          exampleResponse={JSON.stringify({
            roles: ["admin", "editor"],
          }, null, 2)}
        />

        <Endpoint
          method="POST"
          path="/api/v1/users/batch"
          scope="user:read"
          description="Get multiple users by their IDs. Send a JSON body with an array of IDs (max 100)."
          exampleResponse={JSON.stringify({
            users: [
              {
                id: "usr_abc123",
                email: "user@example.com",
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
          description="Verify an OAuth access token and return decoded claims. Send a JSON body with the token."
          exampleResponse={JSON.stringify({
            active: true,
            sub: "usr_abc123",
            email: "user@example.com",
            email_verified: true,
            exp: 1700003600,
            iat: 1700000000,
            iss: "https://auth.example.com",
            aud: "client_xyz",
          }, null, 2)}
        />

        <Endpoint
          method="GET"
          path="/api/v1/clients"
          scope="client:read"
          description="List all OAuth clients. Supports pagination with limit/offset query params and optional search filter."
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
