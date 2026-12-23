/**
 * Beyond Financials - Distributed Rate Limiting Middleware
 *
 * Replaces process-local in-memory rate-limiting Maps with PostgreSQL-backed
 * atomic counters (`rate_limit_buckets`) shared across Node replicas and
 * Vercel serverless instances.
 *
 * Protects authentication, registration, password recovery, admin verification,
 * WebAuthn, KYC, wallet, payout, statement, and public intake routes.
 */

import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { AppError } from './errorHandler';
import {
  DistributedRateLimitStore,
  buildHashedIpSubject,
  buildUserOrHashedIpSubject,
  rateLimitStore,
  readRateLimitEnvInt,
  type RateLimitDecision,
  type RateLimitFailureMode,
} from '../services/rateLimitStore';

export interface DistributedRateLimitOptions {
  /** Logical scope name stored in `rate_limit_buckets.scope` (e.g. 'auth:login'). */
  scope: string;
  /** Default window duration in milliseconds. */
  windowMs: number;
  /** Default maximum requests per window. */
  maxRequests: number;
  /** Optional env var names to override windowMs / maxRequests dynamically at runtime. */
  windowMsEnvVar?: string;
  maxRequestsEnvVar?: string;
  /** Custom subject key builder (defaults to privacy-preserving hashed client IP). */
  keyGenerator?: (req: Request) => string;
  /** Error code returned on HTTP 429 (defaults to 'RATE_LIMIT_EXCEEDED'). */
  errorCode?: string;
  /** Human-readable message builder on HTTP 429. */
  message?: string | ((retryAfterSeconds: number) => string);
  /** Behavior if PostgreSQL is unreachable (defaults to 'fail-closed' -> HTTP 503). */
  failureMode?: RateLimitFailureMode;
  /** Optional override to enforce production limits during NODE_ENV=test. */
  enforceInTests?: boolean;
  /** Optional store instance (defaults to shared `rateLimitStore`). */
  store?: DistributedRateLimitStore;
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  endpointName: string;
  windowMsEnvVar?: string;
  maxRequestsEnvVar?: string;
  keyGenerator?: (req: Request) => string;
  failureMode?: RateLimitFailureMode;
}

/**
 * Writes standard rate-limit response headers (`X-RateLimit-*` and `Retry-After` on 429).
 */
export function applyRateLimitHeaders(res: Response, decision: RateLimitDecision): void {
  if (decision.degraded) return;
  res.setHeader('X-RateLimit-Limit', String(decision.limit));
  res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
  res.setHeader('X-RateLimit-Reset', String(Math.ceil(decision.resetAtMs / 1000)));
  if (!decision.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, decision.retryAfterSeconds)));
  }
}

/**
 * Selects the strictest rate-limit decision across multiple applicable buckets
 * (for example, IP + email checks on public intake routes) so response headers
 * never advertise a more generous remaining allowance than the tightest bucket.
 */
export function selectStrictestRateLimitDecision(
  primary: RateLimitDecision,
  ...others: RateLimitDecision[]
): RateLimitDecision {
  const all = [primary, ...others];
  const nonDegraded = all.filter((d) => !d.degraded);
  if (nonDegraded.length === 0) {
    return primary;
  }

  const blocked = nonDegraded.filter((d) => !d.allowed);
  if (blocked.length > 0) {
    return blocked.reduce((strictest, current) => {
      if (current.retryAfterSeconds !== strictest.retryAfterSeconds) {
        return current.retryAfterSeconds > strictest.retryAfterSeconds ? current : strictest;
      }
      if (current.resetAtMs !== strictest.resetAtMs) {
        return current.resetAtMs > strictest.resetAtMs ? current : strictest;
      }
      return current.limit < strictest.limit ? current : strictest;
    });
  }

  return nonDegraded.reduce((strictest, current) => {
    if (current.remaining !== strictest.remaining) {
      return current.remaining < strictest.remaining ? current : strictest;
    }
    if (current.limit !== strictest.limit) {
      return current.limit < strictest.limit ? current : strictest;
    }
    return current.resetAtMs > strictest.resetAtMs ? current : strictest;
  });
}

/**
 * Creates an Express middleware backed by PostgreSQL distributed rate limiting.
 */
export function createDistributedRateLimiter(options: DistributedRateLimitOptions): RequestHandler {
  const {
    scope,
    windowMs,
    maxRequests,
    windowMsEnvVar,
    maxRequestsEnvVar,
    keyGenerator = buildHashedIpSubject,
    errorCode = 'RATE_LIMIT_EXCEEDED',
    message,
    failureMode = 'fail-closed',
    enforceInTests,
    store = rateLimitStore,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const resolvedWindowMs = windowMsEnvVar
        ? readRateLimitEnvInt(windowMsEnvVar, windowMs, 1_000, 86_400_000)
        : windowMs;
      const resolvedMaxRequests = maxRequestsEnvVar
        ? readRateLimitEnvInt(maxRequestsEnvVar, maxRequests, 1, 100_000)
        : maxRequests;

      const subjectKey = keyGenerator(req);
      const decision = await store.consume({
        scope,
        subjectKey,
        windowMs: resolvedWindowMs,
        maxRequests: resolvedMaxRequests,
        failureMode,
        enforceInTests,
      });

      applyRateLimitHeaders(res, decision);

      if (!decision.allowed) {
        const retryAfter = Math.max(1, decision.retryAfterSeconds);
        const errorMessage =
          typeof message === 'function'
            ? message(retryAfter)
            : message ||
              `Too many requests. Please wait ${retryAfter} seconds before trying again.`;

        return next(new AppError(errorMessage, 429, errorCode));
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

/**
 * Backwards-compatible factory for authentication rate limiters.
 */
export function createAuthRateLimiter(options: RateLimitOptions): RequestHandler {
  const {
    windowMs,
    maxRequests,
    endpointName,
    windowMsEnvVar,
    maxRequestsEnvVar,
    keyGenerator,
    failureMode = 'fail-closed',
  } = options;

  return createDistributedRateLimiter({
    scope: `auth:${endpointName}`,
    windowMs,
    maxRequests,
    windowMsEnvVar,
    maxRequestsEnvVar,
    keyGenerator,
    errorCode: 'RATE_LIMIT_EXCEEDED',
    failureMode,
    message: (retryAfterSeconds) =>
      `Too many authentication requests for ${endpointName}. Please wait ${retryAfterSeconds} seconds before trying again.`,
  });
}

export function resetAuthRateLimitsForTests(): void {
  rateLimitStore.resetForTests();
}

// =====================================================================
// PRE-CONFIGURED AUTHENTICATION, ADMIN & WEBAUTHN RATE LIMITERS
// =====================================================================

export const loginRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 10, // 10 login attempts per 15 min per hashed IP
  windowMsEnvVar: 'RATE_LIMIT_LOGIN_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_LOGIN_MAX',
  endpointName: 'login',
  failureMode: 'fail-closed',
});

export const registerRateLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  maxRequests: 10, // 10 registrations per hour per hashed IP
  windowMsEnvVar: 'RATE_LIMIT_REGISTER_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_REGISTER_MAX',
  endpointName: 'register',
  failureMode: 'fail-closed',
});

export const passwordRecoveryRateLimiter = createAuthRateLimiter({
  windowMs: 30 * 60 * 1000, // 30 mins
  maxRequests: 5, // 5 recovery / verification requests per 30 mins per hashed IP
  windowMsEnvVar: 'RATE_LIMIT_RECOVERY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_RECOVERY_MAX',
  endpointName: 'recovery',
  failureMode: 'fail-closed',
});

/**
 * Protects authenticated email-verification resend requests per authenticated user ID
 * so users sharing a corporate/mobile NAT do not interfere with one another or with
 * unauthenticated password-recovery buckets.
 */
export const resendVerificationRateLimiter = createAuthRateLimiter({
  windowMs: 30 * 60 * 1000, // 30 mins
  maxRequests: 5, // 5 resend requests per 30 mins per authenticated user
  windowMsEnvVar: 'RATE_LIMIT_RECOVERY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_RECOVERY_MAX',
  endpointName: 'resend-verification',
  keyGenerator: buildUserOrHashedIpSubject,
  failureMode: 'fail-closed',
});

export const passwordChangeRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 6, // 6 password change attempts per 15 mins per user (or hashed IP)
  windowMsEnvVar: 'RATE_LIMIT_PASSWORD_CHANGE_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_PASSWORD_CHANGE_MAX',
  endpointName: 'password-change',
  keyGenerator: buildUserOrHashedIpSubject,
  failureMode: 'fail-closed',
});

/**
 * Protects all 4 administrative authentication verification endpoints
 * against brute-force guessing of ADMIN_API_KEY or admin credentials.
 */
export const adminAuthVerifyRateLimiter = createDistributedRateLimiter({
  scope: 'admin:auth-verify',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 8, // 8 verification attempts per 15 mins per hashed IP
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_VERIFY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_VERIFY_MAX',
  keyGenerator: buildHashedIpSubject,
  errorCode: 'RATE_LIMIT_EXCEEDED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many administrator verification requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
});

/**
 * Protects authenticated WebAuthn biometric registration endpoints
 * (`/api/auth/webauthn/register/options` and `/api/auth/webauthn/register/verify`).
 */
export const webauthnRegisterRateLimiter = createDistributedRateLimiter({
  scope: 'auth:webauthn-register',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 10, // 10 biometric enrollment requests per 15 mins per user
  windowMsEnvVar: 'RATE_LIMIT_WEBAUTHN_REGISTER_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_WEBAUTHN_REGISTER_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'RATE_LIMIT_EXCEEDED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many biometric registration requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
});

/**
 * Protects session restoration (`GET /api/auth/session`, `GET /api/auth/csrf`),
 * logout, and session management endpoints against high-volume abuse using P0-B
 * PostgreSQL distributed rate limiting.
 */
export const sessionEndpointRateLimiter = createDistributedRateLimiter({
  scope: 'auth:session',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 120, // 120 session checks / management ops per 15 mins per hashed IP
  windowMsEnvVar: 'RATE_LIMIT_SESSION_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_SESSION_MAX',
  keyGenerator: buildHashedIpSubject,
  errorCode: 'RATE_LIMIT_EXCEEDED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many session requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
});

// =====================================================================
// ADMIN COMPLIANCE, WEALTH & OPERATIONS MUTATION RATE LIMITERS (P0-F1)
// =====================================================================

/**
 * Protects KYC compliance review decisions (`POST /api/admin/kyc/:userId/review`).
 */
export const adminKycReviewRateLimiter = createDistributedRateLimiter({
  scope: 'admin:kyc-review',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 40, // 40 KYC review mutations per 15 mins per reviewer
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_KYC_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_KYC_REVIEW_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_KYC_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many KYC review requests. Please wait ${retryAfterSeconds} seconds before retrying.`,
});

/**
 * Protects encrypted KYC document decryption & download (`GET /api/admin/kyc/:userId/documents/:documentId`).
 */
export const adminKycDocumentDownloadRateLimiter = createDistributedRateLimiter({
  scope: 'admin:kyc-document-download',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 30, // 30 decrypted PII document downloads per 15 mins per reviewer
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_KYC_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_KYC_DOC_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_KYC_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many KYC document download requests. Please wait ${retryAfterSeconds} seconds before retrying.`,
});

/**
 * Protects Wealth enrollment compliance review decisions (`POST /api/admin/wealth/enrollments/:enrollmentId/review`).
 */
export const adminWealthReviewRateLimiter = createDistributedRateLimiter({
  scope: 'admin:wealth-review',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 40, // 40 wealth enrollment reviews per 15 mins per reviewer
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_WEALTH_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_WEALTH_REVIEW_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_WEALTH_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many wealth review requests. Please wait ${retryAfterSeconds} seconds before retrying.`,
});

/**
 * Protects administrative lead status & note mutations (`PATCH /api/admin/leads/:id/status|notes`).
 */
export const adminLeadMutationRateLimiter = createDistributedRateLimiter({
  scope: 'admin:lead-mutation',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 60, // 60 lead mutations per 15 mins per admin
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_LEADS_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_LEADS_MUTATION_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_LEADS_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many lead update requests. Please wait ${retryAfterSeconds} seconds before retrying.`,
});

/**
 * Protects administrative contact enquiry status mutations (`PATCH /api/admin/contacts/:id/status`).
 */
export const adminContactMutationRateLimiter = createDistributedRateLimiter({
  scope: 'admin:contact-mutation',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 60, // 60 contact status mutations per 15 mins per admin
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_LEADS_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_CONTACTS_MUTATION_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_CONTACTS_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many contact enquiry update requests. Please wait ${retryAfterSeconds} seconds before retrying.`,
});

// =====================================================================
// STAFF MANAGEMENT, STEP-UP REAUTH & INVITATION RATE LIMITERS (P0-F2)
// =====================================================================

/**
 * Protects step-up password re-authentication (`POST /api/auth/reauthenticate`).
 */
export const reauthRateLimiter = createDistributedRateLimiter({
  scope: 'auth:reauthenticate',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 6, // 6 re-authentication attempts per 15 mins per user/IP
  windowMsEnvVar: 'RATE_LIMIT_REAUTH_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_REAUTH_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'RATE_LIMIT_EXCEEDED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many password confirmation attempts. Please wait ${retryAfterSeconds} seconds before trying again.`,
});

/**
 * Protects public pre-auth staff invitation inspection & acceptance endpoints
 * (`POST /api/auth/staff-invitations/inspect` and `/accept`) against token brute-force.
 */
export const staffInviteAcceptRateLimiter = createDistributedRateLimiter({
  scope: 'auth:staff-invite-accept',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 10, // 10 attempts per 15 mins per hashed IP
  windowMsEnvVar: 'RATE_LIMIT_STAFF_INVITE_ACCEPT_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_STAFF_INVITE_ACCEPT_MAX',
  keyGenerator: buildHashedIpSubject,
  errorCode: 'STAFF_INVITE_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many staff invitation requests. Please wait ${retryAfterSeconds} seconds before trying again.`,
});

/**
 * Protects SUPER_ADMIN staff management mutations (`/api/admin/staff/*`).
 */
export const adminStaffMutationRateLimiter = createDistributedRateLimiter({
  scope: 'admin:staff-mutation',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 30, // 30 staff management mutations per 15 mins per SUPER_ADMIN
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_STAFF_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_STAFF_MUTATION_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_STAFF_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many staff management requests. Please wait ${retryAfterSeconds} seconds before retrying.`,
});

/**
 * Protects 6-digit passcode unlock and transaction authorization checks against brute-force guessing.
 */
export const passcodeVerifyRateLimiter = createDistributedRateLimiter({
  scope: 'auth:passcode-verify',
  windowMs: 15 * 60 * 1000, // 15 mins
  maxRequests: 10, // 10 attempts per 15 mins per user/IP
  windowMsEnvVar: 'RATE_LIMIT_PASSCODE_VERIFY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_PASSCODE_VERIFY_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'RATE_LIMIT_EXCEEDED',
  failureMode: 'fail-closed',
  message: (retryAfterSeconds) =>
    `Too many passcode verification attempts. Please wait ${retryAfterSeconds} seconds before trying again.`,
});
