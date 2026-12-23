/**
 * Beyond Financials - Savings Vaults Page (/services/savings)
 *
 * Product page detailing Flexible Savings Vaults and Time-Locked Goal Vaults
 * tracked on the internal double-entry ledger (0% advertised interest — no guaranteed returns).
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

interface SavingsPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const SavingsPage: React.FC<SavingsPageProps> = ({ onOpenWaitlist }) => {
  const service = getServiceBySlug('savings')!;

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
        badgeLabel="Savings Vaults"
      />

      {/* Narrative Overview */}
      <ServiceOverview
        title="Dedicated Internal Ledger Vaults That Keep Goal Funds Separate"
        subtitle="Organize emergency buffers, rent reserves, and tuition targets inside Flexible and Time-Locked vaults — tracked on the internal ledger with 0% advertised interest and zero misleading yield promises."
        category={service.category}
        narrativeParagraphs={[
          'Building financial discipline is much easier when money set aside for rent, school fees, or emergencies sits cleanly apart from your spending wallet. Beyond Financials Savings Vaults let you create named Flexible and Time-Locked reserves directly inside the customer web portal.',
          'All savings vaults operate as non-interest-bearing internal double-entry ledger goal vaults (0% advertised interest). They are not an investment product, do not represent independently safeguarded bank deposits or NDIC-insured accounts, and Beyond Financials does not advertise speculative interest percentages or guarantee returns.',
        ]}
        keyHighlights={[
          'Flexible Savings Vaults for emergency funds you can withdraw back to your wallet when needed',
          'Time-Locked Goal Vaults with chosen maturity dates to protect long-term targets',
          'Non-interest-bearing internal double-entry ledger tracking (0% advertised interest) — zero fabricated or guaranteed returns',
          '₦0.00 internal ledger movement between your primary NGN wallet and vaults',
          'Clear goal progress tracking for rent, school fees, travel, and business inventory reserves',
        ]}
        ecosystemConnectionText="Fund any Flexible or Time-Locked vault straight from your primary NGN wallet and monitor combined liquidity from your customer dashboard."
      />

      {/* Feature Capabilities Grid */}
      <FeatureGrid
        id="features"
        badge="Vault Structure"
        title="Purpose-Built Reserve Controls"
        subtitle="Simple, honest tools for separating daily spending from dedicated financial goals."
        features={service.features}
      />

      {/* Target Audience Benefits */}
      <ServiceBenefits
        badge="Built for Consistency"
        title="Disciplined Reserves for Every Household & Business"
        subtitle="How Flexible and Time-Locked goal vaults support salaried earners, families, and entrepreneurs."
        benefits={service.benefits}
      />

      {/* How Savings Works */}
      <ServiceHowItWorks
        badge="Step-by-Step"
        title="How Savings Vaults Work in the Portal"
        subtitle="Create a named vault, choose Flexible or Time-Locked rules, and track every naira set aside."
        steps={service.workflow}
      />

      {/* Service FAQs */}
      <ServiceFAQ
        badge="Transparency & Clarity"
        title="Savings Vaults Frequently Asked Questions"
        subtitle="Honest answers regarding Flexible vs. Time-Locked vaults, 0% advertised interest, and withdrawals."
        faqs={service.faqs}
      />

      {/* Related Services */}
      <RelatedServices
        currentSlug="savings"
        relatedSlugs={service.relatedServiceSlugs}
        title="Connect Savings With Other Platform Workspaces"
        subtitle="Pair your savings vaults with your NGN digital wallet, utility payments, and wealth planning."
      />

      {/* Portal CTA */}
      <ServiceWaitlistCTA
        serviceTitle="Beyond Financials Savings Vaults"
        interestCategory={service.waitlistInterest}
        buttonText="Open Savings Account"
        headline="Organize Your Goal Vaults Today"
        subheadline="Create a Beyond Financials account to set up Flexible and Time-Locked internal ledger goal vaults inside the web portal — with iOS and Android apps coming soon."
        onOpenWaitlist={onOpenWaitlist}
      />
    </div>
  );
};
