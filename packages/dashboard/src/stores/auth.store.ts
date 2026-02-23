import { create } from 'zustand';
import { api, ApiError } from '@/lib/api';
import type { AuthUser } from '@/types';

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  login: (email: string, password: string, totpCode?: string, turnstileToken?: string) => Promise<{ requiresTwoFactor?: boolean }>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  login: async (email, password, totpCode, turnstileToken) => {
    const result = await api.auth.login(email, password, totpCode, turnstileToken);

    if ('requiresTwoFactor' in result) {
      return { requiresTwoFactor: true };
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
    set({ isLoading: true });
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
