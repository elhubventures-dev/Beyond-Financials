/**
 * Beyond Financials - Customer NGN Wallet, Internal P2P Transfers, Beneficiaries & Statement
 * Route: /app/wallet
 *
 * Phase 3A Redesign:
 * - Connects directly to the ACID double-entry ledger APIs without altering backend contracts
 * - Multi-step Internal Wallet Transfer flow (Recipient -> Amount -> Review -> Confirm -> Result)
 * - Dedicated Beneficiary Directory with search, internal/external filter, quick send & ConfirmDialog delete
 * - Live-searchable Immutable Wallet Statement with printable double-entry receipts
 * - Full light & dark theme parity and responsive desktop/mobile ergonomics
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '../../components/app/AppShell';
import { WalletTransactionReceiptModal } from '../../components/app/WalletTransactionReceiptModal';
import {
  InternalTransferFlow,
  TransferPrefillIntent,
} from '../../components/app/wallet/InternalTransferFlow';
import { BeneficiaryDirectory } from '../../components/app/wallet/BeneficiaryDirectory';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { Link } from '../../router/Router';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/ui/PageHeader';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import {
  CustomerStatementEntry,
  LedgerTransaction,
  LedgerTransactionType,
  WalletOverview,
  formatKoboToNgn,
  formatTransactionTypeLabel,
} from '../../types/ledger';
import { formatNgnAmount, formatTierShort } from '../../types/kyc';
import {
  VerifiedRecipient,
  formatWalletAccountDisplay,
} from '../../utils/walletTransferViewModel';
import {
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  Copy,
  Check,
  RefreshCw,
  Send,
  Users,
  Lock,
  Search,
  ReceiptText,
  X,
  Building2,
  FileText,
} from 'lucide-react';

type WalletWorkspaceTab = 'transfer' | 'beneficiaries' | 'statement';

function resolveInitialTab(): WalletWorkspaceTab {
  if (typeof window === 'undefined') return 'transfer';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'beneficiaries' || param === 'statement' || param === 'transfer') {
    return param;
  }
  return 'transfer';
}

export interface WalletWorkspaceKpiGridProps {
  overview: WalletOverview;
  statementCount: number;
  dailyUsedPct: number;
}

export const WalletWorkspaceKpiGrid: React.FC<WalletWorkspaceKpiGridProps> = ({
  overview,
  statementCount,
  dailyUsedPct,
}) => {
  const wallet = overview.wallet;
  return (
    <KpiGrid columns={4} label="Wallet overview metrics">
      <StatCard
        tone="brand"
        label="Available NGN Balance"
        value={formatKoboToNgn(overview.availableBalanceKobo)}
        badge={
          wallet ? (
            <Badge variant={wallet.status === 'ACTIVE' ? 'emerald' : 'danger'} size="sm">
              {wallet.status}
            </Badge>
          ) : undefined
        }
        icon={<Wallet />}
        subtext={
          wallet && wallet.holdKobo > 0
            ? `On hold: ${formatKoboToNgn(wallet.holdKobo)} · Ledger: ${formatKoboToNgn(
                wallet.balanceKobo
              )}`
            : 'Instant ₦0.00 fee internal transfers'
        }
      />

      <StatCard
        tone="default"
        label="Daily Limit Remaining"
        value={formatKoboToNgn(overview.dailyOutgoingRemainingKobo)}
        badge={
          <Badge variant="blue" size="sm">
            {formatTierShort(overview.kycTier)}
          </Badge>
        }
        icon={<ShieldCheck />}
        subtext={`Used ${formatKoboToNgn(overview.dailyOutgoingUsedKobo)} of ${formatNgnAmount(
          overview.kycLimits.dailyTransactionLimitNgn
        )} (${dailyUsedPct}%)`}
      />

      <StatCard
        tone="default"
        label="Single Transfer Limit"
        value={formatNgnAmount(overview.kycLimits.singleTransactionLimitNgn)}
        icon={<Send />}
        subtext={
          overview.kycLimits.maxWalletBalanceNgn !== null
            ? `Max balance cap: ${formatNgnAmount(overview.kycLimits.maxWalletBalanceNgn)}`
            : 'No maximum wallet balance cap'
        }
      />

      <StatCard
        tone="default"
        label="Saved Beneficiaries"
        value={String(overview.beneficiaries.length)}
        icon={<Users />}
        subtext={`${statementCount} ledger ${statementCount === 1 ? 'entry' : 'entries'} on statement`}
      />
    </KpiGrid>
  );
};

export const WalletPage: React.FC = () => {
  const { user } = useAuth();
  const [overview, setOverview] = useState<WalletOverview | null>(null);
  const [statementEntries, setStatementEntries] = useState<CustomerStatementEntry[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provisionNotice, setProvisionNotice] = useState<string | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

  // Active Phase 3A workspace tab
  const [activeTab, setActiveTab] = useState<WalletWorkspaceTab>(resolveInitialTab);
  const [prefillIntent, setPrefillIntent] = useState<TransferPrefillIntent | null>(null);

  // Statement filters & receipt modal
  const [statementFilter, setStatementFilter] = useState<'ALL' | 'CREDIT' | 'DEBIT'>('ALL');
  const [statementTypeFilter, setStatementTypeFilter] = useState<'ALL' | LedgerTransactionType>(
    'ALL'
  );
  const [statementSearch, setStatementSearch] = useState('');
  const [selectedReceiptEntry, setSelectedReceiptEntry] = useState<CustomerStatementEntry | null>(
    null
  );

  const authHeaders = useCallback((): Record<string, string> => {
    return { 'Content-Type': 'application/json' };
  }, []);

  const fetchOverview = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      try {
        const [overviewRes, txRes] = await Promise.all([
          apiFetch('/api/wallet/overview', { headers: authHeaders() }),
          apiFetch('/api/wallet/transactions?limit=100', { headers: authHeaders() }),
        ]);
        const payload = await overviewRes.json();
        if (!overviewRes.ok || !payload.success) {
          throw new Error(payload.message || 'Unable to load wallet overview.');
        }
        setOverview(payload.data);

        if (txRes.ok) {
          const txPayload = await txRes.json().catch(() => null);
          if (txPayload?.success && Array.isArray(txPayload.data?.entries)) {
            setStatementEntries(txPayload.data.entries);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load wallet overview.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [authHeaders]
  );

  useEffect(() => {
    if (user) {
      fetchOverview();
    }
  }, [user, fetchOverview]);

  const handleProvisionWallet = async () => {
    setError(null);
    setProvisionNotice(null);
    setIsProvisioning(true);
    try {
      const res = await apiFetch('/api/wallet/provision', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({}),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to activate NGN wallet.');
      }
      setOverview(payload.data.overview);
      setStatementEntries(payload.data.overview?.recentEntries || []);
      setProvisionNotice(payload.message || 'Your NGN wallet is now active.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to activate NGN wallet.');
    } finally {
      setIsProvisioning(false);
    }
  };

  const handleCopyAccount = async () => {
    if (!overview?.wallet?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(overview.wallet.accountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted frames
    }
  };

  const handleTransferComplete = useCallback(
    (updatedOverview: WalletOverview, _tx: LedgerTransaction) => {
      setOverview(updatedOverview);
      if (Array.isArray(updatedOverview.recentEntries)) {
        setStatementEntries(updatedOverview.recentEntries);
      }
    },
    []
  );

  const handleSendToBeneficiary = useCallback((recipient: VerifiedRecipient) => {
    setPrefillIntent({
      recipient,
      saveBeneficiary: false,
      key: Date.now(),
    });
    setActiveTab('transfer');
  }, []);

  const handleStartSaveViaTransfer = useCallback(
    (recipient: VerifiedRecipient, nickname: string) => {
      setPrefillIntent({
        recipient,
        saveBeneficiary: true,
        beneficiaryNickname: nickname,
        key: Date.now(),
      });
      setActiveTab('transfer');
    },
    []
  );

  const handleBeneficiaryDeleted = useCallback(
    async (deletedId: string) => {
      // Optimistically update local overview, then synchronize silently from server
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              beneficiaries: prev.beneficiaries.filter((b) => b.id !== deletedId),
            }
          : prev
      );
      await fetchOverview({ silent: true });
    },
    [fetchOverview]
  );

  const wallet = overview?.wallet;
  const accountHolderName = user ? `${user.firstName} ${user.lastName}`.trim() : 'Account Holder';

  const dailyLimitKobo = (overview?.kycLimits.dailyTransactionLimitNgn || 0) * 100;
  const dailyUsedPct =
    dailyLimitKobo > 0
      ? Math.min(100, Math.round(((overview?.dailyOutgoingUsedKobo || 0) / dailyLimitKobo) * 100))
      : 0;

  const allEntries = useMemo<CustomerStatementEntry[]>(() => {
    if (statementEntries && statementEntries.length > 0) {
      return statementEntries;
    }
    return overview?.recentEntries || [];
  }, [overview?.recentEntries, statementEntries]);

  const availableTransactionTypes = useMemo<LedgerTransactionType[]>(() => {
    const seen = new Set<LedgerTransactionType>();
    for (const entry of allEntries) {
      seen.add(entry.transactionType);
    }
    return Array.from(seen);
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    const q = statementSearch.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (statementFilter !== 'ALL' && entry.direction !== statementFilter) return false;
      if (statementTypeFilter !== 'ALL' && entry.transactionType !== statementTypeFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        entry.narration,
        entry.reference,
        entry.transactionId,
        entry.counterpartyLabel || '',
        formatTransactionTypeLabel(entry.transactionType),
        formatKoboToNgn(entry.amountKobo),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allEntries, statementFilter, statementSearch, statementTypeFilter]);

  const filteredTotals = useMemo(() => {
    let inflowsKobo = 0;
    let outflowsKobo = 0;
    for (const entry of filteredEntries) {
      if (entry.direction === 'CREDIT') inflowsKobo += entry.amountKobo;
      else outflowsKobo += entry.amountKobo;
    }
    return { inflowsKobo, outflowsKobo };
  }, [filteredEntries]);

  const hasStatementFilters =
    statementFilter !== 'ALL' ||
    statementTypeFilter !== 'ALL' ||
    statementSearch.trim().length > 0;

  return (
    <AppShell activeTab="wallet">
      <div className="space-y-6">
        <PageHeader
          eyebrow="NGN Double-Entry Wallet"
          title="Wallet & Internal Transfers"
          subtitle="Send instant zero-fee transfers to Beyond Financials wallets, manage saved recipients, and inspect immutable ledger receipts."
          actions={
            wallet ? (
              <div className="hidden lg:flex flex-wrap items-center gap-2">
                <Link
                  to="/app/payouts"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-[#001B40] dark:text-slate-100 transition-colors"
                >
                  <Building2 className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                  <span>External Bank Payouts</span>
                </Link>
                <Link
                  to="/app/statements"
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-[#001B40] dark:text-slate-100 transition-colors"
                >
                  <FileText className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                  <span>Full Statements</span>
                </Link>
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  isLoading={isRefreshing}
                  onClick={() => fetchOverview({ silent: true })}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Refresh
                </Button>
              </div>
            ) : undefined
          }
        />

        {error && (
          <AlertBanner variant="error" title="Wallet Error" onDismiss={() => setError(null)}>
            {error}
          </AlertBanner>
        )}

        {provisionNotice && (
          <AlertBanner
            variant="success"
            title="Wallet Activated"
            onDismiss={() => setProvisionNotice(null)}
          >
            {provisionNotice}
          </AlertBanner>
        )}

        {isLoading ? (
          <Card padding="lg">
            <LoadingState label="Loading your NGN double-entry ledger wallet..." />
          </Card>
        ) : !overview?.eligibleForWallet ? (
          /* Tier 0 KYC Gate */
          <Card padding="lg" className="max-w-2xl mx-auto text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/80 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" aria-hidden="true" />
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#001B40] dark:text-white">
              Complete Tier 1 KYC to Activate Your NGN Wallet
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-lg mx-auto">
              Under CBN-aligned tiered onboarding, accounts must complete at least Tier 1 personal
              and residency verification before an internal NGN ledger wallet can be provisioned.
            </p>
            <div className="pt-2">
              <Link
                to="/app/kyc"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#003585] text-white text-sm font-bold transition-colors"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Complete Tier 1 KYC Now</span>
              </Link>
            </div>
          </Card>
        ) : !wallet ? (
          /* Tier 1+ Eligible but not yet provisioned */
          <Card
            variant="brand"
            padding="lg"
            className="bg-gradient-to-br from-[#001B40] to-[#0046AD] max-w-2xl mx-auto text-center space-y-4"
          >
            <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mx-auto">
              <Wallet className="w-7 h-7 text-[#FBBF24]" aria-hidden="true" />
            </div>
            <div>
              <Badge variant="emerald" size="sm" dot>
                {formatTierShort(overview.kycTier)} Verified — Wallet Eligible
              </Badge>
            </div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Activate Your Beyond Financials NGN Wallet
            </h2>
            <p className="text-sm text-blue-100 leading-relaxed max-w-lg mx-auto">
              Provision your dedicated 10-digit internal NGN ledger account with{' '}
              {formatNgnAmount(overview.kycLimits.dailyTransactionLimitNgn)} daily outgoing limit
              and {formatNgnAmount(overview.kycLimits.maxWalletBalanceNgn)} maximum balance ceiling.
            </p>
            <div className="pt-2">
              <Button
                type="button"
                variant="accent"
                size="lg"
                isLoading={isProvisioning}
                onClick={handleProvisionWallet}
                leftIcon={<Wallet className="w-4 h-4" />}
              >
                Activate NGN Wallet
              </Button>
            </div>
          </Card>
        ) : (
          /* Active Wallet Workspace — Mobile: Available Balance -> Transfer Workspace -> Secondary Metrics; Desktop: 4-Card KPI Strip -> Account Bar -> Workspace */
          <div className="flex flex-col gap-6">
            {/* Desktop Standardized 4-Card Wallet KPI Strip */}
            <div className="hidden lg:block lg:order-1">
              <WalletWorkspaceKpiGrid
                overview={overview}
                statementCount={allEntries.length}
                dailyUsedPct={dailyUsedPct}
              />
            </div>

            {/* Mobile Primary Balance Hero (Top of Page) */}
            <div className="lg:hidden order-1">
              <StatCard
                tone="brand"
                label="Available NGN Balance"
                value={formatKoboToNgn(overview.availableBalanceKobo)}
                badge={
                  <Badge variant={wallet.status === 'ACTIVE' ? 'emerald' : 'danger'} size="sm">
                    {wallet.status}
                  </Badge>
                }
                icon={<Wallet />}
                subtext={
                  wallet.holdKobo > 0
                    ? `On hold: ${formatKoboToNgn(wallet.holdKobo)} · Ledger: ${formatKoboToNgn(
                        wallet.balanceKobo
                      )}`
                    : 'Instant ₦0.00 fee internal transfers'
                }
              />
            </div>

            {/* Compact Internal Account Number & Daily Limit Utilization Bar */}
            <Card padding="sm" className="order-4 lg:order-2 px-4 sm:px-5 py-3.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 min-w-0">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold leading-snug tracking-[0.01em] text-slate-500 dark:text-slate-400">
                      Internal Wallet Account Number
                    </div>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span className="text-sm sm:text-base font-mono font-bold tracking-wider text-[#001B40] dark:text-white tabular-nums">
                        {formatWalletAccountDisplay(wallet.accountNumber)}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyAccount}
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 inline-flex items-center gap-1.5 text-xs font-semibold text-[#001B40] dark:text-slate-100 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
                        aria-label="Copy 10-digit wallet account number"
                      >
                        {copiedAccount ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-5 lg:min-w-[340px]">
                  <div className="flex-1 min-w-[200px] space-y-1.5">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-semibold text-slate-500 dark:text-slate-400">
                        Daily Outgoing ({overview.kycLimits.label})
                      </span>
                      <span className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                        {dailyUsedPct}%
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          dailyUsedPct >= 90 ? 'bg-amber-500' : 'bg-[#0046AD] dark:bg-blue-500'
                        }`}
                        style={{ width: `${dailyUsedPct}%` }}
                      />
                    </div>
                  </div>

                  <Link
                    to="/app/kyc"
                    className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Upgrade Tier
                  </Link>
                </div>
              </div>
            </Card>

            {/* Mobile Secondary Wallet Metrics (Below Transfer Workspace) */}
            <div className="lg:hidden order-3 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                tone="default"
                label="Daily Limit Remaining"
                value={formatKoboToNgn(overview.dailyOutgoingRemainingKobo)}
                badge={
                  <Badge variant="blue" size="sm">
                    {formatTierShort(overview.kycTier)}
                  </Badge>
                }
                icon={<ShieldCheck />}
                subtext={`Used ${formatKoboToNgn(overview.dailyOutgoingUsedKobo)} of ${formatNgnAmount(
                  overview.kycLimits.dailyTransactionLimitNgn
                )} (${dailyUsedPct}%)`}
              />

              <StatCard
                tone="default"
                label="Single Transfer Limit"
                value={formatNgnAmount(overview.kycLimits.singleTransactionLimitNgn)}
                icon={<Send />}
                subtext={
                  overview.kycLimits.maxWalletBalanceNgn !== null
                    ? `Max balance cap: ${formatNgnAmount(overview.kycLimits.maxWalletBalanceNgn)}`
                    : 'No maximum wallet balance cap'
                }
              />

              <StatCard
                tone="default"
                label="Saved Beneficiaries"
                value={String(overview.beneficiaries.length)}
                icon={<Users />}
                subtext={`${allEntries.length} ledger ${allEntries.length === 1 ? 'entry' : 'entries'} on statement`}
              />
            </div>

            {/* Phase 3A Primary Workspace Tabs & Active Panel */}
            <div className="order-2 lg:order-3 space-y-6">
            <div
              role="tablist"
              aria-label="Wallet workspace sections"
              className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-slate-100/90 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'transfer'}
                onClick={() => setActiveTab('transfer')}
                className={`min-h-[44px] px-3 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'transfer'
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Send Money</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'beneficiaries'}
                onClick={() => setActiveTab('beneficiaries')}
                className={`min-h-[44px] px-3 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'beneficiaries'
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Beneficiaries</span>
                <span
                  className={`hidden sm:inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md text-[11px] font-bold ${
                    activeTab === 'beneficiaries'
                      ? 'bg-blue-50 text-[#0046AD] dark:bg-white/20 dark:text-white'
                      : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {overview.beneficiaries.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'statement'}
                onClick={() => setActiveTab('statement')}
                className={`min-h-[44px] px-3 sm:px-5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'statement'
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                <ReceiptText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Transactions</span>
              </button>
            </div>

            {/* TAB 1: GUIDED INTERNAL WALLET TRANSFER FLOW */}
            {activeTab === 'transfer' && (
              <InternalTransferFlow
                overview={overview}
                accountHolderName={accountHolderName}
                prefillIntent={prefillIntent}
                onPrefillConsumed={() => setPrefillIntent(null)}
                onTransferComplete={handleTransferComplete}
                onRefreshWallet={() => fetchOverview({ silent: true })}
                onOpenReceipt={(entry) => setSelectedReceiptEntry(entry)}
                onViewStatement={() => setActiveTab('statement')}
                onManageBeneficiaries={() => setActiveTab('beneficiaries')}
              />
            )}

            {/* TAB 2: BENEFICIARY DIRECTORY & MANAGEMENT */}
            {activeTab === 'beneficiaries' && (
              <BeneficiaryDirectory
                beneficiaries={overview.beneficiaries}
                ownAccountNumber={wallet.accountNumber}
                walletActive={wallet.status === 'ACTIVE'}
                onSendToBeneficiary={handleSendToBeneficiary}
                onStartSaveViaTransfer={handleStartSaveViaTransfer}
                onBeneficiaryDeleted={handleBeneficiaryDeleted}
              />
            )}

            {/* TAB 3: IMMUTABLE WALLET STATEMENT & RECEIPTS */}
            {activeTab === 'statement' && (
              <Card padding="lg" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                      Immutable Wallet Statement
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Select any transaction to view its official ledger receipt or copy references.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#081020] p-1 rounded-xl">
                    {(['ALL', 'CREDIT', 'DEBIT'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setStatementFilter(tab)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          statementFilter === tab
                            ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
                        }`}
                      >
                        {tab === 'ALL' ? 'All' : tab === 'CREDIT' ? 'Credits' : 'Debits'}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Search & Transaction Type Filter Bar */}
                {allEntries.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <div className="relative flex-1 min-w-0">
                        <Search
                          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={statementSearch}
                          onChange={(e) => setStatementSearch(e.target.value)}
                          placeholder="Search narration, reference, counterparty, or amount..."
                          aria-label="Search wallet transactions"
                          className="w-full min-h-[44px] pl-10 pr-10 text-sm rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                        />
                        {statementSearch && (
                          <button
                            type="button"
                            onClick={() => setStatementSearch('')}
                            aria-label="Clear transaction search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <select
                        aria-label="Filter by transaction type"
                        value={statementTypeFilter}
                        onChange={(e) =>
                          setStatementTypeFilter(e.target.value as 'ALL' | LedgerTransactionType)
                        }
                        className="min-h-[44px] px-3.5 text-sm font-semibold rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                      >
                        <option value="ALL">All Categories</option>
                        {availableTransactionTypes.map((txType) => (
                          <option key={txType} value={txType}>
                            {formatTransactionTypeLabel(txType)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                        <span>
                          <strong className="text-[#001B40] dark:text-white">
                            {filteredEntries.length}
                          </strong>{' '}
                          {filteredEntries.length === 1 ? 'entry' : 'entries'}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          In: +{formatKoboToNgn(filteredTotals.inflowsKobo)}
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          Out: -{formatKoboToNgn(filteredTotals.outflowsKobo)}
                        </span>
                      </div>

                      {hasStatementFilters && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatementFilter('ALL');
                            setStatementTypeFilter('ALL');
                            setStatementSearch('');
                          }}
                          className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Reset filters
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {filteredEntries.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<Wallet className="w-5 h-5" />}
                    title={
                      hasStatementFilters
                        ? 'No transactions match your filters'
                        : 'No ledger entries recorded yet'
                    }
                    description={
                      hasStatementFilters
                        ? 'Try clearing your search term or switching back to All categories.'
                        : 'Once your wallet receives a settlement credit or completes an internal transfer, every line appears here immutably.'
                    }
                    action={
                      hasStatementFilters ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setStatementFilter('ALL');
                            setStatementTypeFilter('ALL');
                            setStatementSearch('');
                          }}
                        >
                          Reset filters
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => setActiveTab('transfer')}
                          leftIcon={<Send className="w-3.5 h-3.5" />}
                        >
                          Send Money
                        </Button>
                      )
                    }
                  />
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredEntries.map((entry) => {
                      const isCredit = entry.direction === 'CREDIT';
                      return (
                        <button
                          key={entry.entryId}
                          type="button"
                          onClick={() => setSelectedReceiptEntry(entry)}
                          className="w-full min-h-[64px] text-left py-3.5 px-2.5 -mx-2.5 rounded-xl hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors flex items-start justify-between gap-4 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`p-2.5 rounded-xl shrink-0 ${
                                isCredit
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {isCredit ? (
                                <ArrowDownLeft className="w-4 h-4" />
                              ) : (
                                <ArrowUpRight className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#001B40] dark:text-white truncate group-hover:text-[#0046AD] dark:group-hover:text-blue-400 transition-colors">
                                {entry.narration}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                                <span className="font-mono">{entry.reference}</span>
                                <span>&middot;</span>
                                <span>{formatTransactionTypeLabel(entry.transactionType)}</span>
                                {entry.counterpartyLabel && (
                                  <>
                                    <span>&middot;</span>
                                    <span className="truncate max-w-[180px]">
                                      {entry.counterpartyLabel}
                                    </span>
                                  </>
                                )}
                                {entry.status === 'REVERSED' && (
                                  <Badge variant="amber" size="sm">
                                    Reversed
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2">
                                <span>{new Date(entry.postedAt).toLocaleString()}</span>
                                <span className="inline-flex items-center gap-1 text-[#0046AD] dark:text-blue-400 font-semibold">
                                  <ReceiptText className="w-3 h-3" />
                                  <span>View Receipt</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`text-sm sm:text-base font-black font-mono tabular-nums ${
                                isCredit
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#001B40] dark:text-white'
                              }`}
                            >
                              {isCredit ? '+' : '-'}
                              {formatKoboToNgn(entry.amountKobo)}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                              Bal: {formatKoboToNgn(entry.balanceAfterKobo)}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>
            )}
            </div>
          </div>
        )}
      </div>

      {/* Printable Single-Transaction Receipt Modal */}
      <WalletTransactionReceiptModal
        entry={selectedReceiptEntry}
        accountNumber={wallet?.accountNumber || ''}
        accountHolderName={accountHolderName}
        isOpen={Boolean(selectedReceiptEntry)}
        onClose={() => setSelectedReceiptEntry(null)}
      />
    </AppShell>
  );
};
