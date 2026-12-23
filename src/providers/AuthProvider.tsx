/**
 * Beyond Financials - Authentication & Identity React Context Provider
 * 
 * Manages authenticated user state, session validation, registration,
 * login, password changes, active sessions, and security events.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  ReactNode,
  useCallback,
} from 'react';
import { UserProfile, SessionInfo, SecurityEvent, ReauthSessionResult } from '../types/auth';
import { performBiometricLogin } from '../utils/webauthn';
import { useRouter } from '../router/Router';
import {
  apiFetch,
  broadcastAuthEvent,
  clearCsrfToken,
  getCsrfToken,
  setCsrfToken,
  subscribeAuthEvents,
  subscribeSessionExpired,
} from '../utils/apiSession';

interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  termsAccepted: boolean;
  country?: string;
  countryCode?: string;
}

interface BootstrapAdminPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  adminKey?: string;
}

interface AuthContextType {
  user: UserProfile | null;
  session: SessionInfo | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; message: string; error?: string }>;
  loginWithBiometrics: (email?: string) => Promise<{ success: boolean; message: string; error?: string }>;
  register: (payload: RegisterPayload) => Promise<{ success: boolean; message: string; error?: string }>;
  bootstrapAdmin: (
    payload: BootstrapAdminPayload
  ) => Promise<{ success: boolean; message: string; error?: string }>;
  logout: () => Promise<void>;
  updateProfile: (data: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    country?: string;
    timezone?: string;
    locale?: string;
  }) => Promise<{ success: boolean; message: string; error?: string }>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<{ success: boolean; message: string; error?: string; securityNotice?: string }>;
  resendVerificationEmail: () => Promise<{ success: boolean; message: string; emailVerification?: string }>;
  getSessions: () => Promise<SessionInfo[]>;
  revokeSession: (sessionId: string) => Promise<boolean>;
  revokeOtherSessions: () => Promise<boolean>;
  getSecurityEvents: (limit?: number) => Promise<SecurityEvent[]>;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; message: string; devResetToken?: string }>;
  resetPasswordWithToken: (
    token: string,
    newPassword: string,
    confirmPassword: string
  ) => Promise<{ success: boolean; message: string }>;
  reauthenticate: (password: string) => Promise<{
    success: boolean;
    message: string;
    code?: string;
    data?: ReauthSessionResult;
  }>;
  acceptStaffInvitation: (payload: {
    token: string;
    password: string;
    confirmPassword: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
  }) => Promise<{ success: boolean; message: string; code?: string }>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LEGACY_SESSION_STORAGE_KEY = 'bf_auth_session_token';

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { navigate } = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const authGenerationRef = useRef<number>(0);
  const loggingOutRef = useRef<boolean>(false);

  const isProtectedWorkspacePath = useCallback(() => {
    if (typeof window === 'undefined') return false;
    const currentPath = window.location.pathname || '/';
    return (
      currentPath === '/app' ||
      currentPath.startsWith('/app/') ||
      currentPath === '/admin' ||
      (currentPath.startsWith('/admin/') && currentPath !== '/admin/setup')
    );
  }, []);

  const clearClientSessionState = useCallback(() => {
    clearCsrfToken();
    setUser(null);
    setSession(null);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
        window.sessionStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
      } catch {
        // Storage may be unavailable in restricted contexts.
      }
    }
  }, []);

  useEffect(() => {
    // Purge any legacy client storage token left from earlier builds.
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
        window.sessionStorage.removeItem(LEGACY_SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions.
      }
    }
  }, []);

  /**
   * Restores or validates the active HttpOnly cookie session directly from the server.
   * Survives full page reloads and external payment redirect returns (e.g. Paystack).
   */
  const refreshSession = useCallback(async () => {
    if (loggingOutRef.current) return;
    const generation = authGenerationRef.current;

    try {
      const res = await apiFetch('/api/auth/session', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (generation !== authGenerationRef.current || loggingOutRef.current) {
        return;
      }

      if (res.ok) {
        const result = await res.json();
        if (generation !== authGenerationRef.current || loggingOutRef.current) {
          return;
        }
        if (result.success && result.data?.user && result.data?.session) {
          setCsrfToken(result.data.csrfToken ?? null);
          setUser(result.data.user);
          setSession(result.data.session);
        } else {
          clearClientSessionState();
        }
      } else {
        clearClientSessionState();
      }
    } catch (err) {
      if (generation !== authGenerationRef.current || loggingOutRef.current) {
        return;
      }
      console.warn('[AUTH] Failed to refresh session from server:', err);
      clearClientSessionState();
    } finally {
      if (generation === authGenerationRef.current) {
        setIsLoading(false);
      }
    }
  }, [clearClientSessionState]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Multi-tab session consistency & graceful mid-session expiration handling
  useEffect(() => {
    const unsubscribe = subscribeAuthEvents((eventType) => {
      if (eventType === 'logout') {
        authGenerationRef.current += 1;
        clearClientSessionState();
        if (isProtectedWorkspacePath()) {
          navigate('/login', { replace: true });
        }
      } else {
        refreshSession();
      }
    });

    const unsubscribeExpired = subscribeSessionExpired(() => {
      authGenerationRef.current += 1;
      clearClientSessionState();
      if (isProtectedWorkspacePath()) {
        navigate('/login', { replace: true });
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshSession();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      unsubscribe();
      unsubscribeExpired();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearClientSessionState, isProtectedWorkspacePath, navigate, refreshSession]);

  /**
   * Login Handler (sets HttpOnly cookie server-side; stores only CSRF token in memory)
   */
  const login = async (email: string, password: string) => {
    try {
      const res = await apiFetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Client': 'browser',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Login failed. Please verify your credentials.',
          error: data.error?.code || 'AUTH_ERROR',
        };
      }

      const { user: userProfile, session: sessionData, csrfToken } = data.data;
      authGenerationRef.current += 1;
      setCsrfToken(csrfToken ?? null);
      setUser(userProfile);
      setSession(sessionData);
      broadcastAuthEvent('login');

      return {
        success: true,
        message: data.message || 'Welcome back to Beyond Financials.',
      };
    } catch {
      return {
        success: false,
        message: 'Network error communicating with authentication service. Please check your connection.',
        error: 'NETWORK_ERROR',
      };
    }
  };

  /**
   * WebAuthn Biometric / Passkey Login Handler
   */
  const loginWithBiometrics = async (email?: string) => {
    try {
      const result = await performBiometricLogin(email);
      authGenerationRef.current += 1;
      setCsrfToken(result.csrfToken ?? null);
      setUser(result.user);
      setSession(result.session);
      broadcastAuthEvent('login');
      return {
        success: true,
        message: result.message || 'Biometric sign-in successful.',
      };
    } catch (err) {
      return {
        success: false,
        message:
          err instanceof Error
            ? err.message
            : 'Biometric sign-in failed. Please try again or sign in with your password.',
        error: 'WEBAUTHN_AUTH_ERROR',
      };
    }
  };

  /**
   * Register Handler
   */
  const register = async (payload: RegisterPayload) => {
    try {
      const res = await apiFetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Client': 'browser',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Registration failed. Please check form entries.',
          error: data.error?.code || 'REGISTRATION_ERROR',
        };
      }

      const { user: userProfile, session: sessionData, csrfToken } = data.data;
      authGenerationRef.current += 1;
      setCsrfToken(csrfToken ?? null);
      setUser(userProfile);
      setSession(sessionData);
      broadcastAuthEvent('login');

      return {
        success: true,
        message: data.message || 'Account created successfully.',
      };
    } catch {
      return {
        success: false,
        message: 'Network error during registration. Please try again.',
        error: 'NETWORK_ERROR',
      };
    }
  };

  /**
   * One-Time Super Admin Bootstrap Handler
   */
  const bootstrapAdmin = async (payload: BootstrapAdminPayload) => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Auth-Client': 'browser',
      };
      if (payload.adminKey?.trim()) {
        headers['x-admin-key'] = payload.adminKey.trim();
      }
      const res = await apiFetch('/api/auth/admin-bootstrap', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Unable to complete Super Admin setup.',
          error: data.error?.code || 'ADMIN_BOOTSTRAP_ERROR',
        };
      }

      const { user: userProfile, session: sessionData, csrfToken } = data.data;
      authGenerationRef.current += 1;
      setCsrfToken(csrfToken ?? null);
      setUser(userProfile);
      setSession(sessionData);
      broadcastAuthEvent('login');

      return {
        success: true,
        message: data.message || 'Super Admin account activated.',
      };
    } catch {
      return {
        success: false,
        message: 'Network error communicating with authentication service.',
        error: 'NETWORK_ERROR',
      };
    }
  };

  const refreshCsrfToken = useCallback(async (): Promise<string | null> => {
    try {
      const csrfRes = await apiFetch('/api/auth/csrf', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (csrfRes.ok) {
        const csrfData = await csrfRes.json();
        const token = typeof csrfData?.data?.csrfToken === 'string' ? csrfData.data.csrfToken : null;
        if (token) {
          setCsrfToken(token);
          return token;
        }
      }
    } catch {
      // Fall through so logout still completes locally
    }
    return null;
  }, []);

  /**
   * Logout Handler (revokes server session, clears HttpOnly cookie, broadcasts across tabs, and redirects to /login)
   */
  const logout = useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    authGenerationRef.current += 1;

    try {
      if (!getCsrfToken()) {
        await refreshCsrfToken();
      }

      let res = await apiFetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });

      // If the in-memory CSRF token was missing or stale, refresh once and retry so the server clears bf_session.
      if (res.status === 403) {
        clearCsrfToken();
        const freshToken = await refreshCsrfToken();
        if (freshToken) {
          res = await apiFetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include',
          });
        }
      }
    } catch (err) {
      console.warn('[AUTH] Server logout error:', err);
    } finally {
      clearClientSessionState();
      broadcastAuthEvent('logout');
      setIsLoading(false);
      loggingOutRef.current = false;
      navigate('/login', { replace: true });
    }
  }, [clearClientSessionState, navigate, refreshCsrfToken]);

  /**
   * Profile Update Handler
   */
  const updateProfile = async (updates: {
    firstName?: string;
    lastName?: string;
    phone?: string;
    country?: string;
    timezone?: string;
    locale?: string;
  }) => {
    if (!user) return { success: false, message: 'Authentication required' };

    try {
      const res = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(updates),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Failed to update profile.',
          error: data.error?.code,
        };
      }

      setUser(data.data);
      return {
        success: true,
        message: 'Profile updated successfully.',
      };
    } catch {
      return {
        success: false,
        message: 'Network error updating profile.',
      };
    }
  };

  /**
   * Change Password Handler (updates rotated session & fresh CSRF token)
   */
  const changePassword = async (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ) => {
    if (!user) return { success: false, message: 'Authentication required' };

    try {
      const res = await apiFetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        return {
          success: false,
          message: data.message || 'Failed to change password.',
          error: data.error?.code,
        };
      }

      if (data.data?.csrfToken) {
        setCsrfToken(data.data.csrfToken);
      }
      if (data.data?.session) {
        setSession(data.data.session);
      }
      broadcastAuthEvent('refresh');

      return {
        success: true,
        message: data.message || 'Password changed successfully.',
        securityNotice: data.data?.securityNotice,
      };
    } catch {
      return {
        success: false,
        message: 'Network error updating password.',
      };
    }
  };

  /**
   * Active Sessions API
   */
  const getSessions = async (): Promise<SessionInfo[]> => {
    if (!user) return [];

    try {
      const res = await apiFetch('/api/auth/sessions', {
        credentials: 'include',
      });
      const data = await res.json();
      return data.success && Array.isArray(data.data) ? data.data : [];
    } catch {
      return [];
    }
  };

  const revokeSession = async (sessionId: string): Promise<boolean> => {
    if (!user) return false;

    try {
      const res = await apiFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      if (data.success && session?.sessionId === sessionId) {
        authGenerationRef.current += 1;
        clearClientSessionState();
        broadcastAuthEvent('logout');
        navigate('/login', { replace: true });
      }
      return Boolean(data.success);
    } catch {
      return false;
    }
  };

  const revokeOtherSessions = async (): Promise<boolean> => {
    if (!user) return false;

    try {
      const res = await apiFetch('/api/auth/sessions', {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json();
      return Boolean(data.success);
    } catch {
      return false;
    }
  };

  /**
   * Security Audit Events API
   */
  const getSecurityEvents = async (limit: number = 20): Promise<SecurityEvent[]> => {
    if (!user) return [];

    try {
      const res = await apiFetch(`/api/auth/security-events?limit=${limit}`, {
        credentials: 'include',
      });
      const data = await res.json();
      return data.success && Array.isArray(data.data) ? data.data : [];
    } catch {
      return [];
    }
  };

  /**
   * Forgot & Reset Password
   */
  const requestPasswordReset = async (email: string) => {
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      return {
        success: data.success,
        message: data.message,
        devResetToken: data.data?.devResetToken,
      };
    } catch {
      return {
        success: false,
        message: 'Unable to process password reset request at this time.',
      };
    }
  };

  const resendVerificationEmail = async () => {
    if (!user) return { success: false, message: 'Authentication required' };

    try {
      const res = await apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
      });
      const data = await res.json();
      if (data.success && data.data?.emailVerification === 'skipped') {
        await refreshSession();
      }
      return {
        success: Boolean(data.success),
        message: data.message || 'Unable to send a verification email.',
        emailVerification: data.data?.emailVerification,
      };
    } catch {
      return { success: false, message: 'Network error requesting a verification email.' };
    }
  };

  const resetPasswordWithToken = async (
    token: string,
    newPassword: string,
    confirmPassword: string
  ) => {
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token, newPassword, confirmPassword }),
      });
      const data = await res.json();
      if (data.success) {
        clearClientSessionState();
        broadcastAuthEvent('logout');
      }
      return {
        success: data.success,
        message: data.message,
      };
    } catch {
      return {
        success: false,
        message: 'Network error attempting to reset password.',
      };
    }
  };

  const reauthenticate = async (
    password: string
  ): Promise<{
    success: boolean;
    message: string;
    code?: string;
    data?: ReauthSessionResult;
  }> => {
    try {
      const res = await apiFetch('/api/auth/reauthenticate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });
      const payload = await res.json();
      if (res.ok && payload?.success && payload?.data) {
        const result = payload.data as ReauthSessionResult;
        setSession((prev) =>
          prev
            ? {
                ...prev,
                lastReauthAt: result.reauthenticatedAt,
              }
            : prev
        );
        return {
          success: true,
          message: payload.message || 'Identity confirmed.',
          data: result,
        };
      }
      return {
        success: false,
        message: payload?.error?.message || payload?.message || 'Unable to verify password.',
        code: payload?.error?.code,
      };
    } catch {
      return {
        success: false,
        message: 'Network error confirming your password. Please try again.',
        code: 'NETWORK_ERROR',
      };
    }
  };

  const acceptStaffInvitation = async (payload: {
    token: string;
    password: string;
    confirmPassword: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
  }): Promise<{ success: boolean; message: string; code?: string }> => {
    try {
      const res = await apiFetch('/api/auth/staff-invitations/accept', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Auth-Client': 'browser',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.success && data?.data?.user && data?.data?.session) {
        authGenerationRef.current += 1;
        setCsrfToken(data.data.csrfToken ?? null);
        setUser(data.data.user);
        setSession(data.data.session);
        broadcastAuthEvent('login');
        return {
          success: true,
          message: data.message || 'Staff account activated.',
        };
      }
      return {
        success: false,
        message: data?.error?.message || data?.message || 'Unable to activate staff invitation.',
        code: data?.error?.code,
      };
    } catch {
      return {
        success: false,
        message: 'Network error activating your staff account. Please try again.',
        code: 'NETWORK_ERROR',
      };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        isAuthenticated: Boolean(user && session),
        login,
        loginWithBiometrics,
        register,
        bootstrapAdmin,
        logout,
        updateProfile,
        changePassword,
        getSessions,
        revokeSession,
        revokeOtherSessions,
        getSecurityEvents,
        requestPasswordReset,
        resetPasswordWithToken,
        reauthenticate,
        acceptStaffInvitation,
        resendVerificationEmail,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
