/**
 * Beyond Financials - Investments & Capital Markets Page (/services/investments)
 *
 * Product page detailing the internal fixed-income ledger tracking & suitability
 * workspace inside the web portal while transparently disclosing that live
 * regulated brokerage, exchange, SEC, and CSCS execution is upcoming.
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
import { Scale } from 'lucide-react';

interface InvestmentsPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const InvestmentsPage: React.FC<InvestmentsPageProps> = ({ onOpenWaitlist }) => {
  const service = getServiceBySlug('investments')!;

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
        badgeLabel="Investments & Capital Markets"
      />

      {/* Narrative Overview */}
      <ServiceOverview
        title="Suitability-First Capital Markets Tracking — Without Exaggerated Yield Claims"
        subtitle="Complete your investor risk profile and organize internal fixed-income ledger tracking inside the web portal, while regulated external brokerage execution remains unavailable."
        category={service.category}
        narrativeParagraphs={[
          'Beyond Financials provides a Capital Markets workspace inside the customer web portal for completing risk-suitability assessments and reviewing internal fixed-income ledger records on a reconciled ledger.',
          'Transparency comes first: Beyond Financials does not execute live trades on regulated stock exchanges, does not hold SEC or CSCS brokerage execution permissions today, and never promises or guarantees investment returns. Any future regulated market access will only launch through properly licensed partners with full risk disclosures.',
        ]}
        keyHighlights={[
          'Guided investor suitability and risk-tolerance profiling inside the web portal',
          'Internal fixed-income ledger position tracking linked to your NGN wallet ledger',
          'Zero guaranteed returns, zero fabricated historical yield tables, and zero live market promises',
          'Live regulated brokerage, exchange, SEC, and CSCS execution is NOT operational today',
          'Clear regulatory boundaries displayed across every capital-markets screen',
        ]}
        ecosystemConnectionText="Your Capital Markets workspace sits alongside your NGN wallet and Wealth overview so suitability preferences and internal holdings stay organized in one portal."
      />

      {/* Regulatory & Risk Disclosure Section */}
      <section className="py-12 bg-slate-100 dark:bg-[#0C172B] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border border-amber-200/70 dark:border-amber-900/50">
                <Scale className="w-5 h-5" />
              </div>
              <h3 className="text-lg sm:text-xl font-bold font-display text-[#001B40] dark:text-white">
                Capital Markets Regulatory &amp; Risk Disclosure
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              The Capital Markets workspace currently supports investor suitability profiling and internal ledger tracking only. Beyond Financials does not provide live regulated brokerage execution, exchange trading, SEC-licensed asset management, or CSCS depository settlement. Investments carry risk of principal loss and returns are never guaranteed. External regulated investment offerings will only be introduced once required regulatory approvals and licensed partnerships are formally established.
            </p>
          </div>
        </div>
      </section>

      {/* Feature Capabilities Grid */}
      <FeatureGrid
        id="features"
        badge="Current & Expanding Scope"
        title="Structured Capital Markets Architecture"
        subtitle="Distinguishing what you can configure inside the web portal today from regulated partner integrations planned ahead."
        features={service.features}
      />

      {/* Audience Segment Benefits */}
      <ServiceBenefits
        badge="Wealth Discipline"
        title="Designed Around Investor Suitability"
        subtitle="Helping individual savers and treasury planners prepare responsibly before allocating capital."
        benefits={service.benefits}
      />

      {/* How It Operates */}
      <ServiceHowItWorks
        badge="Portal Journey"
        title="How the Capital Markets Workspace Works"
        subtitle="Start with verified KYC and risk profiling, then review internal ledger tracking with transparent disclosures."
        steps={service.workflow}
      />

      {/* Service FAQs */}
      <ServiceFAQ
        badge="Governance & Risk"
        title="Investments & Capital Markets Questions"
        subtitle="Direct answers on internal ledger tracking, suitability checks, and why returns are never guaranteed."
        faqs={service.faqs}
      />

      {/* Related Services */}
      <RelatedServices
        currentSlug="investments"
        relatedSlugs={service.relatedServiceSlugs}
        title="Explore Connected Financial Workspaces"
        subtitle="Pair your Capital Markets workspace with internal ledger Savings Vaults and the Wealth overview."
      />

      {/* Portal CTA */}
      <ServiceWaitlistCTA
        serviceTitle="Beyond Financials Capital Markets"
        interestCategory={service.waitlistInterest}
        buttonText="Open Portal Account"
        headline="Complete Your Investor Profile in the Web Portal"
        subheadline="Create a Beyond Financials account to complete suitability profiling and explore the Capital Markets workspace. Regulated external brokerage execution and native mobile apps are coming soon."
        onOpenWaitlist={onOpenWaitlist}
      />
    </div>
  );
};
