/**
 * Beyond Financials - 5-Minute Away / Inactivity Lock Screen Overlay
 *
 * Triggered automatically whenever an authenticated user leaves the app or is
 * inactive for more than 5 minutes:
 * - Users WITH registered biometrics: Biometrics is ALWAYS presented first,
 *   with the 6-digit passcode available as an alternative option.
 * - Users WITHOUT registered biometrics: Prompts ONLY for the 6-digit passcode.
 * - Legacy pre-passcode accounts: Allows unlocking with account password.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { BrandLogo } from '../ui/BrandLogo';
import { PasscodeInput } from '../ui/PasscodeInput';
import { Button } from '../ui/Button';
import { UserAvatar } from '../ui/UserAvatar';

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}${'*'.repeat(Math.min(5, Math.max(2, local.length - 2)))}@${domain}`;
}

export const AppLockOverlay: React.FC = () => {
  const {
    user,
    isAuthenticated,
    isAppLocked,
    unlockWithBiometrics,
    unlockWithPasscode,
    unlockWithPassword,
    logout,
  } = useAuth();

  const hasBiometrics = Boolean(user?.hasBiometrics);
  const hasPasscode = Boolean(user?.hasPasscode);

  const [mode, setMode] = useState<'biometrics' | 'passcode'>(
    hasBiometrics ? 'biometrics' : 'passcode'
  );
  const [passcode, setPasscode] = useState('');
  const [legacyPassword, setLegacyPassword] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isAppLocked) {
      setMode(hasBiometrics ? 'biometrics' : 'passcode');
      setPasscode('');
      setLegacyPassword('');
      setErrorMessage(null);
    }
  }, [isAppLocked, hasBiometrics]);

  // Prevent background scrolling while locked
  useEffect(() => {
    if (!isAuthenticated || !isAppLocked) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isAuthenticated, isAppLocked]);

  if (!isAuthenticated || !isAppLocked || !user) {
    return null;
  }

  const handleBiometricUnlock = async () => {
    setErrorMessage(null);
    setIsVerifying(true);
    try {
      const res = await unlockWithBiometrics();
      if (!res.success) {
        setErrorMessage(res.message);
      }
    } catch {
      setErrorMessage('Biometric verification failed. Please try again or use your 6-digit passcode.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handlePasscodeUnlock = async (e?: React.FormEvent, completedCode?: string) => {
    if (e) e.preventDefault();
    const code = completedCode ?? passcode;
    setErrorMessage(null);

    if (!/^\d{6}$/.test(code)) {
      setErrorMessage('Please enter your 6-digit numeric passcode.');
      return;
    }

    setIsVerifying(true);
    try {
      const res = await unlockWithPasscode(code);
      if (!res.success) {
        setErrorMessage(res.message);
        setPasscode('');
      }
    } catch {
      setErrorMessage('Unable to verify your passcode right now. Please try again.');
      setPasscode('');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleLegacyPasswordUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!legacyPassword) {
      setErrorMessage('Please enter your account password to unlock.');
      return;
    }

    setIsVerifying(true);
    try {
      const res = await unlockWithPassword(legacyPassword);
      if (!res.success) {
        setErrorMessage(res.message);
        setLegacyPassword('');
      }
    } catch {
      setErrorMessage('Unable to verify your password. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-lock-title"
      className="fixed inset-0 z-[100] bg-[#001B40]/95 dark:bg-[#040A16]/98 backdrop-blur-md flex flex-col items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-md space-y-6">
        {/* Brand */}
        <div className="flex justify-center">
          <BrandLogo size="md" variant="white" />
        </div>

        {/* Lock Card */}
        <div className="bg-white dark:bg-[#0C172B] rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 space-y-6">
          {/* Identity Summary */}
          <div className="text-center space-y-2.5">
            <UserAvatar
              firstName={user.firstName}
              lastName={user.lastName}
              avatarUrl={user.avatarUrl}
              className="w-14 h-14 mx-auto rounded-2xl bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-lg shadow-sm"
            />
            <div>
              <h1
                id="app-lock-title"
                className="font-display text-xl font-bold text-[#001B40] dark:text-white"
              >
                Welcome back, {user.firstName}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                {maskEmailAddress(user.email)}
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 dark:bg-[#081020] border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <Lock className="w-3 h-3 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
              <span>Locked after 5 minutes away</span>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{errorMessage}</span>
            </div>
          )}

          {/* BIOMETRICS FIRST (ONLY WHEN USER HAS REGISTERED BIOMETRICS) */}
          {mode === 'biometrics' && hasBiometrics ? (
            <div className="space-y-4 text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 text-[#0046AD] dark:text-blue-400 flex items-center justify-center">
                <Fingerprint className="w-8 h-8" aria-hidden="true" />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Verify with your biometrics to resume your Beyond Financials session.
              </p>

              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isVerifying}
                onClick={handleBiometricUnlock}
                leftIcon={<Fingerprint className="w-4 h-4" />}
              >
                {isVerifying ? 'Waiting for Biometrics...' : 'Unlock with Biometrics'}
              </Button>

              {hasPasscode && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={() => {
                      setMode('passcode');
                      setErrorMessage(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Use 6-Digit Passcode instead</span>
                  </button>
                </div>
              )}
            </div>
          ) : hasPasscode ? (
            /* 6-DIGIT PASSCODE UNLOCK (ONLY OPTION IF NO BIOMETRICS; ALTERNATIVE IF BIOMETRICS ENROLLED) */
            <form onSubmit={(e) => handlePasscodeUnlock(e)} className="space-y-5">
              <PasscodeInput
                idPrefix="app-lock-passcode"
                label="Enter Your 6-Digit Passcode"
                value={passcode}
                onChange={(val) => {
                  setPasscode(val);
                  if (errorMessage) setErrorMessage(null);
                }}
                onComplete={(val) => {
                  void handlePasscodeUnlock(undefined, val);
                }}
                disabled={isVerifying}
                autoFocus
                centered
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isVerifying}
                disabled={passcode.length !== 6 || isVerifying}
                leftIcon={<Lock className="w-4 h-4" />}
              >
                {isVerifying ? 'Unlocking...' : 'Unlock Portal'}
              </Button>

              {hasBiometrics && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                  <button
                    type="button"
                    disabled={isVerifying}
                    onClick={() => {
                      setMode('biometrics');
                      setErrorMessage(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>Use Biometrics instead</span>
                  </button>
                </div>
              )}
            </form>
          ) : (
            /* LEGACY FALLBACK FOR ACCOUNTS WITHOUT PASSCODE YET */
            <form onSubmit={handleLegacyPasswordUnlock} className="space-y-4">
              <div>
                <label
                  htmlFor="app-lock-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Account Password
                </label>
                <input
                  id="app-lock-password"
                  type="password"
                  required
                  autoFocus
                  value={legacyPassword}
                  onChange={(e) => setLegacyPassword(e.target.value)}
                  placeholder="Enter your account password"
                  className="block w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#081020] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isVerifying}
              >
                {isVerifying ? 'Unlocking...' : 'Unlock with Password'}
              </Button>
            </form>
          )}

          {/* Sign Out / Switch Account Footer */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 text-center">
            <button
              type="button"
              disabled={isVerifying}
              onClick={() => {
                void logout();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign out &amp; switch account</span>
            </button>
          </div>
        </div>

        {/* Security Assurance */}
        <div className="flex items-center justify-center gap-2 text-xs text-blue-200/80">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Protected by Beyond Financials session security</span>
        </div>
      </div>
    </div>
  );
};
