import { getDb } from '../db/index.js';
import { decryptStoredSecret } from '../utils/crypto.js';
import type { OAuthClient } from '../types/index.js';
import { loadPqSigningKeyPair, PQ_SIGNING_ALG } from './keys.js';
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
  //
  // If the filter strips everything (client was implicit-only), we refuse to
  // surface a synthesized `['code']` shim — the admin should explicitly
  // re-register the client. Failing loudly here avoids silently changing the
  // flow a client expects.
  const storedResponseTypes = JSON.parse(client.response_types) as string[];
  const allowedResponseTypes: ResponseType[] = storedResponseTypes.filter(
    (rt): rt is ResponseType => rt === 'code' || rt === 'none',
  );
  if (allowedResponseTypes.length === 0) {
    console.warn(
      `findClient: dropping client ${client.client_id} — every stored response_type ` +
      `(${JSON.stringify(storedResponseTypes)}) was disallowed. Re-register with response_types=['code'].`
    );
    return undefined;
  }

  let clientSecret: string | undefined;
  if (client.client_secret) {
    try {
      clientSecret = decryptStoredSecret(client.client_secret, 'client-secret');
    } catch {
      // Fail closed. Handing oidc-provider the stored envelope would turn the
      // ciphertext into a working client_secret for anyone who can read the
      // database. The client stays unusable until its secret is rotated or
      // the original ADMIN_SESSION_SECRET is restored.
      console.error(
        `findClient: client ${client.client_id} has a secret that cannot be decrypted ` +
        '(ADMIN_SESSION_SECRET changed?). Refusing to load it; rotate the client secret.'
      );
      return undefined;
    }
  }

  const metadata: ClientMetadata = {
    client_id: client.client_id,
    client_secret: clientSecret,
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

  // Per-client token lifetimes (seconds). Surfaced as extra client metadata
  // (see extraClientMetadata in provider.ts) and consumed by the provider's
  // ttl.AccessToken / ttl.ClientCredentials / ttl.RefreshToken callbacks.
  if (client.access_token_ttl) {
    metadata.access_token_ttl = client.access_token_ttl;
  }
  if (client.refresh_token_ttl) {
    metadata.refresh_token_ttl = client.refresh_token_ttl;
  }

  if (client.id_token_signed_response_alg) {
    const alg = client.id_token_signed_response_alg as 'RS256' | 'ES256' | 'ML-DSA-65';
    // A client set to ML-DSA-65 falls back to RS256 on a runtime that has no
    // ML-DSA key, rather than failing every sign-in.
    metadata.id_token_signed_response_alg =
      alg === PQ_SIGNING_ALG && !loadPqSigningKeyPair() ? 'RS256' : alg;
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
