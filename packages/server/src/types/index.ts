export interface User {
  id: string;
  email: string;
  email_verified: number;
  email_verification_token: string | null;
  email_verification_expires: number | null;
  password_hash: string;
  totp_secret: string | null;
  totp_enabled: number;
  recovery_codes: string | null;
  failed_login_attempts: number;
  lockout_until: number | null;
  last_login_at: number | null;
  last_login_ip: string | null;
  password_changed_at: number | null;
  is_admin: number;
  is_disabled: number;
  created_at: number;
  updated_at: number;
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
  metadata: string | null;
  invited_by: string | null;
  // Set for accounts registered through an email-locked invite: sign-in is
  // refused until email_verified = 1.
  email_verification_required: number;
  // OAuth tokens issued at or before this timestamp are treated as revoked.
  tokens_revoked_at: number | null;
  // When the credentials were last set under the post-quantum rollout; null
  // for an account that predates it and has not changed its password since.
  pq_secured_at: number | null;
}

export interface OAuthClient {
  id: string;
  client_id: string;
  client_secret: string | null;
  name: string;
  description: string | null;
  logo_uri: string | null;
  redirect_uris: string;
  post_logout_redirect_uris: string | null;
  grant_types: string;
  response_types: string;
  scope: string;
  token_endpoint_auth_method: string;
  id_token_signed_response_alg: string | null;
  require_pkce: number;
  is_first_party: number;
  is_disabled: number;
  created_at: number;
  updated_at: number;
  created_by: string | null;
  login_background_uri: string | null;
  application_type: string;
  jwks_uri: string | null;
  jwks: string | null;
  access_token_ttl: number | null;
  refresh_token_ttl: number | null;
  backchannel_logout_uri: string | null;
  backchannel_logout_session_required: number;
}

export interface Session {
  id: string;
  user_id: string;
  token_hash: string;
  ip_address: string | null;
  user_agent: string | null;
  client_fingerprint: string | null;
  expires_at: number;
  created_at: number;
  last_used_at: number;
}

export interface PasswordResetToken {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: number;
  used_at: number | null;
  created_at: number;
}

export interface AuditLog {
  id: string;
  user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  details: string | null;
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
  latitude: number | null;
  longitude: number | null;
  created_at: number;
}

export interface OidcPayload {
  id: string;
  type: string;
  payload: string;
  grant_id: string | null;
  user_code: string | null;
  uid: string | null;
  expires_at: number | null;
  consumed_at: number | null;
  created_at: number;
}

export interface AnalyticsHourly {
  id: string;
  hour: number;
  metric: string;
  dimension: string | null;
  dimension_value: string | null;
  value: number;
}

export interface AnalyticsDaily {
  id: string;
  date: number;
  metric: string;
  dimension: string | null;
  dimension_value: string | null;
  value: number;
}

export interface PublicUser {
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

export interface Role {
  id: string;
  name: string;
  description: string | null;
  permissions: string;
  is_system: number;
  created_at: number;
  updated_at: number;
}

export interface UserRole {
  user_id: string;
  role_id: string;
  granted_at: number;
  granted_by: string | null;
}

export interface Invite {
  id: string;
  code: string;
  email: string | null;
  role_ids: string;
  max_uses: number;
  uses: number;
  expires_at: number | null;
  created_by: string;
  created_at: number;
  is_disabled: number;
  title: string | null;
  description: string | null;
  client_ids: string;
}

export interface InviteUse {
  id: string;
  invite_id: string;
  user_id: string;
  used_at: number;
}

export interface ApiKey {
  id: string;
  name: string;
  key_hash: string;
  key_prefix: string;
  client_id: string | null;
  scopes: string;
  last_used_at: number | null;
  expires_at: number | null;
  is_disabled: number;
  created_by: string;
  created_at: number;
}

export interface PublicInvite {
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

export interface PublicApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: number | null;
  expiresAt: number | null;
  isDisabled: boolean;
  createdAt: number;
}

export interface PublicOAuthClient {
  id: string;
  client_id: string;
  name: string;
  description: string | null;
  logo_uri: string | null;
  login_background_uri: string | null;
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
}
