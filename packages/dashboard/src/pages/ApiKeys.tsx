import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Copy, Trash2, Ban, Check, Key } from 'lucide-react';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardContent,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Badge,
  Modal,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';
import type { ApiKey } from '@/types';

const AVAILABLE_SCOPES = [
  { id: 'user:read', label: 'Read Users', description: 'Read user profile data' },
  { id: 'user:read:email', label: 'Read Emails', description: 'Access user email addresses' },
  { id: 'user:read:roles', label: 'Read Roles', description: 'Access user role assignments' },
  { id: 'user:batch', label: 'Batch Operations', description: 'Perform batch user lookups' },
  { id: 'client:read', label: 'Read Clients', description: 'Read OAuth client/application details' },
  { id: 'token:verify', label: 'Verify Tokens', description: 'Verify OAuth access tokens' },
];

export function ApiKeysPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [selectedApiKey, setSelectedApiKey] = useState<ApiKey | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [newApiKey, setNewApiKey] = useState({
    name: '',
    scopes: ['user:read'] as string[],
    expiresInDays: 365,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['apiKeys', page],
    queryFn: () => api.admin.apiKeys.list({ limit: 20, offset: page * 20 }),
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof newApiKey) =>
      api.admin.apiKeys.create({
        name: data.name,
        scopes: data.scopes,
        expiresInDays: data.expiresInDays,
      }),
    onSuccess: (apiKey) => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setShowCreateModal(false);
      setNewApiKey({ name: '', scopes: ['user:read'], expiresInDays: 365 });
      if (apiKey.key) {
        setNewKey(apiKey.key);
        setShowKeyModal(true);
      }
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.admin.apiKeys.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.apiKeys.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setShowDeleteModal(false);
      setSelectedApiKey(null);
    },
  });

  const apiKeys = data?.apiKeys || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 20);

  const copyToClipboard = (key: string) => {
    navigator.clipboard.writeText(key);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  const getKeyStatus = (apiKey: ApiKey) => {
    if (apiKey.isDisabled) return { label: 'Disabled', variant: 'error' as const };
    if (apiKey.expiresAt && apiKey.expiresAt * 1000 < Date.now()) {
      return { label: 'Expired', variant: 'error' as const };
    }
    return { label: 'Active', variant: 'success' as const };
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-serif">API Keys</h1>
          <p className="text-fg-muted mt-1">{total} API keys</p>
        </div>
        <Button onClick={() => setShowCreateModal(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Create API Key
        </Button>
      </div>

      <Card>
        <CardHeader>
          <p className="text-sm text-fg-muted">
            API keys allow external applications to access user data via the public API.
            Keys are shown only once when created - store them securely.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key Prefix</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last Used</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead className="w-24"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-fg-muted">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : apiKeys.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-fg-muted">
                    No API keys found
                  </TableCell>
                </TableRow>
              ) : (
                apiKeys.map((apiKey) => {
                  const status = getKeyStatus(apiKey);
                  return (
                    <TableRow key={apiKey.id}>
                      <TableCell className="font-medium">{apiKey.name}</TableCell>
                      <TableCell>
                        <code className="text-sm bg-bg-subtle px-2 py-1 rounded">
                          {apiKey.keyPrefix}...
                        </code>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {apiKey.scopes.slice(0, 2).map((scope) => (
                            <Badge key={scope} variant="muted" className="text-xs">
                              {scope}
                            </Badge>
                          ))}
                          {apiKey.scopes.length > 2 && (
                            <Badge variant="muted" className="text-xs">
                              +{apiKey.scopes.length - 2}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {apiKey.lastUsedAt
                          ? formatRelativeTime(apiKey.lastUsedAt)
                          : 'Never'}
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {apiKey.expiresAt
                          ? formatRelativeTime(apiKey.expiresAt)
                          : 'Never'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {!apiKey.isDisabled && status.label === 'Active' && (
                            <button
                              onClick={() => disableMutation.mutate(apiKey.id)}
                              className="p-1 hover:bg-bg-subtle rounded text-fg-muted hover:text-fg"
                              title="Disable"
                            >
                              <Ban className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedApiKey(apiKey);
                              setShowDeleteModal(true);
                            }}
                            className="p-1 hover:bg-bg-subtle rounded text-fg-muted hover:text-error"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border">
              <p className="text-sm text-fg-muted">
                Page {page + 1} of {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create API Key"
        description="Generate a new API key for external application access"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newApiKey);
          }}
          className="space-y-4"
        >
          <Input
            label="Name"
            placeholder="My Application"
            value={newApiKey.name}
            onChange={(e) => setNewApiKey((k) => ({ ...k, name: e.target.value }))}
            required
          />
          <Input
            label="Expires In (days)"
            type="number"
            min={1}
            max={3650}
            value={newApiKey.expiresInDays}
            onChange={(e) => setNewApiKey((k) => ({ ...k, expiresInDays: parseInt(e.target.value) || 365 }))}
          />
          <div>
            <label className="block text-sm font-medium mb-2">Scopes</label>
            <div className="space-y-2">
              {AVAILABLE_SCOPES.map((scope) => (
                <label key={scope.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={newApiKey.scopes.includes(scope.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setNewApiKey((k) => ({ ...k, scopes: [...k.scopes, scope.id] }));
                      } else {
                        setNewApiKey((k) => ({ ...k, scopes: k.scopes.filter((s) => s !== scope.id) }));
                      }
                    }}
                    className="rounded border-border"
                  />
                  <span className="text-sm">{scope.label}</span>
                  <span className="text-xs text-fg-muted">- {scope.description}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowCreateModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending} disabled={!newApiKey.name}>
              Create API Key
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showKeyModal}
        onClose={() => {
          setShowKeyModal(false);
          setNewKey(null);
        }}
        title="API Key Created"
        description="Copy your API key now. It won't be shown again."
      >
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Key className="h-5 w-5 text-accent" />
            <span className="text-sm text-fg-muted">Your new API key:</span>
          </div>
          <div className="flex items-center gap-2 p-3 bg-bg-subtle rounded border border-border">
            <code className="flex-1 text-sm font-mono break-all">{newKey}</code>
            <button
              onClick={() => newKey && copyToClipboard(newKey)}
              className="p-2 hover:bg-bg-elevated rounded"
              title="Copy API key"
            >
              {copiedKey ? (
                <Check className="h-4 w-4 text-success" />
              ) : (
                <Copy className="h-4 w-4 text-fg-muted" />
              )}
            </button>
          </div>
          <p className="text-sm text-warning">
            Store this key securely. You won't be able to see it again.
          </p>
          <div className="flex justify-end pt-2">
            <Button
              onClick={() => {
                setShowKeyModal(false);
                setNewKey(null);
              }}
            >
              Done
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete API Key"
        description={`Are you sure you want to delete "${selectedApiKey?.name}"? This action cannot be undone.`}
      >
        <div className="flex justify-end gap-2 pt-4">
          <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => selectedApiKey && deleteMutation.mutate(selectedApiKey.id)}
            isLoading={deleteMutation.isPending}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
