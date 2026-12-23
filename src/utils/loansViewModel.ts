/**
 * Beyond Financials - Credit & Loans View-Model Helpers (Phase 6)
 *
 * Pure, deterministic helpers strictly aligned with `server/routes/loans.ts`
 * and `server/services/loanStore.ts`.
 *
 * Financial & Safety Guarantees:
 * - Exact integer kobo arithmetic via `parseNairaInputToKobo` (no float multiplication).
 * - Never fabricates approvals, rates, credit bureau scores, or disbursement confirmations.
 * - Clearly distinguishes server-quoted estimates from confirmed facility obligations.
 * - Strictly separates SUCCESS | FAILED | UNCERTAIN mutation outcomes (network errors never become SUCCESS).
 */

import { formatKoboToNgn } from '../types/ledger';
import { KycTier } from '../types/kyc';
import {
  CustomerLoansOverview,
  LoanEligibilitySummary,
  LoanFacility,
  LoanInstallment,
  LoanProductCode,
  LoanProductDefinition,
  LoanQuote,
  LoanRepaymentEvent,
  LoanStatus,
} from '../types/loans';
import { parseNairaInputToKobo } from './walletTransferViewModel';

export const MAX_DEBT_TO_INCOME_BPS = 6000; // 60.00% server hard cap
export const LOAN_PURPOSE_MIN_LENGTH = 5;
export const LOAN_PURPOSE_MAX_LENGTH = 240;

export type LoanApplicationStep = 'product' | 'terms' | 'review' | 'outcome';
export type LoanRepaymentStep = 'amount' | 'review' | 'outcome';
export type LoanMutationOutcomeStatus = 'IDLE' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'UNCERTAIN';
export type LoanFacilityStatusFilter = 'ALL' | LoanStatus;

export const EMPLOYMENT_STATUS_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'EMPLOYED', label: 'Salaried Employee' },
  { value: 'SELF_EMPLOYED', label: 'Self-Employed' },
  { value: 'BUSINESS_OWNER', label: 'Business Owner' },
  { value: 'CONTRACTOR', label: 'Independent Contractor' },
];

export const ALLOWED_EMPLOYMENT_STATUS_SET = new Set(
  EMPLOYMENT_STATUS_OPTIONS.map((o) => o.value)
);

/**
 * Honest disclosures grounded strictly in what the backend supports vs. does not support.
 */
export const LOAN_LENDING_DISCLOSURES = {
  underwritingNotice:
    'Every credit application enters manual Credit Underwriting review (Pending Underwriting). Approval and disbursement are not automatic or guaranteed, and final terms are confirmed upon approval.',
  rateStructureNotice:
    'All Beyond Financials loan products use fixed flat monthly interest and a one-time origination fee deducted upon disbursement into your NGN wallet.',
  repaymentPolicyNotice:
    'Repayments are initiated manually from your active NGN wallet at ₦0.00 repayment fee and allocated to accrued interest first, then outstanding principal. Automated direct-debit / standing orders are not enabled.',
  cancellationPolicyNotice:
    'Submitted applications awaiting underwriting review cannot be self-cancelled online. Contact support if you need a pending request withdrawn prior to review.',
  eligibilityNotice:
    'Product eligibility is determined strictly by your verified KYC tier, active NGN wallet, single open-facility limit, savings balance cushion, and a 60% monthly installment-to-income cap. External credit bureau scoring is not active.',
} as const;

export interface LoansPortfolioSummary {
  kycTier: KycTier;
  hasActiveWallet: boolean;
  walletAccountNumber: string | null;
  walletBalanceKobo: number;
  savingsBalanceKobo: number;
  hasOpenLoan: boolean;
  eligibleProductsCount: number;
  totalProductsCount: number;
  maxEligiblePrincipalKobo: number;
  activeLoan: LoanFacility | null;
  pendingLoan: LoanFacility | null;
  totalOutstandingKobo: number;
  totalPrincipalOutstandingKobo: number;
  totalInterestOutstandingKobo: number;
  activeCount: number;
  pendingCount: number;
  repaidCount: number;
  rejectedCount: number;
  totalFacilitiesCount: number;
  totalRepaidKobo: number;
  totalRepaymentsCount: number;
}

/**
 * Computes exact integer-kobo portfolio metrics from authoritative `CustomerLoansOverview`.
 */
export function summarizeLoansPortfolio(overview: CustomerLoansOverview): LoansPortfolioSummary {
  let activeLoan: LoanFacility | null = null;
  let pendingLoan: LoanFacility | null = null;
  let totalOutstandingKobo = 0;
  let totalPrincipalOutstandingKobo = 0;
  let totalInterestOutstandingKobo = 0;
  let activeCount = 0;
  let pendingCount = 0;
  let repaidCount = 0;
  let rejectedCount = 0;
  let totalRepaidKobo = 0;
  let totalRepaymentsCount = 0;

  for (const loan of overview.loans) {
    if (loan.status === 'ACTIVE') {
      activeCount++;
      if (!activeLoan) activeLoan = loan;
      totalOutstandingKobo += loan.totalOutstandingKobo;
      totalPrincipalOutstandingKobo += loan.principalOutstandingKobo;
      totalInterestOutstandingKobo += loan.interestOutstandingKobo;
    } else if (loan.status === 'PENDING_REVIEW') {
      pendingCount++;
      if (!pendingLoan) pendingLoan = loan;
    } else if (loan.status === 'REPAID') {
      repaidCount++;
    } else if (loan.status === 'REJECTED') {
      rejectedCount++;
    }

    totalRepaidKobo += loan.principalPaidKobo + loan.interestPaidKobo;
    totalRepaymentsCount += loan.repayments?.length ?? 0;
  }

  return {
    kycTier: overview.eligibility.kycTier,
    hasActiveWallet: overview.eligibility.hasActiveWallet,
    walletAccountNumber: overview.eligibility.walletAccountNumber,
    walletBalanceKobo: overview.eligibility.walletBalanceKobo,
    savingsBalanceKobo: overview.eligibility.savingsBalanceKobo,
    hasOpenLoan: overview.eligibility.hasOpenLoan,
    eligibleProductsCount: overview.eligibility.eligibleProductCodes.length,
    totalProductsCount: overview.products.length,
    maxEligiblePrincipalKobo: overview.eligibility.maxEligiblePrincipalKobo,
    activeLoan,
    pendingLoan,
    totalOutstandingKobo,
    totalPrincipalOutstandingKobo,
    totalInterestOutstandingKobo,
    activeCount,
    pendingCount,
    repaidCount,
    rejectedCount,
    totalFacilitiesCount: overview.loans.length,
    totalRepaidKobo,
    totalRepaymentsCount,
  };
}

/**
 * Mirrors `server/services/loanStore.ts` DTI calculation in basis points (integer math).
 */
export function computeDebtToIncomeBps(
  monthlyInstallmentKobo: number,
  monthlyIncomeKobo: number
): number | null {
  if (
    !Number.isSafeInteger(monthlyInstallmentKobo) ||
    !Number.isSafeInteger(monthlyIncomeKobo) ||
    monthlyInstallmentKobo <= 0 ||
    monthlyIncomeKobo <= 0
  ) {
    return null;
  }
  return Math.round((monthlyInstallmentKobo * 10_000) / monthlyIncomeKobo);
}

export interface LoanApplicationValidationInput {
  product: LoanProductDefinition | null;
  principalRaw: string;
  tenorMonths: number;
  monthlyIncomeRaw: string;
  employmentStatus: string;
  purpose: string;
  eligibility: LoanEligibilitySummary;
  quote: LoanQuote | null;
}

export interface LoanApplicationValidationResult {
  isValid: boolean;
  principalKobo: number;
  monthlyIncomeKobo: number;
  debtToIncomeBps: number | null;
  errorCode:
    | null
    | 'NO_PRODUCT'
    | 'WALLET_REQUIRED'
    | 'OPEN_LOAN_EXISTS'
    | 'KYC_TIER_INSUFFICIENT'
    | 'PRINCIPAL_INVALID'
    | 'PRINCIPAL_OUT_OF_RANGE'
    | 'TENOR_OUT_OF_RANGE'
    | 'QUOTE_REQUIRED'
    | 'INCOME_INVALID'
    | 'AFFORDABILITY_CAP_EXCEEDED'
    | 'INVALID_EMPLOYMENT_STATUS'
    | 'INVALID_PURPOSE';
  errorMessage: string | null;
}

/**
 * Validates customer loan application parameters in exact integer kobo prior to review/submission.
 * Always relies on server-returned `quote.monthlyInstallmentKobo` for the DTI affordability check.
 */
export function validateLoanApplicationInput(
  input: LoanApplicationValidationInput
): LoanApplicationValidationResult {
  const { product, principalRaw, tenorMonths, monthlyIncomeRaw, employmentStatus, purpose, eligibility, quote } =
    input;

  if (!product) {
    return {
      isValid: false,
      principalKobo: 0,
      monthlyIncomeKobo: 0,
      debtToIncomeBps: null,
      errorCode: 'NO_PRODUCT',
      errorMessage: 'Select a credit product to continue.',
    };
  }

  const parsedPrincipal = parseNairaInputToKobo(principalRaw);
  const parsedIncome = parseNairaInputToKobo(monthlyIncomeRaw);
  const principalKobo = parsedPrincipal ?? 0;
  const monthlyIncomeKobo = parsedIncome ?? 0;
  const debtToIncomeBps =
    quote && monthlyIncomeKobo > 0
      ? computeDebtToIncomeBps(quote.monthlyInstallmentKobo, monthlyIncomeKobo)
      : null;

  if (!eligibility.hasActiveWallet) {
    return {
      isValid: false,
      principalKobo,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'WALLET_REQUIRED',
      errorMessage: 'Activate your NGN wallet before submitting a credit application.',
    };
  }

  if (eligibility.hasOpenLoan) {
    return {
      isValid: false,
      principalKobo,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'OPEN_LOAN_EXISTS',
      errorMessage: 'You already have an active or pending credit facility.',
    };
  }

  if (!eligibility.eligibleProductCodes.includes(product.code)) {
    return {
      isValid: false,
      principalKobo,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'KYC_TIER_INSUFFICIENT',
      errorMessage: `${product.name} requires ${product.minKycTier.replace('_', ' ')} KYC verification.`,
    };
  }

  if (parsedPrincipal === null || parsedPrincipal <= 0) {
    return {
      isValid: false,
      principalKobo: 0,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'PRINCIPAL_INVALID',
      errorMessage: 'Enter a valid loan amount in Naira.',
    };
  }

  if (parsedPrincipal < product.minPrincipalKobo || parsedPrincipal > product.maxPrincipalKobo) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'PRINCIPAL_OUT_OF_RANGE',
      errorMessage: `Amount for ${product.name} must be between ${formatKoboToNgn(
        product.minPrincipalKobo
      )} and ${formatKoboToNgn(product.maxPrincipalKobo)}.`,
    };
  }

  if (
    !Number.isSafeInteger(tenorMonths) ||
    tenorMonths < product.minTenorMonths ||
    tenorMonths > product.maxTenorMonths
  ) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'TENOR_OUT_OF_RANGE',
      errorMessage: `Tenor for ${product.name} must be between ${product.minTenorMonths} and ${product.maxTenorMonths} months.`,
    };
  }

  if (!quote || quote.product.code !== product.code || quote.principalKobo !== parsedPrincipal || quote.tenorMonths !== tenorMonths) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo,
      debtToIncomeBps,
      errorCode: 'QUOTE_REQUIRED',
      errorMessage: 'Waiting for authoritative server quote for these loan terms.',
    };
  }

  if (parsedIncome === null || parsedIncome <= 0) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo: 0,
      debtToIncomeBps: null,
      errorCode: 'INCOME_INVALID',
      errorMessage: 'Enter your monthly income in Naira to check affordability.',
    };
  }

  if (debtToIncomeBps !== null && debtToIncomeBps > MAX_DEBT_TO_INCOME_BPS) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo: parsedIncome,
      debtToIncomeBps,
      errorCode: 'AFFORDABILITY_CAP_EXCEEDED',
      errorMessage: `Monthly installment (${formatKoboToNgn(
        quote.monthlyInstallmentKobo
      )}) exceeds the 60% responsible affordability cap. Reduce the loan amount or choose a longer tenor.`,
    };
  }

  if (!ALLOWED_EMPLOYMENT_STATUS_SET.has(employmentStatus)) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo: parsedIncome,
      debtToIncomeBps,
      errorCode: 'INVALID_EMPLOYMENT_STATUS',
      errorMessage: 'Select a valid employment or income profile.',
    };
  }

  const trimmedPurpose = purpose.trim();
  if (trimmedPurpose.length < LOAN_PURPOSE_MIN_LENGTH || trimmedPurpose.length > LOAN_PURPOSE_MAX_LENGTH) {
    return {
      isValid: false,
      principalKobo: parsedPrincipal,
      monthlyIncomeKobo: parsedIncome,
      debtToIncomeBps,
      errorCode: 'INVALID_PURPOSE',
      errorMessage: `Describe the purpose of the facility (${LOAN_PURPOSE_MIN_LENGTH} to ${LOAN_PURPOSE_MAX_LENGTH} characters).`,
    };
  }

  return {
    isValid: true,
    principalKobo: parsedPrincipal,
    monthlyIncomeKobo: parsedIncome,
    debtToIncomeBps,
    errorCode: null,
    errorMessage: null,
  };
}

export interface LoanRepaymentValidationInput {
  loan: LoanFacility;
  rawAmountNgn: string;
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
}

export interface LoanRepaymentValidationResult {
  isValid: boolean;
  amountKobo: number;
  previewInterestPaidKobo: number;
  previewPrincipalPaidKobo: number;
  projectedLoanRemainingKobo: number;
  projectedWalletBalanceAfterKobo: number;
  willSettleInFull: boolean;
  errorCode:
    | null
    | 'LOAN_NOT_ACTIVE'
    | 'WALLET_INACTIVE'
    | 'AMOUNT_EMPTY'
    | 'AMOUNT_INVALID'
    | 'REPAYMENT_EXCEEDS_BALANCE'
    | 'INSUFFICIENT_WALLET_BALANCE';
  errorMessage: string | null;
}

/**
 * Validates a manual wallet repayment in exact integer kobo and mirrors
 * backend interest-first allocation (`loanStore.ts:1071-1072`).
 */
export function validateLoanRepaymentInput(
  input: LoanRepaymentValidationInput
): LoanRepaymentValidationResult {
  const { loan, rawAmountNgn, hasActiveWallet, walletBalanceKobo } = input;
  const totalOutstanding = loan.totalOutstandingKobo;

  if (loan.status !== 'ACTIVE' || totalOutstanding <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      previewInterestPaidKobo: 0,
      previewPrincipalPaidKobo: 0,
      projectedLoanRemainingKobo: totalOutstanding,
      projectedWalletBalanceAfterKobo: walletBalanceKobo,
      willSettleInFull: false,
      errorCode: 'LOAN_NOT_ACTIVE',
      errorMessage: 'Only active credit facilities with an outstanding balance accept repayments.',
    };
  }

  if (!hasActiveWallet) {
    return {
      isValid: false,
      amountKobo: 0,
      previewInterestPaidKobo: 0,
      previewPrincipalPaidKobo: 0,
      projectedLoanRemainingKobo: totalOutstanding,
      projectedWalletBalanceAfterKobo: walletBalanceKobo,
      willSettleInFull: false,
      errorCode: 'WALLET_INACTIVE',
      errorMessage: 'Your NGN wallet must be active to post a loan repayment.',
    };
  }

  const cleaned = rawAmountNgn.replace(/,/g, '').trim();
  if (!cleaned) {
    return {
      isValid: false,
      amountKobo: 0,
      previewInterestPaidKobo: 0,
      previewPrincipalPaidKobo: 0,
      projectedLoanRemainingKobo: totalOutstanding,
      projectedWalletBalanceAfterKobo: walletBalanceKobo,
      willSettleInFull: false,
      errorCode: 'AMOUNT_EMPTY',
      errorMessage: 'Enter a repayment amount in Naira.',
    };
  }

  const amountKobo = parseNairaInputToKobo(cleaned);
  if (amountKobo === null || amountKobo <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      previewInterestPaidKobo: 0,
      previewPrincipalPaidKobo: 0,
      projectedLoanRemainingKobo: totalOutstanding,
      projectedWalletBalanceAfterKobo: walletBalanceKobo,
      willSettleInFull: false,
      errorCode: 'AMOUNT_INVALID',
      errorMessage: 'Enter a valid positive amount with up to 2 decimal places.',
    };
  }

  const previewInterestPaidKobo = Math.min(amountKobo, loan.interestOutstandingKobo);
  const previewPrincipalPaidKobo = Math.max(0, amountKobo - previewInterestPaidKobo);
  const projectedLoanRemainingKobo = Math.max(0, totalOutstanding - amountKobo);
  const projectedWalletBalanceAfterKobo = walletBalanceKobo - amountKobo;
  const willSettleInFull = amountKobo === totalOutstanding;

  if (amountKobo > totalOutstanding) {
    return {
      isValid: false,
      amountKobo,
      previewInterestPaidKobo,
      previewPrincipalPaidKobo,
      projectedLoanRemainingKobo: 0,
      projectedWalletBalanceAfterKobo,
      willSettleInFull: false,
      errorCode: 'REPAYMENT_EXCEEDS_BALANCE',
      errorMessage: `Repayment cannot exceed your remaining balance of ${formatKoboToNgn(
        totalOutstanding
      )}.`,
    };
  }

  if (amountKobo > walletBalanceKobo) {
    return {
      isValid: false,
      amountKobo,
      previewInterestPaidKobo,
      previewPrincipalPaidKobo,
      projectedLoanRemainingKobo,
      projectedWalletBalanceAfterKobo,
      willSettleInFull,
      errorCode: 'INSUFFICIENT_WALLET_BALANCE',
      errorMessage: `Insufficient NGN wallet balance. Available: ${formatKoboToNgn(
        walletBalanceKobo
      )}.`,
    };
  }

  return {
    isValid: true,
    amountKobo,
    previewInterestPaidKobo,
    previewPrincipalPaidKobo,
    projectedLoanRemainingKobo,
    projectedWalletBalanceAfterKobo,
    willSettleInFull,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Returns the exact remaining integer kobo due on the next unpaid or partial installment.
 */
export function getNextInstallmentDueKobo(loan: LoanFacility): number {
  if (loan.status !== 'ACTIVE' || loan.totalOutstandingKobo <= 0) return 0;
  const nextOpen: LoanInstallment | undefined = loan.installments?.find(
    (inst) => inst.status !== 'PAID'
  );
  if (!nextOpen) return loan.totalOutstandingKobo;
  const installmentRemaining = Math.max(
    0,
    nextOpen.totalDueKobo - nextOpen.principalPaidKobo - nextOpen.interestPaidKobo
  );
  return Math.min(loan.totalOutstandingKobo, installmentRemaining || loan.totalOutstandingKobo);
}

/**
 * Computes integer repayment completion percentage (0–100) for an active or repaid loan.
 */
export function getLoanRepaymentProgressPercent(loan: LoanFacility): number {
  if (loan.status === 'REPAID') return 100;
  if (loan.status !== 'ACTIVE' || loan.totalRepayableKobo <= 0) return 0;
  const paidKobo = loan.principalPaidKobo + loan.interestPaidKobo;
  return Math.min(100, Math.max(0, Math.round((paidKobo / loan.totalRepayableKobo) * 100)));
}

/**
 * Converts exact integer kobo to a clean Naira input string (e.g., 500000 -> "5000", 500050 -> "5000.50").
 */
export function koboToCleanNairaString(kobo: number): string {
  if (!Number.isSafeInteger(kobo) || kobo <= 0) return '';
  const whole = Math.floor(kobo / 100);
  const rem = kobo % 100;
  return rem === 0 ? String(whole) : `${whole}.${String(rem).padStart(2, '0')}`;
}

/**
 * Filters customer loan facilities by status and search query.
 */
export function filterLoanFacilities(
  loans: ReadonlyArray<LoanFacility>,
  statusFilter: LoanFacilityStatusFilter,
  query: string
): LoanFacility[] {
  const q = query.trim().toLowerCase();
  return loans.filter((loan) => {
    if (statusFilter !== 'ALL' && loan.status !== statusFilter) return false;
    if (!q) return true;
    const haystack = [loan.reference, loan.productName, loan.purpose, loan.status]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export interface FlattenedLoanRepayment extends LoanRepaymentEvent {
  loanReference: string;
  productName: string;
}

/**
 * Collects all posted repayment events across all customer loans, sorted newest-first.
 */
export function collectLoanRepaymentHistory(
  loans: ReadonlyArray<LoanFacility>
): FlattenedLoanRepayment[] {
  const rows: FlattenedLoanRepayment[] = [];
  for (const loan of loans) {
    for (const rep of loan.repayments ?? []) {
      rows.push({
        ...rep,
        loanReference: loan.reference,
        productName: loan.productName,
      });
    }
  }
  return rows.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Maps an HTTP/network mutation result strictly to authoritative UI states.
 * Guarantees timeouts, dropped connections, or unreadable responses NEVER become SUCCESS.
 */
export function normalizeLoanMutationOutcome(params: {
  networkError?: boolean;
  httpOk?: boolean;
  payloadSuccess?: boolean;
}): Exclude<LoanMutationOutcomeStatus, 'IDLE' | 'PROCESSING'> {
  if (params.networkError) return 'UNCERTAIN';
  if (params.httpOk === true && params.payloadSuccess === true) return 'SUCCESS';
  return 'FAILED';
}

export function buildLoanIdempotencyKey(prefix: 'loan_apply' | 'loan_repay'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatLoanDate(iso: string | null): string {
  if (!iso) return '—';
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

export function formatLoanDateTime(iso: string | null): string {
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

export function isProductEligible(
  productCode: LoanProductCode,
  eligibility: LoanEligibilitySummary
): boolean {
  return eligibility.eligibleProductCodes.includes(productCode);
}
