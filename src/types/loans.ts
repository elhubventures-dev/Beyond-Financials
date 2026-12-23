/**
 * Beyond Financials - Frontend Transparent Credit & Lending Types (Step 5)
 */

import { KycTier } from './kyc';

export type LoanProductCode = 'PERSONAL_FLEX' | 'SALARY_ADVANCE' | 'SME_WORKING_CAPITAL';
export type LoanStatus = 'PENDING_REVIEW' | 'ACTIVE' | 'REPAID' | 'REJECTED';
export type LoanInstallmentStatus = 'UPCOMING' | 'PARTIAL' | 'PAID';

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
  monthlyRateBps: number;
  originationFeeBps: number;
}

export interface LoanInstallmentPreview {
  installmentNumber: number;
  dueDate: string;
  principalDueKobo: number;
  interestDueKobo: number;
  totalDueKobo: number;
}

export interface LoanQuote {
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

export interface LoanInstallment {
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

export interface LoanRepaymentEvent {
  id: string;
  loanId: string;
  userId: string;
  ledgerTransactionId: string;
  amountKobo: number;
  principalPaidKobo: number;
  interestPaidKobo: number;
  createdAt: string;
}

export interface LoanFacility {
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
  installments?: LoanInstallment[];
  repayments?: LoanRepaymentEvent[];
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

export interface CustomerLoansOverview {
  eligibility: LoanEligibilitySummary;
  products: LoanProductDefinition[];
  loans: LoanFacility[];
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
  loans: LoanFacility[];
}

export function formatBpsPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export function formatLoanStatusLabel(status: LoanStatus): string {
  switch (status) {
    case 'PENDING_REVIEW':
      return 'Pending Underwriting';
    case 'ACTIVE':
      return 'Active Facility';
    case 'REPAID':
      return 'Fully Repaid';
    case 'REJECTED':
      return 'Declined';
    default:
      return status;
  }
}

export function formatEmploymentLabel(code: string): string {
  switch (code) {
    case 'EMPLOYED':
      return 'Salaried Employee';
    case 'SELF_EMPLOYED':
      return 'Self-Employed';
    case 'BUSINESS_OWNER':
      return 'Business Owner';
    case 'CONTRACTOR':
      return 'Independent Contractor';
    default:
      return code;
  }
}
