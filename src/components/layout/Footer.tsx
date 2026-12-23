/**
 * Beyond Financials - Primary Footer Component
 *
 * Public footer. Customer links, accurate platform availability disclosures, and mobile app status.
 * Admin tools are never linked from the public footer.
 */

import React from 'react';
import { BrandLogo } from '../ui/BrandLogo';
import { Link } from '../../router/Router';
import { ArrowRight } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-[#001B40] text-slate-300 border-t border-white/10 pt-16 pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-white/10">
          {/* Brand Column */}
          <div className="lg:col-span-2 space-y-4">
            <Link to="/" className="inline-block focus:outline-none">
              <BrandLogo variant="monochrome-white" size="lg" />
            </Link>
            <p className="text-sm text-slate-300 max-w-sm leading-relaxed">
              A unified digital financial platform designed for individuals and businesses in Nigeria — bringing digital wallets, savings vaults, structured credit, utility payments, and wealth planning together.
            </p>
            <p className="text-xs text-slate-400">
              beyondfinancials.ng · Nigeria · iOS &amp; Android Apps Coming Soon
            </p>
          </div>

          {/* Products Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold tracking-wide text-[#FBBF24]">
              Products
            </h4>
            <ul className="space-y-2.5 text-sm text-slate-300">
              <li>
                <Link
                  to="/services"
                  className="hover:text-white font-semibold transition-colors inline-flex items-center gap-1.5"
                >
                  <span>All Products</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#FBBF24]" />
                </Link>
              </li>
              <li>
                <Link to="/services/banking" className="text-slate-400 hover:text-white transition-colors">
                  Digital Wallet &amp; Payouts
                </Link>
              </li>
              <li>
                <Link to="/services/savings" className="text-slate-400 hover:text-white transition-colors">
                  Savings Vaults
                </Link>
              </li>
              <li>
                <Link to="/services/loans" className="text-slate-400 hover:text-white transition-colors">
                  Credit &amp; Loans
                </Link>
              </li>
              <li>
                <Link to="/services/payments" className="text-slate-400 hover:text-white transition-colors">
                  Utility Bills &amp; Payments
                </Link>
              </li>
              <li>
                <Link to="/services/investments" className="text-slate-400 hover:text-white transition-colors">
                  Investments &amp; Capital Markets
                </Link>
              </li>
              <li>
                <Link to="/services/crypto" className="text-slate-400 hover:text-white transition-colors">
                  Wealth &amp; Digital Assets
                </Link>
              </li>
            </ul>
          </div>

          {/* Company & Trust Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold tracking-wide text-[#FBBF24]">
              Company &amp; Trust
            </h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li>
                <Link to="/about" className="hover:text-white transition-colors">
                  About Beyond Financials
                </Link>
              </li>
              <li>
                <Link to="/security" className="hover:text-white transition-colors">
                  Security &amp; Privacy
                </Link>
              </li>
              <li>
                <Link to="/faq" className="hover:text-white transition-colors">
                  Frequently Asked Questions
                </Link>
              </li>
              <li>
                <Link to="/contact" className="hover:text-white transition-colors">
                  Contact Us
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-white transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-white transition-colors">
                  Terms of Service
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Portal Access */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold tracking-wide text-[#FBBF24]">
              Customer Portal
            </h4>
            <ul className="space-y-2.5 text-sm text-slate-400">
              <li>
                <Link to="/register" className="hover:text-white transition-colors">
                  Create Account
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-white transition-colors">
                  Sign In
                </Link>
              </li>
              <li>
                <Link to="/app" className="hover:text-white transition-colors">
                  Web Dashboard
                </Link>
              </li>
              <li className="pt-2 text-xs text-slate-400 leading-relaxed">
                Apple App Store &amp; Google Play mobile apps are currently in preparation (Coming Soon).
              </li>
            </ul>
          </div>
        </div>

        {/* Platform Availability & Regulatory Transparency Notice */}
        <div className="pt-8 space-y-5 text-xs text-slate-400 leading-relaxed">
          <div className="p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-1.5">
            <p className="font-semibold text-slate-200">
              Platform Availability &amp; Important Disclosures
            </p>
            <p className="text-slate-400">
              Beyond Financials is a financial technology platform and is not a licensed commercial bank, and does not claim CBN commercial banking licensing or NDIC deposit insurance. Digital wallet accounting, internal ledger savings vaults, indicative loan quotes, and account security controls operate within the customer web portal. Internal ledger balances do not represent independently safeguarded bank deposits or guaranteed returns. External bank payout requests, identity verification (KYC), and credit applications require manual review and approval is never guaranteed. Live external banking connectivity, automated third-party utility vendor fulfillment, regulated brokerage or exchange execution, and live digital asset trading or custody are not operational unless explicitly enabled with required approvals and partner integrations.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2 text-slate-400 text-xs">
            <p>&copy; {new Date().getFullYear()} Beyond Financials. All rights reserved.</p>
            <span>beyondfinancials.ng · Lagos, Nigeria</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
