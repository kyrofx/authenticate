import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Copy, RefreshCw, Trash2, Check, Settings, Upload, X } from 'lucide-react';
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
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [selectedClient, setSelectedClient] = useState<OAuthClient | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [newClient, setNewClient] = useState({
    name: '',
    description: '',
    redirectUris: [''],
    scope: 'openid profile email',
    requirePkce: true,
    isFirstParty: false,
    applicationType: 'web' as 'web' | 'native',
  });
  const [clientSettings, setClientSettings] = useState({
    name: '',
    description: '',
    redirectUrisText: '',
    postLogoutRedirectUrisText: '',
    scope: 'openid profile email',
    requirePkce: true,
    isFirstParty: false,
    isDisabled: false,
    applicationType: 'web' as 'web' | 'native',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['clients'],
    queryFn: () => api.admin.clients.list({ limit: 100 }),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users-for-client-auth'],
    queryFn: () => api.admin.users.list({ limit: 100 }),
    enabled: showSettingsModal,
  });

  const { data: authData, isLoading: authLoading, refetch: refetchAuthorizations } = useQuery({
    queryKey: ['client-authorizations', selectedClient?.id],
    queryFn: () => api.admin.clients.listAuthorizations(selectedClient!.id),
    enabled: showSettingsModal && Boolean(selectedClient),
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
        applicationType: 'web',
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

  const updateClientSettingsMutation = useMutation({
    mutationFn: () => {
      if (!selectedClient) throw new Error('No client selected');
      return api.admin.clients.update(selectedClient.id, {
        name: clientSettings.name,
        description: clientSettings.description,
        redirectUris: clientSettings.redirectUrisText
          .split('\n')
          .map((uri) => uri.trim())
          .filter(Boolean),
        postLogoutRedirectUris: clientSettings.postLogoutRedirectUrisText
          .split('\n')
          .map((uri) => uri.trim())
          .filter(Boolean),
        scope: clientSettings.scope,
        requirePkce: clientSettings.requirePkce,
        isFirstParty: clientSettings.isFirstParty,
        isDisabled: clientSettings.isDisabled,
        applicationType: clientSettings.applicationType,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
    },
  });

  const authorizeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.authorizeUser(clientId, userId),
    onSuccess: () => {
      refetchAuthorizations();
    },
  });

  const revokeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.revokeUser(clientId, userId),
    onSuccess: () => {
      refetchAuthorizations();
    },
  });

  const uploadBackgroundMutation = useMutation({
    mutationFn: ({ clientId, file }: { clientId: string; file: File }) =>
      api.admin.clients.uploadBackground(clientId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
    },
  });

  const removeBackgroundMutation = useMutation({
    mutationFn: (clientId: string) => api.admin.clients.removeBackground(clientId),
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
  const users = usersData?.users || [];
  const authorizedUserIds = new Set((authData?.users || []).map((u) => u.id));
  const filteredUsers = users.filter((user) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      user.email.toLowerCase().includes(q) ||
      (user.display_name || '').toLowerCase().includes(q) ||
      (user.username || '').toLowerCase().includes(q)
    );
  });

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
                      <div className="flex gap-1 mt-1">
                        {client.is_first_party && (
                          <Badge variant="default">First Party</Badge>
                        )}
                        {client.application_type === 'native' && (
                          <Badge variant="muted">Native</Badge>
                        )}
                      </div>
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
                      setClientSettings({
                        name: client.name,
                        description: client.description || '',
                        redirectUrisText: client.redirect_uris.join('\n'),
                        postLogoutRedirectUrisText: (client.post_logout_redirect_uris || []).join('\n'),
                        scope: client.scope,
                        requirePkce: client.require_pkce,
                        isFirstParty: client.is_first_party,
                        isDisabled: client.is_disabled,
                        applicationType: (client.application_type || 'web') as 'web' | 'native',
                      });
                      setUserSearch('');
                      setShowSettingsModal(true);
                    }}
                    className="p-1.5 hover:bg-bg-subtle rounded text-fg-muted hover:text-fg"
                    title="Client Settings"
                  >
                    <Settings className="h-4 w-4" />
                  </button>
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
          <div>
            <label className="block text-sm text-fg-muted mb-2">Application Type</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="newClientAppType"
                  value="web"
                  checked={newClient.applicationType === 'web'}
                  onChange={() => setNewClient((c) => ({ ...c, applicationType: 'web' }))}
                />
                <span className="text-sm">Web</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="newClientAppType"
                  value="native"
                  checked={newClient.applicationType === 'native'}
                  onChange={() => setNewClient((c) => ({ ...c, applicationType: 'native' }))}
                />
                <span className="text-sm">Native (iOS, Android, desktop)</span>
              </label>
            </div>
            <p className="text-xs text-fg-subtle mt-1">
              Native apps can use custom URI schemes (e.g. com.example.app://callback)
            </p>
          </div>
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
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        title={`Client Settings${selectedClient ? `: ${selectedClient.name}` : ''}`}
        description="Update client configuration and control which non-admin users are allowed to use this application."
      >
        <div className="space-y-5">
          <div className="space-y-3">
            <Input
              label="Name"
              value={clientSettings.name}
              onChange={(e) => setClientSettings((s) => ({ ...s, name: e.target.value }))}
            />
            <Input
              label="Description"
              value={clientSettings.description}
              onChange={(e) => setClientSettings((s) => ({ ...s, description: e.target.value }))}
            />
            <div>
              <label className="block text-sm text-fg-muted mb-2">Redirect URIs (one per line)</label>
              <textarea
                className="w-full min-h-24 bg-bg-base border border-border-default rounded px-3 py-2 text-sm"
                value={clientSettings.redirectUrisText}
                onChange={(e) =>
                  setClientSettings((s) => ({ ...s, redirectUrisText: e.target.value }))
                }
              />
            </div>
            <div>
              <label className="block text-sm text-fg-muted mb-2">Post-Logout Redirect URIs (one per line)</label>
              <textarea
                className="w-full min-h-16 bg-bg-base border border-border-default rounded px-3 py-2 text-sm"
                value={clientSettings.postLogoutRedirectUrisText}
                onChange={(e) =>
                  setClientSettings((s) => ({ ...s, postLogoutRedirectUrisText: e.target.value }))
                }
                placeholder="https://example.com"
              />
            </div>
            <Input
              label="Scopes"
              value={clientSettings.scope}
              onChange={(e) => setClientSettings((s) => ({ ...s, scope: e.target.value }))}
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={clientSettings.requirePkce}
                onChange={(e) =>
                  setClientSettings((s) => ({ ...s, requirePkce: e.target.checked }))
                }
              />
              <span className="text-sm">Require PKCE</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={clientSettings.isFirstParty}
                onChange={(e) =>
                  setClientSettings((s) => ({ ...s, isFirstParty: e.target.checked }))
                }
              />
              <span className="text-sm">First-party application (skip consent)</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={clientSettings.isDisabled}
                onChange={(e) =>
                  setClientSettings((s) => ({ ...s, isDisabled: e.target.checked }))
                }
              />
              <span className="text-sm">Disable this client</span>
            </label>
            <div>
              <label className="block text-sm text-fg-muted mb-2">Application Type</label>
              <div className="flex gap-4">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="settingsAppType"
                    value="web"
                    checked={clientSettings.applicationType === 'web'}
                    onChange={() => setClientSettings((s) => ({ ...s, applicationType: 'web' }))}
                  />
                  <span className="text-sm">Web</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="settingsAppType"
                    value="native"
                    checked={clientSettings.applicationType === 'native'}
                    onChange={() => setClientSettings((s) => ({ ...s, applicationType: 'native' }))}
                  />
                  <span className="text-sm">Native (iOS, Android, desktop)</span>
                </label>
              </div>
              <p className="text-xs text-fg-subtle mt-1">
                Native apps can use custom URI schemes (e.g. com.example.app://callback)
              </p>
            </div>
            <div className="flex justify-end">
              <Button
                onClick={() => updateClientSettingsMutation.mutate()}
                isLoading={updateClientSettingsMutation.isPending}
              >
                Save Client Settings
              </Button>
            </div>
          </div>

          <div className="border-t border-border-muted pt-4 space-y-3">
            <h3 className="text-sm font-medium">Login Background Image</h3>
            <p className="text-xs text-fg-muted">
              Upload a background image for this client's login page.
            </p>
            {selectedClient?.login_background_uri && (
              <div className="relative inline-block">
                <img
                  src={selectedClient.login_background_uri}
                  alt="Login background"
                  className="w-full max-h-32 object-cover rounded border border-border-default"
                />
                <button
                  onClick={() => selectedClient && removeBackgroundMutation.mutate(selectedClient.id)}
                  className="absolute top-1 right-1 p-1 bg-bg-base/80 rounded hover:bg-error/20"
                  title="Remove background"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <label className="flex items-center gap-2 cursor-pointer">
              <div className="flex items-center gap-2 px-3 py-2 bg-bg-subtle border border-border-default rounded text-sm hover:bg-bg-base transition-colors">
                <Upload className="h-4 w-4 text-fg-muted" />
                <span>{selectedClient?.login_background_uri ? 'Replace image' : 'Upload image'}</span>
              </div>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && selectedClient) {
                    uploadBackgroundMutation.mutate({ clientId: selectedClient.id, file });
                  }
                  e.target.value = '';
                }}
              />
            </label>
          </div>

          <div className="border-t border-border-muted pt-4 space-y-3">
            <h3 className="text-sm font-medium">Authorized Users</h3>
            <p className="text-xs text-fg-muted">
              Admin users are always allowed. Non-admin users must be authorized here.
            </p>
            <Input
              placeholder="Search users by email or name"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
            <div className="max-h-64 overflow-auto border border-border-default rounded">
              {authLoading ? (
                <div className="p-3 text-sm text-fg-muted">Loading users...</div>
              ) : filteredUsers.length === 0 ? (
                <div className="p-3 text-sm text-fg-muted">No users found</div>
              ) : (
                <div className="divide-y divide-border-muted">
                  {filteredUsers.map((user) => {
                    const isAuthorized = authorizedUserIds.has(user.id);
                    const isBusy =
                      authorizeUserMutation.isPending || revokeUserMutation.isPending;
                    return (
                      <div key={user.id} className="p-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm truncate">{user.display_name || user.email}</div>
                          <div className="text-xs text-fg-muted truncate">{user.email}</div>
                        </div>
                        {user.is_admin ? (
                          <Badge variant="default">Admin (always allowed)</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant={isAuthorized ? 'secondary' : 'primary'}
                            disabled={isBusy || !selectedClient}
                            onClick={() => {
                              if (!selectedClient) return;
                              if (isAuthorized) {
                                revokeUserMutation.mutate({
                                  clientId: selectedClient.id,
                                  userId: user.id,
                                });
                              } else {
                                authorizeUserMutation.mutate({
                                  clientId: selectedClient.id,
                                  userId: user.id,
                                });
                              }
                            }}
                          >
                            {isAuthorized ? 'Revoke' : 'Authorize'}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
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
