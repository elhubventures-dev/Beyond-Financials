/**
 * Beyond Financials - Browser Cookie Session & CSRF Fetch Bridge
 *
 * Security Guarantees:
 * - NEVER stores session tokens in JavaScript memory, localStorage, or sessionStorage.
 * - Holds ONLY the per-session CSRF synchronizer token in ephemeral module memory
 *   (refreshed automatically from `GET /api/auth/session` on page reload).
 * - Ensures every same-origin `/api/*` fetch automatically includes HttpOnly cookies
 *   (`credentials: 'include'`) and attaches `X-CSRF-Token` on all state-changing
 *   requests (`POST`, `PUT`, `PATCH`, `DELETE`).
 * - Coordinates multi-tab login, logout, and password-change rotation via
 *   `BroadcastChannel` without storing any secret tokens in Web Storage.
 */

export type AuthSyncEventType = 'login' | 'logout' | 'refresh';

const AUTH_CHANNEL_NAME = 'beyond_financials_auth_sync';
const AUTH_STORAGE_PING_KEY = 'bf_auth_sync_ping';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const BROWSER_AUTH_ISSUE_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/admin-bootstrap',
  '/api/auth/webauthn/login/verify',
  '/api/auth/staff-invitations/accept',
]);

const SESSION_EXPIRED_ERROR_CODES = new Set(['INVALID_SESSION', 'AUTH_REQUIRED']);
const SESSION_EXPIRED_IGNORED_PATHS = new Set([
  '/api/auth/session',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/logout',
  '/api/auth/admin-bootstrap',
  '/api/auth/change-password',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/verify-email',
  '/api/auth/webauthn/login/options',
  '/api/auth/webauthn/login/verify',
  '/api/auth/reauthenticate',
  '/api/auth/staff-invitations/inspect',
  '/api/auth/staff-invitations/accept',
  '/api/admin/auth/verify',
  '/api/admin/kyc/auth/verify',
  '/api/admin/ledger/auth/verify',
  '/api/admin/loans/auth/verify',
]);

let inMemoryCsrfToken: string | null = null;
let bridgeInstalled = false;
const sessionExpiredListeners = new Set<() => void>();

export function subscribeSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  inMemoryCsrfToken = null;
  for (const listener of sessionExpiredListeners) {
    try {
      listener();
    } catch {
      // Isolate listener errors
    }
  }
}

export function setCsrfToken(token: string | null | undefined): void {
  inMemoryCsrfToken = typeof token === 'string' && token.trim().length > 0 ? token.trim() : null;
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

export function clearCsrfToken(): void {
  inMemoryCsrfToken = null;
}

function resolveSameOriginApiPath(input: RequestInfo | URL): string | null {
  if (typeof window === 'undefined') return null;

  let rawUrl = '';
  if (typeof input === 'string') {
    rawUrl = input;
  } else if (input instanceof URL) {
    rawUrl = input.toString();
  } else if (typeof Request !== 'undefined' && input instanceof Request) {
    rawUrl = input.url;
  }

  if (!rawUrl) return null;

  try {
    const parsed = new URL(rawUrl, window.location.origin);
    if (parsed.origin !== window.location.origin) {
      return null;
    }
    if (parsed.pathname === '/api' || parsed.pathname.startsWith('/api/')) {
      return parsed.pathname;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Cookie-session & CSRF-aware fetch wrapper for same-origin `/api/*` requests.
 * Delegates directly to `globalThis.fetch` without mutating `window.fetch`, ensuring
 * compatibility with sandboxed runtimes where `window.fetch` is a read-only getter.
 * Leaves all third-party/external requests untouched.
 */
export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const nativeFetch = globalThis.fetch.bind(globalThis);
  const apiPath = resolveSameOriginApiPath(input);
  if (!apiPath) {
    return nativeFetch(input, init);
  }

  const baseHeaders =
    init?.headers ?? (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined);
  const headers = new Headers(baseHeaders);

  // Strip any invalid placeholder Bearer headers
  const authHeader = headers.get('Authorization');
  if (
    authHeader &&
    (authHeader === 'Bearer null' || authHeader === 'Bearer undefined' || authHeader.trim() === 'Bearer')
  ) {
    headers.delete('Authorization');
  }

  const method = (
    init?.method ||
    (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')
  ).toUpperCase();

  if (BROWSER_AUTH_ISSUE_PATHS.has(apiPath) && !headers.has('X-Auth-Client')) {
    headers.set('X-Auth-Client', 'browser');
  }

  if (
    STATE_CHANGING_METHODS.has(method) &&
    inMemoryCsrfToken &&
    !headers.has('X-CSRF-Token') &&
    !headers.has('Authorization')
  ) {
    headers.set('X-CSRF-Token', inMemoryCsrfToken);
  }

  const nextInit: RequestInit = {
    ...init,
    credentials: init?.credentials ?? 'include',
    headers,
  };

  const usesExplicitNonCookieAuth = headers.has('Authorization') || headers.has('x-admin-key');

  return nativeFetch(input, nextInit).then((res) => {
    if (
      res.status === 401 &&
      !usesExplicitNonCookieAuth &&
      !SESSION_EXPIRED_IGNORED_PATHS.has(apiPath) &&
      sessionExpiredListeners.size > 0
    ) {
      res
        .clone()
        .json()
        .then((payload) => {
          const code = payload?.error?.code;
          if (typeof code === 'string' && SESSION_EXPIRED_ERROR_CODES.has(code)) {
            notifySessionExpired();
          }
        })
        .catch(() => {
          // Non-JSON 401 response; leave caller to handle
        });
    }
    return res;
  });
}

/**
 * Retained as a safe no-op for backward compatibility.
 * All application API calls use `apiFetch` directly so `window.fetch` is never mutated.
 */
export function installApiFetchBridge(): void {
  bridgeInstalled = true;
}

/**
 * Broadcasts a token-free session lifecycle event to other open browser tabs.
 */
export function broadcastAuthEvent(type: AuthSyncEventType): void {
  if (typeof window === 'undefined') return;
  const payload = { type, ts: Date.now() };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    } catch {
      // Ignore restricted channel environments
    }
  }

  // Token-free storage ping fallback for browsers without BroadcastChannel support
  try {
    window.localStorage.setItem(AUTH_STORAGE_PING_KEY, JSON.stringify(payload));
    window.localStorage.removeItem(AUTH_STORAGE_PING_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Subscribes to cross-tab session lifecycle events (login, logout, password-change refresh).
 */
export function subscribeAuthEvents(
  listener: (type: AuthSyncEventType) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
      channel.onmessage = (event: MessageEvent) => {
        const type = event.data?.type;
        if (type === 'login' || type === 'logout' || type === 'refresh') {
          listener(type);
        }
      };
    } catch {
      channel = null;
    }
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== AUTH_STORAGE_PING_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      const type = parsed?.type;
      if (type === 'login' || type === 'logout' || type === 'refresh') {
        listener(type);
      }
    } catch {
      // Ignore malformed events
    }
  };

  window.addEventListener('storage', onStorage);

  return () => {
    window.removeEventListener('storage', onStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // Ignore close errors
      }
    }
  };
}
