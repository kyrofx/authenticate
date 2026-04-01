import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus, Copy, RefreshCw, Trash2, Check, Settings, Upload, X,
  Shield, Key, Globe, Smartphone, Monitor, Server, Tv, ChevronDown,
  AlertCircle, CheckCircle,
} from 'lucide-react';
import {
  Button, Input, Card, CardHeader, CardTitle, CardDescription,
  CardContent, CardFooter, Badge, Modal,
} from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatDate } from '@/lib/utils';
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
      onClick={onClick}
      className={`flex items-center gap-2 px-3 py-2 rounded border text-sm transition-all ${
        active
          ? 'bg-accent-muted border-accent text-accent'
          : 'bg-bg-subtle border-border-default text-fg-muted hover:border-fg-subtle'
      }`}
    >
      {Icon && <Icon className="h-3.5 w-3.5" />}
      {children}
    </button>
  );
}

function UriListEditor({
  label,
  uris,
  onChange,
  placeholder,
}: {
  label: string;
  uris: string[];
  onChange: (uris: string[]) => void;
  placeholder?: string;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-sm text-fg-muted">{label}</label>
      {uris.map((uri, i) => (
        <div key={i} className="flex gap-2">
          <Input
            value={uri}
            onChange={(e) => {
              const next = [...uris];
              next[i] = e.target.value;
              onChange(next);
            }}
            placeholder={placeholder || 'https://example.com/callback'}
            className="font-mono text-xs"
          />
          {uris.length > 1 && (
            <button
              type="button"
              onClick={() => onChange(uris.filter((_, j) => j !== i))}
              className="p-2 text-fg-muted hover:text-error rounded"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...uris, ''])}
        className="text-xs text-accent hover:text-accent-hover"
      >
        + Add URI
      </button>
    </div>
  );
}

function SectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs uppercase tracking-wider text-fg-subtle font-medium pb-2 border-b border-border-muted">
      {children}
    </h3>
  );
}

function ClientFormEditor({
  form,
  onChange,
  showDisabled,
}: {
  form: ClientFormData;
  onChange: (form: ClientFormData) => void;
  showDisabled?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<'general' | 'oauth' | 'tokens' | 'advanced'>('general');

  const tabs = [
    { id: 'general' as const, label: 'General' },
    { id: 'oauth' as const, label: 'OAuth Flows' },
    { id: 'tokens' as const, label: 'Tokens & Auth' },
    { id: 'advanced' as const, label: 'Advanced' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex border-b border-border-muted">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 text-sm transition-colors border-b-2 -mb-px ${
              activeTab === tab.id
                ? 'border-accent text-accent'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'general' && (
        <div className="space-y-4">
          <Input
            label="Application Name"
            value={form.name}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
            required
            placeholder="My Application"
          />
          <Input
            label="Description"
            value={form.description}
            onChange={(e) => onChange({ ...form, description: e.target.value })}
            placeholder="What does this application do?"
          />
          <div>
            <label className="block text-sm text-fg-muted mb-2">Application Type</label>
            <div className="flex gap-3">
              <ToggleChip
                active={form.applicationType === 'web'}
                onClick={() => onChange({ ...form, applicationType: 'web' })}
                icon={Globe}
              >
                Web Application
              </ToggleChip>
              <ToggleChip
                active={form.applicationType === 'native'}
                onClick={() => onChange({ ...form, applicationType: 'native' })}
                icon={Smartphone}
              >
                Native / Mobile
              </ToggleChip>
            </div>
          </div>
          <UriListEditor
            label="Redirect URIs"
            uris={form.redirectUris}
            onChange={(uris) => onChange({ ...form, redirectUris: uris })}
            placeholder={form.applicationType === 'native' ? 'com.example.app://callback' : 'https://example.com/callback'}
          />
          <UriListEditor
            label="Post-Logout Redirect URIs"
            uris={form.postLogoutRedirectUris.length > 0 ? form.postLogoutRedirectUris : ['']}
            onChange={(uris) => onChange({ ...form, postLogoutRedirectUris: uris.filter(u => u.trim()) })}
            placeholder="https://example.com"
          />
          <div className="space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isFirstParty}
                onChange={(e) => onChange({ ...form, isFirstParty: e.target.checked })}
              />
              <span className="text-sm">First-party application</span>
            </label>
            <p className="text-xs text-fg-subtle ml-6">Skips user consent screen</p>
          </div>
          {showDisabled && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isDisabled}
                onChange={(e) => onChange({ ...form, isDisabled: e.target.checked })}
              />
              <span className="text-sm">Disabled</span>
            </label>
          )}
        </div>
      )}

      {activeTab === 'oauth' && (
        <div className="space-y-5">
          <div className="space-y-3">
            <SectionHeader>Grant Types</SectionHeader>
            <div className="grid grid-cols-1 gap-2">
              {Object.entries(GRANT_TYPE_INFO).map(([type, info]) => {
                const active = form.grantTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? form.grantTypes.filter((g) => g !== type)
                        : [...form.grantTypes, type];
                      onChange({ ...form, grantTypes: next });
                    }}
                    className={`flex items-start gap-3 p-3 rounded border text-left transition-all ${
                      active
                        ? 'bg-accent-muted/50 border-accent'
                        : 'bg-bg-subtle border-border-default hover:border-fg-subtle'
                    }`}
                  >
                    <info.icon className={`h-4 w-4 mt-0.5 shrink-0 ${active ? 'text-accent' : 'text-fg-subtle'}`} />
                    <div>
                      <div className={`text-sm font-medium ${active ? 'text-accent' : 'text-fg'}`}>
                        {info.label}
                      </div>
                      <div className="text-xs text-fg-muted">{info.description}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3">
            <SectionHeader>Response Types</SectionHeader>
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

          <div>
            <SectionHeader>Scopes</SectionHeader>
            <Input
              value={form.scope}
              onChange={(e) => onChange({ ...form, scope: e.target.value })}
              placeholder="openid profile email offline_access"
              className="mt-2 font-mono text-xs"
            />
            <div className="flex flex-wrap gap-1 mt-2">
              {['openid', 'profile', 'email', 'offline_access'].map((s) => {
                const active = form.scope.split(' ').includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      const scopes = form.scope.split(' ').filter(Boolean);
                      const next = active
                        ? scopes.filter((x) => x !== s)
                        : [...scopes, s];
                      onChange({ ...form, scope: next.join(' ') });
                    }}
                    className={`text-xs px-2 py-0.5 rounded border transition-colors ${
                      active ? 'bg-accent-muted text-accent border-accent' : 'text-fg-muted border-border hover:border-fg-subtle'
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'tokens' && (
        <div className="space-y-5">
          <div className="space-y-3">
            <SectionHeader>Authentication Method</SectionHeader>
            <div className="space-y-2">
              {Object.entries(AUTH_METHOD_INFO).map(([method, info]) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => onChange({ ...form, tokenEndpointAuthMethod: method })}
                  className={`w-full flex items-start gap-3 p-3 rounded border text-left transition-all ${
                    form.tokenEndpointAuthMethod === method
                      ? 'bg-accent-muted/50 border-accent'
                      : 'bg-bg-subtle border-border-default hover:border-fg-subtle'
                  }`}
                >
                  <div className={`w-3 h-3 rounded-full border-2 mt-1 shrink-0 ${
                    form.tokenEndpointAuthMethod === method ? 'border-accent bg-accent' : 'border-fg-subtle'
                  }`} />
                  <div>
                    <div className={`text-sm font-medium ${form.tokenEndpointAuthMethod === method ? 'text-accent' : 'text-fg'}`}>
                      {info.label}
                    </div>
                    <div className="text-xs text-fg-muted">{info.description}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <SectionHeader>PKCE</SectionHeader>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.requirePkce}
                onChange={(e) => onChange({ ...form, requirePkce: e.target.checked })}
              />
              <span className="text-sm">Require PKCE (S256)</span>
            </label>
            <p className="text-xs text-fg-subtle">Recommended for all authorization code flows</p>
          </div>

          <div className="space-y-3">
            <SectionHeader>Token Lifetimes</SectionHeader>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-fg-muted mb-1">Access Token TTL (seconds)</label>
                <Input
                  type="number"
                  value={form.accessTokenTtl || ''}
                  onChange={(e) =>
                    onChange({ ...form, accessTokenTtl: e.target.value ? Number(e.target.value) : null })
                  }
                  placeholder="3600 (default)"
                  min={60}
                  max={86400}
                />
              </div>
              <div>
                <label className="block text-xs text-fg-muted mb-1">Refresh Token TTL (seconds)</label>
                <Input
                  type="number"
                  value={form.refreshTokenTtl || ''}
                  onChange={(e) =>
                    onChange({ ...form, refreshTokenTtl: e.target.value ? Number(e.target.value) : null })
                  }
                  placeholder="1209600 (default)"
                  min={3600}
                  max={31536000}
                />
              </div>
            </div>
            <p className="text-xs text-fg-subtle">Leave empty to use server defaults (1h access, 14d refresh)</p>
          </div>
        </div>
      )}

      {activeTab === 'advanced' && (
        <div className="space-y-5">
          {form.tokenEndpointAuthMethod === 'private_key_jwt' && (
            <div>
              <SectionHeader>JWKS URI</SectionHeader>
              <Input
                value={form.jwksUri || ''}
                onChange={(e) => onChange({ ...form, jwksUri: e.target.value || null })}
                placeholder="https://example.com/.well-known/jwks.json"
                className="mt-2 font-mono text-xs"
              />
              <p className="text-xs text-fg-subtle mt-1">
                Required for private_key_jwt authentication
              </p>
            </div>
          )}
          <div>
            <SectionHeader>Backchannel Logout URI</SectionHeader>
            <Input
              value={form.backchannelLogoutUri || ''}
              onChange={(e) => onChange({ ...form, backchannelLogoutUri: e.target.value || null })}
              placeholder="https://example.com/backchannel-logout"
              className="mt-2 font-mono text-xs"
            />
            <p className="text-xs text-fg-subtle mt-1">
              Receives a logout token when a user ends their session
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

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
  const [settingsTab, setSettingsTab] = useState<'config' | 'users' | 'background'>('config');
  const [newClient, setNewClient] = useState<ClientFormData>({ ...DEFAULT_FORM });
  const [clientSettings, setClientSettings] = useState<ClientFormData>({ ...DEFAULT_FORM });
  const [search, setSearch] = useState('');
  const [bgStatus, setBgStatus] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['clients'],
    queryFn: () => api.admin.clients.list({ limit: 100 }),
  });

  const { data: usersData } = useQuery({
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
      setShowSecretModal(true);
      setNewClient({ ...DEFAULT_FORM });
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
    },
  });

  const authorizeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.authorizeUser(clientId, userId),
    onSuccess: () => refetchAuthorizations(),
  });

  const revokeUserMutation = useMutation({
    mutationFn: ({ clientId, userId }: { clientId: string; userId: string }) =>
      api.admin.clients.revokeUser(clientId, userId),
    onSuccess: () => refetchAuthorizations(),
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

  const filteredClients = clients.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.client_id.toLowerCase().includes(q);
  });

  const grantTypeLabel = (gt: string) => GRANT_TYPE_INFO[gt]?.label || gt;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-serif">OAuth Clients</h1>
          <p className="text-fg-muted mt-1">{clients.length} registered applications</p>
        </div>
        <Button onClick={() => { setNewClient({ ...DEFAULT_FORM }); setShowCreateModal(true); }}>
          <Plus className="h-4 w-4 mr-2" />
          New Client
        </Button>
      </div>

      {clients.length > 5 && (
        <Input
          type="search"
          placeholder="Search clients..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      )}

      {isLoading ? (
        <div className="text-center py-12 text-fg-muted">Loading...</div>
      ) : filteredClients.length === 0 ? (
        <Card className="text-center py-12">
          <p className="text-fg-muted">
            {search ? 'No clients match your search' : 'No OAuth clients registered yet'}
          </p>
          {!search && (
            <Button className="mt-4" onClick={() => setShowCreateModal(true)}>
              Create your first client
            </Button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredClients.map((client) => (
            <Card key={client.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {client.logo_uri ? (
                      <img src={client.logo_uri} alt={client.name} className="w-10 h-10 rounded-sm" />
                    ) : (
                      <div className="w-10 h-10 rounded-sm bg-accent-muted flex items-center justify-center text-accent font-medium">
                        {client.name[0].toUpperCase()}
                      </div>
                    )}
                    <div>
                      <CardTitle className="text-base">{client.name}</CardTitle>
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {client.is_first_party && <Badge variant="default">First Party</Badge>}
                        {client.application_type === 'native' && <Badge variant="muted">Native</Badge>}
                        {client.is_disabled && <Badge variant="error">Disabled</Badge>}
                      </div>
                    </div>
                  </div>
                </div>
                {client.description && <CardDescription>{client.description}</CardDescription>}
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
                        {copiedId === client.id ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4 text-fg-muted" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <p className="text-fg-muted text-xs uppercase tracking-wide mb-1">Grant Types</p>
                    <div className="flex flex-wrap gap-1">
                      {client.grant_types.map((gt) => (
                        <Badge key={gt} variant="muted">{grantTypeLabel(gt)}</Badge>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-fg-muted text-xs uppercase tracking-wide mb-1">Auth Method</p>
                    <span className="text-xs text-fg-muted">
                      {AUTH_METHOD_INFO[client.token_endpoint_auth_method]?.label || client.token_endpoint_auth_method}
                    </span>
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
                      setClientSettings(clientToForm(client));
                      setSettingsTab('config');
                      setUserSearch('');
                      setBgStatus(null);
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

      {/* Create Client Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create OAuth Client"
        description="Register a new application"
        className="max-w-2xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newClient);
          }}
          className="space-y-4"
        >
          <ClientFormEditor form={newClient} onChange={setNewClient} />
          <div className="flex justify-end gap-2 pt-4 border-t border-border-muted">
            <Button type="button" variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Create Client
            </Button>
          </div>
        </form>
      </Modal>

      {/* Secret Modal */}
      <Modal
        isOpen={showSecretModal}
        onClose={() => { setShowSecretModal(false); setNewSecret(''); }}
        title="Client Secret"
        description="Copy this secret now. You won't be able to see it again."
      >
        <div className="space-y-4">
          {selectedClient && (
            <div className="bg-bg-subtle border border-border rounded p-4">
              <p className="text-xs text-fg-muted uppercase tracking-wide mb-2">Client ID</p>
              <div className="flex items-center gap-2 mb-4">
                <code className="flex-1 font-mono text-sm break-all">{selectedClient.client_id}</code>
                <button onClick={() => copyToClipboard(selectedClient.client_id, 'client-id')} className="p-2 hover:bg-bg-elevated rounded">
                  {copiedId === 'client-id' ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4 text-fg-muted" />}
                </button>
              </div>
              <p className="text-xs text-fg-muted uppercase tracking-wide mb-2">Client Secret</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-sm break-all">{newSecret}</code>
                <button onClick={() => copyToClipboard(newSecret, 'secret')} className="p-2 hover:bg-bg-elevated rounded">
                  {copiedId === 'secret' ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4 text-fg-muted" />}
                </button>
              </div>
            </div>
          )}
          <Button className="w-full" onClick={() => { setShowSecretModal(false); setNewSecret(''); }}>
            Done
          </Button>
        </div>
      </Modal>

      {/* Settings Modal */}
      <Modal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        title={selectedClient ? selectedClient.name : 'Client Settings'}
        description="Configure client settings, manage authorized users, and customize appearance."
        className="max-w-2xl"
      >
        <div className="space-y-4">
          <div className="flex border-b border-border-muted -mt-2">
            {(['config', 'users', 'background'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSettingsTab(tab)}
                className={`px-4 py-2 text-sm transition-colors border-b-2 -mb-px capitalize ${
                  settingsTab === tab
                    ? 'border-accent text-accent'
                    : 'border-transparent text-fg-muted hover:text-fg'
                }`}
              >
                {tab === 'config' ? 'Configuration' : tab === 'users' ? 'Authorized Users' : 'Branding'}
              </button>
            ))}
          </div>

          {settingsTab === 'config' && (
            <div className="space-y-4">
              <ClientFormEditor form={clientSettings} onChange={setClientSettings} showDisabled />
              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => updateClientSettingsMutation.mutate()}
                  isLoading={updateClientSettingsMutation.isPending}
                >
                  Save Changes
                </Button>
              </div>
            </div>
          )}

          {settingsTab === 'users' && (
            <div className="space-y-3">
              <p className="text-xs text-fg-muted">
                Admin users are always allowed. Non-admin users must be explicitly authorized.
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
                      const isBusy = authorizeUserMutation.isPending || revokeUserMutation.isPending;
                      return (
                        <div key={user.id} className="p-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm truncate">{user.display_name || user.email}</div>
                            <div className="text-xs text-fg-muted truncate">{user.email}</div>
                          </div>
                          {user.is_admin ? (
                            <Badge variant="default">Admin</Badge>
                          ) : (
                            <Button
                              size="sm"
                              variant={isAuthorized ? 'secondary' : 'primary'}
                              disabled={isBusy || !selectedClient}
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
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {settingsTab === 'background' && (
            <div className="space-y-4">
              <p className="text-xs text-fg-muted">
                Upload a background image for this client's login page. Max 10 MB. Accepts JPEG, PNG, GIF, and WebP.
              </p>
              {bgStatus && (
                <div className={`flex items-center gap-2 px-3 py-2 rounded-sm text-sm ${
                  bgStatus.type === 'error'
                    ? 'bg-error-muted border border-error text-error'
                    : 'bg-accent-muted border border-accent text-accent'
                }`}>
                  {bgStatus.type === 'error' ? <AlertCircle className="h-4 w-4 shrink-0" /> : <CheckCircle className="h-4 w-4 shrink-0" />}
                  {bgStatus.message}
                </div>
              )}
              {selectedClient?.login_background_uri && (
                <div className="relative inline-block w-full">
                  <img
                    src={selectedClient.login_background_uri}
                    alt="Login background"
                    className="w-full max-h-40 object-cover rounded border border-border-default"
                  />
                  <button
                    onClick={() => selectedClient && removeBackgroundMutation.mutate(selectedClient.id)}
                    disabled={removeBackgroundMutation.isPending}
                    className="absolute top-2 right-2 p-1.5 bg-bg-base/80 rounded hover:bg-error/20 disabled:opacity-50"
                    title="Remove background"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              <label className={`flex items-center gap-2 ${uploadBackgroundMutation.isPending ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}>
                <div className="flex items-center gap-2 px-4 py-2.5 bg-bg-subtle border border-border-default rounded text-sm hover:bg-bg-base transition-colors">
                  <Upload className="h-4 w-4 text-fg-muted" />
                  <span>
                    {uploadBackgroundMutation.isPending
                      ? 'Uploading...'
                      : selectedClient?.login_background_uri ? 'Replace image' : 'Upload image'}
                  </span>
                </div>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  className="hidden"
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
            </div>
          )}
        </div>
      </Modal>

      {/* Delete Modal */}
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
