/**
 * Beyond Financials - Administrative Authentication & RBAC Middleware
 *
 * Protects /api/admin/* and internal oversight routes via:
 * 1. Authenticated RBAC session token (`Authorization: Bearer sess_...`) with ADMIN / SUPER_ADMIN role
 * 2. Environment-configured ADMIN_API_KEY (`x-admin-key` or `Authorization: Bearer <key>`)
 *
 * Fails closed whenever neither a valid RBAC admin session nor a matching ADMIN_API_KEY is present.
 */

import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { AuthTransport, Permission, UserRole, UserStatus } from '../types/auth';
import { clearSessionCookie, extractSessionCookie } from '../services/sessionCookie';

export type AdminAccessState = 'ok' | 'unconfigured' | 'rejected';

export type AdminBreakGlassScope =
  | 'general'
  | 'financial_mutation'
  | 'kyc_document_decrypt'
  | 'staff_management';

export type AdminBreakGlassResult =
  | { status: 'authorized' }
  | { status: 'unconfigured' }
  | { status: 'unauthorized' }
  | { status: 'forbidden'; code: string; message: string };

/**
 * Break-glass ADMIN_API_KEY access is strictly opt-in and defaults to false.
 * Even when enabled, it is permanently disallowed on staff-management routes and
 * retired on financial mutations & KYC document decryption once any active SUPER_ADMIN exists.
 */
export function isAdminApiKeyBreakGlassEnabled(): boolean {
  return process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS?.trim().toLowerCase() === 'true';
}

/** Reads the admin key at request time. An empty or missing value never grants access. */
export function getAdminApiKey(): string | null {
  const value = process.env.ADMIN_API_KEY?.trim();
  return value ? value : null;
}

/**
 * Non-sensitive policy summary for administrative access UIs.
 * Never reveals secret values, key configuration state when break-glass is disabled,
 * or internal staff/admin counts.
 */
export function getAdminBreakGlassPolicySummary(): {
  staffSessionRequired: true;
  breakGlassAvailable: boolean;
} {
  return {
    staffSessionRequired: true,
    breakGlassAvailable: isAdminApiKeyBreakGlassEnabled() && Boolean(getAdminApiKey()),
  };
}

function keysMatch(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length) {
    crypto.timingSafeEqual(expectedBuffer, expectedBuffer);
    return false;
  }
  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

/**
 * Reads an explicitly supplied ADMIN_API_KEY from `x-admin-key` or a non-session
 * `Authorization` header. RBAC session tokens (`Bearer sess_...`) are never treated
 * as ADMIN_API_KEY attempts.
 */
export function readProvidedAdminKey(req: Request): string {
  const customHeader = req.headers['x-admin-key'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith('sess_')) return '';
    return token;
  }
  const trimmed = authHeader.trim();
  if (trimmed.startsWith('sess_')) return '';
  return trimmed;
}

export function adminAccessState(provided: string): AdminAccessState {
  const expected = getAdminApiKey();
  if (!expected) return 'unconfigured';
  if (!provided || !keysMatch(provided, expected)) return 'rejected';
  return 'ok';
}

async function recordBreakGlassEvent(
  req: Request,
  eventType: 'ADMIN_BREAK_GLASS_USED' | 'ADMIN_BREAK_GLASS_DENIED',
  scope: AdminBreakGlassScope,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  try {
    const rawPath = req.originalUrl || req.path || '';
    const sanitizedPath = rawPath.split('?')[0].slice(0, 200);
    const clientIp = req.ip || req.socket?.remoteAddress;
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

    await userStore.recordSecurityEvent(eventType, null, null, clientIp, userAgent, {
      path: sanitizedPath,
      method: req.method,
      scope,
      ...metadata,
    });
  } catch {
    // Do not mask authorization responses on transient audit logging errors.
  }
}

/**
 * Evaluates emergency ADMIN_API_KEY break-glass access according to P0-F2 policy:
 * - Default disabled unless ENABLE_ADMIN_API_KEY_BREAK_GLASS=true
 * - Permanently forbidden on `staff_management` routes
 * - Retired on `financial_mutation` and `kyc_document_decrypt` once any active SUPER_ADMIN exists
 * - Records ADMIN_BREAK_GLASS_USED / ADMIN_BREAK_GLASS_DENIED without ever logging the key
 */
export async function authorizeAdminApiKeyBreakGlass(
  req: Request,
  scope: AdminBreakGlassScope,
  options: { providedKey?: string; action?: string } = {}
): Promise<AdminBreakGlassResult> {
  const providedKey =
    typeof options.providedKey === 'string'
      ? options.providedKey.trim()
      : readProvidedAdminKey(req);
  const action = options.action || `${req.method} ${(req.originalUrl || req.path || '').split('?')[0].slice(0, 120)}`;

  // Staff management endpoints NEVER accept ADMIN_API_KEY under any configuration.
  if (scope === 'staff_management') {
    if (providedKey) {
      await recordBreakGlassEvent(req, 'ADMIN_BREAK_GLASS_DENIED', scope, {
        action,
        reason: 'FORBIDDEN_FOR_SCOPE',
      });
      return {
        status: 'forbidden',
        code: 'ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE',
        message:
          'ADMIN_API_KEY cannot authorize staff management operations. Sign in with an active SUPER_ADMIN account.',
      };
    }
    return { status: 'unauthorized' };
  }

  if (!isAdminApiKeyBreakGlassEnabled()) {
    if (providedKey) {
      await recordBreakGlassEvent(req, 'ADMIN_BREAK_GLASS_DENIED', scope, {
        action,
        reason: 'BREAK_GLASS_DISABLED',
      });
      return {
        status: 'forbidden',
        code: 'ADMIN_API_KEY_BREAK_GLASS_DISABLED',
        message:
          'Emergency ADMIN_API_KEY break-glass access is disabled. Sign in with an authorized staff account.',
      };
    }
    return { status: 'unauthorized' };
  }

  const state = adminAccessState(providedKey);
  if (state === 'unconfigured') {
    return { status: 'unconfigured' };
  }
  if (state !== 'ok') {
    if (providedKey) {
      await recordBreakGlassEvent(req, 'ADMIN_BREAK_GLASS_DENIED', scope, {
        action,
        reason: 'INVALID_ADMIN_KEY',
      });
    }
    return { status: 'unauthorized' };
  }

  if (scope === 'financial_mutation' || scope === 'kyc_document_decrypt') {
    let activeSuperAdminExists: boolean;
    try {
      activeSuperAdminExists = await userStore.hasActiveSuperAdmin();
    } catch {
      throw new AppError(
        'Authentication service temporarily unavailable. Please try again shortly.',
        503,
        'AUTH_BACKEND_UNAVAILABLE'
      );
    }

    if (activeSuperAdminExists) {
      await recordBreakGlassEvent(req, 'ADMIN_BREAK_GLASS_DENIED', scope, {
        action,
        reason: 'SUPERSEDED_BY_ACTIVE_SUPER_ADMIN',
      });
      return {
        status: 'forbidden',
        code: 'ADMIN_API_KEY_SUPERSEDED',
        message:
          'ADMIN_API_KEY cannot authorize financial mutations or KYC document decryption once an active SUPER_ADMIN exists.',
      };
    }
  }

  await recordBreakGlassEvent(req, 'ADMIN_BREAK_GLASS_USED', scope, { action });
  req.adminActor = 'BREAK_GLASS_ADMIN_KEY';
  return { status: 'authorized' };
}

export type RbacSessionResolution =
  | { status: 'authorized'; actor: string; role: string; userId: string }
  | { status: 'forbidden'; userId: string; roles: UserRole[] }
  | { status: 'unauthenticated' };

/**
 * Resolves a deterministic display role label from a user's assigned roles without
 * altering role assignments or mislabeling FINANCE/other staff roles as COMPLIANCE.
 */
export function resolvePrimaryRoleLabel(roles: UserRole[], preferredRole?: UserRole): string {
  if (roles.includes(UserRole.SUPER_ADMIN)) return UserRole.SUPER_ADMIN;
  if (roles.includes(UserRole.ADMIN)) return UserRole.ADMIN;
  if (preferredRole && roles.includes(preferredRole)) return preferredRole;
  if (roles.includes(UserRole.FINANCE)) return UserRole.FINANCE;
  if (roles.includes(UserRole.COMPLIANCE)) return UserRole.COMPLIANCE;
  if (roles.includes(UserRole.SUPPORT)) return UserRole.SUPPORT;
  return roles[0] || UserRole.CUSTOMER;
}

async function resolveRbacSessionDetailed(
  req: Request,
  predicate: (user: NonNullable<Request['user']>) => boolean,
  preferredRole?: UserRole,
  res?: Response
): Promise<RbacSessionResolution> {
  // Explicit x-admin-key, Authorization, or x-session-id headers take strict precedence over
  // ambient session cookies so CSRF-exempt non-cookie headers can never fall back to cookie auth.
  const hasExplicitAdminKeyHeader =
    typeof req.headers['x-admin-key'] === 'string' && req.headers['x-admin-key'].trim().length > 0;
  if (hasExplicitAdminKeyHeader) {
    return { status: 'unauthenticated' };
  }

  const authHeader = req.headers.authorization;
  const hasAuthHeader = typeof authHeader === 'string' && authHeader.trim().length > 0;
  const sessionHeader = req.headers['x-session-id'];
  const hasSessionHeader = typeof sessionHeader === 'string' && sessionHeader.trim().length > 0;

  let token: string | undefined;
  let transport: AuthTransport;

  if (hasAuthHeader) {
    if (!authHeader.startsWith('Bearer ')) {
      return { status: 'unauthenticated' };
    }
    const candidate = authHeader.slice(7).trim();
    if (!candidate.startsWith('sess_')) {
      // May be an ADMIN_API_KEY passed as Bearer; never silently fall back to cookies
      return { status: 'unauthenticated' };
    }
    token = candidate;
    transport = 'bearer';
  } else if (hasSessionHeader) {
    const candidate = sessionHeader.trim();
    if (!candidate.startsWith('sess_')) {
      // Explicit x-session-id header takes precedence; never fall back to cookies
      return { status: 'unauthenticated' };
    }
    token = candidate;
    transport = 'bearer';
  } else {
    const cookieToken = extractSessionCookie(req);
    if (!cookieToken) {
      return { status: 'unauthenticated' };
    }
    token = cookieToken;
    transport = 'cookie';
  }

  let validation: Awaited<ReturnType<typeof userStore.validateSession>>;
  try {
    validation = await userStore.validateSession(token, transport);
  } catch {
    throw new AppError(
      'Authentication service temporarily unavailable. Please try again shortly.',
      503,
      'AUTH_BACKEND_UNAVAILABLE'
    );
  }

  if (validation.valid === false) {
    if (transport === 'cookie' && res) {
      clearSessionCookie(req, res);
    }

    const failureReason = 'reason' in validation ? validation.reason : 'INVALID_SESSION';

    if (failureReason === 'ACCOUNT_SUSPENDED') {
      throw new AppError(
        'Your account has been suspended. Please contact Beyond Financials support.',
        403,
        'ACCOUNT_SUSPENDED'
      );
    }

    if (failureReason === 'ACCOUNT_DEACTIVATED') {
      throw new AppError(
        'This account has been deactivated.',
        403,
        'ACCOUNT_DEACTIVATED'
      );
    }

    if (failureReason === 'ACCOUNT_PENDING_VERIFICATION') {
      throw new AppError(
        'Please verify your account before accessing administrative resources.',
        403,
        'ACCOUNT_PENDING_VERIFICATION'
      );
    }

    return { status: 'unauthenticated' };
  }

  const { user, session } = validation;

  let lockCheck: Awaited<ReturnType<typeof userStore.isAccountLocked>>;
  try {
    lockCheck = await userStore.isAccountLocked(user);
  } catch {
    throw new AppError(
      'Authentication service temporarily unavailable. Please try again shortly.',
      503,
      'AUTH_BACKEND_UNAVAILABLE'
    );
  }

  if (lockCheck.isLocked) {
    if (transport === 'cookie' && res) {
      clearSessionCookie(req, res);
    }
    throw new AppError(
      `Your account is temporarily locked. Try again in ${lockCheck.remainingMinutes || 15} minutes.`,
      423,
      'ACCOUNT_LOCKED'
    );
  }

  if (user.status !== UserStatus.ACTIVE) {
    if (transport === 'cookie' && res) {
      clearSessionCookie(req, res);
    }
    throw new AppError(
      'Your account must be active to access administrative resources.',
      403,
      'ACCOUNT_INACTIVE'
    );
  }

  if (!predicate(user)) {
    return {
      status: 'forbidden',
      userId: user.id,
      roles: user.roles,
    };
  }

  req.user = user;
  req.userProfile = userStore.toPublicProfile(user);
  req.session = session;
  req.authTransport = transport;
  req.adminActor = `${user.id}:${user.email}`;

  return {
    status: 'authorized',
    actor: req.adminActor,
    role: resolvePrimaryRoleLabel(user.roles, preferredRole),
    userId: user.id,
  };
}


/**
 * Persists a sanitized ADMIN_ACCESS_DENIED security event whenever an authenticated
 * RBAC user lacks the required role or permission for an administrative endpoint.
 * Never logs raw tokens, cookies, or secrets, and fails silently on logging errors
 * so the 403 authorization decision is never masked by an internal error.
 */
export async function recordAdminAccessDenied(
  req: Request,
  userId: string,
  roles: UserRole[],
  requiredAccess: string
): Promise<void> {
  try {
    const rawPath = req.originalUrl || req.path || '';
    const sanitizedPath = rawPath.split('?')[0].slice(0, 200);
    const clientIp = req.ip || req.socket?.remoteAddress;
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

    await userStore.recordSecurityEvent(
      'ADMIN_ACCESS_DENIED',
      userId,
      null,
      clientIp,
      userAgent,
      {
        path: sanitizedPath,
        method: req.method,
        requiredAccess,
        userRoles: roles,
      }
    );
  } catch {
    // Do not mask the 403 response if audit logging encounters a transient failure.
  }
}

/**
 * Resolves a valid, active RBAC Administrator session with detailed forbidden state
 * when an authenticated user lacks ADMIN / SUPER_ADMIN privileges.
 */
export async function resolveAdminRbacSessionDetailed(req: Request, res?: Response) {
  return resolveRbacSessionDetailed(req, (user) => RbacService.isAdmin(user), undefined, res);
}

/**
 * Checks if the incoming session corresponds to a valid, active RBAC Administrator session.
 */
export async function resolveAdminRbacSession(req: Request, res?: Response) {
  const result = await resolveAdminRbacSessionDetailed(req, res);
  if (result.status !== 'authorized') return null;
  return {
    actor: result.actor,
    role: result.role,
    userId: result.userId,
  };
}

/**
 * Resolves a valid, active Compliance or Administrator session requiring Permission.KYC_REVIEW
 * with detailed forbidden state when an authenticated user lacks KYC_REVIEW.
 */
export async function resolveComplianceRbacSessionDetailed(req: Request, res?: Response) {
  return resolveRbacSessionDetailed(
    req,
    (user) =>
      RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
      RbacService.hasPermission(user, Permission.KYC_REVIEW),
    UserRole.COMPLIANCE,
    res
  );
}

/**
 * Checks if the incoming session corresponds to a valid, active Compliance or Administrator
 * session with Permission.KYC_REVIEW.
 */
export async function resolveComplianceRbacSession(req: Request, res?: Response) {
  const result = await resolveComplianceRbacSessionDetailed(req, res);
  if (result.status !== 'authorized') return null;
  return {
    actor: result.actor,
    role: result.role,
    userId: result.userId,
  };
}

/**
 * Resolves a valid, active Finance, Treasury, or Administrator session requiring
 * Permission.TRANSACTION_REVIEW with detailed forbidden state when an authenticated user lacks it.
 */
export async function resolveFinanceRbacSessionDetailed(req: Request, res?: Response) {
  return resolveRbacSessionDetailed(
    req,
    (user) =>
      RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
      RbacService.hasPermission(user, Permission.TRANSACTION_REVIEW),
    UserRole.FINANCE,
    res
  );
}

/**
 * Checks if the incoming session corresponds to a valid, active Finance, Treasury, or
 * Administrator session with Permission.TRANSACTION_REVIEW.
 */
export async function resolveFinanceRbacSession(req: Request, res?: Response) {
  const result = await resolveFinanceRbacSessionDetailed(req, res);
  if (result.status !== 'authorized') return null;
  return {
    actor: result.actor,
    role: result.role,
    userId: result.userId,
  };
}

/**
 * Resolves a valid, active Credit Underwriting / Loan Review RBAC session requiring
 * Permission.LOAN_REVIEW (or Super Admin privileges). Returns detailed forbidden state
 * when an authenticated user lacks LOAN_REVIEW.
 */
export async function resolveLoanReviewRbacSessionDetailed(req: Request, res?: Response) {
  return resolveRbacSessionDetailed(
    req,
    (user) =>
      RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
      RbacService.hasPermission(user, Permission.LOAN_REVIEW),
    UserRole.FINANCE,
    res
  );
}

/**
 * Checks if the incoming session corresponds to a valid, active Credit Underwriting /
 * Administrator session with Permission.LOAN_REVIEW.
 */
export async function resolveLoanReviewRbacSession(req: Request, res?: Response) {
  const result = await resolveLoanReviewRbacSessionDetailed(req, res);
  if (result.status !== 'authorized') return null;
  return {
    actor: result.actor,
    role: result.role,
    userId: result.userId,
  };
}

async function enforceBreakGlassFallback(
  req: Request,
  scope: AdminBreakGlassScope,
  messages: {
    unconfiguredMessage: string;
    unauthorizedMessage: string;
    unauthorizedCode: string;
  }
): Promise<void> {
  const result = await authorizeAdminApiKeyBreakGlass(req, scope);
  if (result.status === 'authorized') {
    return;
  }
  if (result.status === 'unconfigured') {
    throw new AppError(messages.unconfiguredMessage, 503, 'ADMIN_UNCONFIGURED');
  }
  if (result.status === 'forbidden') {
    throw new AppError(result.message, 403, result.code);
  }
  throw new AppError(messages.unauthorizedMessage, 401, messages.unauthorizedCode);
}

export async function adminAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacAdmin = await resolveAdminRbacSessionDetailed(req, res);
    if (rbacAdmin.status === 'authorized') {
      return next();
    }
    if (rbacAdmin.status === 'forbidden') {
      await recordAdminAccessDenied(req, rbacAdmin.userId, rbacAdmin.roles, 'ADMIN_ROLE');
      throw new AppError(
        'Access forbidden: administrator privileges required.',
        403,
        'INSUFFICIENT_ROLE_PRIVILEGES'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Administrator access is not configured.',
      unauthorizedMessage:
        'Unauthorized: Invalid or missing administrator credentials for Beyond Financials lead management.',
      unauthorizedCode: 'ADMIN_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Enforces an explicit server-side Permission check on routes already protected by an
 * administrative authentication middleware. Logs `ADMIN_ACCESS_DENIED` on failure.
 */
export function requireAdminPermission(permission: Permission) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (
        req.user &&
        !RbacService.hasRole(req.user, UserRole.SUPER_ADMIN) &&
        !RbacService.hasPermission(req.user, permission)
      ) {
        await recordAdminAccessDenied(req, req.user.id, req.user.roles, permission);
        throw new AppError(
          `Access forbidden: requires ${permission} permission.`,
          403,
          'INSUFFICIENT_PERMISSIONS'
        );
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Resolves a valid, active RBAC session holding Permission.SECURITY_AUDIT_VIEW
 * (COMPLIANCE, ADMIN, SUPER_ADMIN).
 */
export async function resolveSecurityAuditRbacSessionDetailed(req: Request, res?: Response) {
  return resolveRbacSessionDetailed(
    req,
    (user) =>
      RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
      RbacService.hasPermission(user, Permission.SECURITY_AUDIT_VIEW),
    UserRole.COMPLIANCE,
    res
  );
}

/**
 * Enforces Permission.SECURITY_AUDIT_VIEW for security audit event inspection.
 * Allows COMPLIANCE, ADMIN, and SUPER_ADMIN without opening non-audit admin routes.
 */
export async function securityAuditAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const rbacAudit = await resolveSecurityAuditRbacSessionDetailed(req, res);
    if (rbacAudit.status === 'authorized') {
      return next();
    }
    if (rbacAudit.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacAudit.userId,
        rbacAudit.roles,
        Permission.SECURITY_AUDIT_VIEW
      );
      throw new AppError(
        'Access forbidden: requires SECURITY_AUDIT_VIEW permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Security audit oversight access is not configured.',
      unauthorizedMessage: 'Unauthorized: Security audit or administrator privileges required.',
      unauthorizedCode: 'ADMIN_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Enforces both Permission.SECURITY_AUDIT_VIEW and Permission.REPORT_EXPORT for
 * security audit CSV export.
 */
export async function securityAuditExportAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const rbacAudit = await resolveSecurityAuditRbacSessionDetailed(req, res);
    if (rbacAudit.status === 'authorized') {
      if (
        req.user &&
        !RbacService.hasRole(req.user, UserRole.SUPER_ADMIN) &&
        !RbacService.hasPermission(req.user, Permission.REPORT_EXPORT)
      ) {
        await recordAdminAccessDenied(
          req,
          req.user.id,
          req.user.roles,
          Permission.REPORT_EXPORT
        );
        throw new AppError(
          'Access forbidden: requires REPORT_EXPORT permission.',
          403,
          'INSUFFICIENT_PERMISSIONS'
        );
      }
      return next();
    }
    if (rbacAudit.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacAudit.userId,
        rbacAudit.roles,
        Permission.SECURITY_AUDIT_VIEW
      );
      throw new AppError(
        'Access forbidden: requires SECURITY_AUDIT_VIEW permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Security audit oversight access is not configured.',
      unauthorizedMessage: 'Unauthorized: Security audit or administrator privileges required.',
      unauthorizedCode: 'ADMIN_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Read-only KYC queue & dossier metadata oversight middleware.
 * Enforces Permission.KYC_READ_ALL (or KYC_REVIEW / SUPER_ADMIN).
 * NEVER use this on decrypted KYC document downloads or KYC review mutations.
 */
export async function kycReadAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacKycRead = await resolveRbacSessionDetailed(
      req,
      (user) =>
        RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
        RbacService.hasPermission(user, Permission.KYC_READ_ALL) ||
        RbacService.hasPermission(user, Permission.KYC_REVIEW),
      UserRole.SUPPORT,
      res
    );
    if (rbacKycRead.status === 'authorized') {
      return next();
    }
    if (rbacKycRead.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacKycRead.userId,
        rbacKycRead.roles,
        Permission.KYC_READ_ALL
      );
      throw new AppError(
        'Access forbidden: requires KYC_READ_ALL permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Compliance access is not configured.',
      unauthorizedMessage: 'Unauthorized: Compliance, support, or administrator privileges required.',
      unauthorizedCode: 'COMPLIANCE_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Read-only Treasury & Ledger oversight middleware.
 * Enforces Permission.TRANSACTION_READ_ALL (or TRANSACTION_REVIEW / SUPER_ADMIN).
 * NEVER use this on settlement, reversal, account status, payout, bill refund, or yield mutations.
 */
export async function ledgerReadAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacLedgerRead = await resolveRbacSessionDetailed(
      req,
      (user) =>
        RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
        RbacService.hasPermission(user, Permission.TRANSACTION_READ_ALL) ||
        RbacService.hasPermission(user, Permission.TRANSACTION_REVIEW),
      UserRole.SUPPORT,
      res
    );
    if (rbacLedgerRead.status === 'authorized') {
      return next();
    }
    if (rbacLedgerRead.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacLedgerRead.userId,
        rbacLedgerRead.roles,
        Permission.TRANSACTION_READ_ALL
      );
      throw new AppError(
        'Access forbidden: requires TRANSACTION_READ_ALL permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Treasury & ledger oversight access is not configured.',
      unauthorizedMessage:
        'Unauthorized: Read-only treasury, compliance, support, or finance privileges required.',
      unauthorizedCode: 'FINANCE_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Read-only Credit & Loan portfolio oversight middleware.
 * Enforces Permission.LOAN_READ_ALL (or LOAN_REVIEW / SUPER_ADMIN).
 * NEVER use this on loan approval, disbursement, or rejection mutations.
 */
export async function loanReadAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacLoanRead = await resolveRbacSessionDetailed(
      req,
      (user) =>
        RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
        RbacService.hasPermission(user, Permission.LOAN_READ_ALL) ||
        RbacService.hasPermission(user, Permission.LOAN_REVIEW),
      UserRole.SUPPORT,
      res
    );
    if (rbacLoanRead.status === 'authorized') {
      return next();
    }
    if (rbacLoanRead.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacLoanRead.userId,
        rbacLoanRead.roles,
        Permission.LOAN_READ_ALL
      );
      throw new AppError(
        'Access forbidden: requires LOAN_READ_ALL permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Credit underwriting oversight access is not configured.',
      unauthorizedMessage:
        'Unauthorized: Credit oversight, support, or administrator privileges required.',
      unauthorizedCode: 'LOAN_REVIEW_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

export async function complianceAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacCompliance = await resolveComplianceRbacSessionDetailed(req, res);
    if (rbacCompliance.status === 'authorized') {
      return next();
    }
    if (rbacCompliance.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacCompliance.userId,
        rbacCompliance.roles,
        Permission.KYC_REVIEW
      );
      throw new AppError(
        'Access forbidden: requires KYC_REVIEW permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'general', {
      unconfiguredMessage: 'Compliance access is not configured.',
      unauthorizedMessage: 'Unauthorized: Compliance officer or administrator privileges required.',
      unauthorizedCode: 'COMPLIANCE_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Strictly gates decrypted KYC document downloads.
 * Enforces Permission.KYC_REVIEW and retires ADMIN_API_KEY break-glass once any active
 * SUPER_ADMIN exists.
 */
export async function kycDocumentDecryptAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const rbacCompliance = await resolveComplianceRbacSessionDetailed(req, res);
    if (rbacCompliance.status === 'authorized') {
      return next();
    }
    if (rbacCompliance.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacCompliance.userId,
        rbacCompliance.roles,
        Permission.KYC_REVIEW
      );
      throw new AppError(
        'Access forbidden: requires KYC_REVIEW permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'kyc_document_decrypt', {
      unconfiguredMessage: 'Compliance access is not configured.',
      unauthorizedMessage: 'Unauthorized: Compliance officer or administrator privileges required.',
      unauthorizedCode: 'COMPLIANCE_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

export async function financeAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacFinance = await resolveFinanceRbacSessionDetailed(req, res);
    if (rbacFinance.status === 'authorized') {
      return next();
    }
    if (rbacFinance.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacFinance.userId,
        rbacFinance.roles,
        Permission.TRANSACTION_REVIEW
      );
      throw new AppError(
        'Access forbidden: requires TRANSACTION_REVIEW permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'financial_mutation', {
      unconfiguredMessage: 'Treasury & ledger oversight access is not configured.',
      unauthorizedMessage:
        'Unauthorized: Finance officer or administrator privileges required for ledger operations.',
      unauthorizedCode: 'FINANCE_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Enforces Permission.LOAN_REVIEW (or Super Admin role) for credit underwriting mutations.
 * Retires ADMIN_API_KEY break-glass once any active SUPER_ADMIN exists.
 */
export async function loanReviewAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacLoanReview = await resolveLoanReviewRbacSessionDetailed(req, res);
    if (rbacLoanReview.status === 'authorized') {
      return next();
    }
    if (rbacLoanReview.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacLoanReview.userId,
        rbacLoanReview.roles,
        Permission.LOAN_REVIEW
      );
      throw new AppError(
        'Access forbidden: requires LOAN_REVIEW permission.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'financial_mutation', {
      unconfiguredMessage: 'Credit underwriting oversight access is not configured.',
      unauthorizedMessage: 'Unauthorized: Credit underwriting or administrator privileges required.',
      unauthorizedCode: 'LOAN_REVIEW_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Read-only Staff Directory & Invitation visibility middleware.
 * Permits only active STAFF accounts holding SUPER_ADMIN or ADMIN (with USER_READ_ALL).
 * NEVER accepts ADMIN_API_KEY under any configuration.
 */
export async function staffReadAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacStaffRead = await resolveRbacSessionDetailed(
      req,
      (user) =>
        RbacService.isStaffAccount(user) &&
        (RbacService.hasRole(user, UserRole.SUPER_ADMIN) ||
          (RbacService.hasRole(user, UserRole.ADMIN) &&
            RbacService.hasPermission(user, Permission.USER_READ_ALL))),
      UserRole.ADMIN,
      res
    );
    if (rbacStaffRead.status === 'authorized') {
      return next();
    }
    if (rbacStaffRead.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacStaffRead.userId,
        rbacStaffRead.roles,
        'STAFF_DIRECTORY_READ'
      );
      throw new AppError(
        'Access forbidden: active ADMIN or SUPER_ADMIN staff account required.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'staff_management', {
      unconfiguredMessage: 'Staff administration requires an active SUPER_ADMIN session.',
      unauthorizedMessage:
        'Unauthorized: Active administrator staff session required to view staff directory.',
      unauthorizedCode: 'STAFF_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Staff Management mutation middleware.
 * Permits ONLY active STAFF accounts holding SUPER_ADMIN and Permission.ADMIN_MANAGE.
 * ADMIN, SUPPORT, COMPLIANCE, FINANCE, CUSTOMER, MERCHANT, AGENT, and ADMIN_API_KEY
 * are strictly denied.
 */
export async function staffManageAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const rbacStaffManage = await resolveRbacSessionDetailed(
      req,
      (user) =>
        RbacService.isStaffAccount(user) &&
        RbacService.hasRole(user, UserRole.SUPER_ADMIN) &&
        RbacService.hasPermission(user, Permission.ADMIN_MANAGE),
      UserRole.SUPER_ADMIN,
      res
    );
    if (rbacStaffManage.status === 'authorized') {
      return next();
    }
    if (rbacStaffManage.status === 'forbidden') {
      await recordAdminAccessDenied(
        req,
        rbacStaffManage.userId,
        rbacStaffManage.roles,
        Permission.ADMIN_MANAGE
      );
      throw new AppError(
        'Access forbidden: active SUPER_ADMIN account with ADMIN_MANAGE permission required.',
        403,
        'INSUFFICIENT_PERMISSIONS'
      );
    }

    await enforceBreakGlassFallback(req, 'staff_management', {
      unconfiguredMessage: 'Staff management requires an active SUPER_ADMIN session.',
      unauthorizedMessage:
        'Unauthorized: Active SUPER_ADMIN staff session required for staff management.',
      unauthorizedCode: 'STAFF_UNAUTHORIZED',
    });
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Session-bound step-up password re-authentication middleware for high-privilege
 * staff management mutations. Must be placed after `staffManageAuthMiddleware`.
 */
export async function requireRecentReauthMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    if (!req.user || !req.session || req.session.isRevoked || req.session.userId !== req.user.id) {
      throw new AppError(
        'Authentication required for this administrative operation.',
        401,
        'STAFF_UNAUTHORIZED'
      );
    }

    if (!userStore.isSessionRecentlyReauthenticated(req.session, req.user.id)) {
      throw new AppError(
        'Recent password re-authentication is required for this staff management action. Confirm your password and try again.',
        403,
        'REAUTH_REQUIRED'
      );
    }

    next();
  } catch (error) {
    next(error);
  }
}
