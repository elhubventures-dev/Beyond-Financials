/**
 * Beyond Financials - Customer Unified Wealth, Multi-Currency & Digital Assets API Routes (Step 8)
 * Route Prefix: /api/wealth
 *
 * Security & Compliance Controls:
 * - Authenticated customers only (`requireAuth`) + `WEALTH_READ_OWN` (reads) / `WEALTH_MANAGE_OWN` (mutations)
 * - Strict customer scoping (`req.user!.id`) on portfolio overview, suitability, enrollments, and watchlist
 * - Server-authoritative KYC tier gating & explicit risk disclosure acceptance
 * - `Cache-Control: no-store, private` on financial portfolio responses
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import {
  AnalyticsTimeRange,
  AnnualIncomeBand,
  ExperienceLevel,
  FundingCurrencyPreference,
  InvestmentHorizon,
  MonthlyVolumeBand,
  RiskTolerance,
  VALID_ANALYTICS_RANGES,
  WealthProgramCode,
} from '../types/wealth';
import { WealthDomainError, wealthStore } from '../services/wealthStore';
import { customerNotificationStore } from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';

export const wealthRouter = Router();

wealthRouter.use(requireAuth);

function mapWealthError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof WealthDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : 'Unable to process wealth portfolio request.',
    400,
    'WEALTH_ERROR'
  );
}

/**
 * GET /api/wealth/overview
 * Returns unified NGN wealth portfolio (wallet, savings, fixed income, credit liabilities),
 * indicative multi-currency reference equivalents, suitability profile, compliance enrollments,
 * and curated watchlist.
 */
wealthRouter.get(
  '/overview',
  requirePermission(Permission.WEALTH_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const overview = await wealthStore.getCustomerOverview(req.user!.id);
      res.setHeader('Cache-Control', 'no-store, private');
      return res.json({
        success: true,
        data: overview,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

/**
 * GET /api/wealth/analytics?range=7D|30D|90D|1Y
 * Returns chronological NGN wallet balance/cash-flow points and investment portfolio
 * growth & asset-class breakdown for interactive customer dashboard charts.
 */
wealthRouter.get(
  '/analytics',
  requirePermission(Permission.WEALTH_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawRange =
        typeof req.query.range === 'string' ? req.query.range.trim().toUpperCase() : '30D';
      if (!VALID_ANALYTICS_RANGES.includes(rawRange as AnalyticsTimeRange)) {
        throw new AppError(
          `Invalid analytics timeframe. Allowed: ${VALID_ANALYTICS_RANGES.join(', ')}`,
          400,
          'INVALID_ANALYTICS_RANGE'
        );
      }

      const analytics = await wealthStore.getCustomerAnalytics(
        req.user!.id,
        rawRange as AnalyticsTimeRange
      );
      res.setHeader('Cache-Control', 'no-store, private');
      return res.json({
        success: true,
        data: analytics,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

/**
 * PUT /api/wealth/suitability
 * Saves or updates the authenticated customer's investor suitability & risk assessment profile.
 */
wealthRouter.put(
  '/suitability',
  requirePermission(Permission.WEALTH_MANAGE_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const profile = await wealthStore.upsertInvestorProfile(req.user!.id, {
        riskTolerance: String(body.riskTolerance || '').trim().toUpperCase() as RiskTolerance,
        investmentHorizon: String(body.investmentHorizon || '').trim().toUpperCase() as InvestmentHorizon,
        annualIncomeBand: String(body.annualIncomeBand || '').trim().toUpperCase() as AnnualIncomeBand,
        sourceOfWealth: String(body.sourceOfWealth || ''),
        experienceLevel: String(body.experienceLevel || '').trim().toUpperCase() as ExperienceLevel,
        pepDeclaration: Boolean(body.pepDeclaration),
        sanctionsAttested: body.sanctionsAttested === true,
      });

      await customerNotificationStore.dispatch({
        userId: req.user!.id,
        category: NotificationCategory.INVESTMENTS,
        severity: NotificationSeverity.INFO,
        title: 'Investor Suitability Profile Saved',
        message: `Your wealth suitability profile (${profile.riskProfileLabel}) has been recorded for compliance-gated onboarding.`,
        actionUrl: '/app/wealth',
      });

      return res.json({
        success: true,
        message: 'Investor suitability profile saved.',
        data: { investorProfile: profile },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

/**
 * POST /api/wealth/enrollments
 * Submits (or resubmits) a compliance-gated onboarding request for a future wealth program.
 */
wealthRouter.post(
  '/enrollments',
  requirePermission(Permission.WEALTH_MANAGE_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const { enrollment, isResubmission } = await wealthStore.submitProgramEnrollment(
        req.user!.id,
        {
          programCode: String(body.programCode || '').trim().toUpperCase() as WealthProgramCode,
          intendedMonthlyVolumeBand: String(body.intendedMonthlyVolumeBand || '')
            .trim()
            .toUpperCase() as MonthlyVolumeBand,
          fundingCurrencyPreference: String(body.fundingCurrencyPreference || 'NGN')
            .trim()
            .toUpperCase() as FundingCurrencyPreference,
          objectives: String(body.objectives || ''),
          riskDisclosureAccepted: body.riskDisclosureAccepted === true,
        }
      );

      await customerNotificationStore.dispatch({
        userId: req.user!.id,
        category: NotificationCategory.INVESTMENTS,
        severity: NotificationSeverity.INFO,
        title: isResubmission
          ? `Wealth Onboarding Resubmitted — ${enrollment.programName}`
          : `Wealth Compliance Application Received`,
        message: `Your compliance pre-onboarding application (${enrollment.reference}) for ${enrollment.programName} has been queued for our Compliance Desk.`,
        actionUrl: '/app/wealth',
        reference: enrollment.reference,
        email: {
          kind: 'alert',
          statusLabel: 'PENDING COMPLIANCE REVIEW',
          idempotencyKey: `wealth-enroll:${enrollment.id}:${enrollment.updatedAt}`,
        },
      });

      return res.status(isResubmission ? 200 : 201).json({
        success: true,
        message: isResubmission
          ? `Compliance onboarding request for ${enrollment.programName} resubmitted for review.`
          : `Compliance onboarding request for ${enrollment.programName} submitted for review.`,
        data: { enrollment, isResubmission },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

/**
 * POST /api/wealth/watchlist
 * Adds a curated reference instrument to the customer's personal wealth watchlist.
 */
wealthRouter.post(
  '/watchlist',
  requirePermission(Permission.WEALTH_MANAGE_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const item = await wealthStore.addToWatchlist(
        req.user!.id,
        String(body.instrumentCode || ''),
        typeof body.note === 'string' ? body.note : undefined
      );

      return res.status(201).json({
        success: true,
        message: 'Instrument added to your wealth watchlist.',
        data: { item },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

/**
 * DELETE /api/wealth/watchlist/:instrumentCode
 * Removes a reference instrument from the customer's personal wealth watchlist.
 */
wealthRouter.delete(
  '/watchlist/:instrumentCode',
  requirePermission(Permission.WEALTH_MANAGE_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const removed = await wealthStore.removeFromWatchlist(
        req.user!.id,
        req.params.instrumentCode
      );
      if (!removed) {
        throw new AppError('Watchlist item not found.', 404, 'WATCHLIST_ITEM_NOT_FOUND');
      }
      return res.json({
        success: true,
        message: 'Instrument removed from your wealth watchlist.',
        data: { removed: true },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
