/**
 * Beyond Financials - Central Administrative Overview Dashboard (Phase 11)
 * Route: /admin
 *
 * Aggregates live, permission-gated metrics across Compliance (KYC & Wealth),
 * Treasury & General Ledger, Credit Underwriting, Leads & Enquiries, and Security Audit.
 * Strictly zero fabricated numbers: unavailable or unpermitted metrics are clearly labeled.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { AdminShell } from '../../components/admin/AdminShell';
import { AdminAuthModal } from '../../components/admin/AdminAuthModal';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import {
  AdminOverviewInput,
  ContactEnquiryRecord,
  DomainFetchStatus,
  WealthSummaryCounts,
  buildAdminOverviewSummary,
  formatAdminTimestamp,
  resolveAdminAccess,
} from '../../utils/adminViewModel';
import { LeadAnalyticsSummary } from '../../types/domain';
import { KycQueueSummary } from '../../types/kyc';
import { TrialBalanceReport, formatKoboToNgn } from '../../types/ledger';
import { AdminLoanPortfolioReport } from '../../types/loans';
import { AdminBillsSummary } from '../../types/bills';
import { AdminInvestmentsSummary } from '../../types/investments';
import { PayoutRequest, SavingsReconciliation } from '../../types/savingsPayments';
import { SecurityEvent } from '../../types/auth';
import { formatEventLabel, getEventSeverity } from '../../components/admin/SecurityEventDetailDrawer';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Coins,
  HandCoins,
  Lock,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface DomainBox<T> {
  status: DomainFetchStatus;
  data: T | null;
  error?: string | null;
}

function initialBox<T>(): DomainBox<T> {
  return { status: 'idle', data: null, error: null };
}

export const AdminOverviewPage: React.FC = () => {
  const { user, isLoading: authLoading } = useAuth();
  const { navigate } = useRouter();

  const [adminKey, setAdminKey] = useState<string>('');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [leadsState, setLeadsState] = useState<DomainBox<LeadAnalyticsSummary>>(initialBox);
  const [contactsState, setContactsState] = useState<DomainBox<ContactEnquiryRecord[]>>(initialBox);
  const [kycState, setKycState] = useState<DomainBox<KycQueueSummary>>(initialBox);
  const [wealthState, setWealthState] = useState<DomainBox<WealthSummaryCounts>>(initialBox);
  const [trialBalanceState, setTrialBalanceState] =
    useState<DomainBox<TrialBalanceReport>>(initialBox);
  const [payoutsState, setPayoutsState] = useState<
    DomainBox<{ payouts: PayoutRequest[]; savingsReconciliation: SavingsReconciliation | null }>
  >(initialBox);
  const [billsState, setBillsState] = useState<DomainBox<AdminBillsSummary>>(initialBox);
  const [investmentsState, setInvestmentsState] =
    useState<DomainBox<AdminInvestmentsSummary>>(initialBox);
  const [loansState, setLoansState] = useState<DomainBox<AdminLoanPortfolioReport>>(initialBox);
  const [securityState, setSecurityState] = useState<
    DomainBox<{ events: SecurityEvent[]; denialCount: number }>
  >(initialBox);

  const access = useMemo(
    () => resolveAdminAccess(user, Boolean(adminKey)),
    [user, adminKey]
  );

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

  const fetchJson = useCallback(
    async <T,>(
      url: string,
      headers: Record<string, string>,
      extract: (payload: any) => T
    ): Promise<DomainBox<T>> => {
      try {
        const res = await apiFetch(url, { headers });
        if (res.status === 401 || res.status === 403 || res.status === 503) {
          return { status: 'forbidden', data: null, error: 'Authorization required' };
        }
        const payload = await res.json();
        if (!res.ok || !payload?.success) {
          return {
            status: 'error',
            data: null,
            error: payload?.message || 'Unable to retrieve metrics',
          };
        }
        return { status: 'loaded', data: extract(payload), error: null };
      } catch (err) {
        return {
          status: 'error',
          data: null,
          error: err instanceof Error ? err.message : 'Network error',
        };
      }
    },
    []
  );

  const loadOverview = useCallback(
    async (overrideKey?: string) => {
      const effectiveAccess = resolveAdminAccess(user, Boolean(overrideKey || adminKey));
      if (!effectiveAccess.hasAnyAdminAccess) return;

      const headers = buildHeaders(overrideKey);
      setIsRefreshing(true);

      const tasks: Promise<void>[] = [];

      if (effectiveAccess.canAccessKyc) {
        setKycState((s) => ({ ...s, status: 'loading' }));
        tasks.push(
          fetchJson('/api/admin/kyc/queue?limit=25', headers, (p) => p.data?.summary || null).then(
            setKycState
          )
        );
        setWealthState((s) => ({ ...s, status: 'loading' }));
        tasks.push(
          fetchJson('/api/admin/wealth/enrollments', headers, (p) => {
            const raw = p.data?.summary;
            if (!raw) return null;
            return {
              total: Number(raw.total ?? 0),
              pendingReview: Number(raw.pendingCompliance ?? raw.pendingReview ?? 0),
              approved: Number(raw.approvedPreAccess ?? raw.approved ?? 0),
              resubmissionRequired: Number(raw.resubmissionRequired ?? 0),
              declined: Number(raw.declined ?? 0),
            };
          }).then(setWealthState)
        );
      } else {
        setKycState({ status: 'forbidden', data: null });
        setWealthState({ status: 'forbidden', data: null });
      }

      if (effectiveAccess.canAccessLedger) {
        setTrialBalanceState((s) => ({ ...s, status: 'loading' }));
        setPayoutsState((s) => ({ ...s, status: 'loading' }));
        setBillsState((s) => ({ ...s, status: 'loading' }));
        setInvestmentsState((s) => ({ ...s, status: 'loading' }));

        tasks.push(
          fetchJson('/api/admin/ledger/trial-balance', headers, (p) => p.data || null).then(
            setTrialBalanceState
          )
        );
        tasks.push(
          fetchJson('/api/admin/ledger/payouts', headers, (p) => ({
            payouts: p.data?.payouts || [],
            savingsReconciliation: p.data?.savingsReconciliation || null,
          })).then(setPayoutsState)
        );
        tasks.push(
          fetchJson('/api/admin/ledger/bills', headers, (p) => p.data || null).then(setBillsState)
        );
        tasks.push(
          fetchJson('/api/admin/ledger/investments', headers, (p) => p.data || null).then(
            setInvestmentsState
          )
        );
      } else {
        setTrialBalanceState({ status: 'forbidden', data: null });
        setPayoutsState({ status: 'forbidden', data: null });
        setBillsState({ status: 'forbidden', data: null });
        setInvestmentsState({ status: 'forbidden', data: null });
      }

      if (effectiveAccess.canAccessLoans) {
        setLoansState((s) => ({ ...s, status: 'loading' }));
        tasks.push(
          fetchJson('/api/admin/loans/portfolio', headers, (p) => p.data || null).then(
            setLoansState
          )
        );
      } else {
        setLoansState({ status: 'forbidden', data: null });
      }

      if (effectiveAccess.canAccessLeads) {
        setLeadsState((s) => ({ ...s, status: 'loading' }));
        setContactsState((s) => ({ ...s, status: 'loading' }));
        tasks.push(
          fetchJson('/api/admin/leads/stats', headers, (p) => p.data || null).then(setLeadsState)
        );
        tasks.push(
          fetchJson('/api/admin/contacts?limit=100', headers, (p) =>
            Array.isArray(p.data) ? p.data : []
          ).then(setContactsState)
        );
      } else {
        setLeadsState({ status: 'forbidden', data: null });
        setContactsState({ status: 'forbidden', data: null });
      }

      if (effectiveAccess.canAccessSecurityAudit) {
        setSecurityState((s) => ({ ...s, status: 'loading' }));
        tasks.push(
          fetchJson('/api/admin/security-events?limit=50', headers, (p) => {
            const events: SecurityEvent[] = Array.isArray(p.data) ? p.data : [];
            const denialCount = events.filter((e) => e.eventType === 'ADMIN_ACCESS_DENIED').length;
            return { events, denialCount };
          }).then(setSecurityState)
        );
      } else {
        setSecurityState({ status: 'forbidden', data: null });
      }

      await Promise.allSettled(tasks);
      setLastSyncedAt(new Date().toISOString());
      setIsRefreshing(false);
    },
    [user, adminKey, buildHeaders, fetchJson]
  );

  useEffect(() => {
    if (authLoading) return;
    if (access.hasAnyAdminAccess) {
      loadOverview();
    }
  }, [authLoading, access.hasAnyAdminAccess, loadOverview]);

  const overviewInput: AdminOverviewInput = useMemo(
    () => ({
      access,
      leads: leadsState,
      contacts: contactsState,
      kyc: kycState,
      wealth: wealthState,
      trialBalance: trialBalanceState,
      payouts: payoutsState,
      bills: billsState,
      investments: investmentsState,
      loans: loansState,
      securityDenials: {
        status: securityState.status,
        count: securityState.data ? securityState.data.denialCount : null,
        error: securityState.error,
      },
    }),
    [
      access,
      leadsState,
      contactsState,
      kycState,
      wealthState,
      trialBalanceState,
      payoutsState,
      billsState,
      investmentsState,
      loansState,
      securityState,
    ]
  );

  const summary = useMemo(() => buildAdminOverviewSummary(overviewInput), [overviewInput]);

  const sidebarBadges = useMemo(
    () => ({
      pendingKyc: summary.pendingBreakdown.kyc,
      pendingWealth: summary.pendingBreakdown.wealth,
      pendingPayouts: summary.pendingBreakdown.payouts,
      pendingLoans: summary.pendingBreakdown.loans,
      openContacts: summary.pendingBreakdown.contacts,
      securityDenials: securityState.data?.denialCount ?? null,
    }),
    [summary.pendingBreakdown, securityState.data]
  );

  const handleAuthenticated = (key: string) => {
    setAdminKey(key);
    loadOverview(key);
  };

  return (
    <AdminShell
      activeDesk="overview"
      title="Administrative Command Overview"
      subtitle={
        lastSyncedAt
          ? `Live operational queues, reconciliation checks, and compliance telemetry across your permitted desks · Synced ${formatAdminTimestamp(lastSyncedAt)}`
          : 'Live operational queues, reconciliation checks, and compliance telemetry across your permitted desks.'
      }
      hasAdminKey={Boolean(adminKey)}
      onOpenAuth={() => setIsAuthModalOpen(true)}
      onRefresh={access.hasAnyAdminAccess ? () => loadOverview() : undefined}
      refreshLabel="Sync All Desks"
      isRefreshing={isRefreshing}
      badges={sidebarBadges}
    >
      {authLoading ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verifying administrative session and permissions...
          </p>
        </div>
      ) : !access.hasAnyAdminAccess ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto my-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
            Administrative Authorization Required
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Sign in with a Compliance, Finance, or Administrator RBAC account, or unlock this session with the server <span className="font-mono">ADMIN_API_KEY</span> to view live operational queues and reconciliation status.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/login"
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center transition-colors"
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
          {/* Standardized 4-Column Executive KPI Grid */}
          <KpiGrid columns={4} label="Administrative executive metrics">
            <StatCard
              label="Pending Review Queue"
              value={
                summary.totalPendingActions !== null ? summary.totalPendingActions : 'Unavailable'
              }
              subtext={
                summary.totalPendingActions !== null
                  ? `Calculated across ${summary.pendingActionDesksCounted} loaded queue${summary.pendingActionDesksCounted === 1 ? '' : 's'}`
                  : 'Sync permitted desks to compute queue totals'
              }
              tone={
                summary.totalPendingActions !== null && summary.totalPendingActions > 0
                  ? 'warning'
                  : 'default'
              }
              icon={<ClipboardList />}
            />

            <StatCard
              label="General Ledger & Custody"
              value={
                trialBalanceState.status === 'forbidden'
                  ? 'Finance Only'
                  : summary.reconciliationHealth.allCheckedReconciled === null
                    ? trialBalanceState.status === 'loading'
                      ? 'Checking…'
                      : 'Unavailable'
                    : summary.reconciliationHealth.allCheckedReconciled
                      ? 'Balanced'
                      : 'Variance'
              }
              subtext={
                trialBalanceState.data
                  ? `${summary.reconciliationHealth.checksPassed}/${summary.reconciliationHealth.checksTotal} GL checks · ${trialBalanceState.data.totalCustomerWallets} wallets`
                  : trialBalanceState.status === 'forbidden'
                    ? 'Requires Finance or Admin role'
                    : trialBalanceState.error || 'Trial balance not loaded'
              }
              tone={
                summary.reconciliationHealth.allCheckedReconciled === true
                  ? 'success'
                  : summary.reconciliationHealth.allCheckedReconciled === false
                    ? 'danger'
                    : 'default'
              }
              icon={<Scale />}
              onClick={access.canAccessLedger ? () => navigate('/admin/ledger') : undefined}
            />

            <StatCard
              label="Active Credit Book"
              value={
                loansState.status === 'forbidden'
                  ? 'Credit Only'
                  : loansState.data
                    ? formatKoboToNgn(loansState.data.totals.totalPrincipalOutstandingKobo)
                    : loansState.status === 'loading'
                      ? 'Loading…'
                      : 'Unavailable'
              }
              subtext={
                loansState.data
                  ? `${loansState.data.counts.active} active · ${loansState.data.counts.pendingReview} pending underwriting`
                  : loansState.status === 'forbidden'
                    ? 'Requires Finance or Admin role'
                    : loansState.error || 'Loan portfolio not loaded'
              }
              tone="default"
              icon={<HandCoins />}
              onClick={access.canAccessLoans ? () => navigate('/admin/loans') : undefined}
            />

            <StatCard
              label="Acquisition & Enquiries"
              value={
                leadsState.status === 'forbidden'
                  ? 'Admin Only'
                  : leadsState.data
                    ? leadsState.data.totalLeads
                    : leadsState.status === 'loading'
                      ? 'Loading…'
                      : 'Unavailable'
              }
              subtext={
                leadsState.data
                  ? `${leadsState.data.newLeads} new leads · ${
                      summary.pendingBreakdown.contacts !== null
                        ? `${summary.pendingBreakdown.contacts} open enquiries`
                        : 'enquiries unavailable'
                    }`
                  : leadsState.status === 'forbidden'
                    ? 'Requires Admin role'
                    : leadsState.error || 'Lead pipeline not loaded'
              }
              tone="default"
              icon={<Users />}
              onClick={access.canAccessLeads ? () => navigate('/admin/leads') : undefined}
            />
          </KpiGrid>

          {/* Operational Alerts & Priority Tasks */}
          <section
            aria-label="Operational alerts and pending tasks"
            className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                  Operational Priority Queue
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Actionable compliance reviews, settlement holds, underwriting requests, and security alerts.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {summary.alerts.length} active item{summary.alerts.length === 1 ? '' : 's'}
              </span>
            </div>

            {summary.alerts.length === 0 ? (
              <div className="px-5 py-8 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#001B40] dark:text-white">
                    No urgent pending actions across your loaded desks
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                    All checked general ledger accounts are reconciled and review queues are clear.
                  </p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {summary.alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`mt-0.5 shrink-0 ${
                          alert.severity === 'critical'
                            ? 'text-rose-600 dark:text-rose-400'
                            : alert.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-[#0046AD] dark:text-blue-400'
                        }`}
                      >
                        {alert.severity === 'critical' ? (
                          <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-bold text-[#001B40] dark:text-white">
                            {alert.title}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 font-medium">
                            {alert.domain}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                          {alert.detail}
                        </p>
                      </div>
                    </div>

                    <Link
                      to={alert.actionPath}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <span>{alert.actionLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Cross-Desk Live Telemetry Cards (2x2 Balanced Grid) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* 1. Compliance & Onboarding Desk */}
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#001B40] dark:text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                      <span>Compliance &amp; Onboarding</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      CBN-aligned Tier 0–3 KYC dossiers and regulated Wealth pre-access queue.
                    </p>
                  </div>
                  {access.canAccessKyc && (
                    <Link
                      to="/admin/kyc"
                      className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open Desk
                    </Link>
                  )}
                </div>

                {!access.canAccessKyc ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    Restricted to Compliance Officers and Administrators.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">KYC Pending</span>
                        <span className="font-mono tabular-nums text-base font-bold text-amber-700 dark:text-amber-400">
                          {kycState.data ? kycState.data.pendingReview : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Total Profiles</span>
                        <span className="font-mono tabular-nums text-base font-bold text-[#001B40] dark:text-white">
                          {kycState.data ? kycState.data.total : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Wealth Pending</span>
                        <span className="font-mono tabular-nums text-base font-bold text-[#0046AD] dark:text-blue-400">
                          {wealthState.data ? wealthState.data.pendingReview : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block">Wealth Approved</span>
                        <span className="font-mono tabular-nums text-base font-bold text-emerald-700 dark:text-emerald-400">
                          {wealthState.data ? wealthState.data.approved : '—'}
                        </span>
                      </div>
                    </div>

                    {kycState.data && kycState.data.total > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Customer KYC Tier Distribution</span>
                          <span className="font-mono tabular-nums">
                            T1: {kycState.data.byTier.TIER_1} · T2: {kycState.data.byTier.TIER_2} · T3:{' '}
                            {kycState.data.byTier.TIER_3}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                          {(
                            [
                              { count: kycState.data.byTier.TIER_3, color: 'bg-[#0046AD]' },
                              { count: kycState.data.byTier.TIER_2, color: 'bg-emerald-500' },
                              { count: kycState.data.byTier.TIER_1, color: 'bg-amber-400' },
                              { count: kycState.data.byTier.TIER_0, color: 'bg-slate-300 dark:bg-slate-600' },
                            ] as const
                          ).map((seg, i) => {
                            const pct =
                              kycState.data && kycState.data.total > 0
                                ? (seg.count / kycState.data.total) * 100
                                : 0;
                            if (pct <= 0) return null;
                            return (
                              <div
                                key={i}
                                className={seg.color}
                                style={{ width: `${pct}%` }}
                              />
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {access.canAccessKyc && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs">
                  <Link
                    to="/admin/kyc"
                    className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <span>KYC Dossiers</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </Link>
                  <Link
                    to="/admin/wealth"
                    className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Wealth Pre-Access</span>
                  </Link>
                </div>
              )}
            </section>

            {/* 2. Treasury & Financial Operations */}
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#001B40] dark:text-white flex items-center gap-2">
                      <Scale className="w-4 h-4 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                      <span>Treasury &amp; Double-Entry Ledger</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Trial balance, customer liabilities, external bank payouts, bills, and custody.
                    </p>
                  </div>
                  {access.canAccessLedger && (
                    <Link
                      to="/admin/ledger"
                      className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open Desk
                    </Link>
                  )}
                </div>

                {!access.canAccessLedger ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    Restricted to Finance Officers and Administrators.
                  </p>
                ) : (
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Customer Liabilities (GL)</dt>
                      <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                        {trialBalanceState.data
                          ? formatKoboToNgn(trialBalanceState.data.totalsByTypeKobo.LIABILITY)
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Pending Bank Payouts</dt>
                      <dd className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                        {summary.pendingBreakdown.payouts !== null
                          ? summary.pendingBreakdown.payouts
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Utility Bills Settled</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {billsState.data
                          ? `${billsState.data.totalCompletedCount} (${formatKoboToNgn(billsState.data.totalBillVolumeKobo)})`
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Capital Markets Custody</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {investmentsState.data
                          ? `${investmentsState.data.activePositionCount} active (${formatKoboToNgn(investmentsState.data.totalActivePrincipalKobo)})`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {access.canAccessLedger && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    {trialBalanceState.data
                      ? `${trialBalanceState.data.totalPostedTransactions} posted journals`
                      : 'Reconciliation check pending'}
                  </span>
                  <Link
                    to="/admin/ledger"
                    className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Treasury Controls</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </section>

            {/* 3. Credit Underwriting & Loan Portfolio */}
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#001B40] dark:text-white flex items-center gap-2">
                      <HandCoins className="w-4 h-4 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                      <span>Credit Underwriting &amp; Loans</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Application underwriting queue, active credit book, and 1:1 receivable GL.
                    </p>
                  </div>
                  {access.canAccessLoans && (
                    <Link
                      to="/admin/loans"
                      className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open Desk
                    </Link>
                  )}
                </div>

                {!access.canAccessLoans ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    Restricted to Finance Officers and Administrators.
                  </p>
                ) : (
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Pending Underwriting</dt>
                      <dd className="font-mono tabular-nums font-bold text-amber-700 dark:text-amber-400">
                        {loansState.data ? loansState.data.counts.pendingReview : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Total Disbursed Principal</dt>
                      <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                        {loansState.data
                          ? formatKoboToNgn(loansState.data.totals.totalDisbursedPrincipalKobo)
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Interest &amp; Fees Earned</dt>
                      <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {loansState.data
                          ? formatKoboToNgn(
                              loansState.data.totals.totalInterestCollectedKobo +
                                loansState.data.totals.totalOriginationFeesKobo
                            )
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Receivables GL Match</dt>
                      <dd
                        className={`font-semibold ${
                          loansState.data?.reconciliation.isReconciled
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : loansState.data
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-400'
                        }`}
                      >
                        {loansState.data
                          ? loansState.data.reconciliation.isReconciled
                            ? 'Reconciled 1:1'
                            : 'Variance Detected'
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {access.canAccessLoans && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {loansState.data
                      ? `${loansState.data.counts.repaid} repaid · ${loansState.data.counts.rejected} declined`
                      : 'Portfolio metrics pending'}
                  </span>
                  <Link
                    to="/admin/loans"
                    className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Review Applications</span>
                    <ArrowRight className="w-3 h-3" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </section>

            {/* 4. Growth, Contact Enquiries & Security Audit */}
            <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#001B40] dark:text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                      <span>Leads, Enquiries &amp; Security Audit</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Waitlist demand, inbound support enquiries, and real-time RBAC telemetry.
                    </p>
                  </div>
                  {access.canAccessLeads && (
                    <Link
                      to="/admin/leads"
                      className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Open Desk
                    </Link>
                  )}
                </div>

                {!access.canAccessLeads && !access.canAccessSecurityAudit ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                    Restricted to Administrators and Security Auditors.
                  </p>
                ) : (
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Waitlist Leads (New / Qualified)</dt>
                      <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                        {leadsState.data
                          ? `${leadsState.data.totalLeads} (${leadsState.data.newLeads} / ${leadsState.data.qualifiedLeads})`
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Open Contact Enquiries</dt>
                      <dd className="font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                        {summary.pendingBreakdown.contacts !== null
                          ? summary.pendingBreakdown.contacts
                          : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Recent Security Events Loaded</dt>
                      <dd className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {securityState.data ? securityState.data.events.length : '—'}
                      </dd>
                    </div>
                    <div className="py-2 flex items-center justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">HTTP 403 Access Denials</dt>
                      <dd
                        className={`font-mono tabular-nums font-bold ${
                          (securityState.data?.denialCount || 0) > 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {securityState.data ? securityState.data.denialCount : '—'}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {(access.canAccessLeads || access.canAccessSecurityAudit) && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-4 text-xs">
                  {access.canAccessLeads && (
                    <>
                      <Link
                        to="/admin/leads"
                        className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline"
                      >
                        Waitlist Leads
                      </Link>
                      <Link
                        to="/admin/leads?tab=contacts"
                        className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline"
                      >
                        Contact Enquiries
                      </Link>
                    </>
                  )}
                  {access.canAccessSecurityAudit && (
                    <Link
                      to="/admin/leads?tab=security"
                      className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline"
                    >
                      Security Console
                    </Link>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* Recent Security Events Feed (Only for authorized Security Audit viewers) */}
          {access.canAccessSecurityAudit && securityState.data && securityState.data.events.length > 0 && (
            <section
              aria-label="Recent security audit activity"
              className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                    Recent Security &amp; Access Activity
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Latest authentication, passkey, and administrative authorization events.
                  </p>
                </div>
                <Link
                  to="/admin/leads?tab=security"
                  className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Full Console
                </Link>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {securityState.data.events.slice(0, 6).map((evt) => {
                  const severity = getEventSeverity(evt.eventType);
                  return (
                    <div
                      key={evt.id}
                      className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={`font-semibold ${
                              severity === 'CRITICAL'
                                ? 'text-rose-700 dark:text-rose-400'
                                : severity === 'WARNING'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#001B40] dark:text-white'
                            }`}
                          >
                            {formatEventLabel(evt.eventType)}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-slate-600 dark:text-slate-300 truncate">
                            {evt.actorUserId || 'System'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        <span>{evt.ipAddress || '—'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatAdminTimestamp(evt.createdAt)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        verifyEndpoint="/api/admin/auth/verify"
        title="Administrative Overview Access"
        subtitle="Authenticate with the server ADMIN_API_KEY or sign in with your RBAC staff account."
      />
    </AdminShell>
  );
};
