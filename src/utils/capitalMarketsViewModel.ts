/**
 * Beyond Financials - Capital Markets Workspace View-Model Helpers (Phase 7)
 *
 * Pure, deterministic helpers strictly aligned with `server/routes/investments.ts`,
 * `server/services/investmentStore.ts`, and `server/types/investments.ts`.
 *
 * Financial & Honesty Guarantees:
 * - Exact integer-kobo arithmetic via `parseNairaInputToKobo` (zero floating-point drift).
 * - Mirrors authoritative backend formulas for indicative yield and early-exit fees.
 * - Clearly distinguishes internal double-entry custody from unavailable external broker/CSCS execution.
 * - Never fabricates live market quotes, guaranteed returns, or unverified daily mark-to-market gains.
 * - Strictly separates SUCCESS | FAILED | UNCERTAIN outcomes (network ambiguity never becomes SUCCESS).
 */

import { KycTier } from '../types/kyc';
import { formatKoboToNgn } from '../types/ledger';
import {
  CapitalMarketsExecutionStatus,
  CustomerInvestmentsOverview,
  InvestmentAssetClass,
  InvestmentEventRecord,
  InvestmentEventType,
  InvestmentInstrument,
  InvestmentPosition,
  InvestmentPositionStatus,
  InvestmentVerificationStatus,
  formatAssetClassLabel,
} from '../types/investments';
import { parseNairaInputToKobo } from './walletTransferViewModel';

export type SubscriptionStep = 'product' | 'amount' | 'review' | 'outcome';
export type RedemptionStep = 'review' | 'outcome';
export type CapitalMarketsMutationOutcome = 'IDLE' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'UNCERTAIN';
export type AssetClassFilter = 'ALL' | InvestmentAssetClass;
export type PositionStatusFilter = 'ALL' | InvestmentPositionStatus;
export type EventTypeFilter = 'ALL' | InvestmentEventType;

export const KYC_TIER_RANK: Record<KycTier, number> = {
  TIER_0: 0,
  TIER_1: 1,
  TIER_2: 2,
  TIER_3: 3,
};

/**
 * Fail-closed default execution status when server executionStatus is absent.
 */
export const DEFAULT_DISABLED_EXECUTION_STATUS: CapitalMarketsExecutionStatus = {
  liveExecutionEnabled: false,
  subscriptionsEnabled: false,
  redemptionsEnabled: false,
  executionMode: 'INTERNAL_LEDGER_PRELAUNCH',
  externalBrokerConnected: false,
  ngxFmdqConnected: false,
  secCscsCustodyConnected: false,
  dmoAuctionConnected: false,
  externalSettlementConnected: false,
  statusHeadline: 'Subscriptions Not Available Yet — External Execution Not Connected',
  statusNotice:
    'New investment subscriptions are disabled because external broker execution, NGX/FMDQ execution, SEC/CSCS depository custody, DMO auction participation, and independent external custody are not connected. Catalog figures are illustrative reference specifications only.',
  redemptionNotice:
    'Self-service investment redemption is currently unavailable because external settlement and custody rails are not connected. Any historical internal-ledger records remain preserved read-only; contact Treasury operations for manual reconciliation.',
};

/**
 * Honest operational, risk, and integration disclosures grounded strictly in backend reality.
 */
export const CAPITAL_MARKETS_DISCLOSURES = {
  executionModelNotice:
    'Beyond Financials currently uses an internal double-entry ledger only. External broker execution, NGX/FMDQ execution, SEC/CSCS depository custody, DMO auction participation/settlement, and independent external custody are not connected. Recording an entry on Beyond Financials’ internal ledger is not proof of external securities ownership.',
  indicativeYieldNotice:
    'Displayed annual percentages (p.a.) are illustrative reference assumptions only—not live market quotes or offers, and returns are not guaranteed. Capital is at risk, including issuer, credit, liquidity, inflation, and interest-rate risks.',
  redemptionPolicyNotice:
    'Self-service redemptions are unavailable while external settlement rails are not connected. Any historical internal-ledger records remain viewable read-only and require Treasury reconciliation. Where internal-ledger settlement is enabled, redemptions are full-position only (partial redemptions and automatic rollovers are not supported) and early exit before maturity incurs the disclosed fee.',
  valuationBasisNotice:
    'Balances shown for any historical positions reflect internal double-entry principal records and Treasury distributions settled to your NGN wallet—not live market pricing, mark-to-market valuations, or external depository statements.',
  regulatoryAvailabilityNotice:
    'Future availability of live fixed-income execution is subject to regulatory requirements, verified issuer and partner distribution agreements, and connected external custody and settlement infrastructure.',
} as const;

export interface AssetClassAllocationItem {
  assetClass: InvestmentAssetClass;
  label: string;
  principalKobo: number;
  sharePercent: number;
}

export interface CapitalMarketsPortfolioSummary {
  executionStatus: CapitalMarketsExecutionStatus;
  hasActiveWallet: boolean;
  kycTier: KycTier;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  totalActivePrincipalKobo: number;
  totalRealizedYieldKobo: number;
  totalExpectedMaturityYieldKobo: number;
  activePositionsCount: number;
  redeemedPositionsCount: number;
  totalPositionsCount: number;
  eligibleProductsCount: number;
  totalProductsCount: number;
  allocationBreakdown: AssetClassAllocationItem[];
}

export function resolveExecutionStatus(
  overview?: Pick<CustomerInvestmentsOverview, 'executionStatus'> | null
): CapitalMarketsExecutionStatus {
  return overview?.executionStatus ?? DEFAULT_DISABLED_EXECUTION_STATUS;
}

export function isInstrumentKycEligible(userTier: KycTier, minTier: KycTier): boolean {
  return KYC_TIER_RANK[userTier] >= KYC_TIER_RANK[minTier];
}

/**
 * Summarizes authoritative `CustomerInvestmentsOverview` in exact integer kobo.
 * Never fabricates daily accrued yield or unverified market performance.
 */
export function summarizeCapitalMarketsPortfolio(
  overview: CustomerInvestmentsOverview
): CapitalMarketsPortfolioSummary {
  let activePositionsCount = 0;
  let redeemedPositionsCount = 0;

  for (const pos of overview.positions) {
    if (pos.status === 'ACTIVE') {
      activePositionsCount += 1;
    } else if (pos.status === 'REDEEMED') {
      redeemedPositionsCount += 1;
    }
  }

  const eligibleProductsCount = overview.catalog.filter((item) =>
    isInstrumentKycEligible(overview.kycTier, item.minKycTier)
  ).length;

  const assetClasses: InvestmentAssetClass[] = [
    'MONEY_MARKET',
    'TREASURY_BILL',
    'SOVEREIGN_BOND',
    'COMMERCIAL_PAPER',
  ];

  const allocationBreakdown: AssetClassAllocationItem[] = assetClasses
    .map((assetClass) => {
      const principalKobo = overview.allocationByAssetClassKobo[assetClass] ?? 0;
      const sharePercent =
        overview.totalActivePrincipalKobo > 0
          ? Math.round((principalKobo / overview.totalActivePrincipalKobo) * 1000) / 10
          : 0;
      return {
        assetClass,
        label: formatAssetClassLabel(assetClass),
        principalKobo,
        sharePercent,
      };
    })
    .filter((entry) => entry.principalKobo > 0);

  return {
    executionStatus: resolveExecutionStatus(overview),
    hasActiveWallet: overview.hasActiveWallet,
    kycTier: overview.kycTier,
    walletBalanceKobo: overview.walletBalanceKobo,
    dailyOutgoingRemainingKobo: overview.dailyOutgoingRemainingKobo,
    totalActivePrincipalKobo: overview.totalActivePrincipalKobo,
    totalRealizedYieldKobo: overview.totalRealizedYieldKobo,
    totalExpectedMaturityYieldKobo: overview.totalExpectedMaturityYieldKobo,
    activePositionsCount,
    redeemedPositionsCount,
    totalPositionsCount: overview.positions.length,
    eligibleProductsCount,
    totalProductsCount: overview.catalog.length,
    allocationBreakdown,
  };
}

/**
 * Mirrors `server/types/investments.ts` `computeExpectedYieldKobo` (exact integer kobo).
 * Uses 365-day convention; open-ended Money Market (tenorDays === 0) shows an indicative 30-day projection.
 */
export function computeIndicativeSimpleYieldKobo(
  principalKobo: number,
  indicativeApyBps: number,
  tenorDays: number
): { indicativeYieldKobo: number; effectiveDays: number } {
  const effectiveDays = tenorDays > 0 ? tenorDays : 30;
  if (!Number.isSafeInteger(principalKobo) || principalKobo <= 0) {
    return { indicativeYieldKobo: 0, effectiveDays };
  }
  const indicativeYieldKobo = Math.floor(
    (principalKobo * indicativeApyBps * effectiveDays) / (10_000 * 365)
  );
  return { indicativeYieldKobo, effectiveDays };
}

export interface SubscriptionValidationInput {
  instrument: InvestmentInstrument | null;
  rawAmountNgn: string;
  hasActiveWallet: boolean;
  kycTier: KycTier;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  nowMs?: number;
}

export interface SubscriptionValidationResult {
  isValid: boolean;
  principalKobo: number;
  subscriptionFeeKobo: number;
  totalDebitKobo: number;
  projectedWalletBalanceAfterKobo: number;
  indicativeYieldKobo: number;
  effectiveDays: number;
  projectedMaturityDateIso: string | null;
  errorCode:
    | null
    | 'NO_INSTRUMENT'
    | 'WALLET_INACTIVE'
    | 'KYC_TIER_INSUFFICIENT'
    | 'AMOUNT_EMPTY'
    | 'AMOUNT_INVALID'
    | 'BELOW_MINIMUM'
    | 'ABOVE_MAXIMUM'
    | 'INSUFFICIENT_WALLET_BALANCE'
    | 'EXCEEDS_DAILY_LIMIT';
  errorMessage: string | null;
}

/**
 * Validates subscription amount in exact integer kobo against backend constraints.
 */
export function validateInvestmentSubscriptionInput(
  input: SubscriptionValidationInput
): SubscriptionValidationResult {
  const {
    instrument,
    rawAmountNgn,
    hasActiveWallet,
    kycTier,
    walletBalanceKobo,
    dailyOutgoingRemainingKobo,
    nowMs = Date.now(),
  } = input;

  const baseInvalid = (
    errorCode: SubscriptionValidationResult['errorCode'],
    errorMessage: string,
    principalKobo = 0
  ): SubscriptionValidationResult => {
    const { indicativeYieldKobo, effectiveDays } = instrument
      ? computeIndicativeSimpleYieldKobo(
          principalKobo,
          instrument.indicativeApyBps,
          instrument.tenorDays
        )
      : { indicativeYieldKobo: 0, effectiveDays: 30 };
    const projectedMaturityDateIso =
      instrument && instrument.tenorDays > 0
        ? new Date(nowMs + instrument.tenorDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    return {
      isValid: false,
      principalKobo,
      subscriptionFeeKobo: 0,
      totalDebitKobo: principalKobo,
      projectedWalletBalanceAfterKobo: walletBalanceKobo - principalKobo,
      indicativeYieldKobo,
      effectiveDays,
      projectedMaturityDateIso,
      errorCode,
      errorMessage,
    };
  };

  if (!instrument) {
    return baseInvalid('NO_INSTRUMENT', 'Select a fixed-income instrument to continue.');
  }

  if (!hasActiveWallet) {
    return baseInvalid(
      'WALLET_INACTIVE',
      'Activate your NGN wallet before subscribing to capital market instruments.'
    );
  }

  if (!isInstrumentKycEligible(kycTier, instrument.minKycTier)) {
    return baseInvalid(
      'KYC_TIER_INSUFFICIENT',
      `${instrument.name} requires ${instrument.minKycTier.replace('_', ' ')} KYC verification.`
    );
  }

  const cleaned = rawAmountNgn.replace(/,/g, '').trim();
  if (!cleaned) {
    return baseInvalid('AMOUNT_EMPTY', 'Enter a subscription amount in Naira.');
  }

  const principalKobo = parseNairaInputToKobo(cleaned);
  if (principalKobo === null || principalKobo <= 0) {
    return baseInvalid(
      'AMOUNT_INVALID',
      'Enter a valid positive Naira amount with up to 2 decimal places.'
    );
  }

  if (principalKobo < instrument.minInvestmentKobo) {
    return baseInvalid(
      'BELOW_MINIMUM',
      `Minimum subscription for ${instrument.name} is ${formatKoboToNgn(
        instrument.minInvestmentKobo
      )}.`,
      principalKobo
    );
  }

  if (principalKobo > instrument.maxInvestmentKobo) {
    return baseInvalid(
      'ABOVE_MAXIMUM',
      `Maximum subscription for ${instrument.name} is ${formatKoboToNgn(
        instrument.maxInvestmentKobo
      )}.`,
      principalKobo
    );
  }

  if (principalKobo > walletBalanceKobo) {
    return baseInvalid(
      'INSUFFICIENT_WALLET_BALANCE',
      `Insufficient available NGN wallet balance. Available: ${formatKoboToNgn(walletBalanceKobo)}.`,
      principalKobo
    );
  }

  if (principalKobo > dailyOutgoingRemainingKobo) {
    return baseInvalid(
      'EXCEEDS_DAILY_LIMIT',
      `Subscription exceeds your remaining daily KYC outgoing limit of ${formatKoboToNgn(
        dailyOutgoingRemainingKobo
      )}.`,
      principalKobo
    );
  }

  const { indicativeYieldKobo, effectiveDays } = computeIndicativeSimpleYieldKobo(
    principalKobo,
    instrument.indicativeApyBps,
    instrument.tenorDays
  );

  const projectedMaturityDateIso =
    instrument.tenorDays > 0
      ? new Date(nowMs + instrument.tenorDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

  return {
    isValid: true,
    principalKobo,
    subscriptionFeeKobo: 0,
    totalDebitKobo: principalKobo,
    projectedWalletBalanceAfterKobo: walletBalanceKobo - principalKobo,
    indicativeYieldKobo,
    effectiveDays,
    projectedMaturityDateIso,
    errorCode: null,
    errorMessage: null,
  };
}

export interface RedemptionBreakdown {
  isOpenEnded: boolean;
  isMatured: boolean;
  isUnmaturedLocked: boolean;
  earlyExitFeeKobo: number;
  remainingMaturityYieldKobo: number;
  netPayoutKobo: number;
  daysToMaturity: number | null;
}

/**
 * Mirrors `server/services/investmentStore.ts` `redeemPosition` calculations in exact integer kobo.
 */
export function computeRedemptionBreakdown(
  position: InvestmentPosition,
  nowMs: number = Date.now()
): RedemptionBreakdown {
  const isOpenEnded = !position.maturityDate || position.tenorDays === 0;
  const maturityMs = position.maturityDate ? new Date(position.maturityDate).getTime() : null;
  const isMatured = maturityMs !== null && maturityMs <= nowMs;
  const isUnmaturedLocked =
    maturityMs !== null && maturityMs > nowMs && position.earlyExitFeeBps > 0;

  const earlyExitFeeKobo = isUnmaturedLocked
    ? Math.floor((position.principalKobo * position.earlyExitFeeBps) / 10_000)
    : 0;

  const remainingMaturityYieldKobo = isMatured
    ? Math.max(0, position.expectedMaturityYieldKobo - position.realizedYieldKobo)
    : 0;

  const netPayoutKobo = Math.max(
    0,
    position.principalKobo + remainingMaturityYieldKobo - earlyExitFeeKobo
  );

  const daysToMaturity =
    maturityMs === null
      ? null
      : Math.max(0, Math.ceil((maturityMs - nowMs) / (24 * 60 * 60 * 1000)));

  return {
    isOpenEnded,
    isMatured,
    isUnmaturedLocked,
    earlyExitFeeKobo,
    remainingMaturityYieldKobo,
    netPayoutKobo,
    daysToMaturity,
  };
}

/**
 * Computes elapsed tenor progress (0–100) for fixed-tenor positions; returns null for open-ended MMF.
 */
export function getPositionMaturityProgressPercent(
  position: InvestmentPosition,
  nowMs: number = Date.now()
): number | null {
  if (!position.maturityDate || position.tenorDays <= 0) return null;
  if (position.status === 'REDEEMED') return 100;
  const startMs = new Date(position.createdAt).getTime();
  const endMs = new Date(position.maturityDate).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return 100;
  }
  const ratio = (nowMs - startMs) / (endMs - startMs);
  return Math.min(100, Math.max(0, Math.round(ratio * 100)));
}

export function filterInstruments(
  catalog: ReadonlyArray<InvestmentInstrument>,
  assetFilter: AssetClassFilter,
  query: string
): InvestmentInstrument[] {
  const q = query.trim().toLowerCase();
  return catalog.filter((item) => {
    if (assetFilter !== 'ALL' && item.assetClass !== assetFilter) return false;
    if (!q) return true;
    const haystack = [
      item.name,
      item.code,
      item.issuer,
      item.summary,
      formatAssetClassLabel(item.assetClass),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function filterPositions(
  positions: ReadonlyArray<InvestmentPosition>,
  statusFilter: PositionStatusFilter,
  query: string
): InvestmentPosition[] {
  const q = query.trim().toLowerCase();
  return positions.filter((pos) => {
    if (statusFilter !== 'ALL' && pos.status !== statusFilter) return false;
    if (!q) return true;
    const haystack = [
      pos.reference,
      pos.instrumentName,
      pos.instrumentCode,
      formatAssetClassLabel(pos.assetClass),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function filterInvestmentEvents(
  events: ReadonlyArray<InvestmentEventRecord>,
  eventTypeFilter: EventTypeFilter,
  query: string,
  positionsById?: ReadonlyMap<string, InvestmentPosition>
): InvestmentEventRecord[] {
  const q = query.trim().toLowerCase();
  return events.filter((ev) => {
    if (eventTypeFilter !== 'ALL' && ev.eventType !== eventTypeFilter) return false;
    if (!q) return true;
    const linked = positionsById?.get(ev.positionId);
    const haystack = [
      ev.ledgerTransactionId,
      ev.notes,
      ev.eventType,
      linked?.reference ?? '',
      linked?.instrumentName ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Maps HTTP/network mutation outcomes strictly to authoritative UI states.
 * Guarantees timeouts, dropped connections, or unreadable responses NEVER become SUCCESS.
 */
export function normalizeCapitalMarketsOutcome(params: {
  networkError?: boolean;
  httpOk?: boolean;
  payloadSuccess?: boolean;
}): Exclude<CapitalMarketsMutationOutcome, 'IDLE' | 'PROCESSING'> {
  if (params.networkError) return 'UNCERTAIN';
  if (params.httpOk === true && params.payloadSuccess === true) return 'SUCCESS';
  return 'FAILED';
}

export function buildCapitalMarketsIdempotencyKey(prefix: 'inv_sub' | 'inv_red'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatTenorLabel(tenorDays: number): string {
  if (tenorDays <= 0) return 'Open-ended (Daily Liquid)';
  return `${tenorDays} Days`;
}

export function formatEventTypeLabel(eventType: InvestmentEventType): string {
  switch (eventType) {
    case 'SUBSCRIPTION':
      return 'Subscription';
    case 'YIELD_DISTRIBUTION':
      return 'Yield Distribution';
    case 'REDEMPTION':
      return 'Redemption';
    default:
      return eventType;
  }
}

export function formatCapitalMarketsDate(iso: string | null): string {
  if (!iso) return 'Open-ended (Liquid)';
  try {
    return new Intl.DateTimeFormat('en-NG', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatCapitalMarketsDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatVerificationBadgeLabel(
  status?: InvestmentVerificationStatus
): string {
  switch (status) {
    case 'VERIFIED':
      return 'Verified Product';
    case 'PARTIALLY_VERIFIED':
      return 'Partially Verified';
    case 'UNVERIFIED_ILLUSTRATIVE':
    default:
      return 'Illustrative · Unverified';
  }
}

export function formatRateBasisSubLabel(instrument: Pick<InvestmentInstrument, 'rateBasis'>): string {
  return instrument.rateBasis === 'SOURCED_MARKET_RATE'
    ? 'p.a. sourced rate'
    : 'p.a. illustrative ref.';
}

export function formatRateSourceLabel(instrument: Pick<InvestmentInstrument, 'rateSource'>): string {
  return instrument.rateSource?.trim() ? instrument.rateSource.trim() : 'Not verified';
}

export function formatRateEffectiveDateLabel(
  instrument: Pick<InvestmentInstrument, 'rateEffectiveDate'>
): string {
  return instrument.rateEffectiveDate?.trim()
    ? formatCapitalMarketsDate(instrument.rateEffectiveDate)
    : 'Not verified';
}

export function formatCreditRatingLabel(
  instrument: Pick<InvestmentInstrument, 'creditRating'>
): string {
  return instrument.creditRating?.trim() ? instrument.creditRating.trim() : 'Not verified';
}
