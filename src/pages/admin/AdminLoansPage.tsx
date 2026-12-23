/**
 * Beyond Financials - Credit Underwriting & Loan Portfolio Oversight Desk (Phase 11)
 * Route: /admin/loans
 *
 * Security & Accounting Controls:
 * - Protected by RBAC Finance/Admin cookie session or in-memory ADMIN_API_KEY
 * - Live 1:1 General Ledger reconciliation: SYS_LOANS_RECEIVABLE_NGN === SUM(ACTIVE principal)
 * - Atomic approve & double-entry disbursement + structured decline workflow with required reason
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
import { formatKoboToNgn } from '../../types/ledger';
import { formatTierShort } from '../../types/kyc';
import { formatAdminDate } from '../../utils/adminViewModel';
import {
  AdminLoanPortfolioReport,
  LoanFacility,
  LoanStatus,
  formatBpsPercent,
  formatEmploymentLabel,
  formatLoanStatusLabel,
} from '../../types/loans';
import {
  RefreshCw,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Search,
  Scale,
  Clock,
  HandCoins,
  TrendingUp,
  Wallet,
} from 'lucide-react';

function loanStatusColorClass(status: LoanStatus): string {
  switch (status) {
    case 'ACTIVE':
      return 'text-[#0046AD] dark:text-blue-400';
    case 'REPAID':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'REJECTED':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-amber-700 dark:text-amber-400';
  }
}

export const AdminLoansPage: React.FC = () => {
  const { isAuthenticated: hasUserSession, isLoading: authLoading } = useAuth();
  const [adminKey, setAdminKey] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const [report, setReport] = useState<AdminLoanPortfolioReport | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | LoanStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Underwriting inspection & action modals
  const [inspectedLoan, setInspectedLoan] = useState<LoanFacility | null>(null);
  const [decisionModal, setDecisionModal] = useState<{
    mode: 'APPROVE' | 'REJECT';
    loan: LoanFacility;
  } | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);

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

  const loadPortfolio = useCallback(
    async (overrideKey?: string) => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        const qs = params.toString() ? `?${params.toString()}` : '';

        const res = await apiFetch(`/api/admin/loans/portfolio${qs}`, {
          headers: buildHeaders(overrideKey),
        });
        if (res.status === 401 || res.status === 403 || res.status === 503) {
          setIsAuthorized(false);
          setIsAuthModalOpen(true);
          return;
        }
        const payload = await res.json();
        if (!res.ok || !payload.success) {
          throw new Error(payload.message || 'Unable to load credit portfolio.');
        }
        setReport(payload.data as AdminLoanPortfolioReport);
      } catch (err) {
        setNotice({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to load credit portfolio.',
        });
      } finally {
        setIsLoading(false);
      }
    },
    [buildHeaders, statusFilter, searchQuery]
  );

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    const checkAccess = async () => {
      setIsCheckingAuth(true);
      try {
        if (hasUserSession) {
          const res = await apiFetch('/api/admin/loans/auth/verify', {
            method: 'POST',
            credentials: 'include',
            headers: buildHeaders(),
            body: JSON.stringify({}),
          });
          if (active && res.ok) {
            setIsAuthorized(true);
            setIsAuthModalOpen(false);
            await loadPortfolio();
            return;
          }
        }
        if (active) {
          setIsAuthorized(false);
          setIsAuthModalOpen(true);
        }
      } catch {
        if (active) {
          setIsAuthorized(false);
          setIsAuthModalOpen(true);
        }
      } finally {
        if (active) setIsCheckingAuth(false);
      }
    };
    checkAccess();
    return () => {
      active = false;
    };
  }, [authLoading, hasUserSession]);

  useEffect(() => {
    if (isAuthorized) {
      loadPortfolio();
    }
  }, [statusFilter, isAuthorized, loadPortfolio]);

  const handleInspectLoan = async (loanId: string) => {
    try {
      const res = await apiFetch(`/api/admin/loans/${loanId}`, {
        headers: buildHeaders(),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load loan details.');
      }
      setInspectedLoan(payload.data as LoanFacility);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load loan details.',
      });
    }
  };

  const handleDecisionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decisionModal) return;
    setNotice(null);
    setIsSubmittingDecision(true);

    try {
      const endpoint =
        decisionModal.mode === 'APPROVE'
          ? `/api/admin/loans/${decisionModal.loan.id}/approve`
          : `/api/admin/loans/${decisionModal.loan.id}/reject`;
      const body =
        decisionModal.mode === 'APPROVE'
          ? { decisionNotes: decisionNote.trim() || 'Approved & disbursed by Credit Underwriting.' }
          : { reason: decisionNote.trim() };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: buildHeaders(),
        body: JSON.stringify(body),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to process underwriting decision.');
      }

      setNotice({ type: 'success', text: payload.message });
      setDecisionModal(null);
      setDecisionNote('');
      if (inspectedLoan?.id === decisionModal.loan.id) {
        setInspectedLoan(payload.data.loan);
      }
      await loadPortfolio();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to process underwriting decision.',
      });
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleAuthenticated = (key: string) => {
    setAdminKey(key);
    setIsAuthorized(true);
    loadPortfolio(key);
  };

  return (
    <AdminShell
      activeDesk="loans"
      title="Credit Underwriting & Loan Portfolio"
      subtitle="Evaluate borrower affordability and DTI, approve double-entry disbursements, and reconcile Loans Receivable 1:1 against the General Ledger."
      breadcrumbs={[{ label: 'Admin', to: '/admin' }, { label: 'Credit Underwriting' }]}
      hasAdminKey={Boolean(adminKey)}
      onOpenAuth={() => setIsAuthModalOpen(true)}
      authLabel="Access Key"
      onRefresh={() => loadPortfolio()}
      refreshLabel="Refresh Portfolio"
      isRefreshing={isLoading}
      badges={{ pendingLoans: report?.counts.pendingReview ?? null }}
      returnLink={{ to: '/app', label: 'Customer Portal' }}
    >
      {isCheckingAuth ? (
        <div className="bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verifying credit underwriting credentials...
          </p>
        </div>
      ) : !isAuthorized ? (
        <div className="bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center space-y-4 max-w-lg mx-auto my-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
            Credit Underwriting Desk Locked
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Sign in as a Finance or Administrator user, or authenticate with your server access key to review credit applications and disburse loans.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/login"
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center"
            >
              Sign In with RBAC
            </Link>
            <Button type="button" variant="primary" onClick={() => setIsAuthModalOpen(true)}>
              Unlock Underwriting Desk
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {notice && (
            <div
              role="status"
              className={`px-4 py-3 rounded-2xl border text-xs font-medium flex items-center justify-between gap-3 ${
                notice.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
              }`}
            >
              <span className="flex items-center gap-2">
                {notice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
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

          {report && (
            <>
              {/* Standardized 4-Column KPI Grid */}
              <KpiGrid columns={4} label="Credit underwriting and portfolio metrics">
                <StatCard
                  label="Pending Underwriting"
                  value={report.counts.pendingReview}
                  subtext={`${report.counts.total} total applications received`}
                  tone={report.counts.pendingReview > 0 ? 'warning' : 'default'}
                  icon={<Clock />}
                  isActive={statusFilter === 'PENDING_REVIEW'}
                  onClick={() =>
                    setStatusFilter((s) => (s === 'PENDING_REVIEW' ? 'ALL' : 'PENDING_REVIEW'))
                  }
                />
                <StatCard
                  label="Active Facilities"
                  value={report.counts.active}
                  subtext={`Disbursed: ${formatKoboToNgn(report.totals.totalDisbursedPrincipalKobo)}`}
                  tone="default"
                  icon={<HandCoins />}
                  isActive={statusFilter === 'ACTIVE'}
                  onClick={() => setStatusFilter((s) => (s === 'ACTIVE' ? 'ALL' : 'ACTIVE'))}
                />
                <StatCard
                  label="Principal Outstanding"
                  value={formatKoboToNgn(report.totals.totalPrincipalOutstandingKobo)}
                  subtext={
                    report.reconciliation.isReconciled
                      ? 'Reconciled 1:1 with Receivable GL'
                      : 'GL reconciliation discrepancy'
                  }
                  tone={report.reconciliation.isReconciled ? 'default' : 'danger'}
                  icon={<Wallet />}
                />
                <StatCard
                  label="Interest & Fees Earned"
                  value={formatKoboToNgn(
                    report.totals.totalInterestCollectedKobo +
                      report.totals.totalOriginationFeesKobo
                  )}
                  subtext={`${report.counts.repaid} repaid · ${report.counts.rejected} declined`}
                  tone="success"
                  icon={<TrendingUp />}
                />
              </KpiGrid>

              {/* 1:1 GL Reconciliation Banner */}
              <section
                className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  report.reconciliation.isReconciled
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/70'
                    : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Scale
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      report.reconciliation.isReconciled
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                    aria-hidden="true"
                  />
                  <div>
                    <h2 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                      {report.reconciliation.isReconciled
                        ? 'Loans Receivable GL Reconciled 1:1'
                        : 'Loans Receivable Reconciliation Discrepancy Detected'}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      SYS_LOANS_RECEIVABLE_NGN balance compared against sum of all ACTIVE loan principal balances.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 text-xs font-mono tabular-nums">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 font-sans block">
                      Receivable GL
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatKoboToNgn(report.reconciliation.loansReceivableGlKobo)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 font-sans block">
                      Active Principal
                    </span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatKoboToNgn(report.reconciliation.activeLoansPrincipalSumKobo)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400 font-sans block">
                      Interest Income GL
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {formatKoboToNgn(report.reconciliation.interestIncomeGlKobo)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Filter Toolbar + Portfolio Table & Mobile Cards */}
              <section className="bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl overflow-x-auto">
                    {(
                      [
                        { id: 'ALL', label: `All (${report.counts.total})` },
                        { id: 'PENDING_REVIEW', label: `Pending (${report.counts.pendingReview})` },
                        { id: 'ACTIVE', label: `Active (${report.counts.active})` },
                        { id: 'REPAID', label: `Repaid (${report.counts.repaid})` },
                        { id: 'REJECTED', label: `Declined (${report.counts.rejected})` },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          statusFilter === tab.id
                            ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadPortfolio();
                    }}
                    className="flex items-center gap-2"
                  >
                    <div className="relative flex-1 sm:flex-initial">
                      <Search
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search ref, borrower, product..."
                        className="h-9 pl-8 pr-3 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0046AD] w-full sm:w-64"
                      />
                    </div>
                    <Button type="submit" variant="outline" size="sm">
                      Search
                    </Button>
                  </form>
                </div>

                {report.loans.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    No credit applications match the selected filter.
                  </div>
                ) : (
                  <>
                    {/* Desktop Table (md+) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                            <th className="py-3 px-4 text-left font-semibold">Reference &amp; Borrower</th>
                            <th className="py-3 px-4 text-left font-semibold">Product &amp; Terms</th>
                            <th className="py-3 px-4 text-right font-semibold">Principal</th>
                            <th className="py-3 px-4 text-right font-semibold">Outstanding</th>
                            <th className="py-3 px-4 text-right font-semibold">DTI · KYC</th>
                            <th className="py-3 px-4 text-left font-semibold">Status</th>
                            <th className="py-3 px-4 text-right font-semibold">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {report.loans.map((loan) => (
                            <tr
                              key={loan.id}
                              className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                            >
                              <td className="py-3.5 px-4">
                                <div className="font-mono font-bold text-[#001B40] dark:text-white">
                                  {loan.reference}
                                </div>
                                <div className="text-slate-700 dark:text-slate-200 font-medium mt-0.5">
                                  {loan.borrowerName || loan.userId}
                                </div>
                                {loan.borrowerEmail && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {loan.borrowerEmail}
                                  </div>
                                )}
                              </td>
                              <td className="py-3.5 px-4">
                                <div className="font-semibold text-slate-800 dark:text-slate-200">
                                  {loan.productName}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                                  {loan.tenorMonths} mo · {formatBpsPercent(loan.monthlyRateBps)}/mo
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                                {formatKoboToNgn(loan.principalKobo)}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#0046AD] dark:text-blue-400">
                                {loan.status === 'ACTIVE'
                                  ? formatKoboToNgn(loan.totalOutstandingKobo)
                                  : '—'}
                              </td>
                              <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                                <div
                                  className={
                                    loan.debtToIncomeBps > 4000
                                      ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                      : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                  }
                                >
                                  {(loan.debtToIncomeBps / 100).toFixed(1)}% DTI
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {formatTierShort(loan.kycTierAtApplication)}
                                </div>
                              </td>
                              <td className={`py-3.5 px-4 font-semibold ${loanStatusColorClass(loan.status)}`}>
                                {formatLoanStatusLabel(loan.status)}
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleInspectLoan(loan.id)}
                                  >
                                    Inspect
                                  </Button>
                                  {loan.status === 'PENDING_REVIEW' && (
                                    <>
                                      <Button
                                        type="button"
                                        variant="primary"
                                        size="sm"
                                        onClick={() => {
                                          setDecisionNote('');
                                          setDecisionModal({ mode: 'APPROVE', loan });
                                        }}
                                      >
                                        Approve
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="danger"
                                        size="sm"
                                        onClick={() => {
                                          setDecisionNote('');
                                          setDecisionModal({ mode: 'REJECT', loan });
                                        }}
                                      >
                                        Reject
                                      </Button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Cards (<md) */}
                    <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                      {report.loans.map((loan) => (
                        <div key={loan.id} className="p-4 space-y-2.5 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-[#001B40] dark:text-white truncate">
                                {loan.reference}
                              </div>
                              <div className="text-slate-700 dark:text-slate-200 font-medium truncate">
                                {loan.borrowerName || loan.userId}
                              </div>
                            </div>
                            <span className={`font-semibold shrink-0 ${loanStatusColorClass(loan.status)}`}>
                              {formatLoanStatusLabel(loan.status)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>
                              {loan.productName} · {loan.tenorMonths} mo
                            </span>
                            <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                              {formatKoboToNgn(loan.principalKobo)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                            <span
                              className={
                                loan.debtToIncomeBps > 4000
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                  : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              }
                            >
                              {(loan.debtToIncomeBps / 100).toFixed(1)}% DTI ·{' '}
                              {formatTierShort(loan.kycTierAtApplication)}
                            </span>
                            {loan.status === 'ACTIVE' && (
                              <span className="text-[#0046AD] dark:text-blue-400 font-semibold">
                                Bal: {formatKoboToNgn(loan.totalOutstandingKobo)}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleInspectLoan(loan.id)}
                            >
                              Inspect
                            </Button>
                            {loan.status === 'PENDING_REVIEW' && (
                              <>
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  onClick={() => {
                                    setDecisionNote('');
                                    setDecisionModal({ mode: 'APPROVE', loan });
                                  }}
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  variant="danger"
                                  size="sm"
                                  onClick={() => {
                                    setDecisionNote('');
                                    setDecisionModal({ mode: 'REJECT', loan });
                                  }}
                                >
                                  Reject
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* Admin Key Modal */}
      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        verifyEndpoint="/api/admin/loans/auth/verify"
        title="Credit Underwriting Desk Access"
        subtitle="Finance officer or administrator authorization required to review credit applications."
      />

      {/* Approve / Reject Underwriting Modal */}
      <Modal
        isOpen={Boolean(decisionModal)}
        onClose={() => setDecisionModal(null)}
        title={
          decisionModal?.mode === 'APPROVE'
            ? `Approve & Disburse ${decisionModal.loan.reference}`
            : `Decline Application ${decisionModal?.loan.reference || ''}`
        }
      >
        {decisionModal && (
          <form onSubmit={handleDecisionSubmit} className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Borrower</span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {decisionModal.loan.borrowerName || decisionModal.loan.userId}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Principal / Origination Fee</span>
                <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                  {formatKoboToNgn(decisionModal.loan.principalKobo)} /{' '}
                  {formatKoboToNgn(decisionModal.loan.originationFeeKobo)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Net Credit to Borrower Wallet</span>
                <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {formatKoboToNgn(decisionModal.loan.netDisbursedKobo)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">Income · DTI · Savings Cushion</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                  {formatKoboToNgn(decisionModal.loan.monthlyIncomeKobo)} ·{' '}
                  {(decisionModal.loan.debtToIncomeBps / 100).toFixed(1)}% ·{' '}
                  {formatKoboToNgn(decisionModal.loan.savingsBalanceAtApplicationKobo)}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="decision-note"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {decisionModal.mode === 'APPROVE'
                  ? 'Underwriting Approval Note (Optional)'
                  : 'Rejection Reason (Required)'}
              </label>
              <textarea
                id="decision-note"
                rows={3}
                required={decisionModal.mode === 'REJECT'}
                minLength={decisionModal.mode === 'REJECT' ? 5 : undefined}
                maxLength={300}
                value={decisionNote}
                onChange={(e) => setDecisionNote(e.target.value)}
                placeholder={
                  decisionModal.mode === 'APPROVE'
                    ? 'Verified KYC tier, affordability ratio, and wallet readiness.'
                    : 'Explain clearly why this application is declined (e.g. income verification incomplete).'
                }
                className="w-full px-3.5 py-2.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDecisionModal(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant={decisionModal.mode === 'REJECT' ? 'danger' : 'primary'}
                size="sm"
                isLoading={isSubmittingDecision}
              >
                {decisionModal.mode === 'APPROVE'
                  ? 'Confirm Approval & Disburse'
                  : 'Confirm Rejection'}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Loan Dossier & Schedule Inspection Modal */}
      <Modal
        isOpen={Boolean(inspectedLoan)}
        onClose={() => setInspectedLoan(null)}
        title={inspectedLoan ? `Credit Dossier · ${inspectedLoan.reference}` : 'Credit Dossier'}
      >
        {inspectedLoan && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Borrower</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {inspectedLoan.borrowerName || inspectedLoan.userId}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">Status</span>
                <span className={`font-bold ${loanStatusColorClass(inspectedLoan.status)}`}>
                  {formatLoanStatusLabel(inspectedLoan.status)}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">
                  Employment · Monthly Income
                </span>
                <span className="font-semibold text-slate-900 dark:text-white">
                  {formatEmploymentLabel(inspectedLoan.employmentStatus)} ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatKoboToNgn(inspectedLoan.monthlyIncomeKobo)}
                  </span>
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400 block">
                  Savings Cushion at Application
                </span>
                <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatKoboToNgn(inspectedLoan.savingsBalanceAtApplicationKobo)}
                </span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 dark:text-slate-400 block">Stated Purpose</span>
                <span className="text-slate-800 dark:text-slate-200">{inspectedLoan.purpose}</span>
              </div>
              {inspectedLoan.disbursementTransactionId && (
                <div className="sm:col-span-2">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Disbursement Journal ID
                  </span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                    {inspectedLoan.disbursementTransactionId}
                  </span>
                </div>
              )}
            </div>

            {inspectedLoan.installments && inspectedLoan.installments.length > 0 && (
              <div className="overflow-x-auto">
                <h4 className="font-display font-bold text-[#001B40] dark:text-white mb-2">
                  Repayment Schedule
                </h4>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 text-left">#</th>
                      <th className="py-2 text-left">Due</th>
                      <th className="py-2 text-right">Due Total</th>
                      <th className="py-2 text-right">Paid</th>
                      <th className="py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {inspectedLoan.installments.map((inst) => (
                      <tr key={inst.id}>
                        <td className="py-2">{inst.installmentNumber}</td>
                        <td className="py-2 font-sans">{formatAdminDate(inst.dueDate)}</td>
                        <td className="py-2 text-right">{formatKoboToNgn(inst.totalDueKobo)}</td>
                        <td className="py-2 text-right text-emerald-700 dark:text-emerald-400">
                          {formatKoboToNgn(inst.principalPaidKobo + inst.interestPaidKobo)}
                        </td>
                        <td className="py-2 text-right font-sans font-semibold">{inst.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </Modal>
    </AdminShell>
  );
};
