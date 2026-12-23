/**
 * Beyond Financials - Capital Markets & Fixed-Income Domain Types (Phase 7 / 7A)
 *
 * Defines illustrative fixed-income reference catalog specifications, internal double-entry
 * ledger position records (backed 1:1 by SYS_INVESTMENT_CUSTODY_NGN where legacy or
 * explicitly enabled records exist), and server-enforced execution-readiness status.
 *
 * Product Integrity Guarantee:
 * - Never claims verified external issuer partnerships, credit ratings, SEC/CSCS custody,
 *   DMO primary-dealer settlement, or live market quotes where none are connected.
 * - All monetary figures are exact integer kobo; rates are in integer basis points (100 bps = 1%).
 */

import { KycTier } from './kyc';

export enum InvestmentAssetClass {
  TREASURY_BILL = 'TREASURY_BILL',
  MONEY_MARKET = 'MONEY_MARKET',
  SOVEREIGN_BOND = 'SOVEREIGN_BOND',
  COMMERCIAL_PAPER = 'COMMERCIAL_PAPER',
}

export enum InvestmentRiskRating {
  LOW = 'LOW',
  LOW_MODERATE = 'LOW_MODERATE',
  MODERATE = 'MODERATE',
}

export enum InvestmentPositionStatus {
  ACTIVE = 'ACTIVE',
  REDEEMED = 'REDEEMED',
}

export enum InvestmentEventType {
  SUBSCRIPTION = 'SUBSCRIPTION',
  YIELD_DISTRIBUTION = 'YIELD_DISTRIBUTION',
  REDEMPTION = 'REDEMPTION',
}

export enum InvestmentVerificationStatus {
  UNVERIFIED_ILLUSTRATIVE = 'UNVERIFIED_ILLUSTRATIVE',
  PARTIALLY_VERIFIED = 'PARTIALLY_VERIFIED',
  VERIFIED = 'VERIFIED',
}

export enum InvestmentIssuerStatus {
  UNVERIFIED = 'UNVERIFIED',
  VERIFIED = 'VERIFIED',
}

export enum InvestmentRateBasis {
  ILLUSTRATIVE_REFERENCE = 'ILLUSTRATIVE_REFERENCE',
  SOURCED_MARKET_RATE = 'SOURCED_MARKET_RATE',
}

export enum CapitalMarketsExecutionMode {
  INTERNAL_LEDGER_PRELAUNCH = 'INTERNAL_LEDGER_PRELAUNCH',
  INTERNAL_LEDGER_ENABLED = 'INTERNAL_LEDGER_ENABLED',
}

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

export interface InvestmentInstrumentDefinition {
  code: string;
  name: string;
  issuer: string;
  issuerStatus: InvestmentIssuerStatus;
  verificationStatus: InvestmentVerificationStatus;
  creditRating: string | null;
  assetClass: InvestmentAssetClass;
  riskRating: InvestmentRiskRating;
  indicativeApyBps: number; // e.g., 1650 = 16.50% p.a. (illustrative reference assumption, not a live quote or guaranteed return)
  rateBasis: InvestmentRateBasis;
  rateSource: string | null;
  rateEffectiveDate: string | null;
  tenorDays: number; // 0 = open-ended reference tenor
  subscriptionFeeBps: number; // 0 = ₦0.00 disclosed platform subscription fee
  earlyExitFeeBps: number; // 0 = penalty-free reference rule
  minInvestmentKobo: number;
  maxInvestmentKobo: number;
  minKycTier: KycTier;
  liquidityTerms: string;
  summary: string;
  riskDisclosure: string;
  materialRisks: ReadonlyArray<string>;
}

export const INVESTMENT_CATALOG: ReadonlyArray<InvestmentInstrumentDefinition> = [
  {
    code: 'MMF_NGN_LIQUID',
    name: 'NGN Money Market Fund',
    issuer: 'Not verified — no external fund manager connected',
    issuerStatus: InvestmentIssuerStatus.UNVERIFIED,
    verificationStatus: InvestmentVerificationStatus.UNVERIFIED_ILLUSTRATIVE,
    creditRating: null,
    assetClass: InvestmentAssetClass.MONEY_MARKET,
    riskRating: InvestmentRiskRating.LOW,
    indicativeApyBps: 1500, // 15.00% p.a. illustrative reference assumption
    rateBasis: InvestmentRateBasis.ILLUSTRATIVE_REFERENCE,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 0, // Open-ended reference tenor
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 0,
    minInvestmentKobo: 500_000, // ₦5,000
    maxInvestmentKobo: 10_000_000_000, // ₦100,000,000
    minKycTier: KycTier.TIER_1,
    liquidityTerms:
      'Open-ended reference tenor; 0.00% disclosed early-exit fee. External fund manager onboarding and custody are not connected.',
    summary:
      'Illustrative reference specification for an open-ended Naira money market product category. No external fund manager, SEC custody arrangement, or live execution rail is currently connected.',
    riskDisclosure:
      'Illustrative reference assumption only—not a live market quote, offer, or guaranteed return. Capital is at risk and money market returns fluctuate with liquidity and interest rates.',
    materialRisks: [
      'Capital at risk; returns are not guaranteed and vary with money market yields.',
      'External fund manager, SEC registration mapping, and independent custody are not connected.',
      'Liquidity and counterparty risk apply to underlying money market instruments.',
    ],
  },
  {
    code: 'FGN_TBILL_91D',
    name: 'FGN 91-Day Treasury Bill',
    issuer: 'Not verified — sovereign reference category (no DMO/CBN dealer connection)',
    issuerStatus: InvestmentIssuerStatus.UNVERIFIED,
    verificationStatus: InvestmentVerificationStatus.UNVERIFIED_ILLUSTRATIVE,
    creditRating: null,
    assetClass: InvestmentAssetClass.TREASURY_BILL,
    riskRating: InvestmentRiskRating.LOW,
    indicativeApyBps: 1650, // 16.50% p.a. illustrative reference assumption
    rateBasis: InvestmentRateBasis.ILLUSTRATIVE_REFERENCE,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 91,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 150, // 1.50% early liquidation fee
    minInvestmentKobo: 1_000_000, // ₦10,000
    maxInvestmentKobo: 5_000_000_000, // ₦50,000,000
    minKycTier: KycTier.TIER_1,
    liquidityTerms:
      '91-day fixed reference tenor; 1.50% early-exit fee before maturity. Direct DMO/CBN auction participation and CSCS custody are not connected.',
    summary:
      'Illustrative reference specification for a 91-day Nigerian Treasury Bill category. Beyond Financials does not currently connect to DMO/CBN auctions, external brokers, or CSCS depository custody.',
    riskDisclosure:
      'Illustrative reference rate only—not a live DMO/CBN auction quote or guaranteed return. Fixed 91-day tenor carries a 1.50% early-exit fee, interest-rate risk, and liquidity risk.',
    materialRisks: [
      'Illustrative rate is not a live DMO/CBN primary auction or secondary-market quote.',
      'Early exit before 91 days incurs a 1.50% fee and forfeits unaccrued maturity yield.',
      'No external DMO auction settlement or CSCS securities custody is connected.',
    ],
  },
  {
    code: 'FGN_TBILL_182D',
    name: 'FGN 182-Day Treasury Bill',
    issuer: 'Not verified — sovereign reference category (no DMO/CBN dealer connection)',
    issuerStatus: InvestmentIssuerStatus.UNVERIFIED,
    verificationStatus: InvestmentVerificationStatus.UNVERIFIED_ILLUSTRATIVE,
    creditRating: null,
    assetClass: InvestmentAssetClass.TREASURY_BILL,
    riskRating: InvestmentRiskRating.LOW,
    indicativeApyBps: 1825, // 18.25% p.a. illustrative reference assumption
    rateBasis: InvestmentRateBasis.ILLUSTRATIVE_REFERENCE,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 182,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 200, // 2.00% early liquidation fee
    minInvestmentKobo: 2_500_000, // ₦25,000
    maxInvestmentKobo: 5_000_000_000, // ₦50,000,000
    minKycTier: KycTier.TIER_1,
    liquidityTerms:
      '182-day fixed reference tenor; 2.00% early-exit fee before maturity. Direct DMO/CBN auction settlement and external custody are not connected.',
    summary:
      'Illustrative reference specification for a 182-day Nigerian Treasury Bill category. External auction execution, broker routing, and independent depository custody are not connected.',
    riskDisclosure:
      'Illustrative reference rate only—not a live DMO/CBN auction quote or guaranteed return. Fixed 182-day tenor carries a 2.00% early-exit fee, interest-rate sensitivity, and liquidity risk.',
    materialRisks: [
      'Illustrative rate is not a live market quote and carries no verified source or effective date.',
      'Early exit before 182 days incurs a 2.00% fee and secondary-market price sensitivity.',
      'No external DMO auction settlement or CSCS securities custody is connected.',
    ],
  },
  {
    code: 'FGN_SAVINGS_BOND_2Y',
    name: 'FGN Retail Savings Bond (2-Year)',
    issuer: 'Not verified — sovereign reference category (no DMO/CSCS distribution connection)',
    issuerStatus: InvestmentIssuerStatus.UNVERIFIED,
    verificationStatus: InvestmentVerificationStatus.UNVERIFIED_ILLUSTRATIVE,
    creditRating: null,
    assetClass: InvestmentAssetClass.SOVEREIGN_BOND,
    riskRating: InvestmentRiskRating.LOW_MODERATE,
    indicativeApyBps: 1950, // 19.50% p.a. illustrative reference assumption
    rateBasis: InvestmentRateBasis.ILLUSTRATIVE_REFERENCE,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 365,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 250, // 2.50% early liquidation fee
    minInvestmentKobo: 5_000_000, // ₦50,000
    maxInvestmentKobo: 10_000_000_000, // ₦100,000,000
    minKycTier: KycTier.TIER_2,
    liquidityTerms:
      '365-day reference lock (2-year category); 2.50% early-exit fee prior to lock expiry. DMO distribution and automated coupon settlement are not connected.',
    summary:
      'Illustrative reference specification for a retail sovereign savings bond category (Tier 2+ KYC). No DMO distribution agreement, automated coupon payout rail, or CSCS custody is connected.',
    riskDisclosure:
      'Illustrative reference rate only—not a live DMO offer rate or guaranteed return. Subject to inflation, interest-rate, and liquidity risk with a 2.50% early-exit fee before the 365-day lock.',
    materialRisks: [
      'Illustrative rate is not a verified DMO offer sheet; source and effective date are not verified.',
      'Inflation, interest-rate, and early-exit liquidity risks apply; 2.50% fee before 365 days.',
      'DMO retail distribution, automated coupon payouts, and CSCS custody are not connected.',
    ],
  },
  {
    code: 'CORP_CP_180D',
    name: 'Corporate Commercial Paper (180D)',
    issuer: 'Not verified — no corporate issuer, FMDQ dealer, or rating agency connected',
    issuerStatus: InvestmentIssuerStatus.UNVERIFIED,
    verificationStatus: InvestmentVerificationStatus.UNVERIFIED_ILLUSTRATIVE,
    creditRating: null,
    assetClass: InvestmentAssetClass.COMMERCIAL_PAPER,
    riskRating: InvestmentRiskRating.MODERATE,
    indicativeApyBps: 2100, // 21.00% p.a. illustrative reference assumption
    rateBasis: InvestmentRateBasis.ILLUSTRATIVE_REFERENCE,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 180,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 300, // 3.00% early liquidation fee
    minInvestmentKobo: 10_000_000, // ₦100,000
    maxInvestmentKobo: 10_000_000_000, // ₦100,000,000
    minKycTier: KycTier.TIER_2,
    liquidityTerms:
      '180-day fixed reference tenor; 3.00% early-exit fee before maturity. No corporate issuer, FMDQ dealer execution, or external settlement is connected.',
    summary:
      'Illustrative reference specification for a 180-day corporate commercial paper category (Tier 2+ KYC). No specific corporate issuer, credit rating, FMDQ quotation, or execution partner is verified or connected.',
    riskDisclosure:
      'Illustrative reference assumption only—unrated and unverified. Corporate commercial paper carries issuer default, credit, and liquidity risk; capital is not sovereign-guaranteed and can be lost in full.',
    materialRisks: [
      'Unrated and unverified: no specific corporate issuer or credit rating has been established.',
      'High credit and default risk: capital is not sovereign-guaranteed and may be lost in full.',
      'Fixed 180-day reference tenor (3.00% early-exit fee); no FMDQ execution or external custody is connected.',
    ],
  },
];

export const INVESTMENT_INSTRUMENT_MAP: Record<string, InvestmentInstrumentDefinition> =
  Object.fromEntries(INVESTMENT_CATALOG.map((item) => [item.code, item]));

export interface InvestmentPositionEntity {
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

export interface InvestmentEventEntity {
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

export interface CustomerInvestmentsOverviewResponse {
  executionStatus: CapitalMarketsExecutionStatus;
  hasActiveWallet: boolean;
  kycTier: KycTier;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  totalActivePrincipalKobo: number;
  totalRealizedYieldKobo: number;
  totalExpectedMaturityYieldKobo: number;
  allocationByAssetClassKobo: Record<InvestmentAssetClass, number>;
  catalog: InvestmentInstrumentDefinition[];
  positions: InvestmentPositionEntity[];
  recentEvents: InvestmentEventEntity[];
}

export interface AdminInvestmentsSummary {
  activePositionCount: number;
  redeemedPositionCount: number;
  totalActivePrincipalKobo: number;
  totalRealizedYieldKobo: number;
  custodyGlKobo: number;
  yieldExpenseGlKobo: number;
  isReconciled: boolean;
  positions: InvestmentPositionEntity[];
}

/**
 * Computes integer-kobo expected simple yield for a fixed tenor using 365-day Nigerian market convention.
 * For open-ended liquid Money Market funds (tenorDays === 0), returns an indicative 30-day projection.
 */
export function computeExpectedYieldKobo(
  principalKobo: number,
  indicativeApyBps: number,
  tenorDays: number
): number {
  const effectiveDays = tenorDays > 0 ? tenorDays : 30;
  return Math.floor((principalKobo * indicativeApyBps * effectiveDays) / (10_000 * 365));
}

export function computeEarlyExitFeeKobo(principalKobo: number, earlyExitFeeBps: number): number {
  if (earlyExitFeeBps <= 0) return 0;
  return Math.floor((principalKobo * earlyExitFeeBps) / 10_000);
}
