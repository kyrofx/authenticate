import { describe, it, expect } from 'vitest';
import { themeFromRequest, THEME_COOKIE_NAME } from '../theme.js';

describe('themeFromRequest', () => {
  const req = (value?: unknown) => ({ cookies: value === undefined ? {} : { [THEME_COOKIE_NAME]: value } }) as never;

  it('defaults to dark', () => {
    expect(themeFromRequest(req())).toBe('dark');
    expect(themeFromRequest({} as never)).toBe('dark');
  });

  it('accepts only the literal light', () => {
    expect(themeFromRequest(req('light'))).toBe('light');
    expect(themeFromRequest(req('dark'))).toBe('dark');
  });

  it('never passes an arbitrary cookie value through to HTML', () => {
    for (const value of ['"><script>alert(1)</script>', 'LIGHT', 'light ', ['light'], { theme: 'light' }]) {
      expect(themeFromRequest(req(value))).toBe('dark');
    }
  });
});
