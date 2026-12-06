const API_BASE = '/api';

class ApiError extends Error {
  constructor(
    public status: number,
    public statusText: string,
    public data?: unknown
  ) {
    super(`${status} ${statusText}`);
    this.name = 'ApiError';
  }
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${API_BASE}${endpoint}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include',
  });

  if (!response.ok) {
    let data;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    throw new ApiError(response.status, response.statusText, data);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}

export const api = {
  auth: {
    login: (
      email: string,
      password: string,
      options: { totpCode?: string; turnstileToken?: string; twoFactorToken?: string } = {}
    ) =>
      request<
        | { user: import('../types').AuthUser }
        | { requiresTwoFactor: boolean; twoFactorToken?: string }
      >('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, ...options }),
      }),

    getTurnstileConfig: () =>
      request<{ enabled: boolean; siteKey: string }>('/auth/turnstile'),

    logout: () =>
      request<{ message: string }>('/auth/logout', { method: 'POST' }),

    me: () =>
      request<import('../types').AuthUser>('/auth/me'),

    register: (email: string, password: string) =>
      request<{ message: string }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),

    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ message: string }>('/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),

    sessions: () =>
      request<import('../types').Session[]>('/auth/sessions'),

    revokeSession: (id: string) =>
      request<void>(`/auth/sessions/${id}`, { method: 'DELETE' }),

    revokeAllOtherSessions: () =>
      request<{ message: string; revoked: number }>('/auth/sessions', { method: 'DELETE' }),

    uploadAvatar: async (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      const response = await fetch(`${API_BASE}/auth/avatar`, {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new ApiError(response.status, response.statusText, data);
      }
      return response.json() as Promise<{ avatarUrl: string }>;
    },

    removeAvatar: () =>
      request<{ message: string }>('/auth/avatar', { method: 'DELETE' }),

    setupTotp: () =>
      request<{ secret: string; qrCode: string }>('/auth/totp/setup', {
        method: 'POST',
      }),

    enableTotp: (secret: string, code: string) =>
      request<{ recoveryCodes: string[] }>('/auth/totp/enable', {
        method: 'POST',
        body: JSON.stringify({ secret, code }),
      }),

    disableTotp: (code: string) =>
      request<{ message: string }>('/auth/totp/disable', {
        method: 'POST',
        body: JSON.stringify({ code }),
      }),

    updateProfile: (data: {
      username?: string | null;
      displayName?: string | null;
      firstName?: string | null;
      lastName?: string | null;
      bio?: string | null;
      phone?: string | null;
      locale?: string | null;
      timezone?: string | null;
    }) =>
      request<import('../types').AuthUser>('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),

    resendVerification: () =>
      request<{ message: string }>('/auth/resend-verification', {
        method: 'POST',
      }),

    // Persists the KyroNET theme. The server answers 204 and sets the kn_theme cookie.
    setTheme: (theme: 'dark' | 'light') =>
      request<void>('/auth/theme', {
        method: 'POST',
        body: JSON.stringify({ theme }),
      }),
  },

  admin: {
    users: {
      list: (params?: { limit?: number; offset?: number; search?: string }) =>
        request<import('../types').PaginatedResponse<import('../types').User>>(
          `/admin/users?${new URLSearchParams(params as Record<string, string>)}`
        ),

      get: (id: string) =>
        request<import('../types').User>(`/admin/users/${id}`),

      create: (data: { email: string; password: string; isAdmin?: boolean }) =>
        request<import('../types').User>('/admin/users', {
          method: 'POST',
          body: JSON.stringify(data),
        }),

      update: (id: string, data: { isAdmin?: boolean; isDisabled?: boolean }) =>
        request<import('../types').User>(`/admin/users/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        }),

      delete: (id: string) =>
        request<void>(`/admin/users/${id}`, { method: 'DELETE' }),

      updateProfile: (
        id: string,
        data: {
          username?: string;
          display_name?: string;
          first_name?: string;
          last_name?: string;
          avatar_url?: string;
          bio?: string;
          phone?: string;
          locale?: string;
          timezone?: string;
          metadata?: Record<string, unknown>;
        }
      ) =>
        request<import('../types').User>(`/admin/users/${id}/profile`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        }),

      assignRole: (userId: string, roleId: string) =>
        request<{ message: string }>(`/admin/users/${userId}/roles`, {
          method: 'POST',
          body: JSON.stringify({ roleId }),
        }),

      removeRole: (userId: string, roleId: string) =>
        request<void>(`/admin/users/${userId}/roles/${roleId}`, {
          method: 'DELETE',
        }),
    },

    roles: {
      list: () =>
        request<{ roles: import('../types').Role[] }>('/admin/roles'),
    },

    clients: {
      list: (params?: { limit?: number; offset?: number; search?: string }) =>
        request<import('../types').PaginatedResponse<import('../types').OAuthClient>>(
          `/admin/clients?${new URLSearchParams(params as Record<string, string>)}`
        ),

      get: (id: string) =>
        request<import('../types').OAuthClient>(`/admin/clients/${id}`),

      create: (data: {
        name: string;
        description?: string;
        redirectUris: string[];
        postLogoutRedirectUris?: string[];
        grantTypes?: string[];
        responseTypes?: string[];
        scope?: string;
        tokenEndpointAuthMethod?: string;
        requirePkce?: boolean;
        isFirstParty?: boolean;
        applicationType?: 'web' | 'native';
        accessTokenTtl?: number | null;
        refreshTokenTtl?: number | null;
        jwksUri?: string | null;
        backchannelLogoutUri?: string | null;
      }) =>
        request<import('../types').OAuthClient>('/admin/clients', {
          method: 'POST',
          body: JSON.stringify(data),
        }),

      update: (
        id: string,
        data: Partial<{
          name: string;
          description: string;
          redirectUris: string[];
          postLogoutRedirectUris: string[];
          grantTypes: string[];
          responseTypes: string[];
          scope: string;
          tokenEndpointAuthMethod: string;
          requirePkce: boolean;
          isFirstParty: boolean;
          isDisabled: boolean;
          applicationType: 'web' | 'native';
          accessTokenTtl: number | null;
          refreshTokenTtl: number | null;
          jwksUri: string | null;
          backchannelLogoutUri: string | null;
        }>
      ) =>
        request<import('../types').OAuthClient>(`/admin/clients/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        }),

      rotateSecret: (id: string) =>
        request<import('../types').OAuthClient>(`/admin/clients/${id}/rotate-secret`, {
          method: 'POST',
        }),

      delete: (id: string) =>
        request<void>(`/admin/clients/${id}`, { method: 'DELETE' }),

      listAuthorizations: (id: string) =>
        request<{ users: import('../types').User[] }>(`/admin/clients/${id}/authorizations`),

      authorizeUser: (id: string, userId: string) =>
        request<void>(`/admin/clients/${id}/authorizations`, {
          method: 'POST',
          body: JSON.stringify({ userId }),
        }),

      revokeUser: (id: string, userId: string) =>
        request<void>(`/admin/clients/${id}/authorizations/${userId}`, {
          method: 'DELETE',
        }),

      uploadBackground: async (id: string, file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        const response = await fetch(`${API_BASE}/admin/clients/${id}/background`, {
          method: 'POST',
          body: formData,
          credentials: 'include',
        });
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new ApiError(response.status, response.statusText, data);
        }
        return response.json() as Promise<{ login_background_uri: string }>;
      },

      removeBackground: (id: string) =>
        request<void>(`/admin/clients/${id}/background`, { method: 'DELETE' }),
    },

    auditLogs: {
      list: (params?: {
        limit?: number;
        offset?: number;
        userId?: string;
        action?: string;
        startDate?: number;
        endDate?: number;
      }) =>
        request<import('../types').PaginatedResponse<import('../types').AuditLog>>(
          `/admin/audit-logs?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {}).filter(([, v]) => v !== undefined)
            ) as Record<string, string>
          )}`
        ),
    },

    analytics: {
      overview: (params?: { startDate?: number; endDate?: number; clientId?: string }) =>
        request<import('../types').AnalyticsOverview>(
          `/admin/analytics/overview?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {}).filter(([, v]) => v !== undefined)
            ) as Record<string, string>
          )}`
        ),

      loginsOverTime: (params?: {
        startDate?: number;
        endDate?: number;
        interval?: 'hour' | 'day';
      }) =>
        request<import('../types').LoginOverTime[]>(
          `/admin/analytics/logins-over-time?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {}).filter(([, v]) => v !== undefined)
            ) as Record<string, string>
          )}`
        ),

      loginsByCountry: (params?: { startDate?: number; endDate?: number; limit?: number }) =>
        request<import('../types').CountryData[]>(
          `/admin/analytics/logins-by-country?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {})
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)])
            )
          )}`
        ),

      loginsByDevice: (params?: { startDate?: number; endDate?: number }) =>
        request<import('../types').DeviceData[]>(
          `/admin/analytics/logins-by-device?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {})
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)])
            )
          )}`
        ),

      loginsByBrowser: (params?: { startDate?: number; endDate?: number; limit?: number }) =>
        request<import('../types').BrowserData[]>(
          `/admin/analytics/logins-by-browser?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {})
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)])
            )
          )}`
        ),

      recentLogins: (params?: { limit?: number; userId?: string }) =>
        request<import('../types').LoginEvent[]>(
          `/admin/analytics/recent-logins?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {}).filter(([, v]) => v !== undefined)
            ) as Record<string, string>
          )}`
        ),
    },

    settings: {
      getCorsOrigins: () =>
        request<{ corsOrigins: string[]; source: 'db' | 'env' }>(
          '/admin/settings/cors-origins'
        ),

      updateCorsOrigins: (corsOrigins: string[]) =>
        request<void>('/admin/settings/cors-origins', {
          method: 'PUT',
          body: JSON.stringify({ corsOrigins }),
        }),

      getTurnstile: () =>
        request<{ enabled: boolean; siteKey: string; hasSecretKey: boolean }>(
          '/admin/settings/turnstile'
        ),

      updateTurnstile: (siteKey: string, secretKey: string) =>
        request<{ enabled: boolean; siteKey: string; hasSecretKey: boolean }>(
          '/admin/settings/turnstile',
          {
            method: 'PUT',
            body: JSON.stringify({ siteKey, secretKey }),
          }
        ),
    },

    invites: {
      list: (params?: { limit?: number; offset?: number }) =>
        request<import('../types').PaginatedResponse<import('../types').Invite>>(
          `/admin/invites?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {})
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)])
            )
          )}`
        ),

      get: (id: string) =>
        request<import('../types').Invite>(`/admin/invites/${id}`),

      create: (data: {
        email?: string;
        roleIds?: string[];
        maxUses?: number;
        expiresInDays?: number;
        title?: string;
        description?: string;
        clientIds?: string[];
      }) =>
        request<import('../types').Invite & { code: string }>('/admin/invites', {
          method: 'POST',
          body: JSON.stringify(data),
        }),

      disable: (id: string) =>
        request<{ message: string }>(`/admin/invites/${id}/disable`, {
          method: 'POST',
        }),

      delete: (id: string) =>
        request<void>(`/admin/invites/${id}`, { method: 'DELETE' }),
    },

    apiKeys: {
      list: (params?: { limit?: number; offset?: number }) =>
        request<import('../types').PaginatedResponse<import('../types').ApiKey>>(
          `/admin/api-keys?${new URLSearchParams(
            Object.fromEntries(
              Object.entries(params || {})
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => [k, String(v)])
            )
          )}`
        ),

      get: (id: string) =>
        request<import('../types').ApiKey>(`/admin/api-keys/${id}`),

      create: (data: {
        name: string;
        scopes?: string[];
        expiresInDays?: number;
      }) =>
        request<import('../types').ApiKey>('/admin/api-keys', {
          method: 'POST',
          body: JSON.stringify(data),
        }),

      disable: (id: string) =>
        request<{ message: string }>(`/admin/api-keys/${id}/disable`, {
          method: 'POST',
        }),

      delete: (id: string) =>
        request<void>(`/admin/api-keys/${id}`, { method: 'DELETE' }),
    },
  },
};

export { ApiError };
