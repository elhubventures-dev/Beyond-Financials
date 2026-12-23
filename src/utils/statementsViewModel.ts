/**
 * Beyond Financials - Phase 10 Statements View Model
 * Pure helpers for period selection, client-side filtering of loaded statement entries,
 * filtered-view subtotals (distinct from authoritative server opening/closing balances),
 * and loan amortization progress summaries.
 */

import {
  LoanStatementDocument,
  WalletStatementLine,
} from '../types/notificationsStatements';

export type StatementDirectionFilter = 'ALL' | 'CREDIT' | 'DEBIT';

export interface WalletStatementFilters {
  search: string;
  direction: StatementDirectionFilter;
  transactionType: string;
}

export interface StatementMonthOption {
  value: string;
  label: string;
}

export interface FilteredActivitySummary {
  count: number;
  creditsKobo: number;
  debitsKobo: number;
  feesKobo: number;
  netFlowKobo: number;
}

export interface LoanStatementSummary {
  repaymentProgressPercent: number;
  totalInstallments: number;
  paidInstallments: number;
  partialInstallments: number;
  upcomingInstallments: number;
  repaymentsCount: number;
  nextUnpaidDueDate: string | null;
  nextUnpaidAmountKobo: number | null;
}

export const DEFAULT_WALLET_STATEMENT_FILTERS: WalletStatementFilters = {
  search: '',
  direction: 'ALL',
  transactionType: 'ALL',
};

export function getCurrentMonthIso(now: Date = new Date()): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function getRecentStatementMonths(
  count = 6,
  now: Date = new Date()
): StatementMonthOption[] {
  const safeCount = Math.max(1, Math.min(24, count));
  const result: StatementMonthOption[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const value = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-NG', {
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    result.push({ value, label });
  }
  return result;
}

export function getAvailableTransactionTypes(entries: WalletStatementLine[]): string[] {
  const unique = new Set<string>();
  for (const entry of entries) {
    if (entry.transactionType) {
      unique.add(entry.transactionType);
    }
  }
  return Array.from(unique).sort();
}

export function hasActiveStatementFilters(filters: WalletStatementFilters): boolean {
  return (
    filters.search.trim().length > 0 ||
    filters.direction !== 'ALL' ||
    filters.transactionType !== 'ALL'
  );
}

export function filterWalletStatementEntries(
  entries: WalletStatementLine[],
  filters: WalletStatementFilters
): WalletStatementLine[] {
  const query = filters.search.trim().toLowerCase();

  return entries.filter((entry) => {
    if (filters.direction !== 'ALL' && entry.direction !== filters.direction) {
      return false;
    }

    if (
      filters.transactionType !== 'ALL' &&
      entry.transactionType !== filters.transactionType
    ) {
      return false;
    }

    if (query.length > 0) {
      const haystack = [
        entry.reference,
        entry.narration,
        entry.counterpartyLabel ?? '',
        entry.transactionType,
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Computes subtotals for the currently filtered subset of statement entries.
 * Never fabricates opening or closing balances — those always remain server-authored
 * on MonthlyWalletStatement.
 */
export function computeFilteredActivitySummary(
  entries: WalletStatementLine[]
): FilteredActivitySummary {
  let creditsKobo = 0;
  let debitsKobo = 0;
  let feesKobo = 0;

  for (const row of entries) {
    creditsKobo += Math.max(0, Number(row.creditKobo || 0));
    debitsKobo += Math.max(0, Number(row.debitKobo || 0));
    feesKobo += Math.max(0, Number(row.feeKobo || 0));
  }

  return {
    count: entries.length,
    creditsKobo,
    debitsKobo,
    feesKobo,
    netFlowKobo: creditsKobo - debitsKobo,
  };
}

export function summarizeLoanStatement(doc: LoanStatementDocument): LoanStatementSummary {
  const installments = doc.loan.installments ?? [];
  const repayments = doc.loan.repayments ?? [];

  let paidInstallments = 0;
  let partialInstallments = 0;
  let upcomingInstallments = 0;
  let nextUnpaidDueDate: string | null = null;
  let nextUnpaidAmountKobo: number | null = null;

  for (const inst of installments) {
    if (inst.status === 'PAID') {
      paidInstallments += 1;
    } else if (inst.status === 'PARTIAL') {
      partialInstallments += 1;
      if (!nextUnpaidDueDate) {
        nextUnpaidDueDate = inst.dueDate;
        const remaining = Math.max(
          0,
          inst.totalDueKobo - (inst.principalPaidKobo + inst.interestPaidKobo)
        );
        nextUnpaidAmountKobo = remaining;
      }
    } else {
      upcomingInstallments += 1;
      if (!nextUnpaidDueDate) {
        nextUnpaidDueDate = inst.dueDate;
        nextUnpaidAmountKobo = inst.totalDueKobo;
      }
    }
  }

  const totalRepayable = Math.max(0, Number(doc.loan.totalRepayableKobo || 0));
  const totalPaid = Math.max(0, Number(doc.totalPaidKobo || 0));
  const repaymentProgressPercent =
    totalRepayable > 0
      ? Math.min(100, Math.round((totalPaid / totalRepayable) * 100))
      : 0;

  return {
    repaymentProgressPercent,
    totalInstallments: installments.length,
    paidInstallments,
    partialInstallments,
    upcomingInstallments,
    repaymentsCount: repayments.length,
    nextUnpaidDueDate,
    nextUnpaidAmountKobo,
  };
}

export function formatStatementDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatStatementDateShort(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
