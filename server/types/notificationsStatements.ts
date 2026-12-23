/**
 * Beyond Financials - Customer Notifications & Account Statements Types (Server)
 */

import { EntryDirection, LedgerTransactionStatus, LedgerTransactionType } from './ledger';
import { LoanEntity } from './loans';

export enum NotificationCategory {
  WALLET = 'WALLET',
  SAVINGS = 'SAVINGS',
  LOANS = 'LOANS',
  BILLS = 'BILLS',
  INVESTMENTS = 'INVESTMENTS',
  KYC = 'KYC',
  SECURITY = 'SECURITY',
  SYSTEM = 'SYSTEM',
}

export enum NotificationSeverity {
  INFO = 'INFO',
  SUCCESS = 'SUCCESS',
  WARNING = 'WARNING',
  ALERT = 'ALERT',
}

export interface CustomerNotificationRecord {
  id: string;
  userId: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  actionUrl: string | null;
  reference: string | null;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  emailStatus: string | null;
  createdAt: string;
}

export interface CustomerNotificationPreferences {
  userId: string;
  emailWalletAlerts: boolean;
  emailLoanAlerts: boolean;
  emailBillReceipts: boolean;
  emailInvestmentAlerts: boolean;
  emailKycSecurityAlerts: boolean;
  inAppEnabled: boolean;
  updatedAt: string;
}

export interface WalletStatementLine {
  entryId: string;
  transactionId: string;
  postedAt: string;
  reference: string;
  transactionType: LedgerTransactionType;
  status: LedgerTransactionStatus;
  direction: EntryDirection;
  debitKobo: number;
  creditKobo: number;
  feeKobo: number;
  balanceAfterKobo: number;
  narration: string;
  counterpartyLabel: string | null;
}

export interface MonthlyWalletStatement {
  statementId: string;
  month: string; // YYYY-MM
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  generatedAt: string;
  currency: 'NGN';
  accountHolderName: string;
  accountHolderEmail: string;
  accountNumber: string;
  accountStatus: string;
  kycTier: string;
  openingBalanceKobo: number;
  totalCreditsKobo: number;
  totalDebitsKobo: number;
  totalFeesKobo: number;
  netChangeKobo: number;
  closingBalanceKobo: number;
  entryCount: number;
  isReconciled: boolean;
  verificationHash: string;
  entries: WalletStatementLine[];
}

export interface LoanStatementDocument {
  statementId: string;
  generatedAt: string;
  currency: 'NGN';
  borrowerName: string;
  borrowerEmail: string;
  loan: LoanEntity;
  totalPaidKobo: number;
  totalRemainingKobo: number;
  verificationHash: string;
}
