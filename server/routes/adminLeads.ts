/**
 * Beyond Financials - Protected Administrative Lead & Operations API Routes
 * Route Prefix: /api/admin
 *
 * SECURITY CONTROLS:
 * - Server-enforced authentication via RBAC Admin session or configured ADMIN_API_KEY
 * - Controlled status updates (NEW | CONTACTED | QUALIFIED | CONVERTED | UNSUBSCRIBED)
 * - Safe CSV exports with formula injection neutralization
 * - Persistent administrative audit logging & contact enquiry oversight
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  adminAuthMiddleware,
  authorizeAdminApiKeyBreakGlass,
  getAdminBreakGlassPolicySummary,
  recordAdminAccessDenied,
  requireAdminPermission,
  resolveAdminRbacSessionDetailed,
  securityAuditAuthMiddleware,
  securityAuditExportAuthMiddleware,
} from '../middleware/adminAuth';
import {
  adminAuthVerifyRateLimiter,
  adminContactMutationRateLimiter,
  adminLeadMutationRateLimiter,
} from '../middleware/authRateLimit';
import {
  leadStore,
  VALID_LEAD_STATUSES,
  VALID_INTEREST_CATEGORIES,
} from '../services/leadStore';
import {
  contactStore,
  ContactEnquiryStatus,
  VALID_CONTACT_STATUSES,
} from '../services/contactStore';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { LeadStatus, InterestCategory, AcquisitionSource } from '../types';
import { Permission, SecurityEventType } from '../types/auth';

export const adminRouter = Router();

/**
 * GET /api/admin/auth/access-policy
 * Returns non-sensitive administrative access policy metadata so admin modals can hide
 * or disable break-glass key entry when emergency override is unavailable.
 */
adminRouter.get('/auth/access-policy', (_req: Request, res: Response) => {
  const policy = getAdminBreakGlassPolicySummary();
  return res.json({
    success: true,
    data: {
      ...policy,
      message: policy.breakGlassAvailable
        ? 'Staff session authentication is required for ordinary operations. Restricted emergency break-glass override is enabled and audited.'
        : 'Staff session authentication is required. Emergency break-glass key access is disabled by server policy.',
    },
    timestamp: new Date().toISOString(),
  });
});

/**
 * Admin Authentication Verification Endpoint
 * Validates either an active RBAC Admin session or the configured ADMIN_API_KEY.
 */
adminRouter.post(
  '/auth/verify',
  adminAuthVerifyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const policy = getAdminBreakGlassPolicySummary();
    const rbacAdmin = await resolveAdminRbacSessionDetailed(req, res);
    if (rbacAdmin.status === 'authorized') {
      return res.json({
        success: true,
        message: 'Administrator session authenticated via RBAC.',
        data: {
          authenticated: true,
          role: rbacAdmin.role,
          environment: process.env.NODE_ENV || 'development',
          breakGlassAvailable: policy.breakGlassAvailable,
        },
        timestamp: new Date().toISOString(),
      });
    }

    const { adminKey } = req.body || {};
    const headerKey = req.headers['x-admin-key'];
    const token =
      typeof adminKey === 'string'
        ? adminKey.trim()
        : typeof headerKey === 'string'
          ? headerKey.trim()
          : '';

    if (rbacAdmin.status === 'forbidden' && !token) {
      await recordAdminAccessDenied(req, rbacAdmin.userId, rbacAdmin.roles, 'ADMIN_ROLE');
      return res.status(403).json({
        success: false,
        message: 'Access forbidden: administrator privileges required.',
        error: { code: 'INSUFFICIENT_ROLE_PRIVILEGES' },
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    const bg = await authorizeAdminApiKeyBreakGlass(req, 'general', {
      providedKey: token,
      action: 'admin:auth:verify',
    });
    if (bg.status === 'unconfigured') {
      return res.status(503).json({
        success: false,
        message: 'Administrator access is not configured.',
        data: { authenticated: false, breakGlassAvailable: false },
        timestamp: new Date().toISOString(),
      });
    }

    if (bg.status === 'forbidden') {
      return res.status(403).json({
        success: false,
        message: bg.message,
        error: { code: bg.code },
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    if (bg.status !== 'authorized') {
      return res.status(401).json({
        success: false,
        message: 'Invalid administrator access key for Beyond Financials lead management.',
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      message: 'Administrator session authenticated.',
      data: {
        authenticated: true,
        role: 'ACQUISITION_ADMIN',
        environment: process.env.NODE_ENV || 'development',
        breakGlassAvailable: policy.breakGlassAvailable,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// Explicit per-route authorization is enforced on every endpoint below so
// security audit routes (SECURITY_AUDIT_VIEW / REPORT_EXPORT) stay cleanly separated
// from lead & contact administration routes.

adminRouter.get(
  '/leads',
  adminAuthMiddleware,
  requireAdminPermission(Permission.REPORT_VIEW),
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      q,
      status,
      interest,
      source,
      startDate,
      endDate,
      sortBy,
      sortOrder,
      page = 1,
      pageSize = 20,
    } = req.query;

    const filterStatus =
      status && VALID_LEAD_STATUSES.includes(status as LeadStatus)
        ? (status as LeadStatus)
        : status === 'ALL'
          ? 'ALL'
          : undefined;

    const filterInterest =
      interest && VALID_INTEREST_CATEGORIES.includes(interest as InterestCategory)
        ? (interest as InterestCategory)
        : interest === 'ALL'
          ? 'ALL'
          : undefined;

    const result = await leadStore.getLeads({
      q: typeof q === 'string' ? q : undefined,
      status: filterStatus,
      interest: filterInterest,
      source: typeof source === 'string' ? (source as AcquisitionSource) : undefined,
      startDate: typeof startDate === 'string' ? startDate : undefined,
      endDate: typeof endDate === 'string' ? endDate : undefined,
      sortBy:
        typeof sortBy === 'string' && ['createdAt', 'updatedAt', 'name', 'status'].includes(sortBy)
          ? (sortBy as 'createdAt' | 'updatedAt' | 'name' | 'status')
          : 'createdAt',
      sortOrder: sortOrder === 'asc' ? 'asc' : 'desc',
      page: Number(page),
      pageSize: Number(pageSize),
    });

    res.json({
      success: true,
      message: 'Leads retrieved successfully.',
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  '/leads/stats',
  adminAuthMiddleware,
  requireAdminPermission(Permission.REPORT_VIEW),
  async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const summary = await leadStore.getAnalyticsSummary();
    res.json({
      success: true,
      message: 'Acquisition analytics summary.',
      data: summary,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  '/leads/export',
  adminAuthMiddleware,
  requireAdminPermission(Permission.REPORT_EXPORT),
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user && !RbacService.hasPermission(req.user, Permission.REPORT_EXPORT)) {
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

    const { q, status, interest, source, startDate, endDate } = req.query;

    const csvData = await leadStore.exportLeadsCSV(
      {
        q: typeof q === 'string' ? q : undefined,
        status: status as LeadStatus | 'ALL',
        interest: interest as InterestCategory | 'ALL',
        source: source as AcquisitionSource | 'ALL',
        startDate: typeof startDate === 'string' ? startDate : undefined,
        endDate: typeof endDate === 'string' ? endDate : undefined,
      },
      req.adminActor || 'ADMINISTRATOR'
    );

    const filename = `beyond-financials-leads-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store, private');
    res.send(csvData);
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  '/leads/:id',
  adminAuthMiddleware,
  requireAdminPermission(Permission.REPORT_VIEW),
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const lead = await leadStore.getLeadById(id);

    if (!lead) {
      throw new AppError(`Waitlist lead with reference ID '${id}' not found.`, 404, 'LEAD_NOT_FOUND');
    }

    res.json({
      success: true,
      message: 'Lead detail retrieved.',
      data: lead,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch(
  '/leads/:id/status',
  adminAuthMiddleware,
  requireAdminPermission(Permission.USER_UPDATE_ALL),
  adminLeadMutationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { status, note } = req.body;

    if (!status || !VALID_LEAD_STATUSES.includes(status as LeadStatus)) {
      throw new AppError(
        `Invalid status. Must be one of: ${VALID_LEAD_STATUSES.join(', ')}`,
        422,
        'INVALID_STATUS'
      );
    }

    const updatedLead = await leadStore.updateLeadStatus(
      id,
      status as LeadStatus,
      typeof note === 'string' ? note : undefined,
      req.adminActor || 'ADMINISTRATOR'
    );

    if (!updatedLead) {
      throw new AppError(`Waitlist lead with reference ID '${id}' not found.`, 404, 'LEAD_NOT_FOUND');
    }

    res.json({
      success: true,
      message: `Lead status updated to ${status}.`,
      data: updatedLead,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch(
  '/leads/:id/notes',
  adminAuthMiddleware,
  requireAdminPermission(Permission.USER_UPDATE_ALL),
  adminLeadMutationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    if (typeof notes !== 'string') {
      throw new AppError('Notes content must be a string.', 422, 'INVALID_NOTES');
    }

    const updatedLead = await leadStore.updateLeadNotes(
      id,
      notes,
      req.adminActor || 'ADMINISTRATOR'
    );

    if (!updatedLead) {
      throw new AppError(`Waitlist lead with reference ID '${id}' not found.`, 404, 'LEAD_NOT_FOUND');
    }

    res.json({
      success: true,
      message: 'Lead notes updated.',
      data: updatedLead,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  '/contacts',
  adminAuthMiddleware,
  requireAdminPermission(Permission.REPORT_VIEW),
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status, category, limit } = req.query;
    const validStatus =
      typeof status === 'string' && VALID_CONTACT_STATUSES.includes(status as ContactEnquiryStatus)
        ? (status as ContactEnquiryStatus)
        : 'ALL';

    const contacts = await contactStore.getContactEnquiries({
      status: validStatus,
      category: typeof category === 'string' ? category : undefined,
      limit: limit ? Number(limit) : 50,
    });

    res.json({
      success: true,
      message: 'Contact enquiries retrieved.',
      data: contacts,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.patch(
  '/contacts/:id/status',
  adminAuthMiddleware,
  requireAdminPermission(Permission.USER_UPDATE_ALL),
  adminContactMutationRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !VALID_CONTACT_STATUSES.includes(status as ContactEnquiryStatus)) {
      throw new AppError(
        `Invalid contact status. Must be one of: ${VALID_CONTACT_STATUSES.join(', ')}`,
        422,
        'INVALID_STATUS'
      );
    }

    const updated = await contactStore.updateContactStatus(
      id,
      status as ContactEnquiryStatus,
      req.adminActor || 'ADMINISTRATOR'
    );

    if (!updated) {
      throw new AppError(`Contact enquiry '${id}' not found.`, 404, 'CONTACT_NOT_FOUND');
    }

    res.json({
      success: true,
      message: `Contact enquiry updated to ${status}.`,
      data: updated,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  '/audit-logs',
  adminAuthMiddleware,
  requireAdminPermission(Permission.SECURITY_AUDIT_VIEW),
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store, private');
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const logs = await leadStore.getAuditLogs(limit);
    res.json({
      success: true,
      message: 'Administrative audit logs retrieved.',
      data: logs,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

const VALID_SECURITY_EVENT_TYPES = new Set<string>([
  'REGISTRATION_SUCCESS',
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'LOGOUT',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_COMPLETED',
  'EMAIL_VERIFICATION_REQUESTED',
  'EMAIL_VERIFIED',
  'PHONE_VERIFIED',
  'ACCOUNT_LOCKED',
  'ACCOUNT_UNLOCKED',
  'SESSION_CREATED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'PROFILE_UPDATED',
  'SECURITY_SETTINGS_UPDATED',
  'WEBAUTHN_CREDENTIAL_REGISTERED',
  'WEBAUTHN_CREDENTIAL_REVOKED',
  'WEBAUTHN_LOGIN_SUCCESS',
  'WEBAUTHN_LOGIN_FAILURE',
  'ADMIN_ACCESS_DENIED',
  'REAUTH_SUCCESS',
  'REAUTH_FAILURE',
  'ADMIN_BREAK_GLASS_USED',
  'ADMIN_BREAK_GLASS_DENIED',
  'STAFF_INVITATION_CREATED',
  'STAFF_INVITATION_RESENT',
  'STAFF_INVITATION_REVOKED',
  'STAFF_INVITATION_ACCEPTED',
  'STAFF_ROLES_UPDATED',
  'STAFF_SUSPENDED',
  'STAFF_REACTIVATED',
  'STAFF_DEACTIVATED',
  'STAFF_SESSIONS_REVOKED',
]);

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function getSecurityEventSeverity(eventType: string): 'CRITICAL' | 'WARNING' | 'INFO' {
  if (
    eventType === 'ADMIN_ACCESS_DENIED' ||
    eventType === 'ACCOUNT_LOCKED' ||
    eventType === 'ADMIN_BREAK_GLASS_DENIED' ||
    eventType === 'STAFF_DEACTIVATED'
  ) {
    return 'CRITICAL';
  }
  if (
    eventType === 'LOGIN_FAILURE' ||
    eventType === 'WEBAUTHN_LOGIN_FAILURE' ||
    eventType === 'REAUTH_FAILURE' ||
    eventType === 'SESSION_REVOKED' ||
    eventType === 'WEBAUTHN_CREDENTIAL_REVOKED' ||
    eventType === 'ADMIN_BREAK_GLASS_USED' ||
    eventType === 'STAFF_SUSPENDED' ||
    eventType === 'STAFF_SESSIONS_REVOKED' ||
    eventType === 'STAFF_ROLES_UPDATED' ||
    eventType === 'STAFF_INVITATION_REVOKED'
  ) {
    return 'WARNING';
  }
  return 'INFO';
}

function filterSecurityEventsBySearch<
  T extends {
    id: string;
    eventType: string;
    actorUserId?: string | null;
    targetUserId?: string | null;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
  }
>(events: T[], rawQuery: string): T[] {
  const term = rawQuery.trim().toLowerCase();
  if (!term) return events;
  return events.filter((evt) => {
    const haystack = [
      evt.id,
      evt.eventType,
      evt.actorUserId || '',
      evt.targetUserId || '',
      evt.ipAddress || '',
      evt.userAgent || '',
      evt.metadata ? JSON.stringify(evt.metadata) : '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(term);
  });
}

async function resolveSecurityEventsQuery(req: Request) {
  if (req.user && !RbacService.hasPermission(req.user, Permission.SECURITY_AUDIT_VIEW)) {
    await recordAdminAccessDenied(
      req,
      req.user.id,
      req.user.roles,
      Permission.SECURITY_AUDIT_VIEW
    );
    throw new AppError(
      'Access forbidden: requires SECURITY_AUDIT_VIEW permission.',
      403,
      'INSUFFICIENT_PERMISSIONS'
    );
  }

  const rawLimit = Number(req.query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 500) : 100;
  const rawEventType =
    typeof req.query.eventType === 'string' ? req.query.eventType.trim().toUpperCase() : '';
  const rawActorUserId =
    typeof req.query.actorUserId === 'string' ? req.query.actorUserId.trim() : '';
  const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  if (rawEventType && !VALID_SECURITY_EVENT_TYPES.has(rawEventType)) {
    throw new AppError('Invalid security eventType filter.', 400, 'INVALID_EVENT_TYPE');
  }

  // Fetch an expanded window when a free-text filter is active so matching recent rows aren't clipped
  const fetchLimit = rawSearch ? Math.min(Math.max(limit, 250), 500) : limit;
  const rawEvents = await userStore.getAllSecurityEvents(fetchLimit, {
    eventType: rawEventType ? (rawEventType as SecurityEventType) : undefined,
    actorUserId: rawActorUserId || undefined,
  });

  return filterSecurityEventsBySearch(rawEvents, rawSearch).slice(0, limit);
}

adminRouter.get(
  '/security-events',
  securityAuditAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store, private');
    const events = await resolveSecurityEventsQuery(req);
    res.json({
      success: true,
      message: 'Security audit events retrieved.',
      data: events,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

adminRouter.get(
  '/security-events/export',
  securityAuditExportAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.user && !RbacService.hasPermission(req.user, Permission.REPORT_EXPORT)) {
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
    const events = await resolveSecurityEventsQuery(req);

    const headers = [
      'Event ID',
      'Timestamp (UTC)',
      'Event Type',
      'Severity',
      'Actor User ID',
      'Target User ID',
      'IP Address',
      'Path',
      'Method',
      'Required Access',
      'User Roles',
      'User Agent',
      'Metadata JSON',
    ];

    const rows = events.map((evt) => {
      const meta = (evt.metadata || {}) as Record<string, unknown>;
      const roles = Array.isArray(meta.userRoles) ? meta.userRoles.join('; ') : '';
      return [
        escapeCsvCell(evt.id),
        escapeCsvCell(evt.createdAt),
        escapeCsvCell(evt.eventType),
        escapeCsvCell(getSecurityEventSeverity(evt.eventType)),
        escapeCsvCell(evt.actorUserId || ''),
        escapeCsvCell(evt.targetUserId || ''),
        escapeCsvCell(evt.ipAddress || ''),
        escapeCsvCell(typeof meta.path === 'string' ? meta.path : ''),
        escapeCsvCell(typeof meta.method === 'string' ? meta.method : ''),
        escapeCsvCell(typeof meta.requiredAccess === 'string' ? meta.requiredAccess : ''),
        escapeCsvCell(roles),
        escapeCsvCell(evt.userAgent || ''),
        escapeCsvCell(JSON.stringify(meta)),
      ].join(',');
    });

    const csvPayload = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const filename = `beyond-financials-security-events-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvPayload);
  } catch (error) {
    next(error);
  }
});
