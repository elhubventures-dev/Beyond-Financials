/**
 * Beyond Financials - Disciplined Savings Vaults API Routes
 * Route Prefix: /api/savings
 *
 * Security & Accounting Controls:
 * - Authenticated customers only (`requireAuth`) + RBAC permissions
 * - Vault ownership verified on every operation (`vault.userId === req.user.id`)
 * - All movements post balanced double-entry journals via `ledgerStore`
 * - Exact integer kobo parsing + idempotency key support
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import { SavingsVaultType } from '../types/savingsPayments';
import { savingsStore } from '../services/savingsStore';
import { parseAmountToKobo } from './wallet';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';

export const savingsRouter = Router();

const savingsVaultCreateRateLimiter = createDistributedRateLimiter({
  scope: 'savings:vault-create',
  windowMs: 60 * 60 * 1000,
  maxRequests: 10,
  windowMsEnvVar: 'RATE_LIMIT_SAVINGS_CREATE_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_SAVINGS_CREATE_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'SAVINGS_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many savings vault creation requests. Please wait before creating another vault.',
});

const savingsDepositRateLimiter = createDistributedRateLimiter({
  scope: 'savings:deposit',
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  windowMsEnvVar: 'RATE_LIMIT_SAVINGS_DEPOSIT_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_SAVINGS_DEPOSIT_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'SAVINGS_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many savings deposit requests. Please wait a few minutes before retrying.',
});

const savingsWithdrawRateLimiter = createDistributedRateLimiter({
  scope: 'savings:withdraw',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  windowMsEnvVar: 'RATE_LIMIT_SAVINGS_WITHDRAW_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_SAVINGS_WITHDRAW_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'SAVINGS_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many savings withdrawal requests. Please wait a few minutes before retrying.',
});

const savingsVaultCloseRateLimiter = createDistributedRateLimiter({
  scope: 'savings:vault-close',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  windowMsEnvVar: 'RATE_LIMIT_SAVINGS_CLOSE_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_SAVINGS_CLOSE_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'SAVINGS_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many vault closure requests. Please wait a few minutes before retrying.',
});

savingsRouter.use(requireAuth);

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

/**
 * GET /api/savings/overview
 */
savingsRouter.get(
  '/overview',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await savingsStore.getSavingsOverview(req.user!.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/savings/vaults
 * Creates a new FLEXIBLE or LOCKED NGN savings vault.
 */
savingsRouter.post(
  '/vaults',
  requirePermission(Permission.TRANSACTION_INITIATE),
  savingsVaultCreateRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const category = typeof body.category === 'string' ? body.category.trim() : 'General';
      const rawType = typeof body.vaultType === 'string' ? body.vaultType.trim().toUpperCase() : 'FLEXIBLE';
      const vaultType =
        rawType === SavingsVaultType.LOCKED ? SavingsVaultType.LOCKED : SavingsVaultType.FLEXIBLE;

      let targetKobo: number | null = null;
      if (
        (body.targetKobo !== undefined && body.targetKobo !== null && body.targetKobo !== '') ||
        (body.targetNgn !== undefined && body.targetNgn !== null && String(body.targetNgn).trim() !== '')
      ) {
        targetKobo = parseAmountToKobo(
          { amountKobo: body.targetKobo, amountNgn: body.targetNgn },
          'target'
        );
      }

      const lockUntil = typeof body.lockUntil === 'string' && body.lockUntil.trim()
        ? body.lockUntil.trim()
        : null;

      try {
        const vault = await savingsStore.createVault(req.user!.id, {
          name,
          category,
          vaultType,
          targetKobo,
          lockUntil,
        });
        const overview = await savingsStore.getSavingsOverview(req.user!.id);
        return res.status(201).json({
          success: true,
          message: `Savings vault "${vault.name}" created.`,
          data: { vault, overview },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to create savings vault.';
        throw new AppError(msg, 400, 'VAULT_CREATE_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/savings/vaults/:vaultId/deposit
 * Moves funds from customer NGN wallet into the specified savings vault.
 */
savingsRouter.post(
  '/vaults/:vaultId/deposit',
  requirePermission(Permission.TRANSACTION_INITIATE),
  savingsDepositRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { vaultId } = req.params;
      const body = req.body || {};
      const amountKobo = parseAmountToKobo(body, 'amount');
      const narration = typeof body.narration === 'string' ? body.narration.trim() : undefined;
      const idempotencyKey = readIdempotencyKey(req);

      try {
        const result = await savingsStore.depositToVault(req.user!.id, vaultId, {
          amountKobo,
          narration,
          idempotencyKey,
        });
        const overview = await savingsStore.getSavingsOverview(req.user!.id);
        if (!result.journal.idempotentReplay) {
          await customerNotificationStore.dispatch({
            userId: req.user!.id,
            category: NotificationCategory.SAVINGS,
            severity: NotificationSeverity.SUCCESS,
            title: 'Savings Vault Funded',
            message: `Moved ${formatNairaFromKobo(amountKobo)} into "${result.vault.name}".`,
            actionUrl: '/app/savings',
            reference: result.journal.transaction.reference,
            email: {
              kind: 'receipt',
              amountKobo,
              directionLabel: 'Wallet Debit (Savings Vault Deposit)',
              counterparty: result.vault.name,
              idempotencyKey: `savings-dep:${result.journal.transaction.id}`,
            },
          });
        }
        return res.status(result.journal.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.journal.idempotentReplay
            ? 'Vault deposit already processed for this idempotency key.'
            : `Funded "${result.vault.name}" successfully.`,
          data: {
            vault: result.vault,
            transaction: result.journal.transaction,
            idempotentReplay: result.journal.idempotentReplay,
            overview,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to deposit into savings vault.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'VAULT_NOT_FOUND');
        if (msg.includes('Insufficient available balance')) {
          throw new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
        }
        throw new AppError(msg, 400, 'VAULT_DEPOSIT_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/savings/vaults/:vaultId/withdraw
 * Withdraws funds from the specified savings vault back to customer NGN wallet.
 */
savingsRouter.post(
  '/vaults/:vaultId/withdraw',
  requirePermission(Permission.TRANSACTION_INITIATE),
  savingsWithdrawRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { vaultId } = req.params;
      const body = req.body || {};
      const amountKobo = parseAmountToKobo(body, 'amount');
      const narration = typeof body.narration === 'string' ? body.narration.trim() : undefined;
      const confirmEarlyBreak = Boolean(body.confirmEarlyBreak);
      const idempotencyKey = readIdempotencyKey(req);

      try {
        const result = await savingsStore.withdrawFromVault(req.user!.id, vaultId, {
          amountKobo,
          narration,
          confirmEarlyBreak,
          idempotencyKey,
        });
        const overview = await savingsStore.getSavingsOverview(req.user!.id);
        if (!result.journal.idempotentReplay) {
          const netCreditKobo = Math.max(0, amountKobo - result.penaltyKobo);
          await customerNotificationStore.dispatch({
            userId: req.user!.id,
            category: NotificationCategory.SAVINGS,
            severity: result.penaltyKobo > 0 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
            title: 'Savings Withdrawal Posted',
            message:
              result.penaltyKobo > 0
                ? `Withdrew ${formatNairaFromKobo(amountKobo)} from "${result.vault.name}" (early-break fee ${formatNairaFromKobo(result.penaltyKobo)} applied).`
                : `Withdrew ${formatNairaFromKobo(amountKobo)} from "${result.vault.name}" to your NGN wallet.`,
            actionUrl: '/app/savings',
            reference: result.journal.transaction.reference,
            email: {
              kind: 'receipt',
              amountKobo: netCreditKobo,
              directionLabel: 'Wallet Credit (Savings Vault Withdrawal)',
              counterparty: result.vault.name,
              idempotencyKey: `savings-wd:${result.journal.transaction.id}`,
            },
          });
        }
        return res.status(result.journal.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.journal.idempotentReplay
            ? 'Vault withdrawal already processed for this idempotency key.'
            : result.penaltyKobo > 0
              ? `Withdrew from "${result.vault.name}" with early-break fee applied.`
              : `Withdrew from "${result.vault.name}" to your NGN wallet.`,
          data: {
            vault: result.vault,
            transaction: result.journal.transaction,
            penaltyKobo: result.penaltyKobo,
            idempotentReplay: result.journal.idempotentReplay,
            overview,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to withdraw from savings vault.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'VAULT_NOT_FOUND');
        if (msg.includes('Insufficient balance')) {
          throw new AppError(msg, 422, 'INSUFFICIENT_VAULT_FUNDS');
        }
        if (msg.includes('Confirm early withdrawal')) {
          throw new AppError(msg, 409, 'EARLY_BREAK_CONFIRMATION_REQUIRED');
        }
        if (msg.includes('maximum balance limit')) {
          throw new AppError(msg, 422, 'KYC_LIMIT_EXCEEDED');
        }
        throw new AppError(msg, 400, 'VAULT_WITHDRAW_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/savings/vaults/:vaultId/close
 * Closes an empty (₦0.00) savings vault.
 */
savingsRouter.post(
  '/vaults/:vaultId/close',
  requirePermission(Permission.TRANSACTION_INITIATE),
  savingsVaultCloseRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      try {
        const vault = await savingsStore.closeVault(req.user!.id, req.params.vaultId);
        const overview = await savingsStore.getSavingsOverview(req.user!.id);
        return res.json({
          success: true,
          message: `Savings vault "${vault.name}" closed.`,
          data: { vault, overview },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to close savings vault.';
        if (msg.includes('not found')) throw new AppError(msg, 404, 'VAULT_NOT_FOUND');
        throw new AppError(msg, 400, 'VAULT_CLOSE_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);
