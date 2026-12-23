/**
 * Beyond Financials - Guided Customer Onboarding Checklist
 *
 * Tracks live customer activation progress from signup through:
 * 1. Email verification (POST /api/auth/resend-verification)
 * 2. Tier 1 identity verification (/app/kyc)
 * 3. 10-digit NGN wallet activation (POST /api/wallet/provision)
 * 4. Biometric passkey protection (GET /api/auth/webauthn/credentials -> /app/security)
 *
 * Strictly backed by live backend state — zero synthetic or mock progress.
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  Loader2,
  MailCheck,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { Link } from '../../router/Router';
import { apiFetch } from '../../utils/apiSession';
import { UserProfile } from '../../types/auth';
import { KycDossier, formatTierShort } from '../../types/kyc';
import { WalletOverview } from '../../types/ledger';

interface OnboardingProgressCardProps {
  user: UserProfile;
  kycDossier: KycDossier | null;
  walletOverview: WalletOverview | null;
  isOverviewLoaded: boolean;
  onWalletActivated: (overview: WalletOverview) => void;
  onOpenQuickDeposit: () => void;
}

const DISMISS_KEY_PREFIX = 'bf_onboarding_dismissed_v1_';

export const OnboardingProgressCard: React.FC<OnboardingProgressCardProps> = ({
  user,
  kycDossier,
  walletOverview,
  isOverviewLoaded,
  onWalletActivated,
  onOpenQuickDeposit,
}) => {
  const [passkeyCount, setPasskeyCount] = useState<number>(0);
  const [passkeysLoaded, setPasskeysLoaded] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  const [isResendingEmail, setIsResendingEmail] = useState<boolean>(false);
  const [emailFeedback, setEmailFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const [isProvisioningWallet, setIsProvisioningWallet] = useState<boolean>(false);
  const [walletFeedback, setWalletFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(`${DISMISS_KEY_PREFIX}${user.id}`) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let active = true;
    const loadPasskeys = async () => {
      try {
        const res = await apiFetch('/api/auth/webauthn/credentials', {
          credentials: 'include',
        });
        if (res.ok) {
          const payload = await res.json();
          const credentials = payload?.data?.credentials;
          if (active && Array.isArray(credentials)) {
            setPasskeyCount(credentials.length);
          }
        }
      } catch {
        // Non-blocking check; treat as 0 passkeys until loaded
      } finally {
        if (active) {
          setPasskeysLoaded(true);
        }
      }
    };
    loadPasskeys();
    return () => {
      active = false;
    };
  }, [user.id]);

  const emailDone = Boolean(user.emailVerified);
  const kycTier = kycDossier?.profile.currentTier || 'TIER_0';
  const kycStatus = kycDossier?.profile.status || 'NOT_STARTED';
  const kycDone = kycTier !== 'TIER_0';
  const walletDone = Boolean(walletOverview?.wallet);
  const passkeyDone = passkeyCount > 0;

  const completedCount =
    Number(emailDone) + Number(kycDone) + Number(walletDone) + Number(passkeyDone);
  const totalSteps = 4;
  const progressPercent = Math.round((completedCount / totalSteps) * 100);
  const coreActivationDone = emailDone && kycDone && walletDone;
  const allStepsDone = completedCount === totalSteps;

  // Wait for initial overview + passkey fetch to avoid flashing the card for fully onboarded users
  if (!isOverviewLoaded || !passkeysLoaded) {
    return null;
  }

  // Hide automatically once all 4 milestones are complete (unless user just activated wallet in this visit)
  if ((allStepsDone && !walletFeedback) || (dismissed && coreActivationDone)) {
    return null;
  }

  const nextIncompleteKey = !emailDone
    ? 'email'
    : !kycDone
      ? 'kyc'
      : !walletDone
        ? 'wallet'
        : !passkeyDone
          ? 'passkey'
          : null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(`${DISMISS_KEY_PREFIX}${user.id}`, 'true');
    } catch {
      // Ignore storage errors
    }
  };

  const handleResendVerification = async () => {
    if (isResendingEmail) return;
    setIsResendingEmail(true);
    setEmailFeedback(null);
    try {
      const res = await apiFetch('/api/auth/resend-verification', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        setEmailFeedback({
          tone: 'error',
          message:
            payload?.message || 'Unable to send a verification email right now. Please try again.',
        });
      } else {
        setEmailFeedback({
          tone: 'success',
          message:
            payload.message || 'Verification email requested. Check your inbox and spam folder.',
        });
      }
    } catch {
      setEmailFeedback({
        tone: 'error',
        message: 'Network error while requesting verification email.',
      });
    } finally {
      setIsResendingEmail(false);
    }
  };

  const handleProvisionWallet = async () => {
    if (isProvisioningWallet || !kycDone) return;
    setIsProvisioningWallet(true);
    setWalletFeedback(null);
    try {
      const res = await apiFetch('/api/wallet/provision', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success || !payload?.data?.overview) {
        setWalletFeedback({
          tone: 'error',
          message: payload?.message || 'Unable to activate your NGN wallet right now.',
        });
      } else {
        onWalletActivated(payload.data.overview as WalletOverview);
        setWalletFeedback({
          tone: 'success',
          message: `Wallet active — Account # ${payload.data.wallet?.accountNumber || payload.data.overview.wallet?.accountNumber || ''}.`,
        });
      }
    } catch {
      setWalletFeedback({
        tone: 'error',
        message: 'Network error while activating your NGN wallet.',
      });
    } finally {
      setIsProvisioningWallet(false);
    }
  };

  const primaryActionClass =
    'px-3.5 py-1.5 rounded-lg bg-[#0046AD] hover:bg-[#00388A] active:bg-[#002B6B] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0C172B]';

  const secondaryActionClass =
    'px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800/90 dark:hover:bg-slate-700/80 text-[#001B40] dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]';

  return (
    <section
      aria-label="Account activation checklist"
      className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden"
    >
      {/* Dropdown Trigger Header & Progress Bar */}
      <div
        className={`flex items-start gap-2 px-5 py-4 sm:px-6 transition-colors ${
          isExpanded ? 'border-b border-slate-100 dark:border-slate-800/90' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          aria-controls="onboarding-checklist-panel"
          className="flex-1 min-w-0 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] rounded-xl -m-1.5 p-1.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-[#001B40] dark:text-white tracking-tight group-hover:text-[#0046AD] dark:group-hover:text-blue-400 transition-colors">
                {allStepsDone
                  ? 'Your account is fully activated'
                  : 'Guided setup: From signup to active NGN wallet'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {allStepsDone
                  ? 'Your email, identity tier, dedicated NGN wallet, and passkey security are all live.'
                  : 'Complete these verified milestones to unlock your 10-digit NGN ledger account and biometric protection.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-0.5">
              <span className="text-xs font-bold font-mono tabular-nums text-[#001B40] dark:text-slate-200 whitespace-nowrap">
                {completedCount} / {totalSteps} complete
              </span>
              <ChevronDown
                className={`w-4 h-4 text-slate-500 dark:text-slate-400 group-hover:text-[#0046AD] dark:group-hover:text-blue-400 transition-transform duration-200 shrink-0 ${
                  isExpanded ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </div>
          </div>

          <div
            className="mt-3 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Account onboarding completion"
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-out ${
                allStepsDone ? 'bg-emerald-500' : 'bg-[#0046AD] dark:bg-blue-500'
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </button>

        {coreActivationDone && (
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss onboarding checklist"
            title="Dismiss checklist"
            className="p-1.5 mt-0.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Collapsible Checklist Dropdown Panel */}
      <div
        id="onboarding-checklist-panel"
        aria-hidden={!isExpanded}
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          isExpanded
            ? 'grid-rows-[1fr] opacity-100 visible'
            : 'grid-rows-[0fr] opacity-0 invisible'
        }`}
      >
        <div className="overflow-hidden">
          <ol className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {/* Step 1: Email Verification */}
        <li className="px-5 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                emailDone
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  : nextIncompleteKey === 'email'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              {emailDone ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <MailCheck className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-400">01</span>
                <p
                  className={`text-sm font-bold ${
                    emailDone
                      ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-300 dark:decoration-slate-600'
                      : 'text-[#001B40] dark:text-white'
                  }`}
                >
                  Verify your email address
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {emailDone
                  ? `Confirmed for ${user.email}.`
                  : `Confirm ${user.email} so security notices and account recovery remain protected.`}
              </p>
              {emailFeedback && (
                <p
                  className={`text-xs mt-1 font-medium ${
                    emailFeedback.tone === 'success'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {emailFeedback.message}
                </p>
              )}
            </div>
          </div>

          <div className="sm:shrink-0 pl-10 sm:pl-0">
            {emailDone ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                Verified
              </span>
            ) : (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={isResendingEmail}
                className={
                  nextIncompleteKey === 'email' ? primaryActionClass : secondaryActionClass
                }
              >
                {isResendingEmail ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <MailCheck className="w-3.5 h-3.5" />
                )}
                <span>{isResendingEmail ? 'Sending...' : 'Resend Verification'}</span>
              </button>
            )}
          </div>
        </li>

        {/* Step 2: Tier 1 KYC Verification */}
        <li className="px-5 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                kycDone
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  : nextIncompleteKey === 'kyc'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              {kycDone ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-400">02</span>
                <p
                  className={`text-sm font-bold ${
                    kycDone
                      ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-300 dark:decoration-slate-600'
                      : 'text-[#001B40] dark:text-white'
                  }`}
                >
                  Complete Tier 1 identity verification
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {kycDone
                  ? `${formatTierShort(kycTier)} approved — your account is cleared for NGN ledger wallet provisioning.`
                  : kycStatus === 'PENDING_REVIEW'
                    ? 'Your identity submission is currently under compliance review.'
                    : 'Submit your Tier 1 identity profile to unlock your dedicated NGN wallet and daily transfer limits.'}
              </p>
            </div>
          </div>

          <div className="sm:shrink-0 pl-10 sm:pl-0">
            {kycDone ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                {formatTierShort(kycTier)} Verified
              </span>
            ) : (
              <Link
                to="/app/kyc"
                className={nextIncompleteKey === 'kyc' ? primaryActionClass : secondaryActionClass}
              >
                <span>
                  {kycStatus === 'PENDING_REVIEW' ? 'Check KYC Status' : 'Start Tier 1 KYC'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </li>

        {/* Step 3: Activate 10-Digit NGN Wallet */}
        <li className="px-5 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                walletDone
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  : nextIncompleteKey === 'wallet'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              {walletDone ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Wallet className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-400">03</span>
                <p
                  className={`text-sm font-bold ${
                    walletDone
                      ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-300 dark:decoration-slate-600'
                      : 'text-[#001B40] dark:text-white'
                  }`}
                >
                  Activate your 10-digit NGN wallet
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {walletDone && walletOverview?.wallet
                  ? `Active ledger account # ${walletOverview.wallet.accountNumber} — ready for deposits, P2P transfers, and vaults.`
                  : kycDone
                    ? 'Your Tier 1 KYC is complete. Provision your dedicated NGN ledger account in one click.'
                    : 'Unlocks immediately after Tier 1 identity verification is completed.'}
              </p>
              {walletFeedback && (
                <p
                  className={`text-xs mt-1 font-medium ${
                    walletFeedback.tone === 'success'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {walletFeedback.message}
                </p>
              )}
            </div>
          </div>

          <div className="sm:shrink-0 pl-10 sm:pl-0">
            {walletDone ? (
              <button
                type="button"
                onClick={onOpenQuickDeposit}
                className={secondaryActionClass}
              >
                <ArrowDownLeft className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
                <span>Quick Deposit</span>
              </button>
            ) : kycDone ? (
              <button
                type="button"
                onClick={handleProvisionWallet}
                disabled={isProvisioningWallet}
                className={
                  nextIncompleteKey === 'wallet' ? primaryActionClass : secondaryActionClass
                }
              >
                {isProvisioningWallet ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wallet className="w-3.5 h-3.5" />
                )}
                <span>{isProvisioningWallet ? 'Activating...' : 'Activate NGN Wallet'}</span>
              </button>
            ) : (
              <span className="text-xs font-medium text-slate-400 dark:text-slate-500 whitespace-nowrap">
                Complete Step 02 first
              </span>
            )}
          </div>
        </li>

        {/* Step 4: Biometric Passkey */}
        <li className="px-5 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                passkeyDone
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                  : nextIncompleteKey === 'passkey'
                    ? 'bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
              }`}
            >
              {passkeyDone ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Fingerprint className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono tabular-nums text-slate-400">04</span>
                <p
                  className={`text-sm font-bold ${
                    passkeyDone
                      ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-300 dark:decoration-slate-600'
                      : 'text-[#001B40] dark:text-white'
                  }`}
                >
                  Enable biometric passkey sign-in
                </p>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {passkeyDone
                  ? `${passkeyCount} hardware-backed ${passkeyCount === 1 ? 'passkey' : 'passkeys'} registered on this account.`
                  : 'Add Touch ID, Face ID, or a security key for phishing-resistant authentication.'}
              </p>
            </div>
          </div>

          <div className="sm:shrink-0 pl-10 sm:pl-0">
            {passkeyDone ? (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                Protected
              </span>
            ) : (
              <Link
                to="/app/security"
                className={
                  nextIncompleteKey === 'passkey' ? primaryActionClass : secondaryActionClass
                }
              >
                <span>Set Up Passkey</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </li>
          </ol>
        </div>
      </div>
    </section>
  );
};
