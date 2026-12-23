/**
 * Beyond Financials - Mobile Applications Availability Section
 *
 * Presents polished Apple App Store and Google Play availability badges
 * clearly marked COMING SOON using the shared StoreAvailabilityBadges lockup.
 * Strictly non-clickable informational store marks with zero fake store links,
 * app IDs, or placeholder QR codes.
 */

import React from 'react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { ArrowRight, Smartphone, ShieldCheck, Layers } from 'lucide-react';
import { StoreAvailabilityBadges } from './StoreAvailabilityBadges';

export const MobileAppsSection: React.FC = () => {
  const { isAuthenticated } = useAuth();

  return (
    <section
      id="mobile-apps"
      className="py-20 sm:py-24 bg-[#001B40] text-white border-t border-white/10"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Narrative & Store Badges */}
          <div className="lg:col-span-7 space-y-6">
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-[0.16em] text-[#FBBF24]">
              Mobile Applications · Coming Soon
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-display tracking-[-0.02em] text-white text-balance">
              Dedicated iOS and Android apps are on the way
            </h2>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              We are preparing native applications for the Apple App Store and Google Play so you can manage your NGN digital wallet, savings vaults, statements, and passkey security directly from your device. While store releases are finalized, the responsive customer web portal is live on mobile and desktop browsers today.
            </p>

            {/* Shared Polished Non-Interactive Store Badges */}
            <div className="space-y-2.5 pt-2">
              <StoreAvailabilityBadges variant="showcase" />
              <p className="text-xs text-slate-400">
                Official store listings are not published yet—avoid third-party APKs and use our verified web portal on beyondfinancials.ng.
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
              <Link
                to={isAuthenticated ? '/app' : '/register'}
                className="px-6 py-3.5 rounded-xl bg-[#FBBF24] hover:bg-amber-300 text-[#001B40] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <span>{isAuthenticated ? 'Open Customer Portal' : 'Create Account'}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="px-5 py-3.5 rounded-xl border border-white/20 hover:bg-white/10 text-white font-semibold text-sm inline-flex items-center justify-center transition-colors whitespace-nowrap"
                >
                  Sign In
                </Link>
              )}
            </div>
          </div>

          {/* Right Highlights Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-6 rounded-2xl bg-white/[0.05] border border-white/10 space-y-2">
              <div className="flex items-center gap-2.5 text-[#FBBF24]">
                <Smartphone className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold font-display text-white">
                  Built for Mobile Browsers Now
                </h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Every customer workspace—Dashboard, Wallet, Savings Vaults, Loans, Utility Bills, and Statements—is already responsive for mobile screens.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.05] border border-white/10 space-y-2">
              <div className="flex items-center gap-2.5 text-[#FBBF24]">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold font-display text-white">
                  Optional Passkey Support
                </h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Where supported by your device and browser, WebAuthn passkeys can be registered in account settings alongside standard password sign-in.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-white/[0.05] border border-white/10 space-y-2">
              <div className="flex items-center gap-2.5 text-[#FBBF24]">
                <Layers className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-bold font-display text-white">
                  One Account Across Web &amp; Future Apps
                </h3>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Your Beyond Financials profile, ledger history, and saved vaults will connect seamlessly when the official App Store and Google Play apps launch.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
