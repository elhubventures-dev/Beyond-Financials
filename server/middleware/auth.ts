/**
 * Beyond Financials - Authentication & Authorization Middleware
 *
 * Verifies session tokens against the persistent UserStore, checks account status
 * (active vs suspended/locked), and enforces Role-Based Access Control (RBAC).
 */

import { Request, Response, NextFunction } from 'express';
import { userStore } from '../services/userStore';
import {
  UserEntity,
  UserProfile,
  UserSession,
  UserRole,
  Permission,
  UserStatus,
  AuthTransport,
} from '../types/auth';
import { RbacService } from '../services/rbacService';
import { AppError } from './errorHandler';
import { clearSessionCookie, extractSessionCookie } from '../services/sessionCookie';

declare global {
  namespace Express {
    interface Request {
      user?: UserEntity;
      userProfile?: UserProfile;
      session?: UserSession;
      authTransport?: AuthTransport;
      adminActor?: string;
    }
  }
}

export interface ExtractedCredential {
  token: string;
  transport: AuthTransport;
}

/**
 * Extracts explicit Bearer token from Authorization or x-session-id headers.
 */
export function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.headers['authorization'];
  if (authHeader && typeof authHeader === 'string') {
    const trimmed = authHeader.trim();
    if (!trimmed) return undefined;
    if (trimmed.toLowerCase().startsWith('bearer ')) {
      const value = trimmed.slice(7).trim();
      return value.length > 0 ? value : undefined;
    }
    return trimmed;
  }

  const customHeader = req.headers['x-session-id'];
  if (customHeader && typeof customHeader === 'string') {
    const trimmed = customHeader.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  return undefined;
}

/**
 * Extracts authentication credential with strict, unambiguous precedence:
 * 1. Explicit `Authorization` / `x-session-id` header (`transport = 'bearer'`)
 *    NEVER falls back to cookies when an explicit Authorization header is supplied.
 * 2. HttpOnly `bf_session` cookie (`transport = 'cookie'`).
 */
export function extractAuthCredential(req: Request): ExtractedCredential | null {
  const hasExplicitAuthHeader =
    (typeof req.headers['authorization'] === 'string' && req.headers['authorization'].trim().length > 0) ||
    (typeof req.headers['x-session-id'] === 'string' && req.headers['x-session-id'].trim().length > 0);

  if (hasExplicitAuthHeader) {
    const bearer = extractBearerToken(req);
    return bearer ? { token: bearer, transport: 'bearer' } : { token: '', transport: 'bearer' };
  }

  const cookieToken = extractSessionCookie(req);
  if (cookieToken) {
    return { token: cookieToken, transport: 'cookie' };
  }

  return null;
}

/**
 * Backwards-compatible session token extractor.
 */
export function extractSessionId(req: Request): string | undefined {
  const credential = extractAuthCredential(req);
  return credential && credential.token ? credential.token : undefined;
}

/**
 * Enforces that a request has a valid, active session (Bearer or HttpOnly cookie).
 * Enforces transport binding and fails closed (503) if the session store is unavailable.
 */
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const credential = extractAuthCredential(req);

    if (!credential) {
      throw new AppError(
        'Authentication required. Please log in to access this resource.',
        401,
        'AUTH_REQUIRED'
      );
    }

    if (!credential.token) {
      throw new AppError(
        'Session expired or invalid. Please log in again.',
        401,
        'INVALID_SESSION'
      );
    }

    let validation;
    try {
      validation = await userStore.validateSession(credential.token, credential.transport);
    } catch {
      throw new AppError(
        'Authentication service temporarily unavailable. Please try again shortly.',
        503,
        'AUTH_BACKEND_UNAVAILABLE'
      );
    }

    if (!validation.valid) {
      if (credential.transport === 'cookie') {
        clearSessionCookie(req, res);
      }

      if (validation.reason === 'ACCOUNT_SUSPENDED') {
        throw new AppError(
          'Your account has been suspended. Please contact Beyond Financials support.',
          403,
          'ACCOUNT_SUSPENDED'
        );
      }

      if (validation.reason === 'ACCOUNT_DEACTIVATED') {
        throw new AppError(
          'This account has been deactivated.',
          403,
          'ACCOUNT_DEACTIVATED'
        );
      }

      if (validation.reason === 'ACCOUNT_PENDING_VERIFICATION') {
        throw new AppError(
          'Please verify your account before accessing protected resources.',
          403,
          'ACCOUNT_PENDING_VERIFICATION'
        );
      }

      throw new AppError(
        'Session expired or invalid. Please log in again.',
        401,
        'INVALID_SESSION'
      );
    }

    const { user, session } = validation;

    let lockCheck;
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
      if (credential.transport === 'cookie') {
        clearSessionCookie(req, res);
      }
      throw new AppError(
        `Account temporarily locked due to security attempts. Please try again in ${lockCheck.remainingMinutes || 15} minutes.`,
        423,
        'ACCOUNT_LOCKED'
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      if (credential.transport === 'cookie') {
        clearSessionCookie(req, res);
      }
      throw new AppError(
        'Your account must be active to access protected resources.',
        403,
        'ACCOUNT_INACTIVE'
      );
    }

    req.user = user;
    req.userProfile = userStore.toPublicProfile(user);
    req.session = session;
    req.authTransport = credential.transport;

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Optional authentication: attaches user if session token is provided and valid,
 * but allows unauthenticated requests to proceed.
 */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const credential = extractAuthCredential(req);
    if (credential && credential.token) {
      const validation = await userStore.validateSession(credential.token, credential.transport);
      if (validation.valid && validation.user.status === UserStatus.ACTIVE) {
        req.user = validation.user;
        req.userProfile = userStore.toPublicProfile(validation.user);
        req.session = validation.session;
        req.authTransport = credential.transport;
      }
    }
    next();
  } catch {
    next();
  }
}

/**
 * Middleware factory to enforce required Role.
 */
export function requireRole(role: UserRole) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'AUTH_REQUIRED'));
    }

    if (!RbacService.hasRole(req.user, role)) {
      return next(
        new AppError(
          `Access forbidden: requires ${role} role privileges.`,
          403,
          'INSUFFICIENT_ROLE_PRIVILEGES'
        )
      );
    }

    next();
  };
}

/**
 * Middleware factory to enforce required Permission.
 */
export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'AUTH_REQUIRED'));
    }

    if (!RbacService.hasPermission(req.user, permission)) {
      return next(
        new AppError(
          `Access forbidden: requires ${permission} permission.`,
          403,
          'INSUFFICIENT_PERMISSIONS'
        )
      );
    }

    next();
  };
}
