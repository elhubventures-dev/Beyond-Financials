/**
 * Beyond Financials - Savings Vaults & External Payment Rails Types (Step 4)
 *
 * Monetary & Regulatory Boundaries:
 * - All balances, targets, and fees are stored strictly as integer minor units (kobo).
 * - Savings Vaults are backed 1:1 by the `SYS_SAVINGS_CUSTODY_NGN` liability GL account.
 * - Interest/yield rates are NOT fabricated; vaults operate as disciplined goal & locked savings.
 * - External payment/virtual-account rails default to `disabled` until partner credentials are configured.
 */

export enum SavingsVaultType {
  FLEXIBLE = 'FLEXIBLE',
  LOCKED = 'LOCKED',
}

export enum SavingsVaultStatus {
  ACTIVE = 'ACTIVE',
  CLOSED = 'CLOSED',
}

export interface SavingsVaultEntity {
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

export interface SavingsOverviewResponse {
  eligible: boolean;
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
  totalSavedKobo: number;
  activeVaultCount: number;
  vaults: SavingsVaultEntity[];
  recentVaultActivity: Array<{
    transactionId: string;
    reference: string;
    transactionType: string;
    vaultId: string | null;
    vaultName: string | null;
    amountKobo: number;
    feeKobo: number;
    narration: string;
    postedAt: string;
  }>;
}

export enum PayoutRequestStatus {
  PENDING_REVIEW = 'PENDING_REVIEW',
  SETTLED = 'SETTLED',
  REJECTED = 'REJECTED',
}

export interface PayoutRequestEntity {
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
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentWebhookEventRecord {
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

export interface PaymentRailStatusResponse {
  provider: 'disabled' | 'paystack';
  webhookConfigured: boolean;
  externalFundingEnabled: boolean;
  externalPayoutFeeKobo: number;
  supportedBanks: Array<{ code: string; name: string }>;
  notice: string;
}

export const NIGERIAN_BANKS: ReadonlyArray<{ code: string; name: string }> = [
  { code: '044', name: 'Access Bank' },
  { code: '058', name: 'Guaranty Trust Bank (GTBank)' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '057', name: 'Zenith Bank' },
  { code: '033', name: 'United Bank for Africa (UBA)' },
  { code: '214', name: 'First City Monument Bank (FCMB)' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '232', name: 'Sterling Bank' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '035', name: 'Wema Bank' },
  { code: '101', name: 'Providus Bank' },
  { code: '090267', name: 'Kuda Microfinance Bank' },
  { code: '999992', name: 'OPay Digital Services' },
  { code: '999991', name: 'PalmPay' },
];

export const EXTERNAL_PAYOUT_FEE_KOBO = 2500; // ₦25.00 flat settlement fee
export const LOCKED_VAULT_EARLY_BREAK_BPS = 200; // 2.00% early break fee on locked vaults
