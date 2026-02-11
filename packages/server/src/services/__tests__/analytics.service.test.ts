import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { setupTestDb, teardownTestDb } from '../../__tests__/helpers.js';
import {
  parseUserAgent,
  getGeoInfo,
  recordLoginEvent,
  getLoginStats,
} from '../analytics.service.js';
import { createUser } from '../user.service.js';

describe('analytics.service', () => {
  beforeEach(() => {
    setupTestDb();
  });

  afterEach(() => {
    teardownTestDb();
  });

  describe('parseUserAgent', () => {
    it('parses Chrome on macOS', () => {
      const result = parseUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      );
      expect(result.browser).toBe('Chrome');
      expect(result.os).toBe('Mac OS');
      expect(result.deviceType).toBe('desktop');
    });

    it('parses Safari on iPhone', () => {
      const result = parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      );
      expect(result.browser).toBe('Mobile Safari');
      expect(result.os).toBe('iOS');
      expect(result.deviceType).toBe('mobile');
    });

    it('parses Firefox on Windows', () => {
      const result = parseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0'
      );
      expect(result.browser).toBe('Firefox');
      expect(result.os).toBe('Windows');
      expect(result.deviceType).toBe('desktop');
    });

    it('returns unknown for undefined UA', () => {
      const result = parseUserAgent(undefined);
      expect(result.browser).toBe('unknown');
      expect(result.os).toBe('unknown');
      expect(result.deviceType).toBe('unknown');
    });

    it('returns unknown for empty string', () => {
      const result = parseUserAgent('');
      expect(result.browser).toBe('unknown');
      expect(result.os).toBe('unknown');
      // empty string gets parsed but has no data, browser becomes 'unknown'
    });
  });

  describe('getGeoInfo', () => {
    it('returns nulls without GeoIP reader', () => {
      const result = getGeoInfo('8.8.8.8');
      expect(result.country).toBeNull();
      expect(result.city).toBeNull();
      expect(result.latitude).toBeNull();
      expect(result.longitude).toBeNull();
    });

    it('returns nulls for localhost', () => {
      const result = getGeoInfo('127.0.0.1');
      expect(result.country).toBeNull();
    });

    it('returns nulls for IPv6 localhost', () => {
      const result = getGeoInfo('::1');
      expect(result.country).toBeNull();
    });
  });

  describe('recordLoginEvent', () => {
    it('records a successful login event', async () => {
      const user = await createUser('event@example.com', 'password123', { emailVerified: true });
      const event = recordLoginEvent({
        userId: user.id,
        success: true,
        ipAddress: '1.2.3.4',
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0',
      });

      expect(event).toBeDefined();
      expect(event.user_id).toBe(user.id);
      expect(event.success).toBe(1);
      expect(event.browser).toBe('Chrome');
    });

    it('records a failed login event', () => {
      const event = recordLoginEvent({
        success: false,
        failureReason: 'invalid_credentials',
        ipAddress: '5.6.7.8',
      });

      expect(event.success).toBe(0);
      expect(event.failure_reason).toBe('invalid_credentials');
    });
  });

  describe('getLoginStats', () => {
    it('returns correct stats', async () => {
      const user = await createUser('stats@example.com', 'password123', { emailVerified: true });

      recordLoginEvent({ userId: user.id, success: true });
      recordLoginEvent({ userId: user.id, success: true });
      recordLoginEvent({ success: false, failureReason: 'bad_password' });

      const stats = getLoginStats({});
      expect(stats.totalLogins).toBe(3);
      expect(stats.successfulLogins).toBe(2);
      expect(stats.failedLogins).toBe(1);
      expect(stats.uniqueUsers).toBeGreaterThanOrEqual(1);
    });

    it('returns zeros with no events', () => {
      const stats = getLoginStats({});
      expect(stats.totalLogins).toBe(0);
      expect(stats.successfulLogins).toBe(0);
      expect(stats.failedLogins).toBe(0);
    });
  });
});
