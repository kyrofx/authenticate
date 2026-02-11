import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import {
  createSession,
  validateSession,
  invalidateSession,
  invalidateAllUserSessions,
  cleanupExpiredSessions,
} from '../session.service.js';
import { createUser } from '../user.service.js';

describe('session.service', () => {
  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  describe('createSession', () => {
    it('creates a session and returns token', async () => {
      const user = await createUser('sess@example.com', 'password123', { emailVerified: true });
      const { session, token } = createSession(user.id);

      expect(session).toBeDefined();
      expect(session.user_id).toBe(user.id);
      expect(token).toBeDefined();
      expect(token.length).toBe(48);
    });

    it('stores ip and user agent', async () => {
      const user = await createUser('sess2@example.com', 'password123', { emailVerified: true });
      const { session } = createSession(user.id, {
        ipAddress: '1.2.3.4',
        userAgent: 'TestAgent/1.0',
      });

      expect(session.ip_address).toBe('1.2.3.4');
      expect(session.user_agent).toBe('TestAgent/1.0');
    });
  });

  describe('validateSession', () => {
    it('validates a valid session', async () => {
      const user = await createUser('val@example.com', 'password123', { emailVerified: true });
      const { token } = createSession(user.id);

      const result = validateSession(token);
      expect(result).not.toBeNull();
      expect(result!.user.id).toBe(user.id);
      expect(result!.session).toBeDefined();
    });

    it('rejects invalid token', () => {
      expect(validateSession('invalid-token')).toBeNull();
    });

    it('rejects expired session', async () => {
      const user = await createUser('exp@example.com', 'password123', { emailVerified: true });
      const { token, session } = createSession(user.id, { maxAge: 1 });

      // Manually expire the session by setting expires_at in the past
      const db = getTestDb();
      const pastTime = Math.floor(Date.now() / 1000) - 100;
      db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(pastTime, session.id);

      expect(validateSession(token)).toBeNull();
    });

    it('rejects session for disabled user', async () => {
      const user = await createUser('dis@example.com', 'password123', { emailVerified: true });
      const { token } = createSession(user.id);

      const db = getTestDb();
      db.prepare('UPDATE users SET is_disabled = 1 WHERE id = ?').run(user.id);

      expect(validateSession(token)).toBeNull();
    });
  });

  describe('invalidateSession', () => {
    it('invalidates a specific session', async () => {
      const user = await createUser('inv@example.com', 'password123', { emailVerified: true });
      const { session, token } = createSession(user.id);

      invalidateSession(session.id);
      expect(validateSession(token)).toBeNull();
    });
  });

  describe('invalidateAllUserSessions', () => {
    it('invalidates all sessions for a user', async () => {
      const user = await createUser('invall@example.com', 'password123', { emailVerified: true });
      const { token: token1 } = createSession(user.id);
      const { token: token2 } = createSession(user.id);

      invalidateAllUserSessions(user.id);
      expect(validateSession(token1)).toBeNull();
      expect(validateSession(token2)).toBeNull();
    });
  });

  describe('cleanupExpiredSessions', () => {
    it('removes expired sessions', async () => {
      const user = await createUser('clean@example.com', 'password123', { emailVerified: true });
      const { session } = createSession(user.id);

      // Expire the session
      const db = getTestDb();
      const pastTime = Math.floor(Date.now() / 1000) - 100;
      db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').run(pastTime, session.id);

      const removed = cleanupExpiredSessions();
      expect(removed).toBe(1);
    });

    it('returns 0 when no expired sessions', async () => {
      const user = await createUser('clean2@example.com', 'password123', { emailVerified: true });
      createSession(user.id);

      const removed = cleanupExpiredSessions();
      expect(removed).toBe(0);
    });
  });
});
