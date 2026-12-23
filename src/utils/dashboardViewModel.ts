/**
 * Beyond Financials - Customer Dashboard Pure View-Model Helpers
 *
 * Aggregates and formats authoritative backend payloads for `/app` without
 * introducing synthetic balances, fabricated history, or independent financial
 * calculations. Designed to be pure and directly unit-testable.
 */

import { BadgeVariant } from '../components/ui/Badge';
import { CustomerLoansOverview, LoanFacility, formatLoanStatusLabel } from '../types/loans';
import { SavingsOverview } from '../types/savingsPayments';
import { AnalyticsTimeRange, CustomerWealthAnalytics } from '../types/wealth';

export interface DashboardSavingsSummary {
  hasVaults: boolean;
  activeVaultCount: number;
  totalSavedKobo: number;
  combinedTargetKobo: number;
  targetVaultsSavedKobo: number;
  progressPercent: number | null;
  primaryVaultName: string | null;
}

export interface DashboardLoanSummary {
  state: 'ACTIVE' | 'PENDING_REVIEW' | 'EMPTY';
  activeLoanCount: number;
  totalOutstandingKobo: number;
  nextDueDate: string | null;
  nextInstallmentKobo: number | null;
  statusLabel: string;
  productName: string | null;
  pendingLoanPrincipalKobo: number | null;
  maxEligiblePrincipalKobo: number;
  canApply: boolean;
}

export interface DashboardWealthSummary {
  hasPortfolio: boolean;
  portfolioValueKobo: number;
  activePrincipalKobo: number;
  realizedYieldKobo: number;
  expectedMaturityYieldKobo: number;
  activePositionCount: number;
  allocationSummary: Array<{
    label: string;
    principalKobo: number;
    positionCount: number;
    sharePercent: number;
  }>;
}

export interface DashboardCashFlowSummary {
  hasData: boolean;
  range: AnalyticsTimeRange;
  periodLabel: string;
  inflowKobo: number;
  outflowKobo: number;
  netKobo: number;
  dateRangeLabel: string;
  transactionCount: number;
  currentMonthInflowKobo: number;
  currentMonthOutflowKobo: number;
}

export interface TransactionStatusMeta {
  label: string;
  badgeVariant: BadgeVariant;
}

export function getTimeOfDayGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function formatDashboardDate(now: Date = new Date()): string {
  return now.toLocaleDateString('en-NG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDashboardTxTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  const datePart = parsed.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timePart = parsed.toLocaleTimeString('en-NG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return `${datePart} · ${timePart}`;
}

export function maskAccountNumber(accountNumber: string, hidden: boolean): string {
  const clean = accountNumber.trim();
  if (!hidden || clean.length <= 4) return clean;
  return `${'•'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function computeSavingsSummary(
  overview: SavingsOverview | null
): DashboardSavingsSummary {
  if (!overview) {
    return {
      hasVaults: false,
      activeVaultCount: 0,
      totalSavedKobo: 0,
      combinedTargetKobo: 0,
      targetVaultsSavedKobo: 0,
      progressPercent: null,
      primaryVaultName: null,
    };
  }

  const activeVaults = (overview.vaults || []).filter((v) => v.status === 'ACTIVE');
  const vaultsWithTargets = activeVaults.filter(
    (v) => typeof v.targetKobo === 'number' && v.targetKobo > 0
  );

  const combinedTargetKobo = vaultsWithTargets.reduce(
    (sum, v) => sum + (v.targetKobo || 0),
    0
  );
  const targetVaultsSavedKobo = vaultsWithTargets.reduce(
    (sum, v) => sum + Math.max(0, v.balanceKobo),
    0
  );

  const progressPercent =
    combinedTargetKobo > 0
      ? Math.min(100, Math.round((targetVaultsSavedKobo / combinedTargetKobo) * 100))
      : null;

  const sortedByBalance = [...activeVaults].sort((a, b) => b.balanceKobo - a.balanceKobo);

  return {
    hasVaults: activeVaults.length > 0 || overview.totalSavedKobo > 0,
    activeVaultCount: overview.activeVaultCount ?? activeVaults.length,
    totalSavedKobo: overview.totalSavedKobo || 0,
    combinedTargetKobo,
    targetVaultsSavedKobo,
    progressPercent,
    primaryVaultName: sortedByBalance[0]?.name || null,
  };
}

export function computeLoanSummary(
  overview: CustomerLoansOverview | null
): DashboardLoanSummary {
  const maxEligiblePrincipalKobo = overview?.eligibility?.maxEligiblePrincipalKobo ?? 0;
  const canApply =
    Boolean(overview?.eligibility?.hasActiveWallet) &&
    (overview?.eligibility?.eligibleProductCodes?.length ?? 0) > 0 &&
    !overview?.eligibility?.hasOpenLoan;

  if (!overview || !Array.isArray(overview.loans) || overview.loans.length === 0) {
    return {
      state: 'EMPTY',
      activeLoanCount: 0,
      totalOutstandingKobo: 0,
      nextDueDate: null,
      nextInstallmentKobo: null,
      statusLabel: 'No Active Loan',
      productName: null,
      pendingLoanPrincipalKobo: null,
      maxEligiblePrincipalKobo,
      canApply,
    };
  }

  const activeLoans = overview.loans.filter((loan) => loan.status === 'ACTIVE');
  if (activeLoans.length > 0) {
    const totalOutstandingKobo = activeLoans.reduce(
      (sum, loan) => sum + Math.max(0, loan.totalOutstandingKobo),
      0
    );

    const bySoonestDue = [...activeLoans].sort((a, b) => {
      const aTime = a.nextDueDate ? new Date(a.nextDueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.nextDueDate ? new Date(b.nextDueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

    const primaryLoan: LoanFacility = bySoonestDue[0];
    return {
      state: 'ACTIVE',
      activeLoanCount: activeLoans.length,
      totalOutstandingKobo,
      nextDueDate: primaryLoan.nextDueDate,
      nextInstallmentKobo: primaryLoan.monthlyInstallmentKobo,
      statusLabel: formatLoanStatusLabel(primaryLoan.status),
      productName: primaryLoan.productName,
      pendingLoanPrincipalKobo: null,
      maxEligiblePrincipalKobo,
      canApply: false,
    };
  }

  const pendingLoan = overview.loans.find((loan) => loan.status === 'PENDING_REVIEW');
  if (pendingLoan) {
    return {
      state: 'PENDING_REVIEW',
      activeLoanCount: 0,
      totalOutstandingKobo: 0,
      nextDueDate: null,
      nextInstallmentKobo: pendingLoan.monthlyInstallmentKobo,
      statusLabel: formatLoanStatusLabel(pendingLoan.status),
      productName: pendingLoan.productName,
      pendingLoanPrincipalKobo: pendingLoan.principalKobo,
      maxEligiblePrincipalKobo,
      canApply: false,
    };
  }

  return {
    state: 'EMPTY',
    activeLoanCount: 0,
    totalOutstandingKobo: 0,
    nextDueDate: null,
    nextInstallmentKobo: null,
    statusLabel: 'No Active Loan',
    productName: null,
    pendingLoanPrincipalKobo: null,
    maxEligiblePrincipalKobo,
    canApply,
  };
}

export function computeWealthSummary(
  analytics: CustomerWealthAnalytics | null
): DashboardWealthSummary {
  if (!analytics) {
    return {
      hasPortfolio: false,
      portfolioValueKobo: 0,
      activePrincipalKobo: 0,
      realizedYieldKobo: 0,
      expectedMaturityYieldKobo: 0,
      activePositionCount: 0,
      allocationSummary: [],
    };
  }

  const { summary, investmentBreakdown } = analytics;
  const activeBreakdown = (investmentBreakdown || []).filter(
    (item) => item.principalKobo > 0 || item.positionCount > 0
  );
  const totalPrincipal = activeBreakdown.reduce((sum, item) => sum + item.principalKobo, 0);

  const allocationSummary = activeBreakdown
    .map((item) => ({
      label: item.label,
      principalKobo: item.principalKobo,
      positionCount: item.positionCount,
      sharePercent:
        totalPrincipal > 0 ? Math.round((item.principalKobo / totalPrincipal) * 100) : 0,
    }))
    .sort((a, b) => b.principalKobo - a.principalKobo);

  const hasPortfolio =
    summary.currentPortfolioValueKobo > 0 ||
    summary.activePositionCount > 0 ||
    allocationSummary.length > 0;

  return {
    hasPortfolio,
    portfolioValueKobo: summary.currentPortfolioValueKobo,
    activePrincipalKobo: summary.currentInvestedPrincipalKobo,
    realizedYieldKobo: summary.totalRealizedYieldKobo,
    expectedMaturityYieldKobo: summary.expectedMaturityYieldKobo,
    activePositionCount: summary.activePositionCount,
    allocationSummary,
  };
}

export function computeCashFlowSummary(
  analytics: CustomerWealthAnalytics | null,
  fallbackRange: AnalyticsTimeRange = '1Y'
): DashboardCashFlowSummary {
  const range = analytics?.range ?? fallbackRange;
  const periodLabel =
    range === '1Y'
      ? 'Last 12 Months'
      : range === '90D'
        ? 'Last 90 Days'
        : range === '30D'
          ? 'Last 30 Days'
          : 'Last 7 Days';

  if (!analytics) {
    return {
      hasData: false,
      range,
      periodLabel,
      inflowKobo: 0,
      outflowKobo: 0,
      netKobo: 0,
      dateRangeLabel: periodLabel,
      transactionCount: 0,
      currentMonthInflowKobo: 0,
      currentMonthOutflowKobo: 0,
    };
  }

  const timeline = analytics.walletTimeline || [];
  const hasData =
    analytics.summary.totalTransactionsInPeriod > 0 ||
    timeline.some((pt) => pt.inflowKobo > 0 || pt.outflowKobo > 0);

  const firstLabel = timeline[0]?.label;
  const lastLabel = timeline[timeline.length - 1]?.label;
  const dateRangeLabel =
    firstLabel && lastLabel && firstLabel !== lastLabel
      ? `${firstLabel} – ${lastLabel}`
      : periodLabel;

  const latestBucket = timeline[timeline.length - 1];
  const currentMonthInflowKobo =
    range === '1Y' && latestBucket
      ? latestBucket.inflowKobo
      : analytics.summary.totalPeriodInflowKobo;
  const currentMonthOutflowKobo =
    range === '1Y' && latestBucket
      ? latestBucket.outflowKobo
      : analytics.summary.totalPeriodOutflowKobo;

  return {
    hasData,
    range,
    periodLabel,
    inflowKobo: analytics.summary.totalPeriodInflowKobo,
    outflowKobo: analytics.summary.totalPeriodOutflowKobo,
    netKobo: analytics.summary.totalPeriodInflowKobo - analytics.summary.totalPeriodOutflowKobo,
    dateRangeLabel,
    transactionCount: analytics.summary.totalTransactionsInPeriod,
    currentMonthInflowKobo,
    currentMonthOutflowKobo,
  };
}

export function getTransactionStatusMeta(status: string): TransactionStatusMeta {
  switch (status.toUpperCase()) {
    case 'POSTED':
    case 'SUCCESS':
    case 'SUCCESSFUL':
    case 'COMPLETED':
      return { label: 'Successful', badgeVariant: 'emerald' };
    case 'SETTLED':
      return { label: 'Settled', badgeVariant: 'emerald' };
    case 'PENDING':
    case 'PENDING_REVIEW':
    case 'PROCESSING':
      return { label: 'Pending', badgeVariant: 'amber' };
    case 'REVERSED':
      return { label: 'Reversed', badgeVariant: 'amber' };
    case 'FAILED':
    case 'REJECTED':
    case 'DECLINED':
      return { label: 'Failed', badgeVariant: 'rose' };
    default:
      return { label: status, badgeVariant: 'slate' };
  }
}
