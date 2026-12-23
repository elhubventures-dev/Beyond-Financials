/**
 * Beyond Financials - Compliance Officer & Admin Wealth Onboarding Review Routes (Step 8)
 * Route Prefix: /api/admin/wealth
 *
 * Security & Compliance Controls:
 * - Protected by `complianceAuthMiddleware` (RBAC COMPLIANCE / ADMIN / SUPER_ADMIN or ADMIN_API_KEY)
 * - Enforces Tier 3 Enhanced KYC gate prior to Digital Assets pre-access approval
 * - Immutable compliance audit log & live customer email/in-app status notification on review
 */

import { Router, Request, Response, NextFunction } from 'express';
import { complianceAuthMiddleware } from '../middleware/adminAuth';
import { adminWealthReviewRateLimiter } from '../middleware/authRateLimit';
import { AppError } from '../middleware/errorHandler';
import {
  WealthEnrollmentStatus,
  WealthProgramCode,
  WealthReviewDecision,
} from '../types/wealth';
import { WealthDomainError, wealthStore } from '../services/wealthStore';
import { customerNotificationStore } from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';

export const adminWealthRouter = Router();

const VALID_DECISIONS = new Set<string>(Object.values(WealthReviewDecision));
const VALID_STATUSES = new Set<string>(Object.values(WealthEnrollmentStatus));
const VALID_PROGRAMS = new Set<string>(Object.values(WealthProgramCode));

function mapWealthError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof WealthDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : 'Unable to process compliance wealth action.',
    400,
    'ADMIN_WEALTH_ERROR'
  );
}

/**
 * GET /api/admin/wealth/enrollments
 * Lists compliance-gated wealth & digital assets onboarding applications with summary stats.
 */
adminWealthRouter.get(
  '/enrollments',
  complianceAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawStatus =
        typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : 'ALL';
      const rawProgram =
        typeof req.query.programCode === 'string'
          ? req.query.programCode.trim().toUpperCase()
          : 'ALL';

      if (rawStatus !== 'ALL' && !VALID_STATUSES.has(rawStatus)) {
        throw new AppError('Invalid enrollment status filter.', 400, 'INVALID_STATUS_FILTER');
      }
      if (rawProgram !== 'ALL' && !VALID_PROGRAMS.has(rawProgram)) {
        throw new AppError('Invalid wealth program filter.', 400, 'INVALID_PROGRAM_FILTER');
      }

      const data = await wealthStore.listAdminEnrollments({
        status: rawStatus,
        programCode: rawProgram,
      });

      res.setHeader('Cache-Control', 'no-store, private');
      return res.json({
        success: true,
        data,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

/**
 * POST /api/admin/wealth/enrollments/:enrollmentId/review
 * Records a compliance officer review decision on a customer's future wealth program application.
 */
adminWealthRouter.post(
  '/enrollments/:enrollmentId/review',
  complianceAuthMiddleware,
  adminWealthReviewRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const decision = String(body.decision || '').trim().toUpperCase();
      if (!VALID_DECISIONS.has(decision)) {
        throw new AppError(
          `Invalid review decision. Allowed: ${Array.from(VALID_DECISIONS).join(', ')}`,
          400,
          'INVALID_REVIEW_DECISION'
        );
      }

      const notes = typeof body.notes === 'string' ? body.notes.trim() : undefined;
      const updated = await wealthStore.reviewEnrollment(
        req.params.enrollmentId,
        {
          decision: decision as WealthReviewDecision,
          notes,
        },
        req.adminActor || 'COMPLIANCE'
      );

      const isApproved = updated.status === WealthEnrollmentStatus.APPROVED_PRE_ACCESS;
      const isResub = updated.status === WealthEnrollmentStatus.RESUBMISSION_REQUIRED;

      await customerNotificationStore.dispatch({
        userId: updated.userId,
        category: NotificationCategory.INVESTMENTS,
        severity: isApproved
          ? NotificationSeverity.SUCCESS
          : isResub
            ? NotificationSeverity.WARNING
            : NotificationSeverity.ALERT,
        title: isApproved
          ? `Compliance Cleared — ${updated.programName}`
          : isResub
            ? `Action Needed — ${updated.programName}`
            : `Wealth Onboarding Update — ${updated.programName}`,
        message: isApproved
          ? `Your compliance pre-onboarding (${updated.reference}) for ${updated.programName} has been approved for priority launch access.`
          : updated.reviewNotes
            ? `Compliance Desk update (${updated.reference}): ${updated.reviewNotes}`
            : `Your wealth onboarding application (${updated.reference}) has been updated.`,
        actionUrl: '/app/wealth',
        reference: updated.reference,
        email: {
          kind: 'alert',
          statusLabel: updated.status.replace(/_/g, ' '),
          idempotencyKey: `wealth-review:${updated.id}:${updated.updatedAt}`,
        },
      });

      return res.json({
        success: true,
        message: `Compliance review decision (${decision}) recorded for ${updated.reference}.`,
        data: { enrollment: updated },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
