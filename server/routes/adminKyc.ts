/**
 * Beyond Financials - Compliance Officer & Admin KYC Review API Routes
 * Route Prefix: /api/admin/kyc
 *
 * Security & Compliance Controls:
 * - Protected by `complianceAuthMiddleware` (RBAC session with Permission.KYC_REVIEW
 *   for COMPLIANCE / ADMIN / SUPER_ADMIN roles, or configured ADMIN_API_KEY)
 * - Full compliance audit logging on dossier review and encrypted document access
 * - Atomic tier upgrades and document verification updates
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  authorizeAdminApiKeyBreakGlass,
  complianceAuthMiddleware,
  getAdminBreakGlassPolicySummary,
  kycDocumentDecryptAuthMiddleware,
  kycReadAuthMiddleware,
  recordAdminAccessDenied,
  resolveComplianceRbacSessionDetailed,
} from '../middleware/adminAuth';
import { Permission } from '../types/auth';
import {
  adminAuthVerifyRateLimiter,
  adminKycDocumentDownloadRateLimiter,
  adminKycReviewRateLimiter,
} from '../middleware/authRateLimit';
import { kycStore } from '../services/kycStore';
import {
  type KycReviewDecision,
  KycStatus,
  KycTier,
  VALID_REVIEW_DECISIONS,
} from '../types/kyc';
import { customerNotificationStore } from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';

export const adminKycRouter = Router();

const VALID_KYC_STATUSES = new Set<string>(Object.values(KycStatus));
const VALID_KYC_TIERS = new Set<string>(Object.values(KycTier));

/**
 * POST /api/admin/kyc/auth/verify
 * Validates whether the caller holds Compliance or Admin privileges for the KYC desk.
 */
adminKycRouter.post(
  '/auth/verify',
  adminAuthVerifyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const policy = getAdminBreakGlassPolicySummary();
    const rbacCompliance = await resolveComplianceRbacSessionDetailed(req, res);
    if (rbacCompliance.status === 'authorized') {
      return res.json({
        success: true,
        message: 'Compliance reviewer session authenticated via RBAC.',
        data: {
          authenticated: true,
          role: rbacCompliance.role,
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

    if (rbacCompliance.status === 'forbidden' && !token) {
      await recordAdminAccessDenied(
        req,
        rbacCompliance.userId,
        rbacCompliance.roles,
        Permission.KYC_REVIEW
      );
      return res.status(403).json({
        success: false,
        message: 'Access forbidden: requires KYC_REVIEW permission.',
        error: { code: 'INSUFFICIENT_PERMISSIONS' },
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    const bg = await authorizeAdminApiKeyBreakGlass(req, 'general', {
      providedKey: token,
      action: 'kyc:auth:verify',
    });
    if (bg.status === 'unconfigured') {
      return res.status(503).json({
        success: false,
        message: 'Compliance access is not configured.',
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
        message: 'Invalid credentials for Beyond Financials KYC compliance review.',
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      message: 'Compliance session authenticated.',
      data: {
        authenticated: true,
        role: 'COMPLIANCE_ADMIN',
        environment: process.env.NODE_ENV || 'development',
        breakGlassAvailable: policy.breakGlassAvailable,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// Explicit per-route middleware enforces read-only (KYC_READ_ALL) vs sensitive
// review & encrypted document access (KYC_REVIEW).

/**
 * GET /api/admin/kyc/queue
 * Lists KYC onboarding dossiers with summary statistics and filter support.
 */
adminKycRouter.get(
  '/queue',
  kycReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : 'ALL';
    const rawTier = typeof req.query.tier === 'string' ? req.query.tier.trim().toUpperCase() : 'ALL';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;

    const status =
      rawStatus === 'ALL'
        ? 'ALL'
        : VALID_KYC_STATUSES.has(rawStatus)
          ? (rawStatus as KycStatus)
          : undefined;
    if (!status) {
      throw new AppError('Invalid KYC status filter.', 400, 'INVALID_STATUS_FILTER');
    }

    const tier =
      rawTier === 'ALL'
        ? 'ALL'
        : VALID_KYC_TIERS.has(rawTier)
          ? (rawTier as KycTier)
          : undefined;
    if (!tier) {
      throw new AppError('Invalid KYC tier filter.', 400, 'INVALID_TIER_FILTER');
    }

    const queue = await kycStore.listReviewQueue({ status, tier, q, limit });

    return res.json({
      success: true,
      data: queue,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/kyc/:userId
 * Retrieves a customer's complete compliance dossier (profile, masked IDs, documents, audit trail).
 */
adminKycRouter.get(
  '/:userId',
  kycReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const dossier = await kycStore.getComplianceDossier(userId);
    if (!dossier) {
      throw new AppError('Customer KYC dossier not found.', 404, 'KYC_DOSSIER_NOT_FOUND');
    }

    return res.json({
      success: true,
      data: dossier,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/kyc/:userId/documents/:documentId
 * Decrypts and streams a customer's KYC document for compliance inspection (audited).
 * Strictly gated by kycDocumentDecryptAuthMiddleware (Permission.KYC_REVIEW; retires
 * ADMIN_API_KEY break-glass once any active SUPER_ADMIN exists).
 */
adminKycRouter.get(
  '/:userId/documents/:documentId',
  kycDocumentDecryptAuthMiddleware,
  adminKycDocumentDownloadRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, documentId } = req.params;
      const file = await kycStore.getDocumentForDownload(documentId, {
        expectedUserId: userId,
        isComplianceReviewer: true,
        actor: req.adminActor || 'COMPLIANCE',
      });

      if (!file) {
        throw new AppError('KYC document not found for this customer.', 404, 'DOCUMENT_NOT_FOUND');
      }

      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, private');
      return res.send(file.buffer);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/admin/kyc/:userId/review
 * Records a compliance decision (Approve Tier 1/2/3, Request Resubmission, or Reject).
 */
adminKycRouter.post(
  '/:userId/review',
  complianceAuthMiddleware,
  adminKycReviewRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const body = req.body || {};
    const decision =
      typeof body.decision === 'string' ? body.decision.trim().toUpperCase() : '';

    if (!VALID_REVIEW_DECISIONS.includes(decision as KycReviewDecision)) {
      throw new AppError(
        `Invalid review decision. Allowed: ${VALID_REVIEW_DECISIONS.join(', ')}`,
        400,
        'INVALID_REVIEW_DECISION'
      );
    }

    const reason = typeof body.reason === 'string' ? body.reason.trim() : undefined;
    const notes = typeof body.notes === 'string' ? body.notes.trim() : undefined;

    if (reason && reason.length > 500) {
      throw new AppError('Reason cannot exceed 500 characters.', 400, 'VALIDATION_ERROR');
    }
    if (notes && notes.length > 1000) {
      throw new AppError('Reviewer notes cannot exceed 1000 characters.', 400, 'VALIDATION_ERROR');
    }

    try {
      const updated = await kycStore.reviewSubmission(
        userId,
        {
          decision: decision as KycReviewDecision,
          reason,
          notes,
        },
        req.adminActor || 'COMPLIANCE'
      );

      const isApproved = decision.startsWith('APPROVE_');
      const severity = isApproved
        ? NotificationSeverity.SUCCESS
        : decision === 'REQUEST_RESUBMISSION'
          ? NotificationSeverity.WARNING
          : NotificationSeverity.ALERT;
      const heading = isApproved
        ? `KYC Upgraded to ${updated.profile.currentTier.replace('_', ' ')}`
        : decision === 'REQUEST_RESUBMISSION'
          ? 'KYC Document Resubmission Needed'
          : 'KYC Compliance Update';

      await customerNotificationStore.dispatch({
        userId,
        category: NotificationCategory.KYC,
        severity,
        title: heading,
        message: isApproved
          ? `Your identity verification has been approved. Your account is now on ${updated.profile.currentTier.replace('_', ' ')} limits.`
          : reason
            ? `Compliance review update: ${reason}`
            : 'Our compliance desk reviewed your KYC submission. Open Identity & KYC to view details.',
        actionUrl: '/app/kyc',
        reference: updated.profile.currentTier,
        email: {
          kind: 'alert',
          statusLabel: decision.replace(/_/g, ' '),
          idempotencyKey: `kyc-review:${userId}:${updated.profile.updatedAt}`,
        },
      });

      return res.json({
        success: true,
        message: `Compliance review decision (${decision}) recorded.`,
        data: updated,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to apply compliance review.';
      if (msg.includes('not found')) {
        throw new AppError(msg, 404, 'KYC_DOSSIER_NOT_FOUND');
      }
      throw new AppError(msg, 400, 'KYC_REVIEW_ERROR');
    }
  } catch (error) {
    next(error);
  }
});
