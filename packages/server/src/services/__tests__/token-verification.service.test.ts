import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as jose from 'jose';
import { nanoid } from 'nanoid';
import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import { config } from '../../config.js';
import { loadSigningKeyPair, loadPqSigningKeyPair } from '../../oidc/keys.js';
import { SQLiteAdapter, revokeAllUserOidcGrants, revokeUserOidcGrantsForClient } from '../../oidc/adapter.js';
import { isAccountAllowedForClient } from '../../oidc/provider.js';
import { createUser, disableUser } from '../user.service.js';
import { createClient, updateClient } from '../client.service.js';
import { authorizeUserForClient, revokeUserAuthorizationForClient } from '../client-authorization.service.js';
import { verifyAccessToken } from '../token-verification.service.js';
import type { OAuthClient, User } from '../../types/index.js';

const now = () => Math.floor(Date.now() / 1000);

async function signJwt(
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { typ: 'at+jwt' },
  key = loadSigningKeyPair().privateKey
) {
  return new jose.SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', ...header })
    .sign(key);
}

describe('verifyAccessToken', () => {
  let user: User;
  let client: OAuthClient;

  async function seedGrant(): Promise<string> {
    const grantId = nanoid();
    await new SQLiteAdapter('Grant').upsert(
      grantId,
      { accountId: user.id, clientId: client.client_id, kind: 'Grant', jti: grantId },
      3600
    );
    return grantId;
  }

  function accessClaims(overrides: Record<string, unknown> = {}) {
    return {
      iss: config.OIDC_ISSUER,
      aud: config.OIDC_ISSUER,
      sub: user.id,
      client_id: client.client_id,
      scope: 'openid profile',
      jti: nanoid(),
      iat: now(),
      exp: now() + 600,
      ...overrides,
    };
  }

  beforeEach(async () => {
    setupTestDb();
    user = await createUser('token@example.com', 'Passw0rd-Token', { emailVerified: true });
    client = createClient({ name: 'RP', redirectUris: ['https://rp.example/cb'] }).client;
    authorizeUserForClient(client.id, user.id);
  });

  afterEach(() => {
    teardownTestDb();
  });

  it('accepts a valid at+jwt access token backed by a live grant', async () => {
    await seedGrant();
    const verified = await verifyAccessToken(await signJwt(accessClaims()), { clientId: client.client_id });
    expect(verified).toMatchObject({ sub: user.id, clientId: client.client_id, scope: 'openid profile' });
  });

  it('accepts ML-DSA-65 access tokens and pins each algorithm to its own key', async () => {
    const pq = loadPqSigningKeyPair();
    // ML-DSA needs Node.js 24.7+; older runtimes only offer RS256.
    if (!pq) return;
    await seedGrant();

    const pqToken = await new jose.SignJWT(accessClaims())
      .setProtectedHeader({ alg: 'ML-DSA-65', typ: 'at+jwt' })
      .sign(pq.privateKey);
    expect(await verifyAccessToken(pqToken, { clientId: client.client_id }))
      .toMatchObject({ sub: user.id, clientId: client.client_id });

    // Signed by an ML-DSA key that is not the provider's.
    const { generateKeyPair } = await import('jose');
    const foreign = await generateKeyPair('ML-DSA-65');
    const forged = await new jose.SignJWT(accessClaims())
      .setProtectedHeader({ alg: 'ML-DSA-65', typ: 'at+jwt' })
      .sign(foreign.privateKey);
    expect(await verifyAccessToken(forged)).toBeNull();

    // A header naming an algorithm outside the two the provider signs with.
    const hmac = await new jose.SignJWT(accessClaims())
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .sign(new TextEncoder().encode('0123456789abcdef0123456789abcdef'));
    expect(await verifyAccessToken(hmac)).toBeNull();
  });

  it('rejects ID tokens and untyped JWTs signed by the same key', async () => {
    await seedGrant();
    const idTokenClaims = accessClaims({ aud: client.client_id });
    expect(await verifyAccessToken(await signJwt(idTokenClaims, { typ: 'JWT' }), { audience: client.client_id })).toBeNull();
    expect(await verifyAccessToken(await signJwt(idTokenClaims, {}), { audience: client.client_id })).toBeNull();
    expect(await verifyAccessToken(await signJwt(accessClaims(), { typ: 'JWT' }))).toBeNull();
  });

  it('always enforces an audience', async () => {
    await seedGrant();
    const otherAudience = await signJwt(accessClaims({ aud: 'https://other-api.example' }));
    // No audience supplied: defaults to the issuer, so a token for another
    // resource is not active.
    expect(await verifyAccessToken(otherAudience)).toBeNull();
    expect(await verifyAccessToken(otherAudience, { audience: 'https://other-api.example' })).not.toBeNull();
    expect(await verifyAccessToken(await signJwt(accessClaims()), { audience: 'https://other-api.example' })).toBeNull();
  });

  it('rejects a token issued to a different client than the caller expects', async () => {
    await seedGrant();
    expect(await verifyAccessToken(await signJwt(accessClaims()), { clientId: 'some-other-client' })).toBeNull();
  });

  it('rejects tokens with a bad signature, wrong issuer, or past expiry', async () => {
    await seedGrant();
    const { privateKey: foreignKey } = await jose.generateKeyPair('RS256');
    expect(await verifyAccessToken(await signJwt(accessClaims(), { typ: 'at+jwt' }, foreignKey as never))).toBeNull();
    expect(await verifyAccessToken(await signJwt(accessClaims({ iss: 'https://evil.example' })))).toBeNull();
    expect(await verifyAccessToken(await signJwt(accessClaims({ iat: now() - 7200, exp: now() - 3600 })))).toBeNull();
  });

  it('reports revoked, disabled and de-authorized state as inactive', async () => {
    const token = await signJwt(accessClaims());

    // No grant at all (e.g. after logout / grant revocation).
    expect(await verifyAccessToken(token)).toBeNull();

    await seedGrant();
    expect(await verifyAccessToken(token)).not.toBeNull();

    // Admin withdraws the user's access to the client.
    revokeUserAuthorizationForClient(client.id, user.id);
    expect(await verifyAccessToken(token)).toBeNull();
    authorizeUserForClient(client.id, user.id);

    revokeUserOidcGrantsForClient(user.id, client.client_id);
    expect(await verifyAccessToken(token)).toBeNull();

    // Disabled client.
    await seedGrant();
    updateClient(client.id, { isDisabled: true });
    expect(await verifyAccessToken(token)).toBeNull();
    updateClient(client.id, { isDisabled: false });
    expect(await verifyAccessToken(token)).not.toBeNull();

    // Disabled user.
    disableUser(user.id);
    expect(await verifyAccessToken(token)).toBeNull();
  });

  it('treats tokens issued before an account-wide revocation as dead even with a new grant', async () => {
    await seedGrant();
    const oldToken = await signJwt(accessClaims({ iat: now() - 60 }));
    expect(await verifyAccessToken(oldToken)).not.toBeNull();

    revokeAllUserOidcGrants(user.id); // password reset / change / sign out everywhere
    await seedGrant(); // the user signs in again afterwards

    expect(await verifyAccessToken(oldToken)).toBeNull();
    getTestDb().prepare('UPDATE users SET tokens_revoked_at = ? WHERE id = ?').run(now() - 30, user.id);
    expect(await verifyAccessToken(await signJwt(accessClaims()))).not.toBeNull();
  });

  it('verifies opaque access tokens against the provider store', async () => {
    const grantId = await seedGrant();
    const opaque = nanoid(43);
    await new SQLiteAdapter('AccessToken').upsert(
      opaque,
      {
        kind: 'AccessToken', jti: opaque, accountId: user.id, clientId: client.client_id,
        grantId, scope: 'openid', iat: now(), exp: now() + 600,
      },
      600
    );

    expect(await verifyAccessToken(opaque)).toMatchObject({ sub: user.id, clientId: client.client_id });
    // Opaque tokens carry no audience, so they never satisfy an explicit one.
    expect(await verifyAccessToken(opaque, { audience: 'https://other-api.example' })).toBeNull();
    expect(await verifyAccessToken(nanoid(43))).toBeNull();

    revokeUserOidcGrantsForClient(user.id, client.client_id);
    expect(await verifyAccessToken(opaque)).toBeNull();
  });
});

describe('isAccountAllowedForClient', () => {
  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  it('follows the current authorization table, not past grants', async () => {
    const member = await createUser('member@example.com', 'Passw0rd-Member');
    const admin = await createUser('boss@example.com', 'Passw0rd-Boss', { isAdmin: true });
    const { client } = createClient({ name: 'Gate', redirectUris: ['https://gate.example/cb'], isFirstParty: true });

    // Never authorized: denied even for a first-party client.
    expect(isAccountAllowedForClient(member.id, client.client_id)).toBe(false);
    expect(isAccountAllowedForClient(admin.id, client.client_id)).toBe(true);

    authorizeUserForClient(client.id, member.id);
    expect(isAccountAllowedForClient(member.id, client.client_id)).toBe(true);

    revokeUserAuthorizationForClient(client.id, member.id);
    expect(isAccountAllowedForClient(member.id, client.client_id)).toBe(false);

    disableUser(admin.id);
    expect(isAccountAllowedForClient(admin.id, client.client_id)).toBe(false);
    expect(isAccountAllowedForClient('missing-user', client.client_id)).toBe(false);
  });
});
