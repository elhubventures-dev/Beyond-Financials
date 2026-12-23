/**
 * Beyond Financials - Customer Everyday Utility Bills & Payments API Routes (Step 6)
 * Route Prefix: /api/bills
 *
 * Security Controls:
 * - Authenticated customers only (`requireAuth`) + RBAC permission checks
 * - Strict resource ownership (`bill.userId === req.user.id`) on receipts & saved billers
 * - Server-authoritative bundle prices, convenience fees, KYC limits, and idempotency keys
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import { BillDomainError, billStore } from '../services/billStore';
import { parseAmountToKobo } from './wallet';
import {
  customerNotificationStore,
  formatNairaFromKobo,
} from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';

export const billsRouter = Router();

const billPayRateLimiter = createDistributedRateLimiter({
  scope: 'bills:pay',
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  windowMsEnvVar: 'RATE_LIMIT_BILLS_PAY_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_BILLS_PAY_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'BILL_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many bill payment requests. Please wait a few minutes before trying again.',
});

billsRouter.use(requireAuth);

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

function mapBillError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof BillDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : 'Unable to process utility bill request.';
  if (msg.toLowerCase().includes('insufficient')) {
    return new AppError(msg, 422, 'INSUFFICIENT_FUNDS');
  }
  return new AppError(msg, 400, 'BILL_PAYMENT_ERROR');
}

/**
 * GET /api/bills/overview
 */
billsRouter.get(
  '/overview',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await billStore.getCustomerOverview(req.user!.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);

/**
 * POST /api/bills/pay
 */
billsRouter.post(
  '/pay',
  requirePermission(Permission.TRANSACTION_INITIATE),
  billPayRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        billerCode,
        customerIdentifier,
        planCode,
        amountNgn,
        amountKobo,
        saveAsNickname,
      } = req.body || {};

      let parsedAmountKobo: number | undefined;
      if (amountKobo !== undefined || (amountNgn !== undefined && String(amountNgn).trim() !== '')) {
        parsedAmountKobo = parseAmountToKobo({ amountNgn, amountKobo }, 'bill');
      }

      const result = await billStore.payBill(req.user!.id, {
        billerCode: String(billerCode || ''),
        customerIdentifier: String(customerIdentifier || ''),
        planCode: typeof planCode === 'string' ? planCode : undefined,
        amountKobo: parsedAmountKobo,
        saveAsNickname: typeof saveAsNickname === 'string' ? saveAsNickname : undefined,
        idempotencyKey: readIdempotencyKey(req),
      });

      if (!result.idempotentReplay) {
        const b = result.bill;
        await customerNotificationStore.dispatch({
          userId: req.user!.id,
          category: NotificationCategory.BILLS,
          severity: NotificationSeverity.SUCCESS,
          title: `${b.billerName} Payment Completed`,
          message: b.fulfillmentToken
            ? `Paid ${formatNairaFromKobo(b.totalDebitKobo)} for meter ${b.customerIdentifier}. Prepaid token: ${b.fulfillmentToken}.`
            : `Paid ${formatNairaFromKobo(b.totalDebitKobo)} for ${b.billerName} (${b.customerIdentifier}).`,
          actionUrl: '/app/bills',
          reference: b.reference,
          email: {
            kind: 'receipt',
            amountKobo: b.totalDebitKobo,
            directionLabel: `Utility Bill (${b.category})`,
            counterparty: `${b.billerName} · ${b.customerIdentifier}`,
            token: b.fulfillmentToken || undefined,
            idempotencyKey: `bill-pay:${b.id}`,
          },
        });
      }

      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay
          ? 'Existing utility bill payment returned (idempotent replay).'
          : `${result.bill.billerName} payment completed.`,
        data: result,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);

/**
 * GET /api/bills/:billId/receipt
 */
billsRouter.get(
  '/:billId/receipt',
  requirePermission(Permission.TRANSACTION_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const bill = await billStore.findBillById(req.params.billId);
      if (!bill || bill.userId !== req.user!.id) {
        throw new AppError('Utility bill receipt not found.', 404, 'BILL_NOT_FOUND');
      }

      return res.json({
        success: true,
        data: bill,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);

/**
 * POST /api/bills/saved
 */
billsRouter.post(
  '/saved',
  requirePermission(Permission.TRANSACTION_INITIATE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { billerCode, customerIdentifier, nickname } = req.body || {};
      const saved = await billStore.saveBiller(req.user!.id, {
        billerCode: String(billerCode || ''),
        customerIdentifier: String(customerIdentifier || ''),
        nickname: String(nickname || ''),
      });
      return res.status(201).json({
        success: true,
        message: 'Biller saved for quick repeat payments.',
        data: saved,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);

/**
 * DELETE /api/bills/saved/:savedId
 */
billsRouter.delete(
  '/saved/:savedId',
  requirePermission(Permission.TRANSACTION_INITIATE),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await billStore.deleteSavedBiller(req.user!.id, req.params.savedId);
      return res.json({
        success: true,
        message: 'Saved biller removed.',
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);
