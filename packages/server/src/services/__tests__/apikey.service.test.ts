import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupTestDb, teardownTestDb, getTestDb } from '../../__tests__/helpers.js';
import {
  createApiKey,
  validateApiKey,
  hasScope,
  disableApiKey,
} from '../apikey.service.js';
import { createUser } from '../user.service.js';
import type { ApiKey } from '../../types/index.js';

describe('apikey.service', () => {
  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  describe('createApiKey', () => {
    it('creates an API key', async () => {
      const user = await createUser('key@example.com', 'password123', { emailVerified: true });
      const { apiKey, key } = createApiKey({
        name: 'Test Key',
        createdBy: user.id,
        scopes: ['user:read', 'token:verify'],
      });

      expect(apiKey).toBeDefined();
      expect(apiKey.name).toBe('Test Key');
      expect(key).toMatch(/^ak_/);
      expect(apiKey.is_disabled).toBe(0);
    });
  });

  describe('validateApiKey', () => {
    it('validates a valid key', async () => {
      const user = await createUser('vk@example.com', 'password123', { emailVerified: true });
      const { key } = createApiKey({
        name: 'Valid Key',
        createdBy: user.id,
      });

      const result = validateApiKey(key);
      expect(result).not.toBeNull();
      expect(result!.name).toBe('Valid Key');
    });

    it('rejects invalid key', () => {
      expect(validateApiKey('ak_invalidkey')).toBeNull();
    });

    it('rejects expired key', async () => {
      const user = await createUser('ek@example.com', 'password123', { emailVerified: true });
      const { apiKey, key } = createApiKey({
        name: 'Expiring Key',
        createdBy: user.id,
        expiresInDays: 1,
      });

      // Manually expire
      const db = getTestDb();
      const pastTime = Math.floor(Date.now() / 1000) - 100;
      db.prepare('UPDATE api_keys SET expires_at = ? WHERE id = ?').run(pastTime, apiKey.id);

      expect(validateApiKey(key)).toBeNull();
    });

    it('rejects disabled key', async () => {
      const user = await createUser('dk@example.com', 'password123', { emailVerified: true });
      const { key } = createApiKey({
        name: 'Disabled Key',
        createdBy: user.id,
      });

      // Validate once to confirm it works
      expect(validateApiKey(key)).not.toBeNull();

      // Disable and re-validate
      const validated = validateApiKey(key)!;
      disableApiKey(validated.id);
      expect(validateApiKey(key)).toBeNull();
    });
  });

  describe('hasScope', () => {
    function makeApiKeyWithScopes(scopes: string[]): ApiKey {
      return {
        id: 'test',
        name: 'test',
        key_hash: 'test',
        key_prefix: 'ak_test',
        client_id: null,
        scopes: JSON.stringify(scopes),
        last_used_at: null,
        expires_at: null,
        is_disabled: 0,
        created_by: 'test',
        created_at: 0,
      };
    }

    it('matches exact scope', () => {
      const key = makeApiKeyWithScopes(['user:read', 'token:verify']);
      expect(hasScope(key, 'user:read')).toBe(true);
      expect(hasScope(key, 'token:verify')).toBe(true);
    });

    it('rejects missing scope', () => {
      const key = makeApiKeyWithScopes(['user:read']);
      expect(hasScope(key, 'user:write')).toBe(false);
      expect(hasScope(key, 'token:verify')).toBe(false);
    });

    it('supports prefix wildcard (user:*)', () => {
      const key = makeApiKeyWithScopes(['user:*']);
      expect(hasScope(key, 'user:read')).toBe(true);
      expect(hasScope(key, 'user:write')).toBe(true);
      expect(hasScope(key, 'token:verify')).toBe(false);
    });

    it('supports global wildcard (*)', () => {
      const key = makeApiKeyWithScopes(['*']);
      expect(hasScope(key, 'user:read')).toBe(true);
      expect(hasScope(key, 'token:verify')).toBe(true);
      expect(hasScope(key, 'anything:here')).toBe(true);
    });
  });

  describe('disableApiKey', () => {
    it('disables a key', async () => {
      const user = await createUser('dis@example.com', 'password123', { emailVerified: true });
      const { apiKey, key } = createApiKey({
        name: 'To Disable',
        createdBy: user.id,
      });

      disableApiKey(apiKey.id);

      const db = getTestDb();
      const row = db.prepare('SELECT is_disabled FROM api_keys WHERE id = ?').get(apiKey.id) as { is_disabled: number };
      expect(row.is_disabled).toBe(1);
    });
  });
});
