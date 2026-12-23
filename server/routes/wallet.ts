/**
 * Beyond Financials - Customer Wallet, P2P Transfer & Statement API Routes
 * Route Prefix: /api/wallet
 *
 * Security & Compliance Controls:
 * - Requires active authenticated session (`requireAuth`) + RBAC permissions
 * - Sender identity derived exclusively from authenticated session (`req.user.id`)
 * - Sliding-window rate limiting on account lookups (anti-enumeration) & P2P transfers
 * - Integer kobo arithmetic + server-side KYC Tier 1/2/3 limit enforcement
 * - Idempotency key support via `Idempotency-Key` header or request body
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import { EntryDirection } from '../types/ledger';
import { ledgerStore } from '../services/ledgerStore';
import { userStore } from '../services/userStore';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';
import { transactionAuthService } from '../services/transactionAuthService';

export const walletRouter = Router();

const ALLOWED_AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function buildRecipientAvatarUrl(accountNumber: string, avatarUpdatedAt?: string | null): string | null {
  if (!avatarUpdatedAt || !/^\d{10}$/.test(accountNumber)) return null;
  return `/api/wallet/recipient-avatar/${accountNumber}?v=${encodeURIComponent(avatarUpdatedAt)}`;
}

async function enrichBeneficiariesWithAvatars<
  T extends { accountNumber: string; bankName?: string }
>(beneficiaries: T[]): Promise<Array<T & { avatarUrl?: string | null }>> {
  if (!beneficiaries.length) return beneficiaries;

  const uniqueInternalNumbers = Array.from(
    new Set(
      beneficiaries
        .filter(
          (b) =>
            (!b.bankName || b.bankName.toLowerCase() === 'beyond financials') &&
            /^\d{10}$/.test(b.accountNumber)
        )
        .map((b) => b.accountNumber)
    )
  );

  const avatarMap = new Map<string, string | null>();
  await Promise.all(
    uniqueInternalNumbers.map(async (accountNumber) => {
      try {
        const account = await ledgerStore.findAccountByNumber(accountNumber);
        if (!account || account.isSystem || !account.userId) {
          avatarMap.set(accountNumber, null);
          return;
        }
        const recipientUser = await userStore.findById(account.userId);
        avatarMap.set(
          accountNumber,
          buildRecipientAvatarUrl(accountNumber, recipientUser?.avatarUpdatedAt)
        );
      } catch {
        avatarMap.set(accountNumber, null);
      }
    })
  );

  return beneficiaries.map((b) => ({
    ...b,
    avatarUrl: avatarMap.get(b.accountNumber) ?? null,
  }));
}

function walletRateLimiter(bucket: 'transfer' | 'lookup' | 'avatar', maxProd: number) {
  return createDistributedRateLimiter({
    scope: `wallet:${bucket}`,
    windowMs: 15 * 60 * 1000,
    maxRequests: maxProd,
    windowMsEnvVar: 'RATE_LIMIT_WALLET_WINDOW_MS',
    maxRequestsEnvVar:
      bucket === 'lookup'
        ? 'RATE_LIMIT_WALLET_LOOKUP_MAX'
        : bucket === 'avatar'
          ? 'RATE_LIMIT_WALLET_AVATAR_MAX'
          : 'RATE_LIMIT_WALLET_TRANSFER_MAX',
    keyGenerator: buildUserOrHashedIpSubject,
    errorCode: 'WALLET_RATE_LIMITED',
    failureMode: 'fail-closed',
    message: 'Too many wallet requests. Please wait a few minutes before retrying.',
  });
}

const walletProvisionRateLimiter = createDistributedRateLimiter({
  scope: 'wallet:provision',
  windowMs: 60 * 60 * 1000,
  maxRequests: 10,
  windowMsEnvVar: 'RATE_LIMIT_WALLET_PROVISION_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_WALLET_PROVISION_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'WALLET_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many wallet activation requests. Please wait before trying again.',
});

/**
 * Safely parses monetary amount from either exact integer `amountKobo` or decimal `amountNgn`
 * (max 2 decimal places) without floating-point drift.
 */
export function parseAmountToKobo(body: Record<string, unknown>, fieldName = 'amount'): number {
  if (body.amountKobo !== undefined && body.amountKobo !== null) {
    const raw = Number(body.amountKobo);
    if (!Number.isSafeInteger(raw) || raw <= 0) {
      throw new AppError(`${fieldName}Kobo must be a positive whole kobo integer.`, 400, 'INVALID_AMOUNT');
    }
    return raw;
  }

  if (body.amountNgn !== undefined && body.amountNgn !== null) {
    const str = String(body.amountNgn).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(str)) {
      throw new AppError(
        `${fieldName}Ngn must be a positive number with up to 2 decimal places.`,
        400,
        'INVALID_AMOUNT'
      );
    }
    const [nairaPart, koboPart = ''] = str.split('.');
    const kobo = Number(nairaPart) * 100 + Number(koboPart.padEnd(2, '0'));
    if (!Number.isSafeInteger(kobo) || kobo <= 0) {
      throw new AppError('Amount must be greater than ₦0.00.', 400, 'INVALID_AMOUNT');
    }
    return kobo;
  }

  throw new AppError('Transfer amount is required.', 400, 'INVALID_AMOUNT');
}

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

// All customer wallet routes require authentication
walletRouter.use(requireAuth);

/**
 * GET /api/wallet/overview
 * Returns KYC wallet eligibility, NGN wallet balance, daily tier usage, recent statement, and beneficiaries.
 */
walletRouter.get(
  '/overview',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await ledgerStore.getWalletOverview(req.user!.id);
      const enrichedBeneficiaries = await enrichBeneficiariesWithAvatars(overview.beneficiaries);
      return res.json({
        success: true,
        data: {
          ...overview,
          beneficiaries: enrichedBeneficiaries,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/wallet/provision
 * Activates the authenticated customer's NGN ledger wallet (requires KYC >= TIER_1).
 */
walletRouter.post(
  '/provision',
  requirePermission(Permission.TRANSACTION_INITIATE),
  walletProvisionRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      try {
        const wallet = await ledgerStore.provisionCustomerWallet(req.user!.id);
        const overview = await ledgerStore.getWalletOverview(req.user!.id);
        await customerNotificationStore.dispatch({
          userId: req.user!.id,
          category: NotificationCategory.WALLET,
          severity: NotificationSeverity.SUCCESS,
          title: 'NGN Wallet Activated',
          message: `Your Beyond Financials NGN wallet (${wallet.accountNumber}) is active and ready for ledger transfers and monthly statements.`,
          actionUrl: '/app/wallet',
          reference: wallet.accountNumber,
        });
        return res.status(201).json({
          success: true,
          message: 'Your Beyond Financials NGN wallet is now active.',
          data: { wallet, overview },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to activate wallet.';
        if (msg.includes('Tier 1 KYC')) {
          throw new AppError(msg, 403, 'KYC_TIER_REQUIRED');
        }
        throw new AppError(msg, 400, 'WALLET_PROVISION_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/wallet/lookup/:accountNumber
 * Resolves a 10-digit Beyond Financials internal wallet account name for recipient confirmation.
 * Returns only non-sensitive display name & status (never email, phone, or balance).
 */
walletRouter.get(
  '/lookup/:accountNumber',
  requirePermission(Permission.TRANSACTION_INITIATE),
  walletRateLimiter('lookup', 30),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const cleaned = String(req.params.accountNumber || '').replace(/\D/g, '');
      if (!/^\d{10}$/.test(cleaned)) {
        throw new AppError('Account number must be exactly 10 digits.', 400, 'INVALID_ACCOUNT_NUMBER');
      }

      const account = await ledgerStore.findAccountByNumber(cleaned);
      if (!account || account.isSystem || !account.userId) {
        throw new AppError('No Beyond Financials wallet found for that account number.', 404, 'ACCOUNT_NOT_FOUND');
      }

      if (account.userId === req.user!.id) {
        throw new AppError('You cannot look up your own account as a transfer recipient.', 400, 'SELF_TRANSFER_DISALLOWED');
      }

      const recipientUser = await userStore.findById(account.userId);
      const accountName = recipientUser
        ? `${recipientUser.firstName} ${recipientUser.lastName}`
        : account.label;
      const avatarUrl = buildRecipientAvatarUrl(
        account.accountNumber,
        recipientUser?.avatarUpdatedAt
      );

      return res.json({
        success: true,
        data: {
          accountNumber: account.accountNumber,
          accountName,
          bankName: 'Beyond Financials',
          active: account.status === 'ACTIVE',
          avatarUrl,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/wallet/recipient-avatar/:accountNumber
 * Serves an internal Beyond Financials recipient's profile picture when set.
 * Protected by customer authentication, permission check, rate limiting, and strict MIME validation.
 */
walletRouter.get(
  '/recipient-avatar/:accountNumber',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  walletRateLimiter('avatar', 120),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawAccount = String(req.params.accountNumber || '');
      if (!/^\d{10}$/.test(rawAccount)) {
        res.status(400).end();
        return;
      }

      const account = await ledgerStore.findAccountByNumber(rawAccount);
      if (!account || account.isSystem || !account.userId) {
        res.status(404).end();
        return;
      }

      const avatar = await userStore.getAvatar(account.userId);
      if (!avatar || !ALLOWED_AVATAR_MIME_TYPES.has(avatar.mimeType)) {
        res.status(404).end();
        return;
      }

      res.setHeader('Content-Type', avatar.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.status(200).send(avatar.data);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/wallet/transfer
 * Executes an atomic double-entry internal P2P transfer between Beyond Financials wallets.
 */
walletRouter.post(
  '/transfer',
  requirePermission(Permission.TRANSACTION_INITIATE),
  walletRateLimiter('transfer', 20),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const recipientAccountNumber =
        typeof body.recipientAccountNumber === 'string'
          ? body.recipientAccountNumber.replace(/\D/g, '')
          : '';
      if (!/^\d{10}$/.test(recipientAccountNumber)) {
        throw new AppError(
          'Recipient account number must be a valid 10-digit Beyond Financials account number.',
          400,
          'INVALID_ACCOUNT_NUMBER'
        );
      }

      const amountKobo = parseAmountToKobo(body, 'amount');
      const narration =
        typeof body.narration === 'string' && body.narration.trim()
          ? body.narration.trim().slice(0, 140)
          : 'Beyond Financials Transfer';
      const idempotencyKey = readIdempotencyKey(req);
      const saveBeneficiary = Boolean(body.saveBeneficiary);
      const beneficiaryNickname =
        typeof body.beneficiaryNickname === 'string' ? body.beneficiaryNickname.trim() : undefined;

      // Final step server-side authorization: Biometric step-up token or 6-digit passcode
      await transactionAuthService.enforceTransferAuthorization(req, {
        action: 'INTERNAL_TRANSFER',
      });

      try {
        const result = await ledgerStore.transferP2P(req.user!.id, {
          recipientAccountNumber,
          amountKobo,
          narration,
          idempotencyKey,
          saveBeneficiary,
          beneficiaryNickname,
        });

        const rawOverview = await ledgerStore.getWalletOverview(req.user!.id);
        const overview = {
          ...rawOverview,
          beneficiaries: await enrichBeneficiariesWithAvatars(rawOverview.beneficiaries),
        };

        if (!result.idempotentReplay) {
          const formatted = formatNairaFromKobo(amountKobo);
          await customerNotificationStore.dispatch({
            userId: req.user!.id,
            category: NotificationCategory.WALLET,
            severity: NotificationSeverity.SUCCESS,
            title: 'Transfer Sent',
            message: `You sent ${formatted} to ${result.recipientAccountName} (${result.recipientAccountNumber}).`,
            actionUrl: '/app/statements',
            reference: result.transaction.reference,
            email: {
              kind: 'receipt',
              amountKobo,
              availableBalanceKobo: overview.availableBalanceKobo,
              directionLabel: 'Wallet Debit (P2P Transfer)',
              counterparty: `${result.recipientAccountName} (${result.recipientAccountNumber})`,
              idempotencyKey: `p2p-debit:${result.transaction.id}`,
            },
          });

          const recipientAccount = await ledgerStore.findAccountByNumber(result.recipientAccountNumber);
          if (recipientAccount?.userId) {
            const senderName = `${req.user!.firstName} ${req.user!.lastName}`;
            await customerNotificationStore.dispatch({
              userId: recipientAccount.userId,
              category: NotificationCategory.WALLET,
              severity: NotificationSeverity.SUCCESS,
              title: 'Transfer Received',
              message: `You received ${formatted} from ${senderName}. Narration: ${narration}.`,
              actionUrl: '/app/wallet',
              reference: result.transaction.reference,
              email: {
                kind: 'receipt',
                amountKobo,
                availableBalanceKobo: Math.max(0, recipientAccount.balanceKobo - recipientAccount.holdKobo),
                directionLabel: 'Wallet Credit (P2P Transfer)',
                counterparty: senderName,
                idempotencyKey: `p2p-credit:${result.transaction.id}`,
              },
            });
          }
        }

        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay
            ? 'Transfer already processed for this idempotency key.'
            : `Transfer to ${result.recipientAccountName} posted successfully.`,
          data: {
            transaction: result.transaction,
            idempotentReplay: result.idempotentReplay,
            recipient: {
              accountNumber: result.recipientAccountNumber,
              accountName: result.recipientAccountName,
            },
            overview,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to complete transfer.';
        if (msg.includes('Insufficient available balance')) {
          throw new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
        }
        if (msg.includes('exceeds your') || msg.includes('maximum balance limit')) {
          throw new AppError(msg, 422, 'KYC_LIMIT_EXCEEDED');
        }
        if (msg.includes('not found')) {
          throw new AppError(msg, 404, 'ACCOUNT_NOT_FOUND');
        }
        if (msg.includes('frozen') || msg.includes('restricted')) {
          throw new AppError(msg, 403, 'ACCOUNT_RESTRICTED');
        }
        throw new AppError(msg, 400, 'TRANSFER_FAILED');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/wallet/transactions
 * Returns the authenticated customer's immutable ledger statement entries.
 */
walletRouter.get(
  '/transactions',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
      const rawDir =
        typeof req.query.direction === 'string' ? req.query.direction.trim().toUpperCase() : 'ALL';
      const direction: EntryDirection | 'ALL' =
        rawDir === EntryDirection.DEBIT || rawDir === EntryDirection.CREDIT ? rawDir : 'ALL';

      const entries = await ledgerStore.listCustomerStatement(req.user!.id, { limit, direction });
      return res.json({
        success: true,
        data: { entries },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/wallet/beneficiaries
 */
walletRouter.get(
  '/beneficiaries',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const beneficiaries = await enrichBeneficiariesWithAvatars(
        await ledgerStore.listBeneficiaries(req.user!.id)
      );
      return res.json({
        success: true,
        data: { beneficiaries },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * DELETE /api/wallet/beneficiaries/:id
 */
walletRouter.delete(
  '/beneficiaries/:id',
  requirePermission(Permission.TRANSACTION_INITIATE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deleted = await ledgerStore.deleteBeneficiary(req.user!.id, req.params.id);
      if (!deleted) {
        throw new AppError('Beneficiary not found.', 404, 'BENEFICIARY_NOT_FOUND');
      }
      return res.json({
        success: true,
        message: 'Saved beneficiary removed.',
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);
