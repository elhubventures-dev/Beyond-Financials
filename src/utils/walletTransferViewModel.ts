/**
 * Beyond Financials - Internal Wallet Transfer & Beneficiary View-Model Helpers
 *
 * Pure, deterministic helpers backing Phase 3A (Internal Wallet Transfers,
 * Beneficiary Management, and Receipt Framing). All limits, fees, and balances
 * come strictly from authoritative backend responses (WalletOverview / Ledger).
 */

import {
  Beneficiary,
  CustomerStatementEntry,
  LedgerAccountStatus,
  formatKoboToNgn,
} from '../types/ledger';

export type TransferStep = 'recipient' | 'details' | 'review' | 'confirm' | 'result';

export type TransferOutcomeStatus = 'IDLE' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'UNCERTAIN';

export type BeneficiaryChannel = 'INTERNAL' | 'EXTERNAL';
export type BeneficiaryFilterChannel = 'ALL' | BeneficiaryChannel;

export interface VerifiedRecipient {
  accountNumber: string;
  accountName: string;
  bankName: string;
  source: 'beneficiary' | 'lookup';
  beneficiaryId?: string;
  nickname?: string;
  avatarUrl?: string | null;
}

export interface TransferAmountValidationInput {
  rawAmount: string;
  availableBalanceKobo: number;
  singleTransactionLimitKobo: number;
  dailyOutgoingRemainingKobo: number;
  walletStatus: LedgerAccountStatus;
}

export interface TransferAmountValidationResult {
  isValid: boolean;
  amountKobo: number;
  feeKobo: number;
  totalDebitKobo: number;
  errorCode:
    | null
    | 'WALLET_RESTRICTED'
    | 'EMPTY'
    | 'INVALID_FORMAT'
    | 'NON_POSITIVE'
    | 'INSUFFICIENT_BALANCE'
    | 'EXCEEDS_SINGLE_LIMIT'
    | 'EXCEEDS_DAILY_LIMIT';
  errorMessage: string | null;
}

/**
 * Internal Beyond Financials P2P fee is ₦0.00 (0 kobo) per double-entry ledger contract.
 */
export const INTERNAL_P2P_FEE_KOBO = 0;

/**
 * Parses a Naira decimal string (e.g. "5000", "5000.5", "5000.50") into exact integer kobo
 * using string arithmetic to avoid IEEE-754 floating-point drift.
 * Matches server validation regex /^\d+(\.\d{1,2})?$/.
 */
export function parseNairaInputToKobo(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;

  const [wholePart, fracPart = ''] = cleaned.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);

  // Guard against unsafe integer overflow
  const wholeNum = Number(wholePart);
  const fracNum = Number(paddedFrac);
  if (!Number.isSafeInteger(wholeNum)) return null;

  const totalKobo = wholeNum * 100 + fracNum;
  if (!Number.isSafeInteger(totalKobo)) return null;
  return totalKobo;
}

/**
 * Formats user-typed Naira input safely for the amount field:
 * allows digits and a single decimal point with up to 2 decimal places.
 */
export function sanitizeNairaInput(raw: string): string {
  const stripped = raw.replace(/[^0-9.]/g, '');
  const firstDot = stripped.indexOf('.');
  if (firstDot === -1) return stripped;
  const before = stripped.slice(0, firstDot);
  const after = stripped.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
  return `${before}.${after}`;
}

/**
 * Validates an internal P2P wallet transfer amount against authoritative
 * balance, KYC single-tx limit, daily remaining limit, and wallet status.
 */
export function validateInternalTransferAmount(
  input: TransferAmountValidationInput
): TransferAmountValidationResult {
  const feeKobo = INTERNAL_P2P_FEE_KOBO;

  if (input.walletStatus !== 'ACTIVE') {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'WALLET_RESTRICTED',
      errorMessage: `Your NGN wallet is currently ${input.walletStatus.toLowerCase()} and cannot send transfers.`,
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
      errorMessage: 'Enter an amount in Naira to continue.',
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
      errorMessage: 'Enter a valid positive amount with up to 2 decimal places.',
    };
  }

  if (amountKobo <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo,
      totalDebitKobo: 0,
      errorCode: 'NON_POSITIVE',
      errorMessage: 'Transfer amount must be greater than ₦0.00.',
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
      errorMessage: `Insufficient balance. Available funds: ${formatKoboToNgn(input.availableBalanceKobo)}.`,
    };
  }

  if (input.singleTransactionLimitKobo > 0 && amountKobo > input.singleTransactionLimitKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      errorCode: 'EXCEEDS_SINGLE_LIMIT',
      errorMessage: `Exceeds your single-transfer KYC limit of ${formatKoboToNgn(input.singleTransactionLimitKobo)}.`,
    };
  }

  if (amountKobo > input.dailyOutgoingRemainingKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      errorCode: 'EXCEEDS_DAILY_LIMIT',
      errorMessage: `Exceeds your remaining daily outgoing limit of ${formatKoboToNgn(input.dailyOutgoingRemainingKobo)}.`,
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
 * Classifies a saved beneficiary as an Internal Beyond Financials wallet
 * or an External Bank recipient based on authoritative bank/account fields.
 */
export function classifyBeneficiaryChannel(beneficiary: Beneficiary): BeneficiaryChannel {
  const bankLower = (beneficiary.bankName || '').trim().toLowerCase();
  if (
    Boolean(beneficiary.targetAccountId) ||
    bankLower === 'beyond financials' ||
    bankLower.includes('beyond financials')
  ) {
    return 'INTERNAL';
  }
  return 'EXTERNAL';
}

/**
 * Filters authoritative saved beneficiaries by search query and channel type.
 */
export function filterBeneficiaries(
  beneficiaries: Beneficiary[],
  query: string,
  channel: BeneficiaryFilterChannel = 'ALL'
): Beneficiary[] {
  const normalizedQuery = query.trim().toLowerCase();

  return beneficiaries.filter((ben) => {
    const benChannel = classifyBeneficiaryChannel(ben);
    if (channel !== 'ALL' && benChannel !== channel) {
      return false;
    }

    if (!normalizedQuery) return true;

    const haystack = [ben.nickname, ben.accountName, ben.accountNumber, ben.bankName]
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

/**
 * Extracts clean 1-2 letter uppercase initials for recipient avatars.
 */
export function getRecipientInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'BF';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Generates a unique client idempotency key bound to a single transfer intent.
 */
export function buildTransferIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bf_p2p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Maps an HTTP/network transfer response strictly to authoritative UI states.
 * Guarantees that timeouts, aborted requests, or unparseable responses NEVER
 * get converted into SUCCESS.
 */
export function normalizeTransferResultStatus(params: {
  networkError?: boolean;
  httpOk?: boolean;
  payloadSuccess?: boolean;
}): Exclude<TransferOutcomeStatus, 'IDLE' | 'PROCESSING'> {
  if (params.networkError) {
    return 'UNCERTAIN';
  }
  if (params.httpOk === true && params.payloadSuccess === true) {
    return 'SUCCESS';
  }
  return 'FAILED';
}

/**
 * Formats a 10-digit account number cleanly with spacing for readability (e.g. 9012 345 678)
 * while keeping copy/input values as raw 10-digit strings.
 */
export function formatWalletAccountDisplay(accountNumber: string): string {
  const digits = accountNumber.replace(/\D/g, '');
  if (digits.length !== 10) return accountNumber;
  return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
}

/**
 * Derives honest sender/recipient labels for a transaction receipt without fabricating
 * fields that do not exist in CustomerStatementEntry.
 */
export function getReceiptPartyDetails(params: {
  entry: CustomerStatementEntry;
  accountHolderName: string;
  accountNumber: string;
}): {
  primaryLabel: string;
  primaryName: string;
  primarySublabel: string;
  secondaryLabel: string | null;
  secondaryValue: string | null;
  totalDebitKobo: number | null;
} {
  const { entry, accountHolderName, accountNumber } = params;
  const isCredit = entry.direction === 'CREDIT';
  const isP2P = entry.transactionType === 'P2P_TRANSFER';

  const primaryLabel = isP2P ? (isCredit ? 'Recipient (You)' : 'Sender (You)') : 'Account';
  const secondaryLabel = entry.counterpartyLabel
    ? isP2P
      ? isCredit
        ? 'Sender'
        : 'Recipient'
      : 'Counterparty'
    : null;

  return {
    primaryLabel,
    primaryName: accountHolderName,
    primarySublabel: accountNumber ? `NGN Wallet #${accountNumber}` : 'NGN Wallet',
    secondaryLabel,
    secondaryValue: entry.counterpartyLabel || null,
    totalDebitKobo: isCredit ? null : entry.amountKobo + entry.feeKobo,
  };
}
