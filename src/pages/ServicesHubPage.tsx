/**
 * Beyond Financials - Products & Services Hub Page (/services)
 *
 * Product-led catalog showcasing the Beyond Financials ecosystem across
 * web portal capabilities, manual compliance/Treasury workflows, and expanding scope.
 */

import React, { useState } from 'react';
import { SERVICES_LIST } from '../data/servicesData';
import { ServiceStatusBadge } from '../components/services/ServiceStatusBadge';
import { SEOHead } from '../components/seo/SEOHead';
import { Link } from '../router/Router';
import { useAuth } from '../providers/AuthProvider';
import { MobileAppsSection } from '../components/landing/MobileAppsSection';
import {
  Landmark,
  PiggyBank,
  HandCoins,
  CreditCard,
  TrendingUp,
  Coins,
  ArrowRight,
  ShieldCheck,
  Database,
  Layers,
  CheckCircle2,
} from 'lucide-react';

interface ServicesHubPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const ServicesHubPage: React.FC<ServicesHubPageProps> = () => {
  const { isAuthenticated } = useAuth();
  const [filter, setFilter] = useState<'all' | 'portal' | 'expanding'>('all');

  const filteredServices = SERVICES_LIST.filter((s) => {
    if (filter === 'portal') return s.status === 'AVAILABLE' || s.status === 'JOIN_WAITLIST';
    if (filter === 'expanding') return s.status === 'COMING_SOON' || s.status === 'FUTURE';
    return true;
  });

  const getServiceIcon = (slug: string) => {
    switch (slug) {
      case 'banking':
        return <Landmark className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />;
      case 'savings':
        return <PiggyBank className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />;
      case 'loans':
        return <HandCoins className="w-5 h-5 text-amber-600 dark:text-amber-400" />;
      case 'payments':
        return <CreditCard className="w-5 h-5 text-teal-600 dark:text-teal-400" />;
      case 'investments':
        return <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />;
      case 'crypto':
        return <Coins className="w-5 h-5 text-amber-600 dark:text-amber-400" />;
      default:
        return <Layers className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />;
    }
  };

  const hubFaqs = [
    {
      question: 'How do the products connect inside one Beyond Financials account?',
      answer:
        'Every product shares one verified customer profile and one double-entry NGN ledger. Your primary wallet funds Flexible and Time-Locked savings vaults, records utility bill payments, services active loan repayments, and tracks external bank payout requests in one history.',
    },
    {
      question: 'Which features are active in the web portal today, and which are expanding?',
      answer:
        'Account registration, profile and KYC verification submission, digital NGN wallet management, internal wallet transfers, savings vaults, loan quote and application workflows, utility bill ledger records, bank payout requests, and wealth/capital-markets tracking workspaces are built into the web portal. External bank settlement, KYC approval, and credit underwriting involve manual review; live third-party utility vendor fulfillment, regulated brokerage execution, live crypto trading, and native iOS and Android apps are upcoming.',
    },
    {
      question: 'Is Beyond Financials a licensed commercial bank?',
      answer:
        'No. Beyond Financials is a financial technology platform, not a licensed commercial bank, and does not claim CBN commercial banking licensing or NDIC deposit insurance. Internal ledger balances do not imply live external commercial banking connectivity.',
    },
    {
      question: 'Do I need separate logins for savings, loans, and wealth tracking?',
      answer:
        'No. One Beyond Financials account gives you access to every workspace in the customer web portal, protected by HttpOnly cookie sessions, CSRF safeguards, and optional WebAuthn passkeys on supported devices and browsers.',
    },
  ];

  return (
    <div className="bg-[#F8FAFC] dark:bg-[#060D1B]">
      <SEOHead
        title="Financial Products & Platform Directory | Beyond Financials"
        description="Explore the Beyond Financials platform: NGN digital wallet, savings vaults, transparent credit, utility bill payments, bank payouts, and wealth tracking."
        canonicalPath="/services"
      />

      {/* Product Directory Hero */}
      <section className="bg-gradient-to-b from-[#001B40] to-[#042454] text-white pt-14 pb-20 lg:pt-20 lg:pb-24 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-5">
            <p className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
              Beyond Financials Product Directory
            </p>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold font-display tracking-tight text-white leading-[1.1] text-balance">
              One Connected Platform for Everyday Money and Structured Growth
            </h1>

            <p className="text-base sm:text-lg text-slate-200 leading-relaxed">
              Manage your NGN digital wallet, organize internal ledger savings vaults, review structured credit terms, pay utility bills, request bank payouts, and track wealth allocations inside one secure customer web portal.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              <Link
                to={isAuthenticated ? '/app' : '/register'}
                className="bg-[#FBBF24] text-[#001B40] px-7 py-3.5 rounded-xl font-bold text-sm sm:text-base hover:bg-amber-300 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>{isAuthenticated ? 'Open Customer Portal' : 'Create Free Account'}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>

              <a
                href="#catalog"
                className="px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm sm:text-base border border-white/20 transition-colors inline-flex items-center justify-center whitespace-nowrap"
              >
                Browse All Products
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* Catalog & Filter Section */}
      <section id="catalog" className="py-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Complete Product Catalog
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Explore every financial workspace
            </h2>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Each product page explains exactly what is active in the customer web portal, where manual compliance or Treasury review applies, and which partner integrations are expanding next.
            </p>
          </div>

          {/* Segmented Filter Controls */}
          <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filter === 'all'
                  ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
              }`}
            >
              All Products ({SERVICES_LIST.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('portal')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filter === 'portal'
                  ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
              }`}
            >
              Web Portal &amp; Review
            </button>
            <button
              type="button"
              onClick={() => setFilter('expanding')}
              className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                filter === 'expanding'
                  ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
              }`}
            >
              Expanding Scope
            </button>
          </div>
        </div>

        {/* Product Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
          {filteredServices.map((service) => (
            <div
              key={service.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] hover:border-[#0046AD]/50 dark:hover:border-blue-500/50 transition-colors p-7"
            >
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="w-11 h-11 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center">
                    {getServiceIcon(service.slug)}
                  </div>
                  <ServiceStatusBadge status={service.status} size="sm" />
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
                    {service.category}
                  </p>
                  <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                    {service.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {service.shortDescription}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  {service.features.slice(0, 3).map((feat, fIdx) => (
                    <div key={fIdx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400 flex-shrink-0 mt-0.5" />
                      <span className="line-clamp-1">{feat.title}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-6 mt-6 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
                <Link
                  to={`/services/${service.slug}`}
                  className="text-xs sm:text-sm font-bold text-[#0046AD] dark:text-blue-400 hover:text-[#001B40] dark:hover:text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <span>Explore Product</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>

                <Link
                  to={isAuthenticated ? '/app' : '/register'}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800/80 hover:bg-[#FBBF24] hover:text-[#001B40] text-slate-800 dark:text-slate-200 text-xs font-bold transition-colors whitespace-nowrap"
                >
                  {isAuthenticated ? 'Open Portal' : 'Get Started'}
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Why One Connected Architecture */}
      <section className="py-20 bg-white dark:bg-[#0C172B] border-t border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Unified Financial Architecture
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Why one connected portal matters
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Instead of juggling fragmented apps for wallets, goal reserves, credit schedules, and bills, Beyond Financials brings your records onto one reconciled ledger.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">
            <div className="p-8 rounded-2xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-[#0046AD] dark:text-blue-400 flex items-center justify-center">
                <Database className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                One Double-Entry Ledger
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Wallet transfers, vault contributions, utility bill records, loan repayments, and bank payout holds reconcile with unique reference IDs and printable statements.
              </p>
            </div>

            <div className="p-8 rounded-2xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-[#0046AD] dark:text-blue-400 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                One Verified Identity Profile
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Complete progressive Tier 1–3 KYC verification once with encrypted document storage and manual compliance review—unlocking higher limits across the portal.
              </p>
            </div>

            <div className="p-8 rounded-2xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/60 text-[#0046AD] dark:text-blue-400 flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                Honest Roadmap Expansion
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                As external utility vendor fulfillment, regulated brokerage partners, digital asset services, and native iOS and Android apps launch, they plug directly into your existing profile.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Product Directory FAQs */}
      <section className="py-20 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="text-center space-y-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
            Common Questions
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
            Product Directory Questions
          </h2>
          <p className="text-base text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
            Clear answers on how Beyond Financials products work today and what is expanding next.
          </p>
        </div>

        <div className="space-y-4">
          {hubFaqs.map((faq, idx) => (
            <div
              key={idx}
              className="p-6 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-2"
            >
              <h3 className="text-base sm:text-lg font-bold font-display text-[#001B40] dark:text-white">
                {faq.question}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {faq.answer}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Mobile Apps Coming Soon & Web Portal CTA */}
      <MobileAppsSection />
    </div>
  );
};
