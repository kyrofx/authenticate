import { useEffect, useId, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { X, Search, Ellipsis, CircleCheck, CircleSlash } from 'lucide-react';
import {
  Alert, Avatar, Button, IconButton, Input, Select, Checkbox, Switch, Panel, PanelHead, PanelTitle,
  Badge, Status, Modal, ConfirmDialog, CopyButton, CopyField, Secret, EmptyState, ErrorState, Menu,
  PageHeader, Skeleton, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, TableSkeleton,
  TableMessage, Tabs, TabPanel, toast,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate, getErrorMessage } from '@/lib/utils';
import type { OAuthClient } from '@/types';

const GRANT_TYPE_INFO: Record<string, { label: string; description: string }> = {
  authorization_code: { label: 'Authorization Code', description: 'Standard web/mobile flow with PKCE' },
  implicit: { label: 'Implicit', description: 'Legacy browser-based flow (deprecated)' },
  refresh_token: { label: 'Refresh Token', description: 'Exchange refresh tokens for new access tokens' },
  client_credentials: { label: 'Client Credentials', description: 'Server-to-server with no user context' },
  'urn:ietf:params:oauth:grant-type:device_code': { label: 'Device Code', description: 'For TVs, CLI tools, IoT devices' },
  'urn:openid:params:grant-type:ciba': { label: 'CIBA', description: 'Backchannel auth initiated by relying party' },
};

const RESPONSE_TYPE_INFO: Record<string, string> = {
  'code': 'Authorization Code',
  'id_token': 'ID Token (Implicit)',
  'id_token token': 'ID Token + Access Token',
  'code id_token': 'Code + ID Token (Hybrid)',
  'code token': 'Code + Access Token (Hybrid)',
  'code id_token token': 'Code + ID Token + Access Token',
  'none': 'None',
};

const AUTH_METHOD_INFO: Record<string, { label: string; description: string }> = {
  client_secret_basic: { label: 'Client Secret (Basic)', description: 'HTTP Basic auth with client_id:secret' },
  client_secret_post: { label: 'Client Secret (POST)', description: 'Secret sent in request body' },
  client_secret_jwt: { label: 'Client Secret JWT', description: 'JWT signed with client secret (HMAC)' },
  private_key_jwt: { label: 'Private Key JWT', description: 'JWT signed with private key (asymmetric)' },
  none: { label: 'None (Public Client)', description: 'No client authentication — for SPAs and native apps' },
};

interface ClientFormData {
  name: string;
  description: string;
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  grantTypes: string[];
  responseTypes: string[];
  scope: string;
  tokenEndpointAuthMethod: string;
  requirePkce: boolean;
  isFirstParty: boolean;
  isDisabled: boolean;
  applicationType: 'web' | 'native';
  accessTokenTtl: number | null;
  refreshTokenTtl: number | null;
  jwksUri: string | null;
  backchannelLogoutUri: string | null;
}

const DEFAULT_FORM: ClientFormData = {
  name: '',
  description: '',
  redirectUris: [''],
  postLogoutRedirectUris: [],
  grantTypes: ['authorization_code', 'refresh_token'],
  responseTypes: ['code'],
  scope: 'openid profile email offline_access',
  tokenEndpointAuthMethod: 'client_secret_basic',
  requirePkce: true,
  isFirstParty: false,
  isDisabled: false,
  applicationType: 'web',
  accessTokenTtl: null,
  refreshTokenTtl: null,
  jwksUri: null,
  backchannelLogoutUri: null,
};

function clientToForm(client: OAuthClient): ClientFormData {
  return {
    name: client.name,
    description: client.description || '',
    redirectUris: client.redirect_uris.length > 0 ? client.redirect_uris : [''],
    postLogoutRedirectUris: client.post_logout_redirect_uris || [],
    grantTypes: client.grant_types,
    responseTypes: client.response_types || ['code'],
    scope: client.scope,
    tokenEndpointAuthMethod: client.token_endpoint_auth_method || 'client_secret_basic',
    requirePkce: client.require_pkce,
    isFirstParty: client.is_first_party,
    isDisabled: client.is_disabled,
    applicationType: (client.application_type || 'web') as 'web' | 'native',
    accessTokenTtl: client.access_token_ttl,
    refreshTokenTtl: client.refresh_token_ttl,
    jwksUri: client.jwks_uri,
    backchannelLogoutUri: client.backchannel_logout_uri,
  };
}

function UriListEditor({
  label,
  hint,
  uris,
  onChange,
  placeholder,
}: {
  label: string;
  hint?: string;
  uris: string[];
  onChange: (uris: string[]) => void;
  placeholder?: string;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="type-field-label">{label}</legend>
      {hint && <p className="text-small text-text-muted">{hint}</p>}
      {uris.map((uri, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            label={`${label} ${i + 1}`}
            hideLabel
            mono
            value={uri}
            onChange={(e) => {
              const next = [...uris];
              next[i] = e.target.value;
              onChange(next);
            }}
            placeholder={placeholder || 'https://example.com/callback'}
            wrapperClassName="flex-1"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
          />
          {uris.length > 1 && (
            <IconButton
              label={`Remove ${label} ${i + 1}`}
              icon={<X aria-hidden="true" />}
              onClick={() => onChange(uris.filter((_, j) => j !== i))}
            />
          )}
        </div>
      ))}
      <div>
        <Button size="sm" onClick={() => onChange([...uris, ''])}>
          Add URI
        </Button>
      </div>
    </fieldset>
  );
}

type FormTab = 'general' | 'oauth' | 'tokens' | 'advanced';

const FORM_TABS: ReadonlyArray<{ id: FormTab; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'oauth', label: 'OAuth flows' },
  { id: 'tokens', label: 'Tokens and auth' },
  { id: 'advanced', label: 'Advanced' },
];

function ClientFormEditor({
  form,
  onChange,
  showDisabled,
  activeTab,
  onTabChange,
  nameError,
}: {
  form: ClientFormData;
  onChange: (form: ClientFormData) => void;
  showDisabled?: boolean;
  activeTab: FormTab;
  onTabChange: (tab: FormTab) => void;
  nameError?: string;
}) {
  const idBase = useId();
  const nameRef = useRef<HTMLInputElement>(null);

  // A validation error on the name sends focus to it, whichever tab was open.
  useEffect(() => {
    if (nameError && activeTab === 'general') nameRef.current?.focus();
  }, [nameError, activeTab]);

  return (
    <div className="grid gap-4">
      <Tabs tabs={FORM_TABS} value={activeTab} onChange={onTabChange} label="Client configuration" idBase={idBase} />

      {activeTab === 'general' && (
        <TabPanel idBase={idBase} id="general" className="grid gap-4">
          <Input
            ref={nameRef}
            label="Application name"
            value={form.name}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
            required
            error={nameError}
            autoComplete="off"
            placeholder="My Application"
          />
          <Input
            label="Description"
            optional
            value={form.description}
            onChange={(e) => onChange({ ...form, description: e.target.value })}
            autoComplete="off"
            placeholder="What does this application do?"
          />
          <Select
            label="Application type"
            value={form.applicationType}
            onChange={(e) => onChange({ ...form, applicationType: e.target.value as 'web' | 'native' })}
          >
            <option value="web">Web application</option>
            <option value="native">Native / mobile</option>
          </Select>
          <UriListEditor
            label="Redirect URIs"
            hint="Where users are sent after signing in. Must match exactly."
            uris={form.redirectUris}
            onChange={(uris) => onChange({ ...form, redirectUris: uris })}
            placeholder={form.applicationType === 'native' ? 'com.example.app://callback' : 'https://example.com/callback'}
          />
          <UriListEditor
            label="Post-logout redirect URIs"
            hint="Optional. Where users may be sent after signing out."
            uris={form.postLogoutRedirectUris.length > 0 ? form.postLogoutRedirectUris : ['']}
            onChange={(uris) => onChange({ ...form, postLogoutRedirectUris: uris.filter(u => u.trim()) })}
            placeholder="https://example.com"
          />
          <div className="border-t [&>div]:border-b">
            <Switch
              checked={form.isFirstParty}
              onChange={(checked) => onChange({ ...form, isFirstParty: checked })}
              label="First-party application"
              description="Skips user consent screen"
            />
            {showDisabled && (
              <Switch
                checked={form.isDisabled}
                onChange={(checked) => onChange({ ...form, isDisabled: checked })}
                label="Disabled"
                description="A disabled client cannot start new sign-ins."
              />
            )}
          </div>
        </TabPanel>
      )}

      {activeTab === 'oauth' && (
        <TabPanel idBase={idBase} id="oauth" className="grid gap-6">
          <fieldset className="grid gap-2">
            <legend className="type-field-label mb-2">Grant types</legend>
            {Object.entries(GRANT_TYPE_INFO).map(([type, info]) => {
              const active = form.grantTypes.includes(type);
              return (
                <Checkbox
                  key={type}
                  checked={active}
                  onChange={() => {
                    const next = active
                      ? form.grantTypes.filter((g) => g !== type)
                      : [...form.grantTypes, type];
                    onChange({ ...form, grantTypes: next });
                  }}
                  label={info.label}
                  description={info.description}
                />
              );
            })}
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="type-field-label mb-2">Response types</legend>
            {Object.entries(RESPONSE_TYPE_INFO).map(([type, label]) => (
              <Checkbox
                key={type}
                checked={form.responseTypes.includes(type)}
                onChange={() => {
                  const next = form.responseTypes.includes(type)
                    ? form.responseTypes.filter((r) => r !== type)
                    : [...form.responseTypes, type];
                  onChange({ ...form, responseTypes: next });
                }}
                label={label}
              />
            ))}
          </fieldset>

          <div className="grid gap-2">
            <Input
              label="Scopes"
              hint="Space-separated."
              mono
              value={form.scope}
              onChange={(e) => onChange({ ...form, scope: e.target.value })}
              placeholder="openid profile email offline_access"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <div className="flex flex-wrap gap-x-4 gap-y-2" role="group" aria-label="Standard scopes">
              {['openid', 'profile', 'email', 'offline_access'].map((s) => {
                const active = form.scope.split(' ').includes(s);
                return (
                  <Checkbox
                    key={s}
                    checked={active}
                    onChange={() => {
                      const scopes = form.scope.split(' ').filter(Boolean);
                      const next = active
                        ? scopes.filter((x) => x !== s)
                        : [...scopes, s];
                      onChange({ ...form, scope: next.join(' ') });
                    }}
                    label={<code className="type-data">{s}</code>}
                  />
                );
              })}
            </div>
          </div>
        </TabPanel>
      )}

      {activeTab === 'tokens' && (
        <TabPanel idBase={idBase} id="tokens" className="grid gap-4">
          <Select
            label="Authentication method"
            value={form.tokenEndpointAuthMethod}
            onChange={(e) => onChange({ ...form, tokenEndpointAuthMethod: e.target.value })}
            hint={AUTH_METHOD_INFO[form.tokenEndpointAuthMethod]?.description}
          >
            {Object.entries(AUTH_METHOD_INFO).map(([method, info]) => (
              <option key={method} value={method}>
                {info.label}
              </option>
            ))}
            {!AUTH_METHOD_INFO[form.tokenEndpointAuthMethod] && (
              <option value={form.tokenEndpointAuthMethod}>{form.tokenEndpointAuthMethod}</option>
            )}
          </Select>

          <div className="border-y">
            <Switch
              checked={form.requirePkce}
              onChange={(checked) => onChange({ ...form, requirePkce: checked })}
              label="Require PKCE (S256)"
              description="Recommended for all authorization code flows"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Access token TTL (seconds)"
              type="number"
              mono
              value={form.accessTokenTtl || ''}
              onChange={(e) =>
                onChange({ ...form, accessTokenTtl: e.target.value ? Number(e.target.value) : null })
              }
              placeholder="3600 (default)"
              hint="60 to 86400"
              min={60}
              max={86400}
            />
            <Input
              label="Refresh token TTL (seconds)"
              type="number"
              mono
              value={form.refreshTokenTtl || ''}
              onChange={(e) =>
                onChange({ ...form, refreshTokenTtl: e.target.value ? Number(e.target.value) : null })
              }
              placeholder="1209600 (default)"
              hint="3600 to 31536000"
              min={3600}
              max={31536000}
            />
          </div>
          <p className="text-small text-text-muted">Leave empty to use server defaults (1h access, 14d refresh)</p>
        </TabPanel>
      )}

      {activeTab === 'advanced' && (
        <TabPanel idBase={idBase} id="advanced" className="grid gap-4">
          {form.tokenEndpointAuthMethod === 'private_key_jwt' && (
            <Input
              label="JWKS URI"
              mono
              value={form.jwksUri || ''}
              onChange={(e) => onChange({ ...form, jwksUri: e.target.value || null })}
              placeholder="https://example.com/.well-known/jwks.json"
              hint="Required for private_key_jwt authentication"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              inputMode="url"
            />
          )}
          <Input
            label="Backchannel logout URI"
            optional
            mono
            value={form.backchannelLogoutUri || ''}
            onChange={(e) => onChange({ ...form, backchannelLogoutUri: e.target.value || null })}
            placeholder="https://example.com/backchannel-logout"
            hint="Receives a logout token when a user ends their session"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
          />
        </TabPanel>
      )}
    </div>
  );
}

type SettingsTab = 'config' | 'users' | 'background';

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTab; label: string }> = [
  { id: 'config', label: 'Configuration' },
  { id: 'users', label: 'Authorized users' },
  { id: 'background', label: 'Branding' },
];

export function ClientsPage() {
  const queryClient = useQueryClient();
  const settingsTabsId = useId();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showSecretModal, setShowSecretModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [clientToRotate, setClientToRotate] = useState<OAuthClient | null>(null);
  const [selectedClient, setSelectedClient] = useState<OAuthClient | null>(null);
  const [newSecret, setNewSecret] = useState('');
  const [secretReason, setSecretReason] = useState<'created' | 'rotated'>('created');
  const [userSearch, setUserSearch] = useState('');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('config');
  const [newClient, setNewClient] = useState<ClientFormData>({ ...DEFAULT_FORM });
  const [clientSettings, setClientSettings] = useState<ClientFormData>({ ...DEFAULT_FORM });
  const [createTab, setCreateTab] = useState<FormTab>('general');
  const [configTab, setConfigTab] = useState<FormTab>('general');
  const [createNameError, setCreateNameError] = useState('');
  const [configNameError, setConfigNameError] = useState('');
  const [search, setSearch] = useState('');
  const [bgStatus, setBgStatus] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['clients'],
    queryFn: () => api.admin.clients.list({ limit: 100 }),
  });

  const { data: usersData, isLoading: usersLoading } = useQuery({
    queryKey: ['users-for-client-auth'],
    queryFn: () => api.admin.users.list({ limit: 100 }),
    enabled: showSettingsModal && settingsTab === 'users',
  });

  const { data: authData, isLoading: authLoading, refetch: refetchAuthorizations } = useQuery({
    queryKey: ['client-authorizations', selectedClient?.id],
    queryFn: () => api.admin.clients.listAuthorizations(selectedClient!.id),
    enabled: showSettingsModal && settingsTab === 'users' && Boolean(selectedClient),
  });

  const createMutation = useMutation({
    mutationFn: (data: ClientFormData) =>
      api.admin.clients.create({
        ...data,
        redirectUris: data.redirectUris.filter((uri) => uri.trim()),
        postLogoutRedirectUris: data.postLogoutRedirectUris.filter((uri) => uri.trim()),
      }),
    onSuccess: (client) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setShowCreateModal(false);
      setSelectedClient(client);
      setNewSecret(client.clientSecret || '');
      setSecretReason('created');
      setShowSecretModal(true);
      setNewClient({ ...DEFAULT_FORM });
    },
  });

  const rotateMutation = useMutation({
    mutationFn: (id: string) => api.admin.clients.rotateSecret(id),
    onSuccess: (client) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setClientToRotate(null);
      setSelectedClient(client);
      setNewSecret(client.clientSecret || '');
      setSecretReason('rotated');
      setShowSecretModal(true);
    },
    onError: (err) => {
      setClientToRotate(null);
      toast.error('The secret was not rotated.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.clients.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setShowDeleteModal(false);
      setSelectedClient(null);
      toast.success('Client deleted.');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('The client was not deleted.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const updateClientSettingsMutation = useMutation({
    mutationFn: () => {
      if (!selectedClient) throw new Error('No client selected');
      return api.admin.clients.update(selectedClient.id, {
        name: clientSettings.name,
        description: clientSettings.description,
        redirectUris: clientSettings.redirectUris.filter(u => u.trim()),
        postLogoutRedirectUris: clientSettings.postLogoutRedirectUris.filter(u => u.trim()),
        grantTypes: clientSettings.grantTypes,
        responseTypes: clientSettings.responseTypes,
        scope: clientSettings.scope,
        tokenEndpointAuthMethod: clientSettings.tokenEndpointAuthMethod,
        requirePkce: clientSettings.requirePkce,
        isFirstParty: clientSettings.isFirstParty,
        isDisabled: clientSettings.isDisabled,
        applicationType: clientSettings.applicationType,
        accessTokenTtl: clientSettings.accessTokenTtl,
        refreshTokenTtl: clientSettings.refreshTokenTtl,
        jwksUri: clientSettings.jwksUri,
        backchannelLogoutUri: clientSettings.backchannelLogoutUri,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client settings saved.');
    },
  });

  const authorizeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.authorizeUser(clientId, userId),
    onSuccess: () => {
      refetchAuthorizations();
      toast.success('User authorized.');
    },
    onError: (err) => toast.error('The user was not authorized.', { description: getErrorMessage(err, 'Try again.') }),
  });

  const revokeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.revokeUser(clientId, userId),
    onSuccess: () => {
      refetchAuthorizations();
      toast.success('Access revoked.');
    },
    onError: (err) => toast.error('Access was not revoked.', { description: getErrorMessage(err, 'Try again.') }),
  });

  const uploadBackgroundMutation = useMutation({
    mutationFn: ({ clientId, file }: { clientId: string; file: File }) =>
      api.admin.clients.uploadBackground(clientId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setBgStatus({ type: 'success', message: 'Background image uploaded' });
      setTimeout(() => setBgStatus(null), 3000);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setBgStatus({ type: 'error', message: data?.error || 'Failed to upload background' });
      } else {
        setBgStatus({ type: 'error', message: 'Failed to upload background' });
      }
    },
  });

  const removeBackgroundMutation = useMutation({
    mutationFn: (clientId: string) => api.admin.clients.removeBackground(clientId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setBgStatus({ type: 'success', message: 'Background image removed' });
      setTimeout(() => setBgStatus(null), 3000);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        const data = err.data as { error?: string } | undefined;
        setBgStatus({ type: 'error', message: data?.error || 'Failed to remove background' });
      } else {
        setBgStatus({ type: 'error', message: 'Failed to remove background' });
      }
    },
  });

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

  const filteredClients = clients.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.client_id.toLowerCase().includes(q);
  });

  // The settings dialog holds a snapshot; read branding from the fresh list so
  // an uploaded or removed background shows up straight away.
  const liveClient = selectedClient ? clients.find((c) => c.id === selectedClient.id) || selectedClient : null;

  const grantTypeLabel = (gt: string) => GRANT_TYPE_INFO[gt]?.label || gt;

  const openCreate = () => {
    createMutation.reset();
    setNewClient({ ...DEFAULT_FORM });
    setCreateTab('general');
    setCreateNameError('');
    setShowCreateModal(true);
  };

  const openSettings = (client: OAuthClient) => {
    updateClientSettingsMutation.reset();
    setSelectedClient(client);
    setClientSettings(clientToForm(client));
    setSettingsTab('config');
    setConfigTab('general');
    setConfigNameError('');
    setUserSearch('');
    setBgStatus(null);
    setShowSettingsModal(true);
  };

  const closeSecretModal = () => {
    setShowSecretModal(false);
    setNewSecret('');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="OAuth clients"
        actions={
          <Button variant="primary" onClick={openCreate}>
            Create client
          </Button>
        }
      />

      <Panel aria-busy={isLoading || undefined}>
        <PanelHead>
          {clients.length > 5 ? (
            <Input
              type="search"
              label="Search clients"
              hideLabel
              controlSize="sm"
              leftIcon={<Search />}
              placeholder="Search clients..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              wrapperClassName="w-full sm:w-[320px]"
              autoCapitalize="none"
              spellCheck={false}
            />
          ) : (
            <PanelTitle>Clients</PanelTitle>
          )}
          <span className="type-data text-text-muted" aria-live="polite">
            {isLoading ? 'Loading' : `${clients.length} registered`}
          </span>
        </PanelHead>
        <Table className="min-w-[960px]">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Client ID</TableHead>
              <TableHead>Grant types</TableHead>
              <TableHead>Auth method</TableHead>
              <TableHead>Created</TableHead>
              <TableHead actions>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableSkeleton columns={6} rows={3} />
            ) : isError ? (
              <TableMessage columns={6}>
                <ErrorState
                  message="Clients could not be loaded. The server did not respond."
                  onRetry={() => refetch()}
                  isRetrying={isFetching}
                />
              </TableMessage>
            ) : filteredClients.length === 0 ? (
              <TableMessage columns={6}>
                {search ? (
                  <EmptyState
                    message={`No clients match "${search}".`}
                    action={<Button onClick={() => setSearch('')}>Clear search</Button>}
                  />
                ) : (
                  <EmptyState message="No OAuth clients." action={<Button onClick={openCreate}>Create client</Button>} />
                )}
              </TableMessage>
            ) : (
              filteredClients.map((client) => (
                <TableRow key={client.id}>
                  <TableCell>
                    <span className="flex items-center gap-2" title={client.description || undefined}>
                      <Avatar src={client.logo_uri} name={client.name} />
                      <span className="font-medium">{client.name}</span>
                      {client.is_first_party && <Badge>First party</Badge>}
                      {client.application_type === 'native' && <Badge>Native</Badge>}
                      {client.is_disabled && (
                        <Status tone="danger" icon={<CircleSlash />}>
                          Disabled
                        </Status>
                      )}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1">
                      <span className="type-data">{client.client_id}</span>
                      <CopyButton value={client.client_id} label="client ID" />
                    </span>
                  </TableCell>
                  <TableCell className="text-text-muted">{client.grant_types.map(grantTypeLabel).join(', ')}</TableCell>
                  <TableCell className="text-text-muted">
                    {AUTH_METHOD_INFO[client.token_endpoint_auth_method]?.label || client.token_endpoint_auth_method}
                  </TableCell>
                  <TableCell className="type-data text-text-muted">{formatDate(client.created_at)}</TableCell>
                  <TableCell actions>
                    <Menu
                      label={`Actions for ${client.name}`}
                      trigger={(props) => (
                        <IconButton
                          size="sm"
                          label={`Actions for ${client.name}`}
                          icon={<Ellipsis aria-hidden="true" />}
                          {...props}
                        />
                      )}
                      items={[
                        { id: 'settings', label: 'Edit settings', onSelect: () => openSettings(client) },
                        { id: 'rotate', label: 'Rotate secret', onSelect: () => setClientToRotate(client) },
                        {
                          id: 'delete',
                          label: 'Delete client',
                          tone: 'danger',
                          separated: true,
                          onSelect: () => {
                            setSelectedClient(client);
                            setShowDeleteModal(true);
                          },
                        },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Panel>

      {/* Create client */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create OAuth client"
        size="lg"
        footer={
          <>
            <Button onClick={() => setShowCreateModal(false)}>Cancel</Button>
            <Button
              type="submit"
              form="create-client-form"
              variant="solid"
              isLoading={createMutation.isPending}
              loadingLabel="Creating client"
            >
              Create client
            </Button>
          </>
        }
      >
        <form
          id="create-client-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newClient.name.trim()) {
              setCreateTab('general');
              setCreateNameError('Enter a name for the application.');
              return;
            }
            setCreateNameError('');
            createMutation.mutate(newClient);
          }}
          className="grid gap-4"
        >
          {createMutation.isError && (
            <Alert variant="danger">
              The client was not created. {getErrorMessage(createMutation.error, 'Check the configuration and try again.')}
            </Alert>
          )}
          <ClientFormEditor
            form={newClient}
            onChange={(form) => {
              setNewClient(form);
              if (form.name.trim()) setCreateNameError('');
            }}
            activeTab={createTab}
            onTabChange={setCreateTab}
            nameError={createNameError || undefined}
          />
        </form>
      </Modal>

      {/* Credentials, shown once */}
      <Modal
        isOpen={showSecretModal}
        onClose={closeSecretModal}
        dismissible={!newSecret}
        title={secretReason === 'rotated' ? 'Client secret rotated' : 'Client created'}
        footer={
          <Button variant="solid" onClick={closeSecretModal}>
            {newSecret ? 'I have saved it' : 'Close'}
          </Button>
        }
      >
        {selectedClient && (
          <>
            <CopyField label="Client ID" value={selectedClient.client_id} copyLabel="client ID" />
            {newSecret ? (
              <Secret message="Copy this secret now. You won't be able to see it again. If it is lost, rotate the secret to get a new one.">
                <CopyField label="Client secret" value={newSecret} copyLabel="client secret" wrap />
              </Secret>
            ) : (
              <Alert variant="info">This client authenticates without a secret, so there is nothing to store.</Alert>
            )}
          </>
        )}
      </Modal>

      {/* Client settings */}
      <Modal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        title={selectedClient ? `Settings of ${selectedClient.name}` : 'Client settings'}
        size="lg"
        footer={
          settingsTab === 'config' ? (
            <>
              <Button onClick={() => setShowSettingsModal(false)}>Close</Button>
              <Button
                variant="solid"
                onClick={() => {
                  if (!clientSettings.name.trim()) {
                    setConfigTab('general');
                    setConfigNameError('Enter a name for the application.');
                    return;
                  }
                  setConfigNameError('');
                  updateClientSettingsMutation.mutate();
                }}
                isLoading={updateClientSettingsMutation.isPending}
                loadingLabel="Saving"
              >
                Save changes
              </Button>
            </>
          ) : (
            <Button variant="solid" onClick={() => setShowSettingsModal(false)}>
              Close
            </Button>
          )
        }
      >
        <Tabs
          tabs={SETTINGS_TABS}
          value={settingsTab}
          onChange={setSettingsTab}
          label="Client settings sections"
          idBase={settingsTabsId}
        />

        {settingsTab === 'config' && (
          <TabPanel idBase={settingsTabsId} id="config" className="grid gap-4">
            {updateClientSettingsMutation.isError && (
              <Alert variant="danger">
                The changes were not saved.{' '}
                {getErrorMessage(updateClientSettingsMutation.error, 'Check the configuration and try again.')}
              </Alert>
            )}
            <ClientFormEditor
              form={clientSettings}
              onChange={(form) => {
                setClientSettings(form);
                if (form.name.trim()) setConfigNameError('');
              }}
              showDisabled
              activeTab={configTab}
              onTabChange={setConfigTab}
              nameError={configNameError || undefined}
            />
          </TabPanel>
        )}

        {settingsTab === 'users' && (
          <TabPanel idBase={settingsTabsId} id="users" className="grid gap-3">
            <p className="text-text-muted">
              Admin users are always allowed. Non-admin users must be explicitly authorized.
            </p>
            <Input
              type="search"
              label="Search users"
              hideLabel
              leftIcon={<Search />}
              placeholder="Search users by email or name"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              autoCapitalize="none"
              spellCheck={false}
            />
            <div
              className="max-h-[288px] overflow-auto rounded-md border bg-bg"
              aria-busy={authLoading || usersLoading || undefined}
            >
              {authLoading || usersLoading ? (
                <div className="grid gap-4 p-4">
                  <Skeleton className="w-1/2" />
                  <Skeleton className="w-3/4" />
                  <Skeleton className="w-1/2" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <EmptyState message={userSearch ? `No users match "${userSearch}".` : 'No users.'} />
              ) : (
                <ul>
                  {filteredUsers.map((user) => {
                    const isAuthorized = authorizedUserIds.has(user.id);
                    const isBusy = authorizeUserMutation.isPending || revokeUserMutation.isPending;
                    const rowBusy =
                      (authorizeUserMutation.isPending && authorizeUserMutation.variables?.userId === user.id) ||
                      (revokeUserMutation.isPending && revokeUserMutation.variables?.userId === user.id);
                    return (
                      <li
                        key={user.id}
                        className="flex min-h-row items-center justify-between gap-3 border-b px-3 py-1 last:border-b-0"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate">{user.display_name || user.email}</span>
                          {user.display_name && <span className="truncate text-small text-text-muted">{user.email}</span>}
                          {isAuthorized && !user.is_admin && (
                            <Status tone="success" icon={<CircleCheck />}>
                              Authorized
                            </Status>
                          )}
                        </span>
                        {user.is_admin ? (
                          <Badge>Admin</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant={isAuthorized ? 'danger' : 'default'}
                            disabled={(isBusy && !rowBusy) || !selectedClient}
                            isLoading={rowBusy}
                            loadingLabel={isAuthorized ? 'Revoking' : 'Authorizing'}
                            aria-label={`${isAuthorized ? 'Revoke access for' : 'Authorize'} ${user.email}`}
                            onClick={() => {
                              if (!selectedClient) return;
                              if (isAuthorized) {
                                revokeUserMutation.mutate({ clientId: selectedClient.id, userId: user.id });
                              } else {
                                authorizeUserMutation.mutate({ clientId: selectedClient.id, userId: user.id });
                              }
                            }}
                          >
                            {isAuthorized ? 'Revoke access' : 'Authorize user'}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </TabPanel>
        )}

        {settingsTab === 'background' && (
          <TabPanel idBase={settingsTabsId} id="background" className="grid gap-4">
            <p className="text-text-muted">
              Upload a background image for this client's login page. Max 10 MB. Accepts JPEG, PNG, GIF, and WebP.
            </p>
            {bgStatus && <Alert variant={bgStatus.type === 'error' ? 'danger' : 'success'}>{bgStatus.message}</Alert>}
            {liveClient?.login_background_uri ? (
              <img
                src={liveClient.login_background_uri}
                alt="Current login background"
                className="max-h-[192px] w-full rounded-lg border object-cover"
              />
            ) : (
              <p className="text-small text-text-muted">No background image. The sign-in page shows the default backdrop.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={cn(
                  'inline-flex h-control-lg items-center rounded-md border px-3 font-medium sm:h-control-md',
                  'focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus',
                  uploadBackgroundMutation.isPending
                    ? 'cursor-not-allowed border-border text-text-subtle'
                    : 'cursor-pointer border-border-strong hover:bg-bg-hover'
                )}
                aria-busy={uploadBackgroundMutation.isPending || undefined}
              >
                {uploadBackgroundMutation.isPending
                  ? 'Uploading'
                  : liveClient?.login_background_uri ? 'Replace image' : 'Upload image'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  className="sr-only"
                  disabled={uploadBackgroundMutation.isPending}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file && selectedClient) {
                      setBgStatus(null);
                      if (file.size > 10 * 1024 * 1024) {
                        setBgStatus({ type: 'error', message: 'File too large. Maximum size is 10 MB' });
                        e.target.value = '';
                        return;
                      }
                      uploadBackgroundMutation.mutate({ clientId: selectedClient.id, file });
                    }
                    e.target.value = '';
                  }}
                />
              </label>
              {liveClient?.login_background_uri && (
                <Button
                  variant="danger"
                  onClick={() => selectedClient && removeBackgroundMutation.mutate(selectedClient.id)}
                  isLoading={removeBackgroundMutation.isPending}
                  loadingLabel="Removing background"
                >
                  Remove background
                </Button>
              )}
            </div>
          </TabPanel>
        )}
      </Modal>

      {/* Rotate secret */}
      <ConfirmDialog
        isOpen={Boolean(clientToRotate)}
        onClose={() => setClientToRotate(null)}
        onConfirm={() => {
          if (!clientToRotate) return;
          setSelectedClient(clientToRotate);
          rotateMutation.mutate(clientToRotate.id);
        }}
        title={`Rotate secret of '${clientToRotate?.name}'`}
        description="The current secret stops working immediately and the application needs the new one. This cannot be undone."
        confirmLabel="Rotate secret"
        confirmingLabel="Rotating secret"
        tone="irreversible"
        isLoading={rotateMutation.isPending}
      />

      {/* Delete client */}
      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedClient && deleteMutation.mutate(selectedClient.id)}
        title={`Delete client '${selectedClient?.name}'`}
        description="This will invalidate all tokens. This cannot be undone."
        confirmLabel="Delete client"
        confirmingLabel="Deleting client"
        tone="irreversible"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
