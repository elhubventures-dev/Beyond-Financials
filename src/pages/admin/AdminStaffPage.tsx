/**
 * Beyond Financials - Staff & Access Governance Console
 * Route: /admin/staff
 *
 * Security & Governance Guarantees:
 * - Strictly requires an authenticated, active STAFF session holding SUPER_ADMIN
 *   (full management) or ADMIN (read-only visibility).
 * - Never exposes ADMIN_API_KEY break-glass access (permanently disallowed by backend).
 * - All staff mutations enforce the 5-minute session-bound step-up password confirmation
 *   window via StepUpReauthModal and live countdown indicator.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { AdminShell } from '../../components/admin/AdminShell';
import { KpiGrid, StatCard } from '../../components/ui/StatCard';
import { Button } from '../../components/ui/Button';
import { StepUpReauthModal } from '../../components/admin/staff/StepUpReauthModal';
import { InviteStaffModal } from '../../components/admin/staff/InviteStaffModal';
import { StaffDetailDrawer } from '../../components/admin/staff/StaffDetailDrawer';
import {
  PublicStaffInvitation,
  StaffDirectorySummary,
  StaffInvitationStatus,
  StaffMemberSummary,
  StaffRoleDefinition,
  UserRole,
  UserStatus,
} from '../../types/auth';
import { formatAdminTimestamp } from '../../utils/adminViewModel';
import {
  ALL_STAFF_ROLE_FILTERS,
  computeStepUpStatus,
  filterStaffInvitations,
  filterStaffMembers,
  formatPermissionLabel,
  formatStaffRoleLabel,
  getInvitationStatusMeta,
  getStaffRoleDescription,
  getStaffStatusMeta,
  resolveStaffWorkspaceCapabilities,
} from '../../utils/staffManagementViewModel';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';

type StaffWorkspaceTab = 'directory' | 'invitations' | 'roles';

interface PendingStepUpTask {
  actionLabel: string;
  resumeAction: () => Promise<void>;
}

export const AdminStaffPage: React.FC = () => {
  const { user, session, isLoading: authLoading } = useAuth();

  const capabilities = useMemo(() => resolveStaffWorkspaceCapabilities(user), [user]);

  const [activeTab, setActiveTab] = useState<StaffWorkspaceTab>('directory');
  const [staffList, setStaffList] = useState<StaffMemberSummary[]>([]);
  const [summary, setSummary] = useState<StaffDirectorySummary | null>(null);
  const [invitations, setInvitations] = useState<PublicStaffInvitation[]>([]);
  const [roleDefinitions, setRoleDefinitions] = useState<StaffRoleDefinition[]>([]);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<UserStatus | 'ALL'>('ALL');
  const [invitationStatusFilter, setInvitationStatusFilter] = useState<
    StaffInvitationStatus | 'ALL'
  >('ALL');

  // Modals & Inspector
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [pendingStepUp, setPendingStepUp] = useState<PendingStepUpTask | null>(null);
  const [isStepUpModalOpen, setIsStepUpModalOpen] = useState(false);
  const [busyInvitationId, setBusyInvitationId] = useState<string | null>(null);

  // Live 1-second timer for the 5-minute step-up re-authentication window
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const stepUpStatus = useMemo(
    () => computeStepUpStatus(session?.lastReauthAt, nowMs),
    [session?.lastReauthAt, nowMs]
  );

  useEffect(() => {
    if (!session?.lastReauthAt) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session?.lastReauthAt]);

  const pendingTaskRef = useRef<PendingStepUpTask | null>(null);
  useEffect(() => {
    pendingTaskRef.current = pendingStepUp;
  }, [pendingStepUp]);

  const loadStaffWorkspace = useCallback(async () => {
    if (!capabilities.canViewStaff) return;
    setIsLoadingData(true);
    setLoadError(null);

    try {
      const [staffRes, invRes, rolesRes] = await Promise.all([
        apiFetch('/api/admin/staff'),
        apiFetch('/api/admin/staff/invitations'),
        apiFetch('/api/admin/staff/roles'),
      ]);

      const [staffPayload, invPayload, rolesPayload] = await Promise.all([
        staffRes.json(),
        invRes.json(),
        rolesRes.json(),
      ]);

      if (!staffRes.ok || !staffPayload?.success) {
        setLoadError(
          staffPayload?.error?.message ||
            staffPayload?.message ||
            'Unable to load staff directory.'
        );
        return;
      }

      setStaffList(Array.isArray(staffPayload.data?.staff) ? staffPayload.data.staff : []);
      setSummary(staffPayload.data?.summary || null);
      setInvitations(
        invRes.ok && invPayload?.success && Array.isArray(invPayload.data?.invitations)
          ? invPayload.data.invitations
          : []
      );
      setRoleDefinitions(
        rolesRes.ok && rolesPayload?.success && Array.isArray(rolesPayload.data?.roles)
          ? rolesPayload.data.roles
          : []
      );
      setLastSyncedAt(new Date().toISOString());
    } catch {
      setLoadError('Network error loading staff governance data.');
    } finally {
      setIsLoadingData(false);
    }
  }, [capabilities.canViewStaff]);

  useEffect(() => {
    if (authLoading) return;
    if (capabilities.canViewStaff) {
      void loadStaffWorkspace();
    }
  }, [authLoading, capabilities.canViewStaff, loadStaffWorkspace]);

  const requestStepUp = useCallback((actionLabel: string, resumeAction: () => Promise<void>) => {
    setPendingStepUp({ actionLabel, resumeAction });
    setIsStepUpModalOpen(true);
  }, []);

  const openManualStepUp = () => {
    setPendingStepUp(null);
    setIsStepUpModalOpen(true);
  };

  const handleStepUpConfirmed = useCallback(() => {
    setIsStepUpModalOpen(false);
    setNowMs(Date.now());
    const task = pendingTaskRef.current;
    setPendingStepUp(null);
    if (task) {
      void task.resumeAction();
    } else {
      setBannerMessage({
        tone: 'success',
        text: 'Password confirmed. Sensitive staff actions are unlocked on this session for 5 minutes.',
      });
    }
  }, []);

  const handleResendInvitation = async (inv: PublicStaffInvitation) => {
    const execute = async () => {
      setBusyInvitationId(inv.id);
      setBannerMessage(null);
      try {
        const res = await apiFetch(
          `/api/admin/staff/invitations/${encodeURIComponent(inv.id)}/resend`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }
        );
        const payload = await res.json();
        if (res.status === 403 && payload?.error?.code === 'REAUTH_REQUIRED') {
          setBusyInvitationId(null);
          requestStepUp(`resend invitation to ${inv.email}`, execute);
          return;
        }
        if (!res.ok || !payload?.success) {
          setBannerMessage({
            tone: 'error',
            text: payload?.error?.message || payload?.message || 'Unable to resend invitation.',
          });
          return;
        }
        setBannerMessage({
          tone: 'success',
          text: `Invitation token rotated and re-issued for ${inv.email}.`,
        });
        await loadStaffWorkspace();
      } catch {
        setBannerMessage({
          tone: 'error',
          text: 'Network error resending invitation.',
        });
      } finally {
        setBusyInvitationId(null);
      }
    };

    if (!stepUpStatus.isFresh) {
      requestStepUp(`resend invitation to ${inv.email}`, execute);
      return;
    }
    await execute();
  };

  const handleRevokeInvitation = async (inv: PublicStaffInvitation) => {
    const execute = async () => {
      setBusyInvitationId(inv.id);
      setBannerMessage(null);
      try {
        const res = await apiFetch(
          `/api/admin/staff/invitations/${encodeURIComponent(inv.id)}/revoke`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: 'Revoked via Staff Governance Console' }),
          }
        );
        const payload = await res.json();
        if (res.status === 403 && payload?.error?.code === 'REAUTH_REQUIRED') {
          setBusyInvitationId(null);
          requestStepUp(`revoke invitation for ${inv.email}`, execute);
          return;
        }
        if (!res.ok || !payload?.success) {
          setBannerMessage({
            tone: 'error',
            text: payload?.error?.message || payload?.message || 'Unable to revoke invitation.',
          });
          return;
        }
        setBannerMessage({
          tone: 'success',
          text: `Pending invitation for ${inv.email} has been revoked.`,
        });
        await loadStaffWorkspace();
      } catch {
        setBannerMessage({
          tone: 'error',
          text: 'Network error revoking invitation.',
        });
      } finally {
        setBusyInvitationId(null);
      }
    };

    if (!stepUpStatus.isFresh) {
      requestStepUp(`revoke invitation for ${inv.email}`, execute);
      return;
    }
    await execute();
  };

  const filteredStaff = useMemo(
    () =>
      filterStaffMembers(staffList, {
        query: searchQuery,
        role: roleFilter,
        status: statusFilter,
      }),
    [staffList, searchQuery, roleFilter, statusFilter]
  );

  const filteredInvitations = useMemo(
    () => filterStaffInvitations(invitations, invitationStatusFilter),
    [invitations, invitationStatusFilter]
  );

  const activeSuperAdminCount = summary?.superAdmins ?? 0;

  return (
    <AdminShell
      activeDesk="staff"
      title="Staff & Access Governance"
      subtitle={
        lastSyncedAt
          ? `Manage internal staff accounts, role-derived permissions, single-use onboarding invitations, and session security · Synced ${formatAdminTimestamp(lastSyncedAt)}`
          : 'Manage internal staff accounts, role-derived permissions, single-use onboarding invitations, and session security.'
      }
      onRefresh={capabilities.canViewStaff ? () => void loadStaffWorkspace() : undefined}
      refreshLabel="Sync Staff"
      isRefreshing={isLoadingData}
      headerActions={
        capabilities.canManageStaff ? (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openManualStepUp}
              leftIcon={<KeyRound className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />}
            >
              {stepUpStatus.isFresh
                ? `Verified · ${stepUpStatus.remainingFormatted}`
                : 'Verify Password'}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setIsInviteModalOpen(true)}
              leftIcon={<UserPlus className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              Invite Staff
            </Button>
          </div>
        ) : undefined
      }
    >
      {authLoading ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <RefreshCw className="w-6 h-6 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Verifying staff governance session…
          </p>
        </div>
      ) : !capabilities.canViewStaff ? (
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 sm:p-12 text-center space-y-4 max-w-xl mx-auto my-6">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#001B40] dark:text-white">
            Staff Governance Access Restricted
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Staff directory and access administration require an authenticated, active{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">Super Admin</span>{' '}
            or <span className="font-semibold text-slate-800 dark:text-slate-200">Administrator</span>{' '}
            staff session. Break-glass API keys are permanently disabled on staff governance routes.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              to="/login"
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0046AD] text-white text-xs font-bold hover:bg-[#00368A] inline-flex items-center transition-colors"
            >
              Sign In as Staff
            </Link>
            <Link
              to="/admin"
              className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center transition-colors"
            >
              Return to Admin Overview
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Read-only notice for ADMIN role */}
          {capabilities.isReadOnlyAdmin && (
            <div className="px-4 py-3 rounded-xl bg-slate-100/80 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-semibold text-[#001B40] dark:text-white">Read-Only Visibility:</span>{' '}
                  Administrator accounts can inspect the staff directory, invitations, and role matrix. Inviting staff, changing roles, and lifecycle actions require a Super Admin account.
                </span>
              </div>
            </div>
          )}

          {/* Action Feedback Banner */}
          {bannerMessage && (
            <div
              role={bannerMessage.tone === 'error' ? 'alert' : 'status'}
              className={`px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-xs ${
                bannerMessage.tone === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-900/70 text-emerald-900 dark:text-emerald-200'
                  : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-900/70 text-rose-900 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {bannerMessage.tone === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                )}
                <span>{bannerMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="text-xs font-semibold opacity-75 hover:opacity-100 cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loadError && (
            <div
              role="alert"
              className="px-4 py-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                <span>{loadError}</span>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => void loadStaffWorkspace()}>
                Retry
              </Button>
            </div>
          )}

          {/* 4-Column Executive KPI Strip */}
          <KpiGrid columns={4} label="Staff governance overview metrics">
            <StatCard
              label="Total Staff Accounts"
              value={summary ? summary.total : isLoadingData ? '…' : '—'}
              subtext={
                summary
                  ? `${summary.active} active · ${summary.superAdmins} Super Admin${summary.superAdmins === 1 ? '' : 's'}`
                  : 'Staff-only directory (customers excluded)'
              }
              icon={<Users />}
            />

            <StatCard
              label="Pending Invitations"
              value={summary ? summary.pendingInvitations : isLoadingData ? '…' : '—'}
              subtext="Single-use onboarding links awaiting acceptance"
              tone={summary && summary.pendingInvitations > 0 ? 'warning' : 'default'}
              icon={<Mail />}
              onClick={() => setActiveTab('invitations')}
            />

            <StatCard
              label="Restricted Accounts"
              value={
                summary ? summary.suspended + summary.deactivated : isLoadingData ? '…' : '—'
              }
              subtext={
                summary
                  ? `${summary.suspended} suspended · ${summary.deactivated} deactivated`
                  : 'Suspended and permanently deactivated staff'
              }
              icon={<ShieldAlert />}
            />

            <StatCard
              label="Step-Up Verification"
              value={
                capabilities.canManageStaff
                  ? stepUpStatus.isFresh
                    ? stepUpStatus.remainingFormatted
                    : 'Required'
                  : 'Read-Only'
              }
              subtext={
                capabilities.canManageStaff
                  ? stepUpStatus.isFresh
                    ? 'Active 5-minute password confirmation'
                    : 'Confirm password to unlock mutations'
                  : 'Super Admin required for mutations'
              }
              tone={
                capabilities.canManageStaff
                  ? stepUpStatus.isFresh
                    ? 'success'
                    : 'warning'
                  : 'default'
              }
              icon={<Clock />}
              onClick={capabilities.canManageStaff ? openManualStepUp : undefined}
            />
          </KpiGrid>

          {/* Workspace Navigation Tabs & Toolbar */}
          <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Staff governance sections"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start"
              >
                {(
                  [
                    { id: 'directory', label: `Staff Directory (${staffList.length})` },
                    { id: 'invitations', label: `Invitations (${invitations.length})` },
                    { id: 'roles', label: 'Role Matrix' },
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeTab === 'directory' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:flex-initial sm:w-60">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name or work email"
                      aria-label="Search staff directory"
                      className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD]"
                    />
                  </div>

                  <select
                    aria-label="Filter by staff role"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value as UserRole | 'ALL')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30"
                  >
                    <option value="ALL">All Roles</option>
                    {ALL_STAFF_ROLE_FILTERS.map((role) => (
                      <option key={role} value={role}>
                        {formatStaffRoleLabel(role)}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by account status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as UserStatus | 'ALL')}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value={UserStatus.ACTIVE}>Active</option>
                    <option value={UserStatus.SUSPENDED}>Suspended</option>
                    <option value={UserStatus.DEACTIVATED}>Deactivated</option>
                  </select>
                </div>
              )}

              {activeTab === 'invitations' && (
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <select
                    aria-label="Filter invitations by status"
                    value={invitationStatusFilter}
                    onChange={(e) =>
                      setInvitationStatusFilter(e.target.value as StaffInvitationStatus | 'ALL')
                    }
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30"
                  >
                    <option value="ALL">All Invitation Statuses</option>
                    <option value={StaffInvitationStatus.PENDING}>Pending</option>
                    <option value={StaffInvitationStatus.ACCEPTED}>Accepted</option>
                    <option value={StaffInvitationStatus.REVOKED}>Revoked</option>
                    <option value={StaffInvitationStatus.EXPIRED}>Expired</option>
                  </select>
                </div>
              )}
            </div>

            {/* TAB 1: STAFF DIRECTORY */}
            {activeTab === 'directory' && (
              <div className="overflow-x-auto">
                {isLoadingData && staffList.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <RefreshCw className="w-5 h-5 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Loading staff accounts…
                    </p>
                  </div>
                ) : filteredStaff.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#001B40] dark:text-white">
                      No matching staff accounts
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      {staffList.length === 0
                        ? 'Invite internal team members to grant role-scoped administrative access.'
                        : 'Adjust your search query or role/status filters to view other staff accounts.'}
                    </p>
                    {capabilities.canManageStaff && staffList.length === 0 && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setIsInviteModalOpen(true)}
                      >
                        Invite First Staff Member
                      </Button>
                    )}
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
                        <th className="py-3 px-5">Staff Member</th>
                        <th className="py-3 px-4">Assigned Roles</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Sessions</th>
                        <th className="py-3 px-4">Last Sign-In</th>
                        <th className="py-3 px-5 text-right">Governance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {filteredStaff.map((member) => {
                        const statusMeta = getStaffStatusMeta(member.status);
                        const isSelf = user?.id === member.id;
                        return (
                          <tr
                            key={member.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                          >
                            <td className="py-3 px-5">
                              <div className="font-semibold text-[#001B40] dark:text-white">
                                {member.firstName} {member.lastName}
                                {isSelf && (
                                  <span className="ml-1.5 text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                    (You)
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                {member.email}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium">
                              {member.roles.map(formatStaffRoleLabel).join(' · ')}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`font-semibold ${statusMeta.textClass}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {member.activeSessionCount}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatAdminTimestamp(member.lastLoginAt)}
                            </td>
                            <td className="py-3 px-5 text-right">
                              <button
                                type="button"
                                onClick={() => setSelectedStaffId(member.id)}
                                className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                {capabilities.canManageStaff ? 'Manage' : 'Inspect'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 2: INVITATIONS */}
            {activeTab === 'invitations' && (
              <div className="overflow-x-auto">
                {filteredInvitations.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm font-semibold text-[#001B40] dark:text-white">
                      No staff invitations found
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      {invitations.length === 0
                        ? 'Single-use onboarding invitations issued by Super Admins will appear here with expiration and audit metadata.'
                        : 'No invitations match the selected status filter.'}
                    </p>
                    {capabilities.canManageStaff && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => setIsInviteModalOpen(true)}
                      >
                        Send Staff Invitation
                      </Button>
                    )}
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/60 dark:bg-slate-900/40">
                        <th className="py-3 px-5">Invitee</th>
                        <th className="py-3 px-4">Assigned Roles</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Expires</th>
                        <th className="py-3 px-4">Issued</th>
                        {capabilities.canManageStaff && (
                          <th className="py-3 px-5 text-right">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                      {filteredInvitations.map((inv) => {
                        const statusMeta = getInvitationStatusMeta(inv.status);
                        const isPending = inv.status === StaffInvitationStatus.PENDING;
                        const isBusy = busyInvitationId === inv.id;
                        return (
                          <tr
                            key={inv.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/35 transition-colors"
                          >
                            <td className="py-3 px-5">
                              <div className="font-semibold text-[#001B40] dark:text-white">
                                {inv.firstName} {inv.lastName}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                {inv.email}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-slate-700 dark:text-slate-300 font-medium">
                              {inv.assignedRoles.map(formatStaffRoleLabel).join(' · ')}
                            </td>
                            <td className="py-3 px-4">
                              <span className={`font-semibold ${statusMeta.textClass}`}>
                                {statusMeta.label}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatAdminTimestamp(inv.expiresAt)}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatAdminTimestamp(inv.createdAt)}
                            </td>
                            {capabilities.canManageStaff && (
                              <td className="py-3 px-5 text-right">
                                {isPending ? (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleResendInvitation(inv)}
                                      className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      <RotateCw
                                        className={`w-3 h-3 ${isBusy ? 'animate-spin' : ''}`}
                                        aria-hidden="true"
                                      />
                                      <span>Resend</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleRevokeInvitation(inv)}
                                      className="min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      <XCircle className="w-3 h-3" aria-hidden="true" />
                                      <span>Revoke</span>
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 3: ROLE MATRIX */}
            {activeTab === 'roles' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {roleDefinitions.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                    Role definitions will appear once synced from the server.
                  </div>
                ) : (
                  roleDefinitions.map((def) => (
                    <div key={def.role} className="p-5 space-y-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <h3 className="font-display text-sm font-bold text-[#001B40] dark:text-white">
                            {formatStaffRoleLabel(def.role)}
                          </h3>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {def.role}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span
                            className={`text-xs font-semibold ${
                              def.assignable
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {def.assignable ? 'Assignable via Staff Admin' : 'Protected Governance Role'}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {def.permissions.length} permission{def.permissions.length === 1 ? '' : 's'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {def.restrictionNote || getStaffRoleDescription(def.role)}
                      </p>

                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {def.permissions.map(formatPermissionLabel).join(' · ')}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Invite Staff Modal */}
      <InviteStaffModal
        isOpen={isInviteModalOpen}
        roleDefinitions={roleDefinitions}
        isStepUpFresh={stepUpStatus.isFresh}
        onClose={() => setIsInviteModalOpen(false)}
        onRequireStepUp={requestStepUp}
        onInvited={(inv) => {
          setBannerMessage({
            tone: 'success',
            text: `Staff invitation issued for ${inv.email}.`,
          });
          void loadStaffWorkspace();
        }}
      />

      {/* Staff Inspector, Role Management & Lifecycle Drawer */}
      <StaffDetailDrawer
        staffId={selectedStaffId}
        actorUserId={user?.id}
        activeSuperAdminCount={activeSuperAdminCount}
        canManageStaff={capabilities.canManageStaff}
        isStepUpFresh={stepUpStatus.isFresh}
        roleDefinitions={roleDefinitions}
        onClose={() => setSelectedStaffId(null)}
        onRequireStepUp={requestStepUp}
        onStaffMutated={(msg) => {
          setBannerMessage({ tone: 'success', text: msg });
          void loadStaffWorkspace();
        }}
      />

      {/* 5-Minute Step-Up Password Confirmation Modal */}
      <StepUpReauthModal
        isOpen={isStepUpModalOpen}
        actionLabel={pendingStepUp?.actionLabel}
        onClose={() => {
          setIsStepUpModalOpen(false);
          setPendingStepUp(null);
        }}
        onConfirmed={handleStepUpConfirmed}
      />
    </AdminShell>
  );
};
