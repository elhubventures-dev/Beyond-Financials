/**
 * Beyond Financials - About Us & Platform Mission (/about)
 *
 * Presents the Beyond Financials mission, real platform architecture,
 * operational honesty, and customer-first commitments without fabricated
 * customer counts, awards, or pre-launch waitlist framing.
 */

import React from 'react';
import { SEOHead } from '../components/seo/SEOHead';
import { Link } from '../router/Router';
import { useAuth } from '../providers/AuthProvider';
import {
  Compass,
  Target,
  ShieldCheck,
  Zap,
  Users,
  Layers,
  ArrowRight,
  Scale,
  HeartHandshake,
  Clock,
} from 'lucide-react';

interface AboutPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const AboutPage: React.FC<AboutPageProps> = () => {
  const { isAuthenticated } = useAuth();

  const problemsAndSolutions = [
    {
      problem: 'Fragmented Financial Accounts',
      problemDesc:
        'People and small businesses often juggle 3 to 6 separate apps for wallet balances, goal savings, credit schedules, and utility payments — losing clarity across scattered histories.',
      solution: 'One Connected Customer Portal',
      solutionDesc:
        'Beyond Financials brings your NGN digital wallet, savings vaults, structured credit workspace, utility bill records, bank payouts, and wealth overview onto one reconciled ledger.',
    },
    {
      problem: 'Predatory & Harassing Lending Practices',
      problemDesc:
        'Abusive lending apps rely on phone-book contact scraping, opaque charges, and third-party intimidation whenever borrowers face cash-flow strain.',
      solution: 'Ethical, Manual Credit Underwriting',
      solutionDesc:
        'Upfront instalment previews before submission, a strict 60% debt-to-income affordability guardrail, manual review, and a permanent ban on contact-list scraping or harassment.',
    },
    {
      problem: 'Eroding Savings & Exaggerated Yield Claims',
      problemDesc:
        'Everyday spending quickly drains unsegregated balances, while many platforms promote unrealistic or guaranteed return rates that obscure risk.',
      solution: 'Non-Interest-Bearing Goal Savings Vaults',
      solutionDesc:
        'Dedicated Flexible and Time-Locked internal ledger vaults keep goal balances cleanly separated from daily wallet spending with 0% advertised interest and zero fabricated yield promises. Internal ledger balances do not represent independently safeguarded bank deposits.',
    },
    {
      problem: 'Opaque Settlement & Unclear Operational Boundaries',
      problemDesc:
        'Users are rarely told which actions are automated, which require manual compliance or Treasury checks, and which partner integrations are still expanding.',
      solution: 'Radical Operational Honesty',
      solutionDesc:
        'We clearly label what is active inside the web portal, where manual KYC, credit, and Treasury reviews apply, and which external vendor, brokerage, and mobile app releases are coming soon.',
    },
  ];

  const foundationalPrinciples = [
    {
      icon: <Layers className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
      title: 'Unified Simplicity',
      desc: 'Essential financial workspaces organized inside one responsive web portal — with native iOS and Android apps coming soon.',
    },
    {
      icon: <Scale className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
      title: 'Operational Transparency',
      desc: 'We state plainly that Beyond Financials is a financial technology platform, not a licensed commercial bank, and clearly explain manual review workflows.',
    },
    {
      icon: <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
      title: 'Security by Architecture',
      desc: 'Protected by HttpOnly cookie sessions, CSRF origin checks, optional WebAuthn passkeys on supported devices, encrypted KYC storage, and role-based staff governance.',
    },
    {
      icon: <HeartHandshake className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
      title: 'Customer Dignity First',
      desc: 'Zero phone-book scraping, zero third-party borrower shaming, and zero guaranteed investment or savings return claims.',
    },
    {
      icon: <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      title: 'Structured KYC Progression',
      desc: 'Clear Tier 1–3 identity verification requirements explained up front so customers understand exactly what each transaction limit requires.',
    },
    {
      icon: <Zap className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
      title: 'Double-Entry Accountability',
      desc: 'Every internal transfer, vault movement, utility bill entry, repayment, and payout hold posts as a balanced ledger record with a reference ID.',
    },
  ];

  const targetAudiences = [
    {
      title: 'Everyday Consumers & Families',
      desc: 'Households organizing daily NGN wallet balances, emergency buffers, rent and tuition goal vaults, and recurring utility records.',
      segment: 'Retail',
    },
    {
      title: 'Salary Earners & Civil Servants',
      desc: 'Professionals managing structured cash flow, disciplined goal reserves, and transparent instalment credit reviewed against fair DTI limits.',
      segment: 'Employed',
    },
    {
      title: 'Entrepreneurs & Small Businesses',
      desc: 'Operators who want printable ledger statements, saved beneficiary directories, and guided bank payout tracking in one workspace.',
      segment: 'Business',
    },
    {
      title: 'Students & Young Professionals',
      desc: 'First-time financial planners building consistent saving habits and transparent credit awareness without predatory app traps.',
      segment: 'Next Gen',
    },
    {
      title: 'Suitability-Minded Planners',
      desc: 'Customers documenting risk profiles and consolidated NGN wealth allocations ahead of regulated capital-markets expansion.',
      segment: 'Wealth',
    },
    {
      title: 'Expanding Ecosystem Partners',
      desc: 'Merchants, agent networks, and licensed financial institutions exploring compliant integrations as our partner scope expands.',
      segment: 'Ecosystem',
    },
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-[#060D1B]">
      <SEOHead
        title="About Beyond Financials | Digital Financial Platform for Nigeria"
        description="Learn about Beyond Financials, our mission, our unified NGN financial web portal, operational transparency, and upcoming iOS and Android apps."
        canonicalPath="/about"
      />

      {/* Hero Section */}
      <section className="relative pt-14 pb-20 lg:pt-20 lg:pb-24 bg-gradient-to-b from-[#001B40] to-[#042454] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-5">
            <p className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
              About Beyond Financials
            </p>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-extrabold font-display tracking-tight text-white leading-[1.08] text-balance">
              Financial tools designed around{' '}
              <span className="text-[#FBBF24]">real financial lives</span>.
            </h1>

            <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              Beyond Financials is a Nigerian financial technology platform uniting NGN wallet accounting, internal ledger savings vaults, transparent credit workflows, utility bill records, bank payouts, and wealth tracking inside one secure web portal.
            </p>
          </div>

          {/* Grounded Platform Facts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-white/15">
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Platform Today
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                Responsive Web Portal
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Accounting Core
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                Double-Entry Ledger
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Credit Ethos
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                Zero Contact Scraping
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Mobile Apps
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                iOS &amp; Android Soon
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vision & Mission Grid */}
      <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-900/50 flex items-center justify-center text-[#0046AD] dark:text-blue-400">
                <Compass className="w-5 h-5" />
              </div>
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
                  Our Long-Term Vision
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-[#001B40] dark:text-white">
                  One Account. Every Essential Financial Workflow.
                </h2>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm sm:text-base">
                  We want individuals and businesses across Nigeria to manage their NGN liquidity, goal reserves, structured financing, bills, and future regulated investments from one transparent relationship — without guesswork or hidden conditions.
                </p>
              </div>
            </div>

            <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-5">
              <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-900/50 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Target className="w-5 h-5" />
              </div>
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-600 dark:text-amber-400">
                  Our Mission
                </p>
                <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-[#001B40] dark:text-white">
                  Financial Technology Built on Clarity &amp; Respect
                </h2>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed text-sm sm:text-base">
                  We engineer accountable financial software with disciplined double-entry accounting, honest risk disclosures, manual compliance and Treasury controls, and complete respect for customer privacy. Beyond Financials is a fintech platform, not a licensed commercial bank.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* The Problem & Our Solution */}
      <section className="py-20 bg-white dark:bg-[#0C172B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Why Beyond Financials Exists
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Solving Everyday Financial Friction Honestly
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Digital finance in Nigeria has grown rapidly, yet clarity, dignity, and honest operational boundaries remain rare. Here is how our platform addresses them.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
            {problemsAndSolutions.map((item, idx) => (
              <div
                key={idx}
                className="p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#060D1B] space-y-6"
              >
                <div className="space-y-2 pb-5 border-b border-slate-200 dark:border-slate-800">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                    The Common Friction
                  </p>
                  <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                    {item.problem}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.problemDesc}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    The Beyond Financials Approach
                  </p>
                  <h4 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                    {item.solution}
                  </h4>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.solutionDesc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Foundational Principles */}
      <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B] border-t border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center max-w-3xl mx-auto space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Operating Tenets
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Principles Behind Every Workspace
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300">
              Engineering choices, compliance reviews, and partner integrations follow these non-negotiable standards.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {foundationalPrinciples.map((item, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-4 hover:border-[#0046AD]/40 transition-colors"
              >
                <div className="p-2.5 bg-[#F8FAFC] dark:bg-[#060D1B] rounded-xl border border-slate-200 dark:border-slate-800 w-fit">
                  {item.icon}
                </div>
                <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                  {item.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Who We Serve */}
      <section className="py-20 bg-white dark:bg-[#0C172B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Built for Nigeria
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Who Uses Beyond Financials
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Designed for households, salaried professionals, entrepreneurs, and future ecosystem partners who value disciplined money tools.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {targetAudiences.map((aud, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#060D1B] space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold uppercase tracking-wider text-[#0046AD] dark:text-blue-400">
                    {aud.segment}
                  </span>
                  <span className="font-mono text-slate-400 dark:text-slate-500">0{idx + 1}</span>
                </div>
                <h3 className="text-base font-bold font-display text-[#001B40] dark:text-white">
                  {aud.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {aud.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform Reality & Expansion Scope */}
      <section className="py-16 bg-[#F8FAFC] dark:bg-[#060D1B] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-6">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                  Operational Clarity: Today vs. Expanding Scope
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  A transparent breakdown of how the platform operates across web, manual compliance, and future releases.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="space-y-2 p-5 rounded-xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Customer Web Portal Today
                </p>
                <h4 className="text-sm font-bold text-[#001B40] dark:text-white">
                  Wallet, Vaults, Bills &amp; Account Security
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Register and manage your double-entry NGN wallet, ₦0 internal transfers, internal ledger savings vaults, bill records, beneficiary directory, printable statements, and optional WebAuthn passkeys on supported devices.
                </p>
              </div>

              <div className="space-y-2 p-5 rounded-xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0046AD] dark:text-blue-400">
                  Manual Governance Workflows
                </p>
                <h4 className="text-sm font-bold text-[#001B40] dark:text-white">
                  KYC Verification, Credit &amp; Bank Payouts
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Identity verification tiers, loan underwriting (with 60% DTI limits), and external bank payout settlement undergo deliberate manual Compliance and Treasury review rather than blind automation.
                </p>
              </div>

              <div className="space-y-2 p-5 rounded-xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Coming Soon &amp; Expanding Scope
                </p>
                <h4 className="text-sm font-bold text-[#001B40] dark:text-white">
                  iOS &amp; Android Apps, Live Vendors &amp; Regulated Markets
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Official Apple App Store and Google Play apps, live third-party utility vendor fulfillment, regulated brokerage execution, and live digital asset services are planned ahead and clearly labeled until live.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Portal CTA Banner */}
      <section className="py-20 bg-[#001B40] text-white border-t border-white/10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-7">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#FBBF24]">
              Customer Web Portal · iOS &amp; Android Coming Soon
            </p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold font-display text-balance">
              Explore Beyond Financials Today
            </h2>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Create your free account to explore the responsive customer web portal or browse our complete financial product catalog.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link
              to={isAuthenticated ? '/app' : '/register'}
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#FBBF24] text-[#001B40] font-bold text-sm sm:text-base hover:bg-amber-300 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>{isAuthenticated ? 'Open Customer Portal' : 'Create Free Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/services"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm sm:text-base transition-colors border border-white/20 inline-flex items-center justify-center whitespace-nowrap"
            >
              Explore All Products
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
