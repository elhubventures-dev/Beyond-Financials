/**
 * Beyond Financials - Financial Core & Double-Entry Ledger Types
 *
 * Monetary Precision Guarantee:
 * - All monetary values are stored and calculated strictly as integer minor units (kobo).
 * - ₦1.00 = 100 kobo. Floating-point arithmetic is never used for balances or postings.
 *
 * Double-Entry Invariant:
 * - Every ledger transaction must contain at least 2 entries where SUM(DEBIT) === SUM(CREDIT).
 * - Ledger transactions and entries are immutable; corrections use compensating REVERSAL journals.
 */

import { KycTier, KycTierLimits } from './kyc';

export enum LedgerAccountType {
  ASSET = 'ASSET',
  LIABILITY = 'LIABILITY',
  REVENUE = 'REVENUE',
  EXPENSE = 'EXPENSE',
}

export enum EntryDirection {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
}

export enum LedgerAccountStatus {
  ACTIVE = 'ACTIVE',
  FROZEN = 'FROZEN',
  CLOSED = 'CLOSED',
}

export enum LedgerTransactionType {
  SETTLEMENT_CREDIT = 'SETTLEMENT_CREDIT',
  SETTLEMENT_DEBIT = 'SETTLEMENT_DEBIT',
  P2P_TRANSFER = 'P2P_TRANSFER',
  SAVINGS_DEPOSIT = 'SAVINGS_DEPOSIT',
  SAVINGS_WITHDRAWAL = 'SAVINGS_WITHDRAWAL',
  PAYOUT_HOLD = 'PAYOUT_HOLD',
  PAYOUT_SETTLEMENT = 'PAYOUT_SETTLEMENT',
  PAYOUT_REFUND = 'PAYOUT_REFUND',
  LOAN_DISBURSEMENT = 'LOAN_DISBURSEMENT',
  LOAN_REPAYMENT = 'LOAN_REPAYMENT',
  BILL_PAYMENT = 'BILL_PAYMENT',
  BILL_REFUND = 'BILL_REFUND',
  INVESTMENT_SUBSCRIPTION = 'INVESTMENT_SUBSCRIPTION',
  INVESTMENT_REDEMPTION = 'INVESTMENT_REDEMPTION',
  INVESTMENT_YIELD = 'INVESTMENT_YIELD',
  FEE_CHARGE = 'FEE_CHARGE',
  REVERSAL = 'REVERSAL',
}

export enum LedgerTransactionStatus {
  POSTED = 'POSTED',
  REVERSED = 'REVERSED',
}

export const SYSTEM_ACCOUNT_CODES = {
  SETTLEMENT_POOL_NGN: 'SYS_SETTLEMENT_POOL_NGN',
  FEE_INCOME_NGN: 'SYS_FEE_INCOME_NGN',
  SUSPENSE_NGN: 'SYS_SUSPENSE_NGN',
  SAVINGS_CUSTODY_NGN: 'SYS_SAVINGS_CUSTODY_NGN',
  LOANS_RECEIVABLE_NGN: 'SYS_LOANS_RECEIVABLE_NGN',
  INTEREST_INCOME_NGN: 'SYS_INTEREST_INCOME_NGN',
  BILL_SETTLEMENT_NGN: 'SYS_BILL_SETTLEMENT_NGN',
  INVESTMENT_CUSTODY_NGN: 'SYS_INVESTMENT_CUSTODY_NGN',
  INVESTMENT_YIELD_EXPENSE_NGN: 'SYS_INVESTMENT_YIELD_EXPENSE_NGN',
} as const;

export const NORMAL_BALANCE_BY_TYPE: Record<LedgerAccountType, EntryDirection> = {
  [LedgerAccountType.ASSET]: EntryDirection.DEBIT,
  [LedgerAccountType.EXPENSE]: EntryDirection.DEBIT,
  [LedgerAccountType.LIABILITY]: EntryDirection.CREDIT,
  [LedgerAccountType.REVENUE]: EntryDirection.CREDIT,
};

export interface LedgerAccountEntity {
  id: string;
  accountNumber: string;
  code: string | null;
  userId: string | null;
  accountType: LedgerAccountType;
  normalBalance: EntryDirection;
  currency: 'NGN';
  status: LedgerAccountStatus;
  balanceKobo: number;
  holdKobo: number;
  isSystem: boolean;
  label: string;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntryRecord {
  id: string;
  transactionId: string;
  accountId: string;
  accountNumber?: string;
  accountLabel?: string;
  direction: EntryDirection;
  amountKobo: number;
  balanceAfterKobo: number;
  entryIndex: number;
  narration: string;
  createdAt: string;
}

export interface LedgerTransactionRecord {
  id: string;
  reference: string;
  idempotencyKey: string | null;
  transactionType: LedgerTransactionType;
  status: LedgerTransactionStatus;
  currency: 'NGN';
  amountKobo: number;
  feeKobo: number;
  narration: string;
  initiatedBy: string;
  reversesTransactionId: string | null;
  reversedByTransactionId?: string | null;
  metadata: Record<string, unknown>;
  postedAt: string;
  createdAt: string;
  entries?: LedgerEntryRecord[];
}

export interface CustomerStatementEntry {
  entryId: string;
  transactionId: string;
  reference: string;
  transactionType: LedgerTransactionType;
  status: LedgerTransactionStatus;
  direction: EntryDirection;
  amountKobo: number;
  feeKobo: number;
  balanceAfterKobo: number;
  narration: string;
  counterpartyLabel: string | null;
  postedAt: string;
}

export interface BeneficiaryRecord {
  id: string;
  userId: string;
  nickname: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  targetAccountId: string;
  createdAt: string;
}

export interface WalletOverviewResponse {
  eligibleForWallet: boolean;
  kycTier: KycTier;
  kycLimits: KycTierLimits;
  wallet: LedgerAccountEntity | null;
  availableBalanceKobo: number;
  dailyOutgoingUsedKobo: number;
  dailyOutgoingRemainingKobo: number;
  recentEntries: CustomerStatementEntry[];
  beneficiaries: BeneficiaryRecord[];
}

export interface TrialBalanceReport {
  currency: 'NGN';
  generatedAt: string;
  isBalanced: boolean;
  totalDebitsKobo: number;
  totalCreditsKobo: number;
  discrepancyKobo: number;
  totalsByTypeKobo: Record<LedgerAccountType, number>;
  /** Accounting equation check: (Assets + Expenses) - (Liabilities + Revenue) must equal 0 */
  accountingEquationDeltaKobo: number;
  totalPostedTransactions: number;
  totalCustomerWallets: number;
  totalCustomerLiabilityKobo: number;
  systemAccounts: LedgerAccountEntity[];
}

export interface JournalLineInput {
  accountId: string;
  direction: EntryDirection;
  amountKobo: number;
  narration?: string;
}
