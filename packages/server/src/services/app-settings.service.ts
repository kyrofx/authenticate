import { getDb } from '../db/index.js';
import { config } from '../config.js';

const CORS_ORIGINS_KEY = 'cors_origins';

function normalizeList(values: string[]): string[] {
  return values
    .map((v) => v.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function getSetting(key: string): string | null {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `).run(key, value, now);
}

export function getCorsOriginsSetting(): { corsOrigins: string[]; source: 'db' | 'env' } {
  const stored = getSetting(CORS_ORIGINS_KEY);
  if (stored) {
    return {
      corsOrigins: normalizeList(stored.split(',')),
      source: 'db',
    };
  }

  return {
    corsOrigins: normalizeList(config.CORS_ORIGINS),
    source: 'env',
  };
}

export function setCorsOriginsSetting(origins: string[]): void {
  const normalized = normalizeList(origins);
  setSetting(CORS_ORIGINS_KEY, normalized.join(','));
}

export function getTurnstileSettings(): { enabled: boolean; siteKey: string; secretKey: string } {
  const siteKey = getSetting('turnstile_site_key') || '';
  const secretKey = getSetting('turnstile_secret_key') || '';
  return {
    enabled: Boolean(siteKey && secretKey),
    siteKey,
    secretKey,
  };
}

export function setTurnstileSettings(settings: { siteKey: string; secretKey: string }): void {
  setSetting('turnstile_site_key', settings.siteKey);
  setSetting('turnstile_secret_key', settings.secretKey);
}

export function isOriginAllowed(origin: string, patterns: string[]): boolean {
  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  const originHost = originUrl.hostname.toLowerCase();
  const originScheme = originUrl.protocol.toLowerCase();

  for (const rawPattern of patterns) {
    const pattern = rawPattern.trim().replace(/\/+$/, '');
    if (!pattern) continue;
    // Bare `*` would allow every origin with credentials: true — refuse.
    // Use an explicit list, or `https://*.example.com` for subdomain wildcards.
    if (pattern === '*') {
      console.warn('CORS pattern "*" is disabled — set explicit origins or scheme+domain wildcards instead.');
      continue;
    }

    // Exact origin pattern (e.g. https://app.example.com)
    if (/^[a-z]+:\/\//i.test(pattern) && !pattern.includes('*')) {
      if (origin.toLowerCase() === pattern.toLowerCase()) return true;
      continue;
    }

    // Wildcard origin with scheme (e.g. https://*.example.com)
    const wildcardOriginMatch = pattern.match(/^([a-z]+:)?\/\/\*\.(.+)$/i);
    if (wildcardOriginMatch) {
      const scheme = wildcardOriginMatch[1]?.toLowerCase() || '';
      const domain = wildcardOriginMatch[2].toLowerCase();
      if (scheme && scheme !== originScheme) continue;
      if (originHost === domain || originHost.endsWith(`.${domain}`)) return true;
      continue;
    }

    // Bare wildcard domain (e.g. *.example.com)
    if (pattern.startsWith('*.')) {
      const domain = pattern.slice(2).toLowerCase();
      if (originHost === domain || originHost.endsWith(`.${domain}`)) return true;
      continue;
    }

    // Bare domain exact match (e.g. app.example.com)
    if (originHost === pattern.toLowerCase()) return true;
  }

  return false;
}
