/**
 * Beyond Financials - Savings Vaults Workspace (/app/savings) — Phase 4
 *
 * Customer-facing Savings Vault workspace powered strictly by the authoritative
 * `/api/savings/*` NGN Savings Custody ledger endpoints:
 * - GET  /api/savings/overview
 * - POST /api/savings/vaults
 * - POST /api/savings/vaults/:vaultId/deposit
 * - POST /api/savings/vaults/:vaultId/withdraw
 * - POST /api/savings/vaults/:vaultId/close
 *
 * Zero fabricated yields, APYs, or automated recurring schedules.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Lock,
  PiggyBank,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Target,
  Unlock,
  Wallet,
} from 'lucide-react';
import { Link } from '../../router/Router';
import { AppShell } from '../../components/app/AppShell';
import { apiFetch } from '../../utils/apiSession';
import { formatKoboToNgn } from '../../types/ledger';
import {
  SavingsOverview,
  SavingsVault,
  SavingsVaultType,
} from '../../types/savingsPayments';
import { PageHeader } from '../../components/ui/PageHeader';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { CircularProgress } from '../../components/ui/CircularProgress';
import { CreateVaultFlowModal } from '../../components/app/savings/CreateVaultFlowModal';
import {
  VaultMoveFlowModal,
  VaultMoveMode,
} from '../../components/app/savings/VaultMoveFlowModal';
import { VaultDetailModal } from '../../components/app/savings/VaultDetailModal';
import {
  LOCKED_VAULT_DEFAULT_EARLY_BREAK_BPS,
  MAX_ACTIVE_SAVINGS_VAULTS,
  SavingsPortfolioSummary,
  VaultFilterTab,
  classifyVaultLifecycle,
  filterSavingsVaults,
  summarizeSavingsPortfolio,
} from '../../utils/savingsViewModel';

export function getVaultGridClassName(vaultCount: number): string {
  return vaultCount === 1
    ? 'grid grid-cols-1 gap-4'
    : 'grid grid-cols-1 lg:grid-cols-2 items-start gap-4';
}

export const SavingsPortfolioKpiGrid: React.FC<{ portfolio: SavingsPortfolioSummary }> = ({
  portfolio,
}) => (
  <KpiGrid columns={4} label="Savings portfolio summary">
    <StatCard
      tone="brand"
      label="Total Savings Balance"
      value={formatKoboToNgn(portfolio.totalSavedKobo)}
      subtext={`Principal held 1:1 in custody · Combined NGN: ${formatKoboToNgn(
        portfolio.combinedHoldingsKobo
      )}`}
      icon={<PiggyBank />}
    />

    <StatCard
      tone="default"
      label="Available NGN Wallet"
      value={formatKoboToNgn(portfolio.availableWalletKobo)}
      subtext="Ready for instant ₦0.00 fee vault contributions"
      icon={<Wallet />}
    />

    <StatCard
      tone="default"
      label="Active Savings Vaults"
      value={`${portfolio.activeVaultCount} / ${MAX_ACTIVE_SAVINGS_VAULTS}`}
      subtext={`${portfolio.flexibleCount} Flexible · ${portfolio.lockedCount} Time-Locked${
        portfolio.targetReachedCount > 0
          ? ` · ${portfolio.targetReachedCount} Goal Reached`
          : ''
      }`}
      icon={<Target />}
    />

    <StatCard
      tone="default"
      label="Actual Accrued Interest"
      value="₦0.00"
      badge={
        <Badge variant="slate" size="sm">
          0.00% Custody
        </Badge>
      }
      subtext="Zero-rate disciplined custody vaults — no APY advertised"
      icon={<ShieldCheck />}
    />
  </KpiGrid>
);

export const SavingsVaultsPage: React.FC = () => {
  const [overview, setOverview] = useState<SavingsOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filter & search state
  const [activeFilter, setActiveFilter] = useState<VaultFilterTab>('ACTIVE');
  const [searchQuery, setSearchQuery] = useState('');

  // Create Vault Modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createInitialType, setCreateInitialType] = useState<SavingsVaultType>('FLEXIBLE');

  // Vault Details Modal (track by ID so updates to `overview` immediately reflect)
  const [detailVaultId, setDetailVaultId] = useState<string | null>(null);

  // Contribute / Withdraw Modal
  const [moveState, setMoveState] = useState<{
    isOpen: boolean;
    mode: VaultMoveMode;
    vaultId: string | null;
  }>({ isOpen: false, mode: 'DEPOSIT', vaultId: null });

  // Close Empty Vault Confirmation Dialog
  const [closeTargetVault, setCloseTargetVault] = useState<SavingsVault | null>(null);
  const [isClosingVault, setIsClosingVault] = useState(false);
  const [actionBanner, setActionBanner] = useState<{
    variant: 'success' | 'danger' | 'info';
    title: string;
    message: string;
  } | null>(null);

  const loadOverview = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (silent) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);

    try {
      const res = await apiFetch('/api/savings/overview', { credentials: 'include' });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success || !payload?.data) {
        setLoadError(payload?.message || `Unable to load Savings Vaults (HTTP ${res.status}).`);
        return;
      }
      setOverview(payload.data as SavingsOverview);
    } catch {
      setLoadError('Network error while loading your Savings Vaults. Please try again.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const portfolio = useMemo(
    () => (overview ? summarizeSavingsPortfolio(overview) : null),
    [overview]
  );

  const filteredVaults = useMemo(() => {
    if (!overview) return [];
    return filterSavingsVaults(overview.vaults, activeFilter, searchQuery);
  }, [overview, activeFilter, searchQuery]);

  const activeVaultsList = useMemo(
    () => (overview ? overview.vaults.filter((v) => v.status === 'ACTIVE') : []),
    [overview]
  );

  const selectedDetailVault = useMemo(() => {
    if (!overview || !detailVaultId) return null;
    return overview.vaults.find((v) => v.id === detailVaultId) || null;
  }, [overview, detailVaultId]);

  const selectedMoveVault = useMemo(() => {
    if (!overview || !moveState.vaultId) return null;
    return overview.vaults.find((v) => v.id === moveState.vaultId) || null;
  }, [overview, moveState.vaultId]);

  const openCreateModal = (type: SavingsVaultType = 'FLEXIBLE') => {
    setActionBanner(null);
    setCreateInitialType(type);
    setIsCreateOpen(true);
  };

  const openMoveModal = (vault: SavingsVault, mode: VaultMoveMode) => {
    setActionBanner(null);
    setDetailVaultId(null);
    setMoveState({ isOpen: true, mode, vaultId: vault.id });
  };

  const handleCloseEmptyVault = async () => {
    if (!closeTargetVault || isClosingVault) return;
    setIsClosingVault(true);
    setActionBanner(null);

    try {
      const res = await apiFetch(
        `/api/savings/vaults/${encodeURIComponent(closeTargetVault.id)}/close`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success || !payload?.data?.overview) {
        setActionBanner({
          variant: 'danger',
          title: 'Could Not Close Vault',
          message:
            payload?.message ||
            'Unable to close this savings vault right now. Ensure its balance is ₦0.00 and try again.',
        });
        setCloseTargetVault(null);
        return;
      }

      setOverview(payload.data.overview as SavingsOverview);
      setActionBanner({
        variant: 'success',
        title: 'Savings Vault Closed',
        message:
          payload.message ||
          `"${closeTargetVault.name}" has been closed. Its ledger history remains archived in Statements.`,
      });
      if (detailVaultId === closeTargetVault.id) {
        setDetailVaultId(null);
      }
      setCloseTargetVault(null);
    } catch {
      setActionBanner({
        variant: 'danger',
        title: 'Connection Interrupted',
        message:
          'We could not confirm whether the vault was closed. Refresh your overview to verify its current status.',
      });
      setCloseTargetVault(null);
    } finally {
      setIsClosingVault(false);
    }
  };

  const earlyBreakPct = (LOCKED_VAULT_DEFAULT_EARLY_BREAK_BPS / 100).toFixed(2);

  // Initial Loading State
  if (isLoading && !overview) {
    return (
      <AppShell activeTab="savings">
        <div className="w-full min-w-0 space-y-5 sm:space-y-6">
          <PageHeader
            eyebrow="Disciplined NGN Custody"
            title="Savings Vaults"
            subtitle="Loading your 1:1 ledger-backed savings goals and recent custody activity…"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <LoadingState variant="skeleton" rows={1} />
            <LoadingState variant="skeleton" rows={1} />
            <LoadingState variant="skeleton" rows={1} />
            <LoadingState variant="skeleton" rows={1} />
          </div>
          <LoadingState variant="skeleton" rows={3} label="Loading savings vaults" />
        </div>
      </AppShell>
    );
  }

  // Hard Load Error State
  if (loadError && !overview) {
    return (
      <AppShell activeTab="savings">
        <div className="w-full min-w-0 space-y-5 sm:space-y-6">
          <PageHeader
            eyebrow="Disciplined NGN Custody"
            title="Savings Vaults"
            subtitle="Ring-fence dedicated NGN reserves in flexible or time-locked custody vaults."
          />
          <AlertBanner
            variant="danger"
            title="Unable to Load Savings Vaults"
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadOverview()}
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                Retry
              </Button>
            }
          >
            {loadError}
          </AlertBanner>
        </div>
      </AppShell>
    );
  }

  // Wallet / KYC Prerequisite Gate
  if (overview && (!overview.eligible || !overview.hasActiveWallet)) {
    return (
      <AppShell activeTab="savings">
        <div className="w-full min-w-0 space-y-5 sm:space-y-6">
          <PageHeader
            eyebrow="Disciplined NGN Custody"
            title="Savings Vaults"
            subtitle="Create flexible or time-locked savings vaults backed 1:1 on your Beyond Financials NGN ledger."
          />
          <Card variant="default" padding="md">
            <EmptyState
              compact
              icon={<Wallet className="w-6 h-6 text-[#0046AD] dark:text-blue-400" />}
              title="Activate Your NGN Wallet to Use Savings Vaults"
              description="Savings Vaults fund directly from and settle back to an active Tier 1+ Beyond Financials NGN wallet. Complete identity verification and activate your NGN wallet first."
              action={
                <>
                  <Link
                    to="/app/wallet"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#0046AD] hover:bg-[#003585] text-white text-sm font-bold transition-colors w-full sm:w-auto"
                  >
                    <span>Go to NGN Wallet</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/app/kyc"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white text-sm font-bold hover:border-[#0046AD] transition-colors w-full sm:w-auto"
                  >
                    <span>Verify Identity (KYC)</span>
                  </Link>
                </>
              }
            />
          </Card>
        </div>
      </AppShell>
    );
  }

  const safeOverview = overview!;
  const safePortfolio = portfolio!;

  const filterTabs: Array<{ id: VaultFilterTab; label: string; count: number }> = [
    { id: 'ACTIVE', label: 'Active', count: safePortfolio.activeVaultCount },
    { id: 'MATURED', label: 'Matured', count: safePortfolio.maturedVaults.length },
    { id: 'CLOSED', label: 'Closed', count: safePortfolio.closedVaultCount },
    { id: 'ALL', label: 'All Vaults', count: safeOverview.vaults.length },
  ];

  return (
    <AppShell activeTab="savings">
      <div className="w-full min-w-0 space-y-5 sm:space-y-6">
        {/* Page Header */}
        <PageHeader
          eyebrow="Disciplined NGN Custody"
          title="Savings Vaults"
          badge={
            <Badge variant="blue" size="sm" dot>
              1:1 Ledger Custody
            </Badge>
          }
          subtitle="Ring-fence capital into Flexible Goal or Time-Locked NGN vaults with transparent rules, instant wallet contributions, and full ledger traceability."
          actions={
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Button
                type="button"
                variant="outline"
                size="md"
                isLoading={isRefreshing}
                onClick={() => void loadOverview({ silent: true })}
                leftIcon={!isRefreshing ? <RefreshCw className="w-4 h-4" /> : undefined}
                className="flex-1 sm:flex-none min-h-[44px]"
              >
                Refresh
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={!safePortfolio.canCreateMoreVaults}
                onClick={() => openCreateModal('FLEXIBLE')}
                leftIcon={<Plus className="w-4 h-4" />}
                className="flex-1 sm:flex-none min-h-[44px]"
              >
                Create Vault
              </Button>
            </div>
          }
        />

      {/* Transient Feedback & Load Warning Banners */}
      {loadError && (
        <AlertBanner
          variant="warning"
          title="Showing Last Loaded Snapshot"
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadOverview({ silent: true })}
            >
              Retry
            </Button>
          }
        >
          {loadError}
        </AlertBanner>
      )}

      {actionBanner && (
        <AlertBanner
          variant={actionBanner.variant}
          title={actionBanner.title}
          onDismiss={() => setActionBanner(null)}
        >
          {actionBanner.message}
        </AlertBanner>
      )}

      {/* Primary KPI Grid */}
      <SavingsPortfolioKpiGrid portfolio={safePortfolio} />

      {/* Maturity Alerts & Manual Auto-Save Strip (natural content-driven heights) */}
      <section
        aria-label="Maturity alerts and contribution schedule"
        className="grid grid-cols-1 lg:grid-cols-2 items-start gap-4"
      >
        {/* Upcoming & Matured Locks Card */}
        <Card variant="default" padding="sm" className="sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#001B40] dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Maturity Alerts &amp; Upcoming Unlocks</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Matured locks unlock penalty-free (₦0.00 fee) for manual withdrawal to your wallet.
              </p>
            </div>
            {safePortfolio.maturedVaults.length > 0 && (
              <Badge variant="emerald" size="sm" dot className="shrink-0">
                {safePortfolio.maturedVaults.length} Matured
              </Badge>
            )}
          </div>

          {safePortfolio.maturedVaults.length === 0 &&
          safePortfolio.upcomingMaturityVaults.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/60 px-3.5 py-3 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
              <Clock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="leading-relaxed">
                No Time-Locked vaults are matured or scheduled to mature within the next 14 days.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {safePortfolio.maturedVaults.map((vault) => (
                <div
                  key={vault.id}
                  className="rounded-xl border border-emerald-200/90 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/25 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                        {vault.name}
                      </span>
                      <Badge variant="emerald" size="sm">
                        Matured — Ready
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                      Balance: {formatKoboToNgn(vault.balanceKobo)} &middot; ₦0.00 withdrawal fee
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={vault.balanceKobo <= 0}
                      onClick={() => openMoveModal(vault, 'WITHDRAW')}
                      className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-none"
                    >
                      Withdraw
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailVaultId(vault.id)}
                      className="min-h-[44px] sm:min-h-[36px] flex-1 sm:flex-none"
                    >
                      Details
                    </Button>
                  </div>
                </div>
              ))}

              {safePortfolio.upcomingMaturityVaults.map((vault) => {
                const meta = classifyVaultLifecycle(vault);
                return (
                  <div
                    key={vault.id}
                    className="rounded-xl border border-amber-200/90 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                          {vault.name}
                        </span>
                        <Badge variant="amber" size="sm">
                          {meta.label}
                        </Badge>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        {formatKoboToNgn(vault.balanceKobo)} &middot; Unlocks{' '}
                        {vault.lockUntil
                          ? new Date(vault.lockUntil).toLocaleDateString('en-NG', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })
                          : 'soon'}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailVaultId(vault.id)}
                      className="shrink-0 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto"
                    >
                      View Schedule
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Honest Recurring Contributions Status Card */}
        <Card variant="default" padding="sm" className="sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base font-bold text-[#001B40] dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                <span className="truncate">Contributions &amp; Auto-Save</span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Manual wallet-to-vault contributions post immediately with ₦0.00 fee.
              </p>
            </div>
            <Badge variant="slate" size="sm" className="shrink-0">
              Manual Only
            </Badge>
          </div>

          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/60 px-3.5 py-3 space-y-2.5">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Automated recurring debit schedules (auto-save, pause/resume, and rollovers) are{' '}
              <strong>not yet enabled</strong> on the ledger API. Fund any active vault manually
              from your NGN wallet anytime.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {activeVaultsList.length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openMoveModal(activeVaultsList[0], 'DEPOSIT')}
                  leftIcon={<ArrowDownToLine className="w-3.5 h-3.5" />}
                  className="min-h-[44px] sm:min-h-[36px] max-w-full"
                >
                  <span className="truncate">Fund &ldquo;{activeVaultsList[0].name}&rdquo;</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => openCreateModal('FLEXIBLE')}
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                  className="min-h-[44px] sm:min-h-[36px]"
                >
                  Create Your First Vault
                </Button>
              )}
              <Link
                to="/app/wallet"
                className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-[36px] px-2 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline"
              >
                <span>Check NGN Wallet</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </Card>
      </section>

      {/* Active Savings Plans Workspace */}
      <section aria-label="Savings vaults directory" className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
              Your Savings Plans
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Inspect terms, add contributions, withdraw to your wallet, or close empty vaults.
            </p>
          </div>

          <div className="w-full md:w-72 shrink-0">
            <Input
              id="bf-vault-search"
              type="search"
              placeholder="Search vaults by name or category…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftAdornment={<Search className="w-4 h-4" />}
              aria-label="Search savings vaults"
            />
          </div>
        </div>

        {/* Lifecycle Filter Tabs */}
        <div
          role="tablist"
          aria-label="Filter savings vaults by status"
          className="flex items-center gap-2 overflow-x-auto max-w-full pb-1"
        >
          {filterTabs.map((tab) => {
            const isSelected = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveFilter(tab.id)}
                className={`inline-flex items-center gap-2 min-h-[44px] px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition-colors cursor-pointer border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                  isSelected
                    ? 'bg-[#001B40] text-white border-[#001B40] dark:bg-[#0046AD] dark:border-[#0046AD]'
                    : 'bg-white dark:bg-[#0C172B] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#0046AD]/50'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono ${
                    isSelected
                      ? 'bg-white/15 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Vault Cards Grid / Empty States */}
        {safeOverview.vaults.length === 0 ? (
          <Card variant="default" padding="md">
            <EmptyState
              compact
              icon={<PiggyBank className="w-6 h-6 text-[#0046AD] dark:text-blue-400" />}
              title="No Savings Vaults Yet"
              description="Start separating your NGN reserves into Flexible Goal or Time-Locked vaults. Every vault is backed 1:1 on the Beyond Financials custody ledger with zero hidden fees."
              action={
                <>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={() => openCreateModal('FLEXIBLE')}
                    leftIcon={<Unlock className="w-4 h-4" />}
                    className="w-full sm:w-auto min-h-[44px]"
                  >
                    Create Flexible Vault
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => openCreateModal('LOCKED')}
                    leftIcon={<Lock className="w-4 h-4" />}
                    className="w-full sm:w-auto min-h-[44px]"
                  >
                    Create Time-Locked Vault
                  </Button>
                </>
              }
            />
          </Card>
        ) : filteredVaults.length === 0 ? (
          <Card variant="default" padding="md">
            <EmptyState
              compact
              icon={<Search className="w-5 h-5" />}
              title="No vaults match your current filter"
              description={
                searchQuery.trim()
                  ? `No savings vaults matched "${searchQuery.trim()}" in the ${activeFilter.toLowerCase()} view.`
                  : activeFilter === 'MATURED'
                    ? 'You currently have no matured Time-Locked vaults awaiting release.'
                    : activeFilter === 'CLOSED'
                      ? 'You have not closed any savings vaults yet.'
                      : 'Switch filter tabs or create a new savings vault.'
              }
              action={
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setActiveFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="min-h-[44px] sm:min-h-[36px]"
                >
                  Show All Vaults
                </Button>
              }
            />
          </Card>
        ) : (
          <div className={getVaultGridClassName(filteredVaults.length)}>
            {filteredVaults.map((vault) => {
              const lifecycle = classifyVaultLifecycle(vault);
              const isActive = vault.status === 'ACTIVE';
              const isSingleVault = filteredVaults.length === 1;
              const hasTarget = Boolean(
                vault.targetKobo && vault.targetKobo > 0 && lifecycle.targetProgressPct !== null
              );

              return (
                <Card
                  key={vault.id}
                  variant="default"
                  padding="md"
                  className={`flex flex-col justify-between gap-4 ${
                    !isActive ? 'opacity-80 bg-slate-50/70 dark:bg-[#081020]/70' : ''
                  }`}
                >
                  {/* Top Row: Identity + Lifecycle Badge */}
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                            vault.vaultType === 'LOCKED'
                              ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                              : 'bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300'
                          }`}
                        >
                          {vault.vaultType === 'LOCKED' ? (
                            <Lock className="w-5 h-5" aria-hidden="true" />
                          ) : (
                            <Unlock className="w-5 h-5" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-display text-base sm:text-lg font-bold text-[#001B40] dark:text-white truncate">
                            {vault.name}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {vault.category} &middot;{' '}
                            {vault.vaultType === 'LOCKED' ? 'Time-Locked' : 'Flexible Goal'}
                          </p>
                        </div>
                      </div>
                      <Badge variant={lifecycle.badgeVariant} size="sm" dot className="shrink-0">
                        {lifecycle.label}
                      </Badge>
                    </div>

                    {/* Principal Balance, Rate & Target Strip */}
                    <div className="rounded-xl bg-slate-50/80 dark:bg-[#081020] border border-slate-200/70 dark:border-slate-800/90 p-3.5 sm:p-4 space-y-3">
                      <div
                        className={
                          isSingleVault && hasTarget
                            ? 'grid grid-cols-1 lg:grid-cols-2 lg:items-center gap-3 lg:gap-6'
                            : 'space-y-3'
                        }
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              Vault Principal
                            </div>
                            <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#001B40] dark:text-white mt-0.5 break-words">
                              {formatKoboToNgn(vault.balanceKobo)}
                            </div>
                          </div>
                          <div className="sm:text-right min-w-0">
                            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              Accrued Interest
                            </div>
                            <div className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300 mt-0.5">
                              ₦0.00 (0.00% Custody)
                            </div>
                          </div>
                        </div>

                        {/* Circular Target Completion Indicator (if targetKobo configured) */}
                        {hasTarget &&
                          vault.targetKobo &&
                          lifecycle.targetProgressPct !== null && (
                            <div
                              className={`flex items-center justify-between gap-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800 ${
                                isSingleVault
                                  ? 'lg:pt-0 lg:border-t-0 lg:border-l lg:pl-6'
                                  : ''
                              }`}
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                  Target Progress
                                </div>
                                <div className="text-xs font-mono font-bold tabular-nums text-[#001B40] dark:text-white truncate">
                                  Goal: {formatKoboToNgn(vault.targetKobo)}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                                  {vault.balanceKobo >= vault.targetKobo
                                    ? 'Target reached'
                                    : `${formatKoboToNgn(
                                        vault.targetKobo - vault.balanceKobo
                                      )} remaining`}
                                </div>
                              </div>

                              <CircularProgress
                                value={lifecycle.targetProgressPct}
                                size={54}
                                strokeWidth={5}
                                tone={
                                  lifecycle.targetProgressPct >= 100
                                    ? 'emerald'
                                    : vault.vaultType === 'LOCKED'
                                      ? 'amber'
                                      : 'royal'
                                }
                                ariaLabel={`${vault.name} savings target ${lifecycle.targetProgressPct}% complete`}
                              />
                            </div>
                          )}
                      </div>

                      {/* Schedule / Withdrawal Terms Metadata */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                        {vault.vaultType === 'LOCKED' && vault.lockUntil ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>
                              {lifecycle.isMatured ? 'Matured' : 'Matures'}{' '}
                              <strong className="text-[#001B40] dark:text-slate-200">
                                {new Date(vault.lockUntil).toLocaleDateString('en-NG', {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                              </strong>
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Instant ₦0.00 fee withdrawal</span>
                          </span>
                        )}

                        {vault.vaultType === 'LOCKED' && (
                          <span className="font-mono text-[11px]">
                            {lifecycle.isMatured
                              ? 'Penalty-free unlock'
                              : `${lifecycle.earlyBreakFeePctLabel} early-break fee`}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Status-Gated Action Row (44px+ Touch Targets) */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isActive && (
                      <>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => openMoveModal(vault, 'DEPOSIT')}
                          leftIcon={<ArrowDownToLine className="w-4 h-4" />}
                          className="flex-1 sm:flex-none min-h-[44px]"
                        >
                          Contribute
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={vault.balanceKobo <= 0}
                          onClick={() => openMoveModal(vault, 'WITHDRAW')}
                          leftIcon={<ArrowUpFromLine className="w-4 h-4" />}
                          className="flex-1 sm:flex-none min-h-[44px]"
                        >
                          Withdraw
                        </Button>
                      </>
                    )}

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDetailVaultId(vault.id)}
                      leftIcon={<Eye className="w-4 h-4" />}
                      className="min-h-[44px]"
                    >
                      Details
                    </Button>

                    {isActive && vault.balanceKobo === 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setCloseTargetVault(vault)}
                        leftIcon={<Archive className="w-4 h-4" />}
                        className="min-h-[44px] text-rose-600 hover:text-rose-700 dark:text-rose-400 ml-auto"
                      >
                        Close
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Compare Savings Products Section */}
      <section aria-label="Compare savings products">
        <Card variant="default" padding="md" className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
                Compare Beyond Savings Products
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Both supported vault products are held 1:1 on the NGN Savings Custody ledger at{' '}
                <strong>0.00%</strong> pre-launch custody rate.
              </p>
            </div>
            <Badge variant="slate" size="sm">
              Up to {MAX_ACTIVE_SAVINGS_VAULTS} active vaults
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Flexible Goal Vault Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-display font-bold text-[#001B40] dark:text-white">
                    <Unlock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Flexible Goal Vault</span>
                  </div>
                  <Badge variant="emerald" size="sm">
                    ₦0 Withdrawal Fee
                  </Badge>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Ideal for emergency reserves, operating buffers, and open-ended targets where you
                  need instant liquidity back to your NGN wallet without penalty.
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <li>&bull; Published rate: 0.00% (Disciplined Custody)</li>
                  <li>&bull; Optional NGN target goal with live progress tracking</li>
                  <li>&bull; Deposit &amp; withdraw anytime for ₦0.00 fee</li>
                </ul>
              </div>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={!safePortfolio.canCreateMoreVaults}
                onClick={() => openCreateModal('FLEXIBLE')}
                leftIcon={<Plus className="w-4 h-4" />}
                className="w-full"
              >
                Create Flexible Vault
              </Button>
            </div>

            {/* Time-Locked Vault Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-display font-bold text-[#001B40] dark:text-white">
                    <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <span>Time-Locked Vault</span>
                  </div>
                  <Badge variant="amber" size="sm">
                    {earlyBreakPct}% Early-Break Fee
                  </Badge>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Built for rent, tuition, or planned business milestones. Commits funds until a
                  maturity date between 7 days and 5 years ahead.
                </p>
                <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <li>&bull; Published rate: 0.00% (Disciplined Custody)</li>
                  <li>&bull; Penalty-free (₦0.00) withdrawal on or after maturity</li>
                  <li>&bull; Disclosed {earlyBreakPct}% fee if broken before maturity</li>
                </ul>
              </div>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={!safePortfolio.canCreateMoreVaults}
                onClick={() => openCreateModal('LOCKED')}
                leftIcon={<Lock className="w-4 h-4" />}
                className="w-full"
              >
                Create Time-Locked Vault
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B]/60 px-4 py-3 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="text-slate-700 dark:text-slate-300">Recurring Auto-Save:</strong>{' '}
              Scheduled automatic debits and interest-bearing treasury products are not yet enabled
              on this release.
            </span>
          </div>
        </Card>
      </section>

      {/* Recent Savings Custody Activity */}
      <section aria-label="Recent savings ledger activity">
        <Card variant="default" padding="md" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
                Recent Savings Activity
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Latest authoritative contributions and withdrawals posted to your custody ledger.
              </p>
            </div>
            <Link
              to="/app/statements"
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:border-[#0046AD] transition-colors self-start sm:self-auto shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Full Statements</span>
            </Link>
          </div>

          {safeOverview.recentVaultActivity.length === 0 ? (
            <EmptyState
              compact
              icon={<Clock className="w-5 h-5" />}
              title="No savings ledger activity yet"
              description="Once you fund or withdraw from a savings vault, every double-entry custody posting appears here with its immutable reference."
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 pr-4 font-bold">Date &amp; Ref</th>
                      <th className="py-3 pr-4 font-bold">Vault</th>
                      <th className="py-3 pr-4 font-bold">Type</th>
                      <th className="py-3 pr-4 font-bold">Narration</th>
                      <th className="py-3 text-right font-bold">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {safeOverview.recentVaultActivity.map((item) => {
                      const isDeposit = item.transactionType === 'SAVINGS_DEPOSIT';
                      return (
                        <tr
                          key={item.transactionId}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                        >
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <div className="font-semibold text-[#001B40] dark:text-white">
                              {new Date(item.postedAt).toLocaleDateString('en-NG', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {item.reference}
                            </div>
                          </td>
                          <td className="py-3.5 pr-4 font-semibold text-[#001B40] dark:text-slate-200">
                            {item.vaultName}
                          </td>
                          <td className="py-3.5 pr-4 whitespace-nowrap">
                            <Badge variant={isDeposit ? 'blue' : 'emerald'} size="sm">
                              {isDeposit ? 'Contribution' : 'Withdrawal'}
                            </Badge>
                          </td>
                          <td className="py-3.5 pr-4 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                            {item.narration}
                          </td>
                          <td className="py-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                            <div
                              className={`font-bold ${
                                isDeposit
                                  ? 'text-[#0046AD] dark:text-blue-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {isDeposit ? '+' : '-'}
                              {formatKoboToNgn(item.amountKobo)}
                            </div>
                            {item.feeKobo > 0 && (
                              <div className="text-[10px] text-amber-700 dark:text-amber-400">
                                Early fee: {formatKoboToNgn(item.feeKobo)}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Activity List */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                {safeOverview.recentVaultActivity.map((item) => {
                  const isDeposit = item.transactionType === 'SAVINGS_DEPOSIT';
                  return (
                    <div
                      key={item.transactionId}
                      className="py-3.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="font-bold text-[#001B40] dark:text-white truncate max-w-full">
                            {item.vaultName}
                          </span>
                          <Badge variant={isDeposit ? 'blue' : 'emerald'} size="sm">
                            {isDeposit ? 'Contribution' : 'Withdrawal'}
                          </Badge>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300 truncate">
                          {item.narration}
                        </p>
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                          {item.reference} &middot;{' '}
                          {new Date(item.postedAt).toLocaleDateString('en-NG', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div
                          className={`font-bold ${
                            isDeposit
                              ? 'text-[#0046AD] dark:text-blue-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {isDeposit ? '+' : '-'}
                          {formatKoboToNgn(item.amountKobo)}
                        </div>
                        {item.feeKobo > 0 && (
                          <div className="text-[10px] text-amber-700 dark:text-amber-400">
                            Fee: {formatKoboToNgn(item.feeKobo)}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>
      </section>

      {/* Modals & Confirmation Dialogs */}
      <CreateVaultFlowModal
        isOpen={isCreateOpen}
        initialVaultType={createInitialType}
        activeVaultCount={safePortfolio.activeVaultCount}
        hasActiveWallet={safeOverview.hasActiveWallet}
        onClose={() => setIsCreateOpen(false)}
        onCreated={(_vault, updatedOverview) => {
          setOverview(updatedOverview);
        }}
        onFundNewVault={(vault) => openMoveModal(vault, 'DEPOSIT')}
        onInspectNewVault={(vault) => setDetailVaultId(vault.id)}
        onRefreshOverview={() => loadOverview({ silent: true })}
      />

      <VaultMoveFlowModal
        isOpen={moveState.isOpen}
        mode={moveState.mode}
        vault={selectedMoveVault}
        availableWalletKobo={safeOverview.walletBalanceKobo}
        hasActiveWallet={safeOverview.hasActiveWallet}
        onClose={() => setMoveState((prev) => ({ ...prev, isOpen: false }))}
        onComplete={(updatedOverview) => {
          setOverview(updatedOverview);
        }}
        onRefreshOverview={() => loadOverview({ silent: true })}
      />

      <VaultDetailModal
        isOpen={Boolean(selectedDetailVault)}
        vault={selectedDetailVault}
        recentActivity={safeOverview.recentVaultActivity}
        hasActiveWallet={safeOverview.hasActiveWallet}
        onClose={() => setDetailVaultId(null)}
        onContribute={(vault) => openMoveModal(vault, 'DEPOSIT')}
        onWithdraw={(vault) => openMoveModal(vault, 'WITHDRAW')}
        onRequestCloseVault={(vault) => {
          setDetailVaultId(null);
          setCloseTargetVault(vault);
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(closeTargetVault)}
        onClose={() => setCloseTargetVault(null)}
        onConfirm={() => void handleCloseEmptyVault()}
        title="Close Empty Savings Vault"
        description={
          closeTargetVault
            ? `Permanently close "${closeTargetVault.name}" (${closeTargetVault.category}).`
            : undefined
        }
        confirmLabel={isClosingVault ? 'Closing Vault…' : 'Close Vault'}
        variant="danger"
        isConfirming={isClosingVault}
      >
        <p>
          Closing this empty vault frees up 1 slot in your {MAX_ACTIVE_SAVINGS_VAULTS}-vault active
          limit. Closed vaults cannot receive new contributions, while all past deposits and
          withdrawals remain preserved in your immutable ledger statements.
        </p>
      </ConfirmDialog>
      </div>
    </AppShell>
  );
};
