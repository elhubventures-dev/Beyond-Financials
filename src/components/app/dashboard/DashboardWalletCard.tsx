/**
 * Beyond Financials - Customer Dashboard Wallet Overview Cards
 *
 * Provides:
 * - Desktop Midnight Navy Hero Wallet Card (`hidden md:block`)
 * - Dedicated Mobile Compact Midnight Navy Wallet Card (`md:hidden`)
 *
 * Strictly displays authoritative NGN wallet balance, account identifier,
 * KYC tier limit, and inflow/outflow summaries with privacy masking.
 */

import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  History,
  Plus,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { PrivacyAmount } from '../../ui/PrivacyAmount';
import { KycDossier, formatNgnAmount, formatTierShort } from '../../../types/kyc';
import { WalletOverview, formatKoboToNgn } from '../../../types/ledger';
import {
  DashboardCashFlowSummary,
  maskAccountNumber,
} from '../../../utils/dashboardViewModel';

export interface DashboardWalletCardProps {
  walletOverview: WalletOverview | null;
  kycDossier: KycDossier | null;
  cashFlow: DashboardCashFlowSummary;
  isLoading: boolean;
  balancesHidden: boolean;
  onToggleBalancesHidden: () => void;
  onOpenAddMoney: () => void;
}

export const DashboardWalletCard: React.FC<DashboardWalletCardProps> = ({
  walletOverview,
  kycDossier,
  cashFlow,
  isLoading,
  balancesHidden,
  onToggleBalancesHidden,
  onOpenAddMoney,
}) => {
  const [copiedAccount, setCopiedAccount] = useState(false);

  const wallet = walletOverview?.wallet ?? null;
  const hasActiveWallet = Boolean(wallet);
  const availableBalanceFormatted = hasActiveWallet
    ? formatKoboToNgn(walletOverview?.availableBalanceKobo ?? 0)
    : '₦0.00';

  const activeTier = kycDossier?.profile.currentTier ?? walletOverview?.kycTier ?? 'TIER_0';
  const tierLimits = kycDossier?.profile.limits ?? walletOverview?.kycLimits ?? null;
  const tierShortLabel = formatTierShort(activeTier);
  const dailyLimitText = tierLimits
    ? formatNgnAmount(tierLimits.dailyTransactionLimitNgn)
    : null;

  const inflowLabel = cashFlow.range === '1Y' ? 'This Month Inflow' : `${cashFlow.periodLabel} Inflow`;
  const outflowLabel = cashFlow.range === '1Y' ? 'This Month Outflow' : `${cashFlow.periodLabel} Outflow`;
  const inflowValue = formatKoboToNgn(cashFlow.currentMonthInflowKobo);
  const outflowValue = formatKoboToNgn(cashFlow.currentMonthOutflowKobo);

  const handleCopyAccount = async () => {
    if (!wallet?.accountNumber) return;
    try {
      await navigator.clipboard.writeText(wallet.accountNumber);
      setCopiedAccount(true);
      window.setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  if (isLoading && !walletOverview) {
    return (
      <div
        role="status"
        aria-label="Loading wallet overview"
        className="rounded-2xl bg-[#001B40] border border-white/10 p-5 sm:p-7 animate-pulse"
      >
        <div className="h-3.5 w-32 rounded bg-white/15" />
        <div className="mt-4 h-10 w-56 rounded-lg bg-white/15" />
        <div className="mt-6 flex flex-wrap gap-3">
          <div className="h-11 w-32 rounded-xl bg-white/15" />
          <div className="h-11 w-32 rounded-xl bg-white/10" />
        </div>
      </div>
    );
  }

  return (
    <>
      {/* ============================================================ */}
      {/* DESKTOP PRIMARY WALLET OVERVIEW CARD (md+)                   */}
      {/* ============================================================ */}
      <section
        aria-label="Primary NGN wallet overview"
        className="hidden md:block rounded-2xl bg-[#001B40] text-white border border-white/10 shadow-md overflow-hidden"
      >
        <div className="p-6 lg:p-7 space-y-6">
          {/* Top Metadata Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
              <span className="inline-flex items-center gap-2 font-semibold text-white">
                <Wallet className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                <span>NGN Ledger Wallet</span>
              </span>

              {wallet ? (
                <>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-200">
                    Acct {maskAccountNumber(wallet.accountNumber, balancesHidden)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    aria-label={copiedAccount ? 'Account number copied' : 'Copy account number'}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-200 hover:text-white bg-white/10 hover:bg-white/15 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
                  >
                    {copiedAccount ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="text-white/25">
                    ·
                  </span>
                  <span className="text-amber-300 font-medium">Wallet not yet activated</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Link
                to="/app/kyc"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24] rounded-lg px-2 py-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                <span>{tierShortLabel}</span>
                {dailyLimitText && (
                  <>
                    <span aria-hidden="true" className="text-white/30">
                      ·
                    </span>
                    <span className="text-slate-300 font-mono tabular-nums">
                      Daily limit {dailyLimitText}
                    </span>
                  </>
                )}
              </Link>

              <button
                type="button"
                onClick={onToggleBalancesHidden}
                aria-pressed={balancesHidden}
                aria-label={balancesHidden ? 'Show balances' : 'Hide balances'}
                className="min-h-[40px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-slate-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                {balancesHidden ? (
                  <>
                    <Eye className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                    <span>Show</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="w-4 h-4 text-slate-300" aria-hidden="true" />
                    <span>Hide</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Primary Balance & Cash Flow Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-7 space-y-1.5 min-w-0">
              <p className="text-xs font-semibold text-slate-300">Available Wallet Balance</p>
              <div className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-white tabular-amount">
                <PrivacyAmount
                  value={availableBalanceFormatted}
                  hidden={balancesHidden}
                  mask="₦••••••••"
                  ariaHiddenLabel="Hidden available wallet balance"
                />
              </div>
              {wallet && wallet.holdKobo > 0 ? (
                <p className="text-xs text-slate-300 tabular-amount">
                  On hold:{' '}
                  <PrivacyAmount
                    value={formatKoboToNgn(wallet.holdKobo)}
                    hidden={balancesHidden}
                    mask="₦••••"
                    ariaHiddenLabel="Hidden hold balance"
                  />
                </p>
              ) : !hasActiveWallet ? (
                <p className="text-xs text-slate-300">
                  Complete Tier 1 identity verification to provision your dedicated 10-digit NGN ledger account.
                </p>
              ) : null}
            </div>

            {/* Inflow / Outflow Summary */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-4 pt-4 lg:pt-0 lg:pl-6 border-t lg:border-t-0 lg:border-l border-white/10">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{inflowLabel}</span>
                </div>
                <div className="mt-1 text-base lg:text-lg font-bold font-mono tabular-nums text-emerald-300 truncate">
                  <PrivacyAmount
                    value={`+${inflowValue}`}
                    hidden={balancesHidden}
                    mask="+₦••••"
                    ariaHiddenLabel="Hidden inflow summary"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                  <ArrowUpRight className="w-3.5 h-3.5 text-[#FBBF24] shrink-0" aria-hidden="true" />
                  <span className="truncate">{outflowLabel}</span>
                </div>
                <div className="mt-1 text-base lg:text-lg font-bold font-mono tabular-nums text-amber-200 truncate">
                  <PrivacyAmount
                    value={`-${outflowValue}`}
                    hidden={balancesHidden}
                    mask="-₦••••"
                    ariaHiddenLabel="Hidden outflow summary"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Primary Actions Bar */}
          <div className="pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onOpenAddMoney}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#FBBF24] hover:bg-[#F59E0B] active:bg-[#D97706] text-[#001B40] text-sm font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#001B40]"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Money</span>
              </button>

              <Link
                to="/app/wallet"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-sm font-bold inline-flex items-center gap-2 border border-white/15 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>Send Money</span>
              </Link>

              <Link
                to="/app/wallet"
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                <Wallet className="w-4 h-4 text-slate-200" aria-hidden="true" />
                <span>{hasActiveWallet ? 'Open Wallet' : 'Activate Wallet'}</span>
              </Link>
            </div>

            {wallet && walletOverview && (
              <div className="text-xs text-slate-300 font-mono tabular-nums">
                Daily remaining:{' '}
                <span className="text-white font-semibold">
                  <PrivacyAmount
                    value={formatKoboToNgn(walletOverview.dailyOutgoingRemainingKobo)}
                    hidden={balancesHidden}
                    mask="₦••••"
                    ariaHiddenLabel="Hidden daily remaining limit"
                  />
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ============================================================ */}
      {/* MOBILE COMPACT MIDNIGHT NAVY WALLET CARD (<md)               */}
      {/* ============================================================ */}
      <section
        aria-label="Mobile NGN wallet balance"
        className="md:hidden rounded-2xl bg-[#001B40] text-white border border-white/10 shadow-md p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-300">Available Balance</p>
            <div className="mt-1 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white tabular-amount">
              <PrivacyAmount
                value={availableBalanceFormatted}
                hidden={balancesHidden}
                mask="₦••••••"
                ariaHiddenLabel="Hidden available wallet balance"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleBalancesHidden}
            aria-pressed={balancesHidden}
            aria-label={balancesHidden ? 'Show wallet balance' : 'Hide wallet balance'}
            className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-xl bg-white/10 hover:bg-white/15 inline-flex items-center justify-center text-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            {balancesHidden ? (
              <Eye className="w-5 h-5 text-[#FBBF24]" aria-hidden="true" />
            ) : (
              <EyeOff className="w-5 h-5 text-slate-200" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Account Identifier + Copy Action */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
          {wallet ? (
            <>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-400">Wallet Account</p>
                <p className="text-xs font-mono font-semibold text-slate-100 tabular-nums truncate">
                  {maskAccountNumber(wallet.accountNumber, balancesHidden)}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyAccount}
                aria-label={copiedAccount ? 'Account number copied' : 'Copy wallet account number'}
                className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
              >
                {copiedAccount ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-xs text-amber-300 font-medium">
                Complete Tier 1 KYC to activate account
              </span>
              <Link
                to="/app/kyc"
                className="text-xs font-bold text-[#FBBF24] underline shrink-0 py-2"
              >
                Verify
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Two-Button Primary CTA Row */}
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onOpenAddMoney}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FBBF24] hover:bg-[#F59E0B] active:bg-[#D97706] text-[#001B40] text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Add Money</span>
          </button>

          <Link
            to="/app/statements"
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 border border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <History className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>History</span>
          </Link>
        </div>
      </section>
    </>
  );
};
