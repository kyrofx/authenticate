import type { Request } from 'express';

// The KyroNET theme cookie, shared by every tool and by Aegis.
export const THEME_COOKIE_NAME = 'kn_theme';

export type Theme = 'dark' | 'light';

// Read the theme for a request. Anything other than the literal `light`
// is `dark`, so the value can be written into HTML without further checks.
export function themeFromRequest(req: Pick<Request, 'cookies'>): Theme {
  return req.cookies?.[THEME_COOKIE_NAME] === 'light' ? 'light' : 'dark';
}
