/**
 * Beyond Financials - Complete 9-Product Financial Ecosystem Showcase
 *
 * Clearly explains every product area of the Beyond Financials platform with
 * accurate operational distinctions between core web portal features,
 * manual review workflows, and expanding/upcoming external integrations.
 */

import React, { useState } from 'react';
import { Link } from '../../router/Router';
import {
  Wallet,
  ArrowLeftRight,
  PiggyBank,
  HandCoins,
  ReceiptText,
  Landmark,
  TrendingUp,
  Coins,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';

type ProductScopeGroup = 'portal' | 'review' | 'expanding';

interface EcosystemProduct {
  id: string;
  index: string;
  title: string;
  category: string;
  availability: string;
  scopeGroup: ProductScopeGroup;
  description: string;
  capabilities: string[];
  href: string;
  icon: React.ReactNode;
}

const PRODUCTS_CATALOG: EcosystemProduct[] = [
  {
    id: 'digital-wallet',
    index: '01',
    title: 'Digital Wallet',
    category: 'Core Ledger',
    availability: 'Web Portal',
    scopeGroup: 'portal',
    description:
      'An NGN digital wallet backed by double-entry ledger accounting, tier-governed limits, and downloadable monthly statements.',
    capabilities: [
      'Real-time ledger balance and hold visibility',
      'Printable transaction receipts and statements',
      'KYC-tiered single and daily transaction caps',
    ],
    href: '/services/banking',
    icon: <Wallet className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
  },
  {
    id: 'transfers-payments',
    index: '02',
    title: 'Transfers & Payments',
    category: 'Internal Movement',
    availability: 'Web Portal',
    scopeGroup: 'portal',
    description:
      'Send internal wallet-to-wallet NGN transfers between verified Beyond Financials accounts with saved beneficiaries and ₦0.00 internal transfer fees.',
    capabilities: [
      'Verified recipient lookup before confirmation',
      'Saved beneficiary directory with search',
      'Instant internal double-entry settlement',
    ],
    href: '/services/banking',
    icon: <ArrowLeftRight className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
  },
  {
    id: 'savings-vaults',
    index: '03',
    title: 'Savings Vaults',
    category: 'Goal Tracking',
    availability: 'Web Portal',
    scopeGroup: 'portal',
    description:
      'Set aside money for rent, tuition, business inventory, or emergencies in Flexible or Time-Locked internal ledger goal vaults separate from spending cash.',
    capabilities: [
      'Flexible vaults and time-locked discipline vaults',
      'Target milestone progress tracking',
      'Non-interest-bearing internal ledger tracking (0% interest advertised)',
    ],
    href: '/services/savings',
    icon: <PiggyBank className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
  },
  {
    id: 'credit-loans',
    index: '04',
    title: 'Credit & Loans',
    category: 'Structured Financing',
    availability: 'Manual Underwriting',
    scopeGroup: 'review',
    description:
      'Preview indicative principal, interest, and repayment schedules upfront before submitting a loan application into our manual credit underwriting queue.',
    capabilities: [
      'Indicative server-calculated repayment quotes (not an approval)',
      'Manual credit officer review & 60% DTI limit',
      'Respectful wallet repayments — zero contact scraping',
    ],
    href: '/services/loans',
    icon: <HandCoins className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
  },
  {
    id: 'utility-bills',
    index: '05',
    title: 'Utility Bills',
    category: 'Everyday Payments',
    availability: 'Web Portal · External Vendors Upcoming',
    scopeGroup: 'portal',
    description:
      'Organize airtime, mobile data, electricity DISCOs, and cable TV payments with saved billers, masked meter identifiers, and ledger receipts.',
    capabilities: [
      'Airtime, Data, Electricity & Cable TV workspace',
      'Saved biller directory with masked identifiers',
      'Live external utility vendor fulfillment is upcoming',
    ],
    href: '/services/payments',
    icon: <ReceiptText className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
  },
  {
    id: 'bank-payouts',
    index: '06',
    title: 'Bank Payouts',
    category: 'Treasury Settlement',
    availability: 'Manual Treasury Review',
    scopeGroup: 'review',
    description:
      'Submit external NGN bank payout requests from your wallet with transparent ledger holds, settlement status tracking, and automatic rejection refunds.',
    capabilities: [
      'Guided 3-step bank payout request workflow',
      'Manual Treasury settlement verification',
      'Full status audit trail — not instant external banking',
    ],
    href: '/services/banking',
    icon: <Landmark className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
  },
  {
    id: 'investments-capital-markets',
    index: '07',
    title: 'Investments & Capital Markets',
    category: 'Portfolio Foundation',
    availability: 'Internal Tracking · Regulated Access Planned',
    scopeGroup: 'expanding',
    description:
      'Review internal fixed-income ledger tracking across money market, treasury bills, and bonds while regulated external brokerage access is being prepared.',
    capabilities: [
      'Structured instrument catalog and event timeline',
      'Clear internal ledger vs. unavailable external brokerage distinction',
      'No live exchange execution or guaranteed returns',
    ],
    href: '/services/investments',
    icon: <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
  },
  {
    id: 'wealth-digital-assets',
    index: '08',
    title: 'Wealth & Digital Assets',
    category: 'Long-Term Planning',
    availability: 'Watchlist & Suitability · Live Trading Planned',
    scopeGroup: 'expanding',
    description:
      'Complete an investor suitability assessment, view consolidated NGN net wealth, and maintain a digital asset reference watchlist.',
    capabilities: [
      'Suitability risk profiling & program pre-access',
      'Digital asset reference watchlist (no live price feed)',
      'Live crypto trading, FX & custody are not operational',
    ],
    href: '/services/crypto',
    icon: <Coins className="w-5 h-5 text-amber-500 dark:text-amber-400" />,
  },
  {
    id: 'account-security',
    index: '09',
    title: 'Account Management & Security',
    category: 'Identity & Protection',
    availability: 'Web Portal',
    scopeGroup: 'portal',
    description:
      'Protect your profile with optional WebAuthn passkeys on supported devices, active session controls, tiered manual KYC identity verification, and HttpOnly cookie authentication.',
    capabilities: [
      'Optional WebAuthn passkeys on supported devices and browsers',
      'Tiered manual KYC dossier verification',
      'Active session monitoring and instant sign-out',
    ],
    href: '/security',
    icon: <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
  },
];

export const PillarsSection: React.FC = () => {
  const [filter, setFilter] = useState<'all' | ProductScopeGroup>('all');

  const filteredProducts = PRODUCTS_CATALOG.filter((item) => {
    if (filter === 'all') return true;
    return item.scopeGroup === filter;
  });

  return (
    <section
      id="products"
      className="py-20 sm:py-24 bg-[#F8FAFC] dark:bg-[#060D1B] border-t border-slate-200/70 dark:border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Header Row */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
              Products &amp; Capabilities
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
              Nine connected workspaces in one financial platform
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Every product clearly distinguishes what operates inside the customer web portal today, what undergoes manual compliance or Treasury review, and what is being prepared for future external partner connectivity.
            </p>
          </div>

          <Link
            to="/services"
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#001B40] dark:bg-[#0046AD] text-white text-sm font-semibold hover:bg-[#002B66] dark:hover:bg-blue-600 transition-colors self-start lg:self-auto whitespace-nowrap shrink-0"
          >
            <span>Explore Product Directory</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Interactive Filter Tabs (Segmented Control) */}
        <div
          role="tablist"
          aria-label="Filter products by operational mode"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl border border-slate-200/80 dark:border-slate-800"
        >
          {[
            { id: 'all', label: `All Products (${PRODUCTS_CATALOG.length})` },
            { id: 'portal', label: 'Core Web Portal (5)' },
            { id: 'review', label: 'Manual Review Workflows (2)' },
            { id: 'expanding', label: 'Expanding Scope (2)' },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id as 'all' | ProductScopeGroup)}
                className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Products Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((product) => (
            <article
              key={product.id}
              className="flex flex-col justify-between p-6 sm:p-7 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 hover:border-[#0046AD]/40 dark:hover:border-blue-500/40 transition-colors"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800/90 flex items-center justify-center shrink-0">
                    {product.icon}
                  </div>
                  <span className="text-xs font-mono font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                    {product.index}
                  </span>
                </div>

                {/* Unboxed Metadata Line (Zero Pill Clutter) */}
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="text-[#0046AD] dark:text-blue-400 font-semibold">
                    {product.category}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{product.availability}</span>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                    {product.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {product.description}
                  </p>
                </div>

                <ul className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  {product.capabilities.map((cap) => (
                    <li
                      key={cap}
                      className="flex items-start gap-2.5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#0046AD] dark:bg-blue-400 mt-1.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-5 mt-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <Link
                  to={product.href}
                  className="text-xs sm:text-sm font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>Product Details</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  to="/register"
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white transition-colors whitespace-nowrap"
                >
                  Open Account
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
