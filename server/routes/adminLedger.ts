/**
 * Beyond Financials - Finance, Treasury & Double-Entry Ledger Oversight API Routes
 * Route Prefix: /api/admin/ledger
 *
 * Security & Compliance Controls:
 * - Protected by `financeAuthMiddleware` (RBAC FINANCE / ADMIN / SUPER_ADMIN with
 *   Permission.TRANSACTION_REVIEW, or server-configured ADMIN_API_KEY)
 * - Enforces double-entry balance invariants on every settlement posting & reversal
 * - Immutable ledger audit trail & real-time Trial Balance verification
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import {
  authorizeAdminApiKeyBreakGlass,
  financeAuthMiddleware,
  getAdminBreakGlassPolicySummary,
  ledgerReadAuthMiddleware,
  recordAdminAccessDenied,
  resolveFinanceRbacSessionDetailed,
} from '../middleware/adminAuth';
import { Permission } from '../types/auth';
import {
  adminAuthVerifyRateLimiter,
  createDistributedRateLimiter,
} from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';
import { ledgerStore } from '../services/ledgerStore';
import { payoutStore } from '../services/payoutStore';
import { savingsStore } from '../services/savingsStore';
import { billStore, BillDomainError } from '../services/billStore';
import { investmentStore, InvestmentDomainError } from '../services/investmentStore';
import { parseAmountToKobo } from './wallet';
import { LedgerAccountStatus, LedgerTransactionType, SYSTEM_ACCOUNT_CODES } from '../types/ledger';
import { PayoutRequestStatus } from '../types/savingsPayments';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';

export const adminLedgerRouter = Router();

function adminLedgerMutationRateLimiter(
  action:
    | 'ledger-settlement-credit'
    | 'ledger-settlement-debit'
    | 'ledger-reverse'
    | 'ledger-account-status'
    | 'ledger-payout-settle'
    | 'ledger-payout-reject'
    | 'ledger-bill-refund'
    | 'ledger-yield-distribute',
  maxRequests: number,
  maxRequestsEnvVar: string
) {
  return createDistributedRateLimiter({
    scope: `admin:${action}`,
    windowMs: 15 * 60 * 1000,
    maxRequests,
    windowMsEnvVar: 'RATE_LIMIT_ADMIN_LEDGER_WINDOW_MS',
    maxRequestsEnvVar,
    keyGenerator: buildUserOrHashedIpSubject,
    errorCode: 'ADMIN_LEDGER_RATE_LIMITED',
    failureMode: 'fail-closed',
    message: 'Too many treasury ledger mutation requests. Please wait a few minutes before retrying.',
  });
}

const VALID_TX_TYPES = new Set<string>(Object.values(LedgerTransactionType));

/**
 * POST /api/admin/ledger/auth/verify
 * Validates whether caller holds Finance or Admin privileges for the Ledger Desk.
 */
adminLedgerRouter.post(
  '/auth/verify',
  adminAuthVerifyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const policy = getAdminBreakGlassPolicySummary();
    const rbacFinance = await resolveFinanceRbacSessionDetailed(req, res);
    if (rbacFinance.status === 'authorized') {
      return res.json({
        success: true,
        message: 'Treasury & ledger session authenticated via RBAC.',
        data: {
          authenticated: true,
          role: rbacFinance.role,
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

    if (rbacFinance.status === 'forbidden' && !token) {
      await recordAdminAccessDenied(
        req,
        rbacFinance.userId,
        rbacFinance.roles,
        Permission.TRANSACTION_REVIEW
      );
      return res.status(403).json({
        success: false,
        message: 'Access forbidden: requires TRANSACTION_REVIEW permission.',
        error: { code: 'INSUFFICIENT_PERMISSIONS' },
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    const bg = await authorizeAdminApiKeyBreakGlass(req, 'general', {
      providedKey: token,
      action: 'ledger:auth:verify',
    });
    if (bg.status === 'unconfigured') {
      return res.status(503).json({
        success: false,
        message: 'Treasury & ledger oversight access is not configured.',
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
        message: 'Invalid credentials for Beyond Financials ledger oversight.',
        data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
        timestamp: new Date().toISOString(),
      });
    }

    return res.json({
      success: true,
      message: 'Treasury session authenticated.',
      data: {
        authenticated: true,
        role: 'FINANCE_ADMIN',
        environment: process.env.NODE_ENV || 'development',
        breakGlassAvailable: policy.breakGlassAvailable,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// Explicit per-route middleware separates read-only ledger oversight
// (`ledgerReadAuthMiddleware`: TRANSACTION_READ_ALL) from financial mutations
// (`financeAuthMiddleware`: TRANSACTION_REVIEW).

/**
 * GET /api/admin/ledger/trial-balance
 * Computes real-time Trial Balance across all accounts and ledger entries.
 */
adminLedgerRouter.get(
  '/trial-balance',
  ledgerReadAuthMiddleware,
  async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const report = await ledgerStore.getTrialBalance();
    return res.json({
      success: true,
      data: report,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/ledger/accounts
 */
adminLedgerRouter.get(
  '/accounts',
  ledgerReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : undefined;
    const onlyCustomer = req.query.onlyCustomer === 'true';
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 50;

    const accounts = await ledgerStore.listAllAccounts({ q, onlyCustomer, limit });
    return res.json({
      success: true,
      data: { accounts },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/ledger/transactions
 */
adminLedgerRouter.get(
  '/transactions',
  ledgerReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawType = typeof req.query.type === 'string' ? req.query.type.trim().toUpperCase() : 'ALL';
    const type: LedgerTransactionType | 'ALL' =
      rawType === 'ALL'
        ? 'ALL'
        : VALID_TX_TYPES.has(rawType)
          ? (rawType as LedgerTransactionType)
          : 'ALL';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 40;

    const transactions = await ledgerStore.listAllTransactions({ type, accountId, limit });
    return res.json({
      success: true,
      data: { transactions },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/ledger/settlement/credit
 * Credits a customer wallet from SYS_SETTLEMENT_POOL_NGN (verified settlement funding).
 */
adminLedgerRouter.post(
  '/settlement/credit',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-settlement-credit',
    60,
    'RATE_LIMIT_ADMIN_LEDGER_SETTLEMENT_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const targetId =
        typeof body.accountId === 'string' && body.accountId.trim()
          ? body.accountId.trim()
          : typeof body.userId === 'string' && body.userId.trim()
            ? body.userId.trim()
            : '';
      if (!targetId) {
        throw new AppError('Target customer accountId or userId is required.', 400, 'VALIDATION_ERROR');
      }

      const amountKobo = parseAmountToKobo(body, 'amount');
      const narration =
        typeof body.narration === 'string' && body.narration.trim()
          ? body.narration.trim().slice(0, 200)
          : 'Verified Settlement Wallet Credit';
      const externalReference =
        typeof body.externalReference === 'string' ? body.externalReference.trim().slice(0, 100) : undefined;
      const headerIdemp = req.headers['idempotency-key'];
      const idempotencyKey =
        typeof headerIdemp === 'string' && headerIdemp.trim()
          ? headerIdemp.trim()
          : typeof body.idempotencyKey === 'string'
            ? body.idempotencyKey.trim()
            : undefined;

      try {
        const result = await ledgerStore.creditCustomerWalletFromSettlement(
          targetId,
          { amountKobo, narration, externalReference, idempotencyKey },
          req.adminActor || 'FINANCE'
        );

        const targetUserId =
          typeof result.transaction.metadata?.targetUserId === 'string'
            ? result.transaction.metadata.targetUserId
            : null;
        if (!result.idempotentReplay && targetUserId) {
          await customerNotificationStore.dispatch({
            userId: targetUserId,
            category: NotificationCategory.WALLET,
            severity: NotificationSeverity.SUCCESS,
            title: 'Wallet Settlement Credit Posted',
            message: `Your NGN wallet was credited with ${formatNairaFromKobo(amountKobo)}. Narration: ${narration}.`,
            actionUrl: '/app/statements',
            reference: result.transaction.reference,
            email: {
              kind: 'receipt',
              amountKobo,
              directionLabel: 'Wallet Settlement Credit',
              counterparty: narration,
              idempotencyKey: `settle-cr:${result.transaction.id}`,
            },
          });
        }

        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay
            ? 'Settlement credit already posted for this idempotency key.'
            : 'Settlement credit posted to customer wallet.',
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to post settlement credit.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'ACCOUNT_NOT_FOUND');
        if (msg.includes('maximum balance limit')) throw new AppError(msg, 422, 'KYC_LIMIT_EXCEEDED');
        throw new AppError(msg, 400, 'SETTLEMENT_CREDIT_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/admin/ledger/settlement/debit
 * Debits a customer wallet to SYS_SETTLEMENT_POOL_NGN (plus optional fee to SYS_FEE_INCOME_NGN).
 */
adminLedgerRouter.post(
  '/settlement/debit',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-settlement-debit',
    60,
    'RATE_LIMIT_ADMIN_LEDGER_SETTLEMENT_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const targetId =
        typeof body.accountId === 'string' && body.accountId.trim()
          ? body.accountId.trim()
          : typeof body.userId === 'string' && body.userId.trim()
            ? body.userId.trim()
            : '';
      if (!targetId) {
        throw new AppError('Target customer accountId or userId is required.', 400, 'VALIDATION_ERROR');
      }

      const amountKobo = parseAmountToKobo(body, 'amount');
      let feeKobo = 0;
      if (body.feeKobo !== undefined && body.feeKobo !== null && Number(body.feeKobo) !== 0) {
        const rawFee = Number(body.feeKobo);
        if (!Number.isSafeInteger(rawFee) || rawFee < 0) {
          throw new AppError('feeKobo must be a non-negative whole kobo integer.', 400, 'INVALID_FEE');
        }
        feeKobo = rawFee;
      } else if (body.feeNgn !== undefined && body.feeNgn !== null && String(body.feeNgn).trim() !== '' && Number(body.feeNgn) !== 0) {
        feeKobo = parseAmountToKobo({ amountNgn: body.feeNgn }, 'fee');
      }

      const narration =
        typeof body.narration === 'string' && body.narration.trim()
          ? body.narration.trim().slice(0, 200)
          : 'Verified Settlement Payout Debit';
      const externalReference =
        typeof body.externalReference === 'string' ? body.externalReference.trim().slice(0, 100) : undefined;
      const headerIdemp = req.headers['idempotency-key'];
      const idempotencyKey =
        typeof headerIdemp === 'string' && headerIdemp.trim()
          ? headerIdemp.trim()
          : typeof body.idempotencyKey === 'string'
            ? body.idempotencyKey.trim()
            : undefined;

      try {
        const result = await ledgerStore.debitCustomerWalletToSettlement(
          targetId,
          { amountKobo, feeKobo, narration, externalReference, idempotencyKey },
          req.adminActor || 'FINANCE'
        );

        const targetUserId =
          typeof result.transaction.metadata?.targetUserId === 'string'
            ? result.transaction.metadata.targetUserId
            : null;
        if (!result.idempotentReplay && targetUserId) {
          const totalDebitKobo = amountKobo + feeKobo;
          await customerNotificationStore.dispatch({
            userId: targetUserId,
            category: NotificationCategory.WALLET,
            severity: NotificationSeverity.INFO,
            title: 'Wallet Settlement Debit Posted',
            message: `Your NGN wallet was debited ${formatNairaFromKobo(totalDebitKobo)}. Narration: ${narration}.`,
            actionUrl: '/app/statements',
            reference: result.transaction.reference,
            email: {
              kind: 'receipt',
              amountKobo: totalDebitKobo,
              directionLabel: 'Wallet Settlement Debit',
              counterparty: narration,
              idempotencyKey: `settle-dr:${result.transaction.id}`,
            },
          });
        }

        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay
            ? 'Settlement debit already posted for this idempotency key.'
            : 'Settlement debit posted from customer wallet.',
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to post settlement debit.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'ACCOUNT_NOT_FOUND');
        if (msg.includes('Insufficient available balance')) throw new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
        throw new AppError(msg, 400, 'SETTLEMENT_DEBIT_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/admin/ledger/transactions/:transactionId/reverse
 * Posts an immutable compensating REVERSAL journal.
 */
adminLedgerRouter.post(
  '/transactions/:transactionId/reverse',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter('ledger-reverse', 30, 'RATE_LIMIT_ADMIN_LEDGER_REVERSE_MAX'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { transactionId } = req.params;
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 5) {
        throw new AppError(
          'A compliance/finance reversal reason (at least 5 characters) is required.',
          400,
          'REVERSAL_REASON_REQUIRED'
        );
      }

      const headerIdemp = req.headers['idempotency-key'];
      const idempotencyKey =
        typeof headerIdemp === 'string' && headerIdemp.trim()
          ? headerIdemp.trim()
          : typeof req.body?.idempotencyKey === 'string'
            ? req.body.idempotencyKey.trim()
            : undefined;

      try {
        const result = await ledgerStore.reverseTransaction(
          transactionId,
          { reason, idempotencyKey },
          req.adminActor || 'FINANCE'
        );

        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay
            ? 'Reversal was already posted for this transaction.'
            : 'Compensating reversal journal posted.',
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reverse transaction.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'TRANSACTION_NOT_FOUND');
        if (msg.includes('already been reversed')) throw new AppError(msg, 409, 'ALREADY_REVERSED');
        throw new AppError(msg, 400, 'REVERSAL_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /api/admin/ledger/accounts/:accountId/status
 * Freezes or unfreezes a customer wallet account (audited).
 */
adminLedgerRouter.patch(
  '/accounts/:accountId/status',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-account-status',
    60,
    'RATE_LIMIT_ADMIN_LEDGER_STATUS_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { accountId } = req.params;
      const status = typeof req.body?.status === 'string' ? req.body.status.trim().toUpperCase() : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

      if (status !== LedgerAccountStatus.ACTIVE && status !== LedgerAccountStatus.FROZEN) {
        throw new AppError('Status must be ACTIVE or FROZEN.', 400, 'INVALID_ACCOUNT_STATUS');
      }
      if (reason.length < 4) {
        throw new AppError('A short operational reason (min 4 characters) is required.', 400, 'REASON_REQUIRED');
      }

      try {
        const updated = await ledgerStore.setAccountStatus(
          accountId,
          status,
          reason,
          req.adminActor || 'FINANCE'
        );
        return res.json({
          success: true,
          message: `Wallet status updated to ${status}.`,
          data: { account: updated },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to update wallet status.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'ACCOUNT_NOT_FOUND');
        throw new AppError(msg, 400, 'ACCOUNT_STATUS_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/admin/ledger/payouts
 * Returns external bank payout settlement queue, recent verified webhook events,
 * and Savings Vault Custody 1:1 reconciliation check.
 */
adminLedgerRouter.get(
  '/payouts',
  ledgerReadAuthMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
  try {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim().toUpperCase() : 'ALL';
    const status =
      rawStatus === PayoutRequestStatus.PENDING_REVIEW ||
      rawStatus === PayoutRequestStatus.SETTLED ||
      rawStatus === PayoutRequestStatus.REJECTED
        ? (rawStatus as PayoutRequestStatus)
        : 'ALL';

    const [payouts, webhooks, totalVaultBalancesKobo, custodyAccount] = await Promise.all([
      payoutStore.listAllPayouts({ status, limit: 50 }),
      payoutStore.listRecentWebhooks(20),
      savingsStore.getTotalSavingsCustodyKobo(),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN),
    ]);

    return res.json({
      success: true,
      data: {
        payouts,
        webhooks,
        savingsReconciliation: {
          vaultSumKobo: totalVaultBalancesKobo,
          custodyGlKobo: custodyAccount.balanceKobo,
          deltaKobo: custodyAccount.balanceKobo - totalVaultBalancesKobo,
          isReconciled: custodyAccount.balanceKobo === totalVaultBalancesKobo,
        },
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/ledger/payouts/:payoutId/settle
 * Marks a pending external bank payout SETTLED and moves principal from SYS_SUSPENSE_NGN to SYS_SETTLEMENT_POOL_NGN.
 */
adminLedgerRouter.post(
  '/payouts/:payoutId/settle',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-payout-settle',
    60,
    'RATE_LIMIT_ADMIN_LEDGER_PAYOUT_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const externalReference =
        typeof req.body?.externalReference === 'string' ? req.body.externalReference.trim() : '';
      if (externalReference.length < 4) {
        throw new AppError(
          'External bank/NIP settlement reference (min 4 characters) is required.',
          400,
          'EXTERNAL_REFERENCE_REQUIRED'
        );
      }

      try {
        const result = await payoutStore.settlePayoutRequest(
          req.params.payoutId,
          { externalReference },
          req.adminActor || 'FINANCE'
        );
        await customerNotificationStore.dispatch({
          userId: result.payout.userId,
          category: NotificationCategory.WALLET,
          severity: NotificationSeverity.SUCCESS,
          title: 'External Bank Payout Settled',
          message: `Your payout of ${formatNairaFromKobo(result.payout.amountKobo)} to ${result.payout.destinationAccountName} (${result.payout.bankName}) has been settled. Bank ref: ${externalReference}.`,
          actionUrl: '/app/payouts',
          reference: result.payout.reference,
          email: {
            kind: 'receipt',
            amountKobo: result.payout.amountKobo,
            directionLabel: 'External Bank Payout Settled',
            counterparty: `${result.payout.destinationAccountName} · ${result.payout.bankName} (Ref: ${externalReference})`,
            idempotencyKey: `payout-settled:${result.payout.id}`,
          },
        });
        return res.json({
          success: true,
          message: `Payout ${result.payout.reference} settled (Ref: ${externalReference}).`,
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to settle payout.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'PAYOUT_NOT_FOUND');
        if (msg.includes('already')) throw new AppError(msg, 409, 'PAYOUT_ALREADY_PROCESSED');
        throw new AppError(msg, 400, 'PAYOUT_SETTLE_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/admin/ledger/payouts/:payoutId/reject
 * Rejects a pending external bank payout and refunds principal + fee back to the customer's NGN wallet.
 */
adminLedgerRouter.post(
  '/payouts/:payoutId/reject',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-payout-reject',
    60,
    'RATE_LIMIT_ADMIN_LEDGER_PAYOUT_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 5) {
        throw new AppError(
          'A rejection reason (min 5 characters) is required.',
          400,
          'REJECTION_REASON_REQUIRED'
        );
      }

      try {
        const result = await payoutStore.rejectPayoutRequest(
          req.params.payoutId,
          { reason },
          req.adminActor || 'FINANCE'
        );
        const refundedWallet = await ledgerStore.findCustomerWallet(result.payout.userId);
        const availableBalanceKobo = refundedWallet
          ? Math.max(0, refundedWallet.balanceKobo - refundedWallet.holdKobo)
          : undefined;
        await customerNotificationStore.dispatch({
          userId: result.payout.userId,
          category: NotificationCategory.WALLET,
          severity: NotificationSeverity.WARNING,
          title: 'External Bank Payout Refunded',
          message: `Your payout request ${result.payout.reference} for ${formatNairaFromKobo(result.payout.amountKobo)} could not be completed and was refunded to your NGN wallet. Reason: ${reason}.`,
          actionUrl: '/app/payouts',
          reference: result.payout.reference,
          email: {
            kind: 'alert',
            statusLabel: 'Payout Rejected & Refunded',
            availableBalanceKobo,
            idempotencyKey: `payout-rejected:${result.payout.id}`,
          },
        });
        return res.json({
          success: true,
          message: `Payout ${result.payout.reference} rejected and funds refunded to customer wallet.`,
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reject payout.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'PAYOUT_NOT_FOUND');
        if (msg.includes('already')) throw new AppError(msg, 409, 'PAYOUT_ALREADY_PROCESSED');
        throw new AppError(msg, 400, 'PAYOUT_REJECT_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/admin/ledger/bills
 * Lists utility bill payments and 1:1 reconciliation against SYS_BILL_SETTLEMENT_NGN.
 */
adminLedgerRouter.get(
  '/bills',
  ledgerReadAuthMiddleware,
  async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const summary = await billStore.getAdminBillsSummary();
    return res.json({
      success: true,
      data: summary,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/ledger/bills/:billId/refund
 * Refunds a utility bill payment back to the customer's NGN wallet via double-entry reversal.
 */
adminLedgerRouter.post(
  '/bills/:billId/refund',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-bill-refund',
    30,
    'RATE_LIMIT_ADMIN_LEDGER_REFUND_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      const result = await billStore.refundBillPayment(
        req.params.billId,
        reason,
        req.adminActor || 'FINANCE'
      );
      await customerNotificationStore.dispatch({
        userId: result.bill.userId,
        category: NotificationCategory.BILLS,
        severity: NotificationSeverity.INFO,
        title: 'Utility Bill Refunded',
        message: `${formatNairaFromKobo(result.bill.totalDebitKobo)} for ${result.bill.billerName} (${result.bill.reference}) has been refunded to your NGN wallet.`,
        actionUrl: '/app/bills',
        reference: result.bill.reference,
        email: {
          kind: 'receipt',
          amountKobo: result.bill.totalDebitKobo,
          directionLabel: 'Utility Bill Refund Credit',
          counterparty: `${result.bill.billerName} · ${reason}`,
          idempotencyKey: `bill-refund:${result.bill.id}`,
        },
      });
      return res.json({
        success: true,
        message: `Bill ${result.bill.reference} refunded to customer wallet.`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      if (error instanceof BillDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);

/**
 * GET /api/admin/ledger/investments
 * Returns Capital Markets portfolio summary and 1:1 reconciliation against SYS_INVESTMENT_CUSTODY_NGN.
 */
adminLedgerRouter.get(
  '/investments',
  ledgerReadAuthMiddleware,
  async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const summary = await investmentStore.getAdminInvestmentsSummary();
    return res.json({
      success: true,
      data: summary,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/ledger/investments/:positionId/distribute-yield
 * Posts a balanced coupon / yield payout from SYS_INVESTMENT_YIELD_EXPENSE_NGN to the investor's wallet.
 */
adminLedgerRouter.post(
  '/investments/:positionId/distribute-yield',
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    'ledger-yield-distribute',
    30,
    'RATE_LIMIT_ADMIN_LEDGER_YIELD_MAX'
  ),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const amountKobo = parseAmountToKobo(req.body || {}, 'yield distribution');
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';
      const result = await investmentStore.distributeYield(
        req.params.positionId,
        amountKobo,
        notes,
        req.adminActor || 'FINANCE'
      );
      await customerNotificationStore.dispatch({
        userId: result.position.userId,
        category: NotificationCategory.INVESTMENTS,
        severity: NotificationSeverity.SUCCESS,
        title: 'Investment Yield Credited',
        message: `Yield payout of ${formatNairaFromKobo(amountKobo)} from ${result.position.instrumentName} (${result.position.reference}) was credited to your NGN wallet.`,
        actionUrl: '/app/investments',
        reference: result.position.reference,
        email: {
          kind: 'receipt',
          amountKobo,
          directionLabel: 'Capital Markets Yield Credit',
          counterparty: `${result.position.instrumentName} · ${notes || 'Coupon Distribution'}`,
          idempotencyKey: `inv-yield:${result.event.id}`,
        },
      });
      return res.json({
        success: true,
        message: `Yield distributed on position ${result.position.reference}.`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      if (error instanceof InvestmentDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);
