/**
 * Beyond Financials - Final-Step Transaction Authorization Modal
 *
 * Enforces strict authorization priority before executing outgoing funds transfers:
 * - Users WITH registered biometrics: Biometrics is ALWAYS the first/primary option,
 *   with the 6-digit passcode available as an alternative.
 * - Users WITHOUT registered biometrics: Prompts ONLY for the 6-digit passcode.
 * - Legacy accounts without a passcode yet: Guides inline 1-step passcode setup.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../../providers/AuthProvider';
import { PasscodeInput } from '../ui/PasscodeInput';
import { Button } from '../ui/Button';
import { performBiometricStepUp } from '../../utils/webauthn';

export interface TransactionAuthProof {
  passcode?: string;
  authorizationToken?: string;
}

interface TransactionAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  recipientName: string;
  recipientDetail: string;
  amountFormatted: string;
  isSubmitting: boolean;
  serverError?: string | null;
  onClearServerError?: () => void;
  onAuthorized: (proof: TransactionAuthProof) => Promise<void> | void;
}

export const TransactionAuthModal: React.FC<TransactionAuthModalProps> = ({
  isOpen,
  onClose,
  title = 'Authorize Transaction',
  recipientName,
  recipientDetail,
  amountFormatted,
  isSubmitting,
  serverError,
  onClearServerError,
  onAuthorized,
}) => {
  const { user, setOrChangePasscode } = useAuth();
  const hasBiometrics = Boolean(user?.hasBiometrics);
  const hasPasscode = Boolean(user?.hasPasscode);

  const [mode, setMode] = useState<'biometrics' | 'passcode'>(
    hasBiometrics ? 'biometrics' : 'passcode'
  );
  const [passcode, setPasscode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [isBiometricPending, setIsBiometricPending] = useState(false);

  // Inline setup state for pre-feature legacy accounts without a passcode yet
  const [setupPassword, setSetupPassword] = useState('');
  const [setupPasscode, setSetupPasscode] = useState('');
  const [setupConfirmPasscode, setSetupConfirmPasscode] = useState('');
  const [isSettingUpPasscode, setIsSettingUpPasscode] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMode(hasBiometrics ? 'biometrics' : 'passcode');
      setPasscode('');
      setLocalError(null);
      setSetupPassword('');
      setSetupPasscode('');
      setSetupConfirmPasscode('');
      onClearServerError?.();
    }
  }, [isOpen, hasBiometrics]);

  useEffect(() => {
    if (serverError) {
      setPasscode('');
    }
  }, [serverError]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting && !isBiometricPending) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isSubmitting, isBiometricPending, onClose]);

  if (!isOpen) return null;

  const activeError = localError || serverError || null;
  const isBusy = isSubmitting || isBiometricPending || isSettingUpPasscode;

  const handleBiometricAuthorize = async () => {
    setLocalError(null);
    onClearServerError?.();
    setIsBiometricPending(true);
    try {
      const result = await performBiometricStepUp('TRANSACTION');
      if (!result.authorizationToken) {
        throw new Error('Biometric verification did not return an authorization token.');
      }
      await onAuthorized({ authorizationToken: result.authorizationToken });
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Biometric verification failed. Try again or use your 6-digit passcode.'
      );
    } finally {
      setIsBiometricPending(false);
    }
  };

  const handlePasscodeSubmit = async (e?: React.FormEvent, completedValue?: string) => {
    if (e) e.preventDefault();
    const code = completedValue ?? passcode;
    setLocalError(null);
    onClearServerError?.();

    if (!/^\d{6}$/.test(code)) {
      setLocalError('Please enter your 6-digit numeric passcode.');
      return;
    }

    await onAuthorized({ passcode: code });
  };

  const handleLegacySetupPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    onClearServerError?.();

    if (!setupPassword) {
      setLocalError('Please enter your current account password.');
      return;
    }
    if (!/^\d{6}$/.test(setupPasscode)) {
      setLocalError('Please create a 6-digit numeric passcode.');
      return;
    }
    if (setupPasscode !== setupConfirmPasscode) {
      setLocalError('Passcodes do not match.');
      return;
    }

    setIsSettingUpPasscode(true);
    try {
      const res = await setOrChangePasscode({
        currentPassword: setupPassword,
        newPasscode: setupPasscode,
        confirmPasscode: setupConfirmPasscode,
      });
      if (!res.success) {
        setLocalError(res.message);
        return;
      }
      // Proceed immediately with the newly created passcode
      await onAuthorized({ passcode: setupPasscode });
    } catch {
      setLocalError('Unable to save your passcode. Please try again.');
    } finally {
      setIsSettingUpPasscode(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#001B40]/75 dark:bg-slate-950/85 backdrop-blur-xs transition-opacity"
        onClick={() => {
          if (!isBusy) onClose();
        }}
        aria-hidden="true"
      />

      {/* Modal Panel */}
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-[#0C172B] rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#001B40] text-[#FBBF24] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="tx-auth-modal-title"
                className="font-display text-base sm:text-lg font-bold text-[#001B40] dark:text-white"
              >
                {title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {mode === 'biometrics' && hasBiometrics
                  ? 'Confirm with biometrics to execute this transfer.'
                  : 'Enter your 6-digit security passcode to complete this transfer.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close authorization dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Transfer Summary Strip */}
        <div className="px-6 py-3.5 bg-slate-50 dark:bg-[#081020] border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#001B40] dark:text-white truncate">
              {recipientName}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              {recipientDetail}
            </div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Total Debit
            </div>
            <div className="text-base font-black font-mono tabular-nums text-[#0046AD] dark:text-[#60A5FA]">
              {amountFormatted}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {activeError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span className="font-semibold leading-relaxed">{activeError}</span>
            </div>
          )}

          {/* OPTION 1 (PRIMARY FOR BIOMETRIC USERS): BIOMETRICS FIRST */}
          {mode === 'biometrics' && hasBiometrics ? (
            <div className="space-y-5 text-center">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/80 dark:border-blue-800/70 text-[#0046AD] dark:text-blue-400 flex items-center justify-center">
                <Fingerprint className="w-8 h-8" aria-hidden="true" />
              </div>

              <div className="space-y-1">
                <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
                  Verify with Your Biometrics
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                  Use Face ID, Touch ID, Windows Hello, or Android Biometrics to authorize this transfer immediately.
                </p>
              </div>

              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isBiometricPending || isSubmitting}
                onClick={handleBiometricAuthorize}
                leftIcon={<Fingerprint className="w-4 h-4" />}
              >
                {isBiometricPending
                  ? 'Waiting for Biometric Sensor...'
                  : isSubmitting
                    ? 'Executing Transfer...'
                    : 'Authorize with Biometrics'}
              </Button>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setMode('passcode');
                    setLocalError(null);
                    onClearServerError?.();
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Use 6-Digit Passcode instead</span>
                </button>
              </div>
            </div>
          ) : !hasPasscode ? (
            /* LEGACY FALLBACK: CREATE PASSCODE INLINE */
            <form onSubmit={handleLegacySetupPasscode} className="space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                Your account doesn&apos;t have a 6-digit security passcode yet. Create one now to protect and authorize your transfers.
              </div>

              <div>
                <label
                  htmlFor="tx-setup-password"
                  className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5"
                >
                  Confirm Account Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="tx-setup-password"
                    type="password"
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Enter your account password"
                    className="block w-full pl-10 pr-3 py-2.5 bg-slate-50 dark:bg-[#081020] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                  />
                </div>
              </div>

              <PasscodeInput
                idPrefix="tx-setup-new"
                label="Create 6-Digit Passcode"
                value={setupPasscode}
                onChange={setSetupPasscode}
                disabled={isBusy}
              />

              <PasscodeInput
                idPrefix="tx-setup-confirm"
                label="Confirm 6-Digit Passcode"
                value={setupConfirmPasscode}
                onChange={setSetupConfirmPasscode}
                disabled={isBusy}
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isSettingUpPasscode || isSubmitting}
              >
                Save Passcode &amp; Authorize Transfer
              </Button>
            </form>
          ) : (
            /* 6-DIGIT PASSCODE AUTHORIZATION (ONLY OPTION IF NO BIOMETRICS; ALTERNATIVE IF BIOMETRICS ENROLLED) */
            <form onSubmit={(e) => handlePasscodeSubmit(e)} className="space-y-5">
              <div className="pt-1">
                <PasscodeInput
                  idPrefix="tx-auth-passcode"
                  label="6-Digit Security Passcode"
                  value={passcode}
                  onChange={(val) => {
                    setPasscode(val);
                    if (localError) setLocalError(null);
                    if (serverError) onClearServerError?.();
                  }}
                  disabled={isBusy}
                  autoFocus
                  centered
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isSubmitting}
                disabled={passcode.length !== 6 || isBusy}
                leftIcon={<Lock className="w-4 h-4" />}
              >
                {isSubmitting ? 'Executing Transfer...' : 'Confirm & Authorize'}
              </Button>

              {hasBiometrics && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-center">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setMode('biometrics');
                      setLocalError(null);
                      onClearServerError?.();
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    <span>Use Biometrics instead</span>
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
