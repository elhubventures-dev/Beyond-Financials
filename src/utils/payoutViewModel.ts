/**
 * Beyond Financials - External Bank Payouts View-Model Helpers (Phase 3B)
 *
 * Pure, deterministic helpers strictly aligned with server/routes/payments.ts and
 * server/services/payoutStore.ts. All bank lists, settlement fees, limits, and
 * balances come from authoritative backend responses — never fabricated on the client.
 */

import { LedgerAccountStatus, formatKoboToNgn } from '../types/ledger';
import { PayoutRequest, PayoutRequestStatus } from '../types/savingsPayments';
import { BadgeVariant } from '../components/ui/Badge';
import { parseNairaInputToKobo } from './walletTransferViewModel';

export type PayoutStep = 'destination' | 'amount' | 'review' | 'result';

export type PayoutSubmissionOutcome = 'QUEUED' | 'SETTLED' | 'DECLINED' | 'UNCERTAIN';

export type PayoutHistoryStatusFilter = 'ALL' | PayoutRequestStatus;

export interface SupportedBank {
  code: string;
  name: string;
}

export interface PayoutDestinationValidationInput {
  bankCode: string;
  supportedBanks: SupportedBank[];
  accountNumber: string;
  accountName: string;
}

export interface PayoutDestinationValidationResult {
  isValid: boolean;
  selectedBank: SupportedBank | null;
  cleanAccountNumber: string;
  cleanAccountName: string;
  bankError: string | null;
  accountNumberError: string | null;
  accountNameError: string | null;
}

export interface PayoutAmountValidationInput {
  rawAmount: string;
  feeKobo: number | null | undefined;
  availableBalanceKobo: number;
  singleTransactionLimitKobo: number;
  dailyOutgoingRemainingKobo: number;
  walletStatus: LedgerAccountStatus;
  eligibleForWallet: boolean;
}

export interface PayoutAmountValidationResult {
  isValid: boolean;
  amountKobo: number;
  feeKobo: number | null;
  totalDebitKobo: number | null;
  errorCode:
    | null
    | 'FEE_UNAVAILABLE'
    | 'KYC_REQUIRED'
    | 'WALLET_RESTRICTED'
    | 'EMPTY'
    | 'INVALID_FORMAT'
    | 'NON_POSITIVE'
    | 'INSUFFICIENT_BALANCE'
    | 'EXCEEDS_SINGLE_LIMIT'
    | 'EXCEEDS_DAILY_LIMIT';
  errorMessage: string | null;
}

export interface PayoutStatusMeta {
  label: string;
  shortLabel: string;
  badgeVariant: BadgeVariant;
  description: string;
  documentTitle: string;
  actionLabel: string;
  isSettledReceipt: boolean;
}

/**
 * Validates external Nigerian bank payout destination inputs against the
 * authoritative supported bank list and backend NUBAN / name rules.
 */
export function validateExternalPayoutDestination(
  input: PayoutDestinationValidationInput
): PayoutDestinationValidationResult {
  const cleanBankCode = input.bankCode.trim();
  const selectedBank = input.supportedBanks.find((b) => b.code === cleanBankCode) || null;
  const cleanAccountNumber = input.accountNumber.replace(/\D/g, '').slice(0, 10);
  const cleanAccountName = input.accountName.trim();

  let bankError: string | null = null;
  if (input.supportedBanks.length === 0) {
    bankError = 'Supported bank directory is currently unavailable.';
  } else if (!selectedBank) {
    bankError = 'Select a destination bank from the supported settlement directory.';
  }

  let accountNumberError: string | null = null;
  if (!cleanAccountNumber) {
    accountNumberError = 'Enter the recipient 10-digit NUBAN account number.';
  } else if (!/^\d{10}$/.test(cleanAccountNumber)) {
    accountNumberError = 'Nigerian NUBAN account numbers must be exactly 10 digits.';
  }

  let accountNameError: string | null = null;
  if (!cleanAccountName) {
    accountNameError = 'Enter the exact account holder full name as registered with the bank.';
  } else if (cleanAccountName.length < 3) {
    accountNameError = 'Account holder full name must be at least 3 characters.';
  } else if (cleanAccountName.length > 100) {
    accountNameError = 'Account holder name cannot exceed 100 characters.';
  }

  return {
    isValid: !bankError && !accountNumberError && !accountNameError,
    selectedBank,
    cleanAccountNumber,
    cleanAccountName,
    bankError,
    accountNumberError,
    accountNameError,
  };
}

/**
 * Validates external bank payout amount against authoritative wallet balance,
 * authoritative server-supplied fee, single-transaction KYC limit, and fee-inclusive
 * daily outgoing remaining limit (mirroring server/services/payoutStore.ts).
 */
export function validateExternalPayoutAmount(
  input: PayoutAmountValidationInput
): PayoutAmountValidationResult {
  if (
    typeof input.feeKobo !== 'number' ||
    !Number.isSafeInteger(input.feeKobo) ||
    input.feeKobo < 0
  ) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: null,
      totalDebitKobo: null,
      errorCode: 'FEE_UNAVAILABLE',
      errorMessage: 'Authoritative settlement fee is unavailable. Refresh rail status to continue.',
    };
  }

  const feeKobo = input.feeKobo;

  if (!input.eligibleForWallet || input.singleTransactionLimitKobo <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'KYC_REQUIRED',
      errorMessage: 'Complete Tier 1 KYC verification before requesting external bank payouts.',
    };
  }

  if (input.walletStatus !== 'ACTIVE') {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'WALLET_RESTRICTED',
      errorMessage: `Your wallet is currently ${input.walletStatus.toLowerCase()} and cannot initiate payouts.`,
    };
  }

  const trimmed = input.rawAmount.replace(/,/g, '').trim();
  if (!trimmed) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'EMPTY',
      errorMessage: 'Enter a payout amount in Naira to continue.',
    };
  }

  const amountKobo = parseNairaInputToKobo(trimmed);
  if (amountKobo === null) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'INVALID_FORMAT',
      errorMessage: 'Enter a valid positive Naira amount (up to 2 decimal places).',
    };
  }

  if (amountKobo <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'NON_POSITIVE',
      errorMessage: 'Payout amount must be greater than ₦0.00.',
    };
  }

  const totalDebitKobo = amountKobo + feeKobo;

  if (totalDebitKobo > input.availableBalanceKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      errorCode: 'INSUFFICIENT_BALANCE',
      errorMessage: `Insufficient balance for principal + ${formatKoboToNgn(feeKobo)} fee. Available: ${formatKoboToNgn(input.availableBalanceKobo)}.`,
    };
  }

  if (amountKobo > input.singleTransactionLimitKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      errorCode: 'EXCEEDS_SINGLE_LIMIT',
      errorMessage: `Principal exceeds your single-transaction KYC limit of ${formatKoboToNgn(input.singleTransactionLimitKobo)}.`,
    };
  }

  if (totalDebitKobo > input.dailyOutgoingRemainingKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      errorCode: 'EXCEEDS_DAILY_LIMIT',
      errorMessage: `Total debit (including ${formatKoboToNgn(feeKobo)} fee) exceeds your remaining daily limit of ${formatKoboToNgn(input.dailyOutgoingRemainingKobo)}.`,
    };
  }

  return {
    isValid: true,
    amountKobo,
    feeKobo,
    totalDebitKobo,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Masks a 10-digit NUBAN for review/history display (e.g. 012••••789).
 */
export function maskNubanAccountNumber(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, '');
  if (digits.length !== 10) return accountNumber;
  return `${digits.slice(0, 3)}••••${digits.slice(7)}`;
}

/**
 * Maps authoritative backend PayoutRequestStatus values to honest UI labels.
 * Guarantees PENDING_REVIEW is never represented as settled or bank-completed.
 */
export function getPayoutStatusMeta(status: PayoutRequestStatus): PayoutStatusMeta {
  switch (status) {
    case 'SETTLED':
      return {
        label: 'Settled & Confirmed',
        shortLabel: 'Settled',
        badgeVariant: 'emerald',
        description:
          'Treasury confirmed external bank settlement and recorded the settlement reference.',
        documentTitle: 'External Bank Settlement Receipt',
        actionLabel: 'View Settlement Receipt',
        isSettledReceipt: true,
      };
    case 'REJECTED':
      return {
        label: 'Rejected & Refunded',
        shortLabel: 'Rejected',
        badgeVariant: 'rose',
        description:
          'Treasury declined this payout request and refunded both principal and settlement fee to your NGN wallet.',
        documentTitle: 'Payout Rejection & Refund Notice',
        actionLabel: 'View Refund Notice',
        isSettledReceipt: false,
      };
    case 'PENDING_REVIEW':
    default:
      return {
        label: 'Awaiting Treasury Review',
        shortLabel: 'Pending Review',
        badgeVariant: 'amber',
        description:
          'Funds are securely held in suspense pending manual Finance/Treasury verification and bank settlement.',
        documentTitle: 'Payout Request Acknowledgement',
        actionLabel: 'View Acknowledgement',
        isSettledReceipt: false,
      };
  }
}

/**
 * Normalizes a POST /api/payments/payouts response into an honest UI outcome.
 * - Network/timeout errors strictly map to UNCERTAIN (never QUEUED or SETTLED).
 * - HTTP 200/201 with status PENDING_REVIEW strictly maps to QUEUED (never SETTLED).
 * - Only an authoritative backend status === 'SETTLED' maps to SETTLED.
 */
export function normalizePayoutSubmissionOutcome(params: {
  networkError?: boolean;
  httpOk?: boolean;
  payloadSuccess?: boolean;
  payoutStatus?: PayoutRequestStatus | null;
}): PayoutSubmissionOutcome {
  if (params.networkError) {
    return 'UNCERTAIN';
  }
  if (params.httpOk === true && params.payloadSuccess === true) {
    if (params.payoutStatus === 'SETTLED') {
      return 'SETTLED';
    }
    if (params.payoutStatus === 'REJECTED') {
      return 'DECLINED';
    }
    return 'QUEUED';
  }
  return 'DECLINED';
}

/**
 * Filters a customer's payout request history by authoritative status and search query.
 */
export function filterPayoutHistory(
  payouts: PayoutRequest[],
  statusFilter: PayoutHistoryStatusFilter,
  query: string
): PayoutRequest[] {
  const q = query.trim().toLowerCase();
  return payouts.filter((po) => {
    if (statusFilter !== 'ALL' && po.status !== statusFilter) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      po.reference,
      po.bankName,
      po.bankCode,
      po.destinationAccountNumber,
      po.destinationAccountName,
      po.narration,
      po.externalReference || '',
      po.rejectionReason || '',
      formatKoboToNgn(po.amountKobo),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Computes summary counts and pending hold total strictly from authoritative payout rows.
 */
export function summarizePayoutQueue(payouts: PayoutRequest[]): {
  totalCount: number;
  pendingCount: number;
  settledCount: number;
  rejectedCount: number;
  pendingHoldKobo: number;
} {
  let pendingCount = 0;
  let settledCount = 0;
  let rejectedCount = 0;
  let pendingHoldKobo = 0;

  for (const po of payouts) {
    if (po.status === 'PENDING_REVIEW') {
      pendingCount += 1;
      pendingHoldKobo += po.amountKobo;
    } else if (po.status === 'SETTLED') {
      settledCount += 1;
    } else if (po.status === 'REJECTED') {
      rejectedCount += 1;
    }
  }

  return {
    totalCount: payouts.length,
    pendingCount,
    settledCount,
    rejectedCount,
    pendingHoldKobo,
  };
}

/**
 * Generates a unique single-intent idempotency key for POST /api/payments/payouts.
 */
export function buildPayoutIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bf_po_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
