/**
 * Beyond Financials - Credit Underwriting & Loan Portfolio Oversight API Routes (Step 5)
 * Route Prefix: /api/admin/loans
 *
 * Security & Accounting Controls:
 * - Protected by `loanReviewAuthMiddleware` (RBAC session with Permission.LOAN_REVIEW,
 *   ADMIN / SUPER_ADMIN, or server ADMIN_API_KEY)
 * - Atomic approve & double-entry disbursement against SYS_LOANS_RECEIVABLE_NGN + SYS_FEE_INCOME_NGN
 * - Live 1:1 General Ledger portfolio reconciliation
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  authorizeAdminApiKeyBreakGlass,
  getAdminBreakGlassPolicySummary,
  loanReadAuthMiddleware,
  loanReviewAuthMiddleware,
  recordAdminAccessDenied,
  resolveLoanReviewRbacSessionDetailed,
} from '../middleware/adminAuth';
import { Permission } from '../types/auth';
import {
  adminAuthVerifyRateLimiter,
  createDistributedRateLimiter,
} from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';
import { LoanStatus } from '../types/loans';
import { LoanDomainError, loanStore } from '../services/loanStore';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';

export const adminLoansRouter = Router();

const adminLoanApproveRateLimiter = createDistributedRateLimiter({
  scope: 'admin:loans-approve',
  windowMs: 15 * 60 * 1000,
  maxRequests: 40,
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_LOANS_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_LOANS_APPROVE_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_LOAN_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many loan approval requests. Please wait a few minutes before retrying.',
});

const adminLoanRejectRateLimiter = createDistributedRateLimiter({
  scope: 'admin:loans-reject',
  windowMs: 15 * 60 * 1000,
  maxRequests: 60,
  windowMsEnvVar: 'RATE_LIMIT_ADMIN_LOANS_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_ADMIN_LOANS_REJECT_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'ADMIN_LOAN_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many loan rejection requests. Please wait a few minutes before retrying.',
});

const VALID_LOAN_STATUSES = new Set<string>(Object.values(LoanStatus));

function mapAdminLoanError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof LoanDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : 'Unable to process credit underwriting action.';
  if (msg.toLowerCase().includes('maximum wallet balance')) {
    return new AppError(msg, 422, 'KYC_BALANCE_CEILING_EXCEEDED');
  }
  return new AppError(msg, 400, 'CREDIT_UNDERWRITING_ERROR');
}

/**
 * POST /api/admin/loans/auth/verify
 */
adminLoansRouter.post(
  '/auth/verify',
  adminAuthVerifyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const policy = getAdminBreakGlassPolicySummary();
    const rbacLoanReview = await resolveLoanReviewRbacSessionDetailed(req, res);
    if (rbacLoanReview.status === 'authorized') {
      return res.json({
        success: true,
        message: 'Credit underwriting session authenticated via RBAC.',
        data: {
          authenticated: true,
          role: rbacLoanReview.role,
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

    if (rbacLoanReview.status === 'forbidden' && !token) {
      await recordAdminAccessDenied(
        req,
        rbacLoanReview.userId,
        rbacLoanReview.roles,
        Permission.LOAN_REVIEW
      );
      return res.status(403).json({
        success: false,
        message: 'Access forbidden: requires LOAN_REVIEW permission.',
        error: { code: 'INSUFFICIENT_PERMISSIONS' },
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    const bg = await authorizeAdminApiKeyBreakGlass(req, 'general', {
      providedKey: token,
      action: 'loans:auth:verify',
    });
    if (bg.status === 'unconfigured') {
      return res.status(503).json({
        success: false,
        message: 'Credit underwriting desk access is not configured.',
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
        message: 'Invalid credentials for Beyond Financials credit underwriting.',
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      message: 'Credit underwriting desk unlocked via admin key.',
      data: {
        authenticated: true,
        role: 'ADMIN_KEY',
        environment: process.env.NODE_ENV || 'development',
        breakGlassAvailable: policy.breakGlassAvailable,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(mapAdminLoanError(err));
  }
});

// Explicit per-route middleware separates read-only loan portfolio oversight
// (`loanReadAuthMiddleware`: LOAN_READ_ALL) from underwriting mutations
// (`loanReviewAuthMiddleware`: LOAN_REVIEW).

/**
 * GET /api/admin/loans/portfolio
 */
adminLoansRouter.get(
  '/portfolio',
  loanReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : '';
    const status = VALID_LOAN_STATUSES.has(rawStatus) ? (rawStatus as LoanStatus) : undefined;
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;

    const report = await loanStore.getAdminPortfolioReport({ status, q });
    return res.json({
      success: true,
      data: report,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(mapAdminLoanError(err));
  }
});

/**
 * GET /api/admin/loans/:loanId
 */
adminLoansRouter.get(
  '/:loanId',
  loanReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const loan = await loanStore.findLoanById(req.params.loanId, true);
    if (!loan) {
      throw new AppError('Loan facility not found.', 404, 'LOAN_NOT_FOUND');
    }

    return res.json({
      success: true,
      data: loan,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(mapAdminLoanError(err));
  }
});

/**
 * POST /api/admin/loans/:loanId/approve
 * Approves a pending application and disburses net proceeds into the borrower's wallet.
 */
adminLoansRouter.post(
  '/:loanId/approve',
  loanReviewAuthMiddleware,
  adminLoanApproveRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { decisionNotes } = req.body || {};
    const actor = req.adminActor || 'admin_underwriter';
    const result = await loanStore.approveAndDisburseLoan(
      req.params.loanId,
      actor,
      typeof decisionNotes === 'string' ? decisionNotes : undefined
    );

    await customerNotificationStore.dispatch({
      userId: result.loan.userId,
      category: NotificationCategory.LOANS,
      severity: NotificationSeverity.SUCCESS,
      title: 'Loan Approved & Disbursed',
      message: `Your ${result.loan.productName} (${result.loan.reference}) has been approved. Net proceeds of ${formatNairaFromKobo(result.loan.netDisbursedKobo)} were credited to your NGN wallet.`,
      actionUrl: '/app/loans',
      reference: result.loan.reference,
      email: {
        kind: 'receipt',
        amountKobo: result.loan.netDisbursedKobo,
        directionLabel: 'Loan Disbursement Credit',
        counterparty: `${result.loan.productName} (${result.loan.tenorMonths} mo)`,
        idempotencyKey: `loan-disburse:${result.loan.id}`,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Loan ${result.loan.reference} approved and disbursed to borrower wallet.`,
      data: {
        loan: result.loan,
        transaction: result.journal.transaction,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(mapAdminLoanError(err));
  }
});

/**
 * POST /api/admin/loans/:loanId/reject
 */
adminLoansRouter.post(
  '/:loanId/reject',
  loanReviewAuthMiddleware,
  adminLoanRejectRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { reason } = req.body || {};
    const actor = req.adminActor || 'admin_underwriter';
    const loan = await loanStore.rejectLoan(
      req.params.loanId,
      actor,
      typeof reason === 'string' ? reason : ''
    );

    await customerNotificationStore.dispatch({
      userId: loan.userId,
      category: NotificationCategory.LOANS,
      severity: NotificationSeverity.WARNING,
      title: 'Credit Application Declined',
      message: `Your ${loan.productName} application (${loan.reference}) was not approved. Note: ${loan.decisionNotes || 'Please review underwriting feedback.'}`,
      actionUrl: '/app/loans',
      reference: loan.reference,
      email: {
        kind: 'alert',
        statusLabel: 'Application Declined',
        idempotencyKey: `loan-reject:${loan.id}`,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Loan application ${loan.reference} rejected.`,
      data: { loan },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return next(mapAdminLoanError(err));
  }
});
