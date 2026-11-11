import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2, Ban, CircleCheck, CircleX, CircleSlash } from 'lucide-react';
import {
  Alert,
  Button,
  IconButton,
  Input,
  Checkbox,
  Panel,
  PanelHead,
  PanelTitle,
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
  Status,
  Modal,
  ConfirmDialog,
  CopyField,
  Secret,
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
        toast.success('API key created.');
      }
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.admin.apiKeys.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setKeyToDisable(null);
      toast.success('API key disabled.');
    },
    onError: (err) => {
      setKeyToDisable(null);
      toast.error('The API key was not disabled.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.apiKeys.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['apiKeys'] });
      setShowDeleteModal(false);
      setSelectedApiKey(null);
      toast.success('API key deleted.');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('The API key was not deleted.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const apiKeys = data?.apiKeys || [];
  const total = data?.total || 0;
  const getKeyStatus = (apiKey: ApiKey) => {
    if (apiKey.isDisabled) return { label: 'Disabled', tone: 'danger' as const, icon: <CircleSlash /> };
    if (apiKey.expiresAt && apiKey.expiresAt * 1000 < Date.now()) {
      return { label: 'Expired', tone: 'danger' as const, icon: <CircleX /> };
    }
    return { label: 'Active', tone: 'success' as const, icon: <CircleCheck /> };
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
        actions={
          <Button variant="primary" onClick={openCreate}>
            Create API key
          </Button>
        }
      />

      <p className="max-w-measure text-text-muted">
        API keys allow external applications to access user data via the public API.
        Keys are shown only once when created - store them securely.
      </p>

      <Panel aria-busy={isLoading || undefined}>
        <PanelHead>
          <PanelTitle>Keys</PanelTitle>
          <span className="type-data text-text-muted" aria-live="polite">
            {isLoading ? 'Loading' : total.toLocaleString('en-US')}
          </span>
        </PanelHead>
        <Table className="min-w-[800px]">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Key prefix</TableHead>
              <TableHead>Scopes</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last used</TableHead>
              <TableHead>Expires</TableHead>
              <TableHead actions>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableSkeleton columns={7} />
            ) : isError ? (
              <TableMessage columns={7}>
                <ErrorState
                  message="API keys could not be loaded. The server did not respond."
                  onRetry={() => refetch()}
                  isRetrying={isFetching}
                />
              </TableMessage>
            ) : apiKeys.length === 0 ? (
              <TableMessage columns={7}>
                <EmptyState message="No API keys." action={<Button onClick={openCreate}>Create API key</Button>} />
              </TableMessage>
            ) : (
              apiKeys.map((apiKey) => {
                const status = getKeyStatus(apiKey);
                return (
                  <TableRow key={apiKey.id}>
                    <TableCell className="font-medium">{apiKey.name}</TableCell>
                    <TableCell className="type-data">{apiKey.keyPrefix}...</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-1" title={apiKey.scopes.join(', ')}>
                        {apiKey.scopes.slice(0, 2).map((scope) => (
                          <code key={scope} className="chip">
                            {scope}
                          </code>
                        ))}
                        {apiKey.scopes.length > 2 && (
                          <Badge aria-label={`and ${apiKey.scopes.length - 2} more scopes`}>
                            +{apiKey.scopes.length - 2}
                          </Badge>
                        )}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Status tone={status.tone} icon={status.icon}>{status.label}</Status>
                    </TableCell>
                    <TableCell className="type-data text-text-muted">
                      {apiKey.lastUsedAt ? formatRelativeTime(apiKey.lastUsedAt) : 'Never'}
                    </TableCell>
                    <TableCell
                      className="type-data text-text-muted"
                      title={apiKey.expiresAt ? formatDate(apiKey.expiresAt) : undefined}
                    >
                      {apiKey.expiresAt ? formatExpiry(apiKey.expiresAt) : 'Never'}
                    </TableCell>
                    <TableCell actions>
                      <span className="flex items-center justify-end gap-1">
                        {!apiKey.isDisabled && status.label === 'Active' && (
                          <IconButton
                            size="sm"
                            label={`Disable ${apiKey.name}`}
                            icon={<Ban aria-hidden="true" />}
                            onClick={() => setKeyToDisable(apiKey)}
                          />
                        )}
                        <IconButton
                          size="sm"
                          label={`Delete ${apiKey.name}`}
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => {
                            setSelectedApiKey(apiKey);
                            setShowDeleteModal(true);
                          }}
                        />
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        <Pagination page={page} pageSize={20} total={total} onPageChange={setPage} />
      </Panel>

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create API key"
        description="Generate a new API key for external application access"
        footer={
          <>
            <Button onClick={() => setShowCreateModal(false)}>Cancel</Button>
            <Button
              type="submit"
              form="create-api-key-form"
              variant="solid"
              isLoading={createMutation.isPending}
              loadingLabel="Creating API key"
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
          className="grid gap-4"
        >
          {createMutation.isError && (
            <Alert variant="danger">
              The API key was not created. {getErrorMessage(createMutation.error, 'Check the fields and try again.')}
            </Alert>
          )}
          <Input
            label="Name"
            placeholder="My Application"
            hint="Shown in this list. Name it after the service that will use it."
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
            hint="1 to 3650 days."
            value={newApiKey.expiresInDays}
            onChange={(e) => setNewApiKey((k) => ({ ...k, expiresInDays: parseInt(e.target.value) || 365 }))}
          />
          <fieldset className="grid gap-2">
            <legend className="type-field-label mb-2">Scopes</legend>
            {AVAILABLE_SCOPES.map((scope) => (
              <Checkbox
                key={scope.id}
                checked={newApiKey.scopes.includes(scope.id)}
                onChange={(e) => {
                  if (e.target.checked) {
                    setNewApiKey((k) => ({ ...k, scopes: [...k.scopes, scope.id] }));
                  } else {
                    setNewApiKey((k) => ({ ...k, scopes: k.scopes.filter((s) => s !== scope.id) }));
                  }
                }}
                label={
                  <span className="flex flex-wrap items-center gap-2">
                    {scope.label}
                    <code className="type-data text-text-muted">{scope.id}</code>
                  </span>
                }
                description={scope.description}
              />
            ))}
            {newApiKey.scopes.length === 0 && (
              <Status tone="warning" role="status" className="whitespace-normal">
                No scopes selected. A key without scopes cannot call any endpoint.
              </Status>
            )}
          </fieldset>
        </form>
      </Modal>

      <Modal
        isOpen={showKeyModal}
        onClose={closeKeyModal}
        dismissible={false}
        title="API key created"
        footer={
          <Button variant="solid" onClick={closeKeyModal}>
            I have saved it
          </Button>
        }
      >
        <Secret message="Copy your API key now. It won't be shown again. Store this key securely.">
          <CopyField value={newKey || ''} copyLabel="API key" wrap />
        </Secret>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(keyToDisable)}
        onClose={() => setKeyToDisable(null)}
        onConfirm={() => keyToDisable && disableMutation.mutate(keyToDisable.id)}
        title={`Disable API key '${keyToDisable?.name}'`}
        description="Requests that use this key will fail immediately. A disabled key cannot be enabled again from this dashboard. This cannot be undone."
        confirmLabel="Disable key"
        confirmingLabel="Disabling key"
        tone="irreversible"
        isLoading={disableMutation.isPending}
      />

      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedApiKey && deleteMutation.mutate(selectedApiKey.id)}
        title={`Delete API key '${selectedApiKey?.name}'`}
        description="Requests that use this key will fail immediately. This cannot be undone."
        confirmLabel="Delete key"
        confirmingLabel="Deleting key"
        tone="irreversible"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
