import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Ban, KeyRound, CircleCheck, CircleX, CircleSlash } from 'lucide-react';
import {
  Alert,
  Button,
  IconButton,
  Input,
  Checkbox,
  Card,
  CardHeader,
  CardContent,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableSkeleton,
  TableMessage,
  Pagination,
  Badge,
  Modal,
  ConfirmDialog,
  CopyField,
  SecretPanel,
  EmptyState,
  ErrorState,
  PageHeader,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, formatExpiry, formatRelativeTime, getErrorMessage } from '@/lib/utils';
import type { ApiKey } from '@/types';

const AVAILABLE_SCOPES = [
  { id: 'user:read', label: 'Read Users', description: 'Basic profile (no email, phone, or roles)' },
  { id: 'user:read:email', label: 'Read Emails', description: 'Email, phone, and lookup by email' },
  { id: 'user:read:roles', label: 'Read Roles', description: 'Role assignments' },
  { id: 'user:batch', label: 'Batch Operations', description: 'Batch user lookups' },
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
  const [keyToDisable, setKeyToDisable] = useState<ApiKey | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newApiKey, setNewApiKey] = useState({
    name: '',
    scopes: ['user:read'] as string[],
    expiresInDays: 365,
  });

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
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
      } else {
        toast.success('API key created');
      }
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.admin.apiKeys.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setKeyToDisable(null);
      toast.success('API key disabled');
    },
    onError: (err) => {
      setKeyToDisable(null);
      toast.error('Could not disable the API key', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.apiKeys.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setShowDeleteModal(false);
      setSelectedApiKey(null);
      toast.success('API key deleted');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('Could not delete the API key', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const apiKeys = data?.apiKeys || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 20);

  const getKeyStatus = (apiKey: ApiKey) => {
    if (apiKey.isDisabled) return { label: 'Disabled', variant: 'error' as const, icon: <CircleSlash /> };
    if (apiKey.expiresAt && apiKey.expiresAt * 1000 < Date.now()) {
      return { label: 'Expired', variant: 'error' as const, icon: <CircleX /> };
    }
    return { label: 'Active', variant: 'success' as const, icon: <CircleCheck /> };
  };

  const openCreate = () => {
    createMutation.reset();
    setShowCreateModal(true);
  };

  const closeKeyModal = () => {
    setShowKeyModal(false);
    setNewKey(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="API keys"
        description={
          isLoading
            ? 'Keys for server-side access to the public API.'
            : `${total} ${total === 1 ? 'API key' : 'API keys'} for server-side access to the public API.`
        }
        actions={
          <Button icon={<Plus />} onClick={openCreate}>
            Create API key
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <p className="max-w-prose text-sm text-fg-muted">
            API keys allow external applications to access user data via the public API.
            Keys are shown only once when created - store them securely.
          </p>
        </CardHeader>
        <CardContent className="px-0 pb-0 sm:px-0 sm:pb-0">
          <Table className="min-w-[48rem]">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Key prefix</TableHead>
                <TableHead>Scopes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last used</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableSkeleton columns={7} />
              ) : isError ? (
                <TableMessage columns={7}>
                  <ErrorState title="API keys did not load" onRetry={() => refetch()} isRetrying={isFetching} />
                </TableMessage>
              ) : apiKeys.length === 0 ? (
                <TableMessage columns={7}>
                  <EmptyState
                    icon={<KeyRound />}
                    title="No API keys yet"
                    description="Create a key to let a backend service look up users or verify tokens."
                    action={
                      <Button icon={<Plus />} onClick={openCreate}>
                        Create API key
                      </Button>
                    }
                  />
                </TableMessage>
              ) : (
                apiKeys.map((apiKey) => {
                  const status = getKeyStatus(apiKey);
                  return (
                    <TableRow key={apiKey.id}>
                      <TableCell className="font-medium">{apiKey.name}</TableCell>
                      <TableCell>
                        <code className="code-inline">{apiKey.keyPrefix}...</code>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1" title={apiKey.scopes.join(', ')}>
                          {apiKey.scopes.slice(0, 2).map((scope) => (
                            <Badge key={scope} variant="muted" className="font-mono">
                              {scope}
                            </Badge>
                          ))}
                          {apiKey.scopes.length > 2 && (
                            <Badge variant="muted" aria-label={`and ${apiKey.scopes.length - 2} more scopes`}>
                              +{apiKey.scopes.length - 2}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant} icon={status.icon}>
                          {status.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-fg-muted">
                        {apiKey.lastUsedAt ? formatRelativeTime(apiKey.lastUsedAt) : 'Never'}
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-fg-muted"
                        title={apiKey.expiresAt ? formatDate(apiKey.expiresAt) : undefined}
                      >
                        {apiKey.expiresAt ? formatExpiry(apiKey.expiresAt) : 'Never'}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5">
                          {!apiKey.isDisabled && status.label === 'Active' && (
                            <IconButton
                              size="sm"
                              label={`Disable ${apiKey.name}`}
                              icon={<Ban />}
                              onClick={() => setKeyToDisable(apiKey)}
                            />
                          )}
                          <IconButton
                            size="sm"
                            tone="danger"
                            label={`Delete ${apiKey.name}`}
                            icon={<Trash2 />}
                            onClick={() => {
                              setSelectedApiKey(apiKey);
                              setShowDeleteModal(true);
                            }}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </CardContent>
      </Card>

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create API key"
        description="Generate a new API key for external application access"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-api-key-form"
              isLoading={createMutation.isPending}
              disabled={!newApiKey.name}
            >
              Create API key
            </Button>
          </>
        }
      >
        <form
          id="create-api-key-form"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newApiKey);
          }}
          className="space-y-5"
        >
          {createMutation.isError && (
            <Alert variant="error" title="The key was not created">
              {getErrorMessage(createMutation.error, 'Check the fields and try again.')}
            </Alert>
          )}
          <Input
            label="Name"
            placeholder="My Application"
            hint="Shown in this list and in audit logs. Name it after the service that will use it."
            value={newApiKey.name}
            onChange={(e) => setNewApiKey((k) => ({ ...k, name: e.target.value }))}
            autoComplete="off"
            required
          />
          <Input
            label="Expires in (days)"
            type="number"
            min={1}
            max={3650}
            hint="Between 1 and 3650 days."
            value={newApiKey.expiresInDays}
            onChange={(e) => setNewApiKey((k) => ({ ...k, expiresInDays: parseInt(e.target.value) || 365 }))}
          />
          <fieldset>
            <legend className="text-sm font-medium text-fg">Scopes</legend>
            <p className="mt-0.5 text-xs text-fg-subtle">Grant only what the service needs.</p>
            <div className="mt-2 space-y-2">
              {AVAILABLE_SCOPES.map((scope) => (
                <Checkbox
                  key={scope.id}
                  boxed
                  checked={newApiKey.scopes.includes(scope.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setNewApiKey((k) => ({ ...k, scopes: [...k.scopes, scope.id] }));
                    } else {
                      setNewApiKey((k) => ({ ...k, scopes: k.scopes.filter((s) => s !== scope.id) }));
                    }
                  }}
                  label={
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {scope.label}
                      <code className="font-mono text-xs text-fg-subtle">{scope.id}</code>
                    </span>
                  }
                  description={scope.description}
                />
              ))}
            </div>
            {newApiKey.scopes.length === 0 && (
              <p className="mt-2 text-xs text-warning" role="status">
                No scopes selected. A key without scopes cannot call any endpoint.
              </p>
            )}
          </fieldset>
        </form>
      </Modal>

      <Modal
        isOpen={showKeyModal}
        onClose={closeKeyModal}
        closeOnBackdrop={false}
        title="API key created"
        description="Copy your API key now. It won't be shown again."
        footer={<Button onClick={closeKeyModal}>I have stored the key</Button>}
      >
        <SecretPanel
          title="This key is shown once"
          message="Store this key securely. You won't be able to see it again."
        >
          <CopyField label="Your new API key" value={newKey || ''} copyLabel="API key" />
        </SecretPanel>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(keyToDisable)}
        onClose={() => setKeyToDisable(null)}
        onConfirm={() => keyToDisable && disableMutation.mutate(keyToDisable.id)}
        title="Disable this API key?"
        description={`Requests made with "${keyToDisable?.name}" will be rejected from now on. Disabling cannot be undone from this dashboard.`}
        confirmLabel="Disable key"
        destructive
        isLoading={disableMutation.isPending}
      />

      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedApiKey && deleteMutation.mutate(selectedApiKey.id)}
        title="Delete API key?"
        description={`Are you sure you want to delete "${selectedApiKey?.name}"? This action cannot be undone.`}
        confirmLabel="Delete key"
        destructive
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
