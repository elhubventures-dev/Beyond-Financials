/**
 * Beyond Financials - Compliance Officer Wealth & Digital Assets Review Queue Panel (Phase 11)
 * Embedded inside /admin/kyc and directly routable via /admin/wealth.
 *
 * Includes standardized KPI grid, responsive mobile cards + desktop table,
 * full light/dark parity, and ConfirmDialog safeguards on compliance decisions.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../ui/Button';
import { KpiGrid, StatCard } from '../ui/StatCard';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import {
  AdminWealthQueue,
  WealthProgramEnrollment,
  WealthReviewDecision,
  formatEnrollmentStatusLabel,
  formatVolumeBandLabel,
} from '../../types/wealth';
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Clock,
  Flag,
  Layers,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/apiSession';

interface AdminWealthReviewPanelProps {
  buildAuthHeaders: () => Record<string, string>;
  onPendingCountChange?: (count: number) => void;
}

function statusTextClass(status: WealthProgramEnrollment['status']): string {
  switch (status) {
    case 'APPROVED_PRE_ACCESS':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'PENDING_COMPLIANCE':
      return 'text-amber-700 dark:text-amber-400';
    case 'RESUBMISSION_REQUIRED':
      return 'text-amber-700 dark:text-amber-400';
    case 'DECLINED':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export const AdminWealthReviewPanel: React.FC<AdminWealthReviewPanelProps> = ({
  buildAuthHeaders,
  onPendingCountChange,
}) => {
  const [queue, setQueue] = useState<AdminWealthQueue | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [programFilter, setProgramFilter] = useState('ALL');
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [selected, setSelected] = useState<WealthProgramEnrollment | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [pendingDecision, setPendingDecision] = useState<WealthReviewDecision | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadQueue = useCallback(async () => {
    setIsLoading(true);
    setNotice(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (programFilter !== 'ALL') params.set('programCode', programFilter);

      const res = await apiFetch(`/api/admin/wealth/enrollments?${params.toString()}`, {
        headers: buildAuthHeaders(),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load wealth compliance queue.');
      }
      const nextQueue = payload.data as AdminWealthQueue;
      setQueue(nextQueue);
      if (onPendingCountChange && nextQueue?.summary) {
        onPendingCountChange(nextQueue.summary.pendingCompliance);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load wealth compliance queue.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [buildAuthHeaders, statusFilter, programFilter, onPendingCountChange]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const requestDecision = (decision: WealthReviewDecision) => {
    if (!selected) return;
    if (
      (decision === 'REQUEST_RESUBMISSION' || decision === 'DECLINE') &&
      reviewNotes.trim().length < 5
    ) {
      setNotice({
        type: 'error',
        text: 'Please provide clear compliance reviewer notes (at least 5 characters) before requesting resubmission or declining.',
      });
      return;
    }
    setNotice(null);
    setPendingDecision(decision);
  };

  const confirmDecision = async () => {
    if (!selected || !pendingDecision) return;
    setIsSubmitting(true);
    setNotice(null);
    try {
      const res = await apiFetch(
        `/api/admin/wealth/enrollments/${encodeURIComponent(selected.id)}/review`,
        {
          method: 'POST',
          headers: buildAuthHeaders(),
          body: JSON.stringify({
            decision: pendingDecision,
            notes: reviewNotes.trim() || undefined,
          }),
        }
      );
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to record compliance decision.');
      }
      setNotice({
        type: 'success',
        text: payload.message || 'Compliance review decision recorded.',
      });
      setPendingDecision(null);
      setSelected(null);
      setReviewNotes('');
      await loadQueue();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to record compliance decision.',
      });
      setPendingDecision(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const decisionMeta: Record<
    WealthReviewDecision,
    { title: string; confirmLabel: string; variant: 'primary' | 'danger' | 'accent'; body: string }
  > = {
    APPROVE_PRE_ACCESS: {
      title: 'Confirm Pre-Access Approval',
      confirmLabel: 'Approve Pre-Access',
      variant: 'primary',
      body: 'This will mark the customer as cleared for regulated wealth pre-access once the program enters active rollout.',
    },
    REQUEST_RESUBMISSION: {
      title: 'Request Customer Resubmission',
      confirmLabel: 'Send Resubmission Request',
      variant: 'accent',
      body: 'The customer will be prompted to update their suitability declarations or supporting disclosures using your reviewer notes.',
    },
    DECLINE: {
      title: 'Confirm Application Decline',
      confirmLabel: 'Decline Application',
      variant: 'danger',
      body: 'This records a formal compliance decline with your audit notes. The customer will be notified of the decision.',
    },
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          role="status"
          className={`px-4 py-3 rounded-2xl border text-xs flex items-start justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
          }`}
        >
          <span className="flex items-start gap-2.5">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            )}
            <span className="font-medium">{notice.text}</span>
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

      {/* Standardized 4-Column KPI Grid */}
      {queue && (
        <KpiGrid columns={4} label="Wealth pre-access compliance metrics">
          <StatCard
            label="Pending Compliance"
            value={queue.summary.pendingCompliance}
            subtext="Awaiting suitability & KYC sign-off"
            tone={queue.summary.pendingCompliance > 0 ? 'warning' : 'default'}
            icon={<Clock />}
            isActive={statusFilter === 'PENDING_COMPLIANCE'}
            onClick={() =>
              setStatusFilter((s) => (s === 'PENDING_COMPLIANCE' ? 'ALL' : 'PENDING_COMPLIANCE'))
            }
          />
          <StatCard
            label="Cleared Pre-Access"
            value={queue.summary.approvedPreAccess}
            subtext="Approved for regulated rollout"
            tone="success"
            icon={<ShieldCheck />}
            isActive={statusFilter === 'APPROVED_PRE_ACCESS'}
            onClick={() =>
              setStatusFilter((s) => (s === 'APPROVED_PRE_ACCESS' ? 'ALL' : 'APPROVED_PRE_ACCESS'))
            }
          />
          <StatCard
            label="PEP Flagged / EDD"
            value={queue.summary.pepFlagged}
            subtext={`${queue.summary.resubmissionRequired} awaiting resubmission`}
            tone={queue.summary.pepFlagged > 0 ? 'danger' : 'default'}
            icon={<Flag />}
          />
          <StatCard
            label="Total Applications"
            value={queue.summary.total}
            subtext="All regulated wealth tracks"
            tone="default"
            icon={<Layers />}
            isActive={statusFilter === 'ALL'}
            onClick={() => setStatusFilter('ALL')}
          />
        </KpiGrid>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#0C172B] p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <select
            aria-label="Filter wealth enrollments by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING_COMPLIANCE">Pending Compliance</option>
            <option value="APPROVED_PRE_ACCESS">Cleared Pre-Access</option>
            <option value="RESUBMISSION_REQUIRED">Resubmission Required</option>
            <option value="DECLINED">Declined</option>
          </select>

          <select
            aria-label="Filter wealth enrollments by program"
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
          >
            <option value="ALL">All Wealth Programs</option>
            <option value="MULTI_CURRENCY_FX">Multi-Currency FX Treasury</option>
            <option value="GLOBAL_MARKETS">Global Capital Markets</option>
            <option value="DIGITAL_ASSETS">Regulated Digital Assets (Tier 3)</option>
          </select>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={loadQueue}
          isLoading={isLoading}
          leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />}
        >
          Refresh Queue
        </Button>
      </div>

      {/* Desktop Table (md+) */}
      <div className="hidden md:block bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                <th className="py-3 px-5">Customer &amp; Reference</th>
                <th className="py-3 px-4">Program</th>
                <th className="py-3 px-4">KYC &amp; Suitability</th>
                <th className="py-3 px-4">Volume / Currency</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {!queue || queue.enrollments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-6 text-center text-slate-500 dark:text-slate-400">
                    No compliance-gated wealth applications match the current filter.
                  </td>
                </tr>
              ) : (
                queue.enrollments.map((item) => (
                  <tr
                    key={item.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#001B40] dark:text-white">
                        {item.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {item.reference} · {item.customerEmail}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {item.programName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Disclosure {item.disclosureVersion}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {(item.currentKycTier || item.kycTierAtSubmission).replace('_', ' ')}
                        {item.pepDeclaration ? ' · PEP Flagged' : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {item.suitabilityRiskLabel || 'Suitability recorded'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 dark:text-slate-300">
                      <div>{formatVolumeBandLabel(item.intendedMonthlyVolumeBand)}</div>
                      <div className="font-mono text-[11px]">{item.fundingCurrencyPreference}</div>
                    </td>
                    <td className={`py-3.5 px-4 font-semibold ${statusTextClass(item.status)}`}>
                      {formatEnrollmentStatusLabel(item.status)}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelected(item);
                          setReviewNotes(item.reviewNotes || '');
                        }}
                      >
                        {item.status === 'APPROVED_PRE_ACCESS' ? 'Inspect' : 'Review'}
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Stacked Card List (<md) */}
      <div className="md:hidden space-y-3">
        {!queue || queue.enrollments.length === 0 ? (
          <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No compliance-gated wealth applications match the current filter.
          </div>
        ) : (
          queue.enrollments.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                    {item.customerName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {item.reference}
                  </div>
                </div>
                <span className={`text-xs font-semibold shrink-0 ${statusTextClass(item.status)}`}>
                  {formatEnrollmentStatusLabel(item.status)}
                </span>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  {item.programName}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {(item.currentKycTier || item.kycTierAtSubmission).replace('_', ' ')} ·{' '}
                  {item.suitabilityRiskLabel || 'Suitability recorded'}
                  {item.pepDeclaration ? ' · PEP Flagged' : ''}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {formatVolumeBandLabel(item.intendedMonthlyVolumeBand)} ·{' '}
                  <span className="font-mono">{item.fundingCurrencyPreference}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSelected(item);
                    setReviewNotes(item.reviewNotes || '');
                  }}
                >
                  {item.status === 'APPROVED_PRE_ACCESS' ? 'Inspect Application' : 'Review & Decide'}
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Inline Compliance Review Panel */}
      {selected && (
        <section className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="min-w-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                {selected.reference} · {selected.customerName} ({selected.customerEmail})
              </div>
              <h3 className="font-display text-base font-bold text-[#001B40] dark:text-white mt-0.5">
                {selected.programName}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelected(null)}
              aria-label="Close review panel"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 dark:text-slate-300">
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                Customer Objectives
              </div>
              <p className="leading-relaxed">{selected.objectives}</p>
            </div>
            <div className="space-y-1.5">
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Live KYC Tier:{' '}
                </span>
                {(selected.currentKycTier || selected.kycTierAtSubmission).replace('_', ' ')}
              </div>
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Suitability Profile:{' '}
                </span>
                {selected.suitabilityRiskLabel || '—'}
              </div>
              <div>
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  PEP Declaration:{' '}
                </span>
                <span
                  className={
                    selected.pepDeclaration
                      ? 'font-semibold text-rose-700 dark:text-rose-400'
                      : ''
                  }
                >
                  {selected.pepDeclaration ? 'Yes — Enhanced Due Diligence Required' : 'No'}
                </span>
              </div>
            </div>
          </div>

          {selected.status !== 'APPROVED_PRE_ACCESS' && (
            <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label
                  htmlFor="wealth-compliance-notes"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Compliance Reviewer Notes (required for Resubmission or Decline)
                </label>
                <textarea
                  id="wealth-compliance-notes"
                  rows={2}
                  value={reviewNotes}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Enter audit trail rationale or requested supporting clarifications..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => requestDecision('APPROVE_PRE_ACCESS')}
                  leftIcon={<ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
                >
                  Approve Pre-Access
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => requestDecision('REQUEST_RESUBMISSION')}
                >
                  Request Resubmission
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => requestDecision('DECLINE')}
                >
                  Decline Application
                </Button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Confirmation Dialog for Compliance Decisions */}
      <ConfirmDialog
        isOpen={Boolean(pendingDecision && selected)}
        onClose={() => setPendingDecision(null)}
        onConfirm={confirmDecision}
        title={pendingDecision ? decisionMeta[pendingDecision].title : 'Confirm Decision'}
        description={
          selected ? `${selected.reference} · ${selected.customerName} (${selected.programName})` : ''
        }
        confirmLabel={pendingDecision ? decisionMeta[pendingDecision].confirmLabel : 'Confirm'}
        variant={pendingDecision ? decisionMeta[pendingDecision].variant : 'primary'}
        isConfirming={isSubmitting}
      >
        {pendingDecision && selected && (
          <div className="space-y-2.5 text-xs">
            <p>{decisionMeta[pendingDecision].body}</p>
            {reviewNotes.trim() && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <span className="font-semibold text-slate-800 dark:text-slate-200 block mb-0.5">
                  Recorded Audit Notes
                </span>
                <span className="text-slate-600 dark:text-slate-300">{reviewNotes.trim()}</span>
              </div>
            )}
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
};
