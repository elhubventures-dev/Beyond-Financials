/**
 * Beyond Financials - Staff Member Inspector, Role & Lifecycle Control Drawer
 *
 * Slide-over detail drawer backed by `GET /api/admin/staff/:userId` and
 * SUPER_ADMIN lifecycle mutations (role updates, suspend, reactivate, permanent
 * deactivate, and active session revocation) gated by 5-minute step-up re-auth.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Permission,
  StaffMemberSummary,
  StaffRoleDefinition,
  StaffUserDetail,
  UserRole,
} from '../../../types/auth';
import { apiFetch } from '../../../utils/apiSession';
import { formatAdminTimestamp } from '../../../utils/adminViewModel';
import {
  ASSIGNABLE_STAFF_ROLE_OPTIONS,
  formatPermissionLabel,
  formatStaffRoleLabel,
  getAvailableLifecycleActions,
  getStaffRoleDescription,
  getStaffStatusMeta,
} from '../../../utils/staffManagementViewModel';
import { formatEventLabel } from '../SecurityEventDetailDrawer';
import { Button } from '../../ui/Button';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserX,
  X,
} from 'lucide-react';

export interface StaffDetailDrawerProps {
  staffId: string | null;
  actorUserId: string | null | undefined;
  activeSuperAdminCount: number;
  canManageStaff: boolean;
  isStepUpFresh: boolean;
  roleDefinitions: StaffRoleDefinition[];
  onClose: () => void;
  onRequireStepUp: (actionLabel: string, resumeAction: () => Promise<void>) => void;
  onStaffMutated: (message: string) => void;
}

type LifecyclePanelMode = 'none' | 'suspend' | 'reactivate' | 'deactivate' | 'revoke-sessions';

export const StaffDetailDrawer: React.FC<StaffDetailDrawerProps> = ({
  staffId,
  actorUserId,
  activeSuperAdminCount,
  canManageStaff,
  isStepUpFresh,
  roleDefinitions,
  onClose,
  onRequireStepUp,
  onStaffMutated,
}) => {
  const [detail, setDetail] = useState<StaffUserDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [draftRoles, setDraftRoles] = useState<UserRole[]>([]);
  const [roleReason, setRoleReason] = useState('');
  const [lifecycleMode, setLifecycleMode] = useState<LifecyclePanelMode>('none');
  const [lifecycleReason, setLifecycleReason] = useState('');
  const [confirmDeactivateChecked, setConfirmDeactivateChecked] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchDetail = useCallback(async (id: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch(`/api/admin/staff/${encodeURIComponent(id)}`);
      const payload = await res.json();
      if (!res.ok || !payload?.success || !payload?.data) {
        setLoadError(
          payload?.error?.message || payload?.message || 'Unable to load staff profile.'
        );
        setDetail(null);
        return;
      }
      const loaded = payload.data as StaffUserDetail;
      setDetail(loaded);
      setDraftRoles(loaded.staff.roles.filter((r) => ASSIGNABLE_STAFF_ROLE_OPTIONS.includes(r)));
    } catch {
      setLoadError('Network error loading staff member details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!staffId) {
      setDetail(null);
      setActionError(null);
      setActionNotice(null);
      setLifecycleMode('none');
      setLifecycleReason('');
      setRoleReason('');
      setConfirmDeactivateChecked(false);
      return;
    }

    setActionError(null);
    setActionNotice(null);
    setLifecycleMode('none');
    setLifecycleReason('');
    setRoleReason('');
    setConfirmDeactivateChecked(false);
    void fetchDetail(staffId);
  }, [staffId, fetchDetail]);

  useEffect(() => {
    if (!staffId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [staffId, busyAction, onClose]);

  const member: StaffMemberSummary | null = detail?.staff ?? null;

  const lifecycleActions = useMemo(() => {
    if (!member) return null;
    return getAvailableLifecycleActions(member, actorUserId, activeSuperAdminCount, canManageStaff);
  }, [member, actorUserId, activeSuperAdminCount, canManageStaff]);

  const derivedDraftPermissions = useMemo(() => {
    const perms = new Set<Permission>();
    for (const role of draftRoles) {
      const def = roleDefinitions.find((d) => d.role === role);
      if (def) {
        for (const p of def.permissions) perms.add(p);
      }
    }
    return Array.from(perms);
  }, [draftRoles, roleDefinitions]);

  const rolesChanged = useMemo(() => {
    if (!member) return false;
    const currentAssignable = [...member.roles]
      .filter((r) => ASSIGNABLE_STAFF_ROLE_OPTIONS.includes(r))
      .sort();
    const nextAssignable = [...draftRoles].sort();
    if (currentAssignable.length !== nextAssignable.length) return true;
    return currentAssignable.some((r, idx) => r !== nextAssignable[idx]);
  }, [member, draftRoles]);

  if (!staffId) return null;

  const toggleDraftRole = (role: UserRole) => {
    setDraftRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const runProtectedMutation = async (opts: {
    actionKey: string;
    actionLabel: string;
    url: string;
    method: 'PATCH' | 'POST';
    body: Record<string, unknown>;
    fallbackSuccess: string;
  }) => {
    const execute = async () => {
      setBusyAction(opts.actionKey);
      setActionError(null);
      setActionNotice(null);
      try {
        const res = await apiFetch(opts.url, {
          method: opts.method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(opts.body),
        });
        const payload = await res.json();

        if (res.status === 403 && payload?.error?.code === 'REAUTH_REQUIRED') {
          setBusyAction(null);
          onRequireStepUp(opts.actionLabel, execute);
          return;
        }

        if (!res.ok || !payload?.success) {
          setActionError(
            payload?.error?.message || payload?.message || 'Unable to complete action.'
          );
          return;
        }

        const successMsg = payload.message || opts.fallbackSuccess;
        setActionNotice(successMsg);
        setLifecycleMode('none');
        setLifecycleReason('');
        setRoleReason('');
        setConfirmDeactivateChecked(false);
        await fetchDetail(staffId);
        onStaffMutated(successMsg);
      } catch {
        setActionError('Network error executing staff action. Please try again.');
      } finally {
        setBusyAction(null);
      }
    };

    if (!isStepUpFresh) {
      onRequireStepUp(opts.actionLabel, execute);
      return;
    }

    await execute();
  };

  const handleSaveRoles = async () => {
    if (!member) return;
    if (draftRoles.length === 0) {
      setActionError('Select at least one assignable staff role.');
      return;
    }
    await runProtectedMutation({
      actionKey: 'roles',
      actionLabel: `update roles for ${member.firstName} ${member.lastName}`,
      url: `/api/admin/staff/${encodeURIComponent(member.id)}/roles`,
      method: 'PATCH',
      body: {
        roles: draftRoles,
        reason: roleReason.trim() || undefined,
      },
      fallbackSuccess: 'Staff roles updated.',
    });
  };

  const handleExecuteLifecycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setActionError(null);

    if (lifecycleMode === 'suspend') {
      if (lifecycleReason.trim().length < 5) {
        setActionError('Provide a brief suspension reason (at least 5 characters).');
        return;
      }
      await runProtectedMutation({
        actionKey: 'suspend',
        actionLabel: `suspend ${member.firstName} ${member.lastName}`,
        url: `/api/admin/staff/${encodeURIComponent(member.id)}/suspend`,
        method: 'POST',
        body: { reason: lifecycleReason.trim() },
        fallbackSuccess: 'Staff account suspended and active sessions revoked.',
      });
      return;
    }

    if (lifecycleMode === 'reactivate') {
      await runProtectedMutation({
        actionKey: 'reactivate',
        actionLabel: `reactivate ${member.firstName} ${member.lastName}`,
        url: `/api/admin/staff/${encodeURIComponent(member.id)}/reactivate`,
        method: 'POST',
        body: { reason: lifecycleReason.trim() || undefined },
        fallbackSuccess: 'Staff account reactivated.',
      });
      return;
    }

    if (lifecycleMode === 'deactivate') {
      if (lifecycleReason.trim().length < 5) {
        setActionError('Provide a documented deactivation reason (at least 5 characters).');
        return;
      }
      if (!confirmDeactivateChecked) {
        setActionError('Confirm that permanent deactivation cannot be reversed.');
        return;
      }
      await runProtectedMutation({
        actionKey: 'deactivate',
        actionLabel: `permanently deactivate ${member.firstName} ${member.lastName}`,
        url: `/api/admin/staff/${encodeURIComponent(member.id)}/deactivate`,
        method: 'POST',
        body: { reason: lifecycleReason.trim() },
        fallbackSuccess: 'Staff account permanently deactivated.',
      });
      return;
    }

    if (lifecycleMode === 'revoke-sessions') {
      await runProtectedMutation({
        actionKey: 'revoke-sessions',
        actionLabel: `revoke active sessions for ${member.firstName} ${member.lastName}`,
        url: `/api/admin/staff/${encodeURIComponent(member.id)}/sessions/revoke`,
        method: 'POST',
        body: { reason: lifecycleReason.trim() || undefined },
        fallbackSuccess: 'Active staff sessions revoked.',
      });
    }
  };

  const statusMeta = member ? getStaffStatusMeta(member.status) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Staff member governance details"
      className="fixed inset-0 z-40 flex justify-end"
    >
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
        onClick={() => {
          if (!busyAction) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#0C172B] h-full border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
        {/* Drawer Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#001B40] dark:text-white truncate">
              {member ? `${member.firstName} ${member.lastName}` : 'Staff Account Details'}
            </h2>
            {member && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                <span>{member.email}</span>
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
                <span className={`font-semibold ${statusMeta?.textClass}`}>
                  {statusMeta?.label}
                </span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void fetchDetail(staffId)}
              disabled={loading || Boolean(busyAction)}
              aria-label="Refresh staff details"
              className="min-h-[40px] min-w-[40px] rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={Boolean(busyAction)}
              aria-label="Close staff detail drawer"
              className="min-h-[40px] min-w-[40px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {loading && !detail ? (
            <div className="py-12 text-center space-y-2.5">
              <RefreshCw className="w-5 h-5 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Loading staff profile, sessions, and audit trail…
              </p>
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{loadError}</span>
            </div>
          ) : member && lifecycleActions ? (
            <>
              {actionNotice && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/70 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{actionNotice}</span>
                </div>
              )}

              {actionError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{actionError}</span>
                </div>
              )}

              {/* 1. Account Governance Metadata */}
              <section className="space-y-3">
                <h3 className="font-display text-xs font-bold text-[#001B40] dark:text-white">
                  Account Profile &amp; Governance
                </h3>
                <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs border-y border-slate-100 dark:border-slate-800/80">
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Staff ID</dt>
                    <dd className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[260px]">
                      {member.id}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Current Roles</dt>
                    <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                      {member.roles.map(formatStaffRoleLabel).join(' · ')}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Active Sessions</dt>
                    <dd className="font-mono tabular-nums font-semibold text-[#001B40] dark:text-white">
                      {member.activeSessionCount}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Last Sign-In</dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatAdminTimestamp(member.lastLoginAt)}
                    </dd>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500 dark:text-slate-400">Account Created</dt>
                    <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatAdminTimestamp(member.createdAt)}
                    </dd>
                  </div>
                  {member.suspensionReason && (
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-amber-700 dark:text-amber-400 shrink-0">Suspension Note</dt>
                      <dd className="text-slate-700 dark:text-slate-300 text-right">
                        {member.suspensionReason}
                      </dd>
                    </div>
                  )}
                  {member.deactivationReason && (
                    <div className="py-2 flex items-start justify-between gap-3">
                      <dt className="text-rose-700 dark:text-rose-400 shrink-0">Deactivation Note</dt>
                      <dd className="text-slate-700 dark:text-slate-300 text-right">
                        {member.deactivationReason}
                      </dd>
                    </div>
                  )}
                </dl>
              </section>

              {/* 2. Role Assignment Section */}
              <section className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xs font-bold text-[#001B40] dark:text-white">
                    Role Assignment &amp; Derived Permissions
                  </h3>
                  {!lifecycleActions.canEditRoles && (
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Read-only
                    </span>
                  )}
                </div>

                {lifecycleActions.canEditRoles ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ASSIGNABLE_STAFF_ROLE_OPTIONS.map((role) => {
                        const checked = draftRoles.includes(role);
                        return (
                          <label
                            key={role}
                            className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                              checked
                                ? 'bg-blue-50/70 dark:bg-blue-950/40 border-[#0046AD] dark:border-blue-500'
                                : 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-800'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDraftRole(role)}
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD]"
                            />
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-[#001B40] dark:text-white">
                                {formatStaffRoleLabel(role)}
                              </span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                                {getStaffRoleDescription(role)}
                              </span>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Effective Permissions ({derivedDraftPermissions.length}):{' '}
                      </span>
                      {derivedDraftPermissions.length > 0
                        ? derivedDraftPermissions.map(formatPermissionLabel).join(' · ')
                        : 'Select at least one role'}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={roleReason}
                        onChange={(e) => setRoleReason(e.target.value)}
                        placeholder="Optional audit note for role change"
                        aria-label="Audit note for role change"
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD]"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!rolesChanged || draftRoles.length === 0 || Boolean(busyAction)}
                        isLoading={busyAction === 'roles'}
                        onClick={handleSaveRoles}
                        leftIcon={<ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />}
                      >
                        Save Roles
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                    {lifecycleActions.editRolesDisabledReason && (
                      <p className="text-slate-600 dark:text-slate-300">
                        {lifecycleActions.editRolesDisabledReason}
                      </p>
                    )}
                    <p className="text-[11px] leading-relaxed">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        Assigned Permissions ({member.permissions.length}):{' '}
                      </span>
                      {member.permissions.map(formatPermissionLabel).join(' · ')}
                    </p>
                  </div>
                )}
              </section>

              {/* 3. Lifecycle & Session Controls (SUPER_ADMIN only) */}
              {canManageStaff && (
                <section className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <h3 className="font-display text-xs font-bold text-[#001B40] dark:text-white">
                    Lifecycle &amp; Session Controls
                  </h3>

                  <div className="flex flex-wrap gap-2">
                    {lifecycleActions.canSuspend && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          setActionError(null);
                          setLifecycleMode(lifecycleMode === 'suspend' ? 'none' : 'suspend');
                          setLifecycleReason('');
                        }}
                        leftIcon={<UserMinus className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />}
                      >
                        Suspend Staff
                      </Button>
                    )}

                    {lifecycleActions.canReactivate && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          setActionError(null);
                          setLifecycleMode(lifecycleMode === 'reactivate' ? 'none' : 'reactivate');
                          setLifecycleReason('');
                        }}
                        leftIcon={<UserCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />}
                      >
                        Reactivate Staff
                      </Button>
                    )}

                    {lifecycleActions.canRevokeSessions && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          setActionError(null);
                          setLifecycleMode(
                            lifecycleMode === 'revoke-sessions' ? 'none' : 'revoke-sessions'
                          );
                          setLifecycleReason('');
                        }}
                        leftIcon={<LogOut className="w-3.5 h-3.5 text-[#0046AD]" aria-hidden="true" />}
                      >
                        Revoke Sessions ({member.activeSessionCount})
                      </Button>
                    )}

                    {lifecycleActions.canDeactivate && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={Boolean(busyAction)}
                        onClick={() => {
                          setActionError(null);
                          setLifecycleMode(lifecycleMode === 'deactivate' ? 'none' : 'deactivate');
                          setLifecycleReason('');
                          setConfirmDeactivateChecked(false);
                        }}
                        leftIcon={<UserX className="w-3.5 h-3.5" aria-hidden="true" />}
                      >
                        Deactivate Permanently
                      </Button>
                    )}
                  </div>

                  {!lifecycleActions.canSuspend &&
                    !lifecycleActions.canReactivate &&
                    !lifecycleActions.canDeactivate &&
                    lifecycleActions.deactivateDisabledReason && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lifecycleActions.deactivateDisabledReason}
                      </p>
                    )}

                  {lifecycleMode !== 'none' && (
                    <form
                      onSubmit={handleExecuteLifecycle}
                      className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex items-start gap-2.5 text-xs">
                        <ShieldAlert
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            lifecycleMode === 'deactivate'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <p className="font-bold text-[#001B40] dark:text-white">
                            {lifecycleMode === 'suspend' &&
                              'Suspend account and revoke all active sessions'}
                            {lifecycleMode === 'reactivate' && 'Restore suspended staff access'}
                            {lifecycleMode === 'deactivate' &&
                              'Permanently deactivate staff account'}
                            {lifecycleMode === 'revoke-sessions' &&
                              'Force sign-out of active sessions'}
                          </p>
                          <p className="text-slate-600 dark:text-slate-400">
                            {lifecycleMode === 'suspend' &&
                              'The staff member will be signed out immediately and blocked from authenticating until reactivated.'}
                            {lifecycleMode === 'reactivate' &&
                              'Restores ACTIVE status with existing role assignments. The staff member will sign in again normally.'}
                            {lifecycleMode === 'deactivate' &&
                              'Permanent action. Deactivated staff accounts cannot be reactivated and all active sessions are immediately invalidated.'}
                            {lifecycleMode === 'revoke-sessions' &&
                              'Invalidates active sessions immediately so the staff member must authenticate again.'}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="lifecycle-reason-input"
                          className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                        >
                          {lifecycleMode === 'suspend' || lifecycleMode === 'deactivate'
                            ? 'Audit Reason (Required)'
                            : 'Audit Reason (Optional)'}
                        </label>
                        <input
                          id="lifecycle-reason-input"
                          type="text"
                          required={lifecycleMode === 'suspend' || lifecycleMode === 'deactivate'}
                          value={lifecycleReason}
                          onChange={(e) => setLifecycleReason(e.target.value)}
                          placeholder="Document the operational or security reason..."
                          className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD]"
                        />
                      </div>

                      {lifecycleMode === 'deactivate' && (
                        <label className="flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={confirmDeactivateChecked}
                            onChange={(e) => setConfirmDeactivateChecked(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500"
                          />
                          <span>
                            I understand permanent deactivation cannot be reversed and will revoke all sessions for {member.email}.
                          </span>
                        </label>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={Boolean(busyAction)}
                          onClick={() => setLifecycleMode('none')}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          variant={lifecycleMode === 'deactivate' ? 'danger' : 'primary'}
                          size="sm"
                          isLoading={busyAction === lifecycleMode}
                        >
                          {lifecycleMode === 'suspend' && 'Confirm Suspension'}
                          {lifecycleMode === 'reactivate' && 'Confirm Reactivation'}
                          {lifecycleMode === 'deactivate' && 'Confirm Deactivation'}
                          {lifecycleMode === 'revoke-sessions' && 'Confirm Session Revocation'}
                        </Button>
                      </div>
                    </form>
                  )}
                </section>
              )}

              {/* 4. Active Sessions */}
              <section className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xs font-bold text-[#001B40] dark:text-white">
                    Active Sessions
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {detail.sessions.length} active
                  </span>
                </div>

                {detail.sessions.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    No active sessions for this staff account.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-100 dark:border-slate-800/80">
                    {detail.sessions.map((sess) => (
                      <div key={sess.sessionId} className="py-2.5 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-medium text-[#001B40] dark:text-white truncate">
                            {sess.sessionId}
                          </span>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                            {sess.authTransport || 'cookie'} · {sess.ipAddress || 'IP masked'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate max-w-[260px]">
                            {sess.userAgent || 'Browser session'}
                          </span>
                          <span className="font-mono tabular-nums shrink-0">
                            Active {formatAdminTimestamp(sess.lastActiveAt)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 5. Recent Security & Audit Events */}
              <section className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xs font-bold text-[#001B40] dark:text-white">
                    Recent Security &amp; Governance Events
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {detail.recentEvents.length} recorded
                  </span>
                </div>

                {detail.recentEvents.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    No recent security events recorded for this account.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-100 dark:border-slate-800/80">
                    {detail.recentEvents.slice(0, 12).map((evt) => (
                      <div
                        key={evt.id}
                        className="py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#001B40] dark:text-white truncate">
                            {formatEventLabel(evt.eventType)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                            {evt.eventType}
                            {evt.ipAddress ? ` · ${evt.ipAddress}` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                          {formatAdminTimestamp(evt.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          ) : null}
        </div>

        {/* Drawer Footer */}
        {canManageStaff && member && (
          <div className="px-6 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
              {isStepUpFresh
                ? '5-minute password verification active'
                : 'Mutations prompt for password confirmation'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
