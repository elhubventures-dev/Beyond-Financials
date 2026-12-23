/**
 * Beyond Financials - Customer Monthly Wallet & Loan Account Statements Routes
 * Route Prefix: /api/statements
 *
 * Security & Operational Controls:
 * - Authenticated customers only (`requireAuth`) + `TRANSACTION_READ_OWN` permission
 * - Strict ownership checks on loan statement access (`loan.userId === req.user.id`)
 * - Sliding-window rate limiting on CSV downloads & statement email requests
 * - `Cache-Control: no-store, private` + `X-Content-Type-Options: nosniff` on all financial exports
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import { StatementDomainError, statementService } from '../services/statementService';
import {
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { notifyMonthlyStatementSummary } from '../services/notificationService';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';

export const statementsRouter = Router();

statementsRouter.use(requireAuth);

function statementRateLimiter(bucket: 'export' | 'email', maxProd: number) {
  return createDistributedRateLimiter({
    scope: `statements:${bucket}`,
    windowMs: 15 * 60 * 1000,
    maxRequests: maxProd,
    windowMsEnvVar: 'RATE_LIMIT_STATEMENT_WINDOW_MS',
    maxRequestsEnvVar:
      bucket === 'export' ? 'RATE_LIMIT_STATEMENT_EXPORT_MAX' : 'RATE_LIMIT_STATEMENT_EMAIL_MAX',
    keyGenerator: buildUserOrHashedIpSubject,
    errorCode: 'STATEMENT_RATE_LIMITED',
    failureMode: 'fail-closed',
    message: 'Too many statement export requests. Please wait a few minutes before retrying.',
  });
}

function mapStatementError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof StatementDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : 'Unable to generate account statement.',
    400,
    'STATEMENT_ERROR'
  );
}

/**
 * GET /api/statements/wallet?month=YYYY-MM
 */
statementsRouter.get(
  '/wallet',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const month = typeof req.query.month === 'string' ? req.query.month : undefined;
      const statement = await statementService.generateMonthlyWalletStatement(req.user!.id, month);
      res.setHeader('Cache-Control', 'no-store, private');
      return res.json({
        success: true,
        data: statement,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);

/**
 * GET /api/statements/wallet/csv?month=YYYY-MM
 */
statementsRouter.get(
  '/wallet/csv',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  statementRateLimiter('export', 30),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const month = typeof req.query.month === 'string' ? req.query.month : undefined;
      const statement = await statementService.generateMonthlyWalletStatement(req.user!.id, month);
      const csv = statementService.formatWalletStatementCsv(statement);

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="beyond-wallet-statement-${statement.month}.csv"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, private');
      return res.status(200).send(csv);
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);

/**
 * POST /api/statements/wallet/email
 * Sends the verified monthly wallet statement summary to the customer's registered email.
 */
statementsRouter.post(
  '/wallet/email',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  statementRateLimiter('email', 5),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const month = typeof req.body?.month === 'string' ? req.body.month : undefined;
      const statement = await statementService.generateMonthlyWalletStatement(req.user!.id, month);

      const minuteBucket = Math.floor(Date.now() / 60_000);
      const emailStatus = await notifyMonthlyStatementSummary({
        email: statement.accountHolderEmail,
        firstName: req.user!.firstName,
        periodLabel: statement.periodLabel,
        accountNumber: statement.accountNumber,
        openingBalance: formatNairaFromKobo(statement.openingBalanceKobo),
        totalCredits: formatNairaFromKobo(statement.totalCreditsKobo),
        totalDebits: formatNairaFromKobo(statement.totalDebitsKobo),
        closingBalance: formatNairaFromKobo(statement.closingBalanceKobo),
        entryCount: statement.entryCount,
        verificationHash: statement.verificationHash,
        idempotencyKey: `statement-email:${req.user!.id}:${statement.month}:${minuteBucket}`,
      });

      return res.json({
        success: true,
        message:
          emailStatus === 'accepted'
            ? `Statement summary for ${statement.periodLabel} has been queued for your registered email.`
            : `Statement summary generated for ${statement.periodLabel} (email delivery status: ${emailStatus}).`,
        data: {
          statementId: statement.statementId,
          month: statement.month,
          emailStatus,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);

/**
 * GET /api/statements/loans/:loanId
 */
statementsRouter.get(
  '/loans/:loanId',
  requirePermission(Permission.LOAN_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const doc = await statementService.generateLoanStatement(req.user!.id, req.params.loanId);
      res.setHeader('Cache-Control', 'no-store, private');
      return res.json({
        success: true,
        data: doc,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);

/**
 * GET /api/statements/loans/:loanId/csv
 */
statementsRouter.get(
  '/loans/:loanId/csv',
  requirePermission(Permission.LOAN_READ_OWN),
  statementRateLimiter('export', 30),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const doc = await statementService.generateLoanStatement(req.user!.id, req.params.loanId);
      const csv = statementService.formatLoanStatementCsv(doc);
      const safeRef = doc.loan.reference.replace(/[^A-Za-z0-9_-]/g, '');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="beyond-loan-statement-${safeRef}.csv"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, private');
      return res.status(200).send(csv);
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);
