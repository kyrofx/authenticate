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

  // Filter out implicit/hybrid response_types that are no longer in the
  // AS-supported list (`['code', 'none']`). Without this, any DB row still
  // carrying a legacy `id_token` or `code token` entry causes
  // `invalid_client_metadata` at authorize time. We don't migrate the row —
  // we just don't surface the banned entries to oidc-provider.
  const storedResponseTypes = JSON.parse(client.response_types) as string[];
  const allowedResponseTypes: ResponseType[] = storedResponseTypes.filter(
    (rt): rt is ResponseType => rt === 'code' || rt === 'none',
  );
  if (allowedResponseTypes.length === 0) allowedResponseTypes.push('code');

  const metadata: ClientMetadata = {
    client_id: client.client_id,
    client_secret: client.client_secret
      ? decryptIfEncrypted(client.client_secret, 'client-secret')
      : undefined,
    redirect_uris: JSON.parse(client.redirect_uris) as string[],
    grant_types: JSON.parse(client.grant_types) as string[],
    response_types: allowedResponseTypes,
    scope: client.scope,
    token_endpoint_auth_method: client.token_endpoint_auth_method as
      | 'client_secret_basic'
      | 'client_secret_post'
      | 'client_secret_jwt'
      | 'private_key_jwt'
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

  if (client.jwks_uri) {
    metadata.jwks_uri = client.jwks_uri;
  }

  if (client.jwks) {
    try {
      metadata.jwks = JSON.parse(client.jwks);
    } catch {}
  }

  if (client.backchannel_logout_uri) {
    metadata.backchannel_logout_uri = client.backchannel_logout_uri;
    metadata.backchannel_logout_session_required = Boolean(
      client.backchannel_logout_session_required
    );
  }

  return metadata;
}
