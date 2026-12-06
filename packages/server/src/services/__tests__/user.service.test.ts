import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import {
  createUser,
  getUserById,
  getUserByEmail,
  getUserByUsername,
  toPublicUser,
  verifyPassword,
  recordFailedLogin,
  isUserLocked,
  getLockoutRemaining,
  updateUserProfile,
  assignRoleToUser,
  removeRoleFromUser,
  getUserRoles,
  isAccountPqSecured,
  markAccountPqSecured,
} from '../user.service.js';
import { isLegacyPlaintextSecret, decryptStoredSecret } from '../../utils/crypto.js';

describe('user.service', () => {
  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  describe('createUser', () => {
    it('creates a user and returns it', async () => {
      const user = await createUser('test@example.com', 'password123');
      expect(user).toBeDefined();
      expect(user.email).toBe('test@example.com');
      expect(user.is_admin).toBe(0);
      expect(user.email_verified).toBe(0);
    });

    it('creates an admin user with emailVerified', async () => {
      const user = await createUser('admin@example.com', 'password123', {
        isAdmin: true,
        emailVerified: true,
      });
      expect(user.is_admin).toBe(1);
      expect(user.email_verified).toBe(1);
      expect(user.email_verification_token).toBeNull();
    });

    it('lowercases email', async () => {
      const user = await createUser('Test@Example.COM', 'password123');
      expect(user.email).toBe('test@example.com');
    });

    it('throws on duplicate email', async () => {
      await createUser('dup@example.com', 'password123');
      await expect(createUser('dup@example.com', 'password456')).rejects.toThrow('EMAIL_EXISTS');
    });
  });

  describe('getUserById', () => {
    it('returns user by id', async () => {
      const created = await createUser('test@example.com', 'password123');
      const found = getUserById(created.id);
      expect(found).not.toBeNull();
      expect(found!.id).toBe(created.id);
    });

    it('returns null for unknown id', () => {
      expect(getUserById('nonexistent')).toBeNull();
    });
  });

  describe('getUserByEmail', () => {
    it('returns user by email', async () => {
      await createUser('find@example.com', 'password123');
      const found = getUserByEmail('find@example.com');
      expect(found).not.toBeNull();
      expect(found!.email).toBe('find@example.com');
    });

    it('is case insensitive', async () => {
      await createUser('case@example.com', 'password123');
      const found = getUserByEmail('CASE@EXAMPLE.COM');
      expect(found).not.toBeNull();
    });

    it('returns null for unknown email', () => {
      expect(getUserByEmail('unknown@example.com')).toBeNull();
    });
  });

  describe('getUserByUsername', () => {
    it('returns user by username', async () => {
      const user = await createUser('usr@example.com', 'password123');
      updateUserProfile(user.id, { username: 'testuser' });
      const found = getUserByUsername('testuser');
      expect(found).not.toBeNull();
      expect(found!.id).toBe(user.id);
    });

    it('is case insensitive', async () => {
      const user = await createUser('usr2@example.com', 'password123');
      updateUserProfile(user.id, { username: 'myuser' });
      const found = getUserByUsername('MYUSER');
      expect(found).not.toBeNull();
    });
  });

  describe('toPublicUser', () => {
    it('converts user to public format', async () => {
      const user = await createUser('pub@example.com', 'password123', { emailVerified: true });
      const pub = toPublicUser(user);
      expect(pub.email).toBe('pub@example.com');
      expect(pub.email_verified).toBe(true);
      expect(pub.roles).toEqual([]);
      expect(pub).not.toHaveProperty('password_hash');
    });
  });

  describe('verifyPassword', () => {
    it('returns true for correct password', async () => {
      const user = await createUser('pw@example.com', 'correct-password');
      expect(await verifyPassword(user, 'correct-password')).toBe(true);
    });

    it('returns false for wrong password', async () => {
      const user = await createUser('pw2@example.com', 'correct-password');
      expect(await verifyPassword(user, 'wrong-password')).toBe(false);
    });
  });

  describe('recordFailedLogin / lockout', () => {
    it('locks after 5 failed attempts', async () => {
      let user = await createUser('lock@example.com', 'password123');

      for (let i = 0; i < 4; i++) {
        user = getUserById(user.id)!;
        const result = recordFailedLogin(user);
        if (i < 4) {
          expect(result.isLocked).toBe(false);
        }
      }

      user = getUserById(user.id)!;
      const result = recordFailedLogin(user);
      expect(result.isLocked).toBe(true);
      expect(result.lockoutDuration).toBe(15 * 60);
    });

    it('isUserLocked returns true when locked', async () => {
      let user = await createUser('lock2@example.com', 'password123');

      for (let i = 0; i < 5; i++) {
        user = getUserById(user.id)!;
        recordFailedLogin(user);
      }

      user = getUserById(user.id)!;
      expect(isUserLocked(user)).toBe(true);
    });

    it('getLockoutRemaining returns seconds remaining', async () => {
      let user = await createUser('lock3@example.com', 'password123');

      for (let i = 0; i < 5; i++) {
        user = getUserById(user.id)!;
        recordFailedLogin(user);
      }

      user = getUserById(user.id)!;
      const remaining = getLockoutRemaining(user);
      expect(remaining).toBeGreaterThan(0);
      expect(remaining).toBeLessThanOrEqual(15 * 60);
    });

    it('isUserLocked returns false when not locked', async () => {
      const user = await createUser('nolock@example.com', 'password123');
      expect(isUserLocked(user)).toBe(false);
    });

    it('getLockoutRemaining returns 0 when not locked', async () => {
      const user = await createUser('nolock2@example.com', 'password123');
      expect(getLockoutRemaining(user)).toBe(0);
    });
  });

  describe('post-quantum account flag', () => {
    it('marks new accounts as secured from the start', async () => {
      const user = await createUser('new@example.com', 'password123');
      expect(isAccountPqSecured(user)).toBe(true);
    });

    it('upgrades an account that predates the rollout', async () => {
      const created = await createUser('old@example.com', 'password123');
      // As the migration leaves an existing account: no flag, and here a
      // two-factor secret still stored in the oldest (plaintext) format.
      const legacySecret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
      getTestDb()
        .prepare('UPDATE users SET pq_secured_at = NULL, totp_secret = ?, totp_enabled = 1 WHERE id = ?')
        .run(legacySecret, created.id);
      expect(isAccountPqSecured(getUserById(created.id)!)).toBe(false);

      markAccountPqSecured(created.id);

      const upgraded = getUserById(created.id)!;
      expect(isAccountPqSecured(upgraded)).toBe(true);
      expect(isLegacyPlaintextSecret(upgraded.totp_secret!, 'totp-secret')).toBe(false);
      expect(decryptStoredSecret(upgraded.totp_secret!, 'totp-secret')).toBe(legacySecret);
    });
  });

  describe('updateUserProfile', () => {
    it('updates profile fields', async () => {
      const user = await createUser('profile@example.com', 'password123');
      const updated = updateUserProfile(user.id, {
        display_name: 'Test User',
        bio: 'Hello world',
        locale: 'fr',
        timezone: 'Europe/Paris',
      });
      expect(updated).not.toBeNull();
      expect(updated!.display_name).toBe('Test User');
      expect(updated!.bio).toBe('Hello world');
      expect(updated!.locale).toBe('fr');
      expect(updated!.timezone).toBe('Europe/Paris');
    });

    it('rejects duplicate usernames', async () => {
      const user1 = await createUser('u1@example.com', 'password123');
      const user2 = await createUser('u2@example.com', 'password123');
      updateUserProfile(user1.id, { username: 'taken' });
      expect(() => updateUserProfile(user2.id, { username: 'taken' })).toThrow('USERNAME_EXISTS');
    });
  });

  describe('roles', () => {
    it('assigns and retrieves roles', async () => {
      const user = await createUser('role@example.com', 'password123');
      assignRoleToUser(user.id, 'role_admin');
      const roles = getUserRoles(user.id);
      expect(roles).toContain('admin');
    });

    it('removes roles', async () => {
      const user = await createUser('role2@example.com', 'password123');
      assignRoleToUser(user.id, 'role_user');
      expect(getUserRoles(user.id)).toContain('user');

      removeRoleFromUser(user.id, 'role_user');
      expect(getUserRoles(user.id)).not.toContain('user');
    });

    it('returns empty array when no roles', async () => {
      const user = await createUser('norole@example.com', 'password123');
      expect(getUserRoles(user.id)).toEqual([]);
    });
  });
});
