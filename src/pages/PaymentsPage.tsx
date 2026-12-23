/**
 * Beyond Financials - Utility Bills & Payments Page (/services/payments)
 *
 * Product page detailing the Airtime, Data, Electricity DISCO, and Cable TV
 * workspace inside the customer web portal with honest disclosure that live
 * external third-party utility vendor fulfillment integrations are upcoming.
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
import { Zap, Smartphone, Tv, Wifi, Landmark, GraduationCap, Info } from 'lucide-react';

interface PaymentsPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const PaymentsPage: React.FC<PaymentsPageProps> = ({ onOpenWaitlist }) => {
  const service = getServiceBySlug('payments')!;

  const billCategories = [
    {
      name: 'Electricity DISCOs',
      status: 'Portal Ledger · Live Vendor API Upcoming',
      desc: 'Record prepaid meter and postpaid electricity bill payments against your NGN wallet with saved meter numbers and structured receipts.',
      icon: <Zap className="w-5 h-5 text-amber-500" />,
    },
    {
      name: 'Airtime & Mobile Data',
      status: 'Portal Ledger · Live Vendor API Upcoming',
      desc: 'Organize MTN, Airtel, Glo, and 9mobile top-ups with saved recipient numbers and unified ledger tracking inside the Bills workspace.',
      icon: <Smartphone className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
    },
    {
      name: 'Cable TV Renewals',
      status: 'Portal Ledger · Live Vendor API Upcoming',
      desc: 'Keep smartcard and IUC references organized for DStv, GOtv, and StarTimes renewals with clear payment reference logs.',
      icon: <Tv className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
    },
    {
      name: 'Broadband & Fiber Internet',
      status: 'Roadmap Expansion',
      desc: 'Planned home and office broadband biller integrations alongside live third-party aggregator connectivity.',
      icon: <Wifi className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
    },
    {
      name: 'Government & State Levies',
      status: 'Roadmap Expansion',
      desc: 'Selected public revenue and state levy payments planned once direct institutional biller settlement is connected.',
      icon: <Landmark className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
    },
    {
      name: 'Education & Exam Pins',
      status: 'Roadmap Expansion',
      desc: 'Exam pins and institutional fee categories planned for upcoming utility catalog expansion.',
      icon: <GraduationCap className="w-5 h-5 text-rose-600 dark:text-rose-400" />,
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
        badgeLabel="Utility Bills & Payments"
      />

      {/* Bill Categories Breakdown */}
      <section className="py-20 bg-white dark:bg-[#0C172B] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Utility Workspace &amp; Settlement Scope
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Everyday Utility Payments, Tracked on One Ledger
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Manage Airtime, Mobile Data, Electricity DISCO, and Cable TV bill records alongside your primary NGN wallet — with clear disclosure on current internal ledger settlement versus upcoming live vendor fulfillment.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {billCategories.map((bill, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#060D1B] space-y-3 hover:border-[#0046AD]/40 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800">
                    {bill.icon}
                  </div>
                  <div>
                    <h3 className="text-base font-bold font-display text-[#001B40] dark:text-white">
                      {bill.name}
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {bill.status}
                    </p>
                  </div>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {bill.desc}
                </p>
              </div>
            ))}
          </div>

          {/* Honest Settlement Notice */}
          <div className="p-6 rounded-2xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 flex items-start gap-4">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 flex-shrink-0">
              <Info className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold font-display text-[#001B40] dark:text-white">
                Current Fulfillment Scope
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Utility bill transactions inside the customer web portal currently settle on the Beyond Financials internal ledger with verifiable receipts and saved biller references. Direct live fulfillment with external telecom, DISCO, and cable TV aggregators is upcoming and clearly labeled until activated.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Narrative Overview */}
      <ServiceOverview
        title="Unified Bill Management With Clean Receipts"
        subtitle="Keep utility spending organized next to your NGN wallet and monthly statements."
        category={service.category}
        narrativeParagraphs={[
          'Household and business utility costs add up quickly when scattered across separate SMS receipts and bank apps. Beyond Financials brings Airtime, Mobile Data, Electricity DISCO, and Cable TV workflows into a single Bills workspace backed by your primary NGN wallet.',
          'Today, bill payments post transparently to the internal double-entry ledger with saved biller references and printable receipts. As direct third-party utility vendor integrations come online, live provider fulfillment will connect directly into this existing workspace.',
        ]}
        keyHighlights={[
          'Dedicated portal workspace for Airtime, Mobile Data, Electricity DISCOs, and Cable TV',
          'Save frequently used phone numbers, meter IDs, and smartcard numbers',
          'Every payment posts with a unique double-entry reference and printable receipt',
          'Clear separation between current internal ledger settlement and upcoming live vendor APIs',
          'Unified view of utility outflows alongside wallet transfers and savings vaults',
        ]}
        ecosystemConnectionText="Utility bill entries draw directly from your Beyond Financials NGN wallet so every outflow appears inside your monthly ledger statement."
      />

      {/* Feature Capabilities Grid */}
      <FeatureGrid
        id="features"
        badge="Payment Capabilities"
        title="Organized Everyday Payments"
        subtitle="Built-in biller management, structured receipts, and transparent fulfillment status."
        features={service.features}
      />

      {/* Target Benefits */}
      <ServiceBenefits
        badge="Practical Utility"
        title="Cleaner Expense Tracking for Homes and Small Teams"
        subtitle="Keep recurring household utilities and business airtime or power costs easy to audit."
        benefits={service.benefits}
      />

      {/* How It Works */}
      <ServiceHowItWorks
        badge="Payment Flow"
        title="How the Bills Workspace Operates"
        subtitle="Select a biller, confirm details against your NGN wallet, and archive your receipt."
        steps={service.workflow}
      />

      {/* Service FAQs */}
      <ServiceFAQ
        badge="Clarity & Fulfillment"
        title="Utility Bills Frequently Asked Questions"
        subtitle="Honest answers regarding current internal ledger settlement, receipts, and upcoming vendor integrations."
        faqs={service.faqs}
      />

      {/* Related Services */}
      <RelatedServices
        currentSlug="payments"
        relatedSlugs={service.relatedServiceSlugs}
        title="Explore Connected Platform Workspaces"
        subtitle="See how utility bill tracking connects with your NGN digital wallet and savings vaults."
      />

      {/* Portal CTA */}
      <ServiceWaitlistCTA
        serviceTitle="Beyond Financials Bills & Payments"
        interestCategory={service.waitlistInterest}
        buttonText="Open Portal Account"
        headline="Explore the Bills Workspace in the Customer Portal"
        subheadline="Create a Beyond Financials account to organize saved billers and track utility records alongside your NGN wallet. Live third-party vendor fulfillment and mobile apps are coming soon."
        onOpenWaitlist={onOpenWaitlist}
      />
    </div>
  );
};
