/**
 * Beyond Financials - Savings Vaults View-Model & Lifecycle Helpers (Phase 4)
 *
 * Pure, integer-kobo-safe helpers strictly aligned with `server/routes/savings.ts`
 * and `server/services/savingsStore.ts`. All balances, fees, and lock rules come
 * from authoritative backend contracts — zero fabricated yields or schedules.
 */

import { formatKoboToNgn } from '../types/ledger';
import {
  SavingsActivityItem,
  SavingsOverview,
  SavingsVault,
  SavingsVaultType,
} from '../types/savingsPayments';
import { BadgeVariant } from '../components/ui/Badge';
import { parseNairaInputToKobo } from './walletTransferViewModel';

export const MAX_ACTIVE_SAVINGS_VAULTS = 10;
export const LOCKED_VAULT_DEFAULT_EARLY_BREAK_BPS = 200; // 2.00% per server/types/savingsPayments.ts
export const UPCOMING_MATURITY_WINDOW_DAYS = 14;

export const SAVINGS_VAULT_CATEGORIES: ReadonlyArray<string> = [
  'Emergency Fund',
  'Business Capital',
  'Rent & Housing',
  'Education',
  'Equipment & Growth',
  'Travel & Personal',
  'General',
];

export type VaultLifecycleStage =
  | 'ACTIVE'
  | 'UPCOMING_MATURITY'
  | 'MATURED'
  | 'GOAL_REACHED'
  | 'CLOSED';

export type VaultFilterTab = 'ACTIVE' | 'MATURED' | 'CLOSED' | 'ALL';

export type SavingsOperationOutcome = 'SUCCESS' | 'FAILED' | 'UNCERTAIN';

export interface VaultLifecycleMeta {
  stage: VaultLifecycleStage;
  label: string;
  badgeVariant: BadgeVariant;
  isLockedUnmatured: boolean;
  isMatured: boolean;
  isUpcomingMaturity: boolean;
  daysUntilMaturity: number | null;
  targetProgressPct: number | null;
  earlyBreakFeePctLabel: string;
}

export interface SavingsPortfolioSummary {
  totalSavedKobo: number;
  availableWalletKobo: number;
  combinedHoldingsKobo: number;
  activeVaultCount: number;
  closedVaultCount: number;
  flexibleCount: number;
  lockedCount: number;
  maturedVaults: SavingsVault[];
  upcomingMaturityVaults: SavingsVault[];
  targetReachedCount: number;
  totalTargetKobo: number;
  canCreateMoreVaults: boolean;
}

export interface CreateVaultValidationInput {
  name: string;
  category: string;
  vaultType: SavingsVaultType;
  targetNgn: string;
  lockUntilDate: string;
  activeVaultCount: number;
  nowMs?: number;
}

export interface CreateVaultValidationResult {
  isValid: boolean;
  cleanName: string;
  cleanCategory: string;
  targetKobo: number | null;
  lockUntilIso: string | null;
  nameError: string | null;
  targetError: string | null;
  lockDateError: string | null;
  limitError: string | null;
}

export interface VaultContributionValidationInput {
  rawAmount: string;
  availableWalletKobo: number;
  vaultStatus: SavingsVault['status'];
  hasActiveWallet: boolean;
}

export interface VaultContributionValidationResult {
  isValid: boolean;
  amountKobo: number;
  feeKobo: number;
  netToVaultKobo: number;
  errorCode:
    | null
    | 'WALLET_INACTIVE'
    | 'VAULT_CLOSED'
    | 'EMPTY'
    | 'INVALID_FORMAT'
    | 'NON_POSITIVE'
    | 'INSUFFICIENT_WALLET_BALANCE';
  errorMessage: string | null;
}

export interface VaultWithdrawalValidationInput {
  rawAmount: string;
  vault: SavingsVault;
  hasActiveWallet: boolean;
  confirmEarlyBreak: boolean;
  nowMs?: number;
}

export interface VaultWithdrawalValidationResult {
  isValid: boolean;
  amountKobo: number;
  penaltyKobo: number;
  netToWalletKobo: number;
  requiresEarlyBreakConfirm: boolean;
  errorCode:
    | null
    | 'WALLET_INACTIVE'
    | 'VAULT_CLOSED'
    | 'EMPTY'
    | 'INVALID_FORMAT'
    | 'NON_POSITIVE'
    | 'INSUFFICIENT_VAULT_BALANCE'
    | 'NET_AMOUNT_TOO_SMALL'
    | 'EARLY_BREAK_UNCONFIRMED';
  errorMessage: string | null;
}

/**
 * Classifies a savings vault's real lifecycle stage strictly from its authoritative
 * status, vaultType, lockUntil timestamp, and target/balance kobo values.
 */
export function classifyVaultLifecycle(
  vault: SavingsVault,
  nowMs: number = Date.now()
): VaultLifecycleMeta {
  const earlyBreakFeePctLabel = `${(vault.earlyBreakFeeBps / 100).toFixed(2)}%`;

  const targetProgressPct =
    vault.targetKobo && vault.targetKobo > 0
      ? Math.min(100, Math.round((vault.balanceKobo / vault.targetKobo) * 100))
      : null;

  let isLockedUnmatured = false;
  let isMatured = false;
  let isUpcomingMaturity = false;
  let daysUntilMaturity: number | null = null;

  if (vault.vaultType === 'LOCKED' && vault.lockUntil) {
    const lockMs = new Date(vault.lockUntil).getTime();
    if (!Number.isNaN(lockMs)) {
      const diffMs = lockMs - nowMs;
      if (diffMs > 0) {
        isLockedUnmatured = true;
        daysUntilMaturity = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
        isUpcomingMaturity = daysUntilMaturity <= UPCOMING_MATURITY_WINDOW_DAYS;
      } else {
        isMatured = true;
        daysUntilMaturity = 0;
      }
    }
  }

  if (vault.status === 'CLOSED') {
    return {
      stage: 'CLOSED',
      label: 'Closed',
      badgeVariant: 'slate',
      isLockedUnmatured: false,
      isMatured,
      isUpcomingMaturity: false,
      daysUntilMaturity,
      targetProgressPct,
      earlyBreakFeePctLabel,
    };
  }

  if (isMatured) {
    return {
      stage: 'MATURED',
      label: 'Matured — Ready',
      badgeVariant: 'emerald',
      isLockedUnmatured: false,
      isMatured: true,
      isUpcomingMaturity: false,
      daysUntilMaturity: 0,
      targetProgressPct,
      earlyBreakFeePctLabel,
    };
  }

  if (isUpcomingMaturity) {
    return {
      stage: 'UPCOMING_MATURITY',
      label:
        daysUntilMaturity === 1 ? 'Matures in 1 day' : `Matures in ${daysUntilMaturity} days`,
      badgeVariant: 'amber',
      isLockedUnmatured: true,
      isMatured: false,
      isUpcomingMaturity: true,
      daysUntilMaturity,
      targetProgressPct,
      earlyBreakFeePctLabel,
    };
  }

  if (vault.targetKobo && vault.targetKobo > 0 && vault.balanceKobo >= vault.targetKobo) {
    return {
      stage: 'GOAL_REACHED',
      label: 'Goal Reached',
      badgeVariant: 'emerald',
      isLockedUnmatured,
      isMatured: false,
      isUpcomingMaturity: false,
      daysUntilMaturity,
      targetProgressPct: 100,
      earlyBreakFeePctLabel,
    };
  }

  return {
    stage: 'ACTIVE',
    label: vault.vaultType === 'LOCKED' ? 'Locked & Active' : 'Active',
    badgeVariant: vault.vaultType === 'LOCKED' ? 'amber' : 'blue',
    isLockedUnmatured,
    isMatured: false,
    isUpcomingMaturity: false,
    daysUntilMaturity,
    targetProgressPct,
    earlyBreakFeePctLabel,
  };
}

/**
 * Computes authoritative portfolio metrics from `SavingsOverview` using exact integer kobo.
 */
export function summarizeSavingsPortfolio(
  overview: SavingsOverview,
  nowMs: number = Date.now()
): SavingsPortfolioSummary {
  const activeVaults = overview.vaults.filter((v) => v.status === 'ACTIVE');
  const closedVaults = overview.vaults.filter((v) => v.status === 'CLOSED');

  const maturedVaults: SavingsVault[] = [];
  const upcomingMaturityVaults: SavingsVault[] = [];
  let flexibleCount = 0;
  let lockedCount = 0;
  let targetReachedCount = 0;
  let totalTargetKobo = 0;

  for (const vault of activeVaults) {
    if (vault.vaultType === 'LOCKED') lockedCount += 1;
    else flexibleCount += 1;

    if (vault.targetKobo && vault.targetKobo > 0) {
      totalTargetKobo += vault.targetKobo;
      if (vault.balanceKobo >= vault.targetKobo) {
        targetReachedCount += 1;
      }
    }

    const meta = classifyVaultLifecycle(vault, nowMs);
    if (meta.isMatured) {
      maturedVaults.push(vault);
    } else if (meta.isUpcomingMaturity) {
      upcomingMaturityVaults.push(vault);
    }
  }

  // Sort upcoming maturities soonest first
  upcomingMaturityVaults.sort(
    (a, b) => new Date(a.lockUntil || 0).getTime() - new Date(b.lockUntil || 0).getTime()
  );

  return {
    totalSavedKobo: overview.totalSavedKobo,
    availableWalletKobo: overview.walletBalanceKobo,
    combinedHoldingsKobo: overview.walletBalanceKobo + overview.totalSavedKobo,
    activeVaultCount: overview.activeVaultCount,
    closedVaultCount: closedVaults.length,
    flexibleCount,
    lockedCount,
    maturedVaults,
    upcomingMaturityVaults,
    targetReachedCount,
    totalTargetKobo,
    canCreateMoreVaults: overview.activeVaultCount < MAX_ACTIVE_SAVINGS_VAULTS,
  };
}

/**
 * Validates Create Vault wizard configuration strictly against server rules.
 */
export function validateCreateVaultInput(
  input: CreateVaultValidationInput
): CreateVaultValidationResult {
  const nowMs = input.nowMs ?? Date.now();
  const cleanName = input.name.trim();
  const cleanCategory = input.category.trim() || 'General';

  let limitError: string | null = null;
  if (input.activeVaultCount >= MAX_ACTIVE_SAVINGS_VAULTS) {
    limitError = `You have reached the maximum of ${MAX_ACTIVE_SAVINGS_VAULTS} active savings vaults. Close an empty vault before creating a new one.`;
  }

  let nameError: string | null = null;
  if (!cleanName) {
    nameError = 'Enter a descriptive name for your savings vault.';
  } else if (cleanName.length < 2) {
    nameError = 'Vault name must be at least 2 characters.';
  } else if (cleanName.length > 80) {
    nameError = 'Vault name cannot exceed 80 characters.';
  }

  let targetKobo: number | null = null;
  let targetError: string | null = null;
  const trimmedTarget = input.targetNgn.replace(/,/g, '').trim();
  if (trimmedTarget) {
    const parsed = parseNairaInputToKobo(trimmedTarget);
    if (parsed === null || parsed <= 0) {
      targetError = 'Target amount must be a positive Naira figure (up to 2 decimal places).';
    } else {
      targetKobo = parsed;
    }
  }

  let lockUntilIso: string | null = null;
  let lockDateError: string | null = null;
  if (input.vaultType === 'LOCKED') {
    const trimmedDate = input.lockUntilDate.trim();
    if (!trimmedDate) {
      lockDateError = 'Select a maturity date for your time-locked vault.';
    } else {
      const candidate = new Date(`${trimmedDate}T23:59:59.000Z`);
      if (Number.isNaN(candidate.getTime())) {
        lockDateError = 'Enter a valid maturity date.';
      } else {
        const minLockMs = nowMs + 7 * 24 * 60 * 60 * 1000;
        const maxLockMs = nowMs + 5 * 365 * 24 * 60 * 60 * 1000;
        if (candidate.getTime() < minLockMs) {
          lockDateError = 'Locked vault maturity date must be at least 7 days from today.';
        } else if (candidate.getTime() > maxLockMs) {
          lockDateError = 'Locked vault maturity date cannot exceed 5 years from today.';
        } else {
          lockUntilIso = candidate.toISOString();
        }
      }
    }
  }

  return {
    isValid: !limitError && !nameError && !targetError && !lockDateError,
    cleanName,
    cleanCategory,
    targetKobo,
    lockUntilIso,
    nameError,
    targetError,
    lockDateError,
    limitError,
  };
}

/**
 * Validates a wallet-to-vault deposit contribution using exact integer kobo.
 */
export function validateVaultContribution(
  input: VaultContributionValidationInput
): VaultContributionValidationResult {
  if (!input.hasActiveWallet) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: 0,
      netToVaultKobo: 0,
      errorCode: 'WALLET_INACTIVE',
      errorMessage: 'Your NGN wallet must be active before funding a savings vault.',
    };
  }

  if (input.vaultStatus !== 'ACTIVE') {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: 0,
      netToVaultKobo: 0,
      errorCode: 'VAULT_CLOSED',
      errorMessage: 'This vault is closed and can no longer receive contributions.',
    };
  }

  const trimmed = input.rawAmount.replace(/,/g, '').trim();
  if (!trimmed) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: 0,
      netToVaultKobo: 0,
      errorCode: 'EMPTY',
      errorMessage: 'Enter a contribution amount in Naira.',
    };
  }

  const amountKobo = parseNairaInputToKobo(trimmed);
  if (amountKobo === null) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: 0,
      netToVaultKobo: 0,
      errorCode: 'INVALID_FORMAT',
      errorMessage: 'Enter a valid positive Naira amount (up to 2 decimal places).',
    };
  }

  if (amountKobo <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      feeKobo: 0,
      netToVaultKobo: 0,
      errorCode: 'NON_POSITIVE',
      errorMessage: 'Contribution amount must be greater than ₦0.00.',
    };
  }

  if (amountKobo > input.availableWalletKobo) {
    return {
      isValid: false,
      amountKobo,
      feeKobo: 0,
      netToVaultKobo: 0,
      errorCode: 'INSUFFICIENT_WALLET_BALANCE',
      errorMessage: `Insufficient NGN wallet balance. Available: ${formatKoboToNgn(input.availableWalletKobo)}.`,
    };
  }

  return {
    isValid: true,
    amountKobo,
    feeKobo: 0,
    netToVaultKobo: amountKobo,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Validates a vault-to-wallet withdrawal using exact integer kobo and server early-break rules.
 */
export function validateVaultWithdrawal(
  input: VaultWithdrawalValidationInput
): VaultWithdrawalValidationResult {
  const nowMs = input.nowMs ?? Date.now();
  const lifecycle = classifyVaultLifecycle(input.vault, nowMs);
  const requiresEarlyBreakConfirm = lifecycle.isLockedUnmatured;

  if (!input.hasActiveWallet) {
    return {
      isValid: false,
      amountKobo: 0,
      penaltyKobo: 0,
      netToWalletKobo: 0,
      requiresEarlyBreakConfirm,
      errorCode: 'WALLET_INACTIVE',
      errorMessage: 'Your NGN wallet must be active to receive vault withdrawals.',
    };
  }

  if (input.vault.status !== 'ACTIVE') {
    return {
      isValid: false,
      amountKobo: 0,
      penaltyKobo: 0,
      netToWalletKobo: 0,
      requiresEarlyBreakConfirm: false,
      errorCode: 'VAULT_CLOSED',
      errorMessage: 'This savings vault is closed.',
    };
  }

  const trimmed = input.rawAmount.replace(/,/g, '').trim();
  if (!trimmed) {
    return {
      isValid: false,
      amountKobo: 0,
      penaltyKobo: 0,
      netToWalletKobo: 0,
      requiresEarlyBreakConfirm,
      errorCode: 'EMPTY',
      errorMessage: 'Enter a withdrawal amount in Naira.',
    };
  }

  const amountKobo = parseNairaInputToKobo(trimmed);
  if (amountKobo === null) {
    return {
      isValid: false,
      amountKobo: 0,
      penaltyKobo: 0,
      netToWalletKobo: 0,
      requiresEarlyBreakConfirm,
      errorCode: 'INVALID_FORMAT',
      errorMessage: 'Enter a valid positive Naira amount (up to 2 decimal places).',
    };
  }

  if (amountKobo <= 0) {
    return {
      isValid: false,
      amountKobo: 0,
      penaltyKobo: 0,
      netToWalletKobo: 0,
      requiresEarlyBreakConfirm,
      errorCode: 'NON_POSITIVE',
      errorMessage: 'Withdrawal amount must be greater than ₦0.00.',
    };
  }

  if (amountKobo > input.vault.balanceKobo) {
    return {
      isValid: false,
      amountKobo,
      penaltyKobo: 0,
      netToWalletKobo: 0,
      requiresEarlyBreakConfirm,
      errorCode: 'INSUFFICIENT_VAULT_BALANCE',
      errorMessage: `Exceeds vault balance. Available in vault: ${formatKoboToNgn(input.vault.balanceKobo)}.`,
    };
  }

  const penaltyKobo = requiresEarlyBreakConfirm
    ? Math.floor((amountKobo * input.vault.earlyBreakFeeBps) / 10_000)
    : 0;
  const netToWalletKobo = amountKobo - penaltyKobo;

  if (netToWalletKobo <= 0) {
    return {
      isValid: false,
      amountKobo,
      penaltyKobo,
      netToWalletKobo,
      requiresEarlyBreakConfirm,
      errorCode: 'NET_AMOUNT_TOO_SMALL',
      errorMessage: 'Withdrawal amount is too small after the disclosed early-break fee.',
    };
  }

  if (requiresEarlyBreakConfirm && !input.confirmEarlyBreak) {
    return {
      isValid: false,
      amountKobo,
      penaltyKobo,
      netToWalletKobo,
      requiresEarlyBreakConfirm: true,
      errorCode: 'EARLY_BREAK_UNCONFIRMED',
      errorMessage: `Confirm early withdrawal to proceed with the ${lifecycle.earlyBreakFeePctLabel} early-break fee.`,
    };
  }

  return {
    isValid: true,
    amountKobo,
    penaltyKobo,
    netToWalletKobo,
    requiresEarlyBreakConfirm,
    errorCode: null,
    errorMessage: null,
  };
}

/**
 * Normalizes a savings API operation strictly so network/timeout errors NEVER become SUCCESS.
 */
export function normalizeSavingsOperationOutcome(params: {
  networkError?: boolean;
  httpOk?: boolean;
  payloadSuccess?: boolean;
}): SavingsOperationOutcome {
  if (params.networkError) return 'UNCERTAIN';
  if (params.httpOk === true && params.payloadSuccess === true) return 'SUCCESS';
  return 'FAILED';
}

/**
 * Filters customer vaults by lifecycle tab and search query.
 */
export function filterSavingsVaults(
  vaults: SavingsVault[],
  filter: VaultFilterTab,
  query: string,
  nowMs: number = Date.now()
): SavingsVault[] {
  const q = query.trim().toLowerCase();
  return vaults.filter((vault) => {
    if (filter === 'ACTIVE' && vault.status !== 'ACTIVE') return false;
    if (filter === 'CLOSED' && vault.status !== 'CLOSED') return false;
    if (filter === 'MATURED') {
      const meta = classifyVaultLifecycle(vault, nowMs);
      if (vault.status !== 'ACTIVE' || !meta.isMatured) return false;
    }

    if (!q) return true;
    const haystack = [vault.name, vault.category, vault.vaultType, vault.status]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

/**
 * Returns recent ledger activity scoped to a specific vault.
 */
export function getVaultRecentActivity(
  activity: SavingsActivityItem[],
  vaultId: string
): SavingsActivityItem[] {
  return activity.filter((item) => item.vaultId === vaultId);
}

/**
 * Converts integer kobo to a clean Naira input string (e.g. 150050 -> "1500.50", 150000 -> "1500").
 */
export function koboToNairaInputString(kobo: number): string {
  const safe = Math.max(0, Math.trunc(kobo));
  const naira = Math.floor(safe / 100);
  const rem = safe % 100;
  return rem === 0 ? String(naira) : `${naira}.${rem.toString().padStart(2, '0')}`;
}

/**
 * Computes an ISO YYYY-MM-DD date string N days ahead of `nowMs`.
 */
export function getDateOffsetIso(daysAhead: number, nowMs: number = Date.now()): string {
  const date = new Date(nowMs + daysAhead * 24 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

/**
 * Generates a unique idempotency key for a single savings deposit/withdrawal intent.
 */
export function buildSavingsIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bf_sav_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
