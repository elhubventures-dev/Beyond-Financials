/**
 * Beyond Financials - 5-Minute Step-Up Password Confirmation Modal
 *
 * Enforces session-bound step-up password verification (`POST /api/auth/reauthenticate`)
 * before executing sensitive staff-management or SUPER_ADMIN governance actions.
 */

import React, { useEffect, useState } from 'react';
import { useAuth } from '../../../providers/AuthProvider';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { AlertTriangle, Clock, Lock, ShieldCheck, X } from 'lucide-react';

export interface StepUpReauthModalProps {
  isOpen: boolean;
  actionLabel?: string;
  onClose: () => void;
  onConfirmed: () => void;
}

export const StepUpReauthModal: React.FC<StepUpReauthModalProps> = ({
  isOpen,
  actionLabel,
  onClose,
  onConfirmed,
}) => {
  const { user, reauthenticate } = useAuth();
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPassword('');
      setError(null);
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

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!password) {
      setError('Enter your current password to confirm your identity.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await reauthenticate(password);
      setPassword('');
      if (result.success) {
        onConfirmed();
      } else {
        setError(result.message || 'Password verification failed.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="step-up-reauth-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-[2px]"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-md bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="step-up-reauth-title"
                className="font-display text-base font-bold text-[#001B40] dark:text-white truncate"
              >
                Confirm Your Password
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                5-minute session-bound security check
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close password confirmation modal"
            className="min-h-[40px] min-w-[40px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {actionLabel ? (
              <p>
                Re-enter your password to authorize{' '}
                <span className="font-semibold text-[#001B40] dark:text-white">{actionLabel}</span>.
              </p>
            ) : (
              <p>
                Sensitive staff administration and Super Admin governance actions require recent password verification on this session.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
                Valid for 5 minutes (300s max)
              </span>
              <span aria-hidden="true">·</span>
              <span>Bound to this browser session only</span>
            </div>
          </div>

          {user?.email && (
            <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Signed in as</span>
              <span className="font-mono font-medium text-[#001B40] dark:text-white truncate">
                {user.email}
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <Input
            id="step-up-reauth-password"
            label="Current Password"
            type="password"
            required
            autoComplete="current-password"
            autoFocus
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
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
              leftIcon={<ShieldCheck className="w-4 h-4" aria-hidden="true" />}
            >
              Confirm &amp; Continue
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
