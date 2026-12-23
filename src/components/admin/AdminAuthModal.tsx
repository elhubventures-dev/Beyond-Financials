/**
 * Beyond Financials - Administrative Access & Restricted Break-Glass Modal
 *
 * Security & UX Policy:
 * - Staff RBAC session authentication is ALWAYS the primary access path.
 * - ADMIN_API_KEY is NEVER presented as an ordinary alternative to staff authentication.
 * - Queries GET /api/admin/auth/access-policy on open and hides break-glass controls
 *   completely whenever backend policy makes emergency break-glass unavailable.
 * - Even when break-glass is enabled on the server, it remains collapsed behind an
 *   explicit restricted override disclosure and transmits the key strictly via the
 *   `x-admin-key` HTTP header (never in URLs, logs, browser storage, or JSON bodies).
 */

import React, { useEffect, useState } from 'react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Button } from '../ui/Button';
import {
  ShieldAlert,
  Lock,
  ArrowRight,
  UserCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  LogOut,
} from 'lucide-react';
import { apiFetch } from '../../utils/apiSession';

interface AdminAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (adminKey: string) => void;
  verifyEndpoint?: string;
  title?: string;
  subtitle?: string;
  requiredRolesHint?: string;
  initialNotice?: string | null;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  onClose,
  onAuthenticated,
  verifyEndpoint = '/api/admin/auth/verify',
  title = 'Administrator Lead Access',
  subtitle = 'Administrative authorization required to inspect and manage prospective acquisition leads.',
  requiredRolesHint = 'an authorized Beyond Financials staff account',
  initialNotice = null,
}) => {
  const { user, isAuthenticated, logout } = useAuth();

  const [adminKey, setAdminKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [breakGlassAvailable, setBreakGlassAvailable] = useState<boolean>(false);
  const [policyLoaded, setPolicyLoaded] = useState<boolean>(false);
  const [showBreakGlassForm, setShowBreakGlassForm] = useState<boolean>(false);

  // Reset ephemeral secret state and inspect live server break-glass policy whenever opened
  useEffect(() => {
    if (!isOpen) {
      setAdminKey('');
      setError(null);
      setShowBreakGlassForm(false);
      return;
    }

    let cancelled = false;
    setPolicyLoaded(false);
    setBreakGlassAvailable(false);
    setShowBreakGlassForm(false);
    setError(null);

    apiFetch('/api/admin/auth/access-policy', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (cancelled) return;
        const available = Boolean(payload?.success && payload?.data?.breakGlassAvailable === true);
        setBreakGlassAvailable(available);
      })
      .catch(() => {
        if (!cancelled) {
          // Fail closed: keep break-glass hidden if policy cannot be verified
          setBreakGlassAvailable(false);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setPolicyLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleClose = () => {
    setAdminKey('');
    setError(null);
    setShowBreakGlassForm(false);
    onClose();
  };

  const handleSubmitBreakGlass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!breakGlassAvailable) {
      setError('Emergency break-glass access is disabled by server policy.');
      return;
    }

    const trimmedKey = adminKey.trim();
    if (!trimmedKey) {
      setError('Please enter the emergency break-glass key.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const response = await apiFetch(verifyEndpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': trimmedKey,
        },
        // Never duplicate the secret key into URLs or request JSON bodies
        body: JSON.stringify({}),
      });

      const data = await response.json().catch(() => ({}));

      if (typeof data?.data?.breakGlassAvailable === 'boolean') {
        setBreakGlassAvailable(data.data.breakGlassAvailable);
      }

      if (response.ok && data.success) {
        setAdminKey('');
        setShowBreakGlassForm(false);
        onAuthenticated(trimmedKey);
        onClose();
      } else {
        setError(data.message || 'Emergency break-glass authorization was rejected.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Unable to verify administrative authorization.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    setAdminKey('');
    setError(null);
    onClose();
    await logout();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      subtitle={subtitle}
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* Primary Staff Session Authentication Guidance */}
        <div className="p-4 bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-900/60 rounded-xl flex items-start gap-3 text-xs text-blue-900 dark:text-blue-200">
          <UserCheck
            className="w-4 h-4 text-[#0046AD] dark:text-blue-400 flex-shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <p className="font-bold text-[#001B40] dark:text-white">
              Staff Session Authentication Required
            </p>
            {isAuthenticated && user ? (
              <p className="text-blue-900/90 dark:text-blue-200/90 leading-relaxed">
                You are currently signed in as{' '}
                <span className="font-semibold text-[#001B40] dark:text-white">{user.email}</span>,
                which does not hold the required permissions for this desk. Sign in with{' '}
                {requiredRolesHint} to continue.
              </p>
            ) : (
              <p className="text-blue-900/90 dark:text-blue-200/90 leading-relaxed">
                Sign in with {requiredRolesHint} to access this desk using an audited, cookie-backed
                staff session. If no Super Admin has been configured yet, complete{' '}
                <Link
                  to="/admin/setup"
                  onClick={handleClose}
                  className="font-bold underline hover:text-[#0046AD] dark:hover:text-white"
                >
                  initial Super Admin setup
                </Link>
                .
              </p>
            )}
          </div>
        </div>

        {initialNotice && !error && (
          <div className="p-3.5 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-xl flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle
              className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{initialNotice}</span>
          </div>
        )}

        {error && (
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 rounded-xl flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
            <ShieldAlert
              className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        {/* Primary Action Row */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          {isAuthenticated ? (
            <Button
              variant="primary"
              size="md"
              type="button"
              onClick={handleSwitchAccount}
              leftIcon={<LogOut className="w-4 h-4" aria-hidden="true" />}
              className="w-full sm:flex-1"
            >
              Sign Out & Switch Staff Account
            </Button>
          ) : (
            <Link
              to="/login"
              onClick={handleClose}
              className="w-full sm:flex-1 min-h-[42px] px-4 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#00368A] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span>Sign In with Staff Account</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          )}
          <Button variant="ghost" size="md" type="button" onClick={handleClose}>
            Cancel
          </Button>
        </div>

        {/* Restricted Emergency Break-Glass Section */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          {!policyLoaded ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              Checking administrative access policy...
            </p>
          ) : !breakGlassAvailable ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5 leading-relaxed">
              <Lock className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Emergency break-glass key access is disabled by server policy. Staff account
                authentication is required.
              </span>
            </p>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  setShowBreakGlassForm((prev) => !prev);
                  setError(null);
                }}
                aria-expanded={showBreakGlassForm}
                className="w-full flex items-center justify-between text-left text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white py-1 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  Emergency Break-Glass Override (Restricted)
                </span>
                {showBreakGlassForm ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              {showBreakGlassForm && (
                <form onSubmit={handleSubmitBreakGlass} className="space-y-3 pt-1">
                  <div className="p-3 bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 rounded-xl text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                    <strong>Restricted incident-response use only.</strong> Every break-glass
                    attempt is recorded in the security audit trail. Once an active Super Admin
                    exists, break-glass keys are blocked from financial mutations, decrypted KYC
                    document downloads, and all staff-management operations.
                  </div>

                  <Input
                    id="admin-auth-key-input"
                    label="Emergency Break-Glass Key"
                    type="password"
                    autoComplete="off"
                    required
                    placeholder="Enter server break-glass key..."
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    helperText="Held strictly in page memory; never written to browser storage, URLs, or logs."
                  />

                  <div className="flex items-center justify-end">
                    <Button
                      variant="secondary"
                      size="sm"
                      type="submit"
                      isLoading={isLoading}
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                    >
                      Verify Emergency Break-Glass
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
