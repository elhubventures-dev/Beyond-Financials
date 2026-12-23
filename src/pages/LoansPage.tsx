/**
 * Beyond Financials - Credit & Loans Page (/services/loans)
 *
 * Product page detailing structured credit quote previews, manual underwriting,
 * 60% DTI affordability guardrails, zero contact scraping, and honest approval disclosures.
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
import { Link } from '../router/Router';
import { useAuth } from '../providers/AuthProvider';
import {
  ShieldCheck,
  UserCheck,
  Briefcase,
  GraduationCap,
  HeartHandshake,
  Lock,
  ArrowRight,
} from 'lucide-react';

interface LoansPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const LoansPage: React.FC<LoansPageProps> = ({ onOpenWaitlist }) => {
  const service = getServiceBySlug('loans')!;
  const { isAuthenticated } = useAuth();

  const financingCategories = [
    {
      title: 'Salary Advance & Payroll Credit',
      audience: 'Salary Earners & Civil Servants',
      icon: <UserCheck className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
      description:
        'Structured short-to-medium-term financing aligned with verified monthly income, reviewed manually against our 60% debt-to-income affordability cap.',
    },
    {
      title: 'SME & Working Capital Support',
      audience: 'Entrepreneurs & Merchants',
      icon: <Briefcase className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
      description:
        'Transparent instalment financing intended to help verified business owners bridge inventory cycles and commercial obligations with clear repayment schedules.',
    },
    {
      title: 'Personal & Household Financing',
      audience: 'Individuals & Families',
      icon: <HeartHandshake className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      description:
        'Plan around rent renewals, essential home expenses, or family milestones with principal, monthly instalment, and total repayment disclosed before you submit.',
    },
    {
      title: 'Urgent Cash-Flow Relief',
      audience: 'Verified Customers',
      icon: <ShieldCheck className="w-5 h-5 text-rose-600 dark:text-rose-400" />,
      description:
        'Confidential underwriting for unexpected medical or household obligations — strictly free from phone-book scraping or third-party shaming.',
    },
    {
      title: 'Education & Tuition Financing',
      audience: 'Students & Families',
      icon: <GraduationCap className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
      description:
        'Structured instalment scheduling designed to spread school fees, exam costs, and professional training over manageable monthly milestones.',
    },
    {
      title: 'Expanding Specialized Credit',
      audience: 'Roadmap Scope',
      icon: <Lock className="w-5 h-5 text-slate-600 dark:text-slate-400" />,
      description:
        'Additional specialized credit lines and partner-backed asset financing are being evaluated for subsequent platform phases subject to manual credit governance.',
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
        badgeLabel="Credit & Loans"
      />

      {/* Financing Categories Section */}
      <section className="py-20 bg-white dark:bg-[#0C172B] border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Credit Categories &amp; Manual Underwriting
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              Structured Financing With Full Upfront Disclosures
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Every credit application in the Beyond Financials portal previews indicative repayment math up front, enforces a 60% debt-to-income affordability guardrail, and undergoes manual KYC and credit review. Indicative quotes do not constitute approval, and approval is never guaranteed.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {financingCategories.map((cat, idx) => (
              <div
                key={idx}
                className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#060D1B] space-y-4 flex flex-col justify-between hover:border-[#0046AD]/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800">
                      {cat.icon}
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-right">
                      {cat.audience}
                    </span>
                  </div>

                  <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                    {cat.title}
                  </h3>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {cat.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Manual Credit Review
                  </span>
                  <Link
                    to={isAuthenticated ? '/app/loans' : '/register'}
                    className="text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <span>{isAuthenticated ? 'Open Loans' : 'Review in Portal'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Narrative Overview */}
      <ServiceOverview
        title="Dignified Credit Built on Affordability and Privacy"
        subtitle="Clear repayment schedules before you apply, a strict 60% debt-to-income cap, manual underwriting review, and zero contact-list scraping."
        category={service.category}
        narrativeParagraphs={[
          'Borrowing should never involve hidden charges or intrusive surveillance. Inside the Beyond Financials customer web portal, verified customers can preview indicative loan quotes showing principal, monthly instalments, and total repayment obligation before submitting an application for manual review.',
          'Every application is assessed manually by our compliance and credit review desk against verified KYC documentation and a 60% debt-to-income affordability guardrail. Indicative quotes are not loan approvals, submitting an application does not guarantee approval, and Beyond Financials strictly prohibits phone-book scraping or contacting your family, friends, or employer about private credit matters.',
        ]}
        keyHighlights={[
          'Indicative instalment preview showing principal, tenure, and total repayment before submission (not a loan approval)',
          'Enforced 60% debt-to-income (DTI) affordability guardrail to protect borrowers',
          'Manual KYC and credit underwriting — approval is never automated or guaranteed',
          'Strict anti-harassment commitment: zero phone-book scraping or third-party shaming',
          'Track approved disbursements and post repayments directly from your NGN wallet',
        ]}
        ecosystemConnectionText="Approved credit facilities settle onto your Beyond Financials NGN wallet ledger, and repayments reconcile against your active schedule in the same workspace."
      />

      {/* Engineered Features Grid */}
      <FeatureGrid
        id="features"
        badge="Underwriting & Controls"
        title="Credit Tools Designed for Transparency"
        subtitle="Built-in affordability checks, honest schedule previews, and respectful borrower governance."
        features={service.features}
      />

      {/* Target Audience Benefits */}
      <ServiceBenefits
        badge="Who It Serves"
        title="Responsible Financing Across Real Profiles"
        subtitle="Structured credit workflows built for verified salary earners, entrepreneurs, and households."
        benefits={service.benefits}
      />

      {/* How It Works */}
      <ServiceHowItWorks
        badge="Application Workflow"
        title="How Credit Review Operates"
        subtitle="From KYC verification and upfront quote review to manual underwriting and wallet repayment tracking."
        steps={service.workflow}
      />

      {/* Service FAQs */}
      <ServiceFAQ
        badge="Ethical Lending Standards"
        title="Credit & Loans Frequently Asked Questions"
        subtitle="Clear answers regarding manual underwriting, 60% DTI limits, privacy protection, and repayment schedules."
        faqs={service.faqs}
      />

      {/* Cross-Linking */}
      <RelatedServices
        currentSlug="loans"
        relatedSlugs={service.relatedServiceSlugs}
        title="Explore Connected Financial Workspaces"
        subtitle="See how structured credit connects with your NGN digital wallet and internal ledger savings vaults."
      />

      {/* Portal CTA */}
      <ServiceWaitlistCTA
        serviceTitle="Beyond Financials Credit & Loans"
        interestCategory="personal_loans"
        buttonText="Open Portal to Explore Credit"
        headline="Preview Structured Credit Terms in the Web Portal"
        subheadline="Create a Beyond Financials account to complete KYC verification and review indicative instalment quotes. All credit requests require manual underwriting and approval is never guaranteed."
        onOpenWaitlist={onOpenWaitlist}
      />
    </div>
  );
};
