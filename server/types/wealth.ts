/**
 * Beyond Financials - Capital Markets, Multi-Currency & Digital Assets Foundation Types (Server)
 *
 * Covers unified cross-module NGN wealth portfolio reporting (with indicative FX reference
 * reporting rates), investor suitability assessments, compliance-gated onboarding programs
 * for future wealth services, and curated watchlist instruments.
 */

import { KycTier } from './kyc';

export enum WealthProgramCode {
  GLOBAL_MARKETS = 'GLOBAL_MARKETS',
  MULTI_CURRENCY_FX = 'MULTI_CURRENCY_FX',
  DIGITAL_ASSETS = 'DIGITAL_ASSETS',
}

export enum WealthEnrollmentStatus {
  PENDING_COMPLIANCE = 'PENDING_COMPLIANCE',
  APPROVED_PRE_ACCESS = 'APPROVED_PRE_ACCESS',
  RESUBMISSION_REQUIRED = 'RESUBMISSION_REQUIRED',
  DECLINED = 'DECLINED',
}

export enum WealthReviewDecision {
  APPROVE_PRE_ACCESS = 'APPROVE_PRE_ACCESS',
  REQUEST_RESUBMISSION = 'REQUEST_RESUBMISSION',
  DECLINE = 'DECLINE',
}

export enum RiskTolerance {
  CONSERVATIVE = 'CONSERVATIVE',
  BALANCED = 'BALANCED',
  GROWTH = 'GROWTH',
}

export enum InvestmentHorizon {
  SHORT_TERM = 'SHORT_TERM',
  MEDIUM_TERM = 'MEDIUM_TERM',
  LONG_TERM = 'LONG_TERM',
}

export enum ExperienceLevel {
  BEGINNER = 'BEGINNER',
  INTERMEDIATE = 'INTERMEDIATE',
  EXPERIENCED = 'EXPERIENCED',
}

export enum WealthInstrumentTrack {
  MULTI_CURRENCY_FX = 'MULTI_CURRENCY_FX',
  GLOBAL_CAPITAL_MARKETS = 'GLOBAL_CAPITAL_MARKETS',
  REGULATED_DIGITAL_ASSETS = 'REGULATED_DIGITAL_ASSETS',
}

export interface IndicativeFxRate {
  currency: 'USD' | 'GBP' | 'EUR';
  symbol: '$' | '£' | '€';
  label: string;
  ngnPerUnit: number; // Reference rate in NGN per 1 foreign unit (reporting only)
  sourceLabel: string;
  asOfDate: string;
}

export const INDICATIVE_FX_RATES: ReadonlyArray<IndicativeFxRate> = [
  {
    currency: 'USD',
    symbol: '$',
    label: 'US Dollar',
    ngnPerUnit: 1550,
    sourceLabel: 'Indicative NAFEM / CBN reference reporting rate',
    asOfDate: '2026-12-17',
  },
  {
    currency: 'GBP',
    symbol: '£',
    label: 'British Pound',
    ngnPerUnit: 1965,
    sourceLabel: 'Indicative CBN cross-rate reference',
    asOfDate: '2026-12-17',
  },
  {
    currency: 'EUR',
    symbol: '€',
    label: 'Euro',
    ngnPerUnit: 1645,
    sourceLabel: 'Indicative CBN cross-rate reference',
    asOfDate: '2026-12-17',
  },
];

export interface WealthProgramDefinition {
  code: WealthProgramCode;
  name: string;
  regulatoryFramework: string;
  minKycTierToApply: KycTier;
  minKycTierForApproval: KycTier;
  custodyModel: string;
  disclosureVersion: string;
  launchStage: string;
  summary: string;
  eligibilityChecklist: string[];
  riskDisclosure: string;
}

export const WEALTH_PROGRAMS: ReadonlyArray<WealthProgramDefinition> = [
  {
    code: WealthProgramCode.MULTI_CURRENCY_FX,
    name: 'Multi-Currency Treasury Accounts (USD, GBP & EUR)',
    regulatoryFramework: 'CBN Authorised Dealer & Domiciliary Partner Framework',
    minKycTierToApply: KycTier.TIER_2,
    minKycTierForApproval: KycTier.TIER_2,
    custodyModel: 'Segregated partner-bank multi-currency settlement accounts',
    disclosureVersion: 'FX-DISC-2026.1',
    launchStage: 'Compliance Pre-Onboarding',
    summary:
      'Hold and receive USD, GBP, and EUR treasury balances for global savings, diaspora remittances, and cross-border settlements once partner banking rails activate.',
    eligibilityChecklist: [
      'Verified Tier 2 KYC (BVN or NIN + Government ID)',
      'Completed Investor Suitability & Source-of-Wealth profile',
      'Sanctions and Politically Exposed Person (PEP) attestation',
    ],
    riskDisclosure:
      'Foreign-currency accounts are subject to exchange-rate volatility, CBN cross-border repatriation guidelines, and correspondent banking settlement windows. Indicative rates shown in the portal are for reporting reference only.',
  },
  {
    code: WealthProgramCode.GLOBAL_MARKETS,
    name: 'Global Capital Markets & Sovereign Eurobonds',
    regulatoryFramework: 'SEC Nigeria Capital Markets & Regulated Broker-Dealer Custody',
    minKycTierToApply: KycTier.TIER_2,
    minKycTierForApproval: KycTier.TIER_2,
    custodyModel: 'Omnibus / segregated regulated custodian account',
    disclosureVersion: 'GCM-DISC-2026.1',
    launchStage: 'Compliance Pre-Onboarding',
    summary:
      'Access Nigerian USD Sovereign Eurobonds, global treasury ETFs, and diversified international index funds with transparent custody reporting.',
    eligibilityChecklist: [
      'Verified Tier 2 KYC or higher',
      'Completed Investor Suitability & Risk Tolerance assessment',
      'Acceptance of market-price fluctuation and FX risk disclosures',
    ],
    riskDisclosure:
      'Capital markets instruments fluctuate in value and are not bank deposits or NDIC-insured. You may receive back less than your original investment, and foreign-denominated assets carry currency conversion risk.',
  },
  {
    code: WealthProgramCode.DIGITAL_ASSETS,
    name: 'Regulated Digital Assets Custody Foundation',
    regulatoryFramework: 'SEC Nigeria ARIP / VASP Regulatory Sandbox Alignment',
    minKycTierToApply: KycTier.TIER_2,
    minKycTierForApproval: KycTier.TIER_3,
    custodyModel: 'Qualified institutional cold-storage & travel-rule compliant custody',
    disclosureVersion: 'VASP-DISC-2026.1',
    launchStage: 'Enhanced Compliance Gate (Tier 3)',
    summary:
      'Compliance-first pre-qualification for regulated stablecoin treasury instruments and institutional digital asset custody—strictly subject to SEC licensing and Tier 3 Enhanced KYC approval.',
    eligibilityChecklist: [
      'Tier 2 KYC required to apply; Tier 3 Enhanced KYC (Proof of Address) mandatory for final approval',
      'Completed Investor Suitability assessment with explicit volatility acknowledgment',
      'Enhanced AML/CFT, sanctions, and source-of-wealth compliance review',
    ],
    riskDisclosure:
      'Digital assets carry high price volatility, regulatory uncertainty, and technology custody risks. Beyond Financials does not currently execute live retail crypto trading; approval grants pre-qualified compliance clearance only when licensed custody launches.',
  },
];

export const WEALTH_PROGRAM_MAP: Record<WealthProgramCode, WealthProgramDefinition> = {
  [WealthProgramCode.MULTI_CURRENCY_FX]: WEALTH_PROGRAMS[0],
  [WealthProgramCode.GLOBAL_MARKETS]: WEALTH_PROGRAMS[1],
  [WealthProgramCode.DIGITAL_ASSETS]: WEALTH_PROGRAMS[2],
};

export interface WealthReferenceInstrument {
  code: string;
  symbol: string;
  name: string;
  track: WealthInstrumentTrack;
  denomination: 'USD' | 'GBP' | 'EUR' | 'NGN';
  indicativeReferenceLabel: string;
  riskProfile: 'LOW' | 'MODERATE' | 'ELEVATED';
  requiredProgram: WealthProgramCode;
  custodyNote: string;
  summary: string;
}

export const WEALTH_REFERENCE_CATALOG: ReadonlyArray<WealthReferenceInstrument> = [
  {
    code: 'FX_USD_TREASURY',
    symbol: 'USD / NGN',
    name: 'US Dollar Treasury Account',
    track: WealthInstrumentTrack.MULTI_CURRENCY_FX,
    denomination: 'USD',
    indicativeReferenceLabel: '₦1,550.00 / $1 (Ref)',
    riskProfile: 'LOW',
    requiredProgram: WealthProgramCode.MULTI_CURRENCY_FX,
    custodyNote: 'Partner domiciliary settlement custody',
    summary: 'USD cash holding account for international inflows, tuition, and dollar-denominated liquidity.',
  },
  {
    code: 'FX_GBP_TREASURY',
    symbol: 'GBP / NGN',
    name: 'British Pound Treasury Account',
    track: WealthInstrumentTrack.MULTI_CURRENCY_FX,
    denomination: 'GBP',
    indicativeReferenceLabel: '₦1,965.00 / £1 (Ref)',
    riskProfile: 'LOW',
    requiredProgram: WealthProgramCode.MULTI_CURRENCY_FX,
    custodyNote: 'UK-correspondent settlement custody',
    summary: 'GBP settlement sleeve designed for UK education, diaspora inflows, and sterling obligations.',
  },
  {
    code: 'FX_EUR_TREASURY',
    symbol: 'EUR / NGN',
    name: 'Euro Treasury Account',
    track: WealthInstrumentTrack.MULTI_CURRENCY_FX,
    denomination: 'EUR',
    indicativeReferenceLabel: '₦1,645.00 / €1 (Ref)',
    riskProfile: 'LOW',
    requiredProgram: WealthProgramCode.MULTI_CURRENCY_FX,
    custodyNote: 'SEPA-correspondent settlement custody',
    summary: 'EUR multi-currency liquidity account for European trade and personal reserve diversification.',
  },
  {
    code: 'NG_EUROBOND_2031',
    symbol: 'FGN 2031 USD',
    name: 'Nigeria Sovereign USD Eurobond (2031)',
    track: WealthInstrumentTrack.GLOBAL_CAPITAL_MARKETS,
    denomination: 'USD',
    indicativeReferenceLabel: 'Sovereign Fixed Income · USD',
    riskProfile: 'MODERATE',
    requiredProgram: WealthProgramCode.GLOBAL_MARKETS,
    custodyNote: 'Euroclear / SEC-regulated sub-custodian',
    summary: 'USD-denominated Federal Government of Nigeria sovereign debt obligation with semi-annual coupons.',
  },
  {
    code: 'US_TBILL_ETF_REF',
    symbol: 'US-TBILL',
    name: 'Short-Duration US Treasury ETF Sleeve',
    track: WealthInstrumentTrack.GLOBAL_CAPITAL_MARKETS,
    denomination: 'USD',
    indicativeReferenceLabel: '0–3 Month US Treasuries · USD',
    riskProfile: 'LOW',
    requiredProgram: WealthProgramCode.GLOBAL_MARKETS,
    custodyNote: 'Regulated US broker-dealer custody',
    summary: 'Short-duration sovereign US government bill exposure for low-volatility dollar reserve management.',
  },
  {
    code: 'GLOBAL_EQUITY_INDEX',
    symbol: 'GLB-IDX',
    name: 'Global Broad Equity Index Sleeve',
    track: WealthInstrumentTrack.GLOBAL_CAPITAL_MARKETS,
    denomination: 'USD',
    indicativeReferenceLabel: 'Diversified Global Equities · USD',
    riskProfile: 'MODERATE',
    requiredProgram: WealthProgramCode.GLOBAL_MARKETS,
    custodyNote: 'Regulated international custodian',
    summary: 'Long-term wealth compounding across diversified global large-cap equities for balanced/growth investors.',
  },
  {
    code: 'USDC_REGULATED_VAULT',
    symbol: 'USDC',
    name: 'Regulated USD Stablecoin Custody',
    track: WealthInstrumentTrack.REGULATED_DIGITAL_ASSETS,
    denomination: 'USD',
    indicativeReferenceLabel: '1:1 USD Reserve Attested · Pre-Launch',
    riskProfile: 'MODERATE',
    requiredProgram: WealthProgramCode.DIGITAL_ASSETS,
    custodyNote: 'SEC ARIP / VASP qualified cold custody',
    summary: 'Institutional-grade compliant USDC custody with travel-rule screening, subject to SEC Nigeria approval.',
  },
  {
    code: 'BTC_INSTITUTIONAL_CUSTODY',
    symbol: 'BTC',
    name: 'Bitcoin Qualified Custody Sleeve',
    track: WealthInstrumentTrack.REGULATED_DIGITAL_ASSETS,
    denomination: 'USD',
    indicativeReferenceLabel: 'High-Volatility Digital Asset · Pre-Launch',
    riskProfile: 'ELEVATED',
    requiredProgram: WealthProgramCode.DIGITAL_ASSETS,
    custodyNote: 'Segregated multi-sig institutional vault',
    summary: 'Long-term institutional Bitcoin custody for Tier 3 enhanced-KYC clients after regulatory launch.',
  },
  {
    code: 'TOKENIZED_TBILL_PILOT',
    symbol: 'T-BILL-DIG',
    name: 'Tokenized Money Market Note (Pilot)',
    track: WealthInstrumentTrack.REGULATED_DIGITAL_ASSETS,
    denomination: 'USD',
    indicativeReferenceLabel: 'On-Chain Sovereign Yield · Sandbox',
    riskProfile: 'MODERATE',
    requiredProgram: WealthProgramCode.DIGITAL_ASSETS,
    custodyNote: 'Permissioned whitelist custody rail',
    summary: 'Permissioned tokenized treasury instrument exploring T+0 settlement under regulatory oversight.',
  },
];

export const WEALTH_REFERENCE_MAP: Record<string, WealthReferenceInstrument> = Object.fromEntries(
  WEALTH_REFERENCE_CATALOG.map((item) => [item.code, item])
);

export const VALID_ANNUAL_INCOME_BANDS = [
  'UNDER_5M_NGN',
  '5M_TO_20M_NGN',
  '20M_TO_50M_NGN',
  'ABOVE_50M_NGN',
] as const;
export type AnnualIncomeBand = (typeof VALID_ANNUAL_INCOME_BANDS)[number];

export const VALID_VOLUME_BANDS = [
  'UNDER_1M_NGN',
  '1M_TO_5M_NGN',
  '5M_TO_25M_NGN',
  'ABOVE_25M_NGN',
] as const;
export type MonthlyVolumeBand = (typeof VALID_VOLUME_BANDS)[number];

export const VALID_FUNDING_CURRENCIES = ['NGN', 'USD', 'GBP', 'EUR'] as const;
export type FundingCurrencyPreference = (typeof VALID_FUNDING_CURRENCIES)[number];

export interface WealthInvestorProfileEntity {
  userId: string;
  riskTolerance: RiskTolerance;
  investmentHorizon: InvestmentHorizon;
  annualIncomeBand: AnnualIncomeBand;
  sourceOfWealth: string;
  experienceLevel: ExperienceLevel;
  pepDeclaration: boolean;
  sanctionsAttested: boolean;
  suitabilityScore: number;
  riskProfileLabel: string;
  assessedAt: string;
  updatedAt: string;
}

export interface WealthProgramEnrollmentEntity {
  id: string;
  reference: string;
  userId: string;
  customerName?: string;
  customerEmail?: string;
  currentKycTier?: KycTier;
  suitabilityRiskLabel?: string | null;
  pepDeclaration?: boolean;
  programCode: WealthProgramCode;
  programName: string;
  status: WealthEnrollmentStatus;
  kycTierAtSubmission: KycTier;
  intendedMonthlyVolumeBand: MonthlyVolumeBand;
  fundingCurrencyPreference: FundingCurrencyPreference;
  objectives: string;
  disclosureVersion: string;
  riskDisclosureAcceptedAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WealthWatchlistItemEntity {
  userId: string;
  instrumentCode: string;
  note: string | null;
  createdAt: string;
}

export interface WealthComplianceAuditLogEntity {
  id: string;
  enrollmentId: string;
  userId: string;
  actor: string;
  action: string;
  previousStatus: string | null;
  nextStatus: string;
  notes: string | null;
  createdAt: string;
}

export interface WealthAllocationSlice {
  sleeve: 'WALLET_CASH' | 'SAVINGS_VAULTS' | 'FIXED_INCOME' | 'FUTURE_GLOBAL_FX' | 'FUTURE_DIGITAL_ASSETS';
  label: string;
  status: 'LIVE_NGN' | 'COMPLIANCE_GATED';
  amountKobo: number;
  sharePercent: number;
  positionCount: number;
}

export interface UnifiedWealthOverviewResponse {
  kycTier: KycTier;
  hasActiveWallet: boolean;
  portfolio: {
    walletCashKobo: number;
    savingsVaultsKobo: number;
    fixedIncomePrincipalKobo: number;
    fixedIncomeRealizedYieldKobo: number;
    fixedIncomeExpectedYieldKobo: number;
    totalAssetsKobo: number;
    activeLoanLiabilitiesKobo: number;
    netWealthKobo: number;
    allocations: WealthAllocationSlice[];
    indicativeEquivalents: Array<{
      currency: 'USD' | 'GBP' | 'EUR';
      symbol: '$' | '£' | '€';
      totalAssetsFormatted: string;
      netWealthFormatted: string;
      ngnPerUnit: number;
      asOfDate: string;
      sourceLabel: string;
    }>;
  };
  indicativeFxRates: ReadonlyArray<IndicativeFxRate>;
  investorProfile: WealthInvestorProfileEntity | null;
  programs: ReadonlyArray<WealthProgramDefinition>;
  enrollments: WealthProgramEnrollmentEntity[];
  referenceCatalog: ReadonlyArray<WealthReferenceInstrument>;
  watchlist: WealthWatchlistItemEntity[];
}

export interface AdminWealthQueueResponse {
  summary: {
    total: number;
    pendingCompliance: number;
    approvedPreAccess: number;
    resubmissionRequired: number;
    declined: number;
    pepFlagged: number;
  };
  enrollments: WealthProgramEnrollmentEntity[];
}

export type AnalyticsTimeRange = '7D' | '30D' | '90D' | '1Y';

export const VALID_ANALYTICS_RANGES: ReadonlyArray<AnalyticsTimeRange> = [
  '7D',
  '30D',
  '90D',
  '1Y',
];

export interface WalletTimelinePoint {
  dateIso: string;
  label: string;
  walletBalanceKobo: number;
  walletBalanceNgn: number;
  inflowKobo: number;
  inflowNgn: number;
  outflowKobo: number;
  outflowNgn: number;
  txCount: number;
}

export interface InvestmentGrowthPoint {
  dateIso: string;
  label: string;
  investedPrincipalKobo: number;
  investedPrincipalNgn: number;
  cumulativeYieldKobo: number;
  cumulativeYieldNgn: number;
  totalPortfolioKobo: number;
  totalPortfolioNgn: number;
}

export interface InvestmentAssetBreakdownPoint {
  assetClass: string;
  label: string;
  principalKobo: number;
  principalNgn: number;
  realizedYieldKobo: number;
  expectedYieldKobo: number;
  positionCount: number;
}

export interface CustomerWealthAnalyticsResponse {
  range: AnalyticsTimeRange;
  generatedAt: string;
  hasActiveWallet: boolean;
  summary: {
    periodStartWalletKobo: number;
    currentWalletKobo: number;
    walletNetChangeKobo: number;
    totalPeriodInflowKobo: number;
    totalPeriodOutflowKobo: number;
    savingsVaultsKobo: number;
    currentInvestedPrincipalKobo: number;
    totalRealizedYieldKobo: number;
    expectedMaturityYieldKobo: number;
    currentPortfolioValueKobo: number;
    portfolioPeriodChangeKobo: number;
    activePositionCount: number;
    totalTransactionsInPeriod: number;
  };
  walletTimeline: WalletTimelinePoint[];
  investmentTimeline: InvestmentGrowthPoint[];
  investmentBreakdown: InvestmentAssetBreakdownPoint[];
}

