/**
 * Beyond Financials - Transparent Credit & Structured Lending Domain Types (Step 5)
 *
 * Accounting & Underwriting Guarantees:
 * - All monetary figures are stored and computed in exact integer minor units (kobo).
 * - Principal outstanding across all ACTIVE loans reconciles 1:1 with SYS_LOANS_RECEIVABLE_NGN.
 * - Transparent flat-rate monthly interest and origination fee disclosed upfront before application.
 */

import { KycTier } from './kyc';

export enum LoanProductCode {
  PERSONAL_FLEX = 'PERSONAL_FLEX',
  SALARY_ADVANCE = 'SALARY_ADVANCE',
  SME_WORKING_CAPITAL = 'SME_WORKING_CAPITAL',
}

export enum LoanStatus {
  PENDING_REVIEW = 'PENDING_REVIEW',
  ACTIVE = 'ACTIVE',
  REPAID = 'REPAID',
  REJECTED = 'REJECTED',
}

export enum LoanInstallmentStatus {
  UPCOMING = 'UPCOMING',
  PARTIAL = 'PARTIAL',
  PAID = 'PAID',
}

export interface LoanProductDefinition {
  code: LoanProductCode;
  name: string;
  targetAudience: string;
  description: string;
  minKycTier: KycTier;
  minPrincipalKobo: number;
  maxPrincipalKobo: number;
  minTenorMonths: number;
  maxTenorMonths: number;
  monthlyRateBps: number; // e.g., 350 = 3.50% / month
  originationFeeBps: number; // e.g., 100 = 1.00% deducted on disbursement
}

export const LOAN_PRODUCTS: ReadonlyArray<LoanProductDefinition> = [
  {
    code: LoanProductCode.PERSONAL_FLEX,
    name: 'Personal Flex Credit',
    targetAudience: 'Everyday personal liquidity',
    description:
      'Short-term transparent credit for verified Tier 1+ customers with fixed monthly repayments and zero hidden penalties.',
    minKycTier: KycTier.TIER_1,
    minPrincipalKobo: 1_000_000, // ₦10,000
    maxPrincipalKobo: 25_000_000, // ₦250,000
    minTenorMonths: 1,
    maxTenorMonths: 6,
    monthlyRateBps: 350, // 3.50% / month
    originationFeeBps: 100, // 1.00%
  },
  {
    code: LoanProductCode.SALARY_ADVANCE,
    name: 'Salary & Income Advance',
    targetAudience: 'BVN/NIN-verified earners',
    description:
      'Structured multi-month credit for Tier 2+ verified individuals with lower monthly interest and predictable installments.',
    minKycTier: KycTier.TIER_2,
    minPrincipalKobo: 2_500_000, // ₦25,000
    maxPrincipalKobo: 100_000_000, // ₦1,000,000
    minTenorMonths: 1,
    maxTenorMonths: 12,
    monthlyRateBps: 250, // 2.50% / month
    originationFeeBps: 100, // 1.00%
  },
  {
    code: LoanProductCode.SME_WORKING_CAPITAL,
    name: 'SME Working Capital',
    targetAudience: 'Tier 3 verified businesses',
    description:
      'Working-capital financing for Tier 3 fully verified merchants and operators to bridge inventory and supplier cycles.',
    minKycTier: KycTier.TIER_3,
    minPrincipalKobo: 10_000_000, // ₦100,000
    maxPrincipalKobo: 500_000_000, // ₦5,000,000
    minTenorMonths: 3,
    maxTenorMonths: 18,
    monthlyRateBps: 225, // 2.25% / month
    originationFeeBps: 150, // 1.50%
  },
];

export const LOAN_PRODUCT_MAP: Record<LoanProductCode, LoanProductDefinition> = {
  [LoanProductCode.PERSONAL_FLEX]: LOAN_PRODUCTS[0],
  [LoanProductCode.SALARY_ADVANCE]: LOAN_PRODUCTS[1],
  [LoanProductCode.SME_WORKING_CAPITAL]: LOAN_PRODUCTS[2],
};

export const KYC_TIER_ORDER: Record<KycTier, number> = {
  [KycTier.TIER_0]: 0,
  [KycTier.TIER_1]: 1,
  [KycTier.TIER_2]: 2,
  [KycTier.TIER_3]: 3,
};

export interface LoanInstallmentPreview {
  installmentNumber: number;
  dueDate: string;
  principalDueKobo: number;
  interestDueKobo: number;
  totalDueKobo: number;
}

export interface LoanQuoteResponse {
  product: LoanProductDefinition;
  principalKobo: number;
  tenorMonths: number;
  monthlyRateBps: number;
  annualizedRateBps: number;
  originationFeeBps: number;
  originationFeeKobo: number;
  netDisbursedKobo: number;
  totalInterestKobo: number;
  totalRepayableKobo: number;
  monthlyInstallmentKobo: number;
  schedulePreview: LoanInstallmentPreview[];
}

export interface LoanInstallmentEntity {
  id: string;
  loanId: string;
  installmentNumber: number;
  dueDate: string;
  principalDueKobo: number;
  interestDueKobo: number;
  totalDueKobo: number;
  principalPaidKobo: number;
  interestPaidKobo: number;
  status: LoanInstallmentStatus;
  paidAt: string | null;
}

export interface LoanRepaymentEventEntity {
  id: string;
  loanId: string;
  userId: string;
  ledgerTransactionId: string;
  amountKobo: number;
  principalPaidKobo: number;
  interestPaidKobo: number;
  createdAt: string;
}

export interface LoanEntity {
  id: string;
  reference: string;
  userId: string;
  borrowerName?: string;
  borrowerEmail?: string;
  walletAccountId: string;
  productCode: LoanProductCode;
  productName: string;
  status: LoanStatus;
  currency: 'NGN';
  principalKobo: number;
  monthlyRateBps: number;
  originationFeeBps: number;
  originationFeeKobo: number;
  netDisbursedKobo: number;
  tenorMonths: number;
  totalInterestKobo: number;
  totalRepayableKobo: number;
  monthlyInstallmentKobo: number;
  principalPaidKobo: number;
  interestPaidKobo: number;
  principalOutstandingKobo: number;
  interestOutstandingKobo: number;
  totalOutstandingKobo: number;
  purpose: string;
  monthlyIncomeKobo: number;
  debtToIncomeBps: number;
  employmentStatus: string;
  kycTierAtApplication: KycTier;
  savingsBalanceAtApplicationKobo: number;
  disbursementTransactionId: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  decisionNotes: string | null;
  disbursedAt: string | null;
  repaidAt: string | null;
  nextDueDate: string | null;
  createdAt: string;
  updatedAt: string;
  installments?: LoanInstallmentEntity[];
  repayments?: LoanRepaymentEventEntity[];
}

export interface LoanEligibilitySummary {
  kycTier: KycTier;
  hasActiveWallet: boolean;
  walletAccountNumber: string | null;
  walletBalanceKobo: number;
  savingsBalanceKobo: number;
  hasOpenLoan: boolean;
  eligibleProductCodes: LoanProductCode[];
  maxEligiblePrincipalKobo: number;
  blockers: string[];
}

export interface CustomerLoansOverviewResponse {
  eligibility: LoanEligibilitySummary;
  products: LoanProductDefinition[];
  loans: LoanEntity[];
}

export interface AdminLoanPortfolioReport {
  generatedAt: string;
  counts: {
    pendingReview: number;
    active: number;
    repaid: number;
    rejected: number;
    total: number;
  };
  totals: {
    totalDisbursedPrincipalKobo: number;
    totalPrincipalOutstandingKobo: number;
    totalInterestOutstandingKobo: number;
    totalInterestCollectedKobo: number;
    totalOriginationFeesKobo: number;
  };
  reconciliation: {
    loansReceivableGlKobo: number;
    activeLoansPrincipalSumKobo: number;
    discrepancyKobo: number;
    isReconciled: boolean;
    interestIncomeGlKobo: number;
  };
  loans: LoanEntity[];
}
