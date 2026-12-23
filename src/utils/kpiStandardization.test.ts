import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KpiGrid, StatCard } from '../components/ui/StatCard';
import { Badge } from '../components/ui/Badge';
import { WalletWorkspaceKpiGrid } from '../pages/app/WalletPage';
import { PayoutsWorkspaceKpiGrid } from '../pages/app/PayoutsPage';
import { SavingsPortfolioKpiGrid } from '../pages/app/SavingsVaultsPage';
import { BillsWorkspaceKpiGrid } from '../pages/app/UtilityBillsPage';
import { LoansPortfolioKpiGrid } from '../pages/app/LoansPortalPage';
import { CapitalMarketsKpiGrid } from '../pages/app/InvestmentsPortalPage';
import { WealthPortfolioKpiGrid } from '../pages/app/WealthFoundationPage';
import { DashboardSummaryCards } from '../components/app/dashboard/DashboardSummaryCards';
import { DashboardQuickActions } from '../components/app/dashboard/DashboardQuickActions';
import { DashboardAnalyticsSection } from '../components/app/dashboard/DashboardAnalyticsSection';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { formatKoboToNgn, WalletOverview } from '../types/ledger';
import { DEFAULT_DISABLED_EXECUTION_STATUS } from './capitalMarketsViewModel';

function assertStandardizedStatCards(
  html: string,
  expectedCount: number,
  contextLabel: string,
  options?: { expectBrandAnchor?: boolean; columns?: 3 | 4 }
): void {
  const expectedColumns = options?.columns ?? (expectedCount === 3 ? 3 : 4);

  assert.match(html, /items-stretch/, `${contextLabel}: grid must stretch cards to equal height`);
  assert.match(html, /gap-4/, `${contextLabel}: grid must use standardized gap-4 spacing`);
  assert.match(html, /w-full min-w-0/, `${contextLabel}: grid wrapper must enforce min-w-0 overflow safety`);

  if (expectedColumns === 3) {
    assert.match(
      html,
      /grid-cols-1 lg:grid-cols-3/,
      `${contextLabel}: 3-column KPI grid must stack cleanly at 360px & 768px (beside 256px sidebar) and expand to 3 columns at 1440px & 1920px`
    );
    assert.doesNotMatch(
      html,
      /md:grid-cols-3/,
      `${contextLabel}: 3-column KPI grid must not split into 144px columns at 768px (md)`
    );
  } else {
    assert.match(
      html,
      /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/,
      `${contextLabel}: 4-column KPI grid must render 1 col at 360px, 2 cols at 768px, and 4 cols at 1440px & 1920px`
    );
  }

  if (options?.expectBrandAnchor !== false) {
    assert.match(
      html,
      /bg-\[#001B40\]/,
      `${contextLabel}: primary KPI card must anchor visual hierarchy in Midnight Navy brand tone`
    );
  }

  const equalHeightCards = html.match(/h-full flex flex-col min-w-0/g) || [];
  assert.equal(
    equalHeightCards.length,
    expectedCount,
    `${contextLabel}: expected ${expectedCount} equal-height, min-w-0 overflow-safe StatCards`
  );

  const headerRows = html.match(/flex items-start justify-between gap-3 min-h-\[40px\]/g) || [];
  assert.equal(
    headerRows.length,
    expectedCount,
    `${contextLabel}: expected ${expectedCount} top-aligned min-h-[40px] KPI header rows`
  );

  const valueRows = html.match(/mt-3 flex flex-wrap items-center gap-x-2 gap-y-1\.5 min-h-\[34px\] min-w-0/g) || [];
  assert.equal(
    valueRows.length,
    expectedCount,
    `${contextLabel}: expected ${expectedCount} uniform min-h-[34px] KPI value rows`
  );

  const displayValues =
    html.match(
      /min-w-0 max-w-full break-words font-display text-2xl lg:text-\[26px\] font-bold tracking-tight tabular-amount leading-tight/g
    ) || [];
  assert.equal(
    displayValues.length,
    expectedCount,
    `${contextLabel}: expected ${expectedCount} standardized Outfit tabular metric values`
  );

  const normalizedIcons = html.match(/\[&amp;&gt;svg\]:w-\[18px\] \[&amp;&gt;svg\]:h-\[18px\]/g) || [];
  assert.equal(
    normalizedIcons.length,
    expectedCount,
    `${contextLabel}: expected ${expectedCount} normalized 18px top-right KPI icon chips`
  );

  assert.doesNotMatch(
    html,
    /text-\[11px\] font-bold uppercase tracking-wider/,
    `${contextLabel}: must not regress to legacy uppercase micro-label headings`
  );
}

function assertBadgeFollowsValue(
  html: string,
  labelText: string,
  valueText: string,
  badgeText: string,
  contextLabel: string
): void {
  const labelPos = html.indexOf(labelText);
  const valuePos = html.indexOf(valueText, labelPos);
  const badgePos = html.indexOf(badgeText, valuePos);
  assert.ok(
    labelPos > -1 && valuePos > labelPos && badgePos > valuePos,
    `${contextLabel}: badge "${badgeText}" must appear adjacent to value "${valueText}" rather than crowding label "${labelText}"`
  );
}

test('StatCard locks icon top-right, keeps header clean, and places badge adjacent to value', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      KpiGrid,
      { columns: 4, label: 'Sample KPI strip' },
      React.createElement(StatCard, {
        tone: 'brand',
        label: 'Invested Principal (Custody)',
        value: '₦250,000.00',
        badge: React.createElement(Badge, { variant: 'blue', size: 'sm' }, '2 Active'),
        subtext: 'Custody held 1:1',
        icon: React.createElement('svg', null),
      })
    )
  );

  assertStandardizedStatCards(html, 1, 'StatCard single');
  assertBadgeFollowsValue(html, 'Invested Principal (Custody)', '₦250,000.00', '2 Active', 'StatCard single');
});

test('All active customer portal KPI grids (Wallet, Savings, Loans, Bills, Capital Markets, Payouts, Wealth) enforce identical alignment, icon positioning, badge placement, and typography', () => {
  const sampleWalletOverview: WalletOverview = {
    eligibleForWallet: true,
    kycTier: 'TIER_2',
    kycLimits: {
      tier: 'TIER_2',
      label: 'Tier 2 Verified',
      dailyTransactionLimitNgn: 1_000_000,
      singleTransactionLimitNgn: 250_000,
      maxWalletBalanceNgn: 5_000_000,
      requirements: ['BVN', 'NIN', 'Government ID'],
    },
    wallet: {
      id: 'w-1',
      code: null,
      userId: 'u-1',
      accountNumber: '0123456789',
      accountType: 'LIABILITY',
      normalBalance: 'CREDIT',
      currency: 'NGN',
      balanceKobo: 50_000_000,
      holdKobo: 2_500_000,
      status: 'ACTIVE',
      isSystem: false,
      label: 'Primary NGN Wallet',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    availableBalanceKobo: 47_500_000,
    dailyOutgoingUsedKobo: 10_000_000,
    dailyOutgoingRemainingKobo: 90_000_000,
    beneficiaries: [],
    recentEntries: [],
  };

  // 1. Wallet (/app/wallet) — 4-column KpiGrid
  const walletHtml = renderToStaticMarkup(
    React.createElement(WalletWorkspaceKpiGrid, {
      overview: sampleWalletOverview,
      statementCount: 12,
      dailyUsedPct: 10,
    })
  );
  assertStandardizedStatCards(walletHtml, 4, 'WalletWorkspaceKpiGrid');
  assertBadgeFollowsValue(walletHtml, 'Available NGN Balance', '₦475,000.00', 'ACTIVE', 'WalletWorkspaceKpiGrid');
  assertBadgeFollowsValue(walletHtml, 'Daily Limit Remaining', '₦900,000.00', 'Tier 2', 'WalletWorkspaceKpiGrid');

  // 2. Savings Vaults (/app/savings) — 4-column KpiGrid
  const savingsHtml = renderToStaticMarkup(
    React.createElement(SavingsPortfolioKpiGrid, {
      portfolio: {
        totalSavedKobo: 25_000_000,
        availableWalletKobo: 15_000_000,
        combinedHoldingsKobo: 40_000_000,
        activeVaultCount: 2,
        flexibleCount: 1,
        lockedCount: 1,
        closedCount: 0,
        targetReachedCount: 1,
        maturedCount: 0,
        upcomingMaturities: [],
        combinedTargetKobo: 50_000_000,
        overallGoalPercent: 50,
      },
    })
  );
  assertStandardizedStatCards(savingsHtml, 4, 'SavingsPortfolioKpiGrid');
  assertBadgeFollowsValue(savingsHtml, 'Actual Accrued Interest', '₦0.00', '0.00% Custody', 'SavingsPortfolioKpiGrid');

  // 3. Utility Bills (/app/bills) — 4-column KpiGrid
  const billsHtml = renderToStaticMarkup(
    React.createElement(BillsWorkspaceKpiGrid, {
      summary: {
        hasActiveWallet: true,
        walletBalanceKobo: 15_000_000,
        dailyOutgoingRemainingKobo: 90_000_000,
        completedPaymentsCount: 3,
        refundedPaymentsCount: 0,
        completedVolumeKobo: 4_500_000,
        savedBillersCount: 2,
        activeProvidersCount: 8,
      },
    })
  );
  assertStandardizedStatCards(billsHtml, 4, 'BillsWorkspaceKpiGrid');

  // 4. Credit & Loans (/app/loans) — 4-column KpiGrid (verifies brand anchor even at zero balance)
  const loansHtml = renderToStaticMarkup(
    React.createElement(LoansPortfolioKpiGrid, {
      summary: {
        hasActiveWallet: true,
        walletBalanceKobo: 15_000_000,
        walletAccountNumber: '0123456789',
        kycTier: 'TIER_2',
        savingsBalanceKobo: 25_000_000,
        maxEligiblePrincipalKobo: 50_000_000,
        eligibleProductsCount: 2,
        totalProductsCount: 3,
        totalOutstandingKobo: 0,
        totalPrincipalOutstandingKobo: 0,
        totalInterestOutstandingKobo: 0,
        activeCount: 0,
        pendingCount: 0,
        repaidCount: 1,
        rejectedCount: 0,
        nextDueLoan: null,
      },
    })
  );
  assertStandardizedStatCards(loansHtml, 4, 'LoansPortfolioKpiGrid');
  assertBadgeFollowsValue(loansHtml, 'Max Eligible Principal', '₦500,000.00', 'Tier 2', 'LoansPortfolioKpiGrid');

  // 5. Capital Markets (/app/capital-markets & /app/investments) — 4-column KpiGrid (verifies brand anchor even at zero balance)
  const capitalHtml = renderToStaticMarkup(
    React.createElement(CapitalMarketsKpiGrid, {
      summary: {
        executionStatus: DEFAULT_DISABLED_EXECUTION_STATUS,
        hasActiveWallet: true,
        kycTier: 'TIER_2',
        walletBalanceKobo: 15_000_000,
        dailyOutgoingRemainingKobo: 90_000_000,
        totalActivePrincipalKobo: 0,
        totalRealizedYieldKobo: 1_200_000,
        totalExpectedMaturityYieldKobo: 0,
        activePositionsCount: 0,
        redeemedPositionsCount: 1,
        totalPositionsCount: 1,
        eligibleProductsCount: 5,
        totalProductsCount: 5,
        allocationBreakdown: [],
      },
    })
  );
  assertStandardizedStatCards(capitalHtml, 4, 'CapitalMarketsKpiGrid');
  assertBadgeFollowsValue(capitalHtml, 'Recorded Principal (Internal)', '₦0.00', '0 Active', 'CapitalMarketsKpiGrid');
  assertBadgeFollowsValue(capitalHtml, 'Available NGN Wallet', '₦150,000.00', 'Tier 2', 'CapitalMarketsKpiGrid');

  // 6. External Payouts (/app/payouts) — 3-column KpiGrid
  const payoutsHtml = renderToStaticMarkup(
    React.createElement(PayoutsWorkspaceKpiGrid, {
      walletOverview: sampleWalletOverview,
      railStatus: {
        provider: 'treasury_manual',
        externalFundingEnabled: false,
        externalPayoutsEnabled: true,
        externalPayoutFeeKobo: 5_000,
        notice: 'Treasury review active',
        supportedBanks: [],
      },
      queueSummary: {
        pendingCount: 1,
        pendingHoldKobo: 2_500_000,
        settledCount: 4,
        settledVolumeKobo: 18_000_000,
        rejectedCount: 0,
      },
    })
  );
  assertStandardizedStatCards(payoutsHtml, 3, 'PayoutsWorkspaceKpiGrid');
  assertBadgeFollowsValue(payoutsHtml, 'Available NGN Balance', '₦475,000.00', 'Tier 2', 'PayoutsWorkspaceKpiGrid');
  assertBadgeFollowsValue(payoutsHtml, 'Pending Treasury Queue', '₦25,000.00', '1 pending', 'PayoutsWorkspaceKpiGrid');

  // 7. Wealth Foundation (/app/wealth) — 4-column KpiGrid
  const wealthHtml = renderToStaticMarkup(
    React.createElement(WealthPortfolioKpiGrid, {
      portfolio: {
        walletCashKobo: 15_000_000,
        savingsVaultsKobo: 25_000_000,
        fixedIncomePrincipalKobo: 30_000_000,
        fixedIncomeRealizedYieldKobo: 1_200_000,
        activeLoanLiabilitiesKobo: 12_000_000,
        totalAssetsKobo: 70_000_000,
        netWealthKobo: 58_000_000,
        allocations: [],
      },
      formatAmount: formatKoboToNgn,
    })
  );
  assertStandardizedStatCards(wealthHtml, 4, 'WealthPortfolioKpiGrid');
});

test('DashboardSummaryCards matches StatCard Outfit display value scale and equal-height alignment', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(DashboardSummaryCards, {
        savings: {
          hasVaults: true,
          activeVaultCount: 2,
          totalSavedKobo: 25_000_000,
          combinedTargetKobo: 50_000_000,
          progressPercent: 50,
          primaryVaultName: 'Emergency Fund',
        },
        loans: {
          state: 'ACTIVE',
          activeLoanCount: 1,
          totalOutstandingKobo: 12_000_000,
          pendingLoanPrincipalKobo: null,
          productName: 'Salary Advance',
          statusLabel: 'Active',
          nextDueDate: '2026-07-15T00:00:00.000Z',
          nextInstallmentKobo: 2_500_000,
          maxEligiblePrincipalKobo: 50_000_000,
        },
        wealth: {
          hasPortfolio: true,
          activePositionCount: 2,
          portfolioValueKobo: 30_000_000,
          realizedYieldKobo: 1_200_000,
          allocationSummary: [{ label: 'Treasury Bills', sharePercent: 100 }],
        },
        isLoadingOverview: false,
        isLoadingAnalytics: false,
        balancesHidden: false,
      })
    )
  );

  assert.match(html, /grid-cols-1 lg:grid-cols-3 gap-4 items-stretch w-full min-w-0/);
  assert.doesNotMatch(html, /md:grid-cols-3/);
  const cards = html.match(/h-full min-w-0 flex(?:-col)?/g) || [];
  assert.ok(cards.length >= 3, 'All 3 DashboardSummaryCards must enforce h-full and min-w-0');

  const values =
    html.match(/min-w-0 break-words font-display text-2xl lg:text-\[26px\] font-bold tracking-tight leading-tight/g) ||
    [];
  assert.equal(values.length, 3, 'All 3 DashboardSummaryCards must use the standardized Outfit metric scale');

  const icons = html.match(/\[&amp;&gt;svg\]:w-\[18px\] \[&amp;&gt;svg\]:h-\[18px\]/g) || [];
  assert.equal(icons.length, 3, 'All 3 DashboardSummaryCards must normalize icons to 18px');
});

test('DashboardQuickActions and DashboardAnalyticsSection avoid 768px column cramping and align with 1440px/1920px grids', () => {
  const quickActionsHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(DashboardQuickActions, { hasActiveLoan: true })
    )
  );
  assert.match(
    quickActionsHtml,
    /grid-cols-2 xl:grid-cols-4 gap-4 w-full min-w-0/,
    'DashboardQuickActions desktop row must stay 2x2 at 768px and expand to 4 columns at 1440px/1920px'
  );
  assert.match(
    quickActionsHtml,
    /md:hidden grid grid-cols-4 gap-2\.5/,
    'DashboardQuickActions mobile strip must render 4 compact tiles at 360px'
  );

  const analyticsHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(DashboardAnalyticsSection, {
          analytics: null,
          cashFlow: {
            inflowKobo: 150_000_000,
            outflowKobo: 45_000_000,
            netKobo: 105_000_000,
            transactionCount: 9,
            periodLabel: '12-Month',
            range: '1Y',
            hasActivity: true,
          },
          range: '1Y',
          onRangeChange: () => {},
          isLoading: false,
          isRefreshing: false,
          errorMessage: null,
          onRetry: () => {},
          balancesHidden: false,
          onOpenAddMoney: () => {},
        })
      )
    )
  );
  assert.match(
    analyticsHtml,
    /grid-cols-1 lg:grid-cols-3 gap-4 tabular-amount w-full min-w-0/,
    'Cash flow summary figures must stack at 360px & 768px and switch to 3 columns at lg/1440px/1920px'
  );
});
