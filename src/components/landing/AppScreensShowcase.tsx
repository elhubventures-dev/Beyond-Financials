/**
 * Beyond Financials - Interactive Application Screens Showcase
 *
 * Lets public visitors inspect 6 actual Beyond Financials customer web application
 * interfaces inside a realistic smartphone mockup, paired with plain-language
 * explanations and honest operational scope notes.
 */

import React, { useState } from 'react';
import { Link } from '../../router/Router';
import {
  LayoutDashboard,
  Wallet,
  PiggyBank,
  HandCoins,
  ReceiptText,
  TrendingUp,
  ArrowRight,
  Wifi,
  ShieldCheck,
  Lock,
  ArrowDownLeft,
  ArrowUpRight,
  Zap,
  Smartphone,
  Tv,
  Clock,
  Bookmark,
} from 'lucide-react';

type ShowcaseScreenId =
  | 'dashboard'
  | 'wallet'
  | 'savings'
  | 'loans'
  | 'bills_payouts'
  | 'investments_wealth';

interface ShowcaseScreenMeta {
  id: ShowcaseScreenId;
  tabLabel: string;
  routeLabel: string;
  title: string;
  summary: string;
  highlights: string[];
  operationalNote: string;
  productHref: string;
  icon: React.ReactNode;
}

const SHOWCASE_SCREENS: ShowcaseScreenMeta[] = [
  {
    id: 'dashboard',
    tabLabel: 'Dashboard',
    routeLabel: '/app',
    title: 'Unified Customer Dashboard',
    summary:
      'Review your NGN wallet balance, KYC verification tier, goal savings total, active credit balance, and recent double-entry activity in one view.',
    highlights: [
      'Instant balance privacy toggle stored locally on your device',
      'Quick navigation into internal transfers, savings vaults, bills, and loans',
      'Cash flow summaries across 7D, 30D, 90D, and 1Y windows',
    ],
    operationalNote:
      'Available in the customer web portal today using anonymized sample values in this preview.',
    productHref: '/services/banking',
    icon: <LayoutDashboard className="w-4 h-4" />,
  },
  {
    id: 'wallet',
    tabLabel: 'Wallet & Ledger',
    routeLabel: '/app/wallet',
    title: 'Digital Wallet & Internal Transfers',
    summary:
      'Manage your NGN ledger account, send internal transfers to verified Beyond Financials wallets at ₦0.00 internal fee, and export printable transaction receipts.',
    highlights: [
      'Double-entry accounting with verifiable transaction references',
      'Tier-enforced single transfer and daily outgoing limits',
      'Saved beneficiary directory and filterable statement ledger',
    ],
    operationalNote:
      'Internal wallet ledger and P2P transfers operate inside the web portal. Live external bank connectivity is not implied.',
    productHref: '/services/banking',
    icon: <Wallet className="w-4 h-4" />,
  },
  {
    id: 'savings',
    tabLabel: 'Savings Vaults',
    routeLabel: '/app/savings',
    title: 'Flexible & Time-Locked Goal Vaults',
    summary:
      'Separate money set aside for rent, education, or emergencies from everyday spending inside dedicated internal ledger goal vaults.',
    highlights: [
      'Create Flexible vaults or Time-Locked vaults with clear target milestones',
      'Move funds between your NGN wallet and vaults with ₦0.00 internal fee',
      'Non-interest-bearing goal tracking (0% advertised interest) — no guaranteed returns',
    ],
    operationalNote:
      'Savings vaults track goal balances on the internal double-entry ledger (0% advertised interest). Internal ledger balances do not represent independently safeguarded bank deposits, and returns are never guaranteed.',
    productHref: '/services/savings',
    icon: <PiggyBank className="w-4 h-4" />,
  },
  {
    id: 'loans',
    tabLabel: 'Credit & Loans',
    routeLabel: '/app/loans',
    title: 'Structured Credit & Manual Underwriting',
    summary:
      'Preview indicative principal, interest, and repayment schedules upfront before submitting a loan application into the manual credit underwriting queue.',
    highlights: [
      'Indicative server-calculated repayment schedules and 60% DTI limit checks',
      'Dedicated manual underwriting review — no predatory instant-loan traps',
      'Zero phone contact scraping and clear manual wallet repayments',
    ],
    operationalNote:
      'Loan quotes are indicative only and do not constitute loan approval. Applications undergo manual underwriting review and approval is never guaranteed.',
    productHref: '/services/loans',
    icon: <HandCoins className="w-4 h-4" />,
  },
  {
    id: 'bills_payouts',
    tabLabel: 'Bills & Payouts',
    routeLabel: '/app/bills · /app/payouts',
    title: 'Utility Bills Workspace & Bank Payout Requests',
    summary:
      'Organize airtime, data, electricity, and cable TV billers with digital receipts, and submit external bank payout requests tracked through Treasury review.',
    highlights: [
      'Saved biller directory with masked meter and smartcard identifiers',
      'Guided bank payout request flow with clear status tracking',
      'Pending payout holds and full rejection refunds recorded on the ledger',
    ],
    operationalNote:
      'External bank payouts require manual Treasury settlement review. Live external utility vendor fulfillment integrations are not yet operational.',
    productHref: '/services/payments',
    icon: <ReceiptText className="w-4 h-4" />,
  },
  {
    id: 'investments_wealth',
    tabLabel: 'Investments & Wealth',
    routeLabel: '/app/capital-markets · /app/wealth',
    title: 'Fixed-Income Ledger & Wealth Foundation',
    summary:
      'Complete an investor suitability profile, review internal fixed-income ledger tracking, and organize a digital asset reference watchlist.',
    highlights: [
      'Suitability risk assessment and compliance-gated program enrollment',
      'Structured view across Money Market, Treasury Bills, and Bonds',
      'Digital asset reference watchlist with transparent non-live pricing disclosure',
    ],
    operationalNote:
      'External brokerage/exchange execution and live digital asset trading or custody are not operational. Returns are never guaranteed.',
    productHref: '/services/investments',
    icon: <TrendingUp className="w-4 h-4" />,
  },
];

const ScreenMockupContent: React.FC<{ screenId: ShowcaseScreenId }> = ({ screenId }) => {
  switch (screenId) {
    case 'dashboard':
      return (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold text-[#001B40]">Customer Overview</div>
              <div className="text-[9px] text-slate-500">Illustrative Demo Data</div>
            </div>
            <span className="text-[9px] font-semibold text-[#0046AD]">Demo Preview</span>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-[#001B40] to-[#0046AD] p-3.5 text-white space-y-1">
            <div className="text-[9.5px] text-blue-100">Sample NGN Wallet (Demo)</div>
            <div className="text-[20px] font-extrabold font-display tabular-nums">
              ₦285,400.00
            </div>
            <div className="text-[9px] text-blue-100/90 pt-1 border-t border-white/15 flex justify-between">
              <span>Vaults: ₦420,000.00</span>
              <span>Credit: ₦0.00</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
              <div className="text-[9px] text-slate-500">Sample 30D Inflows</div>
              <div className="text-[12px] font-bold text-emerald-700 tabular-nums mt-0.5">
                +₦340,000
              </div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200/80 p-2.5">
              <div className="text-[9px] text-slate-500">Sample 30D Outflows</div>
              <div className="text-[12px] font-bold text-[#001B40] tabular-nums mt-0.5">
                -₦154,600
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-2">
            <div className="text-[10px] font-bold text-[#001B40]">Sample Ledger Entries (Demo)</div>
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <ArrowDownLeft className="w-3 h-3 text-emerald-600" />
                Wallet Credit
              </span>
              <span className="font-bold text-emerald-700 tabular-nums">+₦45,000</span>
            </div>
            <div className="flex items-center justify-between text-[9.5px]">
              <span className="inline-flex items-center gap-1.5 text-slate-700">
                <ArrowUpRight className="w-3 h-3 text-[#0046AD]" />
                Savings Transfer
              </span>
              <span className="font-bold text-[#001B40] tabular-nums">-₦25,000</span>
            </div>
          </div>
        </div>
      );

    case 'wallet':
      return (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-[#001B40]">NGN Wallet &amp; Transfers</div>
            <span className="text-[9px] font-semibold text-emerald-700">Demo Preview</span>
          </div>

          <div className="rounded-2xl bg-[#001B40] p-3.5 text-white space-y-1.5">
            <div className="text-[9.5px] text-blue-200">Sample Balance (Demo)</div>
            <div className="text-[19px] font-extrabold font-display tabular-nums">₦285,400.00</div>
            <div className="text-[9px] text-slate-300 tabular-nums">
              Illustrative daily limit: ₦450,000.00
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-2">
            <div className="text-[10px] font-bold text-[#001B40]">Internal P2P Transfer</div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-[9.5px] text-slate-600 flex justify-between">
              <span>Recipient Wallet</span>
              <span className="font-mono text-[#001B40]">BF-••••-8210</span>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-1.5 text-[9.5px] text-slate-600 flex justify-between">
              <span>Transfer Fee</span>
              <span className="font-bold text-emerald-700 tabular-nums">₦0.00</span>
            </div>
            <div className="w-full py-2 rounded-lg bg-[#0046AD] text-white text-center text-[10px] font-semibold">
              Review &amp; Confirm Transfer
            </div>
          </div>

          <div className="text-[9px] text-slate-500 leading-relaxed">
            Balanced double-entry ledger entries with printable receipts for every settled transaction.
          </div>
        </div>
      );

    case 'savings':
      return (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-[#001B40]">Savings Vaults</div>
            <span className="text-[9px] font-semibold text-slate-600">Demo · 0% Interest</span>
          </div>

          <div className="rounded-2xl bg-[#001B40] p-3.5 text-white space-y-1">
            <div className="text-[9.5px] text-blue-200">Sample Vault Total (Demo)</div>
            <div className="text-[19px] font-extrabold font-display tabular-nums">₦420,000.00</div>
            <div className="text-[9px] text-slate-300">
              Internal ledger tracking · Non-interest-bearing
            </div>
          </div>

          <div className="space-y-2">
            <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-[#001B40]">Emergency Buffer</span>
                <span className="text-[9px] font-semibold text-emerald-700">Flexible</span>
              </div>
              <div className="text-[9px] text-slate-500 tabular-nums">₦270,000 / ₦500,000 (54%)</div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full w-[54%] bg-[#0046AD] rounded-full" />
              </div>
            </div>

            <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold text-[#001B40]">Annual Rent Vault</span>
                <span className="text-[9px] font-semibold text-amber-700 inline-flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" />
                  Locked
                </span>
              </div>
              <div className="text-[9px] text-slate-500 tabular-nums">₦150,000 / ₦300,000 (50%)</div>
              <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full w-[50%] bg-[#FBBF24] rounded-full" />
              </div>
            </div>
          </div>
        </div>
      );

    case 'loans':
      return (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-[#001B40]">Credit &amp; Loans</div>
            <span className="text-[9px] font-semibold text-amber-700">Demo · Manual Review</span>
          </div>

          <div className="rounded-2xl bg-[#001B40] p-3.5 text-white space-y-1">
            <div className="text-[9.5px] text-blue-200">Indicative Loan Quote (Demo)</div>
            <div className="text-[19px] font-extrabold font-display tabular-nums">₦150,000.00</div>
            <div className="text-[9px] text-slate-300">
              3-Month Schedule · 60% DTI Cap Checked
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-2">
            <div className="text-[10px] font-bold text-[#001B40]">Underwriting Safeguards</div>
            <div className="space-y-1.5 text-[9.5px] text-slate-600">
              <div className="flex items-center justify-between">
                <span>Approval Process</span>
                <span className="font-semibold text-[#001B40]">Credit Officer Queue</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Repayment Channel</span>
                <span className="font-semibold text-[#001B40]">Manual NGN Wallet</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Contact Scraping</span>
                <span className="font-semibold text-emerald-700">Never Permitted</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-2.5 text-[9px] text-amber-900 leading-relaxed">
            Applications undergo manual underwriting review. Terms are displayed before acceptance.
          </div>
        </div>
      );

    case 'bills_payouts':
      return (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-[#001B40]">Bills &amp; Bank Payouts</div>
            <span className="text-[9px] font-semibold text-[#0046AD]">Demo Preview</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <div className="rounded-xl bg-white border border-slate-200/80 p-2 text-center space-y-1">
              <Smartphone className="w-3.5 h-3.5 text-emerald-600 mx-auto" />
              <div className="text-[9px] font-semibold text-[#001B40]">Airtime</div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200/80 p-2 text-center space-y-1">
              <Zap className="w-3.5 h-3.5 text-amber-500 mx-auto" />
              <div className="text-[9px] font-semibold text-[#001B40]">DISCOs</div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200/80 p-2 text-center space-y-1">
              <Tv className="w-3.5 h-3.5 text-[#0046AD] mx-auto" />
              <div className="text-[9px] font-semibold text-[#001B40]">Cable TV</div>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[#001B40]">External Bank Payout</span>
              <span className="text-[8.5px] font-semibold text-amber-700 inline-flex items-center gap-0.5">
                <Clock className="w-2.5 h-2.5" />
                Pending Review
              </span>
            </div>
            <div className="text-[9.5px] text-slate-600 tabular-nums">
              Request Ref: PO-••••-419 · ₦30,000.00
            </div>
            <div className="text-[9px] text-slate-500 leading-relaxed">
              Funds held safely on ledger pending manual Treasury settlement confirmation.
            </div>
          </div>

          <div className="rounded-xl bg-slate-100 p-2.5 text-[8.5px] text-slate-600 leading-relaxed">
            Internal ledger receipts generated automatically; live external biller fulfillment is upcoming.
          </div>
        </div>
      );

    case 'investments_wealth':
      return (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-[#001B40]">Investments &amp; Wealth</div>
            <span className="text-[9px] font-semibold text-indigo-700">Demo Preview</span>
          </div>

          <div className="rounded-2xl bg-[#001B40] p-3.5 text-white space-y-1">
            <div className="text-[9.5px] text-blue-200">Suitability Risk Profile</div>
            <div className="text-[15px] font-bold font-display">Balanced · Assessment Ready</div>
            <div className="text-[9px] text-slate-300">
              Internal fixed-income ledger tracking (Demo)
            </div>
          </div>

          <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-[#001B40]">Digital Asset Watchlist</span>
              <Bookmark className="w-3 h-3 text-[#0046AD]" />
            </div>
            <div className="space-y-1.5 text-[9.5px]">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">BTC · Reference Only</span>
                <span className="text-slate-400">No live feed</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700">USDT · Reference Only</span>
                <span className="text-slate-400">No live feed</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 border border-blue-100 p-2.5 flex items-start gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0046AD] shrink-0 mt-0.5" />
            <p className="text-[8.5px] text-slate-600 leading-relaxed">
              No live market quotes, external brokerage execution, or live crypto trading is active yet.
            </p>
          </div>
        </div>
      );
  }
};

export const AppScreensShowcase: React.FC = () => {
  const [selectedId, setSelectedId] = useState<ShowcaseScreenId>('dashboard');
  const active = SHOWCASE_SCREENS.find((s) => s.id === selectedId) || SHOWCASE_SCREENS[0];

  return (
    <section
      id="application-preview"
      className="py-20 sm:py-24 bg-white dark:bg-[#091326] border-t border-slate-200/70 dark:border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
            Inside the Beyond Financials Platform
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
            Explore the actual customer experience
          </h2>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            Select any workspace below to inspect how Beyond Financials organizes everyday balances, savings goal vaults, structured credit, bill workspaces, and wealth planning inside one consistent interface.
          </p>
        </div>

        {/* Interactive Screen Selector Tabs */}
        <div
          role="tablist"
          aria-label="Application screens"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 w-full lg:w-fit"
        >
          {SHOWCASE_SCREENS.map((screen) => {
            const isSelected = screen.id === active.id;
            return (
              <button
                key={screen.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setSelectedId(screen.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                {screen.icon}
                <span>{screen.tabLabel}</span>
              </button>
            );
          })}
        </div>

        {/* 2-Column Showcase: Realistic Smartphone + Structured Product Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Realistic Smartphone Frame */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center py-8 px-6 rounded-3xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200/80 dark:border-slate-800">
            <div className="w-[276px] sm:w-[292px] rounded-[42px] p-[6px] bg-gradient-to-b from-[#334361] via-[#131D33] to-[#0A1224] shadow-[0_28px_60px_rgba(0,27,64,0.24)]">
              <div className="rounded-[36px] bg-[#090D16] p-[5px]">
                <div className="rounded-[31px] bg-[#F8FAFC] overflow-hidden text-left min-h-[430px] flex flex-col justify-between">
                  <div>
                    {/* Status Bar */}
                    <div className="flex items-center justify-between px-5 pt-3 pb-1 text-[#001B40]">
                      <span className="text-[11px] font-bold tabular-nums">9:41</span>
                      <div className="w-[68px] h-[16px] rounded-full bg-[#090D16]" />
                      <div className="flex items-center gap-1">
                        <Wifi className="w-3 h-3 stroke-[2.4]" aria-hidden="true" />
                        <span className="w-[16px] h-[8px] rounded-[2px] border border-current p-[1px] flex items-center">
                          <span className="w-full h-full bg-current rounded-[1px]" />
                        </span>
                      </div>
                    </div>

                    <ScreenMockupContent screenId={active.id} />
                  </div>

                  <div className="pb-2.5 pt-1 bg-[#F8FAFC]">
                    <div className="w-24 h-[3.5px] rounded-full bg-[#001B40]/80 mx-auto" />
                  </div>
                </div>
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400 text-center">
              Portal screen: <span className="font-mono">{active.routeLabel}</span> · Illustrative demo data (not live customer funds)
            </p>
          </div>

          {/* Right: Editorial Details & Direct Portal Action */}
          <div className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Customer Web Portal · {active.routeLabel}
              </p>
              <h3 className="text-2xl sm:text-3xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
                {active.title}
              </h3>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
                {active.summary}
              </p>
            </div>

            <ul className="space-y-3 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              {active.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-3 text-sm sm:text-[15px] text-slate-700 dark:text-slate-200"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-[#0046AD] dark:bg-[#FBBF24] mt-2 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <span className="font-semibold text-[#001B40] dark:text-white">Operational note: </span>
              {active.operationalNote}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/register"
                className="px-6 py-3 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <span>Create Customer Account</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={active.productHref}
                className="px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 text-[#001B40] dark:text-slate-200 hover:border-[#0046AD] dark:hover:border-blue-400 hover:text-[#0046AD] dark:hover:text-blue-400 font-semibold text-sm transition-colors whitespace-nowrap"
              >
                Read Product Overview
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
