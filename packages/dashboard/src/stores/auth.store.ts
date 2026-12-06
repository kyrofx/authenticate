import { create } from 'zustand';
import { api, ApiError } from '@/lib/api';
import type { AuthUser } from '@/types';

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  login: (
    email: string,
    password: string,
    options?: { totpCode?: string; turnstileToken?: string; twoFactorToken?: string }
  ) => Promise<{ requiresTwoFactor?: boolean; twoFactorToken?: string }>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  login: async (email, password, options) => {
    const result = await api.auth.login(email, password, options);

    if ('requiresTwoFactor' in result) {
      return { requiresTwoFactor: true, twoFactorToken: result.twoFactorToken };
    }

    set({ user: result.user, isAuthenticated: true });
    return {};
  },

  logout: async () => {
    try {
      await api.auth.logout();
    } finally {
      set({ user: null, isAuthenticated: false });
    }
  },

  checkAuth: async () => {
    // Only the first check blocks the UI. Refreshing an existing session (after
    // a profile or 2FA change) must not swap the whole app for a loader: that
    // unmounts the current page and drops open dialogs, including the one-time
    // recovery codes.
    if (!get().user) {
      set({ isLoading: true });
    }
    try {
      const user = await api.auth.me();
      set({ user, isAuthenticated: true, isLoading: false });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        set({ user: null, isAuthenticated: false, isLoading: false });
      } else {
        set({ isLoading: false });
        throw error;
      }
    }
  },
}));
