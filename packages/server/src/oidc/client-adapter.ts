import { getDb } from '../db/index.js';
import { decryptIfEncrypted } from '../utils/crypto.js';
import type { OAuthClient } from '../types/index.js';
import type { ClientMetadata, ResponseType } from 'oidc-provider';

export function findClient(clientId: string): ClientMetadata | undefined {
  const db = getDb();

  const client = db
    .prepare('SELECT * FROM oauth_clients WHERE client_id = ? AND is_disabled = 0')
    .get(clientId) as OAuthClient | undefined;

  if (!client) return undefined;

  const metadata: ClientMetadata = {
    client_id: client.client_id,
    client_secret: client.client_secret
      ? decryptIfEncrypted(client.client_secret)
      : undefined,
    redirect_uris: JSON.parse(client.redirect_uris) as string[],
    grant_types: JSON.parse(client.grant_types) as string[],
    response_types: JSON.parse(client.response_types) as ResponseType[],
    scope: client.scope,
    token_endpoint_auth_method: client.token_endpoint_auth_method as
      | 'client_secret_basic'
      | 'client_secret_post'
      | 'none',
    application_type: (client.application_type || 'web') as 'web' | 'native',
  };

  if (client.post_logout_redirect_uris) {
    metadata.post_logout_redirect_uris = JSON.parse(
      client.post_logout_redirect_uris
    ) as string[];
  }

  if (client.logo_uri) {
    metadata.logo_uri = client.logo_uri;
  }

  if (client.id_token_signed_response_alg) {
    metadata.id_token_signed_response_alg =
      client.id_token_signed_response_alg as 'RS256' | 'ES256';
  }

  return metadata;
}
