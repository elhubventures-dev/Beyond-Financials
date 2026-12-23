/**
 * Beyond Financials - Frontend Savings Vaults & External Payment Rails Types (Step 4)
 */

export type SavingsVaultType = 'FLEXIBLE' | 'LOCKED';
export type SavingsVaultStatus = 'ACTIVE' | 'CLOSED';

export interface SavingsVault {
  id: string;
  userId: string;
  name: string;
  category: string;
  vaultType: SavingsVaultType;
  status: SavingsVaultStatus;
  currency: 'NGN';
  balanceKobo: number;
  targetKobo: number | null;
  lockUntil: string | null;
  earlyBreakFeeBps: number;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
}

export interface SavingsActivityItem {
  transactionId: string;
  reference: string;
  transactionType: string;
  vaultId: string | null;
  vaultName: string | null;
  amountKobo: number;
  feeKobo: number;
  narration: string;
  postedAt: string;
}

export interface SavingsOverview {
  eligible: boolean;
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
  totalSavedKobo: number;
  activeVaultCount: number;
  vaults: SavingsVault[];
  recentVaultActivity: SavingsActivityItem[];
}

export type PayoutRequestStatus = 'PENDING_REVIEW' | 'SETTLED' | 'REJECTED';

export interface PayoutRequest {
  id: string;
  reference: string;
  userId: string;
  walletAccountId: string;
  walletAccountNumber: string;
  ownerName?: string;
  ownerEmail?: string;
  bankCode: string;
  bankName: string;
  destinationAccountNumber: string;
  destinationAccountName: string;
  currency: 'NGN';
  amountKobo: number;
  feeKobo: number;
  narration: string;
  status: PayoutRequestStatus;
  holdTransactionId: string;
  settlementTransactionId: string | null;
  externalReference: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentRailStatus {
  provider: 'disabled' | 'paystack';
  webhookConfigured: boolean;
  externalFundingEnabled: boolean;
  externalPayoutFeeKobo: number;
  supportedBanks: Array<{ code: string; name: string }>;
  notice: string;
}

export interface PaymentWebhookEvent {
  id: string;
  provider: string;
  providerEventId: string;
  eventType: string;
  status: 'PROCESSED' | 'IGNORED' | 'FAILED';
  ledgerTransactionId: string | null;
  targetUserId: string | null;
  amountKobo: number | null;
  errorMessage: string | null;
  receivedAt: string;
  processedAt: string | null;
}

export interface SavingsReconciliation {
  vaultSumKobo: number;
  custodyGlKobo: number;
  deltaKobo: number;
  isReconciled: boolean;
}
