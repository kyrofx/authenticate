import { nanoid } from 'nanoid';
import UAParser from 'ua-parser-js';
import { getDb } from '../db/index.js';
import type { LoginEvent } from '../types/index.js';

interface GeoIpResult {
  country?: { names?: { en?: string } };
  city?: { names?: { en?: string } };
  location?: { latitude?: number; longitude?: number };
}

interface GeoIpReader {
  get(ip: string): GeoIpResult | null;
}

let geoIpReader: GeoIpReader | null = null;

export async function initGeoIp(dbPath: string): Promise<void> {
  try {
    const maxmind = await import('maxmind');
    geoIpReader = await maxmind.open(dbPath) as unknown as GeoIpReader;
    console.log('GeoIP database loaded');
  } catch {
    console.warn('GeoIP database not found, geo tracking disabled');
  }
}

export function parseUserAgent(userAgent: string | undefined): {
  deviceType: string;
  browser: string;
  os: string;
} {
  if (!userAgent) {
    return { deviceType: 'unknown', browser: 'unknown', os: 'unknown' };
  }

  const parser = new UAParser(userAgent);
  const result = parser.getResult();

  let deviceType = result.device.type || 'desktop';
  if (deviceType === 'mobile' || deviceType === 'tablet') {
    deviceType = deviceType;
  } else {
    deviceType = 'desktop';
  }

  return {
    deviceType,
    browser: result.browser.name || 'unknown',
    os: result.os.name || 'unknown',
  };
}

export function getGeoInfo(ip: string): {
  country: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
} {
  if (!geoIpReader || !ip || ip === '127.0.0.1' || ip === '::1') {
    return { country: null, city: null, latitude: null, longitude: null };
  }

  try {
    const result = geoIpReader.get(ip);
    if (!result) {
      return { country: null, city: null, latitude: null, longitude: null };
    }

    return {
      country: result.country?.names?.en || null,
      city: result.city?.names?.en || null,
      latitude: result.location?.latitude || null,
      longitude: result.location?.longitude || null,
    };
  } catch {
    return { country: null, city: null, latitude: null, longitude: null };
  }
}

export interface RecordLoginEventInput {
  userId?: string;
  clientId?: string;
  success: boolean;
  failureReason?: string;
  ipAddress?: string;
  userAgent?: string;
}

export function recordLoginEvent(input: RecordLoginEventInput): LoginEvent {
  const db = getDb();
  const id = nanoid();
  const now = Math.floor(Date.now() / 1000);

  const { deviceType, browser, os } = parseUserAgent(input.userAgent);
  const { country, city, latitude, longitude } = getGeoInfo(
    input.ipAddress || ''
  );

  db.prepare(`
    INSERT INTO login_events (
      id, user_id, client_id, success, failure_reason,
      ip_address, user_agent, device_type, browser, os,
      country, city, latitude, longitude, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.userId || null,
    input.clientId || null,
    input.success ? 1 : 0,
    input.failureReason || null,
    input.ipAddress || null,
    input.userAgent || null,
    deviceType,
    browser,
    os,
    country,
    city,
    latitude,
    longitude,
    now
  );

  return db
    .prepare('SELECT * FROM login_events WHERE id = ?')
    .get(id) as LoginEvent;
}

export function getLoginStats(options: {
  startDate?: number;
  endDate?: number;
  clientId?: string;
}): {
  totalLogins: number;
  successfulLogins: number;
  failedLogins: number;
  uniqueUsers: number;
} {
  const db = getDb();
  const { startDate, endDate, clientId } = options;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(endDate);
  }

  if (clientId) {
    conditions.push('client_id = ?');
    params.push(clientId);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  const stats = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_logins,
      SUM(success) as successful_logins,
      COUNT(*) - SUM(success) as failed_logins,
      COUNT(DISTINCT user_id) as unique_users
    FROM login_events ${whereClause}
  `
    )
    .get(...params) as {
    total_logins: number;
    successful_logins: number;
    failed_logins: number;
    unique_users: number;
  };

  return {
    totalLogins: stats.total_logins,
    successfulLogins: stats.successful_logins || 0,
    failedLogins: stats.failed_logins || 0,
    uniqueUsers: stats.unique_users,
  };
}

export function getLoginsByTime(options: {
  startDate: number;
  endDate: number;
  interval: 'hour' | 'day';
}): Array<{ timestamp: number; successful: number; failed: number }> {
  const db = getDb();
  const { startDate, endDate, interval } = options;

  const groupExpr =
    interval === 'hour'
      ? 'created_at - (created_at % 3600)'
      : 'created_at - (created_at % 86400)';

  const results = db
    .prepare(
      `
    SELECT
      ${groupExpr} as timestamp,
      SUM(success) as successful,
      COUNT(*) - SUM(success) as failed
    FROM login_events
    WHERE created_at >= ? AND created_at <= ?
    GROUP BY ${groupExpr}
    ORDER BY timestamp ASC
  `
    )
    .all(startDate, endDate) as Array<{
    timestamp: number;
    successful: number;
    failed: number;
  }>;

  return results;
}

export function getLoginsByCountry(options: {
  startDate?: number;
  endDate?: number;
  limit?: number;
}): Array<{ country: string; count: number }> {
  const db = getDb();
  const { startDate, endDate, limit = 10 } = options;

  const conditions: string[] = ['country IS NOT NULL'];
  const params: (string | number)[] = [];

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(endDate);
  }

  const whereClause = `WHERE ${conditions.join(' AND ')}`;

  return db
    .prepare(
      `
    SELECT country, COUNT(*) as count
    FROM login_events ${whereClause}
    GROUP BY country
    ORDER BY count DESC
    LIMIT ?
  `
    )
    .all(...params, limit) as Array<{ country: string; count: number }>;
}

export function getLoginsByDevice(options: {
  startDate?: number;
  endDate?: number;
}): Array<{ device_type: string; count: number }> {
  const db = getDb();
  const { startDate, endDate } = options;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(endDate);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  return db
    .prepare(
      `
    SELECT device_type, COUNT(*) as count
    FROM login_events ${whereClause}
    GROUP BY device_type
    ORDER BY count DESC
  `
    )
    .all(...params) as Array<{ device_type: string; count: number }>;
}

export function getLoginsByBrowser(options: {
  startDate?: number;
  endDate?: number;
  limit?: number;
}): Array<{ browser: string; count: number }> {
  const db = getDb();
  const { startDate, endDate, limit = 10 } = options;

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (startDate) {
    conditions.push('created_at >= ?');
    params.push(startDate);
  }

  if (endDate) {
    conditions.push('created_at <= ?');
    params.push(endDate);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(' AND ')}`
    : '';

  return db
    .prepare(
      `
    SELECT browser, COUNT(*) as count
    FROM login_events ${whereClause}
    GROUP BY browser
    ORDER BY count DESC
    LIMIT ?
  `
    )
    .all(...params, limit) as Array<{ browser: string; count: number }>;
}

export function getRecentLogins(options: {
  limit?: number;
  userId?: string;
}): LoginEvent[] {
  const db = getDb();
  const { limit = 20, userId } = options;

  if (userId) {
    return db
      .prepare(
        'SELECT * FROM login_events WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
      )
      .all(userId, limit) as LoginEvent[];
  }

  return db
    .prepare('SELECT * FROM login_events ORDER BY created_at DESC LIMIT ?')
    .all(limit) as LoginEvent[];
}
