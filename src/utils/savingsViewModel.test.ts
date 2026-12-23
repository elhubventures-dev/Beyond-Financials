import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MAX_ACTIVE_SAVINGS_VAULTS,
  buildSavingsIdempotencyKey,
  classifyVaultLifecycle,
  filterSavingsVaults,
  getVaultRecentActivity,
  koboToNairaInputString,
  normalizeSavingsOperationOutcome,
  summarizeSavingsPortfolio,
  validateCreateVaultInput,
  validateVaultContribution,
  validateVaultWithdrawal,
} from './savingsViewModel';
import { CreateVaultFlowModal } from '../components/app/savings/CreateVaultFlowModal';
import { VaultMoveFlowModal } from '../components/app/savings/VaultMoveFlowModal';
import { VaultDetailModal } from '../components/app/savings/VaultDetailModal';
import { CircularProgress } from '../components/ui/CircularProgress';
import {
  SavingsPortfolioKpiGrid,
  SavingsVaultsPage,
  getVaultGridClassName,
} from '../pages/app/SavingsVaultsPage';
import {
  SavingsActivityItem,
  SavingsOverview,
  SavingsVault,
} from '../types/savingsPayments';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { AuthProvider } from '../providers/AuthProvider';

const FIXED_NOW_MS = Date.parse('2026-06-15T12:00:00.000Z');

const FLEXIBLE_VAULT: SavingsVault = {
  id: 'vault-flex-1',
  userId: 'user-1',
  name: 'Emergency Liquidity Reserve',
  category: 'Emergency Fund',
  vaultType: 'FLEXIBLE',
  status: 'ACTIVE',
  currency: 'NGN',
  targetKobo: 50_000_000, // ₦500,000.00
  balanceKobo: 20_000_000, // ₦200,000.00
  lockUntil: null,
  earlyBreakFeeBps: 0,
  createdAt: '2026-01-10T10:00:00.000Z',
  updatedAt: '2026-06-01T10:00:00.000Z',
  closedAt: null,
};

const LOCKED_UNMATURED_VAULT: SavingsVault = {
  id: 'vault-lock-1',
  userId: 'user-1',
  name: 'Lagos Annual Rent Lock',
  category: 'Rent & Housing',
  vaultType: 'LOCKED',
  status: 'ACTIVE',
  currency: 'NGN',
  targetKobo: 120_000_000,
  balanceKobo: 60_000_000, // ₦600,000.00
  lockUntil: '2026-09-15T23:59:59.000Z', // > 14 days from FIXED_NOW_MS
  earlyBreakFeeBps: 200, // 2.00%
  createdAt: '2026-02-01T10:00:00.000Z',
  updatedAt: '2026-06-01T10:00:00.000Z',
  closedAt: null,
};

const LOCKED_UPCOMING_VAULT: SavingsVault = {
  ...LOCKED_UNMATURED_VAULT,
  id: 'vault-lock-soon',
  name: 'Q3 Equipment Lock',
  category: 'Equipment & Growth',
  balanceKobo: 30_000_000,
  lockUntil: '2026-06-22T23:59:59.000Z', // 8 days from FIXED_NOW_MS
};

const LOCKED_MATURED_VAULT: SavingsVault = {
  ...LOCKED_UNMATURED_VAULT,
  id: 'vault-lock-matured',
  name: 'Completed Tuition Lock',
  category: 'Education',
  balanceKobo: 45_000_000,
  lockUntil: '2026-06-01T23:59:59.000Z', // before FIXED_NOW_MS
};

const GOAL_REACHED_VAULT: SavingsVault = {
  ...FLEXIBLE_VAULT,
  id: 'vault-goal-reached',
  name: 'Backup Generator Goal',
  targetKobo: 10_000_000,
  balanceKobo: 12_000_000,
};

const CLOSED_VAULT: SavingsVault = {
  ...FLEXIBLE_VAULT,
  id: 'vault-closed-1',
  name: 'Completed Holiday Fund',
  status: 'CLOSED',
  balanceKobo: 0,
  closedAt: '2026-05-01T09:00:00.000Z',
};

const SAMPLE_ACTIVITY: SavingsActivityItem[] = [
  {
    transactionId: 'tx-1',
    reference: 'BF-SAV-DEP-001',
    vaultId: 'vault-flex-1',
    vaultName: 'Emergency Liquidity Reserve',
    transactionType: 'SAVINGS_DEPOSIT',
    amountKobo: 10_000_000,
    feeKobo: 0,
    narration: 'Monthly reserve deposit',
    postedAt: '2026-06-10T10:00:00.000Z',
  },
  {
    transactionId: 'tx-2',
    reference: 'BF-SAV-WDR-002',
    vaultId: 'vault-lock-1',
    vaultName: 'Lagos Annual Rent Lock',
    transactionType: 'SAVINGS_WITHDRAWAL',
    amountKobo: 5_000_000,
    feeKobo: 100_000,
    narration: 'Early partial release',
    postedAt: '2026-06-12T10:00:00.000Z',
  },
];

const SAMPLE_OVERVIEW: SavingsOverview = {
  eligible: true,
  hasActiveWallet: true,
  walletBalanceKobo: 25_000_000, // ₦250,000.00
  totalSavedKobo: 167_000_000,
  activeVaultCount: 5,
  vaults: [
    FLEXIBLE_VAULT,
    LOCKED_UNMATURED_VAULT,
    LOCKED_UPCOMING_VAULT,
    LOCKED_MATURED_VAULT,
    GOAL_REACHED_VAULT,
    CLOSED_VAULT,
  ],
  recentVaultActivity: SAMPLE_ACTIVITY,
};

test('classifyVaultLifecycle distinguishes active, locked, upcoming maturity, matured, goal reached, and closed', () => {
  const flex = classifyVaultLifecycle(FLEXIBLE_VAULT, FIXED_NOW_MS);
  assert.equal(flex.stage, 'ACTIVE');
  assert.equal(flex.targetProgressPct, 40);
  assert.equal(flex.isLockedUnmatured, false);

  const locked = classifyVaultLifecycle(LOCKED_UNMATURED_VAULT, FIXED_NOW_MS);
  assert.equal(locked.stage, 'ACTIVE');
  assert.equal(locked.label, 'Locked & Active');
  assert.equal(locked.isLockedUnmatured, true);
  assert.equal(locked.isUpcomingMaturity, false);
  assert.equal(locked.earlyBreakFeePctLabel, '2.00%');

  const upcoming = classifyVaultLifecycle(LOCKED_UPCOMING_VAULT, FIXED_NOW_MS);
  assert.equal(upcoming.stage, 'UPCOMING_MATURITY');
  assert.equal(upcoming.isUpcomingMaturity, true);
  assert.equal(upcoming.isLockedUnmatured, true);
  assert.equal(upcoming.daysUntilMaturity, 8);

  const matured = classifyVaultLifecycle(LOCKED_MATURED_VAULT, FIXED_NOW_MS);
  assert.equal(matured.stage, 'MATURED');
  assert.equal(matured.isMatured, true);
  assert.equal(matured.isLockedUnmatured, false);
  assert.equal(matured.daysUntilMaturity, 0);

  const reached = classifyVaultLifecycle(GOAL_REACHED_VAULT, FIXED_NOW_MS);
  assert.equal(reached.stage, 'GOAL_REACHED');
  assert.equal(reached.targetProgressPct, 100);

  const closed = classifyVaultLifecycle(CLOSED_VAULT, FIXED_NOW_MS);
  assert.equal(closed.stage, 'CLOSED');
  assert.equal(closed.isLockedUnmatured, false);
});

test('summarizeSavingsPortfolio calculates exact integer kobo aggregates and sorts upcoming maturities', () => {
  const summary = summarizeSavingsPortfolio(SAMPLE_OVERVIEW, FIXED_NOW_MS);
  assert.equal(summary.totalSavedKobo, 167_000_000);
  assert.equal(summary.availableWalletKobo, 25_000_000);
  assert.equal(summary.combinedHoldingsKobo, 192_000_000);
  assert.equal(summary.activeVaultCount, 5);
  assert.equal(summary.closedVaultCount, 1);
  assert.equal(summary.flexibleCount, 2);
  assert.equal(summary.lockedCount, 3);
  assert.equal(summary.targetReachedCount, 1);
  assert.equal(summary.maturedVaults.length, 1);
  assert.equal(summary.maturedVaults[0].id, 'vault-lock-matured');
  assert.equal(summary.upcomingMaturityVaults.length, 1);
  assert.equal(summary.upcomingMaturityVaults[0].id, 'vault-lock-soon');
  assert.equal(summary.canCreateMoreVaults, true);

  const atLimit = summarizeSavingsPortfolio(
    { ...SAMPLE_OVERVIEW, activeVaultCount: MAX_ACTIVE_SAVINGS_VAULTS },
    FIXED_NOW_MS
  );
  assert.equal(atLimit.canCreateMoreVaults, false);
});

test('validateCreateVaultInput enforces vault cap, name length, optional target, and 7d-5y lock window', () => {
  const capped = validateCreateVaultInput({
    name: 'Valid Vault',
    category: 'General',
    vaultType: 'FLEXIBLE',
    targetNgn: '',
    lockUntilDate: '',
    activeVaultCount: MAX_ACTIVE_SAVINGS_VAULTS,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(capped.isValid, false);
  assert.ok(capped.limitError);

  const shortName = validateCreateVaultInput({
    name: 'A',
    category: 'General',
    vaultType: 'FLEXIBLE',
    targetNgn: '',
    lockUntilDate: '',
    activeVaultCount: 1,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(shortName.isValid, false);
  assert.ok(shortName.nameError);

  const badTarget = validateCreateVaultInput({
    name: 'Emergency Reserve',
    category: 'Emergency Fund',
    vaultType: 'FLEXIBLE',
    targetNgn: '0',
    lockUntilDate: '',
    activeVaultCount: 1,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(badTarget.isValid, false);
  assert.ok(badTarget.targetError);

  const lockTooSoon = validateCreateVaultInput({
    name: 'Short Lock',
    category: 'General',
    vaultType: 'LOCKED',
    targetNgn: '100000',
    lockUntilDate: '2026-06-18', // only 3 days ahead
    activeVaultCount: 1,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(lockTooSoon.isValid, false);
  assert.ok(lockTooSoon.lockDateError);

  const lockTooFar = validateCreateVaultInput({
    name: 'Decade Lock',
    category: 'General',
    vaultType: 'LOCKED',
    targetNgn: '',
    lockUntilDate: '2035-01-01', // > 5 years ahead
    activeVaultCount: 1,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(lockTooFar.isValid, false);
  assert.ok(lockTooFar.lockDateError);

  const validLocked = validateCreateVaultInput({
    name: '  Rent Lock 2027  ',
    category: 'Rent & Housing',
    vaultType: 'LOCKED',
    targetNgn: '250,000.50',
    lockUntilDate: '2026-12-15',
    activeVaultCount: 2,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(validLocked.isValid, true);
  assert.equal(validLocked.cleanName, 'Rent Lock 2027');
  assert.equal(validLocked.targetKobo, 25_000_050);
  assert.ok(validLocked.lockUntilIso);
});

test('validateVaultContribution enforces wallet status, vault status, positive kobo, and available wallet balance', () => {
  assert.equal(
    validateVaultContribution({
      rawAmount: '5000',
      availableWalletKobo: 1_000_000,
      vaultStatus: 'ACTIVE',
      hasActiveWallet: false,
    }).errorCode,
    'WALLET_INACTIVE'
  );

  assert.equal(
    validateVaultContribution({
      rawAmount: '5000',
      availableWalletKobo: 1_000_000,
      vaultStatus: 'CLOSED',
      hasActiveWallet: true,
    }).errorCode,
    'VAULT_CLOSED'
  );

  assert.equal(
    validateVaultContribution({
      rawAmount: '300000',
      availableWalletKobo: 25_000_000, // ₦250,000
      vaultStatus: 'ACTIVE',
      hasActiveWallet: true,
    }).errorCode,
    'INSUFFICIENT_WALLET_BALANCE'
  );

  const ok = validateVaultContribution({
    rawAmount: '15,000.25',
    availableWalletKobo: 25_000_000,
    vaultStatus: 'ACTIVE',
    hasActiveWallet: true,
  });
  assert.equal(ok.isValid, true);
  assert.equal(ok.amountKobo, 1_500_025);
  assert.equal(ok.feeKobo, 0);
  assert.equal(ok.netToVaultKobo, 1_500_025);
});

test('validateVaultWithdrawal calculates exact integer early-break penalty and requires explicit confirmation for unmatured locked vaults', () => {
  // Unmatured locked vault without confirmation -> blocked
  const unconfirmed = validateVaultWithdrawal({
    rawAmount: '100000', // ₦100,000 = 10_000_000 kobo
    vault: LOCKED_UNMATURED_VAULT,
    hasActiveWallet: true,
    confirmEarlyBreak: false,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(unconfirmed.isValid, false);
  assert.equal(unconfirmed.errorCode, 'EARLY_BREAK_UNCONFIRMED');
  assert.equal(unconfirmed.requiresEarlyBreakConfirm, true);
  assert.equal(unconfirmed.penaltyKobo, 200_000); // 2.00% = ₦2,000.00
  assert.equal(unconfirmed.netToWalletKobo, 9_800_000); // ₦98,000.00

  // Unmatured locked vault WITH confirmation -> valid
  const confirmed = validateVaultWithdrawal({
    rawAmount: '100000',
    vault: LOCKED_UNMATURED_VAULT,
    hasActiveWallet: true,
    confirmEarlyBreak: true,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(confirmed.isValid, true);
  assert.equal(confirmed.penaltyKobo, 200_000);
  assert.equal(confirmed.netToWalletKobo, 9_800_000);

  // Matured locked vault -> ₦0.00 penalty, no early-break confirmation required
  const matured = validateVaultWithdrawal({
    rawAmount: '100000',
    vault: LOCKED_MATURED_VAULT,
    hasActiveWallet: true,
    confirmEarlyBreak: false,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(matured.isValid, true);
  assert.equal(matured.requiresEarlyBreakConfirm, false);
  assert.equal(matured.penaltyKobo, 0);
  assert.equal(matured.netToWalletKobo, 10_000_000);

  // Exceeds vault balance -> blocked
  const excess = validateVaultWithdrawal({
    rawAmount: '900000',
    vault: FLEXIBLE_VAULT,
    hasActiveWallet: true,
    confirmEarlyBreak: false,
    nowMs: FIXED_NOW_MS,
  });
  assert.equal(excess.isValid, false);
  assert.equal(excess.errorCode, 'INSUFFICIENT_VAULT_BALANCE');
});

test('normalizeSavingsOperationOutcome never converts network errors into SUCCESS', () => {
  assert.equal(normalizeSavingsOperationOutcome({ networkError: true, httpOk: true, payloadSuccess: true }), 'UNCERTAIN');
  assert.equal(normalizeSavingsOperationOutcome({ networkError: false, httpOk: false, payloadSuccess: false }), 'FAILED');
  assert.equal(normalizeSavingsOperationOutcome({ networkError: false, httpOk: true, payloadSuccess: false }), 'FAILED');
  assert.equal(normalizeSavingsOperationOutcome({ networkError: false, httpOk: true, payloadSuccess: true }), 'SUCCESS');
});

test('filterSavingsVaults, getVaultRecentActivity, koboToNairaInputString, and idempotency keys behave deterministically', () => {
  const matured = filterSavingsVaults(SAMPLE_OVERVIEW.vaults, 'MATURED', '', FIXED_NOW_MS);
  assert.equal(matured.length, 1);
  assert.equal(matured[0].id, 'vault-lock-matured');

  const closed = filterSavingsVaults(SAMPLE_OVERVIEW.vaults, 'CLOSED', '', FIXED_NOW_MS);
  assert.equal(closed.length, 1);
  assert.equal(closed[0].id, 'vault-closed-1');

  const search = filterSavingsVaults(SAMPLE_OVERVIEW.vaults, 'ACTIVE', 'rent', FIXED_NOW_MS);
  assert.equal(search.length, 1);
  assert.equal(search[0].id, 'vault-lock-1');

  const scopedActivity = getVaultRecentActivity(SAMPLE_ACTIVITY, 'vault-flex-1');
  assert.equal(scopedActivity.length, 1);
  assert.equal(scopedActivity[0].reference, 'BF-SAV-DEP-001');

  assert.equal(koboToNairaInputString(150_000), '1500');
  assert.equal(koboToNairaInputString(150_050), '1500.50');
  assert.equal(koboToNairaInputString(105), '1.05');

  const k1 = buildSavingsIdempotencyKey();
  const k2 = buildSavingsIdempotencyKey();
  assert.ok(k1.length >= 16);
  assert.notEqual(k1, k2);
});

test('SSR smoke: CreateVaultFlowModal renders real products and honest zero-rate/recurring disclosures', () => {
  const html = renderToStaticMarkup(
    React.createElement(CreateVaultFlowModal, {
      isOpen: true,
      initialVaultType: 'FLEXIBLE',
      activeVaultCount: 2,
      hasActiveWallet: true,
      onClose: () => undefined,
      onCreated: () => undefined,
      onFundNewVault: () => undefined,
      onInspectNewVault: () => undefined,
      onRefreshOverview: () => undefined,
    })
  );

  assert.match(html, /Flexible Goal Vault/);
  assert.match(html, /Time-Locked Vault/);
  assert.match(html, /0\.00% \(Disciplined Custody\)/);
  assert.match(html, /Automated recurring debit schedules are not yet enabled/);
});

test('SSR smoke: VaultMoveFlowModal renders early-break disclosure for unmatured locked withdrawals and deposit controls', () => {
  const futureLockedVault: SavingsVault = {
    ...LOCKED_UNMATURED_VAULT,
    lockUntil: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
  };
  const withdrawHtml = renderToStaticMarkup(
    React.createElement(VaultMoveFlowModal, {
      isOpen: true,
      mode: 'WITHDRAW',
      vault: futureLockedVault,
      availableWalletKobo: 25_000_000,
      hasActiveWallet: true,
      onClose: () => undefined,
      onComplete: () => undefined,
      onRefreshOverview: () => undefined,
    })
  );
  assert.match(withdrawHtml, /Early-Break Policy \(2\.00% Fee\)/);
  assert.match(withdrawHtml, /Withdrawal Amount \(NGN\)/);
  assert.match(withdrawHtml, /25%/);
  assert.match(withdrawHtml, /Max/);

  const depositHtml = renderToStaticMarkup(
    React.createElement(VaultMoveFlowModal, {
      isOpen: true,
      mode: 'DEPOSIT',
      vault: FLEXIBLE_VAULT,
      availableWalletKobo: 25_000_000,
      hasActiveWallet: true,
      onClose: () => undefined,
      onComplete: () => undefined,
      onRefreshOverview: () => undefined,
    })
  );
  assert.match(depositHtml, /Contribution Amount \(NGN\)/);
  assert.match(depositHtml, /Net Added to Vault/);
});

test('SSR smoke: VaultDetailModal renders 1:1 custody balance, ₦0.00 accrued interest, matured notice, and statement link', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(VaultDetailModal, {
        isOpen: true,
        vault: LOCKED_MATURED_VAULT,
        recentActivity: SAMPLE_ACTIVITY,
        hasActiveWallet: true,
        onClose: () => undefined,
        onContribute: () => undefined,
        onWithdraw: () => undefined,
        onRequestCloseVault: () => undefined,
      })
    )
  );

  assert.match(html, /Current Principal Balance \(1:1 Custody\)/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /Actual Accrued Interest/);
  assert.match(html, /₦0\.00/);
  assert.match(html, /0\.00% \(Custody\)/);
  assert.match(html, /Vault Matured — Penalty-Free Withdrawal Unlocked/);
  assert.match(html, /Full Statement/);
});

test('SSR smoke: CircularProgress renders accessible progressbar ring, clamps out-of-range values, and applies tone styling', () => {
  const midHtml = renderToStaticMarkup(
    React.createElement(CircularProgress, {
      value: 68,
      tone: 'royal',
      ariaLabel: 'Emergency Reserve target 68% complete',
    })
  );
  assert.match(midHtml, /role="progressbar"/);
  assert.match(midHtml, /aria-valuenow="68"/);
  assert.match(midHtml, /aria-label="Emergency Reserve target 68% complete"/);
  assert.match(midHtml, />68%</);
  assert.match(midHtml, /stroke-\[#0046AD\]/);

  const overHtml = renderToStaticMarkup(
    React.createElement(CircularProgress, {
      value: 145,
      tone: 'emerald',
    })
  );
  assert.match(overHtml, /aria-valuenow="100"/);
  assert.match(overHtml, />100%</);
  assert.match(overHtml, /stroke-emerald-600/);

  const underHtml = renderToStaticMarkup(
    React.createElement(CircularProgress, {
      value: -12,
      tone: 'amber',
    })
  );
  assert.match(underHtml, /aria-valuenow="0"/);
  assert.match(underHtml, />0%</);
});

test('SSR regression: SavingsVaultsPage renders inside AppShell rather than bare full-bleed markup', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(
          AuthProvider,
          null,
          React.createElement(SavingsVaultsPage)
        )
      )
    )
  );
  // While AuthProvider is initializing on first SSR render, AppShell renders its portal loading shell
  assert.match(html, /Loading Beyond Financials Portal/);
});

test('Phase 4B regression: SavingsPortfolioKpiGrid aligns all 4 KPI cards and places 0.00% Custody badge beside value instead of crowding heading', () => {
  const summary = summarizeSavingsPortfolio(SAMPLE_OVERVIEW, FIXED_NOW_MS);
  const html = renderToStaticMarkup(
    React.createElement(SavingsPortfolioKpiGrid, { portfolio: summary })
  );

  // All 4 KPI cards use equal-height flex-column layout
  const equalHeightCards = html.match(/h-full flex flex-col/g) || [];
  assert.equal(equalHeightCards.length, 4);

  // All 4 headings and honest 0.00% Custody disclosure are present
  assert.match(html, /Total Savings Balance/);
  assert.match(html, /Available NGN Wallet/);
  assert.match(html, /Active Savings Vaults/);
  assert.match(html, /Actual Accrued Interest/);
  assert.match(html, /Zero-rate disciplined custody vaults — no APY advertised/);

  // 0.00% Custody badge sits inline with ₦0.00 value in StatCard's dedicated badge slot rather than crowding the heading
  const headingPos = html.indexOf('Actual Accrued Interest');
  const valuePos = html.indexOf('₦0.00', headingPos);
  const badgePos = html.indexOf('0.00% Custody', valuePos);
  assert.ok(
    headingPos > -1 && valuePos > headingPos && badgePos > valuePos,
    '0.00% Custody badge must appear after ₦0.00 value, never in the heading row'
  );
});

test('Phase 4B regression: getVaultGridClassName expands single vault cleanly and keeps 2-col desktop grid for multiple vaults', () => {
  const single = getVaultGridClassName(1);
  assert.equal(single, 'grid grid-cols-1 gap-4');
  assert.doesNotMatch(single, /lg:grid-cols-2/);

  for (const count of [2, 3, 4, 10]) {
    const multi = getVaultGridClassName(count);
    assert.match(multi, /grid-cols-1/);
    assert.match(multi, /lg:grid-cols-2/);
  }
});
