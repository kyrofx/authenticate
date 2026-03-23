import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import { encrypt } from '../utils/crypto.js';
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
    scope: client.scope,
    require_pkce: Boolean(client.require_pkce),
    is_first_party: Boolean(client.is_first_party),
    is_disabled: Boolean(client.is_disabled),
    application_type: client.application_type || 'web',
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
  requirePkce?: boolean;
  isFirstParty?: boolean;
  applicationType?: string;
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
  const encryptedSecret = encrypt(clientSecret);

  db.prepare(`
    INSERT INTO oauth_clients (
      id, client_id, client_secret, name, description, logo_uri,
      redirect_uris, post_logout_redirect_uris, grant_types, response_types,
      scope, token_endpoint_auth_method, require_pkce, is_first_party,
      application_type, created_at, updated_at, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    clientId,
    encryptedSecret,
    input.name,
    input.description || null,
    input.logoUri || null,
    JSON.stringify(input.redirectUris),
    input.postLogoutRedirectUris
      ? JSON.stringify(input.postLogoutRedirectUris)
      : null,
    JSON.stringify(input.grantTypes || ['authorization_code', 'refresh_token']),
    JSON.stringify(input.responseTypes || ['code']),
    input.scope || 'openid profile email offline_access',
    input.tokenEndpointAuthMethod || 'client_secret_basic',
    input.requirePkce !== false ? 1 : 0,
    input.isFirstParty ? 1 : 0,
    input.applicationType || 'web',
    now,
    now,
    input.createdBy || null
  );

  const client = db
    .prepare('SELECT * FROM oauth_clients WHERE id = ?')
    .get(id) as OAuthClient;

  return { client, clientSecret };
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
    scope: string;
    requirePkce: boolean;
    isFirstParty: boolean;
    isDisabled: boolean;
    loginBackgroundUri: string | null;
    applicationType: string;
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
  if (updates.scope !== undefined) {
    fields.push('scope = ?');
    values.push(updates.scope);
  }
  if (updates.requirePkce !== undefined) {
    fields.push('require_pkce = ?');
    values.push(updates.requirePkce ? 1 : 0);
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
  const encryptedSecret = encrypt(clientSecret);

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

export function listClients(options: {
  limit?: number;
  offset?: number;
  search?: string;
  includeDisabled?: boolean;
}): { clients: OAuthClient[]; total: number } {
  const db = getDb();
  const { limit = 20, offset = 0, search, includeDisabled = false } = options;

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
