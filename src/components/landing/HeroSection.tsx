/**
 * Beyond Financials - Product-Led Hero Section
 *
 * Clear value proposition, single dominant primary CTA, honest operational clarity,
 * and layered realistic smartphone mockups showcasing the real Beyond Financials app.
 */

import React from 'react';
import { ArrowRight, Smartphone } from 'lucide-react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { HeroPhoneShowcase } from './HeroPhoneShowcase';
import { StoreAvailabilityBadges } from './StoreAvailabilityBadges';

export const HeroSection: React.FC = () => {
  const { isAuthenticated } = useAuth();

  return (
    <section className="relative overflow-hidden bg-[#F8FAFC] dark:bg-[#060D1B] text-[#001B40] dark:text-slate-100 transition-colors duration-200">
      {/* Subtle Architectural Background Accent */}
      <div
        aria-hidden="true"
        className="hidden lg:block absolute inset-y-0 right-0 w-[44%] pointer-events-none bg-gradient-to-l from-[#E8F1FC] via-[#F1F6FD]/60 to-transparent dark:from-[#0C1D3F]/75 dark:via-[#08142C]/40 dark:to-transparent"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
          {/* Left Column: Brand Proposition & Clear Action */}
          <div className="lg:col-span-6 space-y-6 sm:space-y-7 text-left">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-[#0046AD] dark:text-blue-400">
              Beyond Financials · Web Portal Live · Mobile Apps Coming Soon
            </p>

            <h1 className="font-display font-extrabold text-[clamp(2.5rem,4.6vw,4.1rem)] leading-[1.04] tracking-[-0.03em] text-[#001B40] dark:text-white text-balance">
              One disciplined portal for your{' '}
              <span className="text-[#0046AD] dark:text-blue-400">everyday money</span>
              <span className="text-[#FBBF24]">.</span>
            </h1>

            <p className="text-base sm:text-[1.125rem] text-slate-600 dark:text-slate-300 leading-[1.65] max-w-[34rem] font-normal">
              Create your Beyond Financials account and access your customer web portal. Some financial services and external integrations are being introduced progressively and may require additional verification or availability confirmation.
            </p>

            {/* Primary & Secondary CTAs */}
            <div className="space-y-3.5 pt-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                <Link
                  to={isAuthenticated ? '/app' : '/register'}
                  className="px-7 py-4 rounded-xl bg-[#0046AD] hover:bg-[#003688] active:bg-[#002C70] text-white font-bold text-sm sm:text-[15px] tracking-[-0.01em] inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap shadow-[0_12px_28px_-12px_rgba(0,70,173,0.65)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0046AD]"
                >
                  <span>{isAuthenticated ? 'Open Customer Portal' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </Link>

                <a
                  href="#application-preview"
                  className="px-6 py-4 rounded-xl bg-white dark:bg-[#0C172B] border border-slate-300 dark:border-slate-700 hover:border-[#0046AD] dark:hover:border-blue-400 hover:bg-slate-50 dark:hover:bg-slate-900/90 text-[#001B40] dark:text-slate-100 hover:text-[#0046AD] dark:hover:text-blue-300 font-semibold text-sm sm:text-[15px] tracking-[-0.01em] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0046AD]"
                >
                  <Smartphone className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" />
                  <span>Preview Mobile App</span>
                </a>
              </div>

              {/* Direct Returning-User & Product Directory Links */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-[13px] text-slate-600 dark:text-slate-400">
                {!isAuthenticated && (
                  <>
                    <span>
                      Already have an account?{' '}
                      <Link
                        to="/login"
                        className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline underline-offset-4"
                      >
                        Sign In
                      </Link>
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                  </>
                )}
                <Link
                  to="/services"
                  className="font-semibold text-slate-700 dark:text-slate-300 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors"
                >
                  Explore all products
                </Link>
              </div>
            </div>

            {/* Mobile App Store & Google Play Coming Soon Badges */}
            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between max-w-lg">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                  Native Mobile Apps
                </p>
                <a
                  href="#mobile-apps"
                  className="text-[11px] font-semibold text-[#0046AD] dark:text-blue-400 hover:underline underline-offset-4"
                >
                  Mobile roadmap
                </a>
              </div>
              <StoreAvailabilityBadges variant="hero" />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400 pt-1">
                <span>Internal double-entry NGN ledger</span>
                <span aria-hidden="true">·</span>
                <span>HttpOnly session &amp; optional passkeys</span>
                <span aria-hidden="true">·</span>
                <span>Zero contact scraping</span>
              </div>
            </div>
          </div>

          {/* Right Column: Layered Realistic Mobile App Showcase */}
          <div className="lg:col-span-6 flex items-center justify-center">
            <HeroPhoneShowcase />
          </div>
        </div>
      </div>

      {/* Grounded Capabilities Strip (Clean 4-Column Structural Row) */}
      <div className="bg-[#001B40] text-white border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-6 lg:divide-x lg:divide-white/10">
            <div className="space-y-1.5 lg:pr-6">
              <p className="text-xs font-semibold text-[#FBBF24]">01. Digital Wallet</p>
              <h2 className="text-base font-bold font-display text-white">
                Internal Double-Entry Ledger
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Track internal NGN wallet balances, P2P transfers, beneficiaries, and manual Treasury payout requests.
              </p>
            </div>

            <div className="space-y-1.5 lg:px-6">
              <p className="text-xs font-semibold text-[#FBBF24]">02. Savings Vaults</p>
              <h2 className="text-base font-bold font-display text-white">
                Flexible &amp; Time-Locked Goals
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Separate target funds from daily spending on our internal ledger with zero advertised or guaranteed yields.
              </p>
            </div>

            <div className="space-y-1.5 lg:px-6">
              <p className="text-xs font-semibold text-[#FBBF24]">03. Structured Credit</p>
              <h2 className="text-base font-bold font-display text-white">
                Indicative Quotes &amp; Review
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Preview indicative schedules upfront before manual underwriting review—approval is never guaranteed.
              </p>
            </div>

            <div className="space-y-1.5 lg:pl-6">
              <p className="text-xs font-semibold text-[#FBBF24]">04. Mobile Apps</p>
              <h2 className="text-base font-bold font-display text-white">
                iOS &amp; Android Coming Soon
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Use the responsive customer web portal today while official App Store and Google Play apps are prepared.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
