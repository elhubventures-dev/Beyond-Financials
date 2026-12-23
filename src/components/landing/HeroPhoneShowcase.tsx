/**
 * Beyond Financials - Hero Layered Realistic Smartphone Showcase
 *
 * Displays realistic, cleanly proportioned mobile frames showcasing the real
 * Beyond Financials customer web application screens (Dashboard & Savings Vaults)
 * with anonymized illustrative UI data.
 */

import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowLeftRight,
  PiggyBank,
  ReceiptText,
  HandCoins,
  Home,
  Wallet,
  Target,
  ShieldCheck,
  Wifi,
  Lock,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';

type HeroScreenTab = 'dashboard' | 'wallet' | 'savings';

const PhoneStatusBar: React.FC<{ dark?: boolean }> = ({ dark = false }) => (
  <div
    className={`flex items-center justify-between px-5 pt-3 pb-1.5 ${
      dark ? 'text-white' : 'text-[#001B40]'
    }`}
  >
    <span className="text-[11px] font-bold tabular-nums">9:41</span>
    <div className="w-[74px] h-[18px] rounded-full bg-[#090D16] flex items-center justify-end pr-2.5">
      <span className="w-2 h-2 rounded-full bg-[#1C2C4D] border border-white/15" />
    </div>
    <div className="flex items-center gap-1">
      <span className="flex items-end gap-[1.5px] h-2.5" aria-hidden="true">
        <span className="w-[2px] h-[4px] bg-current rounded-xs" />
        <span className="w-[2px] h-[6.5px] bg-current rounded-xs" />
        <span className="w-[2px] h-[9px] bg-current rounded-xs" />
      </span>
      <Wifi className="w-3 h-3 stroke-[2.4]" aria-hidden="true" />
      <span
        className="w-[18px] h-[9px] rounded-[2.5px] border border-current p-[1px] flex items-center"
        aria-hidden="true"
      >
        <span className="w-full h-full bg-current rounded-[1px]" />
      </span>
    </div>
  </div>
);

export const HeroPhoneShowcase: React.FC = () => {
  const [balanceHidden, setBalanceHidden] = useState(false);
  const [activeScreen, setActiveScreen] = useState<HeroScreenTab>('dashboard');

  return (
    <div className="relative w-full flex flex-col items-center justify-center select-none">
      {/* Layered Dual Smartphone Stage */}
      <div className="relative w-full max-w-[520px] min-h-[540px] sm:min-h-[590px] flex items-center justify-center">
        {/* Subtle Architectural Glow Behind Devices */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none flex items-center justify-center"
        >
          <div className="w-[300px] h-[300px] sm:w-[400px] sm:h-[400px] rounded-full bg-[radial-gradient(circle,rgba(0,70,173,0.22)_0%,rgba(0,27,64,0.08)_55%,transparent_75%)] dark:bg-[radial-gradient(circle,rgba(37,99,235,0.28)_0%,rgba(0,27,64,0.12)_55%,transparent_75%)] blur-2xl" />
        </div>

        {/* SECONDARY BACKGROUND PHONE (Savings Vaults Screen — Desktop/Tablet) */}
        <div
          aria-hidden="true"
          className="hidden sm:block absolute right-1 lg:right-0 top-10 z-10 w-[236px] lg:w-[248px] rounded-[40px] p-[5px] bg-gradient-to-b from-[#2B3B58] via-[#121D33] to-[#091122] shadow-[0_24px_56px_rgba(0,27,64,0.28)]"
          style={{ transform: 'rotate(4deg)' }}
        >
          <div className="rounded-[35px] bg-[#090D16] p-[5px]">
            <div className="rounded-[30px] bg-[#F8FAFC] overflow-hidden text-left">
              <PhoneStatusBar />

              <div className="px-4 pt-2 pb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[11px] font-bold font-display text-[#001B40]">
                      Savings Vaults
                    </div>
                    <div className="text-[9px] text-slate-500">Internal Ledger Vaults</div>
                  </div>
                  <span className="text-[9px] font-semibold text-slate-600 tabular-nums">
                    Illustrative Demo
                  </span>
                </div>

                {/* Summary Navy Card */}
                <div className="rounded-xl bg-[#001B40] p-3 text-white space-y-1">
                  <div className="text-[9px] text-blue-200">Sample Vault Total (Demo)</div>
                  <div className="text-[15px] font-bold font-display tabular-nums">
                    ₦420,000.00
                  </div>
                  <div className="text-[8.5px] text-slate-300">
                    2 Sample Vaults · Flexible &amp; Locked
                  </div>
                </div>

                {/* Goal Vault 1 */}
                <div className="rounded-xl bg-white border border-slate-200/90 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#001B40]">Emergency Buffer</span>
                    <span className="text-[8.5px] font-semibold text-emerald-700">Flexible</span>
                  </div>
                  <div className="text-[9px] text-slate-500 tabular-nums">
                    ₦270,000 / ₦500,000
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full w-[54%] rounded-full bg-[#0046AD]" />
                  </div>
                </div>

                {/* Goal Vault 2 */}
                <div className="rounded-xl bg-white border border-slate-200/90 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#001B40]">Rent Reserve</span>
                    <span className="text-[8.5px] font-semibold text-amber-700 inline-flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" />
                      Locked
                    </span>
                  </div>
                  <div className="text-[9px] text-slate-500 tabular-nums">
                    ₦150,000 / ₦300,000
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full w-[50%] rounded-full bg-[#FBBF24]" />
                  </div>
                </div>

                <div className="pt-1 text-[8.5px] text-slate-400 text-center">
                  Illustrative demo figures — not live funds
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* PRIMARY FOREGROUND SMARTPHONE (Interactive Real App Preview) */}
        <div className="relative z-20 sm:-ml-28 lg:-ml-36 w-[280px] sm:w-[296px] rounded-[44px] p-[6px] bg-gradient-to-b from-[#334361] via-[#131D33] to-[#0A1224] shadow-[0_32px_68px_rgba(0,27,64,0.34),0_0_0_1px_rgba(255,255,255,0.12)]">
          {/* Machined Side Buttons */}
          <div
            aria-hidden="true"
            className="absolute -left-[2.5px] top-[96px] w-[2.5px] h-[28px] rounded-l bg-[#2C3E5E]"
          />
          <div
            aria-hidden="true"
            className="absolute -left-[2.5px] top-[134px] w-[2.5px] h-[44px] rounded-l bg-[#2C3E5E]"
          />
          <div
            aria-hidden="true"
            className="absolute -right-[2.5px] top-[118px] w-[2.5px] h-[54px] rounded-r bg-[#2C3E5E]"
          />

          {/* Display Glass Bezel */}
          <div className="rounded-[38px] bg-[#090D16] p-[6px]">
            <div className="rounded-[32px] bg-[#F8FAFC] overflow-hidden text-left flex flex-col">
              <PhoneStatusBar />

              {/* App Header */}
              <div className="flex items-center justify-between px-4 pt-2 pb-2.5">
                <div className="flex items-center gap-2">
                  <img
                    src="/logo-icon.png"
                    alt="Beyond Financials"
                    className="w-6 h-6 object-contain"
                    decoding="async"
                  />
                  <div className="leading-none">
                    <div className="font-display font-extrabold text-[11.5px] tracking-tight text-[#001B40]">
                      BEYOND
                    </div>
                    <div className="font-sans font-semibold text-[6.5px] tracking-[0.18em] text-slate-500 mt-[1px]">
                      FINANCIALS
                    </div>
                  </div>
                </div>
                <span className="text-[9.5px] font-semibold text-[#0046AD]">
                  Demo Preview
                </span>
              </div>

              {/* Screen Body */}
              {activeScreen === 'dashboard' && (
                <div className="px-4 space-y-3 pb-2">
                  {/* Midnight Navy Primary Wallet Balance Card */}
                  <div className="rounded-2xl bg-gradient-to-br from-[#001B40] via-[#062C6E] to-[#0046AD] p-3.5 text-white">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-medium text-blue-100">
                        Sample NGN Wallet (Demo)
                      </span>
                      <button
                        type="button"
                        onClick={() => setBalanceHidden((prev) => !prev)}
                        aria-label={balanceHidden ? 'Show sample balance' : 'Hide sample balance'}
                        className="text-blue-200 hover:text-white transition-colors p-0.5 cursor-pointer"
                      >
                        {balanceHidden ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <div className="text-[21px] font-extrabold font-display tracking-tight tabular-nums mt-1 leading-tight">
                      {balanceHidden ? '₦ ••••••••' : '₦285,400.00'}
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-white/15 flex items-center justify-between text-[9.5px] text-blue-100">
                      <span>Double-entry NGN ledger</span>
                      <span className="font-mono text-[#FBBF24]">BF-NGN</span>
                    </div>
                  </div>

                  {/* Quick Actions (Mirrors Real AppDashboardPage Quick Actions) */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      {
                        label: 'Transfer',
                        target: 'wallet' as HeroScreenTab,
                        icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
                      },
                      {
                        label: 'Save',
                        target: 'savings' as HeroScreenTab,
                        icon: <PiggyBank className="w-3.5 h-3.5" />,
                      },
                      {
                        label: 'Bills',
                        target: 'wallet' as HeroScreenTab,
                        icon: <ReceiptText className="w-3.5 h-3.5" />,
                      },
                      {
                        label: 'Loans',
                        target: 'dashboard' as HeroScreenTab,
                        icon: <HandCoins className="w-3.5 h-3.5" />,
                      },
                    ].map((action) => (
                      <button
                        key={action.label}
                        type="button"
                        onClick={() => setActiveScreen(action.target)}
                        className="flex flex-col items-center gap-1 group cursor-pointer"
                      >
                        <span className="w-full h-9 rounded-xl bg-blue-50 group-hover:bg-blue-100 text-[#0046AD] flex items-center justify-center transition-colors">
                          {action.icon}
                        </span>
                        <span className="text-[9px] font-semibold text-slate-700 whitespace-nowrap">
                          {action.label}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Recent Activity Preview */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-[#001B40]">Recent Ledger</span>
                      <span className="text-[9px] text-slate-400">Illustrative Demo</span>
                    </div>

                    <div className="rounded-xl bg-white border border-slate-200/80 divide-y divide-slate-100">
                      <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold text-[#001B40] truncate">
                              Internal Transfer In
                            </div>
                            <div className="text-[8.5px] text-slate-400">Settled · ₦0 fee</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-700 tabular-nums shrink-0">
                          {balanceHidden ? '••••' : '+₦45,000'}
                        </span>
                      </div>

                      <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-blue-50 text-[#0046AD] flex items-center justify-center shrink-0">
                            <PiggyBank className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold text-[#001B40] truncate">
                              Vault Contribution
                            </div>
                            <div className="text-[8.5px] text-slate-400">Internal Ledger Vault</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-[#001B40] tabular-nums shrink-0">
                          {balanceHidden ? '••••' : '-₦25,000'}
                        </span>
                      </div>

                      <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold text-[#001B40] truncate">
                              Bank Payout Request
                            </div>
                            <div className="text-[8.5px] text-amber-700">Pending Treasury review</div>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-slate-700 tabular-nums shrink-0">
                          {balanceHidden ? '••••' : '-₦30,000'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeScreen === 'wallet' && (
                <div className="px-4 space-y-2.5 pb-2">
                  <div className="rounded-2xl bg-[#001B40] p-3.5 text-white space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-blue-200">Sample NGN Wallet</span>
                      <span className="text-[9px] font-semibold text-emerald-300">Demo Preview</span>
                    </div>
                    <div className="text-[20px] font-extrabold font-display tabular-nums">
                      {balanceHidden ? '₦ ••••••••' : '₦285,400.00'}
                    </div>
                    <div className="text-[9px] text-slate-300">
                      Internal P2P transfers · ₦0.00 fee · Immutable receipts
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-2">
                    <div className="text-[10.5px] font-bold text-[#001B40]">
                      Transfer &amp; Payout Modes
                    </div>
                    <div className="space-y-1.5 text-[9.5px]">
                      <div className="flex items-center justify-between py-1 border-b border-slate-100">
                        <span className="font-semibold text-slate-700">Internal Wallet P2P</span>
                        <span className="text-emerald-700 font-semibold">Instant · Ledger</span>
                      </div>
                      <div className="flex items-center justify-between py-1 border-b border-slate-100">
                        <span className="font-semibold text-slate-700">External Bank Payout</span>
                        <span className="text-amber-700 font-semibold">Treasury Review</span>
                      </div>
                      <div className="flex items-center justify-between py-1">
                        <span className="font-semibold text-slate-700">Monthly Statements</span>
                        <span className="text-[#0046AD] font-semibold">Printable PDF</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-blue-50/70 border border-blue-100 p-2.5 flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0046AD] shrink-0 mt-0.5" />
                    <p className="text-[9px] text-slate-600 leading-relaxed">
                      Every movement posts balanced debit and credit entries with tier-based daily limits.
                    </p>
                  </div>
                </div>
              )}

              {activeScreen === 'savings' && (
                <div className="px-4 space-y-2.5 pb-2">
                  <div className="rounded-2xl bg-[#001B40] p-3.5 text-white space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-blue-200">Sample Vault Total (Demo)</span>
                      <span className="text-[9px] text-[#FBBF24] font-semibold">0% Interest</span>
                    </div>
                    <div className="text-[20px] font-extrabold font-display tabular-nums">
                      {balanceHidden ? '₦ ••••••••' : '₦420,000.00'}
                    </div>
                    <div className="text-[9px] text-slate-300">
                      Internal ledger tracking · Non-interest-bearing · Demo
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-bold text-[#001B40]">Emergency Buffer</span>
                        <span className="text-[9px] font-semibold text-emerald-700">Flexible</span>
                      </div>
                      <div className="flex items-center justify-between text-[9px] text-slate-500 tabular-nums">
                        <span>₦270,000 saved</span>
                        <span>Goal ₦500,000</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full w-[54%] rounded-full bg-[#0046AD]" />
                      </div>
                    </div>

                    <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10.5px] font-bold text-[#001B40]">Rent Reserve</span>
                        <span className="text-[9px] font-semibold text-amber-700">Time-Locked</span>
                      </div>
                      <div className="flex items-center justify-between text-[9px] text-slate-500 tabular-nums">
                        <span>₦150,000 saved</span>
                        <span>Goal ₦300,000</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full w-[50%] rounded-full bg-[#FBBF24]" />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Tab Navigation (Interactive Screen Switcher) */}
              <div className="mt-2 bg-white border-t border-slate-200/80 px-2 pt-2 pb-2">
                <div className="grid grid-cols-3 text-center">
                  <button
                    type="button"
                    onClick={() => setActiveScreen('dashboard')}
                    className={`flex flex-col items-center gap-0.5 py-0.5 cursor-pointer transition-colors ${
                      activeScreen === 'dashboard' ? 'text-[#0046AD]' : 'text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span className="text-[8.5px] font-bold">Dashboard</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveScreen('wallet')}
                    className={`flex flex-col items-center gap-0.5 py-0.5 cursor-pointer transition-colors ${
                      activeScreen === 'wallet' ? 'text-[#0046AD]' : 'text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span className="text-[8.5px] font-bold">Wallet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveScreen('savings')}
                    className={`flex flex-col items-center gap-0.5 py-0.5 cursor-pointer transition-colors ${
                      activeScreen === 'savings' ? 'text-[#0046AD]' : 'text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    <Target className="w-3.5 h-3.5" />
                    <span className="text-[8.5px] font-bold">Vaults</span>
                  </button>
                </div>
                <div className="w-24 h-[3.5px] rounded-full bg-[#001B40]/80 mx-auto mt-2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400 text-center mt-2">
        Interactive UI preview using illustrative demo balances and transactions — not live customer funds.
      </p>
    </div>
  );
};
