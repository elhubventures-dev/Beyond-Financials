/**
 * Beyond Financials - Staff Invitation Acceptance & Account Activation Page
 * Route: /staff-invite
 *
 * Security Controls:
 * - Captures `?token=...` into ephemeral component memory and immediately scrubs
 *   the token from the browser URL bar via `history.replaceState`.
 * - Inspects invitations strictly via POST body (`POST /api/auth/staff-invitations/inspect`),
 *   never passing tokens in API URLs or writing tokens to Web Storage.
 * - Redeems single-use token via `POST /api/auth/staff-invitations/accept` to create
 *   a STAFF account with fixed role-derived permissions and an HttpOnly cookie session.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { StaffInvitationPreview } from '../../types/auth';
import { formatAdminTimestamp } from '../../utils/adminViewModel';
import {
  evaluateStaffPasswordRequirements,
  formatStaffRoleLabel,
  validateStaffInviteAcceptance,
} from '../../utils/staffManagementViewModel';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';

export const StaffInviteAcceptPage: React.FC = () => {
  const { acceptStaffInvitation } = useAuth();
  const { navigate } = useRouter();

  const [token, setToken] = useState('');
  const [manualTokenInput, setManualTokenInput] = useState('');
  const [inspecting, setInspecting] = useState(true);
  const [preview, setPreview] = useState<StaffInvitationPreview | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const inspectToken = useCallback(async (rawToken: string) => {
    const trimmed = rawToken.trim();
    if (!trimmed) {
      setInspecting(false);
      setPreview(null);
      setInspectError(null);
      return;
    }

    setInspecting(true);
    setInspectError(null);
    try {
      const res = await apiFetch('/api/auth/staff-invitations/inspect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: trimmed }),
      });
      const payload = await res.json();
      if (!res.ok || !payload?.success || !payload?.data?.invitation) {
        setPreview(null);
        setInspectError(
          payload?.error?.message ||
            payload?.message ||
            'This staff invitation link is invalid, expired, or has already been used.'
        );
        return;
      }

      const inv = payload.data.invitation as StaffInvitationPreview;
      setToken(trimmed);
      setPreview(inv);
      setFirstName(inv.firstName || '');
      setLastName(inv.lastName || '');
    } catch {
      setPreview(null);
      setInspectError('Unable to verify your invitation right now. Please try again.');
    } finally {
      setInspecting(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      setInspecting(false);
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const urlToken = params.get('token')?.trim() || '';

    // Scrub single-use secret from address bar immediately after reading into memory
    if (urlToken) {
      try {
        window.history.replaceState({}, '', '/staff-invite');
      } catch {
        // Ignore restricted history API contexts
      }
      void inspectToken(urlToken);
    } else {
      setInspecting(false);
    }
  }, [inspectToken]);

  const passwordChecks = useMemo(
    () => evaluateStaffPasswordRequirements(password),
    [password]
  );

  const handleManualInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualTokenInput.trim()) {
      setInspectError('Paste the invitation token from your onboarding email.');
      return;
    }
    await inspectToken(manualTokenInput);
  };

  const handleAcceptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const validationErr = validateStaffInviteAcceptance({
      token,
      password,
      confirmPassword,
    });
    if (validationErr) {
      setSubmitError(validationErr);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await acceptStaffInvitation({
        token,
        password,
        confirmPassword,
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        phone: phone.trim() || undefined,
      });

      if (res.success) {
        setPassword('');
        setConfirmPassword('');
        setToken('');
        navigate('/admin', { replace: true });
      } else {
        setSubmitError(res.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060D1B] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-200">
      <div className="sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="flex justify-center mb-6">
          <Link to="/" className="focus:outline-none">
            <BrandLogo size="lg" />
          </Link>
        </div>

        <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xs space-y-6">
          {inspecting ? (
            <div className="py-10 text-center space-y-2.5">
              <RefreshCw className="w-5 h-5 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Validating your staff invitation…
              </p>
            </div>
          ) : !preview ? (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-extrabold text-[#001B40] dark:text-white tracking-tight">
                  Accept Staff Invitation
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Open the single-use onboarding link from your Beyond Financials invitation email, or paste your invitation token below to activate your staff account.
                </p>
              </div>

              {inspectError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{inspectError}</span>
                </div>
              )}

              <form onSubmit={handleManualInspect} className="space-y-4">
                <Input
                  id="staff-invite-token"
                  label="Invitation Token"
                  type="password"
                  required
                  placeholder="Paste your sinv_... invitation token"
                  value={manualTokenInput}
                  onChange={(e) => setManualTokenInput(e.target.value)}
                  helperText="Single-use token provided by a Super Admin."
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  leftIcon={<KeyRound className="w-4 h-4" aria-hidden="true" />}
                >
                  Verify Invitation
                </Button>
              </form>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-slate-500 dark:text-slate-400">Already activated?</span>
                <Link
                  to="/login"
                  className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <h1 className="font-display text-xl font-extrabold text-[#001B40] dark:text-white tracking-tight">
                  Activate Your Staff Account
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Complete your profile and choose a strong password to join Beyond Financials with your pre-assigned staff role.
                </p>
              </div>

              {/* Invitation Metadata Summary */}
              <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-100 dark:border-slate-800/80 text-xs">
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Work Email</dt>
                  <dd className="font-mono font-medium text-[#001B40] dark:text-white">
                    {preview.maskedEmail}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400">Assigned Roles</dt>
                  <dd className="font-semibold text-[#001B40] dark:text-white">
                    {preview.assignedRoles.map(formatStaffRoleLabel).join(' · ')}
                  </dd>
                </div>
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Invitation Expires</span>
                  </dt>
                  <dd className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {formatAdminTimestamp(preview.expiresAt)}
                  </dd>
                </div>
              </dl>

              {submitError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5"
                >
                  <AlertTriangle
                    className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{submitError}</span>
                </div>
              )}

              <form onSubmit={handleAcceptSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="accept-first-name"
                    label="First Name"
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                  <Input
                    id="accept-last-name"
                    label="Last Name"
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>

                <Input
                  id="accept-phone"
                  label="Work Phone Number (Optional)"
                  type="tel"
                  placeholder="+2348012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />

                <Input
                  id="accept-password"
                  label="Create Password"
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Minimum 10 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                  {passwordChecks.map((check) => (
                    <div
                      key={check.id}
                      className={`flex items-center gap-1.5 ${
                        check.met
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${check.met ? 'opacity-100' : 'opacity-30'}`}
                        aria-hidden="true"
                      />
                      <span>{check.label}</span>
                    </div>
                  ))}
                </div>

                <Input
                  id="accept-confirm-password"
                  label="Confirm Password"
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  isLoading={isSubmitting}
                  leftIcon={<ShieldCheck className="w-4 h-4" aria-hidden="true" />}
                >
                  Activate Staff Account
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
