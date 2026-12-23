/**
 * Beyond Financials - Utility Bills & Payments View-Model Helpers (Phase 5)
 *
 * Pure, deterministic helpers strictly grounded in the authoritative
 * `/api/bills/*` backend contract (`server/routes/bills.ts`, `server/services/billStore.ts`).
 *
 * Key Safety & Financial Guarantees:
 * - Exact integer kobo arithmetic via `parseNairaInputToKobo` (no float multiplication).
 * - Honest internal-ledger / simulated fulfillment labeling (no live external DISCO/telco API claims).
 * - Customer-provided identifier format validation (no fake live meter/smartcard lookup claims).
 * - Masking of phone numbers, prepaid meter numbers, and smartcard/IUC identifiers in lists & receipts.
 * - Strict `SUCCESS` | `FAILED` | `UNCERTAIN` outcome classification (network errors never become SUCCESS).
 */

import { formatKoboToNgn } from '../types/ledger';
import {
  BillCategory,
  BillPaymentRecord,
  BillPaymentStatus,
  BillerDefinition,
  BillerPlanDefinition,
  CustomerBillsOverview,
  SavedBillerRecord,
} from '../types/bills';
import { parseNairaInputToKobo } from './walletTransferViewModel';

export type BillPaymentStep = 'service' | 'details' | 'review' | 'outcome';

export type BillPaymentOutcomeStatus = 'IDLE' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'UNCERTAIN';

export type BillHistoryStatusFilter = 'ALL' | BillPaymentStatus;
export type BillHistoryCategoryFilter = 'ALL' | BillCategory;

export const MAX_SAVED_BILLERS_PER_USER = 20;

export interface BillCategoryMeta {
  id: BillCategory;
  label: string;
  shortLabel: string;
  description: string;
  feeNote: string;
  identifierHint: string;
}

export interface UnavailableBillCategory {
  id: string;
  label: string;
  description: string;
  statusLabel: string;
}

/**
 * Supported categories verified in `server/types/bills.ts` (`BILLER_CATALOG`).
 */
export const SUPPORTED_BILL_CATEGORIES: ReadonlyArray<BillCategoryMeta> = [
  {
    id: 'AIRTIME',
    label: 'Airtime',
    shortLabel: 'Airtime',
    description: 'MTN, Airtel, Glo, and 9mobile top-ups',
    feeNote: '₦0.00 fee',
    identifierHint: '11-digit Nigerian mobile number (e.g. 08031234567)',
  },
  {
    id: 'DATA',
    label: 'Mobile Data',
    shortLabel: 'Data',
    description: 'Fixed monthly data bundles at catalog pricing',
    feeNote: '₦0.00 fee',
    identifierHint: '11-digit Nigerian mobile number (e.g. 08031234567)',
  },
  {
    id: 'ELECTRICITY',
    label: 'Electricity',
    shortLabel: 'Electricity',
    description: 'EKEDC, IKEDC, AEDC, and IBEDC prepaid meters',
    feeNote: '₦100.00 fee',
    identifierHint: '11 to 13-digit prepaid meter number',
  },
  {
    id: 'CABLE_TV',
    label: 'Cable TV',
    shortLabel: 'Cable TV',
    description: 'DStv, GOtv, and StarTimes bouquet renewals',
    feeNote: '₦100.00 fee',
    identifierHint: '10 to 12-digit smartcard or IUC number',
  },
];

/**
 * Categories intentionally NOT fabricated as operational because they do not exist
 * in `BILLER_CATALOG` on the backend.
 */
export const UNAVAILABLE_BILL_CATEGORIES: ReadonlyArray<UnavailableBillCategory> = [
  {
    id: 'INTERNET',
    label: 'Broadband & Fiber',
    description: 'Spectranet, Smile, and fiber ISP renewals are not yet enabled in the biller catalog.',
    statusLabel: 'Unavailable',
  },
  {
    id: 'EDUCATION',
    label: 'Education & Exam Pins',
    description: 'WAEC, JAMB, and tuition billers are not currently configured.',
    statusLabel: 'Coming Soon',
  },
];

/**
 * Authoritative disclosure of the current backend fulfillment engine (`server/services/billStore.ts`).
 * Wallet debits post real double-entry ledger entries to `SYS_BILL_SETTLEMENT_NGN`,
 * while external utility vendor dispensing & electricity token generation are currently simulated internally.
 */
export const BILL_FULFILLMENT_DISCLOSURE = {
  mode: 'INTERNAL_LEDGER_SIMULATION' as const,
  badgeLabel: 'Internal Ledger Settlement',
  shortBannerTitle: 'Internal Ledger Settlement & Simulated Vendor Fulfillment',
  shortBannerBody:
    'Bill payments post real double-entry NGN wallet debits to Beyond Financials settlement custody. Live third-party DISCO/telco vending is not connected in this environment; generated electricity tokens and kWh units are simulated internal references rather than live utility-issued tokens.',
  reviewNotice:
    'Customer identifier is not live-verified against an external provider directory. Confirm the number carefully before authorizing. Your NGN wallet will be debited immediately in the Beyond Financials ledger (simulated utility fulfillment mode).',
  electricityTokenLabel: 'Simulated Internal Meter Token',
  electricityTokenFootnote:
    'Reference-only 20-digit token generated internally by the ledger bill engine in simulation mode — not dispensed by a live DISCO/STS vending gateway.',
  receiptFootnote:
    'Recorded in the immutable Beyond Financials double-entry NGN ledger (SYS_BILL_SETTLEMENT_NGN). External utility provider fulfillment is operating in internal simulation mode. Treasury Admin can process full principal + fee refunds where required.',
} as const;

export const QUICK_AMOUNT_PRESETS_NGN: Readonly<Record<'AIRTIME' | 'ELECTRICITY', ReadonlyArray<number>>> = {
  AIRTIME: [500, 1000, 2000, 5000],
  ELECTRICITY: [2000, 5000, 10000, 20000],
};

export interface IdentifierValidationResult {
  isValid: boolean;
  normalized: string;
  errorMessage: string | null;
}

/**
 * Mirrors `validateCustomerIdentifier` in `server/services/billStore.ts` exactly.
 */
export function validateCustomerIdentifier(
  biller: Pick<BillerDefinition, 'category' | 'identifierLabel'>,
  raw: string
): IdentifierValidationResult {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) {
    return {
      isValid: false,
      normalized: '',
      errorMessage: `Enter the customer-provided ${biller.identifierLabel.toLowerCase()}.`,
    };
  }

  if (biller.category === 'AIRTIME' || biller.category === 'DATA') {
    const normalized = cleaned.startsWith('+234') ? `0${cleaned.slice(4)}` : cleaned;
    if (!/^0[789][01]\d{8}$/.test(normalized)) {
      return {
        isValid: false,
        normalized,
        errorMessage: 'Provide a valid 11-digit Nigerian mobile number (e.g. 08031234567).',
      };
    }
    return { isValid: true, normalized, errorMessage: null };
  }

  if (biller.category === 'ELECTRICITY') {
    if (!/^\d{11,13}$/.test(cleaned)) {
      return {
        isValid: false,
        normalized: cleaned,
        errorMessage: 'Prepaid meter number must be 11 to 13 digits.',
      };
    }
    return { isValid: true, normalized: cleaned, errorMessage: null };
  }

  // CABLE_TV
  if (!/^\d{10,12}$/.test(cleaned)) {
    return {
      isValid: false,
      normalized: cleaned,
      errorMessage: 'Smartcard / IUC number must be 10 to 12 digits.',
    };
  }
  return { isValid: true, normalized: cleaned, errorMessage: null };
}

/**
 * Masks sensitive customer identifiers (phone numbers, meter numbers, smartcards/IUC)
 * for display in history tables, saved-biller lists, and receipts while keeping
 * prefix + last 4 digits recognizable.
 */
export function maskCustomerIdentifier(identifier: string, category?: BillCategory): string {
  const clean = identifier.trim().replace(/\s+/g, '');
  if (!clean) return '—';
  if (clean.length <= 6) {
    return `${'•'.repeat(Math.max(1, clean.length - 2))}${clean.slice(-2)}`;
  }

  const prefixLen = category === 'AIRTIME' || category === 'DATA' ? 4 : 3;
  const suffixLen = 4;
  if (clean.length <= prefixLen + suffixLen) {
    return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  }

  const maskedMid = '•'.repeat(Math.min(6, clean.length - prefixLen - suffixLen));
  return `${clean.slice(0, prefixLen)}${maskedMid}${clean.slice(-suffixLen)}`;
}

export interface BillAmountValidationInput {
  biller: BillerDefinition | null;
  selectedPlan: BillerPlanDefinition | null;
  rawAmountNgn: string;
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
}

export interface BillAmountValidationResult {
  isValid: boolean;
  amountKobo: number;
  feeKobo: number;
  totalDebitKobo: number;
  balanceAfterDebitKobo: number;
  estimatedKwh: string | null;
  errorCode:
    | null
    | 'WALLET_INACTIVE'
    | 'NO_BILLER'
    | 'PLAN_REQUIRED'
    | 'AMOUNT_EMPTY'
    | 'AMOUNT_INVALID'
    | 'AMOUNT_OUT_OF_RANGE'
    | 'INSUFFICIENT_BALANCE'
    | 'EXCEEDS_DAILY_LIMIT';
  errorMessage: string | null;
}

/**
 * Validates bill amount & fee strictly in exact integer kobo.
 * Matches backend `billStore.ts` rules for fixed-plan vs variable-amount billers,
 * available wallet balance, and remaining daily outgoing limit.
 */
export function validateBillPaymentAmount(
  input: BillAmountValidationInput
): BillAmountValidationResult {
  const { biller, selectedPlan, rawAmountNgn, hasActiveWallet, walletBalanceKobo, dailyOutgoingRemainingKobo } =
    input;

  if (!biller) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: 0,
      totalDebitKobo: 0,
      balanceAfterDebitKobo: walletBalanceKobo,
      estimatedKwh: null,
      errorCode: 'NO_BILLER',
      errorMessage: 'Select a utility provider to continue.',
    };
  }

  const feeKobo = biller.feeKobo;

  let amountKobo = 0;
  let amountErrorCode: BillAmountValidationResult['errorCode'] = null;
  let amountErrorMessage: string | null = null;

  if (biller.hasFixedPlans) {
    if (!selectedPlan) {
      amountErrorCode = 'PLAN_REQUIRED';
      amountErrorMessage = `Select a ${biller.category === 'DATA' ? 'data bundle' : 'TV bouquet'} for ${biller.name}.`;
    } else {
      amountKobo = selectedPlan.amountKobo;
    }
  } else {
    const cleaned = rawAmountNgn.replace(/,/g, '').trim();
    if (!cleaned) {
      amountErrorCode = 'AMOUNT_EMPTY';
      amountErrorMessage = 'Enter a payment amount in Naira.';
    } else {
      const parsed = parseNairaInputToKobo(cleaned);
      if (parsed === null || parsed <= 0) {
        amountErrorCode = 'AMOUNT_INVALID';
        amountErrorMessage = 'Enter a valid positive amount with up to 2 decimal places.';
      } else {
        amountKobo = parsed;
        if (amountKobo < biller.minAmountKobo || amountKobo > biller.maxAmountKobo) {
          amountErrorCode = 'AMOUNT_OUT_OF_RANGE';
          amountErrorMessage = `Amount for ${biller.name} must be between ${formatKoboToNgn(
            biller.minAmountKobo
          )} and ${formatKoboToNgn(biller.maxAmountKobo)}.`;
        }
      }
    }
  }

  const totalDebitKobo = amountKobo > 0 ? amountKobo + feeKobo : 0;
  const balanceAfterDebitKobo = walletBalanceKobo - totalDebitKobo;
  const estimatedKwh =
    biller.category === 'ELECTRICITY' && amountKobo > 0
      ? `${(amountKobo / 20_950).toFixed(1)} kWh (indicative Band A/B est.)`
      : null;

  if (!hasActiveWallet) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      balanceAfterDebitKobo,
      estimatedKwh,
      errorCode: 'WALLET_INACTIVE',
      errorMessage: 'Activate your NGN wallet before paying utility bills.',
    };
  }

  if (amountErrorCode) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      balanceAfterDebitKobo,
      estimatedKwh,
      errorCode: amountErrorCode,
      errorMessage: amountErrorMessage,
    };
  }

  if (totalDebitKobo > walletBalanceKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      balanceAfterDebitKobo,
      estimatedKwh,
      errorCode: 'INSUFFICIENT_BALANCE',
      errorMessage: `Insufficient NGN wallet balance. Needed ${formatKoboToNgn(
        totalDebitKobo
      )}, available ${formatKoboToNgn(walletBalanceKobo)}.`,
    };
  }

  if (totalDebitKobo > dailyOutgoingRemainingKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo,
      totalDebitKobo,
      balanceAfterDebitKobo,
      estimatedKwh,
      errorCode: 'EXCEEDS_DAILY_LIMIT',
      errorMessage: `Exceeds your remaining daily outgoing limit of ${formatKoboToNgn(
        dailyOutgoingRemainingKobo
      )}.`,
    };
  }

  return {
    isValid: true,
    amountKobo,
    feeKobo,
    totalDebitKobo,
    balanceAfterDebitKobo,
    estimatedKwh,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Validates an optional or standalone saved-biller nickname (matches backend 2–60 chars).
 */
export function validateSavedBillerNickname(nickname: string): {
  isValid: boolean;
  trimmed: string;
  errorMessage: string | null;
} {
  const trimmed = nickname.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    return {
      isValid: false,
      trimmed,
      errorMessage: 'Nickname must be between 2 and 60 characters.',
    };
  }
  return { isValid: true, trimmed, errorMessage: null };
}

/**
 * Filters backend catalog billers by active category and optional search query.
 */
export function filterCatalogBillers(
  catalog: ReadonlyArray<BillerDefinition>,
  category: BillCategory,
  searchQuery = ''
): BillerDefinition[] {
  const q = searchQuery.trim().toLowerCase();
  return catalog.filter((biller) => {
    if (biller.category !== category) return false;
    if (!q) return true;
    return (
      biller.name.toLowerCase().includes(q) ||
      biller.code.toLowerCase().includes(q) ||
      (biller.plans?.some((p) => p.name.toLowerCase().includes(q)) ?? false)
    );
  });
}

/**
 * Filters customer bill history by category, status, and search query.
 */
export function filterBillHistory(
  bills: ReadonlyArray<BillPaymentRecord>,
  categoryFilter: BillHistoryCategoryFilter,
  statusFilter: BillHistoryStatusFilter,
  searchQuery: string
): BillPaymentRecord[] {
  const q = searchQuery.trim().toLowerCase();
  return bills.filter((bill) => {
    if (categoryFilter !== 'ALL' && bill.category !== categoryFilter) return false;
    if (statusFilter !== 'ALL' && bill.status !== statusFilter) return false;
    if (!q) return true;
    const haystack = [
      bill.billerName,
      bill.billerCode,
      bill.planName ?? '',
      bill.reference,
      bill.customerIdentifier,
      bill.customerLabel ?? '',
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Filters saved billers by search query or optional category.
 */
export function filterSavedBillers(
  savedBillers: ReadonlyArray<SavedBillerRecord>,
  categoryFilter: BillHistoryCategoryFilter = 'ALL',
  searchQuery = ''
): SavedBillerRecord[] {
  const q = searchQuery.trim().toLowerCase();
  return savedBillers.filter((item) => {
    if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
    if (!q) return true;
    return (
      item.nickname.toLowerCase().includes(q) ||
      item.billerName.toLowerCase().includes(q) ||
      item.customerIdentifier.toLowerCase().includes(q)
    );
  });
}

export interface BillsWorkspaceSummary {
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  hasActiveWallet: boolean;
  totalRecentPaymentsCount: number;
  completedPaymentsCount: number;
  refundedPaymentsCount: number;
  completedVolumeKobo: number;
  completedFeesKobo: number;
  savedBillersCount: number;
  supportedProvidersCount: number;
}

/**
 * Computes exact integer-kobo summary KPIs from authoritative `CustomerBillsOverview`.
 */
export function summarizeBillsOverview(overview: CustomerBillsOverview): BillsWorkspaceSummary {
  let completedPaymentsCount = 0;
  let refundedPaymentsCount = 0;
  let completedVolumeKobo = 0;
  let completedFeesKobo = 0;

  for (const bill of overview.recentBills) {
    if (bill.status === 'COMPLETED') {
      completedPaymentsCount++;
      completedVolumeKobo += bill.totalDebitKobo;
      completedFeesKobo += bill.feeKobo;
    } else if (bill.status === 'REFUNDED') {
      refundedPaymentsCount++;
    }
  }

  return {
    walletBalanceKobo: overview.walletBalanceKobo,
    dailyOutgoingRemainingKobo: overview.dailyOutgoingRemainingKobo,
    hasActiveWallet: overview.hasActiveWallet,
    totalRecentPaymentsCount: overview.recentBills.length,
    completedPaymentsCount,
    refundedPaymentsCount,
    completedVolumeKobo,
    completedFeesKobo,
    savedBillersCount: overview.savedBillers.length,
    supportedProvidersCount: overview.catalog.length,
  };
}

/**
 * Maps an HTTP/network response strictly to authoritative UI states.
 * Guarantees that timeouts, dropped connections, or unparseable responses NEVER become SUCCESS.
 */
export function normalizeBillPaymentOutcome(params: {
  networkError?: boolean;
  httpOk?: boolean;
  payloadSuccess?: boolean;
}): Exclude<BillPaymentOutcomeStatus, 'IDLE' | 'PROCESSING'> {
  if (params.networkError) {
    return 'UNCERTAIN';
  }
  if (params.httpOk === true && params.payloadSuccess === true) {
    return 'SUCCESS';
  }
  return 'FAILED';
}

/**
 * Generates a unique client Idempotency-Key bound to a single payment attempt intent.
 */
export function buildBillIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bf_bill_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Formats ISO timestamps cleanly for en-NG locale display.
 */
export function formatBillTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
