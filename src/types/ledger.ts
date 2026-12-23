/**
 * Beyond Financials - Frontend Financial Core & Double-Entry Ledger Types
 */

import { KycTier, KycTierLimits } from './kyc';

export type LedgerAccountType = 'ASSET' | 'LIABILITY' | 'REVENUE' | 'EXPENSE';
export type EntryDirection = 'DEBIT' | 'CREDIT';
export type LedgerAccountStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';
export type LedgerTransactionType =
  | 'SETTLEMENT_CREDIT'
  | 'SETTLEMENT_DEBIT'
  | 'P2P_TRANSFER'
  | 'SAVINGS_DEPOSIT'
  | 'SAVINGS_WITHDRAWAL'
  | 'PAYOUT_HOLD'
  | 'PAYOUT_SETTLEMENT'
  | 'PAYOUT_REFUND'
  | 'LOAN_DISBURSEMENT'
  | 'LOAN_REPAYMENT'
  | 'BILL_PAYMENT'
  | 'BILL_REFUND'
  | 'INVESTMENT_SUBSCRIPTION'
  | 'INVESTMENT_REDEMPTION'
  | 'INVESTMENT_YIELD'
  | 'FEE_CHARGE'
  | 'REVERSAL';
export type LedgerTransactionStatus = 'POSTED' | 'REVERSED';

export interface LedgerAccount {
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
  ownerEmail?: string | null;
  kycTier?: KycTier | null;
  createdAt: string;
  updatedAt: string;
}

export interface LedgerEntry {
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

export interface LedgerTransaction {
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
  metadata: Record<string, unknown>;
  postedAt: string;
  createdAt: string;
  entries?: LedgerEntry[];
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

export interface Beneficiary {
  id: string;
  userId: string;
  nickname: string;
  accountNumber: string;
  accountName: string;
  bankName: string;
  targetAccountId: string;
  avatarUrl?: string | null;
  createdAt: string;
}

export interface WalletOverview {
  eligibleForWallet: boolean;
  kycTier: KycTier;
  kycLimits: KycTierLimits;
  wallet: LedgerAccount | null;
  availableBalanceKobo: number;
  dailyOutgoingUsedKobo: number;
  dailyOutgoingRemainingKobo: number;
  recentEntries: CustomerStatementEntry[];
  beneficiaries: Beneficiary[];
}

export interface TrialBalanceReport {
  currency: 'NGN';
  generatedAt: string;
  isBalanced: boolean;
  totalDebitsKobo: number;
  totalCreditsKobo: number;
  discrepancyKobo: number;
  totalsByTypeKobo: Record<LedgerAccountType, number>;
  accountingEquationDeltaKobo: number;
  totalPostedTransactions: number;
  totalCustomerWallets: number;
  totalCustomerLiabilityKobo: number;
  systemAccounts: LedgerAccount[];
}

/**
 * Formats integer minor units (kobo) as Nigerian Naira (₦1,250.00) without floating-point loss.
 */
export function formatKoboToNgn(kobo: number): string {
  const negative = kobo < 0;
  const abs = Math.abs(Math.trunc(kobo));
  const naira = Math.floor(abs / 100);
  const remKobo = abs % 100;
  const formattedNaira = new Intl.NumberFormat('en-NG').format(naira);
  return `${negative ? '-' : ''}₦${formattedNaira}.${remKobo.toString().padStart(2, '0')}`;
}

export function formatTransactionTypeLabel(type: LedgerTransactionType): string {
  switch (type) {
    case 'P2P_TRANSFER':
      return 'Internal Transfer';
    case 'SETTLEMENT_CREDIT':
      return 'Settlement Credit';
    case 'SETTLEMENT_DEBIT':
      return 'Settlement Debit';
    case 'SAVINGS_DEPOSIT':
      return 'Savings Deposit';
    case 'SAVINGS_WITHDRAWAL':
      return 'Savings Withdrawal';
    case 'PAYOUT_HOLD':
      return 'Payout Hold';
    case 'PAYOUT_SETTLEMENT':
      return 'Payout Settled';
    case 'PAYOUT_REFUND':
      return 'Payout Refund';
    case 'LOAN_DISBURSEMENT':
      return 'Loan Disbursement';
    case 'LOAN_REPAYMENT':
      return 'Loan Repayment';
    case 'BILL_PAYMENT':
      return 'Bill Payment';
    case 'BILL_REFUND':
      return 'Bill Refund';
    case 'INVESTMENT_SUBSCRIPTION':
      return 'Investment Subscription';
    case 'INVESTMENT_REDEMPTION':
      return 'Investment Redemption';
    case 'INVESTMENT_YIELD':
      return 'Investment Yield';
    case 'FEE_CHARGE':
      return 'Service Fee';
    case 'REVERSAL':
      return 'Reversal';
    default:
      return type;
  }
}
