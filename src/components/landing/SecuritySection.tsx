/**
 * Beyond Financials - Homepage Trust, Security & Architecture Section
 *
 * Highlights verifiable security controls engineered into the Beyond Financials
 * platform without making unsupported certifications or unverified banking claims.
 */

import React from 'react';
import { Link } from '../../router/Router';
import {
  ShieldCheck,
  Lock,
  Fingerprint,
  FileCheck,
  BookOpenCheck,
  UserCheck,
  ArrowRight,
} from 'lucide-react';

const SECURITY_SAFEGUARDS = [
  {
    icon: <Lock className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
    title: 'Hardened Session & CSRF Controls',
    description:
      'Authenticated sessions use HttpOnly server-validated cookies, strict origin validation, and CSRF token verification across state-changing actions.',
  },
  {
    icon: <Fingerprint className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
    title: 'Optional WebAuthn Passkeys',
    description:
      'Where supported by your device and browser, you can register optional WebAuthn passkeys, review active sessions, and sign out anytime.',
  },
  {
    icon: <BookOpenCheck className="w-5 h-5 text-[#0046AD] dark:text-blue-400" />,
    title: 'Double-Entry Ledger Accounting',
    description:
      'Wallet movements, vault contributions, and payout holds post balanced double-entry records with idempotency keys and downloadable receipts.',
  },
  {
    icon: <UserCheck className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
    title: 'Manual KYC & Underwriting Review',
    description:
      'Identity dossiers, credit applications, and external bank payout requests are reviewed by authorized staff before higher-tier approvals.',
  },
  {
    icon: <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />,
    title: 'Role-Based Access & Step-Up Governance',
    description:
      'Internal operations enforce strict role separation, comprehensive security audit logging, and five-minute step-up password confirmation for staff governance.',
  },
  {
    icon: <FileCheck className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />,
    title: 'Zero Contact Scraping Policy',
    description:
      'We never request phonebook permissions or contact friends, family, or employers about your financial activity. Public forms never request your BVN, NIN, or PIN.',
  },
];

export const SecuritySection: React.FC = () => {
  return (
    <section
      id="security"
      className="py-20 sm:py-24 bg-white dark:bg-[#091326] border-t border-slate-200/70 dark:border-slate-800"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
              Security &amp; Governance
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
              Engineered around verifiable safeguards and plain honesty
            </h2>
            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
              We build protection into authentication, ledger integrity, and internal staff governance — while remaining completely transparent about our scope as a financial technology platform.
            </p>
          </div>

          <Link
            to="/security"
            className="inline-flex items-center gap-2 text-sm font-semibold text-[#0046AD] dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <span>Read Full Security Overview</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {SECURITY_SAFEGUARDS.map((item) => (
            <div
              key={item.title}
              className="p-6 rounded-2xl bg-[#F8FAFC] dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 space-y-3"
            >
              <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center">
                {item.icon}
              </div>
              <h3 className="text-base font-bold font-display text-[#001B40] dark:text-white">
                {item.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {item.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
