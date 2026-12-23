/**
 * Beyond Financials - One-Time First-Run Super Admin Setup Page
 * Route: /admin/setup
 *
 * Security Controls:
 * - Only available while zero ADMIN / SUPER_ADMIN accounts exist in the database.
 * - Requires server ADMIN_API_KEY whenever configured in Settings -> Secrets.
 * - Atomically locks itself immediately after the first Super Admin is claimed.
 */

import React, { useEffect, useState } from 'react';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { ShieldCheck, Lock, AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';

export const AdminSetupPage: React.FC = () => {
  const { bootstrapAdmin } = useAuth();
  const { navigate } = useRouter();

  const [checking, setChecking] = useState(true);
  const [available, setAvailable] = useState(false);
  const [requiresAdminKey, setRequiresAdminKey] = useState(true);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+234');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [adminKey, setAdminKey] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch('/api/auth/admin-bootstrap/status')
      .then((res) => res.json())
      .then((payload) => {
        if (!active) return;
        if (payload?.success && payload.data) {
          setAvailable(Boolean(payload.data.available));
          setRequiresAdminKey(Boolean(payload.data.requiresAdminKey));
        }
      })
      .catch(() => {
        if (active) setError('Unable to check Super Admin setup status.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await bootstrapAdmin({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        confirmPassword,
        adminKey: requiresAdminKey ? adminKey.trim() : undefined,
      });

      if (res.success) {
        navigate('/app', { replace: true });
      } else {
        setError(res.message);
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
          {checking ? (
            <div className="py-10 text-center space-y-2">
              <RefreshCw className="w-5 h-5 text-[#0046AD] dark:text-blue-400 animate-spin mx-auto" />
              <p className="text-xs text-slate-500 dark:text-slate-400">Checking Super Admin setup status...</p>
            </div>
          ) : !available ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h1 className="font-display text-lg font-extrabold text-[#001B40] dark:text-white">
                  Super Admin Setup Locked
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                  An administrator account has already been configured on this database. Sign in at{' '}
                  <span className="font-mono">/login</span> with your administrator credentials.
                </p>
              </div>
              <div className="pt-2">
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0046AD] text-white text-xs font-bold hover:bg-[#00368A] transition-colors"
                >
                  <span>Go to Sign In</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h1 className="font-display text-xl font-extrabold text-[#001B40] dark:text-white tracking-tight">
                  One-Time Super Admin Setup
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Create your primary RBAC Super Admin login (or enter the email and current password of an existing registered account to promote it). This page locks permanently once completed.
                </p>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {requiresAdminKey && (
                  <Input
                    id="setup-admin-key"
                    label="Server ADMIN_API_KEY"
                    type="password"
                    required
                    placeholder="Enter ADMIN_API_KEY from Settings -> Secrets"
                    value={adminKey}
                    onChange={(e) => setAdminKey(e.target.value)}
                    helperText="Authorizes one-time creation of the Super Admin account."
                  />
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="setup-first-name"
                    label="First Name"
                    type="text"
                    required
                    placeholder="Elvis"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                  <Input
                    id="setup-last-name"
                    label="Last Name"
                    type="text"
                    required
                    placeholder="Ndikum"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </div>

                <Input
                  id="setup-email"
                  label="Admin Email Address"
                  type="email"
                  required
                  placeholder="admin@beyondfinancials.ng"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />

                <Input
                  id="setup-phone"
                  label="International Phone Number"
                  type="tel"
                  required
                  placeholder="+2348012345678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="setup-password"
                    label="Password"
                    type="password"
                    required
                    placeholder="Min 10 chars, mixed case + symbol"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Input
                    id="setup-confirm-password"
                    label="Confirm Password"
                    type="password"
                    required
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>

                <div className="pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    isLoading={isSubmitting}
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Claim Super Admin &amp; Sign In
                  </Button>
                </div>
              </form>

              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Unlocks Admin Command &amp; Desks</span>
                </span>
                <Link to="/login" className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline">
                  Back to Sign In
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
