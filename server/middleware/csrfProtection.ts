/**
 * Beyond Financials - Origin Allowlist & Per-Session CSRF Protection Middleware
 *
 * Security Policy:
 * 1. Protects ALL state-changing HTTP methods (`POST`, `PUT`, `PATCH`, `DELETE`).
 * 2. Safe methods (`GET`, `HEAD`, `OPTIONS`) are read-only and exempt.
 * 3. External signed payment webhooks (`/api/webhooks/payments/*`) use HMAC-SHA512
 *    raw-body signatures (never cookies) and are exempt.
 * 4. Pure Bearer-only API clients (requests with `Authorization: Bearer ...` and NO
 *    `bf_session` cookie) are exempt from CSRF token requirements.
 * 5. Cross-origin Origin validation:
 *    - Whenever an `Origin` header is present on any state-changing `/api/*` request,
 *      it MUST match the exact configured allowlist (`ALLOWED_ORIGINS`, `APP_BASE_URL`,
 *      `WEBAUTHN_ORIGIN`, `VERCEL_URL`, or exact same-origin `Host`). No wildcards.
 *    - Prevents both authenticated CSRF and unauthenticated Login/Registration CSRF.
 * 6. Cookie-authenticated state-changing requests (`bf_session` cookie present without
 *    a valid overriding Bearer header):
 *    - Missing-Origin policy: If `Origin` is absent, falls back to checking `Referer`'s
 *      exact origin against the allowlist. If BOTH `Origin` and `Referer` are absent,
 *      the request is REJECTED fail-closed (`403 CSRF_ORIGIN_REQUIRED`).
 *    - Per-session synchronizer CSRF token: Must provide `X-CSRF-Token` matching the
 *      authenticated cookie session's server-stored `csrf_token` via constant-time
 *      comparison (`403 CSRF_TOKEN_INVALID` on missing or mismatched token).
 *    - Note: Auth session-issuing entrypoints (`/api/auth/login`, `/api/auth/register`,
 *      `/api/auth/admin-bootstrap`, `/api/auth/webauthn/login/options`,
 *      `/api/auth/webauthn/login/verify`, `/api/auth/forgot-password`,
 *      `/api/auth/reset-password`, `/api/auth/verify-email`) validate Origin even if a
 *      stale cookie exists, without requiring a pre-existing CSRF token so users with
 *      expired/stale cookies can always sign back in safely.
 */

import type { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import {
  CSRF_HEADER_NAME,
  extractSessionCookie,
  normalizeExactOrigin,
  resolveAllowedOrigins,
  timingSafeTokenEqual,
} from '../services/sessionCookie';
import { userStore } from '../services/userStore';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// Unauthenticated public auth/intake endpoints that still enforce Origin validation
// when Origin is present, but do not require an existing session CSRF token even if
// the browser happens to hold a stale/expired bf_session cookie.
const PRE_AUTH_CSRF_TOKEN_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/admin-bootstrap',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/verify-email',
  '/api/auth/staff-invitations/inspect',
  '/api/auth/staff-invitations/accept',
  '/api/auth/webauthn/login/options',
  '/api/auth/webauthn/login/verify',
  '/api/waitlist',
  '/api/waitlist/unsubscribe',
  '/api/contact',
]);

function hasExplicitNonCookieAuth(req: Request, pathname: string): boolean {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    return true;
  }
  const sessionIdHeader = req.headers['x-session-id'];
  if (typeof sessionIdHeader === 'string' && sessionIdHeader.trim().length > 0) {
    return true;
  }
  if (pathname === '/api/admin' || pathname.startsWith('/api/admin/')) {
    const adminKeyHeader = req.headers['x-admin-key'];
    if (typeof adminKeyHeader === 'string' && adminKeyHeader.trim().length > 0) {
      return true;
    }
  }
  return false;
}

function getNormalizedPath(req: Request): string {
  const combined = `${req.baseUrl || ''}${req.path || ''}`;
  const raw = (combined || req.originalUrl || req.url || '').split('?')[0];
  return raw.endsWith('/') && raw.length > 1 ? raw.slice(0, -1) : raw;
}

/**
 * Global Express middleware enforcing Origin allowlist + per-session CSRF token
 * protection across all `/api/*` state-changing routes.
 */
export async function csrfProtectionMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const method = req.method.toUpperCase();
    if (!STATE_CHANGING_METHODS.has(method)) {
      return next();
    }

    const pathname = getNormalizedPath(req);

    // Signed external payment webhooks are authenticated via raw-body HMAC-SHA512, never cookies
    if (pathname.startsWith('/api/webhooks/payments')) {
      return next();
    }

    const allowedOrigins = resolveAllowedOrigins(req);
    const hasOriginHeader = req.headers.origin !== undefined;
    const rawOriginHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    const cookieToken = extractSessionCookie(req);
    const hasExplicitAuth = hasExplicitNonCookieAuth(req, pathname);

    // 1. Whenever an Origin header is present on a state-changing request, ALWAYS validate
    //    it against the exact allowlist (blocks cross-origin Login CSRF, API CSRF, and malformed/empty/null origins).
    if (hasOriginHeader) {
      const normalizedOrigin = normalizeExactOrigin(rawOriginHeader);
      if (!normalizedOrigin || !allowedOrigins.has(normalizedOrigin)) {
        return next(
          new AppError(
            'Cross-origin request rejected: untrusted request origin.',
            403,
            'CSRF_ORIGIN_REJECTED'
          )
        );
      }
    }

    // 2. Explicit non-cookie API requests (no session cookie, or explicit Authorization/x-session-id/x-admin-key
    //    taking strict precedence over cookies in auth/adminAuth) do not use ambient cookie authority.
    if (!cookieToken || hasExplicitAuth) {
      return next();
    }

    // 3. Cookie-authenticated state-changing request: enforce Missing-Origin policy.
    if (!rawOriginHeader) {
      const rawReferer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
      if (!rawReferer) {
        return next(
          new AppError(
            'Request rejected: missing Origin header on cookie-authenticated request.',
            403,
            'CSRF_ORIGIN_REQUIRED'
          )
        );
      }

      const refererOrigin = normalizeExactOrigin(rawReferer);
      if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
        return next(
          new AppError(
            'Cross-origin request rejected: untrusted request referer.',
            403,
            'CSRF_ORIGIN_REJECTED'
          )
        );
      }
    }

    // 4. Pre-authentication public endpoints (login, register, forgot/reset password, etc.)
    //    do not require a pre-existing session CSRF token so stale cookies cannot lock users out.
    if (PRE_AUTH_CSRF_TOKEN_EXEMPT_PATHS.has(pathname)) {
      return next();
    }

    // 5. Enforce per-session synchronizer CSRF token (`X-CSRF-Token`) for all protected
    //    cookie-authenticated state-changing routes.
    const providedCsrf =
      typeof req.headers[CSRF_HEADER_NAME] === 'string'
        ? req.headers[CSRF_HEADER_NAME].trim()
        : '';

    if (!providedCsrf) {
      return next(
        new AppError(
          'Missing CSRF verification token. Please refresh the page and try again.',
          403,
          'CSRF_TOKEN_MISSING'
        )
      );
    }

    let validation;
    try {
      validation = await userStore.validateSession(cookieToken, 'cookie');
    } catch {
      return next(
        new AppError(
          'Authentication service temporarily unavailable. Please try again shortly.',
          503,
          'AUTH_BACKEND_UNAVAILABLE'
        )
      );
    }

    // If the session cookie is expired/revoked/invalid or belongs to a suspended/deactivated/
    // pending-verification account, let downstream auth middleware emit the deterministic
    // 401/403 status code and clear the session cookie cleanly.
    if (!validation.valid) {
      return next();
    }

    if (
      !validation.session.csrfToken ||
      !timingSafeTokenEqual(providedCsrf, validation.session.csrfToken)
    ) {
      return next(
        new AppError(
          'Invalid CSRF verification token. Please refresh the page and try again.',
          403,
          'CSRF_TOKEN_INVALID'
        )
      );
    }

    return next();
  } catch (error) {
    return next(error);
  }
}
