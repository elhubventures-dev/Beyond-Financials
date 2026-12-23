/**
 * Beyond Financials - Staff Invitation Creation Modal
 *
 * Allows active SUPER_ADMIN operators (with valid 5-minute step-up re-auth)
 * to issue single-use, expiring staff invitations strictly for assignable staff roles
 * (SUPPORT, COMPLIANCE, FINANCE, ADMIN). Never permits SUPER_ADMIN assignment.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Permission,
  PublicStaffInvitation,
  StaffRoleDefinition,
  UserRole,
} from '../../../types/auth';
import { apiFetch } from '../../../utils/apiSession';
import {
  ASSIGNABLE_STAFF_ROLE_OPTIONS,
  formatPermissionLabel,
  formatStaffRoleLabel,
  getStaffRoleDescription,
  validateInviteDraft,
} from '../../../utils/staffManagementViewModel';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Mail,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';

export interface InviteStaffModalProps {
  isOpen: boolean;
  roleDefinitions: StaffRoleDefinition[];
  isStepUpFresh: boolean;
  onClose: () => void;
  onRequireStepUp: (actionLabel: string, resumeAction: () => Promise<void>) => void;
  onInvited: (invitation: PublicStaffInvitation) => void;
}

const EXPIRY_OPTIONS = [
  { hours: 24, label: '24 hours' },
  { hours: 48, label: '48 hours (Recommended)' },
  { hours: 72, label: '72 hours' },
  { hours: 168, label: '7 days (Max)' },
];

export const InviteStaffModal: React.FC<InviteStaffModalProps> = ({
  isOpen,
  roleDefinitions,
  isStepUpFresh,
  onClose,
  onRequireStepUp,
  onInvited,
}) => {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>([UserRole.SUPPORT]);
  const [expiresInHours, setExpiresInHours] = useState<number>(48);
  const [reason, setReason] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    invitation: PublicStaffInvitation;
    emailDelivered: boolean;
    devInviteUrl: string | null;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhone('');
      setSelectedRoles([UserRole.SUPPORT]);
      setExpiresInHours(48);
      setReason('');
      setError(null);
      setCreatedResult(null);
      setCopiedLink(false);
      setIsSubmitting(false);
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const derivedPermissions = useMemo(() => {
    const perms = new Set<Permission>();
    for (const role of selectedRoles) {
      const def = roleDefinitions.find((d) => d.role === role);
      if (def) {
        for (const p of def.permissions) perms.add(p);
      }
    }
    return Array.from(perms);
  }, [selectedRoles, roleDefinitions]);

  if (!isOpen) return null;

  const toggleRole = (role: UserRole) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const executeInviteRequest = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch('/api/admin/staff/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          roles: selectedRoles,
          expiresInHours,
          reason: reason.trim() || undefined,
        }),
      });
      const payload = await res.json();

      if (res.status === 403 && payload?.error?.code === 'REAUTH_REQUIRED') {
        setIsSubmitting(false);
        onRequireStepUp('send this staff invitation', executeInviteRequest);
        return;
      }

      if (!res.ok || !payload?.success) {
        setError(
          payload?.error?.message || payload?.message || 'Unable to create staff invitation.'
        );
        return;
      }

      const invitation = payload.data?.invitation as PublicStaffInvitation;
      const emailDelivered = Boolean(payload.data?.emailDelivery?.delivered);
      const devToken =
        typeof payload.data?.devInvitationToken === 'string'
          ? payload.data.devInvitationToken
          : null;
      const devInviteUrl =
        devToken && typeof window !== 'undefined'
          ? `${window.location.origin}/staff-invite?token=${encodeURIComponent(devToken)}`
          : null;

      setCreatedResult({ invitation, emailDelivered, devInviteUrl });
      onInvited(invitation);
    } catch {
      setError('Network error creating staff invitation. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateInviteDraft({
      firstName,
      lastName,
      email,
      roles: selectedRoles,
      expiresInHours,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!isStepUpFresh) {
      onRequireStepUp('send this staff invitation', executeInviteRequest);
      return;
    }

    await executeInviteRequest();
  };

  const handleCopyDevLink = async () => {
    if (!createdResult?.devInviteUrl || typeof navigator === 'undefined') return;
    try {
      await navigator.clipboard.writeText(createdResult.devInviteUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Clipboard may be restricted in sandboxed frames
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-staff-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="invite-staff-title"
                className="font-display text-base font-bold text-[#001B40] dark:text-white truncate"
              >
                {createdResult ? 'Staff Invitation Issued' : 'Invite Staff Member'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Single-use, hashed invitation with fixed role-derived permissions
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close invite staff modal"
            className="min-h-[40px] min-w-[40px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {createdResult ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/70 flex items-start gap-3">
                <CheckCircle2
                  className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-emerald-950 dark:text-emerald-200">
                    Invitation created for {createdResult.invitation.firstName}{' '}
                    {createdResult.invitation.lastName}
                  </p>
                  <p className="text-emerald-800 dark:text-emerald-300">
                    {createdResult.emailDelivered
                      ? `Onboarding email dispatched to ${createdResult.invitation.email}.`
                      : `Invitation recorded for ${createdResult.invitation.email}. Email delivery is currently operating in preview/offline mode.`}
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Work Email</dt>
                  <dd className="font-mono font-medium text-[#001B40] dark:text-white">
                    {createdResult.invitation.email}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Assigned Roles</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white">
                    {createdResult.invitation.assignedRoles.map(formatStaffRoleLabel).join(' · ')}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Expires</dt>
                  <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {new Date(createdResult.invitation.expiresAt).toLocaleString('en-NG')}
                  </dd>
                </div>
              </dl>

              {createdResult.devInviteUrl && (
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#001B40] dark:text-white">
                      Preview Onboarding Link (Shown Once)
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCopyDevLink}
                      leftIcon={
                        copiedLink ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )
                      }
                    >
                      {copiedLink ? 'Copied' : 'Copy Link'}
                    </Button>
                  </div>
                  <p className="text-[11px] font-mono break-all text-slate-600 dark:text-slate-400 select-all">
                    {createdResult.devInviteUrl}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    This preview link is never stored in plaintext or re-displayed after closing this dialog.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button type="button" variant="primary" size="md" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form id="invite-staff-form" onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="invite-first-name"
                  label="First Name"
                  type="text"
                  required
                  placeholder="Chinedu"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
                <Input
                  id="invite-last-name"
                  label="Last Name"
                  type="text"
                  required
                  placeholder="Okafor"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="invite-email"
                  label="Work Email Address"
                  type="email"
                  required
                  placeholder="chinedu.okafor@beyondfinancials.ng"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Input
                  id="invite-phone"
                  label="Phone Number (Optional)"
                  type="tel"
                  placeholder="+2348012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Assign Staff Roles <span className="text-rose-600">*</span>
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Super Admin cannot be granted via invitation
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ASSIGNABLE_STAFF_ROLE_OPTIONS.map((role) => {
                    const checked = selectedRoles.includes(role);
                    return (
                      <label
                        key={role}
                        className={`flex items-start gap-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-blue-50/70 dark:bg-blue-950/40 border-[#0046AD] dark:border-blue-500'
                            : 'bg-white dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRole(role)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD]"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <span className="block text-xs font-bold text-[#001B40] dark:text-white">
                            {formatStaffRoleLabel(role)}
                          </span>
                          <span className="block text-[11px] text-slate-600 dark:text-slate-400 leading-snug">
                            {getStaffRoleDescription(role)}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {derivedPermissions.length > 0 && (
                  <div className="pt-2 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Derived Permissions ({derivedPermissions.length}):{' '}
                    </span>
                    {derivedPermissions.map(formatPermissionLabel).join(' · ')}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="invite-expiry"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Invitation Expiry
                  </label>
                  <select
                    id="invite-expiry"
                    value={expiresInHours}
                    onChange={(e) => setExpiresInHours(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD]"
                  >
                    {EXPIRY_OPTIONS.map((opt) => (
                      <option key={opt.hours} value={opt.hours}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <Input
                  id="invite-reason"
                  label="Audit Note (Optional)"
                  type="text"
                  placeholder="e.g., Q4 Compliance desk onboarding"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                  {isStepUpFresh
                    ? 'Step-up confirmation active'
                    : 'Password confirmation will be requested'}
                </span>
                <div className="flex items-center gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={onClose}
                    disabled={isSubmitting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={isSubmitting}
                    leftIcon={<Mail className="w-4 h-4" aria-hidden="true" />}
                  >
                    Send Invitation
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
