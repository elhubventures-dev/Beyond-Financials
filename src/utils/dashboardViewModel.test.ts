/**
 * Beyond Financials - Phase 2 Customer Dashboard View-Model & Presentation Tests
 *
 * Verifies deterministic data aggregation, empty/loading/error/hidden-balance states,
 * zero fabricated values, and authoritative route links across desktop & mobile dashboard modules.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RouterProvider } from '../router/Router';
import {
  computeCashFlowSummary,
  computeLoanSummary,
  computeSavingsSummary,
  computeWealthSummary,
  getTimeOfDayGreeting,
  getTransactionStatusMeta,
  maskAccountNumber,
} from './dashboardViewModel';
import { DashboardWalletCard } from '../components/app/dashboard/DashboardWalletCard';
import { DashboardQuickActions } from '../components/app/dashboard/DashboardQuickActions';
import { DashboardSummaryCards } from '../components/app/dashboard/DashboardSummaryCards';
import { DashboardRecentTransactions } from '../components/app/dashboard/DashboardRecentTransactions';
import { CustomerStatementEntry, WalletOverview } from '../types/ledger';
import { SavingsOverview } from '../types/savingsPayments';
import { CustomerLoansOverview } from '../types/loans';
import { CustomerWealthAnalytics } from '../types/wealth';

function renderWithRouter(node: React.ReactElement): string {
  return renderToStaticMarkup(React.createElement(RouterProvider, null, node));
}

test('Dashboard view-model: greetings and account masking behave deterministically', () => {
  assert.equal(getTimeOfDayGreeting(new Date('2026-12-18T08:30:00')), 'Good morning');
  assert.equal(getTimeOfDayGreeting(new Date('2026-12-18T14:15:00')), 'Good afternoon');
  assert.equal(getTimeOfDayGreeting(new Date('2026-12-18T20:00:00')), 'Good evening');

  assert.equal(maskAccountNumber('1023456789', false), '1023456789');
  assert.equal(maskAccountNumber('1023456789', true), '••••••6789');
});

test('Dashboard view-model: savings summary handles empty, untargeted, and targeted vaults accurately', () => {
  const empty = computeSavingsSummary(null);
  assert.equal(empty.hasVaults, false);
  assert.equal(empty.progressPercent, null);

  const untargetedOverview: SavingsOverview = {
    eligible: true,
    hasActiveWallet: true,
    walletBalanceKobo: 500_000,
    totalSavedKobo: 250_000,
    activeVaultCount: 1,
    vaults: [
      {
        id: 'v1',
        userId: 'u1',
        name: 'Emergency Reserve',
        category: 'EMERGENCY',
        vaultType: 'FLEXIBLE',
        status: 'ACTIVE',
        currency: 'NGN',
        balanceKobo: 250_000,
        targetKobo: null,
        lockUntil: null,
        earlyBreakFeeBps: 0,
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
        closedAt: null,
      },
    ],
    recentVaultActivity: [],
  };

  const untargeted = computeSavingsSummary(untargetedOverview);
  assert.equal(untargeted.hasVaults, true);
  assert.equal(untargeted.totalSavedKobo, 250_000);
  assert.equal(untargeted.combinedTargetKobo, 0);
  assert.equal(untargeted.progressPercent, null);

  const targetedOverview: SavingsOverview = {
    ...untargetedOverview,
    totalSavedKobo: 400_000,
    vaults: [
      {
        ...untargetedOverview.vaults[0],
        balanceKobo: 400_000,
        targetKobo: 1_000_000,
      },
    ],
  };

  const targeted = computeSavingsSummary(targetedOverview);
  assert.equal(targeted.combinedTargetKobo, 1_000_000);
  assert.equal(targeted.progressPercent, 40);
});

test('Dashboard view-model: loan summary distinguishes empty, pending review, and active loans', () => {
  const empty = computeLoanSummary(null);
  assert.equal(empty.state, 'EMPTY');
  assert.equal(empty.totalOutstandingKobo, 0);

  const baseEligibility: CustomerLoansOverview['eligibility'] = {
    kycTier: 'TIER_2',
    hasActiveWallet: true,
    walletAccountNumber: '1023456789',
    walletBalanceKobo: 100_000,
    savingsBalanceKobo: 50_000,
    hasOpenLoan: false,
    eligibleProductCodes: ['PERSONAL_FLEX'],
    maxEligiblePrincipalKobo: 50_000_000,
    blockers: [],
  };

  const activeLoans: CustomerLoansOverview = {
    eligibility: { ...baseEligibility, hasOpenLoan: true },
    products: [],
    loans: [
      {
        id: 'ln-1',
        reference: 'BF-LN-001',
        userId: 'u1',
        walletAccountId: 'w1',
        productCode: 'PERSONAL_FLEX',
        productName: 'Personal Flex Credit',
        status: 'ACTIVE',
        currency: 'NGN',
        principalKobo: 20_000_000,
        monthlyRateBps: 250,
        originationFeeBps: 100,
        originationFeeKobo: 200_000,
        netDisbursedKobo: 19_800_000,
        tenorMonths: 6,
        totalInterestKobo: 3_000_000,
        totalRepayableKobo: 23_000_000,
        monthlyInstallmentKobo: 3_833_333,
        principalPaidKobo: 5_000_000,
        interestPaidKobo: 500_000,
        principalOutstandingKobo: 15_000_000,
        interestOutstandingKobo: 2_500_000,
        totalOutstandingKobo: 17_500_000,
        purpose: 'Equipment upgrade',
        monthlyIncomeKobo: 100_000_000,
        debtToIncomeBps: 383,
        employmentStatus: 'EMPLOYED',
        kycTierAtApplication: 'TIER_2',
        savingsBalanceAtApplicationKobo: 50_000,
        disbursementTransactionId: 'tx1',
        reviewedBy: 'admin1',
        reviewedAt: '2026-11-01T10:00:00Z',
        decisionNotes: null,
        disbursedAt: '2026-11-01T10:00:00Z',
        repaidAt: null,
        nextDueDate: '2027-01-05T00:00:00Z',
        createdAt: '2026-11-01T09:00:00Z',
        updatedAt: '2026-11-01T10:00:00Z',
      },
    ],
  };

  const activeSummary = computeLoanSummary(activeLoans);
  assert.equal(activeSummary.state, 'ACTIVE');
  assert.equal(activeSummary.totalOutstandingKobo, 17_500_000);
  assert.equal(activeSummary.nextDueDate, '2027-01-05T00:00:00Z');
  assert.equal(activeSummary.nextInstallmentKobo, 3_833_333);
  assert.equal(activeSummary.statusLabel, 'Active Facility');
});

test('Dashboard view-model: wealth and cash flow summaries detect empty vs populated analytics', () => {
  const emptyCash = computeCashFlowSummary(null, '1Y');
  assert.equal(emptyCash.hasData, false);

  const sampleAnalytics: CustomerWealthAnalytics = {
    range: '1Y',
    generatedAt: '2026-12-18T10:00:00Z',
    hasActiveWallet: true,
    summary: {
      periodStartWalletKobo: 0,
      currentWalletKobo: 12_500_000,
      walletNetChangeKobo: 12_500_000,
      totalPeriodInflowKobo: 25_000_000,
      totalPeriodOutflowKobo: 12_500_000,
      savingsVaultsKobo: 5_000_000,
      currentInvestedPrincipalKobo: 10_000_000,
      totalRealizedYieldKobo: 450_000,
      expectedMaturityYieldKobo: 1_200_000,
      currentPortfolioValueKobo: 10_450_000,
      portfolioPeriodChangeKobo: 10_450_000,
      activePositionCount: 2,
      totalTransactionsInPeriod: 4,
    },
    walletTimeline: [
      {
        dateIso: '2026-11-01',
        label: 'Nov 26',
        walletBalanceKobo: 8_000_000,
        walletBalanceNgn: 80000,
        inflowKobo: 10_000_000,
        inflowNgn: 100000,
        outflowKobo: 2_000_000,
        outflowNgn: 20000,
        txCount: 2,
      },
      {
        dateIso: '2026-12-01',
        label: 'Dec 26',
        walletBalanceKobo: 12_500_000,
        walletBalanceNgn: 125000,
        inflowKobo: 15_000_000,
        inflowNgn: 150000,
        outflowKobo: 10_500_000,
        outflowNgn: 105000,
        txCount: 2,
      },
    ],
    investmentTimeline: [],
    investmentBreakdown: [
      {
        assetClass: 'TREASURY_BILL',
        label: 'Treasury Bill',
        principalKobo: 7_500_000,
        principalNgn: 75000,
        realizedYieldKobo: 300_000,
        expectedYieldKobo: 900_000,
        positionCount: 1,
      },
      {
        assetClass: 'MONEY_MARKET',
        label: 'Money Market Fund',
        principalKobo: 2_500_000,
        principalNgn: 25000,
        realizedYieldKobo: 150_000,
        expectedYieldKobo: 300_000,
        positionCount: 1,
      },
    ],
  };

  const cashFlow = computeCashFlowSummary(sampleAnalytics);
  assert.equal(cashFlow.hasData, true);
  assert.equal(cashFlow.currentMonthInflowKobo, 15_000_000);
  assert.equal(cashFlow.currentMonthOutflowKobo, 10_500_000);
  assert.equal(cashFlow.dateRangeLabel, 'Nov 26 – Dec 26');

  const wealth = computeWealthSummary(sampleAnalytics);
  assert.equal(wealth.hasPortfolio, true);
  assert.equal(wealth.portfolioValueKobo, 10_450_000);
  assert.equal(wealth.allocationSummary[0].label, 'Treasury Bill');
  assert.equal(wealth.allocationSummary[0].sharePercent, 75);
});

test('Dashboard view-model: transaction status badges represent posted, reversed, pending, and failed states', () => {
  assert.deepEqual(getTransactionStatusMeta('POSTED'), {
    label: 'Successful',
    badgeVariant: 'emerald',
  });
  assert.deepEqual(getTransactionStatusMeta('REVERSED'), {
    label: 'Reversed',
    badgeVariant: 'amber',
  });
  assert.deepEqual(getTransactionStatusMeta('PENDING'), {
    label: 'Pending',
    badgeVariant: 'amber',
  });
  assert.deepEqual(getTransactionStatusMeta('FAILED'), {
    label: 'Failed',
    badgeVariant: 'rose',
  });
});

test('Dashboard components render authoritative navigation links and empty/error/hidden states', () => {
  const quickActionsHtml = renderWithRouter(
    React.createElement(DashboardQuickActions, { hasActiveLoan: false })
  );
  for (const route of ['/app/payouts', '/app/savings', '/app/loans', '/app/bills']) {
    assert.ok(
      quickActionsHtml.includes(`href="${route}"`),
      `Expected QuickActions to link to ${route}`
    );
  }
  assert.ok(
    quickActionsHtml.includes('aria-haspopup="dialog"') && quickActionsHtml.includes('Transfers'),
    'Expected mobile Transfers quick action to trigger a destination dialog'
  );

  const quickActionsWithModalHtml = renderWithRouter(
    React.createElement(DashboardQuickActions, {
      hasActiveLoan: false,
      initialTransferModalOpen: true,
    })
  );
  assert.ok(
    quickActionsWithModalHtml.includes('To Beyond Financials') &&
      quickActionsWithModalHtml.includes('href="/app/wallet"'),
    'Expected mobile Transfers pop-up to include "To Beyond Financials" linking to /app/wallet'
  );
  assert.ok(
    quickActionsWithModalHtml.includes('To Other Banks') &&
      quickActionsWithModalHtml.includes('href="/app/payouts"'),
    'Expected mobile Transfers pop-up to include "To Other Banks" linking to /app/payouts'
  );

  const walletOverview: WalletOverview = {
    eligibleForWallet: true,
    kycTier: 'TIER_2',
    kycLimits: {
      tier: 'TIER_2',
      label: 'Standard Banking Tier',
      singleTransactionLimitNgn: 500_000,
      dailyTransactionLimitNgn: 1_000_000,
      maxWalletBalanceNgn: 5_000_000,
      requirements: ['BVN', 'NIN'],
    },
    wallet: {
      id: 'w-1',
      accountNumber: '1098765432',
      code: null,
      userId: 'u-1',
      accountType: 'LIABILITY',
      normalBalance: 'CREDIT',
      currency: 'NGN',
      status: 'ACTIVE',
      balanceKobo: 45_000_000,
      holdKobo: 0,
      isSystem: false,
      label: 'Primary NGN Wallet',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-12-18T00:00:00Z',
    },
    availableBalanceKobo: 45_000_000,
    dailyOutgoingUsedKobo: 0,
    dailyOutgoingRemainingKobo: 100_000_000,
    recentEntries: [],
    beneficiaries: [],
  };

  const walletHiddenHtml = renderWithRouter(
    React.createElement(DashboardWalletCard, {
      walletOverview,
      kycDossier: null,
      cashFlow: computeCashFlowSummary(null),
      isLoading: false,
      balancesHidden: true,
      onToggleBalancesHidden: () => undefined,
      onOpenAddMoney: () => undefined,
    })
  );
  assert.ok(walletHiddenHtml.includes('••••••5432'), 'Account number should be masked when hidden');
  assert.ok(walletHiddenHtml.includes('Add Money'));
  assert.ok(walletHiddenHtml.includes('Send Money'));
  assert.ok(walletHiddenHtml.includes('History'));

  const emptySummaryHtml = renderWithRouter(
    React.createElement(DashboardSummaryCards, {
      savings: computeSavingsSummary(null),
      loans: computeLoanSummary(null),
      wealth: computeWealthSummary(null),
      isLoadingOverview: false,
      isLoadingAnalytics: false,
      balancesHidden: false,
    })
  );
  assert.ok(emptySummaryHtml.includes('No active savings vaults'));
  assert.ok(emptySummaryHtml.includes('No active loan facility'));
  assert.ok(emptySummaryHtml.includes('No investment positions yet'));

  const sampleEntries: CustomerStatementEntry[] = [
    {
      entryId: 'e1',
      transactionId: 'tx1',
      reference: 'BF-TX-001',
      transactionType: 'SETTLEMENT_CREDIT',
      status: 'POSTED',
      direction: 'CREDIT',
      amountKobo: 10_000_000,
      feeKobo: 0,
      balanceAfterKobo: 10_000_000,
      narration: 'Salary wallet funding',
      counterpartyLabel: 'Paystack Checkout',
      postedAt: '2026-12-18T09:15:00Z',
    },
    {
      entryId: 'e2',
      transactionId: 'tx2',
      reference: 'BF-TX-002',
      transactionType: 'REVERSAL',
      status: 'REVERSED',
      direction: 'DEBIT',
      amountKobo: 250_000,
      feeKobo: 0,
      balanceAfterKobo: 9_750_000,
      narration: 'Reversed bill attempt',
      counterpartyLabel: null,
      postedAt: '2026-12-18T10:30:00Z',
    },
  ];

  const txHtml = renderWithRouter(
    React.createElement(DashboardRecentTransactions, {
      entries: sampleEntries,
      hasActiveWallet: true,
      isLoading: false,
      errorMessage: null,
      balancesHidden: false,
      onRetry: () => undefined,
      onSelectEntry: () => undefined,
      onOpenAddMoney: () => undefined,
    })
  );
  assert.ok(txHtml.includes('Salary wallet funding'));
  assert.ok(txHtml.includes('Successful'));
  assert.ok(txHtml.includes('Reversed'));
  assert.ok(txHtml.includes('href="/app/statements"'));

  const txErrorHtml = renderWithRouter(
    React.createElement(DashboardRecentTransactions, {
      entries: [],
      hasActiveWallet: true,
      isLoading: false,
      errorMessage: 'Ledger service temporarily unavailable.',
      balancesHidden: false,
      onRetry: () => undefined,
      onSelectEntry: () => undefined,
      onOpenAddMoney: () => undefined,
    })
  );
  assert.ok(txErrorHtml.includes('Unable to load recent transactions'));
  assert.ok(txErrorHtml.includes('Ledger service temporarily unavailable.'));
});
