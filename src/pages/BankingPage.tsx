/**
 * Beyond Financials - Digital Wallet, Transfers & Payouts Page (/services/banking)
 *
 * Product page for the double-entry NGN digital wallet, ₦0-fee internal P2P transfers,
 * saved beneficiaries, printable statements, and manual Treasury-reviewed bank payouts.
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

interface BankingPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const BankingPage: React.FC<BankingPageProps> = ({ onOpenWaitlist }) => {
  const service = getServiceBySlug('banking')!;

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
        badgeLabel="Digital Wallet & Payouts"
      />

      {/* Narrative Overview */}
      <ServiceOverview
        title="Everyday NGN Accounting, Built on a Real Double-Entry Ledger"
        subtitle="Track available balances and holds, send ₦0-fee internal wallet transfers, and manage external bank payout requests with full settlement transparency."
        category={service.category}
        narrativeParagraphs={[
          'Your Beyond Financials Digital Wallet is the central ledger inside the customer web portal. Every deposit, internal transfer, savings vault allocation, bill record, and payout hold is posted as a balanced double-entry record with its own reference number.',
          'Internal transfers between verified Beyond Financials accounts carry ₦0.00 fee and verify recipient details before confirmation. External bank payout requests place a transparent ledger hold while our Treasury desk completes manual settlement review — Beyond Financials is a financial technology platform, not a licensed commercial bank, and external bank payouts are not instant.',
        ]}
        keyHighlights={[
          'Balanced double-entry NGN ledger with available balance and pending hold separation',
          '₦0.00 internal P2P wallet transfers with recipient verification before confirmation',
          'Guided external bank payout requests subject to manual Treasury settlement review',
          'Progressive Tier 1–3 KYC limits and saved beneficiary management',
          'Filterable transaction history, single-transfer receipts, and printable monthly statements',
        ]}
        ecosystemConnectionText="Your primary NGN wallet connects directly to Flexible and Time-Locked savings vaults, utility bill payments, and active loan repayment schedules in one portal."
      />

      {/* Capabilities & Feature Grid */}
      <FeatureGrid
        id="features"
        badge="Wallet Capabilities"
        title="Inside Your Digital Wallet Workspace"
        subtitle="Structured accounting, internal transfers, beneficiary controls, and transparent bank payout tracking."
        features={service.features}
      />

      {/* Segment Benefits */}
      <ServiceBenefits
        badge="Designed for Real Workflows"
        title="Built for How Nigerians Manage Everyday Cash Flow"
        subtitle="Clear visibility for households, salaried professionals, and small business operators."
        benefits={service.benefits}
      />

      {/* How It Works */}
      <ServiceHowItWorks
        badge="Portal Walkthrough"
        title="How Wallet & Payout Workflows Operate"
        subtitle="From creating your verified customer profile to sending internal transfers and tracking bank payouts."
        steps={service.workflow}
      />

      {/* Service FAQs */}
      <ServiceFAQ
        badge="Clarity & Compliance"
        title="Digital Wallet & Payout Questions"
        subtitle="Straightforward answers on internal transfers, manual Treasury settlement review, and KYC tiers."
        faqs={service.faqs}
      />

      {/* Internal Ecosystem Cross-Linking */}
      <RelatedServices
        currentSlug="banking"
        relatedSlugs={service.relatedServiceSlugs}
        title="Connect Your Wallet Across the Platform"
        subtitle="See how your NGN wallet connects to goal savings vaults, transparent credit, and utility bill payments."
      />

      {/* Portal CTA Strip */}
      <ServiceWaitlistCTA
        serviceTitle="Beyond Financials Digital Wallet"
        interestCategory={service.waitlistInterest}
        buttonText="Open Customer Account"
        headline="Manage Your Digital Wallet in the Web Portal"
        subheadline="Create a free Beyond Financials account to access your NGN ledger, saved beneficiaries, and printable statements today. Native iOS and Android apps are coming soon."
        onOpenWaitlist={onOpenWaitlist}
      />
    </div>
  );
};
