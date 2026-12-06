export interface User {
  id: string;
  email: string;
  email_verified: boolean;
  totp_enabled: boolean;
  is_admin: boolean;
  is_disabled: boolean;
  created_at: number;
  last_login_at: number | null;
  // Extended profile fields
  username: string | null;
  display_name: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  phone: string | null;
  locale: string | null;
  timezone: string | null;
  metadata: Record<string, unknown> | null;
  roles: string[];
}

export interface AuthUser {
  id: string;
  email: string;
  emailVerified: boolean;
  totpEnabled: boolean;
  isAdmin: boolean;
  /** False for an account that predates the post-quantum rollout and has not changed its password since. */
  pqSecured: boolean;
  createdAt: number;
  lastLoginAt: number | null;
  username: string | null;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  phone: string | null;
  locale: string | null;
  timezone: string | null;
}

export interface OAuthClient {
  id: string;
  client_id: string;
  name: string;
  description: string | null;
  logo_uri: string | null;
  login_background_uri?: string | null;
  redirect_uris: string[];
  post_logout_redirect_uris: string[];
  grant_types: string[];
  response_types: string[];
  scope: string;
  token_endpoint_auth_method: string;
  require_pkce: boolean;
  is_first_party: boolean;
  is_disabled: boolean;
  application_type: string;
  access_token_ttl: number | null;
  refresh_token_ttl: number | null;
  jwks_uri: string | null;
  backchannel_logout_uri: string | null;
  created_at: number;
  clientSecret?: string;
}

export interface Session {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: number;
  lastUsedAt: number;
  expiresAt: number;
  isCurrent: boolean;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: number;
}

export interface LoginEvent {
  id: string;
  user_id: string | null;
  client_id: string | null;
  success: number;
  failure_reason: string | null;
  ip_address: string | null;
  user_agent: string | null;
  device_type: string | null;
  browser: string | null;
  os: string | null;
  country: string | null;
  city: string | null;
  created_at: number;
}

export interface AnalyticsOverview {
  totalLogins: number;
  successfulLogins: number;
  failedLogins: number;
  uniqueUsers: number;
}

export interface LoginOverTime {
  timestamp: number;
  successful: number;
  failed: number;
}

export interface CountryData {
  country: string;
  count: number;
}

export interface DeviceData {
  device_type: string;
  count: number;
}

export interface BrowserData {
  browser: string;
  count: number;
}

export interface PaginatedResponse<T> {
  total: number;
  limit: number;
  offset: number;
  users?: T[];
  clients?: T[];
  logs?: T[];
  invites?: T[];
  apiKeys?: T[];
}

export interface Role {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
}

export interface Invite {
  id: string;
  code: string;
  email: string | null;
  roles: string[];
  maxUses: number;
  uses: number;
  expiresAt: number | null;
  createdAt: number;
  isDisabled: boolean;
  title: string | null;
  description: string | null;
  clientIds: string[];
  createdBy: {
    id: string;
    email: string;
    displayName: string | null;
  };
}

export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: number | null;
  expiresAt: number | null;
  isDisabled: boolean;
  createdAt: number;
  key?: string; // Only present when newly created
}
