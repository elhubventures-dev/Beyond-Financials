/**
 * Beyond Financials - Frontend Capital Markets & Fixed-Income Types (Phase 7 / 7A)
 */

import { KycTier } from './kyc';

export type InvestmentAssetClass =
  | 'TREASURY_BILL'
  | 'MONEY_MARKET'
  | 'SOVEREIGN_BOND'
  | 'COMMERCIAL_PAPER';

export type InvestmentRiskRating = 'LOW' | 'LOW_MODERATE' | 'MODERATE';
export type InvestmentPositionStatus = 'ACTIVE' | 'REDEEMED';
export type InvestmentEventType = 'SUBSCRIPTION' | 'YIELD_DISTRIBUTION' | 'REDEMPTION';
export type InvestmentVerificationStatus =
  | 'UNVERIFIED_ILLUSTRATIVE'
  | 'PARTIALLY_VERIFIED'
  | 'VERIFIED';
export type InvestmentIssuerStatus = 'UNVERIFIED' | 'VERIFIED';
export type InvestmentRateBasis = 'ILLUSTRATIVE_REFERENCE' | 'SOURCED_MARKET_RATE';
export type CapitalMarketsExecutionMode =
  | 'INTERNAL_LEDGER_PRELAUNCH'
  | 'INTERNAL_LEDGER_ENABLED';

export interface CapitalMarketsExecutionStatus {
  liveExecutionEnabled: boolean;
  subscriptionsEnabled: boolean;
  redemptionsEnabled: boolean;
  executionMode: CapitalMarketsExecutionMode;
  externalBrokerConnected: boolean;
  ngxFmdqConnected: boolean;
  secCscsCustodyConnected: boolean;
  dmoAuctionConnected: boolean;
  externalSettlementConnected: boolean;
  statusHeadline: string;
  statusNotice: string;
  redemptionNotice: string;
}

export interface InvestmentInstrument {
  code: string;
  name: string;
  issuer: string;
  issuerStatus?: InvestmentIssuerStatus;
  verificationStatus?: InvestmentVerificationStatus;
  creditRating?: string | null;
  assetClass: InvestmentAssetClass;
  riskRating: InvestmentRiskRating;
  indicativeApyBps: number;
  rateBasis?: InvestmentRateBasis;
  rateSource?: string | null;
  rateEffectiveDate?: string | null;
  tenorDays: number;
  subscriptionFeeBps?: number;
  earlyExitFeeBps: number;
  minInvestmentKobo: number;
  maxInvestmentKobo: number;
  minKycTier: KycTier;
  liquidityTerms?: string;
  summary: string;
  riskDisclosure: string;
  materialRisks?: ReadonlyArray<string>;
}

export interface InvestmentPosition {
  id: string;
  reference: string;
  userId: string;
  walletAccountId: string;
  instrumentCode: string;
  instrumentName: string;
  assetClass: InvestmentAssetClass;
  riskRating: InvestmentRiskRating;
  status: InvestmentPositionStatus;
  currency: 'NGN';
  principalKobo: number;
  indicativeApyBps: number;
  tenorDays: number;
  earlyExitFeeBps: number;
  expectedMaturityYieldKobo: number;
  realizedYieldKobo: number;
  earlyExitFeeKobo: number;
  netPayoutKobo: number | null;
  riskDisclosureAcceptedAt: string;
  subscriptionTransactionId: string;
  redemptionTransactionId: string | null;
  maturityDate: string | null;
  redeemedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentEventRecord {
  id: string;
  positionId: string;
  userId: string;
  eventType: InvestmentEventType;
  ledgerTransactionId: string;
  amountKobo: number;
  feeKobo: number;
  notes: string;
  createdBy: string;
  createdAt: string;
}

export interface CustomerInvestmentsOverview {
  executionStatus?: CapitalMarketsExecutionStatus;
  hasActiveWallet: boolean;
  kycTier: KycTier;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  totalActivePrincipalKobo: number;
  totalRealizedYieldKobo: number;
  totalExpectedMaturityYieldKobo: number;
  allocationByAssetClassKobo: Record<InvestmentAssetClass, number>;
  catalog: InvestmentInstrument[];
  positions: InvestmentPosition[];
  recentEvents: InvestmentEventRecord[];
}

export interface AdminInvestmentsSummary {
  activePositionCount: number;
  redeemedPositionCount: number;
  totalActivePrincipalKobo: number;
  totalRealizedYieldKobo: number;
  custodyGlKobo: number;
  yieldExpenseGlKobo: number;
  isReconciled: boolean;
  positions: InvestmentPosition[];
}

export function formatAssetClassLabel(assetClass: InvestmentAssetClass): string {
  switch (assetClass) {
    case 'TREASURY_BILL':
      return 'Treasury Bill';
    case 'MONEY_MARKET':
      return 'Money Market Fund';
    case 'SOVEREIGN_BOND':
      return 'Sovereign Bond';
    case 'COMMERCIAL_PAPER':
      return 'Commercial Paper';
    default:
      return assetClass;
  }
}

export function formatRiskRatingLabel(rating: InvestmentRiskRating): string {
  switch (rating) {
    case 'LOW':
      return 'Low Risk';
    case 'LOW_MODERATE':
      return 'Low–Moderate Risk';
    case 'MODERATE':
      return 'Moderate Risk';
    default:
      return rating;
  }
}

export function formatBpsPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}
