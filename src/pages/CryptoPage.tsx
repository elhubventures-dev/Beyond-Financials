/**
 * Beyond Financials - Wealth & Digital Assets Page (/services/crypto)
 *
 * Product page detailing the consolidated wealth overview, suitability profiling,
 * and reference-only watchlist inside the customer web portal while clearly
 * disclosing that live crypto trading, FX, live price feeds, and digital asset
 * custody are NOT operational.
 */

import React from 'react';
import { getServiceBySlug } from '../data/servicesData';
import { SEOHead } from '../components/seo/SEOHead';
import { ServiceHero } from '../components/services/ServiceHero';
import { ServiceOverview } from '../components/services/ServiceOverview';
import { FeatureGrid } from '../components/services/FeatureGrid';
import { ServiceBenefits } from '../components/services/ServiceBenefits';
import { ServiceHowItWorks } from '../components/services/ServiceHowItWorks';
import { ServiceFAQ } from '../components/services/ServiceFAQ';
import { RelatedServices } from '../components/services/RelatedServices';
import { ServiceWaitlistCTA } from '../components/services/ServiceWaitlistCTA';
import { Coins, Globe2, ArrowRightLeft, Lock, Info } from 'lucide-react';

interface CryptoPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const CryptoPage: React.FC<CryptoPageProps> = ({ onOpenWaitlist }) => {
  const service = getServiceBySlug('crypto')!;

  const wealthPillars = [
    {
      title: 'Consolidated Wealth Snapshot',
      status: 'Web Portal',
      desc: 'Review your NGN wallet balance, savings vault totals, and suitability status inside one clean Wealth workspace.',
      icon: <Coins className="w-5 h-5 text-amber-500" />,
    },
    {
      title: 'Reference-Only Asset Watchlist',
      status: 'Web Portal (Reference Only)',
      desc: 'Track asset categories in a non-transactional reference watchlist without misleading simulated live tickers or fabricated market feeds.',
      icon: <Globe2 className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
    },
    {
      title: 'Digital Asset & FX Conversion',
      status: 'Coming Soon · Not Operational',
      desc: 'Compliant digital asset conversion and cross-currency workflows remain planned for future regulated phases and are not active today.',
      icon: <ArrowRightLeft className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
    },
    {
      title: 'Regulated Digital Custody',
      status: 'Coming Soon · Not Operational',
      desc: 'Live cryptocurrency custody, deposits, withdrawals, and order execution will only launch once applicable regulatory approvals are secured.',
      icon: <Lock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
    },
  ];

  return (
    <div className="bg-[#F8FAFC] dark:bg-[#060D1B]">
      <SEOHead
        title={service.metaTitle}
        description={service.metaDescription}
        canonicalPath={service.canonicalPath}
      />

      {/* Hero Section */}
      <ServiceHero
        service={service}
        onOpenWaitlist={onOpenWaitlist}
        badgeLabel="Wealth & Digital Assets"
      />

      {/* Narrative Overview */}
      <ServiceOverview
        title="Consolidated Wealth Visibility Today, Regulated Digital Assets Carefully Planned"
        subtitle="Review your wealth allocation, complete suitability profiling, and maintain a reference watchlist in the web portal — while live crypto trading, FX, and digital custody remain non-operational."
        category={service.category}
        narrativeParagraphs={[
          'Inside the Beyond Financials customer web portal, the Wealth workspace brings together your NGN liquidity, internal ledger savings totals, risk-suitability profile, and a reference-only watchlist so you can plan your broader financial picture responsibly.',
          'We are explicit about what is not live: Beyond Financials does not offer live cryptocurrency buying, selling, swapping, FX conversion, real-time market price feeds, or blockchain asset custody today. Digital assets are volatile and can lose value; any live digital asset capabilities will only be introduced under proper regulatory authorization.',
        ]}
        keyHighlights={[
          'Consolidated Wealth workspace showing NGN wallet liquidity and savings vault reserves',
          'Built-in investor risk-suitability questionnaire before future asset access',
          'Reference-only watchlist — no simulated live tickers or fabricated price feeds',
          'Live crypto trading, FX conversion, and digital asset custody are NOT operational today',
          'Zero guaranteed returns and clear risk disclosures throughout the portal',
        ]}
        ecosystemConnectionText="Your Wealth workspace aggregates balances across your NGN digital wallet, Savings Vaults, and Capital Markets tracking inside one customer session."
      />

      {/* Capabilities Breakdown Grid */}
      <section className="py-20 bg-white dark:bg-[#0C172B] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Current Portal Scope vs. Planned Expansion
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              A Disciplined Approach to Wealth &amp; Digital Assets
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Clear separation between today&apos;s consolidated web portal tools and future regulated digital asset services.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {wealthPillars.map((item, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#060D1B] space-y-3 hover:border-[#0046AD]/40 transition-colors"
              >
                <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 w-fit">
                  {item.icon}
                </div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {item.status}
                </p>
                <h3 className="text-base font-bold font-display text-[#001B40] dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Regulatory Notice Banner */}
      <section className="py-12 bg-slate-100 dark:bg-[#0C172B] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 border border-blue-100 dark:border-blue-900/50">
                <Info className="w-5 h-5" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold font-display text-[#001B40] dark:text-white">
                Digital Asset Operational Status &amp; Risk Notice
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The Wealth &amp; Digital Assets workspace provides consolidated NGN visibility, suitability profiling, and a reference-only watchlist (with no live market price feed). Live cryptocurrency trading, FX conversion, and blockchain asset custody are NOT operational on Beyond Financials today. Digital assets are subject to significant market volatility and risk of capital loss.
            </p>
          </div>
        </div>
      </section>

      {/* Feature Capabilities Grid */}
      <FeatureGrid
        id="features"
        badge="Workspace Scope"
        title="Wealth Overview & Planned Digital Capabilities"
        subtitle="Every capability clearly distinguishes live portal tracking from future regulated services."
        features={service.features}
      />

      {/* Benefits Breakdown */}
      <ServiceBenefits
        badge="Practical Clarity"
        title="Built for Transparent Financial Planning"
        subtitle="Supporting individuals and professionals who want honest visibility without speculative hype."
        benefits={service.benefits}
      />

      {/* How It Operates */}
      <ServiceHowItWorks
        badge="Portal Walkthrough"
        title="How the Wealth Workspace Operates"
        subtitle="Verify your identity, review your suitability profile, and view consolidated balances in one workspace."
        steps={service.workflow}
      />

      {/* Service FAQs */}
      <ServiceFAQ
        badge="Compliance & Risk"
        title="Wealth & Digital Assets Questions"
        subtitle="Straightforward answers on our reference watchlist, non-operational crypto trading status, and regulatory approach."
        faqs={service.faqs}
      />

      {/* Related Services */}
      <RelatedServices
        currentSlug="crypto"
        relatedSlugs={service.relatedServiceSlugs}
        title="Explore Connected Financial Workspaces"
        subtitle="See how your Wealth workspace connects with Digital Wallet, Savings Vaults, and Capital Markets."
      />

      {/* Portal CTA */}
      <ServiceWaitlistCTA
        serviceTitle="Beyond Financials Wealth & Digital Assets"
        interestCategory={service.waitlistInterest}
        buttonText="Open Portal Account"
        headline="Explore the Wealth Workspace in the Web Portal"
        subheadline="Create a Beyond Financials account to view your consolidated NGN summary and suitability profile today. Live digital asset services and native iOS and Android apps are coming soon."
        onOpenWaitlist={onOpenWaitlist}
      />
    </div>
  );
};
