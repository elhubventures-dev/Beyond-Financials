/**
 * Beyond Financials - Finance, Treasury & Double-Entry Ledger Oversight Desk (Phase 11)
 * Route: /admin/ledger
 *
 * Security & Accounting Controls:
 * - Protected by RBAC Finance/Admin cookie session or in-memory ADMIN_API_KEY
 * - Live Trial Balance & 1:1 sub-ledger reconciliation (Savings, Bills, Capital Markets)
 * - Organized into high-clarity workspace tabs with mobile cards + desktop tables
 * - ConfirmDialog safeguard for wallet Freeze/Unfreeze, idempotent Settlement Credit/Debit,
 *   compensating Reversals, Payout Settlement/Rejection, Bill Refunds, and Yield Distribution
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { AdminShell } from '../../components/admin/AdminShell';
import { AdminAuthModal } from '../../components/admin/AdminAuthModal';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input } from '../../components/ui/Input';
import {
  LedgerAccount,
  LedgerTransaction,
  TrialBalanceReport,
  formatKoboToNgn,
  formatTransactionTypeLabel,
} from '../../types/ledger';
import {
  PaymentWebhookEvent,
  PayoutRequest,
  SavingsReconciliation,
} from '../../types/savingsPayments';
import { AdminBillsSummary, BillPaymentRecord, formatBillCategoryLabel } from '../../types/bills';
import {
  AdminInvestmentsSummary,
  InvestmentPosition,
  formatAssetClassLabel,
  formatBpsPercent,
} from '../../types/investments';
import {
  Scale,
  RefreshCw,
  Lock,
  CheckCircle2,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  Snowflake,
  Sun,
  Search,
  Building2,
  XCircle,
  Wallet,
  TrendingUp,
} from 'lucide-react';

type LedgerSectionTab = 'overview' | 'payouts' | 'wallets' | 'bills' | 'investments' | 'journals';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `adm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export const AdminLedgerPage: React.FC = () => {
  const { isAuthenticated: hasUserSession, isLoading: authLoading } = useAuth();
  const [adminKey, setAdminKey] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<LedgerSectionTab>('overview');
  const [trialBalance, setTrialBalance] = useState<TrialBalanceReport | null>(null);
  const [accounts, setAccounts] = useState<LedgerAccount[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [webhooks, setWebhooks] = useState<PaymentWebhookEvent[]>([]);
  const [savingsRecon, setSavingsRecon] = useState<SavingsReconciliation | null>(null);
  const [billsSummary, setBillsSummary] = useState<AdminBillsSummary | null>(null);
  const [investmentsSummary, setInvestmentsSummary] = useState<AdminInvestmentsSummary | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Freeze / Unfreeze Confirmation State
  const [freezeTarget, setFreezeTarget] = useState<LedgerAccount | null>(null);
  const [freezeReason, setFreezeReason] = useState('');
  const [isUpdatingFreeze, setIsUpdatingFreeze] = useState(false);

  // Bill Refund Modal
  const [billRefundTarget, setBillRefundTarget] = useState<BillPaymentRecord | null>(null);
  const [billRefundReason, setBillRefundReason] = useState('');
  const [isRefundingBill, setIsRefundingBill] = useState(false);

  // Investment Yield Distribution Modal
  const [yieldTarget, setYieldTarget] = useState<InvestmentPosition | null>(null);
  const [yieldAmountNgn, setYieldAmountNgn] = useState('');
  const [yieldNotes, setYieldNotes] = useState('');
  const [isDistributingYield, setIsDistributingYield] = useState(false);

  // Payout Settle / Reject Modal
  const [payoutAction, setPayoutAction] = useState<{
    mode: 'SETTLE' | 'REJECT';
    payout: PayoutRequest;
  } | null>(null);
  const [payoutActionNote, setPayoutActionNote] = useState('');
  const [isSubmittingPayoutAction, setIsSubmittingPayoutAction] = useState(false);

  // Settlement Credit/Debit Modal
  const [settlementModal, setSettlementModal] = useState<{
    mode: 'CREDIT' | 'DEBIT';
    account: LedgerAccount;
  } | null>(null);
  const [settleAmountNgn, setSettleAmountNgn] = useState('');
  const [settleFeeNgn, setSettleFeeNgn] = useState('0');
  const [settleNarration, setSettleNarration] = useState('');
  const [settleExtRef, setSettleExtRef] = useState('');
  const [isSubmittingSettle, setIsSubmittingSettle] = useState(false);

  // Reversal Modal
  const [reverseTarget, setReverseTarget] = useState<LedgerTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [isReversing, setIsReversing] = useState(false);

  const buildHeaders = useCallback(
    (overrideKey?: string): Record<string, string> => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      const effectiveKey = overrideKey ?? adminKey;
      if (effectiveKey) {
        headers['x-admin-key'] = effectiveKey;
      }
      return headers;
    },
    [adminKey]
  );

  const loadLedgerData = useCallback(
    async (overrideKey?: string) => {
      setIsLoading(true);
      try {
        const headers = buildHeaders(overrideKey);
        const qParam = searchQuery.trim() ? `?q=${encodeURIComponent(searchQuery.trim())}` : '';
        const [tbRes, acctRes, txRes, poRes, billsRes, invRes] = await Promise.all([
          apiFetch('/api/admin/ledger/trial-balance', { headers }),
          apiFetch(`/api/admin/ledger/accounts${qParam}`, { headers }),
          apiFetch('/api/admin/ledger/transactions?limit=35', { headers }),
          apiFetch('/api/admin/ledger/payouts', { headers }),
          apiFetch('/api/admin/ledger/bills', { headers }),
          apiFetch('/api/admin/ledger/investments', { headers }),
        ]);

        if (tbRes.status === 401 || tbRes.status === 503) {
          setIsAuthorized(false);
          setIsAuthModalOpen(true);
          return;
        }

        const [tbJson, acctJson, txJson, poJson, billsJson, invJson] = await Promise.all([
          tbRes.json(),
          acctRes.json(),
          txRes.json(),
          poRes.json(),
          billsRes.json(),
          invRes.json(),
        ]);

        if (!tbRes.ok || !tbJson.success) {
          throw new Error(tbJson.message || 'Failed to compute Trial Balance.');
        }

        setTrialBalance(tbJson.data);
        setAccounts(acctJson.data?.accounts || []);
        setTransactions(txJson.data?.transactions || []);
        setPayouts(poJson.data?.payouts || []);
        setWebhooks(poJson.data?.webhooks || []);
        setSavingsRecon(poJson.data?.savingsReconciliation || null);
        setBillsSummary(billsJson.data || null);
        setInvestmentsSummary(invJson.data || null);
      } catch (err) {
        setNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to load ledger data.',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [buildHeaders, searchQuery]
  );

  useEffect(() => {
    if (authLoading) return;
    const verifyInitial = async () => {
      setIsCheckingAuth(true);
      try {
        if (hasUserSession) {
          const res = await apiFetch('/api/admin/ledger/auth/verify', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          const payload = await res.json();
          if (res.ok && payload.success && payload.data?.authenticated) {
            setIsAuthorized(true);
            setIsAuthModalOpen(false);
            setIsCheckingAuth(false);
            return;
          }
        }
        setIsAuthorized(false);
        setIsAuthModalOpen(true);
      } catch {
        setIsAuthorized(false);
        setIsAuthModalOpen(true);
      } finally {
        setIsCheckingAuth(false);
      }
    };
    verifyInitial();
  }, [authLoading, hasUserSession]);

  useEffect(() => {
    if (isAuthorized) {
      loadLedgerData();
    }
  }, [isAuthorized, loadLedgerData]);

  const handleSettlementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlementModal) return;
    setNotice(null);
    setIsSubmittingSettle(true);
    try {
      const endpoint =
        settlementModal.mode === 'CREDIT'
          ? '/api/admin/ledger/settlement/credit'
          : '/api/admin/ledger/settlement/debit';

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: {
          ...buildHeaders(),
          'Idempotency-Key': createIdempotencyKey(),
        },
        body: JSON.stringify({
          accountId: settlementModal.account.id,
          amountNgn: settleAmountNgn.trim(),
          feeNgn: settlementModal.mode === 'DEBIT' ? settleFeeNgn.trim() || '0' : undefined,
          narration:
            settleNarration.trim() ||
            (settlementModal.mode === 'CREDIT'
              ? 'Treasury Verified Settlement Credit'
              : 'Treasury Verified Settlement Debit'),
          externalReference: settleExtRef.trim() || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Settlement posting failed.');
      }

      setNotice({
        type: 'success',
        text: `${payload.message} Ref: ${payload.data.transaction.reference}`,
      });
      setSettlementModal(null);
      setSettleAmountNgn('');
      setSettleFeeNgn('0');
      setSettleNarration('');
      setSettleExtRef('');
      loadLedgerData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Settlement posting failed.',
      });
    } finally {
      setIsSubmittingSettle(false);
    }
  };

  const handleConfirmFreezeToggle = async () => {
    if (!freezeTarget) return;
    setNotice(null);
    setIsUpdatingFreeze(true);
    const nextStatus = freezeTarget.status === 'FROZEN' ? 'ACTIVE' : 'FROZEN';
    try {
      const res = await apiFetch(
        `/api/admin/ledger/accounts/${encodeURIComponent(freezeTarget.id)}/status`,
        {
          method: 'PATCH',
          headers: buildHeaders(),
          body: JSON.stringify({
            status: nextStatus,
            reason:
              freezeReason.trim() ||
              (nextStatus === 'FROZEN'
                ? 'Treasury compliance hold applied from Ledger Desk'
                : 'Treasury compliance hold lifted from Ledger Desk'),
          }),
        }
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not update wallet status.');
      }
      setNotice({ type: 'success', text: payload.message });
      setFreezeTarget(null);
      setFreezeReason('');
      loadLedgerData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not update wallet status.',
      });
      setFreezeTarget(null);
    } finally {
      setIsUpdatingFreeze(false);
    }
  };

  const handleConfirmReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setNotice(null);
    setIsReversing(true);
    try {
      const res = await apiFetch(
        `/api/admin/ledger/transactions/${encodeURIComponent(reverseTarget.id)}/reverse`,
        {
          method: 'POST',
          headers: {
            ...buildHeaders(),
            'Idempotency-Key': createIdempotencyKey(),
          },
          body: JSON.stringify({ reason: reverseReason.trim() }),
        }
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not post reversal.');
      }
      setNotice({
        type: 'success',
        text: `${payload.message} Ref: ${payload.data.transaction.reference}`,
      });
      setReverseTarget(null);
      setReverseReason('');
      loadLedgerData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not post reversal.',
      });
    } finally {
      setIsReversing(false);
    }
  };

  const handlePayoutActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutAction) return;
    setNotice(null);
    setIsSubmittingPayoutAction(true);
    try {
      const endpoint =
        payoutAction.mode === 'SETTLE'
          ? `/api/admin/ledger/payouts/${encodeURIComponent(payoutAction.payout.id)}/settle`
          : `/api/admin/ledger/payouts/${encodeURIComponent(payoutAction.payout.id)}/reject`;
      const bodyPayload =
        payoutAction.mode === 'SETTLE'
          ? { externalReference: payoutActionNote.trim() }
          : { reason: payoutActionNote.trim() };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify(bodyPayload),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not process payout decision.');
      }

      setNotice({ type: 'success', text: payload.message });
      setPayoutAction(null);
      setPayoutActionNote('');
      loadLedgerData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not process payout decision.',
      });
    } finally {
      setIsSubmittingPayoutAction(false);
    }
  };

  const handleBillRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billRefundTarget) return;
    setNotice(null);
    setIsRefundingBill(true);
    try {
      const res = await apiFetch(
        `/api/admin/ledger/bills/${encodeURIComponent(billRefundTarget.id)}/refund`,
        {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({ reason: billRefundReason.trim() }),
        }
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not refund utility bill.');
      }
      setNotice({ type: 'success', text: payload.message });
      setBillRefundTarget(null);
      setBillRefundReason('');
      loadLedgerData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not refund utility bill.',
      });
    } finally {
      setIsRefundingBill(false);
    }
  };

  const handleDistributeYieldSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!yieldTarget) return;
    setNotice(null);
    setIsDistributingYield(true);
    try {
      const res = await apiFetch(
        `/api/admin/ledger/investments/${encodeURIComponent(yieldTarget.id)}/distribute-yield`,
        {
          method: 'POST',
          headers: buildHeaders(),
          body: JSON.stringify({
            amountNgn: yieldAmountNgn.trim(),
            notes: yieldNotes.trim(),
          }),
        }
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not distribute investment yield.');
      }
      setNotice({ type: 'success', text: payload.message });
      setYieldTarget(null);
      setYieldAmountNgn('');
      setYieldNotes('');
      loadLedgerData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not distribute investment yield.',
      });
    } finally {
      setIsDistributingYield(false);
    }
  };

  const handleAuthenticated = (key: string) => {
    setAdminKey(key);
    setIsAuthorized(true);
    loadLedgerData(key);
  };

  const customerAccounts = accounts.filter((a) => !a.isSystem);
  const pendingPayoutCount = payouts.filter((p) => p.status === 'PENDING_REVIEW').length;

  const sectionTabs: Array<{ id: LedgerSectionTab; label: string; count?: number }> = [
    { id: 'overview', label: 'GL & Reconciliation' },
    { id: 'payouts', label: 'Bank Payouts', count: pendingPayoutCount },
    { id: 'wallets', label: 'Customer Wallets', count: customerAccounts.length },
    { id: 'bills', label: 'Utility Bills', count: billsSummary?.bills.length },
    { id: 'investments', label: 'Capital Markets', count: investmentsSummary?.activePositionCount },
    { id: 'journals', label: 'Journal Explorer', count: transactions.length },
  ];

  return (
    <AdminShell
      activeDesk="ledger"
      title="Treasury & Double-Entry Ledger"
      subtitle="Live trial balance reconciliation, external bank payout settlements, customer wallet holds, utility bill refunds, and capital markets custody."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Treasury & Ledger' }]}
      hasAdminKey={Boolean(adminKey)}
      onOpenAuth={() => setIsAuthModalOpen(true)}
      onRefresh={() => loadLedgerData()}
      refreshLabel="Reconcile"
      isRefreshing={isLoading}
      badges={{ pendingPayouts: pendingPayoutCount }}
      returnLink={{ to: '/app/wallet', label: 'Customer Wallet' }}
    >
      {isCheckingAuth ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verifying finance &amp; treasury authorization...
          </p>
        </div>
      ) : !isAuthorized ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4 max-w-lg mx-auto my-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
            Treasury Authorization Required
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Sign in with a Finance or Administrator RBAC session, or enter the server-configured access key to inspect the double-entry ledger.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/login"
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center"
            >
              Sign In with RBAC
            </Link>
            <Button variant="primary" size="md" onClick={() => setIsAuthModalOpen(true)}>
              Enter Access Key
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {notice && (
            <div
              role="status"
              className={`p-4 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
                notice.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
              }`}
            >
              <span className="flex items-start gap-2.5">
                {notice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <span>{notice.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-semibold underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Standardized 4-Column Executive KPI Grid */}
          {trialBalance && (
            <KpiGrid columns={4} label="Treasury and general ledger metrics">
              <StatCard
                label="Double-Entry Trial Balance"
                value={trialBalance.isBalanced ? 'Balanced' : 'Imbalance'}
                subtext={`${trialBalance.totalPostedTransactions} posted journals · ₦0.00 target delta`}
                tone={trialBalance.isBalanced ? 'success' : 'danger'}
                icon={<Scale />}
                isActive={activeTab === 'overview'}
                onClick={() => setActiveTab('overview')}
              />
              <StatCard
                label="Customer Liabilities"
                value={formatKoboToNgn(trialBalance.totalsByTypeKobo.LIABILITY)}
                subtext={`${trialBalance.totalCustomerWallets} active customer wallets`}
                tone="default"
                icon={<Wallet />}
                isActive={activeTab === 'wallets'}
                onClick={() => setActiveTab('wallets')}
              />
              <StatCard
                label="Pending Bank Payouts"
                value={pendingPayoutCount}
                subtext={`${payouts.length} total requests in suspense queue`}
                tone={pendingPayoutCount > 0 ? 'warning' : 'default'}
                icon={<Building2 />}
                isActive={activeTab === 'payouts'}
                onClick={() => setActiveTab('payouts')}
              />
              <StatCard
                label="Treasury Revenue GL"
                value={formatKoboToNgn(trialBalance.totalsByTypeKobo.REVENUE)}
                subtext={`Assets: ${formatKoboToNgn(trialBalance.totalsByTypeKobo.ASSET)}`}
                tone="default"
                icon={<TrendingUp />}
                isActive={activeTab === 'journals'}
                onClick={() => setActiveTab('journals')}
              />
            </KpiGrid>
          )}

          {/* Horizontal Workspace Tabs */}
          <div
            role="tablist"
            aria-label="Treasury workspace sections"
            className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl overflow-x-auto"
          >
            {sectionTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                    active
                      ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span className="font-mono tabular-nums opacity-75">({tab.count})</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB 1: GL & RECONCILIATION */}
          {activeTab === 'overview' && trialBalance && (
            <section className="space-y-5">
              <div
                className={`p-5 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  trialBalance.isBalanced
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/70'
                    : 'bg-rose-50 dark:bg-rose-950/35 border-rose-300 dark:border-rose-900'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`p-2.5 rounded-xl shrink-0 ${
                      trialBalance.isBalanced
                        ? 'bg-emerald-600 text-white'
                        : 'bg-rose-600 text-white'
                    }`}
                  >
                    <Scale className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                        Double-Entry Trial Balance
                      </h2>
                      <span
                        className={`text-xs font-semibold ${
                          trialBalance.isBalanced
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {trialBalance.isBalanced ? 'Balanced (₦0.00 Delta)' : 'Imbalance Detected'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 font-mono tabular-nums">
                      Total Debits {formatKoboToNgn(trialBalance.totalDebitsKobo)} === Total Credits{' '}
                      {formatKoboToNgn(trialBalance.totalCreditsKobo)}
                    </p>
                  </div>
                </div>
                <div className="text-left lg:text-right font-mono tabular-nums text-xs text-slate-700 dark:text-slate-200 space-y-0.5">
                  <div>
                    Assets: <strong>{formatKoboToNgn(trialBalance.totalsByTypeKobo.ASSET)}</strong>
                  </div>
                  <div>
                    Liabilities:{' '}
                    <strong>{formatKoboToNgn(trialBalance.totalsByTypeKobo.LIABILITY)}</strong> ·
                    Revenue: <strong>{formatKoboToNgn(trialBalance.totalsByTypeKobo.REVENUE)}</strong>
                  </div>
                </div>
              </div>

              {/* Sub-Ledger 1:1 Reconciliation Checks */}
              <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {savingsRecon && (
                  <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="font-semibold text-[#001B40] dark:text-white">
                      Savings Custody Sub-Ledger ·{' '}
                      <span
                        className={
                          savingsRecon.isReconciled
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {savingsRecon.isReconciled
                          ? 'Reconciled (₦0.00 Delta)'
                          : `Variance ${formatKoboToNgn(savingsRecon.deltaKobo)}`}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      Vaults {formatKoboToNgn(savingsRecon.vaultSumKobo)} · GL{' '}
                      {formatKoboToNgn(savingsRecon.custodyGlKobo)}
                    </div>
                  </div>
                )}
                {billsSummary && (
                  <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="font-semibold text-[#001B40] dark:text-white">
                      Utility Bills Settlement GL ·{' '}
                      <span
                        className={
                          billsSummary.isReconciled
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {billsSummary.isReconciled ? 'Reconciled (₦0.00 Delta)' : 'Variance Detected'}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      Settled {formatKoboToNgn(billsSummary.totalBillVolumeKobo)} · GL{' '}
                      {formatKoboToNgn(billsSummary.billSettlementGlKobo)}
                    </div>
                  </div>
                )}
                {investmentsSummary && (
                  <div className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="font-semibold text-[#001B40] dark:text-white">
                      Capital Markets Custody GL ·{' '}
                      <span
                        className={
                          investmentsSummary.isReconciled
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }
                      >
                        {investmentsSummary.isReconciled
                          ? 'Reconciled (₦0.00 Delta)'
                          : 'Variance Detected'}
                      </span>
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      Active Principal {formatKoboToNgn(investmentsSummary.totalActivePrincipalKobo)}{' '}
                      · GL {formatKoboToNgn(investmentsSummary.custodyGlKobo)}
                    </div>
                  </div>
                )}
              </div>

              {/* System GL Accounts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {trialBalance.systemAccounts.map((sys) => (
                  <div
                    key={sys.id}
                    className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-slate-500 dark:text-slate-400">
                        {sys.accountNumber}
                      </span>
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        {sys.accountType}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-[#001B40] dark:text-white">
                      {sys.label}
                    </div>
                    <div className="text-lg font-bold font-mono tabular-nums text-[#0046AD] dark:text-blue-400">
                      {formatKoboToNgn(sys.balanceKobo)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* TAB 2: EXTERNAL BANK PAYOUTS */}
          {activeTab === 'payouts' && (
            <section className="space-y-4">
              <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                      External Bank Payout Settlement Queue ({pendingPayoutCount} Pending ·{' '}
                      {payouts.length} Total)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Principal is held in SYS_SUSPENSE_NGN until Treasury settles with a verified NIP reference or rejects &amp; refunds.
                    </p>
                  </div>
                  {webhooks.length > 0 && (
                    <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {webhooks.length} verified webhook event{webhooks.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                {payouts.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No external bank payout requests queued yet.
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            <th className="py-3 px-4">Reference &amp; Customer</th>
                            <th className="py-3 px-4">Destination Bank</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Principal / Fee</th>
                            <th className="py-3 px-4 text-right">Treasury Decision</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                          {payouts.map((po) => (
                            <tr
                              key={po.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                            >
                              <td className="py-3.5 px-4">
                                <div className="font-mono font-bold text-[#001B40] dark:text-white">
                                  {po.reference}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {po.ownerName || po.walletAccountNumber}
                                  {po.ownerEmail ? ` · ${po.ownerEmail}` : ''}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {po.destinationAccountName}
                                </div>
                                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                  {po.bankName} · {po.destinationAccountNumber}
                                </div>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`font-semibold ${
                                    po.status === 'SETTLED'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : po.status === 'REJECTED'
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {po.status === 'PENDING_REVIEW'
                                    ? 'Pending Review'
                                    : po.status === 'SETTLED'
                                      ? 'Settled'
                                      : 'Rejected'}
                                </span>
                                {po.externalReference && (
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                    Ref: {po.externalReference}
                                  </div>
                                )}
                                {po.rejectionReason && (
                                  <div className="text-[11px] text-rose-600 dark:text-rose-400">
                                    {po.rejectionReason}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                <div className="font-bold text-slate-900 dark:text-white">
                                  {formatKoboToNgn(po.amountKobo)}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Fee: {formatKoboToNgn(po.feeKobo)}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                {po.status === 'PENDING_REVIEW' ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      variant="primary"
                                      size="sm"
                                      onClick={() => {
                                        setPayoutAction({ mode: 'SETTLE', payout: po });
                                        setPayoutActionNote('');
                                      }}
                                      leftIcon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                                    >
                                      Settle
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        setPayoutAction({ mode: 'REJECT', payout: po });
                                        setPayoutActionNote('');
                                      }}
                                      leftIcon={<XCircle className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />}
                                    >
                                      Reject
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {po.reviewedBy || 'Processed'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Cards */}
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                      {payouts.map((po) => (
                        <div key={po.id} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-[#001B40] dark:text-white truncate">
                                {po.reference}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {po.destinationAccountName} · {po.bankName}
                              </div>
                            </div>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                              {formatKoboToNgn(po.amountKobo)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{po.destinationAccountNumber}</span>
                            <span
                              className={`font-semibold ${
                                po.status === 'SETTLED'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : po.status === 'REJECTED'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {po.status === 'PENDING_REVIEW'
                                ? 'Pending Review'
                                : po.status === 'SETTLED'
                                  ? 'Settled'
                                  : 'Rejected'}
                            </span>
                          </div>
                          {po.status === 'PENDING_REVIEW' && (
                            <div className="flex items-center gap-2 pt-1">
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                className="flex-1"
                                onClick={() => {
                                  setPayoutAction({ mode: 'SETTLE', payout: po });
                                  setPayoutActionNote('');
                                }}
                              >
                                Settle
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="flex-1"
                                onClick={() => {
                                  setPayoutAction({ mode: 'REJECT', payout: po });
                                  setPayoutActionNote('');
                                }}
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          {/* TAB 3: CUSTOMER WALLETS */}
          {activeTab === 'wallets' && (
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                    Customer NGN Wallets ({customerAccounts.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Post verified settlement credits/debits or apply audited compliance holds.
                  </p>
                </div>
                <div className="relative w-full sm:w-72">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by account #, name, or email..."
                    className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                  />
                </div>
              </div>

              {customerAccounts.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No customer wallets match your filter. Customers activate wallets after completing Tier 1 KYC.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4">Wallet / Owner</th>
                          <th className="py-3 px-4">Account #</th>
                          <th className="py-3 px-4">Tier &amp; Status</th>
                          <th className="py-3 px-4 text-right">Ledger Balance</th>
                          <th className="py-3 px-4 text-right">Treasury Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        {customerAccounts.map((acct) => (
                          <tr
                            key={acct.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-[#001B40] dark:text-white">
                                {acct.label}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {acct.ownerEmail || acct.userId}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono font-bold text-slate-700 dark:text-slate-200">
                              {acct.accountNumber}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2 text-xs">
                                {acct.kycTier && (
                                  <span className="font-semibold text-[#0046AD] dark:text-blue-400">
                                    {acct.kycTier.replace('_', ' ')}
                                  </span>
                                )}
                                {acct.kycTier && (
                                  <span className="text-slate-400" aria-hidden="true">
                                    ·
                                  </span>
                                )}
                                <span
                                  className={`font-semibold ${
                                    acct.status === 'ACTIVE'
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {acct.status}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {formatKoboToNgn(acct.balanceKobo)}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  onClick={() =>
                                    setSettlementModal({ mode: 'CREDIT', account: acct })
                                  }
                                  leftIcon={<ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />}
                                >
                                  Credit
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    setSettlementModal({ mode: 'DEBIT', account: acct })
                                  }
                                  leftIcon={<ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />}
                                >
                                  Debit
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setFreezeTarget(acct);
                                    setFreezeReason('');
                                  }}
                                  leftIcon={
                                    acct.status === 'FROZEN' ? (
                                      <Sun className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                                    ) : (
                                      <Snowflake className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                                    )
                                  }
                                >
                                  {acct.status === 'FROZEN' ? 'Unfreeze' : 'Freeze'}
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {customerAccounts.map((acct) => (
                      <div key={acct.id} className="p-4 space-y-2.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[#001B40] dark:text-white truncate">
                              {acct.label}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {acct.accountNumber} · {acct.status}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                            {formatKoboToNgn(acct.balanceKobo)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => setSettlementModal({ mode: 'CREDIT', account: acct })}
                          >
                            Credit
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setSettlementModal({ mode: 'DEBIT', account: acct })}
                          >
                            Debit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setFreezeTarget(acct);
                              setFreezeReason('');
                            }}
                          >
                            {acct.status === 'FROZEN' ? 'Unfreeze' : 'Freeze'}
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* TAB 4: UTILITY BILLS */}
          {activeTab === 'bills' && billsSummary && (
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                    Utility Bills Settlement ({billsSummary.totalCompletedCount} Settled ·{' '}
                    {billsSummary.totalRefundedCount} Refunded)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    GL {formatKoboToNgn(billsSummary.billSettlementGlKobo)} vs Volume{' '}
                    {formatKoboToNgn(billsSummary.totalBillVolumeKobo)} ·{' '}
                    <span
                      className={
                        billsSummary.isReconciled
                          ? 'text-emerald-700 dark:text-emerald-400 font-sans font-semibold'
                          : 'text-rose-700 dark:text-rose-400 font-sans font-semibold'
                      }
                    >
                      {billsSummary.isReconciled ? 'Reconciled' : 'Variance Detected'}
                    </span>
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Fees Earned: <strong>{formatKoboToNgn(billsSummary.totalFeesEarnedKobo)}</strong>
                </div>
              </div>

              {billsSummary.bills.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No customer utility bill payments posted yet.
                </div>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4">Reference / Category</th>
                          <th className="py-3 px-4">Biller &amp; Recipient</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Principal / Fee</th>
                          <th className="py-3 px-4 text-right">Treasury Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        {billsSummary.bills.slice(0, 25).map((bill) => (
                          <tr
                            key={bill.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-mono font-bold text-[#001B40] dark:text-white">
                                {bill.reference}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatBillCategoryLabel(bill.category)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {bill.billerName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                {bill.customerIdentifier}
                                {bill.planName ? ` · ${bill.planName}` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`font-semibold ${
                                  bill.status === 'COMPLETED'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {bill.status === 'COMPLETED' ? 'Completed' : 'Refunded'}
                              </span>
                              {bill.refundReason && (
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {bill.refundReason}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {formatKoboToNgn(bill.amountKobo)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Fee: {formatKoboToNgn(bill.feeKobo)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {bill.status === 'COMPLETED' ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setBillRefundTarget(bill);
                                    setBillRefundReason('');
                                  }}
                                  leftIcon={<RotateCcw className="w-3 h-3" aria-hidden="true" />}
                                >
                                  Refund
                                </Button>
                              ) : (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {bill.refundedBy || 'Refunded'}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {billsSummary.bills.slice(0, 25).map((bill) => (
                      <div key={bill.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[#001B40] dark:text-white truncate">
                              {bill.billerName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {bill.reference} · {bill.customerIdentifier}
                            </div>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                            {formatKoboToNgn(bill.amountKobo)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span
                            className={`text-[11px] font-semibold ${
                              bill.status === 'COMPLETED'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {bill.status === 'COMPLETED' ? 'Completed' : 'Refunded'}
                          </span>
                          {bill.status === 'COMPLETED' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setBillRefundTarget(bill);
                                setBillRefundReason('');
                              }}
                            >
                              Refund
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* TAB 5: CAPITAL MARKETS */}
          {activeTab === 'investments' && investmentsSummary && (
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                    Capital Markets Custody ({investmentsSummary.activePositionCount} Active ·{' '}
                    {investmentsSummary.redeemedPositionCount} Redeemed)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Custody GL {formatKoboToNgn(investmentsSummary.custodyGlKobo)} vs Active{' '}
                    {formatKoboToNgn(investmentsSummary.totalActivePrincipalKobo)} ·{' '}
                    <span
                      className={
                        investmentsSummary.isReconciled
                          ? 'text-emerald-700 dark:text-emerald-400 font-sans font-semibold'
                          : 'text-rose-700 dark:text-rose-400 font-sans font-semibold'
                      }
                    >
                      {investmentsSummary.isReconciled ? 'Reconciled' : 'Variance Detected'}
                    </span>
                  </p>
                </div>
                <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                  Yield Distributed:{' '}
                  <strong>{formatKoboToNgn(investmentsSummary.totalRealizedYieldKobo)}</strong>
                </div>
              </div>

              {investmentsSummary.positions.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No customer capital markets positions subscribed yet.
                </div>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                          <th className="py-3 px-4">Reference / Asset Class</th>
                          <th className="py-3 px-4">Instrument &amp; Rate</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Principal / Realized Yield</th>
                          <th className="py-3 px-4 text-right">Treasury Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        {investmentsSummary.positions.slice(0, 25).map((pos) => (
                          <tr
                            key={pos.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-mono font-bold text-[#001B40] dark:text-white">
                                {pos.reference}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatAssetClassLabel(pos.assetClass)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {pos.instrumentName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                {formatBpsPercent(pos.indicativeApyBps)} p.a.
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`font-semibold ${
                                  pos.status === 'ACTIVE'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {pos.status === 'ACTIVE' ? 'Active' : 'Redeemed'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {formatKoboToNgn(pos.principalKobo)}
                              </div>
                              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                Yield: {formatKoboToNgn(pos.realizedYieldKobo)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              {pos.status === 'ACTIVE' ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setYieldTarget(pos);
                                    setYieldAmountNgn('');
                                    setYieldNotes('');
                                  }}
                                >
                                  Distribute Yield
                                </Button>
                              ) : (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Redeemed
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                    {investmentsSummary.positions.slice(0, 25).map((pos) => (
                      <div key={pos.id} className="p-4 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-[#001B40] dark:text-white truncate">
                              {pos.instrumentName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {pos.reference} · {formatBpsPercent(pos.indicativeApyBps)} p.a.
                            </div>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                            {formatKoboToNgn(pos.principalKobo)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                            Yield: {formatKoboToNgn(pos.realizedYieldKobo)}
                          </span>
                          {pos.status === 'ACTIVE' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setYieldTarget(pos);
                                setYieldAmountNgn('');
                                setYieldNotes('');
                              }}
                            >
                              Distribute Yield
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* TAB 6: DOUBLE-ENTRY JOURNAL EXPLORER */}
          {activeTab === 'journals' && (
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                  Immutable Double-Entry Journal Log ({transactions.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Every posted transaction records balanced DEBIT and CREDIT legs. Corrections post compensating reversals.
                </p>
              </div>

              {transactions.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No ledger journals posted yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {transactions.map((tx) => (
                    <div key={tx.id} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                          <span className="font-mono font-bold text-[#001B40] dark:text-white">
                            {tx.reference}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-semibold text-[#0046AD] dark:text-blue-400">
                            {formatTransactionTypeLabel(tx.transactionType)}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`font-semibold ${
                              tx.status === 'POSTED'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {tx.status}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">{tx.narration}</span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatKoboToNgn(tx.amountKobo)}
                            {tx.feeKobo > 0 && (
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 ml-1">
                                (+{formatKoboToNgn(tx.feeKobo)} fee)
                              </span>
                            )}
                          </span>
                          {tx.status === 'POSTED' && tx.transactionType !== 'REVERSAL' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setReverseTarget(tx)}
                              leftIcon={<RotateCcw className="w-3 h-3" aria-hidden="true" />}
                            >
                              Reverse
                            </Button>
                          )}
                        </div>
                      </div>

                      {tx.entries && tx.entries.length > 0 && (
                        <div className="bg-slate-50 dark:bg-slate-900/60 rounded-xl border border-slate-200/70 dark:border-slate-800 p-3 space-y-1.5">
                          {tx.entries.map((line) => (
                            <div
                              key={line.id}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] font-mono tabular-nums"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`font-bold w-12 shrink-0 ${
                                    line.direction === 'DEBIT'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                  }`}
                                >
                                  {line.direction}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400 shrink-0">
                                  {line.accountNumber || line.accountId}
                                </span>
                                <span className="text-slate-800 dark:text-slate-200 truncate font-sans">
                                  {line.accountLabel}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <span className="font-bold text-slate-900 dark:text-white">
                                  {formatKoboToNgn(line.amountKobo)}
                                </span>
                                <span className="text-slate-500 dark:text-slate-400">
                                  After: {formatKoboToNgn(line.balanceAfterKobo)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Freeze / Unfreeze Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(freezeTarget)}
        onClose={() => setFreezeTarget(null)}
        onConfirm={handleConfirmFreezeToggle}
        title={
          freezeTarget?.status === 'FROZEN'
            ? 'Lift Compliance Wallet Hold'
            : 'Freeze Customer NGN Wallet'
        }
        description={
          freezeTarget ? `${freezeTarget.label} (${freezeTarget.accountNumber})` : ''
        }
        confirmLabel={freezeTarget?.status === 'FROZEN' ? 'Unfreeze Wallet' : 'Freeze Wallet'}
        variant={freezeTarget?.status === 'FROZEN' ? 'primary' : 'danger'}
        isConfirming={isUpdatingFreeze}
      >
        <div className="space-y-3 text-xs">
          <p>
            {freezeTarget?.status === 'FROZEN'
              ? 'Restoring this wallet to ACTIVE re-enables customer transfers, bill payments, and payouts.'
              : 'Freezing this wallet immediately blocks outgoing debits, transfers, and external payouts until lifted.'}
          </p>
          <Input
            id="wallet-freeze-reason"
            label="Audit Reason (Optional)"
            type="text"
            placeholder="e.g., Suspicious velocity review or compliance clearance completed"
            value={freezeReason}
            onChange={(e) => setFreezeReason(e.target.value)}
          />
        </div>
      </ConfirmDialog>

      {/* Settlement Credit / Debit Modal */}
      <Modal
        isOpen={Boolean(settlementModal)}
        onClose={() => setSettlementModal(null)}
        title={
          settlementModal?.mode === 'CREDIT'
            ? 'Post Settlement Wallet Credit'
            : 'Post Settlement Wallet Debit'
        }
        subtitle={
          settlementModal
            ? `${settlementModal.account.label} (${settlementModal.account.accountNumber})`
            : ''
        }
        maxWidth="md"
      >
        <form onSubmit={handleSettlementSubmit} className="space-y-4">
          <Input
            id="settle-amount-ngn"
            label="Amount (NGN)"
            type="text"
            inputMode="decimal"
            required
            placeholder="25000.00"
            value={settleAmountNgn}
            onChange={(e) => setSettleAmountNgn(e.target.value.replace(/[^0-9.]/g, ''))}
          />
          {settlementModal?.mode === 'DEBIT' && (
            <Input
              id="settle-fee-ngn"
              label="Optional Fee to Fee Income GL (NGN)"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              value={settleFeeNgn}
              onChange={(e) => setSettleFeeNgn(e.target.value.replace(/[^0-9.]/g, ''))}
            />
          )}
          <Input
            id="settle-narration"
            label="Journal Narration"
            type="text"
            required
            placeholder="Verified bank funding settlement"
            value={settleNarration}
            onChange={(e) => setSettleNarration(e.target.value)}
          />
          <Input
            id="settle-ext-ref"
            label="External Bank / Settlement Reference (Optional)"
            type="text"
            placeholder="NIP-2026-0001"
            value={settleExtRef}
            onChange={(e) => setSettleExtRef(e.target.value)}
          />
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setSettlementModal(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isSubmittingSettle}>
              Post Balanced Journal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reversal Modal */}
      <Modal
        isOpen={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Post Compensating Reversal"
        subtitle={
          reverseTarget
            ? `Reversing ${reverseTarget.reference} (${formatKoboToNgn(reverseTarget.amountKobo)})`
            : ''
        }
        maxWidth="md"
      >
        <form onSubmit={handleConfirmReversal} className="space-y-4">
          <Input
            id="reverse-reason"
            label="Audit Reason for Reversal (Min 5 Characters)"
            type="text"
            required
            placeholder="Duplicate settlement notification or customer dispute resolution"
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
          />
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setReverseTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isReversing}>
              Confirm Reversal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Payout Settle / Reject Modal */}
      <Modal
        isOpen={Boolean(payoutAction)}
        onClose={() => setPayoutAction(null)}
        title={
          payoutAction?.mode === 'SETTLE'
            ? 'Confirm External Bank Settlement'
            : 'Reject Payout & Refund Customer'
        }
        subtitle={
          payoutAction
            ? `${payoutAction.payout.reference} · ${payoutAction.payout.destinationAccountName} (${payoutAction.payout.bankName} ${payoutAction.payout.destinationAccountNumber}) · ${formatKoboToNgn(payoutAction.payout.amountKobo)}`
            : ''
        }
        maxWidth="md"
      >
        <form onSubmit={handlePayoutActionSubmit} className="space-y-4">
          <Input
            id="payout-action-note"
            label={
              payoutAction?.mode === 'SETTLE'
                ? 'Bank / NIP Settlement Reference (Min 4 Characters)'
                : 'Audit Rejection Reason (Min 5 Characters)'
            }
            type="text"
            required
            placeholder={
              payoutAction?.mode === 'SETTLE'
                ? 'NIP-20261216-998811'
                : 'Name mismatch on destination bank account'
            }
            value={payoutActionNote}
            onChange={(e) => setPayoutActionNote(e.target.value)}
          />
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setPayoutAction(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={payoutAction?.mode === 'REJECT' ? 'danger' : 'primary'}
              size="sm"
              isLoading={isSubmittingPayoutAction}
            >
              {payoutAction?.mode === 'SETTLE' ? 'Confirm Settlement' : 'Reject & Refund'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Utility Bill Refund Modal */}
      <Modal
        isOpen={Boolean(billRefundTarget)}
        onClose={() => setBillRefundTarget(null)}
        title="Refund Utility Bill Payment"
        subtitle={
          billRefundTarget
            ? `${billRefundTarget.reference} · ${billRefundTarget.billerName} (${formatKoboToNgn(billRefundTarget.totalDebitKobo)})`
            : ''
        }
        maxWidth="md"
      >
        <form onSubmit={handleBillRefundSubmit} className="space-y-4">
          <Input
            id="bill-refund-reason"
            label="Audit Refund Reason (Min 5 Characters)"
            type="text"
            required
            placeholder="Upstream DISCO vending failure or customer reversal request"
            value={billRefundReason}
            onChange={(e) => setBillRefundReason(e.target.value)}
          />
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setBillRefundTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isRefundingBill}>
              Post Compensating Refund
            </Button>
          </div>
        </form>
      </Modal>

      {/* Investment Yield Distribution Modal */}
      <Modal
        isOpen={Boolean(yieldTarget)}
        onClose={() => setYieldTarget(null)}
        title="Distribute Investment Yield / Coupon"
        subtitle={
          yieldTarget
            ? `${yieldTarget.reference} · ${yieldTarget.instrumentName} (Principal ${formatKoboToNgn(yieldTarget.principalKobo)})`
            : ''
        }
        maxWidth="md"
      >
        <form onSubmit={handleDistributeYieldSubmit} className="space-y-4">
          <Input
            id="yield-amount-ngn"
            label="Yield Payout Amount (NGN)"
            type="text"
            inputMode="decimal"
            required
            placeholder="1250.00"
            value={yieldAmountNgn}
            onChange={(e) => setYieldAmountNgn(e.target.value.replace(/[^0-9.]/g, ''))}
          />
          <Input
            id="yield-notes"
            label="Distribution Memo (Min 4 Characters)"
            type="text"
            required
            placeholder="Quarterly FGN coupon distribution"
            value={yieldNotes}
            onChange={(e) => setYieldNotes(e.target.value)}
          />
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setYieldTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={isDistributingYield}>
              Credit Investor Wallet
            </Button>
          </div>
        </form>
      </Modal>

      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        verifyEndpoint="/api/admin/ledger/auth/verify"
        title="Ledger & Treasury Oversight Access"
        subtitle="Finance officer or administrator authorization required to access the double-entry ledger."
      />
    </AdminShell>
  );
};
