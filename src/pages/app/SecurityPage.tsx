/**
 * Beyond Financials - Customer Security Center
 * Route: /app/security
 *
 * Centralizes real account security controls:
 * - Email verification status & resend action
 * - WebAuthn / Biometric Passkey management
 * - Password rotation with strength policy & confirmation dialog
 * - Active sessions visibility & individual/bulk revocation with confirmation dialogs
 * - Filterable security activity log
 * - Honest disclosure of roadmap security features (TOTP/SMS 2FA, device intelligence)
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { AppShell } from '../../components/app/AppShell';
import { BiometricPasskeysSection } from '../../components/app/BiometricPasskeysSection';
import { useAuth } from '../../providers/AuthProvider';
import { PageHeader } from '../../components/ui/PageHeader';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { LoadingState } from '../../components/ui/LoadingState';
import { PasscodeInput } from '../../components/ui/PasscodeInput';
import { SecurityPostureOverview } from '../../components/app/security/SecurityPostureOverview';
import { SecurityActivityLogCard } from '../../components/app/security/SecurityActivityLogCard';
import { SecurityEvent, SessionInfo } from '../../types/auth';
import {
  evaluatePasswordStrength,
  formatUserAgentSummary,
} from '../../utils/profileSecurityViewModel';

export const SecurityPage: React.FC = () => {
  const {
    user,
    changePassword,
    setOrChangePasscode,
    getSessions,
    revokeSession,
    revokeOtherSessions,
    getSecurityEvents,
    resendVerificationEmail,
    refreshSession,
  } = useAuth();

  // Passkey count synced from BiometricPasskeysSection
  const [passkeyCount, setPasskeyCount] = useState<number | null>(null);

  // Email verification resend state
  const [isResendingVerification, setIsResendingVerification] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);

  // 6-Digit Passcode state
  const [passcodeVerifyMethod, setPasscodeVerifyMethod] = useState<'passcode' | 'password'>('password');
  const [passcodeCurrentPassword, setPasscodeCurrentPassword] = useState('');
  const [passcodeCurrentCode, setPasscodeCurrentCode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmNewPasscode, setConfirmNewPasscode] = useState('');
  const [isSavingPasscode, setIsSavingPasscode] = useState(false);
  const [passcodeSuccess, setPasscodeSuccess] = useState<string | null>(null);
  const [passcodeError, setPasscodeError] = useState<string | null>(null);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [confirmPasswordDialogOpen, setConfirmPasswordDialogOpen] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Sessions state
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionSuccess, setSessionSuccess] = useState<string | null>(null);
  const [pendingRevokeSession, setPendingRevokeSession] = useState<SessionInfo | null>(null);
  const [confirmRevokeAllOpen, setConfirmRevokeAllOpen] = useState(false);
  const [isRevokingSession, setIsRevokingSession] = useState(false);

  // Security audit log state
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<string | null>(null);

  const passwordStrength = useMemo(
    () => evaluatePasswordStrength(newPassword),
    [newPassword]
  );

  const loadData = useCallback(async () => {
    setIsLoadingSessions(true);
    setIsLoadingEvents(true);
    setSessionError(null);
    setEventsError(null);

    try {
      const [sessionsResult, eventsResult] = await Promise.allSettled([
        getSessions(),
        getSecurityEvents(25),
      ]);

      if (sessionsResult.status === 'fulfilled') {
        setSessions(sessionsResult.value);
      } else {
        setSessionError('Unable to load active sessions right now.');
      }

      if (eventsResult.status === 'fulfilled') {
        setSecurityEvents(eventsResult.value);
      } else {
        setEventsError('Unable to load security activity history right now.');
      }
    } finally {
      setIsLoadingSessions(false);
      setIsLoadingEvents(false);
    }
  }, [getSessions, getSecurityEvents]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleJumpToSection = (sectionId: string) => {
    if (typeof document === 'undefined') return;
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleResendVerification = async () => {
    setVerificationMessage(null);
    setIsResendingVerification(true);
    try {
      const result = await resendVerificationEmail();
      setVerificationMessage(result.message);
      if (result.emailVerification === 'skipped') {
        await refreshSession();
      }
    } catch {
      setVerificationMessage('Unable to request a verification email right now.');
    } finally {
      setIsResendingVerification(false);
    }
  };

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeSuccess(null);
    setPasscodeError(null);

    const hasExisting = Boolean(user?.hasPasscode);
    if (!/^\d{6}$/.test(newPasscode)) {
      setPasscodeError('New security passcode must be exactly 6 numeric digits.');
      return;
    }
    if (newPasscode !== confirmNewPasscode) {
      setPasscodeError('New passcodes do not match.');
      return;
    }

    const useCurrentPasscode = hasExisting && passcodeVerifyMethod === 'passcode';
    if (useCurrentPasscode && !/^\d{6}$/.test(passcodeCurrentCode)) {
      setPasscodeError('Please enter your current 6-digit passcode.');
      return;
    }
    if (!useCurrentPasscode && !passcodeCurrentPassword) {
      setPasscodeError('Please enter your current account password to confirm.');
      return;
    }

    setIsSavingPasscode(true);
    try {
      const res = await setOrChangePasscode({
        ...(useCurrentPasscode
          ? { currentPasscode: passcodeCurrentCode }
          : { currentPassword: passcodeCurrentPassword }),
        newPasscode,
        confirmPasscode: confirmNewPasscode,
      });

      if (res.success) {
        setPasscodeSuccess(res.message);
        setPasscodeCurrentPassword('');
        setPasscodeCurrentCode('');
        setNewPasscode('');
        setConfirmNewPasscode('');
        loadData();
      } else {
        setPasscodeError(res.message);
      }
    } catch {
      setPasscodeError('Unable to update your 6-digit passcode right now.');
    } finally {
      setIsSavingPasscode(false);
    }
  };

  const handleRequestPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccess(null);
    setPasswordError(null);

    if (!currentPassword || !newPassword) {
      setPasswordError('Please fill in all password fields.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    if (!passwordStrength.isStrong) {
      setPasswordError('Please satisfy all password security requirements before saving.');
      return;
    }

    setConfirmPasswordDialogOpen(true);
  };

  const handleConfirmPasswordChange = async () => {
    setIsChangingPassword(true);
    setPasswordSuccess(null);
    setPasswordError(null);
    try {
      const res = await changePassword(currentPassword, newPassword, confirmPassword);
      setConfirmPasswordDialogOpen(false);
      if (res.success) {
        const notice =
          res.securityNotice === 'accepted'
            ? ' A security notice was submitted to your email provider.'
            : res.securityNotice === 'failed'
              ? ' A security email could not be sent.'
              : '';
        setPasswordSuccess(`${res.message}${notice}`);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        loadData();
      } else {
        setPasswordError(res.message);
      }
    } catch {
      setConfirmPasswordDialogOpen(false);
      setPasswordError('Failed to change password. Please check your current credentials.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleConfirmRevokeSingle = async () => {
    if (!pendingRevokeSession) return;
    setIsRevokingSession(true);
    setSessionSuccess(null);
    setSessionError(null);
    try {
      const success = await revokeSession(pendingRevokeSession.sessionId);
      setPendingRevokeSession(null);
      if (success) {
        setSessionSuccess('Selected session has been signed out.');
        loadData();
      } else {
        setSessionError('Unable to revoke that session. Please refresh and try again.');
      }
    } catch {
      setPendingRevokeSession(null);
      setSessionError('Unable to revoke that session right now.');
    } finally {
      setIsRevokingSession(false);
    }
  };

  const handleConfirmRevokeAllOther = async () => {
    setIsRevokingSession(true);
    setSessionSuccess(null);
    setSessionError(null);
    try {
      const success = await revokeOtherSessions();
      setConfirmRevokeAllOpen(false);
      if (success) {
        setSessionSuccess('All other active sessions have been signed out.');
        loadData();
      } else {
        setSessionError('Unable to sign out other sessions. Please try again.');
      }
    } catch {
      setConfirmRevokeAllOpen(false);
      setSessionError('Unable to sign out other sessions right now.');
    } finally {
      setIsRevokingSession(false);
    }
  };

  const formatSessionDateTime = (isoDate: string) => {
    if (!isoDate) return 'N/A';
    return new Date(isoDate).toLocaleString('en-NG', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;

  return (
    <AppShell activeTab="security">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Account Protection"
          title="Security Center"
          subtitle="Manage your biometric passkeys, account password, active sessions, email verification, and security audit log."
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={loadData}
              isLoading={isLoadingSessions || isLoadingEvents}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh Security Status
            </Button>
          }
        />

        {/* 0. LIVE SECURITY POSTURE & RECOMMENDATIONS */}
        {user && (
          <SecurityPostureOverview
            emailVerified={user.emailVerified}
            email={user.email}
            passkeyCount={passkeyCount}
            activeSessionsCount={sessions.length}
            isLoadingSessions={isLoadingSessions}
            recentEventsCount={securityEvents.length}
            isLoadingEvents={isLoadingEvents}
            isResendingVerification={isResendingVerification}
            verificationMessage={verificationMessage}
            onDismissVerificationMessage={() => setVerificationMessage(null)}
            onResendVerification={handleResendVerification}
            onJumpToSection={handleJumpToSection}
          />
        )}

        {/* 1. WEBAUTHN BIOMETRIC AUTHENTICATION (PASSKEYS) */}
        <div id="security-passkeys" className="scroll-mt-6">
          <BiometricPasskeysSection
            onCredentialsChanged={() => {
              loadData();
              refreshSession();
            }}
            onCredentialsLoaded={setPasskeyCount}
          />
        </div>

        {/* 1b. 6-DIGIT SECURITY PASSCODE */}
        <Card id="security-passcode" padding="lg" className="space-y-6 scroll-mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 rounded-xl shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                  6-Digit Security Passcode
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Used for quick sign-in, unlocking your app after 5 minutes away, and authorizing outgoing fund transfers.
                </p>
              </div>
            </div>
            <Badge variant={user?.hasPasscode ? 'emerald' : 'amber'} size="sm" dot>
              {user?.hasPasscode ? 'Active' : 'Not Configured'}
            </Badge>
          </div>

          {passcodeSuccess && (
            <AlertBanner
              variant="success"
              title="Passcode Saved"
              onDismiss={() => setPasscodeSuccess(null)}
            >
              {passcodeSuccess}
            </AlertBanner>
          )}

          {passcodeError && (
            <AlertBanner
              variant="error"
              title="Passcode Update Failed"
              onDismiss={() => setPasscodeError(null)}
            >
              {passcodeError}
            </AlertBanner>
          )}

          <form onSubmit={handlePasscodeSubmit} noValidate className="space-y-5">
            {user?.hasPasscode && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Verify identity with:
                </span>
                <div className="inline-flex p-0.5 rounded-lg bg-slate-100 dark:bg-[#081020] border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setPasscodeVerifyMethod('passcode')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      passcodeVerifyMethod === 'passcode'
                        ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Current Passcode
                  </button>
                  <button
                    type="button"
                    onClick={() => setPasscodeVerifyMethod('password')}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      passcodeVerifyMethod === 'password'
                        ? 'bg-white dark:bg-slate-800 text-[#001B40] dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Account Password
                  </button>
                </div>
              </div>
            )}

            {user?.hasPasscode && passcodeVerifyMethod === 'passcode' ? (
              <PasscodeInput
                idPrefix="security-current-passcode"
                label="Current 6-Digit Passcode"
                value={passcodeCurrentCode}
                onChange={setPasscodeCurrentCode}
                disabled={isSavingPasscode}
              />
            ) : (
              <Input
                id="security-passcode-current-password"
                label="Current Account Password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="Confirm your account password"
                leftAdornment={<Lock className="w-4 h-4" />}
                value={passcodeCurrentPassword}
                onChange={(e) => setPasscodeCurrentPassword(e.target.value)}
              />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <PasscodeInput
                idPrefix="security-new-passcode"
                label={user?.hasPasscode ? 'New 6-Digit Passcode' : 'Create 6-Digit Passcode'}
                value={newPasscode}
                onChange={setNewPasscode}
                disabled={isSavingPasscode}
              />

              <PasscodeInput
                idPrefix="security-confirm-passcode"
                label="Confirm 6-Digit Passcode"
                value={confirmNewPasscode}
                onChange={setConfirmNewPasscode}
                disabled={isSavingPasscode}
                error={
                  confirmNewPasscode.length === 6 && confirmNewPasscode !== newPasscode
                    ? 'Passcodes do not match.'
                    : null
                }
              />
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {user?.hasBiometrics
                  ? 'Biometrics will be requested first on transfers and unlocks, with your 6-digit passcode as an alternative.'
                  : 'Your 6-digit passcode will be requested before executing transfers and to unlock after 5 minutes away.'}
              </p>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isSavingPasscode}
              >
                {user?.hasPasscode ? 'Update 6-Digit Passcode' : 'Set 6-Digit Passcode'}
              </Button>
            </div>
          </form>
        </Card>

        {/* 2. PASSWORD ROTATION */}
        <Card padding="lg" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 rounded-xl shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                  Change Password
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Update your scrypt-hashed account password. Other active sessions are signed out automatically.
                </p>
              </div>
            </div>
            <Badge variant="emerald" size="sm" dot>
              Scrypt Protected
            </Badge>
          </div>

          {passwordSuccess && (
            <AlertBanner
              variant="success"
              title="Password Updated"
              onDismiss={() => setPasswordSuccess(null)}
            >
              {passwordSuccess}
            </AlertBanner>
          )}

          {passwordError && (
            <AlertBanner
              variant="error"
              title="Password Change Failed"
              onDismiss={() => setPasswordError(null)}
            >
              {passwordError}
            </AlertBanner>
          )}

          <form onSubmit={handleRequestPasswordSubmit} noValidate className="space-y-4">
            <Input
              id="security-current-password"
              label="Current Password"
              type={showCurrent ? 'text' : 'password'}
              required
              autoComplete="current-password"
              placeholder="Enter current password"
              leftAdornment={<Lock className="w-4 h-4" />}
              rightAdornment={
                <button
                  type="button"
                  onClick={() => setShowCurrent((prev) => !prev)}
                  aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                  className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="security-new-password"
                label="New Password"
                type={showNew ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Enter new password"
                leftAdornment={<Lock className="w-4 h-4" />}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowNew((prev) => !prev)}
                    aria-label={showNew ? 'Hide new password' : 'Show new password'}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                }
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />

              <Input
                id="security-confirm-password"
                label="Confirm New Password"
                type={showNew ? 'text' : 'password'}
                required
                autoComplete="new-password"
                placeholder="Confirm new password"
                leftAdornment={<Lock className="w-4 h-4" />}
                value={confirmPassword}
                error={
                  confirmPassword.length > 0 && confirmPassword !== newPassword
                    ? 'Passwords do not match.'
                    : undefined
                }
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>

            {newPassword.length > 0 && (
              <div className="p-3.5 bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Password Strength
                  </span>
                  <span className="font-bold text-[#001B40] dark:text-white">
                    {passwordStrength.label}
                  </span>
                </div>
                <div className="flex gap-1 h-1.5 w-full bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      passwordStrength.score === 1
                        ? 'w-1/4 bg-rose-500'
                        : passwordStrength.score === 2
                          ? 'w-2/4 bg-amber-500'
                          : passwordStrength.score === 3
                            ? 'w-3/4 bg-yellow-500'
                            : passwordStrength.score >= 4
                              ? 'w-full bg-emerald-500'
                              : 'w-0'
                    }`}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordStrength.criteria.length
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : ''
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>8+ characters</span>
                  </div>
                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordStrength.criteria.uppercase &&
                      passwordStrength.criteria.lowercase
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : ''
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Upper &amp; lower</span>
                  </div>
                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordStrength.criteria.number
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : ''
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>1 number</span>
                  </div>
                  <div
                    className={`flex items-center gap-1.5 ${
                      passwordStrength.criteria.special
                        ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                        : ''
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>1 special symbol</span>
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Updating your password automatically revokes all other active sessions.
              </p>
              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isChangingPassword}
              >
                Update Password
              </Button>
            </div>
          </form>
        </Card>

        {/* 3. ACTIVE SESSIONS MANAGEMENT */}
        <Card id="security-sessions" padding="lg" className="space-y-5 scroll-mt-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-xl shrink-0">
                <Laptop className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                  Active Sessions
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Review signed-in browser sessions and revoke access from devices you no longer recognize.
                </p>
              </div>
            </div>

            {otherSessionsCount > 0 && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => setConfirmRevokeAllOpen(true)}
                leftIcon={<LogOut className="w-3.5 h-3.5" />}
              >
                Sign Out Other Sessions ({otherSessionsCount})
              </Button>
            )}
          </div>

          {sessionSuccess && (
            <AlertBanner variant="success" onDismiss={() => setSessionSuccess(null)}>
              {sessionSuccess}
            </AlertBanner>
          )}

          {sessionError && (
            <AlertBanner variant="error" onDismiss={() => setSessionError(null)}>
              {sessionError}
            </AlertBanner>
          )}

          {isLoadingSessions ? (
            <LoadingState variant="skeleton" rows={2} compact label="Loading active sessions…" />
          ) : sessions.length === 0 ? (
            <EmptyState
              compact
              icon={<Laptop className="w-5 h-5" />}
              title="No active sessions found"
              description="Refresh your security status if you expected to see your current session."
              action={
                <Button type="button" variant="outline" size="sm" onClick={loadData}>
                  Refresh
                </Button>
              }
            />
          ) : (
            <ul className="space-y-3">
              {sessions.map((sess) => (
                <li
                  key={sess.sessionId}
                  className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    sess.isCurrent
                      ? 'bg-blue-50/50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-900/70'
                      : 'bg-[#F8FAFC] dark:bg-[#081020] border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#001B40] dark:text-white">
                        {formatUserAgentSummary(sess.userAgent)}
                      </span>
                      {sess.isCurrent && (
                        <Badge variant="blue" size="sm" dot>
                          Current Session
                        </Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono tabular-nums">
                      <span>IP: {sess.ipAddress || 'Unavailable'}</span>
                      <span aria-hidden="true">·</span>
                      <span>Last active: {formatSessionDateTime(sess.lastActiveAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>Started: {formatSessionDateTime(sess.createdAt)}</span>
                    </div>
                  </div>

                  {!sess.isCurrent && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPendingRevokeSession(sess)}
                      className="self-start sm:self-center"
                    >
                      Revoke Session
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* 4. HONEST DISCLOSURE FOR ADDITIONAL MFA / ROADMAP CONTROLS */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-xl shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                  Additional Two-Factor Methods (TOTP / SMS)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Secondary recovery channels planned alongside hardware WebAuthn passkeys.
                </p>
              </div>
            </div>
            <Badge variant="amber" size="sm">
              Not Yet Operational
            </Badge>
          </div>

          <div className="p-4 bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold text-[#001B40] dark:text-white">
                WebAuthn biometric passkeys are live above.
              </strong>{' '}
              Authenticator-app (TOTP) one-time codes, SMS OTP backup codes, and automated device/location risk alerts are not enabled in this release.
            </div>
          </div>
        </Card>

        {/* 5. SECURITY ACTIVITY LOG */}
        <SecurityActivityLogCard
          events={securityEvents}
          isLoading={isLoadingEvents}
          error={eventsError}
          onRefresh={loadData}
        />

        {/* CONFIRMATION DIALOGS */}
        <ConfirmDialog
          isOpen={confirmPasswordDialogOpen}
          onClose={() => setConfirmPasswordDialogOpen(false)}
          onConfirm={handleConfirmPasswordChange}
          title="Confirm Password Change"
          description="Your account password will be rotated immediately."
          confirmLabel="Update Password"
          isConfirming={isChangingPassword}
        >
          <p>
            Updating your password will sign out all other active sessions on other browsers or devices. Your current session will remain signed in.
          </p>
        </ConfirmDialog>

        <ConfirmDialog
          isOpen={pendingRevokeSession !== null}
          onClose={() => setPendingRevokeSession(null)}
          onConfirm={handleConfirmRevokeSingle}
          title="Revoke Active Session?"
          description="That browser or device will be signed out immediately."
          confirmLabel="Revoke Session"
          variant="danger"
          isConfirming={isRevokingSession}
        >
          {pendingRevokeSession && (
            <div className="space-y-1 text-xs p-3 rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-800">
              <div className="font-bold text-[#001B40] dark:text-white">
                {formatUserAgentSummary(pendingRevokeSession.userAgent)}
              </div>
              <div className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                IP: {pendingRevokeSession.ipAddress || 'Unavailable'} · Last active{' '}
                {formatSessionDateTime(pendingRevokeSession.lastActiveAt)}
              </div>
            </div>
          )}
        </ConfirmDialog>

        <ConfirmDialog
          isOpen={confirmRevokeAllOpen}
          onClose={() => setConfirmRevokeAllOpen(false)}
          onConfirm={handleConfirmRevokeAllOther}
          title="Sign Out All Other Sessions?"
          description={`This will immediately sign out ${otherSessionsCount} other active ${
            otherSessionsCount === 1 ? 'session' : 'sessions'
          }.`}
          confirmLabel="Sign Out Other Sessions"
          variant="danger"
          isConfirming={isRevokingSession}
        >
          <p>
            Every signed-in browser other than this one will need to authenticate again with your password or biometric passkey.
          </p>
        </ConfirmDialog>
      </div>
    </AppShell>
  );
};
