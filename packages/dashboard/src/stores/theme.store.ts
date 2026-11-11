import { create } from 'zustand';
import { api } from '@/lib/api';

export type Theme = 'dark' | 'light';

// KyroNET keeps the theme in one cookie shared by every tool and by Aegis, so
// the sign-in page opens in the theme the person was just using. The server
// owns the cookie (Domain, Secure); this app only reads it.
const COOKIE = /(?:^|;\s*)kn_theme=(dark|light)(?:;|$)/;

function readCookieTheme(): Theme {
  const match = document.cookie.match(COOKIE);
  return match ? (match[1] as Theme) : 'dark';
}

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

// public/theme.js has already set data-theme before first paint; this keeps
// the store and the attribute in agreement.
const initialTheme = readCookieTheme();
applyTheme(initialTheme);

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: initialTheme,
  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
    // The server sets kn_theme. A failed request only means the choice does
    // not persist; it is not worth interrupting the person for.
    api.auth.setTheme(theme).catch((err) => {
      console.warn('Theme preference was not saved', err);
    });
  },
  toggleTheme: () => get().setTheme(get().theme === 'dark' ? 'light' : 'dark'),
}));
