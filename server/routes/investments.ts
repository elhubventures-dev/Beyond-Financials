/**
 * Beyond Financials - Customer Capital Markets & Investments API Routes (Step 7)
 * Route Prefix: /api/investments
 *
 * Security Controls:
 * - Authenticated customers only (`requireAuth`) + RBAC permission checks
 * - Strict resource ownership (`position.userId === req.user.id`) on position detail & redemptions
 * - Mandatory risk disclosure acknowledgment, KYC tier gates, and idempotency keys
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import {
  InvestmentDomainError,
  investmentStore,
  isCapitalMarketsExecutionEnabled,
} from '../services/investmentStore';
import { parseAmountToKobo } from './wallet';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';

export const investmentsRouter = Router();

const investmentSubscribeRateLimiter = createDistributedRateLimiter({
  scope: 'investments:subscribe',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  windowMsEnvVar: 'RATE_LIMIT_INVESTMENTS_SUBSCRIBE_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_INVESTMENTS_SUBSCRIBE_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'INVESTMENT_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many investment subscription requests. Please wait a few minutes before retrying.',
});

const investmentRedeemRateLimiter = createDistributedRateLimiter({
  scope: 'investments:redeem',
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  windowMsEnvVar: 'RATE_LIMIT_INVESTMENTS_REDEEM_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_INVESTMENTS_REDEEM_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'INVESTMENT_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many investment redemption requests. Please wait a few minutes before retrying.',
});

investmentsRouter.use(requireAuth);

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

function mapInvestmentError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof InvestmentDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : 'Unable to process investment request.';
  if (msg.toLowerCase().includes('insufficient')) {
    return new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
  }
  return new AppError(msg, 400, 'INVESTMENT_ERROR');
}

/**
 * GET /api/investments/overview
 */
investmentsRouter.get(
  '/overview',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await investmentStore.getCustomerOverview(req.user!.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);

/**
 * POST /api/investments/subscribe
 */
investmentsRouter.post(
  '/subscribe',
  requirePermission(Permission.TRANSACTION_INITIATE),
  investmentSubscribeRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isCapitalMarketsExecutionEnabled()) {
        throw new AppError(
          'Investment subscriptions are currently unavailable because external broker execution, settlement, and independent custody arrangements are not yet connected. Your NGN wallet was not debited.',
          503,
          'INVESTMENT_EXECUTION_UNAVAILABLE'
        );
      }

      const { instrumentCode, amountNgn, amountKobo, riskDisclosureAccepted } = req.body || {};
      const principalKobo = parseAmountToKobo({ amountNgn, amountKobo }, 'investment');

      const result = await investmentStore.subscribe(req.user!.id, {
        instrumentCode: String(instrumentCode || ''),
        principalKobo,
        riskDisclosureAccepted: Boolean(riskDisclosureAccepted),
        idempotencyKey: readIdempotencyKey(req),
      });

      if (!result.idempotentReplay) {
        const pos = result.position;
        await customerNotificationStore.dispatch({
          userId: req.user!.id,
          category: NotificationCategory.INVESTMENTS,
          severity: NotificationSeverity.SUCCESS,
          title: 'Investment Subscription Confirmed',
          message: `Subscribed ${formatNairaFromKobo(pos.principalKobo)} to ${pos.instrumentName} (${pos.reference}).`,
          actionUrl: '/app/investments',
          reference: pos.reference,
          email: {
            kind: 'receipt',
            amountKobo: pos.principalKobo,
            directionLabel: 'Capital Markets Subscription',
            counterparty: pos.instrumentName,
            idempotencyKey: `inv-sub:${pos.id}`,
          },
        });
      }

      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay
          ? 'Existing investment subscription returned (idempotent replay).'
          : `Subscribed to ${result.position.instrumentName}.`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);

/**
 * GET /api/investments/positions/:positionId
 */
investmentsRouter.get(
  '/positions/:positionId',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const position = await investmentStore.findPositionById(req.params.positionId);
      if (!position || position.userId !== req.user!.id) {
        throw new AppError('Investment position not found.', 404, 'POSITION_NOT_FOUND');
      }
      const events = await investmentStore.listPositionEvents(position.id);
      return res.json({
        success: true,
        data: { position, events },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);

/**
 * POST /api/investments/positions/:positionId/redeem
 */
investmentsRouter.post(
  '/positions/:positionId/redeem',
  requirePermission(Permission.TRANSACTION_INITIATE),
  investmentRedeemRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { confirmEarlyExit } = req.body || {};
      const result = await investmentStore.redeemPosition(req.user!.id, req.params.positionId, {
        confirmEarlyExit: Boolean(confirmEarlyExit),
        idempotencyKey: readIdempotencyKey(req),
      });

      if (!result.idempotentReplay) {
        const pos = result.position;
        const payoutKobo = pos.netPayoutKobo ?? pos.principalKobo;
        await customerNotificationStore.dispatch({
          userId: req.user!.id,
          category: NotificationCategory.INVESTMENTS,
          severity: NotificationSeverity.SUCCESS,
          title: 'Investment Position Redeemed',
          message: `Redeemed ${pos.instrumentName} (${pos.reference}). Net proceeds of ${formatNairaFromKobo(payoutKobo)} credited to your NGN wallet.`,
          actionUrl: '/app/investments',
          reference: pos.reference,
          email: {
            kind: 'receipt',
            amountKobo: payoutKobo,
            directionLabel: 'Capital Markets Redemption',
            counterparty: pos.instrumentName,
            idempotencyKey: `inv-redeem:${pos.id}`,
          },
        });
      }

      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay
          ? 'Existing redemption returned (idempotent replay).'
          : `${result.position.instrumentName} redeemed to your NGN wallet.`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);
