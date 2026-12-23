/**
 * Beyond Financials - Security, Privacy & Governance Page (/security)
 *
 * Details real implemented security safeguards (HttpOnly cookies, CSRF origin
 * validation, WebAuthn passkeys, double-entry ledger, encrypted KYC storage,
 * RBAC with 5-minute step-up reauthentication, and zero contact scraping)
 * without claiming unearned certifications or infallibility.
 */

import React, { useState } from 'react';
import { SEOHead } from '../components/seo/SEOHead';
import { Link } from '../router/Router';
import { useAuth } from '../providers/AuthProvider';
import {
  ShieldCheck,
  Lock,
  KeyRound,
  FileCheck,
  EyeOff,
  RefreshCw,
  CheckCircle2,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Mail,
} from 'lucide-react';

interface SecurityPageProps {
  onOpenWaitlist?: (interest?: string) => void;
}

export const SecurityPage: React.FC<SecurityPageProps> = () => {
  const { isAuthenticated } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const securityPillars = [
    {
      icon: <Lock className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
      title: 'Session & Sign-In Protection',
      subtitle: 'Authentication Architecture',
      description:
        'Customer and staff sessions are stored in HttpOnly cookies with hashed session persistence, strict CSRF origin verification, rate-limited login endpoints, and optional WebAuthn passkeys on supported devices.',
      bullets: [
        'HttpOnly, SameSite cookie sessions rather than browser-exposed tokens',
        'Optional WebAuthn passkeys on supported devices and browsers inside account settings',
        'Active session inspection and one-click sign-out across devices',
      ],
    },
    {
      icon: <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
      title: 'Double-Entry Ledger Integrity',
      subtitle: 'Financial Accounting',
      description:
        'Every NGN wallet credit, internal P2P transfer, savings vault movement, utility record, loan repayment, and payout hold posts as a balanced double-entry accounting record.',
      bullets: [
        'Available balance and pending payout holds tracked separately',
        'Unique verifiable reference IDs and printable receipts per entry',
        'Server-enforced KYC tier caps on single and daily outgoing transfers',
      ],
    },
    {
      icon: <FileCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
      title: 'Encrypted KYC & Manual Compliance',
      subtitle: 'Identity Verification',
      description:
        'KYC verification documents uploaded inside the authenticated customer portal are encrypted at rest and reviewed manually by authorized Compliance staff.',
      bullets: [
        'Public contact forms never ask for BVN, NIN, passwords, or card PINs',
        'Tiered KYC verification unlocks higher portal transaction limits',
        'Document decryption is strictly permission-gated and audit-logged',
      ],
    },
    {
      icon: <KeyRound className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
      title: 'Role-Based Staff Governance',
      subtitle: 'Internal Access Control',
      description:
        'Internal administrative desks enforce strict role-based access control (RBAC) across Compliance, Finance, Support, Admin, and Super Admin responsibilities.',
      bullets: [
        'Least-privilege separation between Compliance, Treasury, and Governance desks',
        'Five-minute step-up password confirmation required for sensitive staff actions',
        'Immutable security audit trail capturing sensitive operational events',
      ],
    },
    {
      icon: <EyeOff className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
      title: 'Privacy & Anti-Harassment',
      subtitle: 'Customer Data Protection',
      description:
        'We design data handling around the Nigeria Data Protection Act (NDPA): collect only what is needed, protect what is stored, and never harvest personal contact lists.',
      bullets: [
        'Zero phone-book or address-book scraping under any circumstances',
        'Zero third-party borrower shaming or unauthorized family contact',
        'No sale of customer contact or financial records to third-party marketers',
      ],
    },
    {
      icon: <RefreshCw className="w-5 h-5 text-blue-600 dark:text-blue-400" />,
      title: 'Continuous Hardening & Oversight',
      subtitle: 'Operational Resilience',
      description:
        'Security is ongoing engineering work. We enforce strict Content Security Policy headers, distributed login rate limiting, and transparent vulnerability reporting.',
      bullets: [
        'Origin-validated cross-site request protection on state-changing routes',
        'Manual Treasury settlement checks on external bank payout requests',
        'Dedicated vulnerability disclosure inbox at security@beyondfinancials.ng',
      ],
    },
  ];

  const securityFaqs = [
    {
      q: 'Will Beyond Financials ever ask for my password, OTP, or card PIN?',
      a: 'Never. Beyond Financials staff, support representatives, and public forms will never ask you to share your account password, card PIN, or one-time verification codes over email, phone, or chat.',
    },
    {
      q: 'Does Beyond Financials read my phone contacts for loan underwriting or recovery?',
      a: 'No. We strictly prohibit contact-list scraping. We will never request address-book access or message your friends, family, or employer regarding your financial standing.',
    },
    {
      q: 'How are KYC verification documents handled once uploaded?',
      a: 'Identity documents submitted through your authenticated portal profile are encrypted in storage and accessible only to authorized Compliance personnel for manual KYC verification, with access events recorded in our audit trail.',
    },
    {
      q: 'Can I sign in with a passkey or review active login sessions?',
      a: 'Yes. Inside your authenticated customer portal under Account & Security, you can register optional WebAuthn passkeys on supported devices and browsers, inspect active sessions, and revoke access anytime.',
    },
    {
      q: 'How do I report a security vulnerability or suspicious activity?',
      a: 'Email security@beyondfinancials.ng with clear steps to reproduce what you observed. We review responsible disclosures promptly and ask for reasonable time to investigate before public disclosure.',
    },
  ];

  return (
    <div className="min-h-screen bg-white dark:bg-[#060D1B]">
      <SEOHead
        title="Security, Privacy & Governance | Beyond Financials"
        description="Explore the real security controls built into Beyond Financials: HttpOnly cookie sessions, CSRF safeguards, WebAuthn passkeys, double-entry accounting, encrypted KYC review, and zero contact scraping."
        canonicalPath="/security"
      />

      {/* Hero Section */}
      <section className="relative pt-14 pb-20 lg:pt-20 lg:pb-24 bg-gradient-to-b from-[#001B40] to-[#042454] text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="max-w-3xl space-y-5">
            <p className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
              Security, Privacy &amp; Governance
            </p>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-extrabold font-display tracking-tight text-white leading-[1.08] text-balance">
              Engineered Safeguards, Explained Plainly.
            </h1>

            <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-2xl">
              From HttpOnly cookie sessions and optional WebAuthn passkeys on supported devices to double-entry ledger accounting and manual compliance governance, we build practical defenses — without claiming that any system is infallible or displaying unearned certifications.
            </p>
          </div>

          {/* Grounded Safeguard Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-white/15">
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Sessions
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                HttpOnly + CSRF
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Sign-In
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                Optional Passkeys
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Compliance
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                Encrypted KYC Review
              </div>
            </div>
            <div className="p-4 rounded-xl bg-white/5 border border-white/10">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FBBF24]">
                Contacts
              </div>
              <div className="text-base sm:text-lg font-bold text-white mt-1">
                Never Harvested
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Safeguards Grid */}
      <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Implemented Controls
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              How Beyond Financials Protects Accounts and Records
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              Every safeguard below reflects real engineering and operational controls built into the platform today. These statements describe our practices and do not constitute third-party certification claims.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-8">
            {securityPillars.map((pillar, idx) => (
              <div
                key={idx}
                className="p-7 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 space-y-5 hover:border-[#0046AD]/40 transition-colors flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div className="p-2.5 bg-[#F8FAFC] dark:bg-[#060D1B] rounded-xl border border-slate-200 dark:border-slate-800 w-fit">
                    {pillar.icon}
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
                      {pillar.subtitle}
                    </p>
                    <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white mt-1">
                      {pillar.title}
                    </h3>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {pillar.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-2">
                  {pillar.bullets.map((bullet, bIdx) => (
                    <div key={bIdx} className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{bullet}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Privacy & Anti-Harassment Commitment */}
      <section className="py-20 bg-white dark:bg-[#0C172B] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-8 sm:p-12 rounded-3xl bg-[#001B40] text-white space-y-8 border border-white/10">
            <div className="max-w-3xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#FBBF24]">
                Non-Negotiable Borrower &amp; Privacy Standard
              </p>
              <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-white">
                Zero Contact List Scraping. Zero Third-Party Harassment.
              </h2>
              <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
                Unethical lending apps harvest device contacts to intimidate borrowers and their families. Beyond Financials permanently rejects that practice across both our web portal and upcoming mobile apps.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
              <div className="p-6 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-bold text-sm">
                  01
                </div>
                <h3 className="text-base font-bold text-white">No Phonebook Access</h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Neither our web portal nor our upcoming iOS and Android applications will ever request access to your device contact lists for credit underwriting or collections.
                </p>
              </div>

              <div className="p-6 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-blue-500/20 text-blue-300 flex items-center justify-center font-bold text-sm">
                  02
                </div>
                <h3 className="text-base font-bold text-white">Zero Third-Party Shaming</h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  We never call, message, or broadcast account notifications to your family, friends, colleagues, or employers regarding private repayment matters.
                </p>
              </div>

              <div className="p-6 rounded-2xl bg-white/5 border border-white/10 space-y-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center font-bold text-sm">
                  03
                </div>
                <h3 className="text-base font-bold text-white">60% DTI Affordability Guardrail</h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  Responsible manual underwriting caps credit commitments against verified income so financing remains sustainable and transparent from day one.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Security FAQs */}
      <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
          <div className="text-center space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0046AD] dark:text-blue-400">
              Security FAQ
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white">
              Common Security &amp; Privacy Questions
            </h2>
            <p className="text-slate-600 dark:text-slate-300 text-base max-w-2xl mx-auto">
              Clear answers about sessions, passkeys, KYC document handling, and privacy.
            </p>
          </div>

          <div className="space-y-3">
            {securityFaqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-6 py-5 flex items-center justify-between text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <h3 className="text-base sm:text-lg font-bold font-display text-[#001B40] dark:text-white pr-4">
                      {faq.q}
                    </h3>
                    <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 shrink-0">
                      {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-6 pt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800/80">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Responsible Disclosure & Security Contact */}
      <section className="py-16 bg-white dark:bg-[#0C172B] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="p-8 rounded-2xl bg-[#F8FAFC] dark:bg-[#060D1B] border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />
                <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                  Responsible Vulnerability Disclosure
                </h3>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                If you discover a potential security issue or vulnerability, please notify our engineering team directly at{' '}
                <a
                  href="mailto:security@beyondfinancials.ng"
                  className="font-mono font-semibold text-[#0046AD] dark:text-blue-400 underline"
                >
                  security@beyondfinancials.ng
                </a>
                .
              </p>
            </div>
            <Link
              to="/contact"
              className="px-6 py-3 rounded-xl bg-[#0046AD] text-white font-bold text-sm hover:bg-blue-700 transition-colors shrink-0 inline-flex items-center gap-2 whitespace-nowrap"
            >
              <span>Contact Security Team</span>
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
              Account Protection Built In
            </p>
            <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold font-display text-balance">
              Manage Your Finances on a Security-First Portal
            </h2>
            <p className="text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Create your Beyond Financials account, enable optional WebAuthn passkeys on supported devices, and manage your digital wallet and savings vaults inside the responsive web portal.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5">
            <Link
              to={isAuthenticated ? '/app/security' : '/register'}
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#FBBF24] text-[#001B40] font-bold text-sm sm:text-base hover:bg-amber-300 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>{isAuthenticated ? 'Manage Account Security' : 'Create Free Account'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/about"
              className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm sm:text-base transition-colors border border-white/20 inline-flex items-center justify-center whitespace-nowrap"
            >
              Learn About Beyond Financials
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
};
