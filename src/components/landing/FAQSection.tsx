/**
 * Beyond Financials - Product-Led Homepage FAQ Section
 */

import React, { useState } from 'react';
import { Link } from '../../router/Router';
import { ChevronDown, ChevronUp, ArrowRight } from 'lucide-react';

interface FAQItem {
  question: string;
  answer: string;
  category: string;
}

const FAQS: FAQItem[] = [
  {
    category: 'Registration & Portal',
    question: 'What happens after I create a Beyond Financials account?',
    answer:
      'Create your Beyond Financials account and access your customer web portal. You will receive an email verification message to confirm your address, and you can immediately explore the web portal. Some financial services and external integrations are being introduced progressively and may require additional verification or availability confirmation. Account registration does not guarantee loan approval, investment eligibility, immediate access to every financial service, external bank transfer availability, third-party bill fulfillment, or automated identity verification.',
  },
  {
    category: 'Mobile Apps',
    question: 'Are the iOS and Android apps available on the App Store and Google Play?',
    answer:
      'Not yet. Both the Apple App Store and Google Play apps are currently marked Coming Soon while native mobile releases are prepared. In the meantime, the responsive customer web portal works smoothly on mobile and desktop browsers.',
  },
  {
    category: 'Banking & Payouts',
    question: 'Is Beyond Financials a licensed commercial bank?',
    answer:
      'No. Beyond Financials is a financial technology platform and does not claim a commercial banking licence or NDIC deposit insurance. Internal wallet accounting runs on our double-entry ledger, which is distinct from external banking settlement; external bank payout requests require manual Treasury review.',
  },
  {
    category: 'Loans & KYC',
    question: 'How are identity verification (KYC) and loan applications processed?',
    answer:
      'KYC identity dossiers and credit applications are reviewed manually by authorized compliance and underwriting officers rather than automated approval. Indicative loan quotes shown before submission are not final approvals; underwriting applies a 60% debt-to-income cap, never guarantees approval, and strictly prohibits phone contact scraping.',
  },
  {
    category: 'Savings & Investments',
    question: 'Are savings returns or investment yields guaranteed?',
    answer:
      'No. Savings vaults currently operate as non-interest-bearing internal ledger goal vaults (0% advertised interest; not an investment yield or return) and internal ledger balances do not imply independently safeguarded bank deposits. Investment and digital asset workspaces distinguish internal ledger tracking and suitability profiling from future regulated brokerage or live digital asset trading, which are not operational.',
  },
  {
    category: 'Security',
    question: 'How does Beyond Financials protect my account?',
    answer:
      'The platform enforces HttpOnly session cookies, CSRF origin protection, rate-limited authentication, optional WebAuthn passkeys on supported devices and browsers, active session tracking, and role-based staff governance. We will never ask for your password, card PIN, or one-time code via email or chat.',
  },
];

export const FAQSection: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section
      id="faq"
      className="py-20 sm:py-24 bg-[#F8FAFC] dark:bg-[#060D1B] border-t border-slate-200/70 dark:border-slate-800"
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center space-y-3">
          <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
            Frequently Asked Questions
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
            Clear answers about the platform
          </h2>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
            Plain-language explanations covering web portal capabilities, mobile app availability, manual review workflows, and account security.
          </p>
        </div>

        <div className="space-y-3.5">
          {FAQS.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={faq.question}
                className="bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full px-6 py-5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  aria-expanded={isOpen}
                >
                  <div className="space-y-1 pr-4">
                    <span className="text-xs font-semibold text-[#0046AD] dark:text-blue-400">
                      {faq.category}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold font-display text-[#001B40] dark:text-white">
                      {faq.question}
                    </h3>
                  </div>
                  <div className="p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0046AD] dark:text-blue-400 shrink-0">
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-6 pb-6 pt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="text-center pt-2 flex flex-wrap items-center justify-center gap-6">
          <Link
            to="/faq"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0046AD] dark:text-blue-400 hover:underline"
          >
            <span>Browse Full Knowledge Hub</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/contact"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white transition-colors"
          >
            <span>Contact Support</span>
          </Link>
        </div>
      </div>
    </section>
  );
};
