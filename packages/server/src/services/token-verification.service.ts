import * as jose from 'jose';
import { config } from '../config.js';
import { SQLiteAdapter, hasActiveGrant } from '../oidc/adapter.js';
import { getSigningPublicKey, getPqSigningPublicKey, PQ_SIGNING_ALG } from '../oidc/keys.js';
import { getClientByClientId } from './client.service.js';
import { isUserAuthorizedForClient } from './client-authorization.service.js';
import { getUserById } from './user.service.js';
import type { User } from '../types/index.js';

// Verification of Aegis-issued OAuth access tokens for POST /api/v1/verify-token.
//
// A token is reported active only if ALL of the following hold:
//   - it is an access token: an `at+jwt` (RFC 9068) JWT signed by the
//     provider's current key, or an opaque access token present in the
//     provider's store. ID tokens and any other JWT type are rejected.
//   - it is unexpired and issued by this issuer.
//   - its audience is the one the caller expects (JWTs default to the issuer;
//     opaque tokens carry no audience and never satisfy an explicit one).
//   - it was issued to the client the caller expects, when one is given.
//   - the client still exists and is enabled.
//   - for user tokens: the account exists, is enabled, is still authorized
//     for the client, still holds a grant for it, and the token was issued
//     after the account's last token revocation.

export interface VerifiedAccessToken {
  sub: string;
  clientId: string;
  scope: string | undefined;
  exp: number | undefined;
  iat: number | undefined;
  iss: string;
  aud: string | string[] | undefined;
  // Present when the token is sender-constrained (DPoP / mTLS). The caller
  // is responsible for validating the proof of possession.
  cnf: Record<string, unknown> | undefined;
  // The account for user tokens; null for client-credentials tokens.
  user: User | null;
}

export interface VerifyAccessTokenOptions {
  audience?: string;
  clientId?: string;
  // Seconds of leeway for exp/nbf/iat on JWTs. Default: none.
  clockTolerance?: number;
}

interface TokenFacts {
  sub: string | undefined;
  clientId: string | undefined;
  scope: string | undefined;
  exp: number | undefined;
  iat: number | undefined;
  aud: string | string[] | undefined;
  cnf: Record<string, unknown> | undefined;
  // Opaque tokens reference their grant directly; JWTs do not.
  grantId: string | undefined;
  // True when the token was issued to a client acting on its own behalf.
  clientOnly: boolean;
}

async function readJwtAccessToken(token: string, audience: string, clockTolerance?: number): Promise<TokenFacts | null> {
  try {
    // The header only chooses between the provider's own two keys, and each
    // key is pinned to its one algorithm: an RS256 token is checked against
    // the RSA key, an ML-DSA-65 token against the ML-DSA key, nothing else.
    const alg = jose.decodeProtectedHeader(token).alg;
    const key = alg === PQ_SIGNING_ALG ? getPqSigningPublicKey() : getSigningPublicKey();
    if (!key) return null;

    const { payload } = await jose.jwtVerify(token, key, {
      issuer: config.OIDC_ISSUER,
      algorithms: [alg === PQ_SIGNING_ALG ? PQ_SIGNING_ALG : 'RS256'],
      audience,
      clockTolerance,
      // RFC 9068 access tokens only. ID tokens carry typ "JWT" (or none) and
      // are signed by the same key, so without this they verified as active.
      typ: 'at+jwt',
    });

    const clientId = typeof payload.client_id === 'string' ? payload.client_id : undefined;
    return {
      sub: payload.sub,
      clientId,
      scope: typeof payload.scope === 'string' ? payload.scope : undefined,
      exp: payload.exp,
      iat: payload.iat,
      aud: payload.aud,
      cnf: payload.cnf && typeof payload.cnf === 'object' ? (payload.cnf as Record<string, unknown>) : undefined,
      grantId: undefined,
      // oidc-provider sets sub to the client_id for client-credentials tokens.
      clientOnly: Boolean(clientId) && payload.sub === clientId,
    };
  } catch {
    return null;
  }
}

async function readOpaqueAccessToken(token: string, audience: string | undefined): Promise<TokenFacts | null> {
  // An opaque token's value is its id in the provider store. Expired and
  // revoked tokens are simply absent (the adapter filters on expires_at).
  for (const kind of ['AccessToken', 'ClientCredentials'] as const) {
    const stored = await new SQLiteAdapter(kind).find(token);
    if (!stored || stored.kind !== kind) continue;

    const now = Math.floor(Date.now() / 1000);
    if (typeof stored.exp === 'number' && stored.exp <= now) return null;

    const aud = stored.aud as string | string[] | undefined;
    if (audience !== undefined) {
      const audiences = aud === undefined ? [] : Array.isArray(aud) ? aud : [aud];
      if (!audiences.includes(audience)) return null;
    }

    return {
      sub: kind === 'AccessToken' ? stored.accountId : stored.clientId,
      clientId: stored.clientId,
      scope: stored.scope,
      exp: stored.exp,
      iat: stored.iat,
      aud,
      cnf: stored.jkt
        ? { jkt: stored.jkt }
        : stored['x5t#S256']
          ? { 'x5t#S256': stored['x5t#S256'] }
          : undefined,
      grantId: stored.grantId,
      clientOnly: kind === 'ClientCredentials',
    };
  }
  return null;
}

export async function verifyAccessToken(
  token: string,
  options: VerifyAccessTokenOptions = {}
): Promise<VerifiedAccessToken | null> {
  const isJwt = token.split('.').length === 3;
  const facts = isJwt
    ? await readJwtAccessToken(token, options.audience ?? config.OIDC_ISSUER, options.clockTolerance)
    : await readOpaqueAccessToken(token, options.audience);

  if (!facts || !facts.sub || !facts.clientId) return null;

  if (options.clientId !== undefined && options.clientId !== facts.clientId) return null;

  const client = getClientByClientId(facts.clientId);
  if (!client || client.is_disabled) return null;

  let user: User | null = null;
  if (!facts.clientOnly) {
    user = getUserById(facts.sub);
    if (!user || user.is_disabled) return null;

    // Tokens issued at or before the account's last revocation (password
    // reset/change, sign out everywhere) are dead even if unexpired.
    if (user.tokens_revoked_at && (facts.iat === undefined || facts.iat <= user.tokens_revoked_at)) {
      return null;
    }

    if (!user.is_admin && !isUserAuthorizedForClient(client.id, user.id)) return null;

    if (facts.grantId) {
      const grant = await new SQLiteAdapter('Grant').find(facts.grantId);
      if (!grant || grant.accountId !== user.id || grant.clientId !== facts.clientId) return null;
    } else if (!hasActiveGrant(user.id, facts.clientId)) {
      return null;
    }
  }

  return {
    sub: facts.sub,
    clientId: facts.clientId,
    scope: facts.scope,
    exp: facts.exp,
    iat: facts.iat,
    iss: config.OIDC_ISSUER,
    aud: facts.aud,
    cnf: facts.cnf,
    user,
  };
}
