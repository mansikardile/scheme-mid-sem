import type { CategoryType, UserProfile } from '../types';

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const friendlyMessage =
      res.status === 502 || res.status === 503 || res.status === 504
        ? 'Backend server (port 8080) is not responding. Please ensure the server is running and try again.'
        : data.error || `Request failed (${res.status})`;
    const err = new Error(friendlyMessage) as Error & {
      code?: string;
      status?: number;
    };
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export interface SessionResponse {
  authenticated: boolean;
  user: UserProfile | null;
  savedSchemes: string[];
}

export const authService = {
  getSession: async (): Promise<SessionResponse> => {
    try {
      return await apiRequest<SessionResponse>('/api/auth/session', { method: 'GET' });
    } catch {
      return { authenticated: false, user: null, savedSchemes: [] };
    }
  },

  signUp: async (params: {
    email: string;
    password: string;
    fullName: string;
    selectedCategory: CategoryType;
  }): Promise<{ needsVerification: boolean; userSub?: string; email: string }> => {
    return apiRequest('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  confirmSignUp: async (params: {
    email: string;
    code: string;
    password?: string;
    fullName?: string;
    selectedCategory?: CategoryType;
  }): Promise<{
    confirmed: boolean;
    signedIn: boolean;
    user?: UserProfile;
    savedSchemes?: string[];
  }> => {
    return apiRequest('/api/auth/confirm', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  resendCode: async (email: string): Promise<{ sent: boolean }> => {
    return apiRequest('/api/auth/resend-code', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  login: async (params: {
    email: string;
    password: string;
  }): Promise<{ user: UserProfile; savedSchemes: string[] }> => {
    return apiRequest('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  forgotPassword: async (email: string): Promise<{ sent: boolean }> => {
    return apiRequest('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  confirmForgotPassword: async (params: {
    email: string;
    code: string;
    newPassword: string;
  }): Promise<{ reset: boolean }> => {
    return apiRequest('/api/auth/confirm-forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: params.email, code: params.code, newPassword: params.newPassword }),
    });
  },

  logout: async (): Promise<void> => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => null);
  },
};

// Backwards-compatible minimal shim for logout callers
export const supabase = {
  auth: {
    signOut: async (): Promise<{ error: any }> => {
      await authService.logout();
      return { error: null };
    },
  },
};

export const storageService = {
  saveUserProfile: async (_userId: string, data: UserProfile): Promise<UserProfile | null> => {
    const res = await apiRequest<{ profile: UserProfile }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify({ profile: data }),
    });
    return res.profile;
  },

  getUserProfile: async (_userId: string): Promise<UserProfile | null> => {
    try {
      const res = await apiRequest<{ profile: UserProfile }>('/api/profile', {
        method: 'GET',
      });
      return res.profile || null;
    } catch {
      return null;
    }
  },

  saveSavedSchemes: async (_userId: string, schemeIds: string[]): Promise<string[]> => {
    const res = await apiRequest<{ schemeIds: string[] }>('/api/saved-schemes', {
      method: 'PUT',
      body: JSON.stringify({ schemeIds }),
    });
    return res.schemeIds || [];
  },

  getSavedSchemes: async (_userId: string): Promise<string[]> => {
    try {
      const res = await apiRequest<{ schemeIds: string[] }>('/api/saved-schemes', {
        method: 'GET',
      });
      return res.schemeIds || [];
    } catch {
      return [];
    }
  },
};
