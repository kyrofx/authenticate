import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Copy, RefreshCw, Trash2, Check } from 'lucide-react';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  Badge,
  Modal,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import type { OAuthClient } from '@/types';

export function ClientsPage() {
  const queryClient = useQueryClient();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showSecretModal, setShowSecretModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedClient, setSelectedClient] = useState<OAuthClient | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newClient, setNewClient] = useState({
    name: '',
    description: '',
    redirectUris: [''],
    scope: 'openid profile email',
    requirePkce: true,
    isFirstParty: false,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['clients'],
    queryFn: () => api.admin.clients.list({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof newClient) =>
      api.admin.clients.create({
        ...data,
        redirectUris: data.redirectUris.filter((uri) => uri.trim()),
      }),
    onSuccess: (client) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setShowCreateModal(false);
      setSelectedClient(client);
      setNewSecret(client.clientSecret || '');
      setShowSecretModal(true);
      setNewClient({
        name: '',
        description: '',
        redirectUris: [''],
        scope: 'openid profile email',
        requirePkce: true,
        isFirstParty: false,
      });
    },
  });

  const rotateMutation = useMutation({
    mutationFn: (id: string) => api.admin.clients.rotateSecret(id),
    onSuccess: (client) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setSelectedClient(client);
      setNewSecret(client.clientSecret || '');
      setShowSecretModal(true);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.clients.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setShowDeleteModal(false);
      setSelectedClient(null);
    },
  });

  const _toggleMutation = useMutation({
    mutationFn: ({ id, isDisabled }: { id: string; isDisabled: boolean }) =>
      api.admin.clients.update(id, { isDisabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
    },
  });

  const copyToClipboard = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const clients = data?.clients || [];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-serif">OAuth Clients</h1>
          <p className="text-fg-muted mt-1">{clients.length} registered applications</p>
        </div>
        <Button onClick={() => setShowCreateModal(true)}>
          <Plus className="h-4 w-4 mr-2" />
          New Client
        </Button>
      </div>

      {isLoading ? (
        <div className="text-center py-12 text-fg-muted">Loading...</div>
      ) : clients.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-fg-muted">No OAuth clients registered yet</p>
          <Button className="mt-4" onClick={() => setShowCreateModal(true)}>
            Create your first client
          </Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {clients.map((client) => (
            <Card key={client.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {client.logo_uri ? (
                      <img
                        src={client.logo_uri}
                        alt={client.name}
                        className="w-10 h-10 rounded-sm"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-sm bg-accent-muted flex items-center justify-center text-accent font-medium">
                        {client.name[0].toUpperCase()}
                      </div>
                    )}
                    <div>
                      <CardTitle className="text-base">{client.name}</CardTitle>
                      {client.is_first_party && (
                        <Badge variant="default" className="mt-1">First Party</Badge>
                      )}
                    </div>
                  </div>
                  {client.is_disabled && (
                    <Badge variant="error">Disabled</Badge>
                  )}
                </div>
                {client.description && (
                  <CardDescription>{client.description}</CardDescription>
                )}
              </CardHeader>
              <CardContent className="flex-1">
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-fg-muted text-xs uppercase tracking-wide mb-1">Client ID</p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 truncate font-mono text-xs bg-bg-subtle px-2 py-1 rounded">
                        {client.client_id}
                      </code>
                      <button
                        onClick={() => copyToClipboard(client.client_id, client.id)}
                        className="p-1 hover:bg-bg-subtle rounded"
                      >
                        {copiedId === client.id ? (
                          <Check className="h-4 w-4 text-success" />
                        ) : (
                          <Copy className="h-4 w-4 text-fg-muted" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-fg-muted text-xs uppercase tracking-wide mb-1">Redirect URIs</p>
                    <div className="space-y-1">
                      {client.redirect_uris.map((uri, i) => (
                        <code key={i} className="block truncate font-mono text-xs bg-bg-subtle px-2 py-1 rounded">
                          {uri}
                        </code>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-fg-muted text-xs uppercase tracking-wide mb-1">Scopes</p>
                    <div className="flex flex-wrap gap-1">
                      {client.scope.split(' ').map((scope) => (
                        <Badge key={scope} variant="muted">{scope}</Badge>
                      ))}
                    </div>
                  </div>
                </div>
              </CardContent>
              <CardFooter className="border-t border-border-muted pt-4 justify-between">
                <span className="text-xs text-fg-subtle">
                  Created {formatDate(client.created_at)}
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => {
                      setSelectedClient(client);
                      rotateMutation.mutate(client.id);
                    }}
                    className="p-1.5 hover:bg-bg-subtle rounded text-fg-muted hover:text-fg"
                    title="Rotate Secret"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => {
                      setSelectedClient(client);
                      setShowDeleteModal(true);
                    }}
                    className="p-1.5 hover:bg-bg-subtle rounded text-fg-muted hover:text-error"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create OAuth Client"
        description="Register a new application"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newClient);
          }}
          className="space-y-4"
        >
          <Input
            label="Name"
            value={newClient.name}
            onChange={(e) => setNewClient((c) => ({ ...c, name: e.target.value }))}
            required
          />
          <Input
            label="Description"
            value={newClient.description}
            onChange={(e) => setNewClient((c) => ({ ...c, description: e.target.value }))}
          />
          <div className="space-y-2">
            <label className="block text-sm text-fg-muted">Redirect URIs</label>
            {newClient.redirectUris.map((uri, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  value={uri}
                  onChange={(e) => {
                    const newUris = [...newClient.redirectUris];
                    newUris[i] = e.target.value;
                    setNewClient((c) => ({ ...c, redirectUris: newUris }));
                  }}
                  placeholder="https://example.com/callback"
                />
                {newClient.redirectUris.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      const newUris = newClient.redirectUris.filter((_, j) => j !== i);
                      setNewClient((c) => ({ ...c, redirectUris: newUris }));
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            ))}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setNewClient((c) => ({ ...c, redirectUris: [...c.redirectUris, ''] }))
              }
            >
              Add URI
            </Button>
          </div>
          <Input
            label="Scopes"
            value={newClient.scope}
            onChange={(e) => setNewClient((c) => ({ ...c, scope: e.target.value }))}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={newClient.requirePkce}
              onChange={(e) => setNewClient((c) => ({ ...c, requirePkce: e.target.checked }))}
            />
            <span className="text-sm">Require PKCE</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={newClient.isFirstParty}
              onChange={(e) => setNewClient((c) => ({ ...c, isFirstParty: e.target.checked }))}
            />
            <span className="text-sm">First-party application (skip consent)</span>
          </label>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowCreateModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Create Client
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showSecretModal}
        onClose={() => {
          setShowSecretModal(false);
          setNewSecret('');
        }}
        title="Client Secret"
        description="Copy this secret now. You won't be able to see it again."
      >
        <div className="space-y-4">
          <div className="bg-bg-subtle border border-border rounded p-4">
            <p className="text-xs text-fg-muted uppercase tracking-wide mb-2">Client Secret</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 font-mono text-sm break-all">{newSecret}</code>
              <button
                onClick={() => copyToClipboard(newSecret, 'secret')}
                className="p-2 hover:bg-bg-elevated rounded"
              >
                {copiedId === 'secret' ? (
                  <Check className="h-4 w-4 text-success" />
                ) : (
                  <Copy className="h-4 w-4 text-fg-muted" />
                )}
              </button>
            </div>
          </div>
          <Button
            className="w-full"
            onClick={() => {
              setShowSecretModal(false);
              setNewSecret('');
            }}
          >
            Done
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete Client"
        description={`Are you sure you want to delete ${selectedClient?.name}? This will invalidate all tokens.`}
      >
        <div className="flex justify-end gap-2 pt-4">
          <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => selectedClient && deleteMutation.mutate(selectedClient.id)}
            isLoading={deleteMutation.isPending}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
