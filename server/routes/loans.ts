/**
 * Beyond Financials - Customer Transparent Credit & Loans API Routes (Step 5)
 * Route Prefix: /api/loans
 *
 * Security & Risk Controls:
 * - Authenticated customers only (`requireAuth`) + RBAC permission checks
 * - Strict ownership verification (`loan.userId === req.user.id`) on detail & repayment endpoints
 * - Exact integer kobo parsing, responsible lending affordability checks, and idempotency support
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import { LoanProductCode } from '../types/loans';
import { LoanDomainError, loanStore } from '../services/loanStore';
import { parseAmountToKobo } from './wallet';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';

export const loansRouter = Router();

const loanApplyRateLimiter = createDistributedRateLimiter({
  scope: 'loans:apply',
  windowMs: 60 * 60 * 1000,
  maxRequests: 5,
  windowMsEnvVar: 'RATE_LIMIT_LOANS_APPLY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_LOANS_APPLY_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'LOAN_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many credit application requests. Please wait before submitting another application.',
});

const loanRepayRateLimiter = createDistributedRateLimiter({
  scope: 'loans:repay',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  windowMsEnvVar: 'RATE_LIMIT_LOANS_REPAY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_LOANS_REPAY_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'LOAN_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many loan repayment requests. Please wait a few minutes before retrying.',
});

loansRouter.use(requireAuth);

const VALID_PRODUCT_CODES = new Set<string>(Object.values(LoanProductCode));

function readIdempotencyKey(req: Request): string | undefined {
  const headerKey = req.headers['idempotency-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === 'string' && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return undefined;
}

function mapLoanError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof LoanDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : 'Unable to process credit request.';
  if (msg.toLowerCase().includes('insufficient')) {
    return new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
  }
  return new AppError(msg, 400, 'LOAN_REQUEST_ERROR');
}

/**
 * GET /api/loans/overview
 * Returns borrower eligibility summary, transparent loan products, and existing facilities.
 */
loansRouter.get(
  '/overview',
  requirePermission(Permission.LOAN_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await loanStore.getCustomerOverview(req.user!.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);

/**
 * POST /api/loans/quote
 * Calculates exact transparent repayment schedule and fee breakdown before applying.
 */
loansRouter.post(
  '/quote',
  requirePermission(Permission.LOAN_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { productCode, principalNgn, principalKobo, tenorMonths } = req.body || {};
      const cleanCode = String(productCode || '').trim().toUpperCase();
      if (!VALID_PRODUCT_CODES.has(cleanCode)) {
        throw new AppError('Please choose a valid Beyond Financials loan product.', 400, 'INVALID_LOAN_PRODUCT');
      }

      const parsedPrincipalKobo = parseAmountToKobo(
        { amountNgn: principalNgn, amountKobo: principalKobo },
        'principal'
      );

      const parsedTenor = Number(tenorMonths);
      const quote = loanStore.calculateQuote(
        cleanCode as LoanProductCode,
        parsedPrincipalKobo,
        parsedTenor
      );

      return res.json({
        success: true,
        data: quote,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);

/**
 * POST /api/loans/apply
 * Submits a credit application for underwriting review.
 */
loansRouter.post(
  '/apply',
  requirePermission(Permission.LOAN_APPLY),
  loanApplyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        productCode,
        principalNgn,
        principalKobo,
        tenorMonths,
        monthlyIncomeNgn,
        monthlyIncomeKobo,
        employmentStatus,
        purpose,
      } = req.body || {};

      const cleanCode = String(productCode || '').trim().toUpperCase();
      if (!VALID_PRODUCT_CODES.has(cleanCode)) {
        throw new AppError('Please choose a valid Beyond Financials loan product.', 400, 'INVALID_LOAN_PRODUCT');
      }

      const parsedPrincipalKobo = parseAmountToKobo(
        { amountNgn: principalNgn, amountKobo: principalKobo },
        'principal'
      );
      const parsedIncomeKobo = parseAmountToKobo(
        { amountNgn: monthlyIncomeNgn, amountKobo: monthlyIncomeKobo },
        'monthlyIncome'
      );

      const parsedTenor = Number(tenorMonths);

      const result = await loanStore.applyForLoan(req.user!.id, {
        productCode: cleanCode as LoanProductCode,
        principalKobo: parsedPrincipalKobo,
        tenorMonths: parsedTenor,
        monthlyIncomeKobo: parsedIncomeKobo,
        employmentStatus: String(employmentStatus || ''),
        purpose: String(purpose || ''),
        idempotencyKey: readIdempotencyKey(req),
      });

      if (!result.idempotentReplay) {
        await customerNotificationStore.dispatch({
          userId: req.user!.id,
          category: NotificationCategory.LOANS,
          severity: NotificationSeverity.INFO,
          title: 'Credit Application Submitted',
          message: `Your ${result.loan.productName} request for ${formatNairaFromKobo(result.loan.principalKobo)} is now queued for underwriting review.`,
          actionUrl: '/app/loans',
          reference: result.loan.reference,
        });
      }

      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay
          ? 'Existing credit application returned (idempotent replay).'
          : 'Credit application submitted for underwriting review.',
        data: {
          loan: result.loan,
          idempotentReplay: result.idempotentReplay,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);

/**
 * GET /api/loans/:loanId
 * Returns full details, repayment schedule, and repayment history for a borrower's own loan.
 */
loansRouter.get(
  '/:loanId',
  requirePermission(Permission.LOAN_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const loan = await loanStore.findLoanById(req.params.loanId, true);
      if (!loan || loan.userId !== req.user!.id) {
        throw new AppError('Loan facility not found.', 404, 'LOAN_NOT_FOUND');
      }

      return res.json({
        success: true,
        data: loan,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);

/**
 * POST /api/loans/:loanId/repay
 * Repays an active loan from the borrower's NGN wallet via double-entry ledger journal.
 */
loansRouter.post(
  '/:loanId/repay',
  requirePermission(Permission.LOAN_READ_OWN),
  requirePermission(Permission.TRANSACTION_INITIATE),
  loanRepayRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { amountNgn, amountKobo } = req.body || {};
      const parsedAmountKobo = parseAmountToKobo(
        { amountNgn, amountKobo },
        'repayment'
      );

      const result = await loanStore.repayLoan(req.user!.id, req.params.loanId, {
        amountKobo: parsedAmountKobo,
        idempotencyKey: readIdempotencyKey(req),
      });

      if (!result.idempotentReplay) {
        await customerNotificationStore.dispatch({
          userId: req.user!.id,
          category: NotificationCategory.LOANS,
          severity: NotificationSeverity.SUCCESS,
          title: result.loan.status === 'REPAID' ? 'Loan Fully Repaid' : 'Loan Repayment Posted',
          message:
            result.loan.status === 'REPAID'
              ? `Repayment of ${formatNairaFromKobo(parsedAmountKobo)} settled your ${result.loan.productName} (${result.loan.reference}) in full.`
              : `Repayment of ${formatNairaFromKobo(parsedAmountKobo)} applied to loan ${result.loan.reference}.`,
          actionUrl: '/app/statements',
          reference: result.loan.reference,
          email: {
            kind: 'receipt',
            amountKobo: parsedAmountKobo,
            directionLabel: 'Loan Repayment',
            counterparty: `${result.loan.productName} (${result.loan.reference})`,
            idempotencyKey: `loan-repay:${result.repayment.id}`,
          },
        });
      }

      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay
          ? 'Repayment already recorded (idempotent replay).'
          : result.loan.status === 'REPAID'
            ? 'Loan fully repaid and closed.'
            : 'Loan repayment posted successfully.',
        data: {
          loan: result.loan,
          repayment: result.repayment,
          ledgerTransactionId: result.ledgerTransactionId,
          idempotentReplay: result.idempotentReplay,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);
