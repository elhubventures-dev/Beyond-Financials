/**
 * Beyond Financials - Capital Markets, Multi-Currency & Digital Assets Foundation Types (Frontend)
 */

import { KycTier } from './kyc';

export type WealthProgramCode = 'GLOBAL_MARKETS' | 'MULTI_CURRENCY_FX' | 'DIGITAL_ASSETS';

export type WealthEnrollmentStatus =
  | 'PENDING_COMPLIANCE'
  | 'APPROVED_PRE_ACCESS'
  | 'RESUBMISSION_REQUIRED'
  | 'DECLINED';

export type WealthReviewDecision = 'APPROVE_PRE_ACCESS' | 'REQUEST_RESUBMISSION' | 'DECLINE';

export type RiskTolerance = 'CONSERVATIVE' | 'BALANCED' | 'GROWTH';
export type InvestmentHorizon = 'SHORT_TERM' | 'MEDIUM_TERM' | 'LONG_TERM';
export type ExperienceLevel = 'BEGINNER' | 'INTERMEDIATE' | 'EXPERIENCED';
export type WealthInstrumentTrack =
  | 'MULTI_CURRENCY_FX'
  | 'GLOBAL_CAPITAL_MARKETS'
  | 'REGULATED_DIGITAL_ASSETS';

export type AnnualIncomeBand =
  | 'UNDER_5M_NGN'
  | '5M_TO_20M_NGN'
  | '20M_TO_50M_NGN'
  | 'ABOVE_50M_NGN';

export type MonthlyVolumeBand =
  | 'UNDER_1M_NGN'
  | '1M_TO_5M_NGN'
  | '5M_TO_25M_NGN'
  | 'ABOVE_25M_NGN';

export type FundingCurrencyPreference = 'NGN' | 'USD' | 'GBP' | 'EUR';

export interface IndicativeFxRate {
  currency: 'USD' | 'GBP' | 'EUR';
  symbol: '$' | '£' | '€';
  label: string;
  ngnPerUnit: number;
  sourceLabel: string;
  asOfDate: string;
}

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

export interface WealthInvestorProfile {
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

export interface WealthProgramEnrollment {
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

export interface WealthWatchlistItem {
  userId: string;
  instrumentCode: string;
  note: string | null;
  createdAt: string;
}

export interface WealthAllocationSlice {
  sleeve:
    | 'WALLET_CASH'
    | 'SAVINGS_VAULTS'
    | 'FIXED_INCOME'
    | 'FUTURE_GLOBAL_FX'
    | 'FUTURE_DIGITAL_ASSETS';
  label: string;
  status: 'LIVE_NGN' | 'COMPLIANCE_GATED';
  amountKobo: number;
  sharePercent: number;
  positionCount: number;
}

export interface UnifiedWealthOverview {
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
  indicativeFxRates: IndicativeFxRate[];
  investorProfile: WealthInvestorProfile | null;
  programs: WealthProgramDefinition[];
  enrollments: WealthProgramEnrollment[];
  referenceCatalog: WealthReferenceInstrument[];
  watchlist: WealthWatchlistItem[];
}

export interface AdminWealthQueue {
  summary: {
    total: number;
    pendingCompliance: number;
    approvedPreAccess: number;
    resubmissionRequired: number;
    declined: number;
    pepFlagged: number;
  };
  enrollments: WealthProgramEnrollment[];
}

export type AnalyticsTimeRange = '7D' | '30D' | '90D' | '1Y';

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

export interface CustomerWealthAnalytics {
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

export function formatEnrollmentStatusLabel(status: WealthEnrollmentStatus): string {
  switch (status) {
    case 'PENDING_COMPLIANCE':
      return 'Pending Compliance Review';
    case 'APPROVED_PRE_ACCESS':
      return 'Compliance Cleared (Pre-Access)';
    case 'RESUBMISSION_REQUIRED':
      return 'Resubmission Required';
    case 'DECLINED':
      return 'Declined';
    default:
      return status;
  }
}

export function formatTrackLabel(track: WealthInstrumentTrack): string {
  switch (track) {
    case 'MULTI_CURRENCY_FX':
      return 'Multi-Currency FX';
    case 'GLOBAL_CAPITAL_MARKETS':
      return 'Global Capital Markets';
    case 'REGULATED_DIGITAL_ASSETS':
      return 'Regulated Digital Assets';
    default:
      return track;
  }
}

export function formatIncomeBandLabel(band: AnnualIncomeBand): string {
  switch (band) {
    case 'UNDER_5M_NGN':
      return 'Under ₦5M / year';
    case '5M_TO_20M_NGN':
      return '₦5M – ₦20M / year';
    case '20M_TO_50M_NGN':
      return '₦20M – ₦50M / year';
    case 'ABOVE_50M_NGN':
      return 'Above ₦50M / year';
    default:
      return band;
  }
}

export function formatVolumeBandLabel(band: MonthlyVolumeBand): string {
  switch (band) {
    case 'UNDER_1M_NGN':
      return 'Under ₦1M / month';
    case '1M_TO_5M_NGN':
      return '₦1M – ₦5M / month';
    case '5M_TO_25M_NGN':
      return '₦5M – ₦25M / month';
    case 'ABOVE_25M_NGN':
      return 'Above ₦25M / month';
    default:
      return band;
  }
}
