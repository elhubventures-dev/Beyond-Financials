/**
 * Beyond Financials - Secure Login Page
 * Route: /login
 */

import React, { useState } from 'react';
import { Link, useRouter } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { PasscodeInput } from '../../components/ui/PasscodeInput';
import { PWAInstallButton } from '../../components/pwa/PWAInstallButton';
import { BiometricSupportStatus, detectBiometricSupport } from '../../utils/webauthn';
import { apiFetch } from '../../utils/apiSession';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Sparkles,
  Fingerprint,
  KeyRound,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { login, loginWithPasscode, loginWithBiometrics, isAuthenticated } = useAuth();
  const { navigate } = useRouter();

  const [authMode, setAuthMode] = useState<'passcode' | 'password'>('passcode');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [biometricSupport, setBiometricSupport] = useState<BiometricSupportStatus | null>(null);

  // If already authenticated, redirect to /app
  React.useEffect(() => {
    if (isAuthenticated) {
      navigate('/app', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  React.useEffect(() => {
    let active = true;
    detectBiometricSupport().then((status) => {
      if (active) setBiometricSupport(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    if (authMode === 'passcode') {
      if (!/^\d{6}$/.test(passcode)) {
        setErrorMessage('Please enter your 6-digit numeric passcode.');
        return;
      }
    } else if (!password) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res =
        authMode === 'passcode'
          ? await loginWithPasscode(email.trim(), passcode)
          : await login(email.trim(), password);
      if (res.success) {
        navigate('/app');
      } else {
        setErrorMessage(res.message);
        if (authMode === 'passcode') {
          setPasscode('');
        }
      }
    } catch {
      setErrorMessage('An unexpected error occurred during login. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBiometricSignIn = async () => {
    setErrorMessage(null);
    setIsBiometricLoading(true);
    try {
      const res = await loginWithBiometrics(email.trim() || undefined);
      if (res.success) {
        navigate('/app');
      } else {
        setErrorMessage(res.message);
      }
    } catch {
      setErrorMessage('Biometric sign-in could not be completed. Please try again or use your password.');
    } finally {
      setIsBiometricLoading(false);
    }
  };

  const [showDemoHelpers, setShowDemoHelpers] = useState<boolean>(false);
  const [adminBootstrapAvailable, setAdminBootstrapAvailable] = useState<boolean>(false);

  React.useEffect(() => {
    let active = true;
    apiFetch('/api/auth/admin-bootstrap/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (active && payload?.success && payload.data?.available) {
          setAdminBootstrapAvailable(true);
        }
      })
      .catch(() => {
        // Ignore non-critical bootstrap check
      });

    if (import.meta.env.DEV) {
      apiFetch('/api/health')
        .then((res) => (res.ok ? res.json() : null))
        .then((payload) => {
          if (!active || !payload?.data?.persistence) return;
          setShowDemoHelpers(payload.data.persistence.mode === 'memory');
        })
        .catch(() => {
          // Keep demo helpers hidden if health check cannot confirm in-memory mode.
        });
    }
    return () => {
      active = false;
    };
  }, []);

  const handleFillDemo = (demoType: 'customer' | 'admin') => {
    if (!showDemoHelpers) return;
    if (demoType === 'customer') {
      setEmail('customer@beyondfinancials.ng');
      setPassword('BeyondPass2026!');
      setPasscode('246810');
    } else {
      setAuthMode('password');
      setEmail('admin@beyondfinancials.ng');
      setPassword('AdminMaster2026!');
    }
    setErrorMessage(null);
  };

  const canUseBiometrics = Boolean(
    biometricSupport?.supported && biometricSupport?.isSecureContext
  );

  return (
    <div className="min-h-[calc(100vh-5rem)] flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-[#060D1B] transition-colors">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        {/* Brand Link */}
        <div className="flex justify-center mb-6">
          <Link to="/" className="inline-block focus:outline-none">
            <BrandLogo size="lg" />
          </Link>
        </div>

        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#001B40] dark:text-white tracking-tight">
            Sign in to Beyond Financials
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Access your secure customer identity portal
          </p>
        </div>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white dark:bg-[#0C172B] py-8 px-6 shadow-sm border border-slate-200/80 dark:border-slate-800 rounded-2xl sm:px-10">
          {/* Quick Demo Fillers for Local Development Only */}
          {showDemoHelpers && (
            <div className="mb-6 p-3.5 bg-blue-50/80 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 rounded-xl">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-blue-900 dark:text-blue-200 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Local Dev Credentials
                </span>
                <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">Dev mode only</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleFillDemo('customer')}
                  className="text-left px-2.5 py-1.5 bg-white dark:bg-[#081020] hover:bg-blue-100/50 dark:hover:bg-slate-800 border border-blue-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-blue-950 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <div className="font-bold text-[#0046AD] dark:text-blue-400">Retail Customer</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">customer@beyond...</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleFillDemo('admin')}
                  className="text-left px-2.5 py-1.5 bg-white dark:bg-[#081020] hover:bg-blue-100/50 dark:hover:bg-slate-800 border border-blue-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-blue-950 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  <div className="font-bold text-amber-800 dark:text-amber-400">Administrator</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">admin@beyond...</div>
                </button>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {errorMessage && (
            <div role="alert" className="mb-6 p-4 bg-red-50 dark:bg-rose-950/40 border border-red-200 dark:border-rose-900/70 rounded-xl flex items-start gap-3 text-red-800 dark:text-rose-200 text-sm animate-in fade-in">
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Authentication Method Switcher */}
          <div
            role="tablist"
            aria-label="Sign-in method"
            className="grid grid-cols-2 p-1 mb-5 rounded-xl bg-slate-100 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'passcode'}
              onClick={() => {
                setAuthMode('passcode');
                setErrorMessage(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                authMode === 'passcode'
                  ? 'bg-white dark:bg-[#132542] text-[#001B40] dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
              <span>6-Digit Passcode</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === 'password'}
              onClick={() => {
                setAuthMode('password');
                setErrorMessage(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                authMode === 'password'
                  ? 'bg-white dark:bg-[#132542] text-[#001B40] dark:text-white shadow-2xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
              <span>Password</span>
            </button>
          </div>

          {/* Login Form */}
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="email" className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <div className="relative rounded-xl shadow-2xs">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email webauthn"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="block w-full pl-10 pr-3 py-2.5 bg-slate-50 dark:bg-[#081020] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-[#0A1526] focus:outline-none focus:ring-2 focus:ring-[#0046AD] focus:border-transparent transition-all"
                />
              </div>
            </div>

            {authMode === 'passcode' ? (
              <div className="space-y-2">
                <PasscodeInput
                  idPrefix="login-passcode"
                  label="6-Digit Security Passcode"
                  value={passcode}
                  onChange={setPasscode}
                  disabled={isSubmitting || isBiometricLoading}
                  helperText="Enter the 6-digit passcode you created for your account."
                />
                <div className="text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('password');
                      setErrorMessage(null);
                    }}
                    className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Sign in with password instead
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="password" className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative rounded-xl shadow-2xs">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="block w-full pl-10 pr-10 py-2.5 bg-slate-50 dark:bg-[#081020] border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-[#0A1526] focus:outline-none focus:ring-2 focus:ring-[#0046AD] focus:border-transparent transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 focus:outline-none"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting || isBiometricLoading}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-[#0046AD] hover:bg-blue-700 active:bg-blue-800 text-white text-sm font-bold shadow-md shadow-blue-600/10 flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer"
            >
              {isSubmitting ? (
                <div className="flex items-center gap-2">
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Authenticating...</span>
                </div>
              ) : (
                <>
                  <span>{authMode === 'passcode' ? 'Sign In with Passcode' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* WebAuthn Biometric / Passkey Sign-In */}
          {canUseBiometrics && (
            <div className="mt-5">
              <div className="relative flex items-center justify-center my-4">
                <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
                <span className="bg-white dark:bg-[#0C172B] px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                  or continue faster
                </span>
                <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
              </div>

              <button
                type="button"
                onClick={handleBiometricSignIn}
                disabled={isBiometricLoading || isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#081020] hover:bg-slate-100 dark:hover:bg-slate-800/80 text-[#001B40] dark:text-white text-sm font-bold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isBiometricLoading ? (
                  <>
                    <span className="w-4 h-4 border-2 border-slate-400/40 border-t-[#0046AD] dark:border-t-blue-400 rounded-full animate-spin" />
                    <span>Waiting for Biometric Sensor...</span>
                  </>
                ) : (
                  <>
                    <Fingerprint className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
                    <span>Sign in with Biometrics / Passkey</span>
                  </>
                )}
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                Supports Face ID, Touch ID, Windows Hello &amp; Android Biometrics. Enter your email first or sign in directly with a discoverable passkey.
              </p>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 text-center space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Don't have an account yet?{' '}
              <Link to="/register" className="font-bold text-[#0046AD] dark:text-blue-400 hover:underline">
                Create an account
              </Link>
            </p>
            {adminBootstrapAvailable && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                First-time administrator setup?{' '}
                <Link to="/admin/setup" className="font-semibold text-[#001B40] dark:text-slate-200 hover:underline">
                  Claim Super Admin account
                </Link>
              </p>
            )}
          </div>
        </div>

        {/* In-App PWA Install Prompt (hidden automatically in standalone mode) */}
        <div className="mt-4">
          <PWAInstallButton variant="banner" />
        </div>

        {/* Security Assurance Badge */}
        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-400 dark:text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Hardware-backed WebAuthn &amp; encrypted authentication gateway</span>
        </div>
      </div>
    </div>
  );
};
