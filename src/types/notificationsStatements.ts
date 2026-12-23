/**
 * Beyond Financials - Customer Notifications & Account Statements Types (Frontend)
 */

export type NotificationCategory =
  | 'WALLET'
  | 'SAVINGS'
  | 'LOANS'
  | 'BILLS'
  | 'INVESTMENTS'
  | 'KYC'
  | 'SECURITY'
  | 'SYSTEM';

export type NotificationSeverity = 'INFO' | 'SUCCESS' | 'WARNING' | 'ALERT';

export interface CustomerNotification {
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

export interface NotificationPreferences {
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
  transactionType: string;
  status: string;
  direction: 'DEBIT' | 'CREDIT';
  debitKobo: number;
  creditKobo: number;
  feeKobo: number;
  balanceAfterKobo: number;
  narration: string;
  counterpartyLabel: string | null;
}

export interface MonthlyWalletStatement {
  statementId: string;
  month: string;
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
  loan: {
    id: string;
    reference: string;
    productCode: string;
    productName: string;
    status: string;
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
    purpose: string;
    disbursedAt: string | null;
    repaidAt: string | null;
    nextDueDate: string | null;
    createdAt: string;
    installments?: Array<{
      id: string;
      installmentNumber: number;
      dueDate: string;
      principalDueKobo: number;
      interestDueKobo: number;
      totalDueKobo: number;
      principalPaidKobo: number;
      interestPaidKobo: number;
      status: string;
      paidAt: string | null;
    }>;
    repayments?: Array<{
      id: string;
      ledgerTransactionId: string;
      amountKobo: number;
      principalPaidKobo: number;
      interestPaidKobo: number;
      createdAt: string;
    }>;
  };
  totalPaidKobo: number;
  totalRemainingKobo: number;
  verificationHash: string;
}

export function formatNotificationCategoryLabel(category: NotificationCategory): string {
  switch (category) {
    case 'WALLET':
      return 'Wallet';
    case 'SAVINGS':
      return 'Savings';
    case 'LOANS':
      return 'Credit & Loans';
    case 'BILLS':
      return 'Utility Bills';
    case 'INVESTMENTS':
      return 'Capital Markets';
    case 'KYC':
      return 'Identity & KYC';
    case 'SECURITY':
      return 'Security';
    default:
      return 'Platform';
  }
}
