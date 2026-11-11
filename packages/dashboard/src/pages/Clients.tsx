import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus, RefreshCw, Trash2, Check, Settings, Upload, X, Search, Loader2,
  Shield, Globe, Smartphone, Monitor, Server, Tv, AppWindow,
  CircleCheck, CircleSlash, Users as UsersIcon,
} from 'lucide-react';
import {
  Alert, Avatar, Button, IconButton, Input, Switch, Card, CardHeader, CardTitle, CardDescription,
  CardContent, CardFooter, Badge, Modal, ConfirmDialog, CopyButton, CopyField, SecretPanel,
  EmptyState, ErrorState, PageHeader, Skeleton, Tabs, TabPanel, toast,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { cn, formatDate, getErrorMessage } from '@/lib/utils';
import type { OAuthClient } from '@/types';

const GRANT_TYPE_INFO: Record<string, { label: string; description: string; icon: typeof Globe }> = {
  authorization_code: { label: 'Authorization Code', description: 'Standard web/mobile flow with PKCE', icon: Globe },
  implicit: { label: 'Implicit', description: 'Legacy browser-based flow (deprecated)', icon: Monitor },
  refresh_token: { label: 'Refresh Token', description: 'Exchange refresh tokens for new access tokens', icon: RefreshCw },
  client_credentials: { label: 'Client Credentials', description: 'Server-to-server with no user context', icon: Server },
  'urn:ietf:params:oauth:grant-type:device_code': { label: 'Device Code', description: 'For TVs, CLI tools, IoT devices', icon: Tv },
  'urn:openid:params:grant-type:ciba': { label: 'CIBA', description: 'Backchannel auth initiated by relying party', icon: Smartphone },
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

function ToggleChip({
  active,
  onClick,
  children,
  icon: Icon,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  icon?: typeof Globe;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm transition-colors duration-normal',
        active
          ? 'border-accent-border bg-accent-muted font-medium text-fg'
          : 'border-border bg-bg-subtle text-fg-muted hover:border-border-strong hover:text-fg'
      )}
    >
      {active ? (
        <Check className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
      ) : (
        Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {children}
    </button>
  );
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
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-fg">{label}</legend>
      {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
      {uris.map((uri, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <Input
            label={`${label} ${i + 1}`}
            hideLabel
            value={uri}
            onChange={(e) => {
              const next = [...uris];
              next[i] = e.target.value;
              onChange(next);
            }}
            placeholder={placeholder || 'https://example.com/callback'}
            className="font-mono text-xs"
            wrapperClassName="flex-1"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
          />
          {uris.length > 1 && (
            <IconButton
              tone="danger"
              label={`Remove ${label} ${i + 1}`}
              icon={<X />}
              onClick={() => onChange(uris.filter((_, j) => j !== i))}
            />
          )}
        </div>
      ))}
      <Button variant="ghost" size="sm" icon={<Plus />} onClick={() => onChange([...uris, ''])} className="-ml-2">
        Add URI
      </Button>
    </fieldset>
  );
}

function SectionHeader({ children, hint }: { children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-sans text-sm font-medium tracking-normal text-fg">{children}</h3>
      {hint && <p className="mt-0.5 text-xs text-fg-subtle">{hint}</p>}
    </div>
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
    <div className="space-y-5">
      <Tabs tabs={FORM_TABS} value={activeTab} onChange={onTabChange} label="Client configuration" idBase={idBase} />

      {activeTab === 'general' && (
        <TabPanel idBase={idBase} id="general" className="space-y-5">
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
          <fieldset>
            <legend className="text-sm font-medium text-fg">Application type</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              <ToggleChip
                active={form.applicationType === 'web'}
                onClick={() => onChange({ ...form, applicationType: 'web' })}
                icon={Globe}
              >
                Web application
              </ToggleChip>
              <ToggleChip
                active={form.applicationType === 'native'}
                onClick={() => onChange({ ...form, applicationType: 'native' })}
                icon={Smartphone}
              >
                Native / mobile
              </ToggleChip>
            </div>
          </fieldset>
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
          <div className="space-y-4 rounded-md border border-border-muted p-3.5">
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
        <TabPanel idBase={idBase} id="oauth" className="space-y-6">
          <div className="space-y-3">
            <SectionHeader hint="Select every flow this client may use.">Grant types</SectionHeader>
            <div className="grid grid-cols-1 gap-2">
              {Object.entries(GRANT_TYPE_INFO).map(([type, info]) => {
                const active = form.grantTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    role="checkbox"
                    aria-checked={active}
                    onClick={() => {
                      const next = active
                        ? form.grantTypes.filter((g) => g !== type)
                        : [...form.grantTypes, type];
                      onChange({ ...form, grantTypes: next });
                    }}
                    className={cn(
                      'flex items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-colors duration-normal',
                      active
                        ? 'border-accent-border bg-accent-muted'
                        : 'border-border bg-bg-subtle hover:border-border-strong'
                    )}
                  >
                    <info.icon
                      className={cn('mt-0.5 h-4 w-4 shrink-0', active ? 'text-accent-text' : 'text-fg-subtle')}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-fg">{info.label}</span>
                      <span className="block text-xs text-fg-muted">{info.description}</span>
                    </span>
                    <span
                      className={cn(
                        'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border',
                        active ? 'border-accent bg-accent text-accent-fg' : 'border-border-strong'
                      )}
                      aria-hidden="true"
                    >
                      {active && <Check className="h-3 w-3" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <SectionHeader>Response types</SectionHeader>
            <div className="flex flex-wrap gap-2">
              {Object.entries(RESPONSE_TYPE_INFO).map(([type, label]) => (
                <ToggleChip
                  key={type}
                  active={form.responseTypes.includes(type)}
                  onClick={() => {
                    const next = form.responseTypes.includes(type)
                      ? form.responseTypes.filter((r) => r !== type)
                      : [...form.responseTypes, type];
                    onChange({ ...form, responseTypes: next });
                  }}
                >
                  {label}
                </ToggleChip>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Input
              label="Scopes"
              hint="Space-separated. Use the shortcuts below for the standard OpenID scopes."
              value={form.scope}
              onChange={(e) => onChange({ ...form, scope: e.target.value })}
              placeholder="openid profile email offline_access"
              className="font-mono text-xs"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Standard scopes">
              {['openid', 'profile', 'email', 'offline_access'].map((s) => {
                const active = form.scope.split(' ').includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const scopes = form.scope.split(' ').filter(Boolean);
                      const next = active
                        ? scopes.filter((x) => x !== s)
                        : [...scopes, s];
                      onChange({ ...form, scope: next.join(' ') });
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 font-mono text-xs transition-colors duration-normal',
                      active
                        ? 'border-accent-border bg-accent-muted text-fg'
                        : 'border-border text-fg-muted hover:border-border-strong hover:text-fg'
                    )}
                  >
                    {active && <Check className="h-3 w-3 text-accent-text" aria-hidden="true" />}
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
        </TabPanel>
      )}

      {activeTab === 'tokens' && (
        <TabPanel idBase={idBase} id="tokens" className="space-y-6">
          <div className="space-y-3">
            <SectionHeader hint="How the client proves its identity at the token endpoint.">
              Authentication method
            </SectionHeader>
            <div className="space-y-2" role="radiogroup" aria-label="Authentication method">
              {Object.entries(AUTH_METHOD_INFO).map(([method, info]) => {
                const selected = form.tokenEndpointAuthMethod === method;
                return (
                  <button
                    key={method}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChange({ ...form, tokenEndpointAuthMethod: method })}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left transition-colors duration-normal',
                      selected
                        ? 'border-accent-border bg-accent-muted'
                        : 'border-border bg-bg-subtle hover:border-border-strong'
                    )}
                  >
                    <span
                      className={cn(
                        'mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2',
                        selected ? 'border-accent' : 'border-border-strong'
                      )}
                      aria-hidden="true"
                    >
                      {selected && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-fg">{info.label}</span>
                      <span className="block text-xs text-fg-muted">{info.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-md border border-border-muted p-3.5">
            <Switch
              checked={form.requirePkce}
              onChange={(checked) => onChange({ ...form, requirePkce: checked })}
              label="Require PKCE (S256)"
              description="Recommended for all authorization code flows"
            />
          </div>

          <div className="space-y-3">
            <SectionHeader hint="Leave empty to use server defaults (1h access, 14d refresh)">
              Token lifetimes
            </SectionHeader>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="Access token TTL (seconds)"
                type="number"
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
          </div>
        </TabPanel>
      )}

      {activeTab === 'advanced' && (
        <TabPanel idBase={idBase} id="advanced" className="space-y-5">
          {form.tokenEndpointAuthMethod === 'private_key_jwt' && (
            <Input
              label="JWKS URI"
              value={form.jwksUri || ''}
              onChange={(e) => onChange({ ...form, jwksUri: e.target.value || null })}
              placeholder="https://example.com/.well-known/jwks.json"
              className="font-mono text-xs"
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
            value={form.backchannelLogoutUri || ''}
            onChange={(e) => onChange({ ...form, backchannelLogoutUri: e.target.value || null })}
            placeholder="https://example.com/backchannel-logout"
            className="font-mono text-xs"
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
      toast.error('Could not rotate the secret', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.clients.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setShowDeleteModal(false);
      setSelectedClient(null);
      toast.success('Client deleted');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('Could not delete the client', { description: getErrorMessage(err, 'Try again.') });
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
      toast.success('Client settings saved');
    },
  });

  const authorizeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.authorizeUser(clientId, userId),
    onSuccess: () => {
      refetchAuthorizations();
      toast.success('User authorized');
    },
    onError: (err) => toast.error('Could not authorize the user', { description: getErrorMessage(err, 'Try again.') }),
  });

  const revokeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.revokeUser(clientId, userId),
    onSuccess: () => {
      refetchAuthorizations();
      toast.success('Access revoked');
    },
    onError: (err) => toast.error('Could not revoke access', { description: getErrorMessage(err, 'Try again.') }),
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
        description={
          isLoading
            ? 'Applications that sign users in through Aegis.'
            : `${clients.length} registered ${clients.length === 1 ? 'application' : 'applications'}`
        }
        actions={
          <Button icon={<Plus />} onClick={openCreate}>
            New client
          </Button>
        }
      />

      {clients.length > 5 && (
        <Input
          type="search"
          label="Search clients"
          hideLabel
          leftIcon={<Search />}
          placeholder="Search clients..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          wrapperClassName="max-w-sm"
          autoCapitalize="none"
          spellCheck={false}
        />
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="space-y-4 p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-5 w-2/3" />
            </Card>
          ))}
        </div>
      ) : isError ? (
        <Card>
          <ErrorState title="Clients did not load" onRetry={() => refetch()} isRetrying={isFetching} />
        </Card>
      ) : filteredClients.length === 0 ? (
        <Card>
          {search ? (
            <EmptyState
              icon={<Search />}
              title="No clients match your search"
              description="Search covers the client name and client ID."
              action={
                <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<AppWindow />}
              title="No OAuth clients registered yet"
              description="A client is an application that signs users in through Aegis. Create one here, or let Quickstart set one up with sensible defaults."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button icon={<Plus />} onClick={openCreate}>
                    Create your first client
                  </Button>
                  <Link
                    to="/dashboard/quickstart"
                    className="inline-flex h-9 items-center rounded-md border border-border bg-bg-surface px-3.5 text-sm font-medium text-fg transition-colors hover:border-border-strong hover:bg-bg-subtle"
                  >
                    Open Quickstart
                  </Link>
                </div>
              }
            />
          )}
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredClients.map((client) => (
            <li key={client.id} className="min-w-0">
              <Card className="flex h-full flex-col">
                <CardHeader>
                  <div className="flex items-start gap-3">
                    {client.logo_uri ? (
                      <img
                        src={client.logo_uri}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-md border border-border-muted object-cover"
                      />
                    ) : (
                      <Avatar name={client.name} size="lg" />
                    )}
                    <div className="min-w-0 flex-1">
                      <CardTitle className="truncate">{client.name}</CardTitle>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {client.is_first_party && <Badge variant="default">First party</Badge>}
                        {client.application_type === 'native' && <Badge variant="muted">Native</Badge>}
                        {client.is_disabled && (
                          <Badge variant="error" icon={<CircleSlash />}>
                            Disabled
                          </Badge>
                        )}
                        {!client.is_first_party && client.application_type !== 'native' && !client.is_disabled && (
                          <Badge variant="muted">Web</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                  {client.description && <CardDescription className="mt-3">{client.description}</CardDescription>}
                </CardHeader>
                <CardContent className="flex-1">
                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="mb-1 text-xs font-medium text-fg-subtle">Client ID</dt>
                      <dd className="code-well flex items-center gap-1 py-0.5 pl-2.5 pr-1">
                        <code className="min-w-0 flex-1 truncate text-fg">{client.client_id}</code>
                        <CopyButton value={client.client_id} label="client ID" />
                      </dd>
                    </div>
                    <div>
                      <dt className="mb-1 text-xs font-medium text-fg-subtle">Grant types</dt>
                      <dd className="flex flex-wrap gap-1">
                        {client.grant_types.map((gt) => (
                          <Badge key={gt} variant="muted">{grantTypeLabel(gt)}</Badge>
                        ))}
                      </dd>
                    </div>
                    <div className="flex gap-6">
                      <div className="min-w-0 flex-1">
                        <dt className="mb-1 text-xs font-medium text-fg-subtle">Auth method</dt>
                        <dd className="text-xs text-fg-muted">
                          {AUTH_METHOD_INFO[client.token_endpoint_auth_method]?.label || client.token_endpoint_auth_method}
                        </dd>
                      </div>
                      <div className="shrink-0">
                        <dt className="mb-1 text-xs font-medium text-fg-subtle">Created</dt>
                        <dd className="whitespace-nowrap text-xs text-fg-muted">{formatDate(client.created_at)}</dd>
                      </div>
                    </div>
                  </dl>
                </CardContent>
                <CardFooter className="justify-between gap-2">
                  <Button variant="secondary" size="sm" icon={<Settings />} onClick={() => openSettings(client)}>
                    Settings
                  </Button>
                  <div className="flex items-center gap-0.5">
                    <IconButton
                      size="sm"
                      label={`Rotate secret for ${client.name}`}
                      icon={<RefreshCw />}
                      onClick={() => setClientToRotate(client)}
                    />
                    <IconButton
                      size="sm"
                      tone="danger"
                      label={`Delete ${client.name}`}
                      icon={<Trash2 />}
                      onClick={() => {
                        setSelectedClient(client);
                        setShowDeleteModal(true);
                      }}
                    />
                  </div>
                </CardFooter>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {/* Create client */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create OAuth client"
        description="Register a new application"
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-client-form" isLoading={createMutation.isPending}>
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
              setCreateNameError('Give the application a name.');
              return;
            }
            setCreateNameError('');
            createMutation.mutate(newClient);
          }}
          className="space-y-4"
        >
          {createMutation.isError && (
            <Alert variant="error" title="The client was not created">
              {getErrorMessage(createMutation.error, 'Check the configuration and try again.')}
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
        closeOnBackdrop={false}
        title={secretReason === 'rotated' ? 'New client secret' : 'Client credentials'}
        description={
          newSecret
            ? "Copy this secret now. You won't be able to see it again."
            : 'This client is ready to use.'
        }
        footer={<Button onClick={closeSecretModal}>{newSecret ? 'I have stored the secret' : 'Done'}</Button>}
      >
        {selectedClient && (
          <div className="space-y-4">
            <CopyField label="Client ID" value={selectedClient.client_id} copyLabel="client ID" />
            {newSecret ? (
              <SecretPanel
                title="The client secret is shown once"
                message="Store it in your application's server-side configuration. If you lose it, rotate the secret to get a new one."
              >
                <CopyField label="Client secret" value={newSecret} copyLabel="client secret" />
              </SecretPanel>
            ) : (
              <Alert variant="info" title="No client secret">
                This client authenticates without a secret, so there is nothing to store.
              </Alert>
            )}
          </div>
        )}
      </Modal>

      {/* Client settings */}
      <Modal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        title={selectedClient ? selectedClient.name : 'Client settings'}
        description="Configure client settings, manage authorized users, and customize appearance."
        size="lg"
        footer={
          settingsTab === 'config' ? (
            <>
              <Button variant="secondary" onClick={() => setShowSettingsModal(false)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  if (!clientSettings.name.trim()) {
                    setConfigTab('general');
                    setConfigNameError('Give the application a name.');
                    return;
                  }
                  setConfigNameError('');
                  updateClientSettingsMutation.mutate();
                }}
                isLoading={updateClientSettingsMutation.isPending}
              >
                Save changes
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setShowSettingsModal(false)}>
              Done
            </Button>
          )
        }
      >
        <div className="space-y-5">
          <Tabs
            tabs={SETTINGS_TABS}
            value={settingsTab}
            onChange={setSettingsTab}
            label="Client settings sections"
            idBase={settingsTabsId}
          />

          {settingsTab === 'config' && (
            <TabPanel idBase={settingsTabsId} id="config" className="space-y-4">
              {updateClientSettingsMutation.isError && (
                <Alert variant="error" title="The changes were not saved">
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
            <TabPanel idBase={settingsTabsId} id="users" className="space-y-3">
              <p className="text-sm text-fg-muted">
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
              <div className="scrollbar-thin max-h-72 overflow-auto rounded-md border border-border">
                {authLoading || usersLoading ? (
                  <ul className="divide-y divide-border-muted" aria-hidden="true">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <li key={i} className="flex items-center justify-between gap-3 p-3">
                        <div className="flex-1 space-y-1.5">
                          <Skeleton className="h-3.5 w-1/3" />
                          <Skeleton className="h-3 w-1/2" />
                        </div>
                        <Skeleton className="h-8 w-20" />
                      </li>
                    ))}
                  </ul>
                ) : filteredUsers.length === 0 ? (
                  <EmptyState
                    icon={<UsersIcon />}
                    title="No users found"
                    description={userSearch ? 'Try a different email or name.' : undefined}
                    className="py-8"
                  />
                ) : (
                  <ul className="divide-y divide-border-muted">
                    {filteredUsers.map((user) => {
                      const isAuthorized = authorizedUserIds.has(user.id);
                      const isBusy = authorizeUserMutation.isPending || revokeUserMutation.isPending;
                      const rowBusy =
                        (authorizeUserMutation.isPending && authorizeUserMutation.variables?.userId === user.id) ||
                        (revokeUserMutation.isPending && revokeUserMutation.variables?.userId === user.id);
                      return (
                        <li key={user.id} className="flex items-center justify-between gap-3 p-3">
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 text-sm text-fg">
                              <span className="truncate">{user.display_name || user.email}</span>
                              {isAuthorized && !user.is_admin && (
                                <Badge variant="success" icon={<CircleCheck />}>
                                  Authorized
                                </Badge>
                              )}
                            </p>
                            <p className="truncate text-xs text-fg-muted">{user.email}</p>
                          </div>
                          {user.is_admin ? (
                            <Badge variant="default" icon={<Shield />}>
                              Admin
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant={isAuthorized ? 'destructive' : 'secondary'}
                              className="shrink-0"
                              disabled={(isBusy && !rowBusy) || !selectedClient}
                              isLoading={rowBusy}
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
                              {isAuthorized ? 'Revoke' : 'Authorize'}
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
            <TabPanel idBase={settingsTabsId} id="background" className="space-y-4">
              <p className="text-sm text-fg-muted">
                Upload a background image for this client's login page. Max 10 MB. Accepts JPEG, PNG, GIF, and WebP.
              </p>
              {bgStatus && (
                <Alert variant={bgStatus.type === 'error' ? 'error' : 'success'} title={bgStatus.message} />
              )}
              {liveClient?.login_background_uri ? (
                <div className="relative overflow-hidden rounded-md border border-border">
                  <img
                    src={liveClient.login_background_uri}
                    alt="Current login background"
                    className="max-h-48 w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-28 items-center justify-center rounded-md border border-dashed border-border-strong bg-bg-subtle text-xs text-fg-subtle">
                  No background image. The sign-in page uses the default backdrop.
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={cn(
                    'inline-flex h-9 items-center gap-2 rounded-md border border-border bg-bg-surface px-3.5 text-sm font-medium text-fg transition-colors',
                    'focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-border-focus',
                    uploadBackgroundMutation.isPending
                      ? 'pointer-events-none opacity-60'
                      : 'cursor-pointer hover:border-border-strong hover:bg-bg-subtle'
                  )}
                >
                  {uploadBackgroundMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                  )}
                  <span>
                    {uploadBackgroundMutation.isPending
                      ? 'Uploading...'
                      : liveClient?.login_background_uri ? 'Replace image' : 'Upload image'}
                  </span>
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
                    variant="destructive"
                    icon={<Trash2 />}
                    onClick={() => selectedClient && removeBackgroundMutation.mutate(selectedClient.id)}
                    isLoading={removeBackgroundMutation.isPending}
                  >
                    Remove background
                  </Button>
                )}
              </div>
            </TabPanel>
          )}
        </div>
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
        title="Rotate the client secret?"
        description={`A new secret is generated for ${clientToRotate?.name} and the current one stops working. Update the application's configuration with the new secret straight away.`}
        confirmLabel="Rotate secret"
        destructive
        isLoading={rotateMutation.isPending}
      />

      {/* Delete client */}
      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedClient && deleteMutation.mutate(selectedClient.id)}
        title="Delete client?"
        description={`Are you sure you want to delete ${selectedClient?.name}? This will invalidate all tokens.`}
        confirmLabel="Delete client"
        destructive
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
