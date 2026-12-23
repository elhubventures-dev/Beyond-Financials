/**
 * Beyond Financials - Compliance Officer & Admin KYC + Wealth Review Desk (Phase 11)
 * Routes: /admin/kyc and /admin/wealth
 *
 * Security & Compliance Controls:
 * - Supports RBAC session cookie (COMPLIANCE / ADMIN / SUPER_ADMIN) or in-memory ADMIN_API_KEY
 * - Explicitly distinguishes Submitted vs. Independently Verified identity records in dossier
 * - Audited encrypted document downloads, ConfirmDialog safeguards on all compliance decisions
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { AdminShell } from '../../components/admin/AdminShell';
import { AdminAuthModal } from '../../components/admin/AdminAuthModal';
import { AdminWealthReviewPanel } from '../../components/admin/AdminWealthReviewPanel';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { buildKycVerificationMatrix } from '../../utils/kycViewModel';
import { formatAdminTimestamp } from '../../utils/adminViewModel';
import {
  KycDocumentMetadata,
  KycDossier,
  KycQueueItem,
  KycQueueSummary,
  KycReviewDecision,
  KycStatus,
  KYC_DOCUMENT_LABELS,
  formatKycStatusLabel,
  formatNgnAmount,
  formatTierShort,
} from '../../types/kyc';
import {
  ShieldCheck,
  Search,
  RefreshCw,
  Lock,
  FileText,
  Download,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  X,
  Clock,
  Users,
  Eye,
  Award,
} from 'lucide-react';

interface AdminKycPageProps {
  initialTab?: 'kyc' | 'wealth';
}

function kycStatusTextClass(status: KycStatus): string {
  switch (status) {
    case 'APPROVED':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'PENDING_REVIEW':
      return 'text-amber-700 dark:text-amber-400';
    case 'RESUBMISSION_REQUIRED':
    case 'REJECTED':
      return 'text-rose-700 dark:text-rose-400';
    case 'IN_PROGRESS':
      return 'text-[#0046AD] dark:text-blue-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export const AdminKycPage: React.FC<AdminKycPageProps> = ({ initialTab }) => {
  const { isAuthenticated: hasUserSession, isLoading: authLoading } = useAuth();
  const [adminKey, setAdminKey] = useState<string>('');
  const [isAuthorized, setIsAuthorized] = useState<boolean>(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState<boolean>(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [deskTab, setDeskTab] = useState<'kyc' | 'wealth'>(() => {
    if (initialTab) return initialTab;
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('tab');
      if (param === 'wealth') return 'wealth';
    }
    return 'kyc';
  });

  useEffect(() => {
    if (initialTab) {
      setDeskTab(initialTab);
    }
  }, [initialTab]);

  const [queueItems, setQueueItems] = useState<KycQueueItem[]>([]);
  const [summary, setSummary] = useState<KycQueueSummary | null>(null);
  const [wealthPendingCount, setWealthPendingCount] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [tierFilter, setTierFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Dossier inspection drawer
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [dossier, setDossier] = useState<KycDossier | null>(null);
  const [isLoadingDossier, setIsLoadingDossier] = useState<boolean>(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  // Review action state
  const [reviewReason, setReviewReason] = useState<string>('');
  const [reviewNotes, setReviewNotes] = useState<string>('');
  const [pendingDecision, setPendingDecision] = useState<KycReviewDecision | null>(null);
  const [isSubmittingDecision, setIsSubmittingDecision] = useState<boolean>(false);
  const [drawerNotice, setDrawerNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const buildAuthHeaders = useCallback(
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

  const fetchQueue = useCallback(
    async (overrideKey?: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (tierFilter !== 'ALL') params.set('tier', tierFilter);
        if (searchQuery.trim()) params.set('q', searchQuery.trim());

        const res = await apiFetch(`/api/admin/kyc/queue?${params.toString()}`, {
          headers: buildAuthHeaders(overrideKey),
        });
        const payload = await res.json();

        if (res.status === 401 || res.status === 503) {
          setIsAuthorized(false);
          setIsAuthModalOpen(true);
          return;
        }

        if (!res.ok || !payload.success) {
          throw new Error(payload.message || 'Failed to load KYC review queue.');
        }

        setQueueItems(payload.data.items || []);
        setSummary(payload.data.summary || null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load KYC review queue.');
      } finally {
        setIsLoading(false);
      }
    },
    [statusFilter, tierFilter, searchQuery, buildAuthHeaders]
  );

  useEffect(() => {
    if (authLoading) return;
    const checkInitialAccess = async () => {
      setIsCheckingAuth(true);
      setAuthNotice(null);
      try {
        if (hasUserSession) {
          const res = await apiFetch('/api/admin/kyc/auth/verify', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          });
          const payload = await res.json().catch(() => ({}));
          if (res.ok && payload.success && payload.data?.authenticated) {
            setIsAuthorized(true);
            setIsAuthModalOpen(false);
            setIsCheckingAuth(false);
            return;
          }
          if (typeof payload?.message === 'string' && payload.message.trim()) {
            setAuthNotice(payload.message.trim());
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
    checkInitialAccess();
  }, [authLoading, hasUserSession]);

  useEffect(() => {
    if (isAuthorized) {
      fetchQueue();
    }
  }, [isAuthorized, fetchQueue]);

  // Escape key closes dossier drawer
  useEffect(() => {
    if (!selectedUserId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingDecision) {
        setSelectedUserId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedUserId, pendingDecision]);

  const openDossier = async (userId: string) => {
    setSelectedUserId(userId);
    setDossier(null);
    setReviewReason('');
    setReviewNotes('');
    setDrawerNotice(null);
    setIsLoadingDossier(true);

    try {
      const res = await apiFetch(`/api/admin/kyc/${encodeURIComponent(userId)}`, {
        headers: buildAuthHeaders(),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load customer KYC dossier.');
      }
      setDossier(payload.data);
    } catch (err) {
      setDrawerNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load customer KYC dossier.',
      });
    } finally {
      setIsLoadingDossier(false);
    }
  };

  const handleDownloadDocument = async (userId: string, doc: KycDocumentMetadata) => {
    setDownloadingDocId(doc.id);
    setDrawerNotice(null);
    try {
      const headers = buildAuthHeaders();
      delete headers['Content-Type'];
      const res = await apiFetch(
        `/api/admin/kyc/${encodeURIComponent(userId)}/documents/${encodeURIComponent(doc.id)}`,
        { headers }
      );
      if (!res.ok) {
        const errPayload = await res.json().catch(() => null);
        throw new Error(
          errPayload?.message || 'Failed to decrypt and download KYC document.'
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDrawerNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Download failed.',
      });
    } finally {
      setDownloadingDocId(null);
    }
  };

  const requestDecision = (decision: KycReviewDecision) => {
    if (!selectedUserId) return;
    if (
      (decision === 'REJECT' || decision === 'REQUEST_RESUBMISSION') &&
      reviewReason.trim().length < 5
    ) {
      setDrawerNotice({
        type: 'error',
        text: 'Please provide a clear compliance reason (at least 5 characters) before rejecting or requesting resubmission.',
      });
      return;
    }
    setDrawerNotice(null);
    setPendingDecision(decision);
  };

  const confirmDecision = async () => {
    if (!selectedUserId || !pendingDecision) return;

    setIsSubmittingDecision(true);
    setDrawerNotice(null);
    try {
      const res = await apiFetch(`/api/admin/kyc/${encodeURIComponent(selectedUserId)}/review`, {
        method: 'POST',
        headers: buildAuthHeaders(),
        body: JSON.stringify({
          decision: pendingDecision,
          reason: reviewReason.trim() || undefined,
          notes: reviewNotes.trim() || undefined,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Compliance review action failed.');
      }
      setDossier(payload.data);
      setReviewReason('');
      setReviewNotes('');
      setPendingDecision(null);
      setDrawerNotice({
        type: 'success',
        text: payload.message || 'Compliance decision saved.',
      });
      fetchQueue();
    } catch (err) {
      setDrawerNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Compliance review action failed.',
      });
      setPendingDecision(null);
    } finally {
      setIsSubmittingDecision(false);
    }
  };

  const handleAuthenticated = (key: string) => {
    setAdminKey(key);
    setIsAuthorized(true);
    fetchQueue(key);
  };

  const verificationMatrix = useMemo(
    () => (dossier ? buildKycVerificationMatrix(dossier) : []),
    [dossier]
  );

  const decisionDialogConfig: Record<
    KycReviewDecision,
    { title: string; confirmLabel: string; variant: 'primary' | 'danger' | 'accent'; note: string }
  > = {
    APPROVE_TIER_1: {
      title: 'Confirm Tier 1 Approval',
      confirmLabel: 'Approve Tier 1',
      variant: 'primary',
      note: 'Grants Tier 1 basic wallet limits and records your compliance approval in the immutable audit log.',
    },
    APPROVE_TIER_2: {
      title: 'Confirm Tier 2 Verification',
      confirmLabel: 'Approve Tier 2',
      variant: 'primary',
      note: 'Upgrades the customer to Tier 2 verified status and unlocks elevated daily transfer and wallet limits.',
    },
    APPROVE_TIER_3: {
      title: 'Confirm Tier 3 Enhanced KYC',
      confirmLabel: 'Approve Tier 3',
      variant: 'primary',
      note: 'Upgrades the customer to Tier 3 enhanced verification with maximum wallet ceilings and regulated wealth eligibility.',
    },
    REQUEST_RESUBMISSION: {
      title: 'Request KYC Resubmission',
      confirmLabel: 'Request Resubmission',
      variant: 'accent',
      note: 'Notifies the customer with your stated compliance reason so they can upload corrected documents or details.',
    },
    REJECT: {
      title: 'Confirm KYC Dossier Rejection',
      confirmLabel: 'Reject Dossier',
      variant: 'danger',
      note: 'Records a formal KYC rejection with your reason. Existing verified tier limits remain in effect.',
    },
  };

  return (
    <AdminShell
      activeDesk={deskTab === 'wealth' ? 'wealth' : 'kyc'}
      title={
        deskTab === 'wealth'
          ? 'Wealth & Digital Assets Pre-Access'
          : 'Customer KYC & Identity Compliance'
      }
      subtitle={
        deskTab === 'wealth'
          ? 'Inspect customer suitability classifications, PEP declarations, and regulated wealth pre-access applications.'
          : 'Review CBN-aligned Tier 0–3 dossiers, distinguish submitted vs. verified evidence, and record audited compliance decisions.'
      }
      breadcrumbs={[
        { label: 'Admin', to: '/admin' },
        { label: deskTab === 'wealth' ? 'Wealth Pre-Access' : 'KYC & Identity' },
      ]}
      hasAdminKey={Boolean(adminKey)}
      onOpenAuth={() => setIsAuthModalOpen(true)}
      onRefresh={deskTab === 'kyc' ? () => fetchQueue() : undefined}
      isRefreshing={isLoading}
      badges={{
        pendingKyc: summary?.pendingReview ?? null,
        pendingWealth: wealthPendingCount,
      }}
      returnLink={{ to: '/app', label: 'Customer Portal' }}
    >
      {isCheckingAuth ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verifying compliance officer authorization...
          </p>
        </div>
      ) : !isAuthorized ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4 max-w-lg mx-auto my-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
            Compliance Authorization Required
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Sign in with an authorized Compliance Officer, Administrator, or Super Admin staff account to inspect customer KYC dossiers and wealth pre-access queues.
          </p>
          {authNotice && (
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-xl px-3.5 py-2.5">
              {authNotice}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/login"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0046AD] hover:bg-[#00368A] text-xs font-bold text-white inline-flex items-center transition-colors"
            >
              Sign In with Staff Account
            </Link>
            <Button variant="secondary" size="md" onClick={() => setIsAuthModalOpen(true)}>
              Access Options
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Segmented Desk Switcher */}
          <div
            role="tablist"
            aria-label="Compliance desk mode"
            className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl w-fit"
          >
            <button
              type="button"
              role="tab"
              aria-selected={deskTab === 'kyc'}
              onClick={() => setDeskTab('kyc')}
              className={`min-h-[38px] px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                deskTab === 'kyc'
                  ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Tiered KYC Dossiers
              {summary ? ` (${summary.pendingReview} pending)` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={deskTab === 'wealth'}
              onClick={() => setDeskTab('wealth')}
              className={`min-h-[38px] px-4 py-2 text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                deskTab === 'wealth'
                  ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Wealth &amp; Digital Assets Queue
            </button>
          </div>

          {deskTab === 'wealth' ? (
            <AdminWealthReviewPanel
              buildAuthHeaders={buildAuthHeaders}
              onPendingCountChange={setWealthPendingCount}
            />
          ) : (
            <div className="space-y-6">
              {/* Standardized 4-Column KPI Grid */}
              {summary && (
                <KpiGrid columns={4} label="KYC compliance metrics">
                  <StatCard
                    label="Pending Review"
                    value={summary.pendingReview}
                    subtext="Dossiers awaiting officer decision"
                    tone={summary.pendingReview > 0 ? 'warning' : 'default'}
                    icon={<Clock />}
                    isActive={statusFilter === 'PENDING_REVIEW'}
                    onClick={() =>
                      setStatusFilter((s) => (s === 'PENDING_REVIEW' ? 'ALL' : 'PENDING_REVIEW'))
                    }
                  />
                  <StatCard
                    label="Total Customer Profiles"
                    value={summary.total}
                    subtext={`Tier 0: ${summary.byTier.TIER_0} · Tier 1: ${summary.byTier.TIER_1}`}
                    tone="default"
                    icon={<Users />}
                    isActive={statusFilter === 'ALL' && tierFilter === 'ALL'}
                    onClick={() => {
                      setStatusFilter('ALL');
                      setTierFilter('ALL');
                    }}
                  />
                  <StatCard
                    label="Tier 2 Verified"
                    value={summary.byTier.TIER_2}
                    subtext="BVN/NIN & Government ID verified"
                    tone="success"
                    icon={<ShieldCheck />}
                    isActive={tierFilter === 'TIER_2'}
                    onClick={() => setTierFilter((t) => (t === 'TIER_2' ? 'ALL' : 'TIER_2'))}
                  />
                  <StatCard
                    label="Tier 3 Enhanced"
                    value={summary.byTier.TIER_3}
                    subtext="Address verified · Full wealth eligibility"
                    tone="default"
                    icon={<Award />}
                    isActive={tierFilter === 'TIER_3'}
                    onClick={() => setTierFilter((t) => (t === 'TIER_3' ? 'ALL' : 'TIER_3'))}
                  />
                </KpiGrid>
              )}

              {/* Filters Toolbar */}
              <div className="bg-white dark:bg-[#0C172B] p-4 rounded-2xl border border-slate-200/90 dark:border-slate-800 flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by customer name, email, or user ID..."
                    className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD]"
                  />
                </div>
                <select
                  aria-label="Filter by KYC status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PENDING_REVIEW">Pending Review</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="APPROVED">Verified / Approved</option>
                  <option value="RESUBMISSION_REQUIRED">Resubmission Required</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="NOT_STARTED">Not Started</option>
                </select>
                <select
                  aria-label="Filter by KYC tier"
                  value={tierFilter}
                  onChange={(e) => setTierFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <option value="ALL">All Tiers</option>
                  <option value="TIER_0">Tier 0</option>
                  <option value="TIER_1">Tier 1</option>
                  <option value="TIER_2">Tier 2</option>
                  <option value="TIER_3">Tier 3</option>
                </select>
              </div>

              {error && (
                <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-900 dark:text-rose-200 flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* Desktop Queue Table (md+) */}
              <div className="hidden md:block bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50/80 dark:bg-slate-900/50 border-b border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Current &rarr; Target</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Masked Identifiers</th>
                        <th className="py-3 px-4 text-right">Docs</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {queueItems.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-slate-500 dark:text-slate-400">
                            No KYC profiles match the current filters.
                          </td>
                        </tr>
                      ) : (
                        queueItems.map((item) => (
                          <tr
                            key={item.userId}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                          >
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-[#001B40] dark:text-white">
                                {item.firstName} {item.lastName}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {item.email}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                              {formatTierShort(item.currentTier)} &rarr; {formatTierShort(item.targetTier)}
                            </td>
                            <td className={`py-3.5 px-4 font-semibold ${kycStatusTextClass(item.status)}`}>
                              {formatKycStatusLabel(item.status)}
                            </td>
                            <td className="py-3.5 px-4 font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                              <div>BVN: {item.bvnMasked || '—'}</div>
                              <div>NIN: {item.ninMasked || '—'}</div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                              {item.documentCount}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openDossier(item.userId)}
                                leftIcon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                              >
                                Inspect
                              </Button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Stacked Queue Cards (<md) */}
              <div className="md:hidden space-y-3">
                {queueItems.length === 0 ? (
                  <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    No KYC profiles match the current filters.
                  </div>
                ) : (
                  queueItems.map((item) => (
                    <div
                      key={item.userId}
                      className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                            {item.firstName} {item.lastName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {item.email}
                          </div>
                        </div>
                        <span className={`text-xs font-semibold shrink-0 ${kycStatusTextClass(item.status)}`}>
                          {formatKycStatusLabel(item.status)}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                        <div>
                          <span className="text-slate-400 block">Tier Path</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {formatTierShort(item.currentTier)} &rarr; {formatTierShort(item.targetTier)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-slate-400 block">Documents</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                            {item.documentCount} uploaded
                          </span>
                        </div>
                        <div className="col-span-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          BVN: {item.bvnMasked || '—'} · NIN: {item.ninMasked || '—'}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDossier(item.userId)}
                          leftIcon={<Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                        >
                          Inspect Dossier
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Compliance Dossier Inspection Slide-Over Drawer */}
      {selectedUserId && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Customer KYC compliance dossier"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setSelectedUserId(null)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-2xl bg-white dark:bg-[#0C172B] text-slate-900 dark:text-slate-100 h-full overflow-y-auto shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="sticky top-0 z-10 bg-[#001B40] text-white px-5 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-white/10">
              <div className="min-w-0">
                <h2 className="font-display text-sm sm:text-base font-bold truncate">
                  Compliance KYC Dossier
                </h2>
                <p className="text-[11px] text-blue-200 font-mono truncate">{selectedUserId}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserId(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center text-blue-200 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="Close Dossier"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6 flex-1">
              {drawerNotice && (
                <div
                  role="status"
                  className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
                    drawerNotice.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
                  }`}
                >
                  {drawerNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{drawerNotice.text}</span>
                </div>
              )}

              {isLoadingDossier || !dossier ? (
                <div className="py-16 text-center space-y-2">
                  <RefreshCw className="w-6 h-6 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Decrypting compliance metadata...
                  </p>
                </div>
              ) : (
                <>
                  {/* Customer Identity Summary */}
                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-[#001B40] dark:text-white">
                          {dossier.user?.firstName} {dossier.user?.lastName}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {dossier.user?.email} · {dossier.user?.phone}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <span className="text-[#0046AD] dark:text-blue-400">
                          {formatTierShort(dossier.profile.currentTier)}
                        </span>
                        <span className="text-slate-400" aria-hidden="true">
                          ·
                        </span>
                        <span className={kycStatusTextClass(dossier.profile.status)}>
                          {formatKycStatusLabel(dossier.profile.status)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-800 text-xs">
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Date of Birth
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {dossier.profile.dateOfBirth || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          BVN (Masked)
                        </span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {dossier.profile.bvnMasked || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          NIN (Masked)
                        </span>
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                          {dossier.profile.ninMasked || '—'}
                        </span>
                      </div>
                      <div className="col-span-2 sm:col-span-3">
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Residential Address
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {[
                            dossier.profile.residentialAddress,
                            dossier.profile.city,
                            dossier.profile.state,
                            dossier.profile.nationality,
                          ]
                            .filter(Boolean)
                            .join(', ') || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Occupation
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {dossier.profile.occupation || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Source of Funds
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {dossier.profile.sourceOfFunds || '—'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                          Current Daily Limit
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                          {formatNgnAmount(dossier.profile.limits.dailyTransactionLimitNgn)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Submitted vs. Independently Verified Evidence Matrix */}
                  <div className="space-y-2.5">
                    <div>
                      <h3 className="text-xs font-bold text-[#001B40] dark:text-white">
                        Submitted vs. Independently Verified Evidence
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Distinguishes customer-submitted information from independently verified checks.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
                      {verificationMatrix.map((row) => (
                        <div
                          key={row.key}
                          className="p-3 bg-white dark:bg-[#0C172B] grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
                        >
                          <div className="sm:col-span-4">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {row.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {row.requiredFor}
                            </div>
                          </div>
                          <div className="sm:col-span-4">
                            <span className="text-[10px] text-slate-400 block">Submitted</span>
                            <span className="text-slate-700 dark:text-slate-200">
                              {row.submittedSummary}
                            </span>
                          </div>
                          <div className="sm:col-span-4">
                            <span className="text-[10px] text-slate-400 block">Verification</span>
                            <span
                              className={`font-semibold ${
                                row.state === 'INDEPENDENTLY_VERIFIED'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : row.state === 'FAILED_OR_REJECTED'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : row.state === 'SUBMITTED_PENDING'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {row.verificationSummary}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Encrypted Documents */}
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-bold text-[#001B40] dark:text-white">
                      Encrypted Documents ({dossier.documents.length})
                    </h3>
                    {dossier.documents.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No documents uploaded.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <FileText className="w-4 h-4 text-[#0046AD] dark:text-blue-400 flex-shrink-0" aria-hidden="true" />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {KYC_DOCUMENT_LABELS[doc.documentType]}
                                </div>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                  {doc.fileName} · {doc.status}
                                </div>
                              </div>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              isLoading={downloadingDocId === doc.id}
                              onClick={() => handleDownloadDocument(selectedUserId, doc)}
                              leftIcon={<Download className="w-3.5 h-3.5" aria-hidden="true" />}
                            >
                              Decrypt &amp; Download
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Compliance Decision Controls */}
                  <div className="p-4 rounded-2xl bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-900/60 space-y-3">
                    <h3 className="text-xs font-bold text-[#001B40] dark:text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                      <span>Compliance Decision Controls</span>
                    </h3>
                    <div className="space-y-2.5">
                      <div>
                        <label
                          htmlFor="kyc-review-reason"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          Customer-Facing Reason (Required for Resubmission / Rejection)
                        </label>
                        <textarea
                          id="kyc-review-reason"
                          rows={2}
                          value={reviewReason}
                          onChange={(e) => setReviewReason(e.target.value)}
                          placeholder="e.g., Uploaded utility bill is older than 3 months or text is blurred."
                          className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="kyc-review-notes"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1"
                        >
                          Internal Compliance Notes (Audit Only)
                        </label>
                        <input
                          id="kyc-review-notes"
                          type="text"
                          value={reviewNotes}
                          onChange={(e) => setReviewNotes(e.target.value)}
                          placeholder="Optional internal audit note..."
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!dossier.checklist.canSubmitTier2 || isSubmittingDecision}
                        onClick={() => requestDecision('APPROVE_TIER_2')}
                        leftIcon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                      >
                        Approve Tier 2
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!dossier.checklist.canSubmitTier3 || isSubmittingDecision}
                        onClick={() => requestDecision('APPROVE_TIER_3')}
                        leftIcon={<CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />}
                        className="bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                      >
                        Approve Tier 3
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSubmittingDecision}
                        onClick={() => requestDecision('REQUEST_RESUBMISSION')}
                      >
                        Request Resubmission
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={isSubmittingDecision}
                        onClick={() => requestDecision('REJECT')}
                        leftIcon={<XCircle className="w-3.5 h-3.5" aria-hidden="true" />}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>

                  {/* Compliance Audit Trail */}
                  {dossier.auditTrail && dossier.auditTrail.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-bold text-[#001B40] dark:text-white">
                        Compliance Audit Trail
                      </h3>
                      <div className="space-y-1.5">
                        {dossier.auditTrail.slice(0, 15).map((entry) => (
                          <div
                            key={entry.id}
                            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-white">
                                {entry.action}
                              </span>
                              {entry.reason && (
                                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                                  {entry.reason}
                                </p>
                              )}
                              <div className="text-slate-500 dark:text-slate-400 font-mono text-[11px] mt-0.5">
                                Actor: {entry.actor}
                              </div>
                            </div>
                            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums text-[11px] whitespace-nowrap shrink-0">
                              {formatAdminTimestamp(entry.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for KYC Compliance Decisions */}
      <ConfirmDialog
        isOpen={Boolean(pendingDecision)}
        onClose={() => setPendingDecision(null)}
        onConfirm={confirmDecision}
        title={pendingDecision ? decisionDialogConfig[pendingDecision].title : 'Confirm Decision'}
        description={
          dossier?.user
            ? `${dossier.user.firstName} ${dossier.user.lastName} (${dossier.user.email})`
            : selectedUserId || ''
        }
        confirmLabel={pendingDecision ? decisionDialogConfig[pendingDecision].confirmLabel : 'Confirm'}
        variant={pendingDecision ? decisionDialogConfig[pendingDecision].variant : 'primary'}
        isConfirming={isSubmittingDecision}
      >
        {pendingDecision && (
          <div className="space-y-2.5 text-xs">
            <p>{decisionDialogConfig[pendingDecision].note}</p>
            {reviewReason.trim() && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
                <span className="font-semibold text-slate-800 dark:text-slate-200 block mb-0.5">
                  Customer-Facing Reason
                </span>
                <span className="text-slate-600 dark:text-slate-300">{reviewReason.trim()}</span>
              </div>
            )}
          </div>
        )}
      </ConfirmDialog>

      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        verifyEndpoint="/api/admin/kyc/auth/verify"
        title="KYC Compliance Desk Access"
        subtitle="Compliance officer or administrator authorization required to review customer KYC dossiers."
        requiredRolesHint="a COMPLIANCE, ADMIN, or SUPER_ADMIN staff account"
        initialNotice={authNotice}
      />
    </AdminShell>
  );
};
