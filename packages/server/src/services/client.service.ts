import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import { encrypt, isLegacyPlaintextSecret } from '../utils/crypto.js';
import type { OAuthClient, PublicOAuthClient } from '../types/index.js';

export function toPublicClient(client: OAuthClient): PublicOAuthClient {
  return {
    id: client.id,
    client_id: client.client_id,
    name: client.name,
    description: client.description,
    logo_uri: client.logo_uri,
    login_background_uri: client.login_background_uri,
    redirect_uris: JSON.parse(client.redirect_uris),
    post_logout_redirect_uris: client.post_logout_redirect_uris ? JSON.parse(client.post_logout_redirect_uris) : [],
    grant_types: JSON.parse(client.grant_types),
    response_types: JSON.parse(client.response_types),
    scope: client.scope,
    token_endpoint_auth_method: client.token_endpoint_auth_method,
    require_pkce: Boolean(client.require_pkce),
    is_first_party: Boolean(client.is_first_party),
    is_disabled: Boolean(client.is_disabled),
    application_type: client.application_type || 'web',
    access_token_ttl: client.access_token_ttl,
    refresh_token_ttl: client.refresh_token_ttl,
    jwks_uri: client.jwks_uri,
    backchannel_logout_uri: client.backchannel_logout_uri,
    created_at: client.created_at,
  };
}

export interface CreateClientInput {
  name: string;
  description?: string;
  logoUri?: string;
  redirectUris: string[];
  postLogoutRedirectUris?: string[];
  grantTypes?: string[];
  responseTypes?: string[];
  scope?: string;
  tokenEndpointAuthMethod?: string;
  isFirstParty?: boolean;
  applicationType?: string;
  accessTokenTtl?: number | null;
  refreshTokenTtl?: number | null;
  jwksUri?: string | null;
  backchannelLogoutUri?: string | null;
  createdBy?: string;
}

export function createClient(input: CreateClientInput): {
  client: OAuthClient;
  clientSecret: string;
} {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const id = nanoid();
  const clientId = nanoid(32);
  const clientSecret = nanoid(48);
  const encryptedSecret = encrypt(clientSecret, 'client-secret');

  // Determine appropriate response_types from grant_types if not specified
  const grantTypes = input.grantTypes || ['authorization_code', 'refresh_token'];
  let responseTypes = input.responseTypes;
  if (!responseTypes) {
    responseTypes = ['code'];
    if (grantTypes.includes('implicit')) {
      responseTypes.push('id_token', 'id_token token');
    }
  }

  // For public clients (native SPAs using implicit/device), no secret needed
  const authMethod = input.tokenEndpointAuthMethod || 'client_secret_basic';
  const needsSecret = authMethod !== 'none' && authMethod !== 'private_key_jwt';

  db.prepare(`
    INSERT INTO oauth_clients (
      id, client_id, client_secret, name, description, logo_uri,
      redirect_uris, post_logout_redirect_uris, grant_types, response_types,
      scope, token_endpoint_auth_method, require_pkce, is_first_party,
      application_type, access_token_ttl, refresh_token_ttl, jwks_uri,
      backchannel_logout_uri, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    clientId,
    needsSecret ? encryptedSecret : null,
    input.name,
    input.description || null,
    input.logoUri || null,
    JSON.stringify(input.redirectUris),
    input.postLogoutRedirectUris
      ? JSON.stringify(input.postLogoutRedirectUris)
      : null,
    JSON.stringify(grantTypes),
    JSON.stringify(responseTypes),
    input.scope || 'openid profile email offline_access',
    authMethod,
    // PKCE is always required for authorization_code clients now — no opt-out.
    1,
    input.isFirstParty ? 1 : 0,
    input.applicationType || 'web',
    input.accessTokenTtl || null,
    input.refreshTokenTtl || null,
    input.jwksUri || null,
    input.backchannelLogoutUri || null,
    now,
    now,
    input.createdBy || null
  );

  const client = db
    .prepare('SELECT * FROM oauth_clients WHERE id = ?')
    .get(id) as OAuthClient;

  return { client, clientSecret };
}

// Encrypt client secrets that are still stored in plaintext (rows written by
// seeds that predate at-rest encryption). Idempotent; run at startup.
export function encryptLegacyPlaintextClientSecrets(): number {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, client_secret FROM oauth_clients WHERE client_secret IS NOT NULL')
    .all() as { id: string; client_secret: string }[];

  const update = db.prepare('UPDATE oauth_clients SET client_secret = ? WHERE id = ?');
  let migrated = 0;
  db.transaction(() => {
    for (const row of rows) {
      if (isLegacyPlaintextSecret(row.client_secret, 'client-secret')) {
        update.run(encrypt(row.client_secret, 'client-secret'), row.id);
        migrated++;
      }
    }
  })();
  return migrated;
}

export function getClientById(id: string): OAuthClient | null {
  const db = getDb();
  return (
    (db
      .prepare('SELECT * FROM oauth_clients WHERE id = ?')
      .get(id) as OAuthClient) || null
  );
}

export function getClientByClientId(clientId: string): OAuthClient | null {
  const db = getDb();
  return (
    (db
      .prepare('SELECT * FROM oauth_clients WHERE client_id = ?')
      .get(clientId) as OAuthClient) || null
  );
}

export function updateClient(
  id: string,
  updates: Partial<{
    name: string;
    description: string;
    logoUri: string;
    redirectUris: string[];
    postLogoutRedirectUris: string[];
    grantTypes: string[];
    responseTypes: string[];
    scope: string;
    tokenEndpointAuthMethod: string;
    isFirstParty: boolean;
    isDisabled: boolean;
    loginBackgroundUri: string | null;
    applicationType: string;
    idTokenSignedResponseAlg: string;
    accessTokenTtl: number | null;
    refreshTokenTtl: number | null;
    jwksUri: string | null;
    backchannelLogoutUri: string | null;
  }>
): OAuthClient | null {
  const db = getDb();
  const client = getClientById(id);

  if (!client) return null;

  const now = Math.floor(Date.now() / 1000);

  const fields: string[] = ['updated_at = ?'];
  const values: (string | number | null)[] = [now];

  if (updates.name !== undefined) {
    fields.push('name = ?');
    values.push(updates.name);
  }
  if (updates.description !== undefined) {
    fields.push('description = ?');
    values.push(updates.description);
  }
  if (updates.logoUri !== undefined) {
    fields.push('logo_uri = ?');
    values.push(updates.logoUri);
  }
  if (updates.redirectUris !== undefined) {
    fields.push('redirect_uris = ?');
    values.push(JSON.stringify(updates.redirectUris));
  }
  if (updates.postLogoutRedirectUris !== undefined) {
    fields.push('post_logout_redirect_uris = ?');
    values.push(JSON.stringify(updates.postLogoutRedirectUris));
  }
  if (updates.grantTypes !== undefined) {
    fields.push('grant_types = ?');
    values.push(JSON.stringify(updates.grantTypes));
  }
  if (updates.responseTypes !== undefined) {
    fields.push('response_types = ?');
    values.push(JSON.stringify(updates.responseTypes));
  }
  if (updates.scope !== undefined) {
    fields.push('scope = ?');
    values.push(updates.scope);
  }
  if (updates.tokenEndpointAuthMethod !== undefined) {
    fields.push('token_endpoint_auth_method = ?');
    values.push(updates.tokenEndpointAuthMethod);
  }
  if (updates.isFirstParty !== undefined) {
    fields.push('is_first_party = ?');
    values.push(updates.isFirstParty ? 1 : 0);
  }
  if (updates.isDisabled !== undefined) {
    fields.push('is_disabled = ?');
    values.push(updates.isDisabled ? 1 : 0);
  }
  if (updates.loginBackgroundUri !== undefined) {
    fields.push('login_background_uri = ?');
    values.push(updates.loginBackgroundUri);
  }
  if (updates.applicationType !== undefined) {
    fields.push('application_type = ?');
    values.push(updates.applicationType);
  }
  if (updates.idTokenSignedResponseAlg !== undefined) {
    fields.push('id_token_signed_response_alg = ?');
    values.push(updates.idTokenSignedResponseAlg);
  }
  if (updates.accessTokenTtl !== undefined) {
    fields.push('access_token_ttl = ?');
    values.push(updates.accessTokenTtl);
  }
  if (updates.refreshTokenTtl !== undefined) {
    fields.push('refresh_token_ttl = ?');
    values.push(updates.refreshTokenTtl);
  }
  if (updates.jwksUri !== undefined) {
    fields.push('jwks_uri = ?');
    values.push(updates.jwksUri);
  }
  if (updates.backchannelLogoutUri !== undefined) {
    fields.push('backchannel_logout_uri = ?');
    values.push(updates.backchannelLogoutUri);
  }

  values.push(id);

  db.prepare(`UPDATE oauth_clients SET ${fields.join(', ')} WHERE id = ?`).run(
    ...values
  );

  return getClientById(id);
}

export function rotateClientSecret(id: string): {
  client: OAuthClient;
  clientSecret: string;
} | null {
  const db = getDb();
  const client = getClientById(id);

  if (!client) return null;

  const now = Math.floor(Date.now() / 1000);
  const clientSecret = nanoid(48);
  const encryptedSecret = encrypt(clientSecret, 'client-secret');

  db.prepare(
    'UPDATE oauth_clients SET client_secret = ?, updated_at = ? WHERE id = ?'
  ).run(encryptedSecret, now, id);

  const updatedClient = getClientById(id)!;

  return { client: updatedClient, clientSecret };
}

export function deleteClient(id: string): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM oauth_clients WHERE id = ?').run(id);
  return result.changes > 0;
}

function clampInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export function listClients(options: {
  limit?: number;
  offset?: number;
  search?: string;
  includeDisabled?: boolean;
}): { clients: OAuthClient[]; total: number } {
  const db = getDb();
  const { search, includeDisabled = false } = options;
  // SQLite treats a negative LIMIT as "no limit", so bound both values here
  // regardless of what the route passed.
  const limit = clampInt(options.limit, 20, 1, 100);
  const offset = clampInt(options.offset, 0, 0, Number.MAX_SAFE_INTEGER);

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (!includeDisabled) {
    conditions.push('is_disabled = 0');
  }

  if (search) {
    conditions.push('(name LIKE ? OR client_id LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  const countQuery = `SELECT COUNT(*) as total FROM oauth_clients ${whereClause}`;
  const { total } = db.prepare(countQuery).get(...params) as { total: number };

  const query = `
    SELECT * FROM oauth_clients ${whereClause}
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);

  const clients = db.prepare(query).all(...params) as OAuthClient[];

  return { clients, total };
}
