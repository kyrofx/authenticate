import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import {
  createUser,
  getUserById,
  recordFailedLogin,
  isUserLocked,
  isEmailVerificationPending,
  toApiUser,
  getUserRoles,
} from '../user.service.js';
import { enableTotp, generateRecoveryCodes, verifyRecoveryCode } from '../totp.service.js';
import {
  createInvite,
  getInviteById,
  useInvite,
  completeEmailVerification,
  InviteError,
} from '../invite.service.js';
import { createPasswordResetToken, validatePasswordResetToken, claimPasswordResetToken } from '../password-reset.service.js';
import { createClient, listClients, encryptLegacyPlaintextClientSecrets, getClientById } from '../client.service.js';
import { isUserAuthorizedForClient, authorizeUserForClient } from '../client-authorization.service.js';
import { findClient } from '../../oidc/client-adapter.js';
import { isLegacyPlaintextSecret } from '../../utils/crypto.js';
import {
  SQLiteAdapter,
  hasActiveGrant,
  revokeAllUserOidcGrants,
  revokeUserOidcGrantsForClient,
} from '../../oidc/adapter.js';
import { nanoid } from 'nanoid';

describe('security hardening', () => {
  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  describe('lockout accounting under stale snapshots', () => {
    it('counts every failure even when callers hold the same stale User', async () => {
      const stale = await createUser('race@example.com', 'Passw0rd-Race');
      // Five "concurrent" failures that all loaded the user before any of
      // the others wrote. Previously each wrote failed_login_attempts = 1.
      const results = Array.from({ length: 5 }, () => recordFailedLogin(stale));

      expect(results.map((r) => r.attempts)).toEqual([1, 2, 3, 4, 5]);
      expect(results[4].isLocked).toBe(true);

      const fresh = getUserById(stale.id)!;
      expect(fresh.failed_login_attempts).toBe(5);
      expect(isUserLocked(fresh)).toBe(true);
    });
  });

  describe('recovery codes', () => {
    it('cannot be consumed twice through a stale snapshot', async () => {
      const created = await createUser('recovery@example.com', 'Passw0rd-Recovery');
      const codes = generateRecoveryCodes();
      enableTotp(created.id, 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP', codes);
      const snapshot = getUserById(created.id)!;

      expect(verifyRecoveryCode(snapshot, codes[0])).toBe(true);
      // Same snapshot, same code: the snapshot still lists it.
      expect(verifyRecoveryCode(snapshot, codes[0])).toBe(false);
      expect(verifyRecoveryCode(snapshot, codes[1])).toBe(true);
      expect(JSON.parse(getUserById(created.id)!.recovery_codes!)).toHaveLength(codes.length - 2);
    });
  });

  describe('invites', () => {
    it('lets exactly one registration consume the last use', async () => {
      const admin = await createUser('inviter@example.com', 'Passw0rd-Admin', { isAdmin: true });
      const { invite } = createInvite({ createdBy: admin.id, maxUses: 1 });
      const a = await createUser('a@example.com', 'Passw0rd-AAAA');
      const b = await createUser('b@example.com', 'Passw0rd-BBBB');

      useInvite(invite.id, a.id);
      expect(() => useInvite(invite.id, b.id)).toThrow(InviteError);
      expect(getInviteById(invite.id)!.uses).toBe(1);
    });

    it('rolls the user back when the invite claim fails inside the registration transaction', async () => {
      const db = getTestDb();
      const admin = await createUser('inviter2@example.com', 'Passw0rd-Admin', { isAdmin: true });
      const { invite } = createInvite({ createdBy: admin.id, maxUses: 1 });
      const winner = await createUser('winner@example.com', 'Passw0rd-Winner');
      useInvite(invite.id, winner.id);

      const { insertUser, hashPassword } = await import('../user.service.js');
      const hash = await hashPassword('Passw0rd-Loser');
      expect(() =>
        db.transaction(() => {
          const loser = insertUser('loser@example.com', hash);
          useInvite(invite.id, loser.id);
        })()
      ).toThrow(InviteError);

      expect(db.prepare('SELECT 1 FROM users WHERE email = ?').get('loser@example.com')).toBeUndefined();
    });

    it('withholds roles and client access for email-locked invites until verification', async () => {
      const admin = await createUser('inviter3@example.com', 'Passw0rd-Admin', { isAdmin: true });
      const { client } = createClient({ name: 'App', redirectUris: ['https://app.example/cb'] });
      const { invite } = createInvite({
        createdBy: admin.id,
        email: 'locked@example.com',
        roleIds: ['role_moderator'],
        clientIds: [client.id],
      });

      const user = await createUser('locked@example.com', 'Passw0rd-Locked', {
        emailVerificationRequired: true,
      });
      useInvite(invite.id, user.id, { deferGrants: true });

      expect(isEmailVerificationPending(getUserById(user.id)!)).toBe(true);
      expect(getUserRoles(user.id)).toEqual([]);
      expect(isUserAuthorizedForClient(client.id, user.id)).toBe(false);

      completeEmailVerification(user.id);

      expect(isEmailVerificationPending(getUserById(user.id)!)).toBe(false);
      expect(getUserRoles(user.id)).toEqual(['moderator']);
      expect(isUserAuthorizedForClient(client.id, user.id)).toBe(true);
    });
  });

  describe('password reset tokens', () => {
    it('can be claimed exactly once', async () => {
      const user = await createUser('reset@example.com', 'Passw0rd-Reset');
      const token = createPasswordResetToken(user.id);
      // Two overlapping requests both validate before either claims.
      const first = validatePasswordResetToken(token)!;
      const second = validatePasswordResetToken(token)!;

      expect(claimPasswordResetToken(first.resetToken.id)).toBe(true);
      expect(claimPasswordResetToken(second.resetToken.id)).toBe(false);
      expect(validatePasswordResetToken(token)).toBeNull();
    });
  });

  describe('client secrets at rest', () => {
    it('encrypts legacy plaintext secrets and refuses undecryptable ones', () => {
      const db = getTestDb();
      const { client, clientSecret } = createClient({ name: 'Enc', redirectUris: ['https://enc.example/cb'] });
      expect(findClient(client.client_id)?.client_secret).toBe(clientSecret);

      // A row written by an old seed: plaintext.
      const plaintext = nanoid(48);
      db.prepare('UPDATE oauth_clients SET client_secret = ? WHERE id = ?').run(plaintext, client.id);
      expect(encryptLegacyPlaintextClientSecrets()).toBe(1);
      const stored = getClientById(client.id)!.client_secret!;
      expect(stored).not.toBe(plaintext);
      expect(isLegacyPlaintextSecret(stored, 'client-secret')).toBe(false);
      expect(findClient(client.client_id)?.client_secret).toBe(plaintext);
      expect(encryptLegacyPlaintextClientSecrets()).toBe(0);

      // Corrupt the envelope (equivalent to key drift): the ciphertext must
      // not become the client's secret.
      const corrupted = Buffer.from(stored, 'base64');
      corrupted[corrupted.length - 1] ^= 0xff;
      db.prepare('UPDATE oauth_clients SET client_secret = ? WHERE id = ?').run(corrupted.toString('base64'), client.id);
      expect(findClient(client.client_id)).toBeUndefined();
    });

    it('maps per-client token lifetimes into provider metadata', () => {
      const { client } = createClient({
        name: 'TTL',
        redirectUris: ['https://ttl.example/cb'],
        accessTokenTtl: 300,
        refreshTokenTtl: 7200,
      });
      const metadata = findClient(client.client_id)!;
      expect(metadata.access_token_ttl).toBe(300);
      expect(metadata.refresh_token_ttl).toBe(7200);
    });
  });

  describe('client listing bounds', () => {
    it('never passes a negative or oversized limit to SQLite', () => {
      for (let i = 0; i < 3; i++) {
        createClient({ name: `C${i}`, redirectUris: ['https://c.example/cb'] });
      }
      expect(listClients({ limit: -1 }).clients).toHaveLength(1);
      expect(listClients({ limit: -1, offset: -5 }).clients).toHaveLength(1);
      expect(listClients({ limit: 100000 }).clients).toHaveLength(3);
    });
  });

  describe('API user projection', () => {
    it('gates contact data and roles behind their scopes', async () => {
      const user = await createUser('api@example.com', 'Passw0rd-ApiUser', { emailVerified: true });

      const basic = toApiUser(user, { includeContact: false, includeRoles: false });
      expect(basic.id).toBe(user.id);
      expect(basic).not.toHaveProperty('email');
      expect(basic).not.toHaveProperty('email_verified');
      expect(basic).not.toHaveProperty('phone');
      expect(basic).not.toHaveProperty('roles');
      expect(basic).not.toHaveProperty('is_admin');

      const full = toApiUser(user, { includeContact: true, includeRoles: true });
      expect(full.email).toBe('api@example.com');
      expect(full.roles).toEqual([]);
    });
  });

  describe('OIDC grant revocation', () => {
    async function seedGrant(userId: string, clientId: string) {
      const grantId = nanoid();
      await new SQLiteAdapter('Grant').upsert(grantId, { accountId: userId, clientId, kind: 'Grant', jti: grantId }, 3600);
      await new SQLiteAdapter('RefreshToken').upsert(nanoid(), { accountId: userId, clientId, grantId, kind: 'RefreshToken' }, 3600);
      return grantId;
    }

    it('revokes one client without touching the others', async () => {
      const user = await createUser('grants@example.com', 'Passw0rd-Grants');
      await seedGrant(user.id, 'client-a');
      await seedGrant(user.id, 'client-b');

      expect(revokeUserOidcGrantsForClient(user.id, 'client-a')).toBeGreaterThan(0);
      expect(hasActiveGrant(user.id, 'client-a')).toBe(false);
      expect(hasActiveGrant(user.id, 'client-b')).toBe(true);
    });

    it('revokes everything and stamps a token cut-off', async () => {
      const db = getTestDb();
      const user = await createUser('grants2@example.com', 'Passw0rd-Grants');
      await seedGrant(user.id, 'client-a');

      revokeAllUserOidcGrants(user.id);

      expect(hasActiveGrant(user.id, 'client-a')).toBe(false);
      expect(db.prepare("SELECT COUNT(*) AS n FROM oidc_payloads WHERE json_extract(payload, '$.accountId') = ?").get(user.id)).toEqual({ n: 0 });
      expect(getUserById(user.id)!.tokens_revoked_at).toBeGreaterThan(0);
    });

    it('authorization helper still works alongside grants', async () => {
      const user = await createUser('authz@example.com', 'Passw0rd-Authz');
      const { client } = createClient({ name: 'Authz', redirectUris: ['https://authz.example/cb'] });
      expect(isUserAuthorizedForClient(client.id, user.id)).toBe(false);
      authorizeUserForClient(client.id, user.id);
      expect(isUserAuthorizedForClient(client.id, user.id)).toBe(true);
    });
  });
});
