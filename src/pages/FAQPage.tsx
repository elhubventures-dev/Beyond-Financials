/**
 * Beyond Financials - Comprehensive FAQ & Knowledge Hub (/faq)
 *
 * Categorized, searchable answers covering the customer web portal,
 * all financial product workspaces, honest operational boundaries,
 * security controls, and upcoming iOS & Android apps.
 */

import React, { useState, useMemo } from 'react';
import { SEOHead } from '../components/seo/SEOHead';
import { Link } from '../router/Router';
import { useAuth } from '../providers/AuthProvider';
import {
  Search,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  ArrowRight,
} from 'lucide-react';

interface FAQPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

interface FAQItem {
  id: string;
  category: string;
  categoryLabel: string;
  question: string;
  answer: string;
  statusNote?: string;
}

const FAQ_ITEMS: FAQItem[] = [
  // General & Platform
  {
    id: 'gen-0',
    category: 'general',
    categoryLabel: 'Platform Overview',
    question: 'What happens after I create a Beyond Financials account?',
    answer:
      'Create your Beyond Financials account and access your customer web portal. Some financial services and external integrations are being introduced progressively and may require additional verification or availability confirmation. After registering, we send a verification email so you can confirm your email address. Account registration does not guarantee loan approval, investment eligibility, immediate access to every financial service, external bank transfer availability, third-party bill fulfillment, or automated identity verification.',
    statusNote: 'Account Onboarding',
  },
  {
    id: 'gen-1',
    category: 'general',
    categoryLabel: 'Platform Overview',
    question: 'What is Beyond Financials and what can I do in the portal today?',
    answer:
      'Beyond Financials (beyondfinancials.ng) is a Nigerian digital financial technology platform uniting an NGN double-entry digital wallet, ₦0-fee internal wallet transfers, Flexible and Time-Locked internal ledger savings vaults, indicative loan quotes and applications, utility bill records, external bank payout requests, investor suitability profiling, and optional WebAuthn passkeys on supported devices inside one responsive web portal.',
    statusNote: 'Web Portal',
  },
  {
    id: 'gen-2',
    category: 'general',
    categoryLabel: 'Platform Overview',
    question: 'Is Beyond Financials a licensed commercial bank?',
    answer:
      'No. Beyond Financials is a financial technology platform, not a licensed commercial bank, and does not claim Central Bank of Nigeria (CBN) commercial banking licensing or NDIC deposit insurance. Your internal NGN wallet ledger does not imply direct live commercial banking connectivity.',
    statusNote: 'Regulatory Clarity',
  },
  {
    id: 'gen-3',
    category: 'general',
    categoryLabel: 'Platform Overview',
    question: 'Do I need separate accounts for savings, loans, and utility bills?',
    answer:
      'No. One verified Beyond Financials customer profile unlocks every workspace inside the customer web portal, reconciled on a single double-entry NGN ledger.',
  },
  // Digital Wallet & Payouts
  {
    id: 'bank-1',
    category: 'banking',
    categoryLabel: 'Digital Wallet & Payouts',
    question: 'How do internal wallet transfers work?',
    answer:
      'Inside the customer web portal, you can verify recipient wallet details before confirming and transfer NGN between verified Beyond Financials accounts at ₦0.00 internal fee. Every transfer posts as a balanced double-entry record with a unique reference ID and printable receipt.',
    statusNote: 'Web Portal',
  },
  {
    id: 'bank-2',
    category: 'banking',
    categoryLabel: 'Digital Wallet & Payouts',
    question: 'Are external bank payouts instant?',
    answer:
      'No. When you submit an external bank payout request from your NGN wallet, the requested amount is placed on a transparent ledger hold and reviewed manually by our Treasury team before external settlement is confirmed. You can monitor every payout status inside the Payouts workspace.',
    statusNote: 'Manual Treasury Review',
  },
  {
    id: 'bank-3',
    category: 'banking',
    categoryLabel: 'Digital Wallet & Payouts',
    question: 'How do KYC verification tiers affect my wallet limits?',
    answer:
      'Beyond Financials uses progressive KYC tiers (Tier 1 through Tier 3). Uploading verification documents inside your authenticated portal profile initiates manual Compliance review; approved tiers raise single-transfer and daily outgoing caps transparently.',
  },
  // Savings Vaults
  {
    id: 'sav-1',
    category: 'savings',
    categoryLabel: 'Savings Vaults',
    question: 'What is the difference between Flexible and Time-Locked vaults?',
    answer:
      'Flexible Savings Vaults let you separate emergency or short-term funds from your spending wallet and move principal back whenever needed. Time-Locked Goal Vaults assign a chosen maturity date to help protect rent, tuition, or long-term savings targets from impulse withdrawals.',
    statusNote: 'Web Portal',
  },
  {
    id: 'sav-2',
    category: 'savings',
    categoryLabel: 'Savings Vaults',
    question: 'Does Beyond Financials pay or guarantee fixed interest rates on savings?',
    answer:
      'No. Beyond Financials Savings Vaults operate as non-interest-bearing internal double-entry ledger goal vaults (0% advertised interest). They are not an investment product, do not represent independently safeguarded bank deposits, and we never fabricate interest percentages or promise guaranteed returns.',
  },
  // Credit & Loans
  {
    id: 'loan-1',
    category: 'loans',
    categoryLabel: 'Credit & Loans',
    question: 'How do credit quotes and loan underwriting work?',
    answer:
      'Verified customers can preview indicative principal, tenure, monthly instalment, and total repayment schedules inside the Loans workspace before submitting an application. Indicative quotes do not represent approved loans. Every request enforces a 60% debt-to-income (DTI) affordability cap and undergoes manual KYC and credit underwriting review, and submitting an application never guarantees approval.',
    statusNote: 'Manual Underwriting',
  },
  {
    id: 'loan-2',
    category: 'loans',
    categoryLabel: 'Credit & Loans',
    question: 'Will Beyond Financials ever scrape my phone contacts or contact family about a loan?',
    answer:
      'Never. Beyond Financials permanently prohibits contact-list scraping, third-party shaming, and unauthorized outreach to your friends, family, or employer. All credit communication happens directly and respectfully with you.',
  },
  // Utility Bills
  {
    id: 'pay-1',
    category: 'payments',
    categoryLabel: 'Utility Bills',
    question: 'Which utility bill categories are in the Bills workspace, and how do they settle?',
    answer:
      'The Bills workspace organizes Airtime, Mobile Data, Electricity DISCOs, and Cable TV payments alongside saved biller references and printable receipts. Currently, bill transactions settle on the Beyond Financials internal ledger; live third-party external utility vendor fulfillment integrations are upcoming and clearly marked until activated.',
    statusNote: 'Live Vendors Upcoming',
  },
  // Investments & Capital Markets
  {
    id: 'inv-1',
    category: 'investments',
    categoryLabel: 'Investments & Capital Markets',
    question: 'Can I trade live stocks or SEC-regulated securities on Beyond Financials today?',
    answer:
      'No. Today, the Capital Markets workspace supports investor risk-suitability profiling and internal fixed-income ledger tracking. Live regulated brokerage execution, stock exchange trading, SEC-licensed asset management, and CSCS depository settlement are NOT operational today and remain planned for licensed partner phases.',
    statusNote: 'Expanding Scope',
  },
  {
    id: 'inv-2',
    category: 'investments',
    categoryLabel: 'Investments & Capital Markets',
    question: 'Does Beyond Financials guarantee investment returns?',
    answer:
      'No. Investments involve risk of principal loss and returns are never guaranteed. We do not publish speculative yield tables or fabricated performance histories.',
  },
  // Wealth & Digital Assets
  {
    id: 'cry-1',
    category: 'crypto',
    categoryLabel: 'Wealth & Digital Assets',
    question: 'Is live cryptocurrency trading, FX conversion, or digital asset custody operational?',
    answer:
      'No. Inside the Wealth workspace today, you can view your consolidated NGN summary, complete suitability profiling, and follow a reference-only asset watchlist (without live market price feeds). Live cryptocurrency buying, selling, FX swaps, and digital asset custody are NOT operational today.',
    statusNote: 'Coming Soon',
  },
  // Mobile Apps & Web Portal
  {
    id: 'mob-1',
    category: 'mobile',
    categoryLabel: 'Mobile Apps & Web Portal',
    question: 'Are the Beyond Financials iOS and Android apps available to download yet?',
    answer:
      'Official native iOS (Apple App Store) and Android (Google Play) applications are Coming Soon. There are no store download links yet—do not trust unofficial APK downloads or third-party app listings. In the meantime, the full Beyond Financials customer portal is responsive and available today right from your mobile or desktop browser.',
    statusNote: 'iOS & Android Coming Soon',
  },
  {
    id: 'mob-2',
    category: 'mobile',
    categoryLabel: 'Mobile Apps & Web Portal',
    question: 'Will my web portal account carry over to the iOS and Android apps when they launch?',
    answer:
      'Yes. Your verified customer profile, NGN ledger balance, savings vaults, beneficiaries, and security settings live on the same platform backend and will carry directly into the official mobile apps once released.',
  },
  // Security & Privacy
  {
    id: 'sec-1',
    category: 'security',
    categoryLabel: 'Security & Privacy',
    question: 'How is my account and personal information protected?',
    answer:
      'Authenticated sessions rely on HttpOnly cookies, strict CSRF origin checks, rate-limited authentication, and optional WebAuthn passkeys on supported devices and browsers. KYC documents are encrypted at rest for manual Compliance review only, sensitive administrative actions enforce RBAC with five-minute step-up reauthentication, and public forms never request BVN, NIN, passwords, or card PINs.',
  },
  {
    id: 'sec-2',
    category: 'security',
    categoryLabel: 'Security & Privacy',
    question: 'How do I report a security issue or suspicious message?',
    answer:
      'Never share your password, OTP, or PIN with anyone. To report a security concern or phishing attempt, email security@beyondfinancials.ng or reach out via our official Contact page.',
  },
];

export const FAQPage: React.FC<FAQPageProps> = () => {
  const { isAuthenticated } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({
    'gen-0': true,
    'gen-1': true,
  });

  const categories = [
    { id: 'all', label: 'All Questions' },
    { id: 'general', label: 'Platform Overview' },
    { id: 'banking', label: 'Digital Wallet & Payouts' },
    { id: 'savings', label: 'Savings Vaults' },
    { id: 'loans', label: 'Credit & Loans' },
    { id: 'payments', label: 'Utility Bills' },
    { id: 'investments', label: 'Investments' },
    { id: 'crypto', label: 'Wealth & Digital Assets' },
    { id: 'mobile', label: 'Mobile Apps & Portal' },
    { id: 'security', label: 'Security & Privacy' },
  ];

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
      const matchesQuery =
        query === '' ||
        item.question.toLowerCase().includes(query) ||
        item.answer.toLowerCase().includes(query) ||
        item.categoryLabel.toLowerCase().includes(query);
      return matchesCategory && matchesQuery;
    });
  }, [selectedCategory, searchQuery]);

  const toggleItem = (id: string) => {
    setOpenItems((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#060D1B]">
      <SEOHead
        title="Frequently Asked Questions | Beyond Financials Help Hub"
        description="Straightforward answers on the Beyond Financials web portal, NGN wallet, savings vaults, credit underwriting, utility bills, wealth tracking, security, and upcoming mobile apps."
        canonicalPath="/faq"
      />

      {/* Hero Section */}
      <section className="relative pt-14 pb-20 lg:pt-20 lg:pb-24 bg-gradient-to-b from-[#001B40] to-[#042454] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-5">
            <p className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
              Knowledge &amp; FAQ Hub
            </p>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-extrabold font-display tracking-tight text-white leading-[1.08] text-balance">
              Clear answers to your{' '}
              <span className="text-[#FBBF24]">key questions</span>.
            </h1>

            <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              Honest answers on how every Beyond Financials workspace works today, where manual review applies, and what is coming soon on iOS and Android.
            </p>
          </div>

          {/* Search Input */}
          <div className="max-w-2xl pt-2">
            <div className="relative">
              <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search frequently asked questions"
                placeholder="Search questions (e.g. wallet, savings, loans, mobile apps, security)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-12 pr-16 py-4 rounded-xl bg-white dark:bg-[#0C172B] text-slate-900 dark:text-white placeholder-slate-400 text-sm border border-transparent dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-[#FBBF24] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main FAQ Content */}
      <section className="py-16 bg-[#F8FAFC] dark:bg-[#060D1B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          {/* Category Filter Controls */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                    : 'bg-white dark:bg-[#0C172B] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Results Summary */}
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Showing <strong className="text-slate-800 dark:text-white">{filteredItems.length}</strong>{' '}
              {filteredItems.length === 1 ? 'question' : 'questions'}
            </span>
            {searchQuery && (
              <span>
                Filtered by &ldquo;<strong>{searchQuery}</strong>&rdquo;
              </span>
            )}
          </div>

          {/* FAQ Accordion List */}
          {filteredItems.length > 0 ? (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const isOpen = Boolean(openItems[item.id]);
                return (
                  <div
                    key={item.id}
                    className="bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      className="w-full px-6 py-5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      aria-expanded={isOpen}
                    >
                      <div className="space-y-1 pr-4">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#0046AD] dark:text-blue-400">
                          {item.categoryLabel}
                          {item.statusNote ? ` · ${item.statusNote}` : ''}
                        </p>
                        <h3 className="text-base sm:text-lg font-bold font-display text-[#001B40] dark:text-white">
                          {item.question}
                        </h3>
                      </div>
                      <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 shrink-0">
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-6 pb-6 pt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/80">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-center py-16 bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200 dark:border-slate-800 p-8 space-y-4">
              <HelpCircle className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
              <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                No questions found matching your search
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Try different keywords or reset your filters to browse all categories.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="px-5 py-2.5 rounded-xl bg-[#0046AD] text-white text-xs font-bold hover:bg-blue-700 transition-colors cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Still Have Questions? / Contact Route */}
      <section className="py-16 bg-white dark:bg-[#0C172B] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-8 sm:p-10 rounded-2xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
            <div className="space-y-1.5">
              <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                Still have a specific question?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">
                Our support, compliance, and partnership teams are ready to assist you.
              </p>
            </div>
            <Link
              to="/contact"
              className="px-6 py-3 rounded-xl bg-[#0046AD] text-white font-bold text-sm hover:bg-blue-700 transition-colors shrink-0 inline-flex items-center gap-2 whitespace-nowrap"
            >
              <span>Contact Us</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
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
              Ready to Explore Beyond Financials?
            </h2>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Create your free account to explore the responsive customer web portal today, or browse our complete product catalog.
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
