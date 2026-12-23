/**
 * Beyond Financials - Staff User Administration, Secure Invitations & Lifecycle API Routes
 * Route Prefix: /api/admin/staff
 *
 * Security & Governance Controls (P0-F2):
 * - Read-only visibility (`GET /`, `/roles`, `/invitations`, `/:userId`):
 *     Active STAFF accounts holding SUPER_ADMIN or ADMIN (with Permission.USER_READ_ALL).
 * - All mutations (`POST`/`PATCH`):
 *     Active STAFF accounts holding SUPER_ADMIN + Permission.ADMIN_MANAGE ONLY,
 *     plus session-bound recent password re-authentication (`requireRecentReauthMiddleware`)
 *     and fail-closed PostgreSQL distributed rate limiting.
 * - ADMIN_API_KEY is permanently disallowed across all staff-management routes.
 * - CUSTOMER, MERCHANT, AGENT, SUPPORT, COMPLIANCE, and FINANCE receive 403 Forbidden.
 * - Role assignments are strictly derived from `ASSIGNABLE_STAFF_ROLES`; `SUPER_ADMIN`
 *   cannot be granted via invitations or ordinary role updates, and the last active
 *   `SUPER_ADMIN` cannot be demoted, suspended, or deactivated.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  requireRecentReauthMiddleware,
  staffManageAuthMiddleware,
  staffReadAuthMiddleware,
} from '../middleware/adminAuth';
import { adminStaffMutationRateLimiter } from '../middleware/authRateLimit';
import { StaffDomainError, userStore } from '../services/userStore';
import {
  ASSIGNABLE_STAFF_ROLES,
  RbacService,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
} from '../services/rbacService';
import {
  StaffInvitationStatus,
  UserRole,
  UserStatus,
} from '../types/auth';
import { CryptoService } from '../services/cryptoService';
import { allowsDevTokenDisclosure } from '../email/config';
import { notifyStaffInvitation } from '../services/notificationService';

export const adminStaffRouter = Router();

const VALID_USER_STATUSES = new Set<string>(Object.values(UserStatus));
const VALID_STAFF_ROLES = new Set<string>(STAFF_ROLES);
const VALID_INVITATION_STATUSES = new Set<string>(Object.values(StaffInvitationStatus));

function setNoStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, private');
}

function mapStaffError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof StaffDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : 'Unable to process staff administration request.',
    400,
    'STAFF_MANAGEMENT_ERROR'
  );
}

// =====================================================================
// READ-ONLY STAFF DIRECTORY & INVITATION VISIBILITY (SUPER_ADMIN / ADMIN)
// =====================================================================

/**
 * GET /api/admin/staff
 * Lists all STAFF accounts (never exposes customers, password hashes, or session tokens).
 */
adminStaffRouter.get(
  '/',
  staffReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : 'ALL';
      const rawRole =
        typeof req.query.role === 'string' ? req.query.role.trim().toUpperCase() : 'ALL';
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;

      if (rawStatus !== 'ALL' && !VALID_USER_STATUSES.has(rawStatus)) {
        throw new AppError('Invalid staff status filter.', 400, 'INVALID_STATUS_FILTER');
      }
      if (rawRole !== 'ALL' && !VALID_STAFF_ROLES.has(rawRole)) {
        throw new AppError('Invalid staff role filter.', 400, 'INVALID_ROLE_FILTER');
      }

      const data = await userStore.listStaffUsers({
        status: rawStatus as UserStatus | 'ALL',
        role: rawRole as UserRole | 'ALL',
        q,
      });

      return res.json({
        success: true,
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * GET /api/admin/staff/roles
 * Returns assignable staff roles and their fixed, server-derived permission sets.
 */
adminStaffRouter.get(
  '/roles',
  staffReadAuthMiddleware,
  (_req: Request, res: Response) => {
    setNoStore(res);
    const roles = STAFF_ROLES.map((role) => ({
      role,
      assignable: RbacService.isAssignableStaffRole(role),
      permissions: [...ROLE_PERMISSIONS[role]],
      ...(role === UserRole.SUPER_ADMIN
        ? {
            restrictionNote:
              'SUPER_ADMIN cannot be granted through ordinary staff invitations or staff role updates.',
          }
        : {}),
    }));

    return res.json({
      success: true,
      data: {
        assignableRoles: [...ASSIGNABLE_STAFF_ROLES],
        roles,
      },
      timestamp: new Date().toISOString(),
    });
  }
);

/**
 * GET /api/admin/staff/invitations
 * Lists sanitized staff invitations (never returns invitation tokens or token hashes).
 */
adminStaffRouter.get(
  '/invitations',
  staffReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : 'ALL';

      if (rawStatus !== 'ALL' && !VALID_INVITATION_STATUSES.has(rawStatus)) {
        throw new AppError('Invalid invitation status filter.', 400, 'INVALID_STATUS_FILTER');
      }

      const invitations = await userStore.listStaffInvitations({
        status: rawStatus as StaffInvitationStatus | 'ALL',
      });

      return res.json({
        success: true,
        data: { invitations },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * GET /api/admin/staff/:userId
 * Retrieves a single STAFF member's profile, active session metadata, and recent security events.
 * Customer account IDs return 404 STAFF_NOT_FOUND.
 */
adminStaffRouter.get(
  '/:userId',
  staffReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      const detail = await userStore.getStaffUserDetail(req.params.userId);
      if (!detail) {
        throw new AppError('Staff account not found.', 404, 'STAFF_NOT_FOUND');
      }

      return res.json({
        success: true,
        data: detail,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

// =====================================================================
// SUPER_ADMIN-ONLY STAFF INVITATION & LIFECYCLE MUTATIONS
// (Require active STAFF SUPER_ADMIN + Permission.ADMIN_MANAGE + recent password re-auth)
// =====================================================================

/**
 * POST /api/admin/staff/invitations
 * Creates a single-use, expiring, SHA-256-hashed staff invitation and sends the invite email.
 */
adminStaffRouter.post(
  '/invitations',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const body = req.body || {};
      const rawRoles = Array.isArray(body.roles)
        ? body.roles
        : Array.isArray(body.assignedRoles)
          ? body.assignedRoles
          : null;

      if (!rawRoles || rawRoles.length === 0) {
        throw new AppError(
          'At least one assignable staff role (SUPPORT, COMPLIANCE, FINANCE, ADMIN) is required.',
          400,
          'INVALID_STAFF_ROLES'
        );
      }

      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const { invitation, rawToken } = await userStore.createStaffInvitation({
        actorUserId: req.user.id,
        firstName: typeof body.firstName === 'string' ? body.firstName : '',
        lastName: typeof body.lastName === 'string' ? body.lastName : '',
        email: typeof body.email === 'string' ? body.email : '',
        phone: typeof body.phone === 'string' ? body.phone : undefined,
        assignedRoles: rawRoles,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
        expiresInHours:
          body.expiresInHours !== undefined ? Number(body.expiresInHours) : undefined,
        ipAddress: clientIp,
        userAgent,
      });

      const correlationId =
        typeof req.headers['x-request-id'] === 'string'
          ? req.headers['x-request-id'].slice(0, 80)
          : CryptoService.generateId('req', 8);

      const emailDelivery = await notifyStaffInvitation({
        invitationId: invitation.id,
        email: invitation.email,
        firstName: invitation.firstName,
        inviterName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        roles: invitation.assignedRoles,
        token: rawToken,
        expiresAt: invitation.expiresAt,
        correlationId,
      });

      return res.status(201).json({
        success: true,
        message: 'Staff invitation created.',
        data: {
          invitation,
          emailDelivery,
          ...(allowsDevTokenDisclosure() ? { devInvitationToken: rawToken } : {}),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * POST /api/admin/staff/invitations/:invitationId/resend
 * Rotates a pending invitation's token (invalidating the previous token) and resends email.
 */
adminStaffRouter.post(
  '/invitations/:invitationId/resend',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const { invitation, rawToken } = await userStore.resendStaffInvitation(
        req.params.invitationId,
        req.user.id,
        clientIp,
        userAgent
      );

      const correlationId =
        typeof req.headers['x-request-id'] === 'string'
          ? req.headers['x-request-id'].slice(0, 80)
          : CryptoService.generateId('req', 8);

      const emailDelivery = await notifyStaffInvitation({
        invitationId: invitation.id,
        email: invitation.email,
        firstName: invitation.firstName,
        inviterName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        roles: invitation.assignedRoles,
        token: rawToken,
        expiresAt: invitation.expiresAt,
        correlationId,
      });

      return res.json({
        success: true,
        message: 'Staff invitation token rotated and re-issued.',
        data: {
          invitation,
          emailDelivery,
          ...(allowsDevTokenDisclosure() ? { devInvitationToken: rawToken } : {}),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * POST /api/admin/staff/invitations/:invitationId/revoke
 * Revokes a pending staff invitation immediately.
 */
adminStaffRouter.post(
  '/invitations/:invitationId/revoke',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const invitation = await userStore.revokeStaffInvitation(
        req.params.invitationId,
        req.user.id,
        reason,
        clientIp,
        userAgent
      );

      return res.json({
        success: true,
        message: 'Staff invitation revoked.',
        data: { invitation },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * PATCH /api/admin/staff/:userId/roles
 * Updates a STAFF user's assignable roles (permissions are automatically derived from roles).
 * Cannot grant SUPER_ADMIN, cannot modify CUSTOMER accounts, and cannot remove the last active SUPER_ADMIN.
 */
adminStaffRouter.patch(
  '/:userId/roles',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const body = req.body || {};
      if (!Array.isArray(body.roles) || body.roles.length === 0) {
        throw new AppError(
          'A non-empty roles array is required.',
          400,
          'INVALID_STAFF_ROLES'
        );
      }

      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const result = await userStore.updateStaffRoles({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        roles: body.roles,
        reason: typeof body.reason === 'string' ? body.reason : undefined,
        ipAddress: clientIp,
        userAgent,
      });

      return res.json({
        success: true,
        message: 'Staff roles updated.',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * POST /api/admin/staff/:userId/suspend
 * Suspends a STAFF account and immediately revokes all active sessions.
 */
adminStaffRouter.post(
  '/:userId/suspend',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const result = await userStore.suspendStaffUser({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        reason,
        ipAddress: clientIp,
        userAgent,
      });

      return res.json({
        success: true,
        message: 'Staff account suspended and active sessions revoked.',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * POST /api/admin/staff/:userId/reactivate
 * Reactivates a previously suspended STAFF account (permanently deactivated accounts cannot be reactivated).
 */
adminStaffRouter.post(
  '/:userId/reactivate',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const result = await userStore.reactivateStaffUser({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        reason,
        ipAddress: clientIp,
        userAgent,
      });

      return res.json({
        success: true,
        message: 'Staff account reactivated.',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * POST /api/admin/staff/:userId/deactivate
 * Permanently deactivates a STAFF account and revokes all active sessions.
 */
adminStaffRouter.post(
  '/:userId/deactivate',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : '';
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const result = await userStore.deactivateStaffUser({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        reason,
        ipAddress: clientIp,
        userAgent,
      });

      return res.json({
        success: true,
        message: 'Staff account permanently deactivated and active sessions revoked.',
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

/**
 * POST /api/admin/staff/:userId/sessions/revoke
 * Force-revokes active sessions for a STAFF member.
 */
adminStaffRouter.post(
  '/:userId/sessions/revoke',
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized.', 401, 'STAFF_UNAUTHORIZED');
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const result = await userStore.revokeStaffSessions({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        excludeSessionId: req.params.userId === req.user.id ? req.session?.id : undefined,
        reason,
        ipAddress: clientIp,
        userAgent,
      });

      return res.json({
        success: true,
        message: `${result.sessionsRevoked} active staff session(s) revoked.`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
