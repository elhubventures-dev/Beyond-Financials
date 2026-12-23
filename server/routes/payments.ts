/**
 * Beyond Financials - External Payment Rails, Payout Requests & Signed Webhook Routes
 *
 * Mounts:
 * - `/api/payments/*`: Authenticated customer rail status, funding initialization, and bank payout queue.
 * - `/api/webhooks/payments/:provider`: Public webhook endpoint verified with raw-body HMAC-SHA512.
 */

import crypto from 'crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import { parseAmountToKobo } from './wallet';
import { ledgerStore } from '../services/ledgerStore';
import { payoutStore } from '../services/payoutStore';
import {
  getPaymentRailStatus,
  initializeExternalFundingCheckout,
  verifyWebhookSignature,
} from '../services/paymentProvider';
import { CryptoService } from '../services/cryptoService';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';
import { transactionAuthService } from '../services/transactionAuthService';

export const paymentsRouter = Router();
export const paymentWebhookRouter = Router();

const payoutRateLimiter = createDistributedRateLimiter({
  scope: 'payments:payout',
  windowMs: 15 * 60 * 1000,
  maxRequests: 12,
  windowMsEnvVar: 'RATE_LIMIT_PAYOUT_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_PAYOUT_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'PAYOUT_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many payout requests. Please wait a few minutes before submitting another request.',
});

const fundingInitRateLimiter = createDistributedRateLimiter({
  scope: 'payments:funding-init',
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  windowMsEnvVar: 'RATE_LIMIT_FUNDING_INIT_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_FUNDING_INIT_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'FUNDING_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many funding initialization requests. Please wait a few minutes before trying again.',
});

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

// =====================================================================
// AUTHENTICATED CUSTOMER PAYMENT RAIL & PAYOUT ROUTES (/api/payments/*)
// =====================================================================
paymentsRouter.use(requireAuth);

/**
 * GET /api/payments/rail-status
 */
paymentsRouter.get(
  '/rail-status',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  (_req: Request, res: Response) => {
    return res.json({
      success: true,
      data: getPaymentRailStatus(),
      timestamp: new Date().toISOString(),
    });
  }
);

/**
 * POST /api/payments/funding/initialize
 * Initializes an external NGN checkout funding session when a payment partner is configured.
 */
paymentsRouter.post(
  '/funding/initialize',
  requirePermission(Permission.TRANSACTION_INITIATE),
  fundingInitRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const amountKobo = parseAmountToKobo(req.body || {}, 'amount');
      const wallet = await ledgerStore.findCustomerWallet(req.user!.id);
      if (!wallet) {
        throw new AppError(
          'Activate your NGN wallet before initiating external funding.',
          400,
          'WALLET_REQUIRED'
        );
      }

      const status = getPaymentRailStatus();
      if (!status.externalFundingEnabled) {
        throw new AppError(
          'External checkout funding is not enabled yet. External partner settlement rails are currently in pre-launch configuration.',
          503,
          'PROVIDER_NOT_CONFIGURED'
        );
      }

      const reference = `BF-FND-${Date.now()}-${CryptoService.generateId('rx', 4).slice(3).toUpperCase()}`;
      const session = await initializeExternalFundingCheckout({
        email: req.user!.email,
        amountKobo,
        reference,
        userId: req.user!.id,
        walletAccountNumber: wallet.accountNumber,
      });

      return res.status(201).json({
        success: true,
        message: 'External funding checkout session initialized.',
        data: session,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/payments/payouts
 */
paymentsRouter.get(
  '/payouts',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;
      const payouts = await payoutStore.listCustomerPayouts(req.user!.id, limit);
      return res.json({
        success: true,
        data: { payouts },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/payments/payouts
 * Queues a verified external Nigerian bank payout request (places principal in SYS_SUSPENSE_NGN).
 */
paymentsRouter.post(
  '/payouts',
  requirePermission(Permission.TRANSACTION_INITIATE),
  payoutRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const bankCode = typeof body.bankCode === 'string' ? body.bankCode.trim() : '';
      const destinationAccountNumber =
        typeof body.destinationAccountNumber === 'string'
          ? body.destinationAccountNumber.replace(/\D/g, '')
          : '';
      const destinationAccountName =
        typeof body.destinationAccountName === 'string' ? body.destinationAccountName.trim() : '';
      const amountKobo = parseAmountToKobo(body, 'amount');
      const narration = typeof body.narration === 'string' ? body.narration.trim() : undefined;
      const idempotencyKey = readIdempotencyKey(req);

      // Final step server-side authorization: Biometric step-up token or 6-digit passcode
      await transactionAuthService.enforceTransferAuthorization(req, {
        action: 'EXTERNAL_PAYOUT',
      });

      try {
        const result = await payoutStore.createPayoutRequest(req.user!.id, {
          bankCode,
          destinationAccountNumber,
          destinationAccountName,
          amountKobo,
          narration,
          idempotencyKey,
        });
        const overview = await ledgerStore.getWalletOverview(req.user!.id);

        if (!result.idempotentReplay) {
          await customerNotificationStore.dispatch({
            userId: req.user!.id,
            category: NotificationCategory.WALLET,
            severity: NotificationSeverity.INFO,
            title: 'External Bank Payout Queued',
            message: `Your payout of ${formatNairaFromKobo(result.payout.amountKobo)} to ${result.payout.destinationAccountName} (${result.payout.bankName}) is queued for Treasury settlement.`,
            actionUrl: '/app/payouts',
            reference: result.payout.reference,
            email: {
              kind: 'receipt',
              amountKobo: result.payout.amountKobo,
              availableBalanceKobo: overview.availableBalanceKobo,
              directionLabel: 'External Bank Payout (Queued)',
              counterparty: `${result.payout.destinationAccountName} · ${result.payout.bankName}`,
              idempotencyKey: `payout-queued:${result.payout.id}`,
            },
          });
        }

        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay
            ? 'External payout request already queued for this idempotency key.'
            : `External bank payout queued for Treasury settlement (${result.payout.reference}).`,
          data: {
            payout: result.payout,
            idempotentReplay: result.idempotentReplay,
            overview,
          },
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to queue payout request.';
        if (msg.includes('Insufficient available balance')) {
          throw new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
        }
        if (msg.includes('exceeds your')) {
          throw new AppError(msg, 422, 'KYC_LIMIT_EXCEEDED');
        }
        if (msg.includes('restricted') || msg.includes('Tier 1 KYC')) {
          throw new AppError(msg, 403, 'ACCOUNT_RESTRICTED');
        }
        throw new AppError(msg, 400, 'PAYOUT_REQUEST_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

// =====================================================================
// SIGNED PAYMENT PROVIDER WEBHOOK INGESTION (/api/webhooks/payments/:provider)
// =====================================================================
paymentWebhookRouter.post('/:provider', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const provider = String(req.params.provider || '').trim().toLowerCase();
    if (provider !== 'paystack' && provider !== 'beyond') {
      throw new AppError('Unsupported payment webhook provider.', 400, 'UNSUPPORTED_PROVIDER');
    }

    const rawBody: Buffer = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');

    const signatureHeader =
      (typeof req.headers['x-paystack-signature'] === 'string'
        ? req.headers['x-paystack-signature']
        : undefined) ||
      (typeof req.headers['x-beyond-signature'] === 'string'
        ? req.headers['x-beyond-signature']
        : undefined);

    const verification = verifyWebhookSignature(rawBody, signatureHeader);
    if (!verification.valid) {
      if (verification.reason === 'WEBHOOK_SECRET_UNCONFIGURED') {
        throw new AppError(
          'Payment webhook verification secret is not configured on the server.',
          503,
          'WEBHOOK_UNCONFIGURED'
        );
      }
      throw new AppError(
        'Invalid webhook cryptographic signature.',
        401,
        'INVALID_WEBHOOK_SIGNATURE'
      );
    }

    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new AppError('Webhook body must be valid JSON.', 400, 'INVALID_WEBHOOK_JSON');
    }

    const eventType = typeof parsed.event === 'string' ? parsed.event.trim() : '';
    const dataObj = parsed.data && typeof parsed.data === 'object' ? parsed.data : {};
    const providerEventId = String(
      parsed.id || dataObj.id || dataObj.reference || ''
    ).trim();

    if (!eventType || !providerEventId) {
      throw new AppError(
        'Webhook payload must include event type and unique event/reference identifier.',
        400,
        'INVALID_WEBHOOK_PAYLOAD'
      );
    }

    const rawBodyHash = crypto.createHash('sha256').update(rawBody).digest('hex');
    const amountKobo =
      typeof dataObj.amount === 'number' && Number.isSafeInteger(dataObj.amount) && dataObj.amount > 0
        ? dataObj.amount
        : undefined;
    const targetWalletAccountNumber =
      typeof dataObj.metadata?.walletAccountNumber === 'string'
        ? dataObj.metadata.walletAccountNumber.replace(/\D/g, '')
        : typeof dataObj.accountNumber === 'string'
          ? dataObj.accountNumber.replace(/\D/g, '')
          : undefined;
    const targetEmail =
      typeof dataObj.customer?.email === 'string'
        ? dataObj.customer.email.trim().toLowerCase()
        : undefined;
    const externalReference =
      typeof dataObj.reference === 'string' ? dataObj.reference.trim() : providerEventId;

    const result = await payoutStore.processVerifiedFundingWebhook({
      provider,
      providerEventId,
      eventType,
      rawBodyHash,
      targetWalletAccountNumber,
      targetEmail,
      amountKobo,
      externalReference,
    });

    if (
      !result.duplicate &&
      result.event.status === 'PROCESSED' &&
      result.event.targetUserId &&
      result.event.amountKobo &&
      result.creditedTransactionId
    ) {
      await customerNotificationStore.dispatch({
        userId: result.event.targetUserId,
        category: NotificationCategory.WALLET,
        severity: NotificationSeverity.SUCCESS,
        title: 'Wallet Funding Credited',
        message: `Your NGN wallet was credited with ${formatNairaFromKobo(result.event.amountKobo)} via ${provider.toUpperCase()} (${externalReference}).`,
        actionUrl: '/app/statements',
        reference: externalReference,
        email: {
          kind: 'receipt',
          amountKobo: result.event.amountKobo,
          directionLabel: 'Wallet Credit (Funding)',
          counterparty: `${provider.toUpperCase()} · ${externalReference}`,
          idempotencyKey: `wh-credit:${result.creditedTransactionId}`,
        },
      });
    }

    return res.status(200).json({
      success: true,
      message: result.duplicate
        ? 'Webhook event already processed (replay ignored).'
        : `Webhook event recorded (${result.event.status}).`,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});
