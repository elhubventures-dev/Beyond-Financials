/**
 * Beyond Financials - Product CTA Strip (formerly ServiceWaitlistCTA)
 *
 * Preserves exported symbol name for backwards compatibility while routing visitors
 * directly into the Customer Portal (/register or /app) and Contact page.
 */

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { WaitlistInterestCategory } from '../../types/domain';

export interface ServiceWaitlistCTAProps {
  serviceTitle: string;
  interestCategory?: WaitlistInterestCategory;
  buttonText?: string;
  headline?: string;
  subheadline?: string;
  onOpenWaitlist?: (interest?: string) => void;
}

export const ServiceWaitlistCTA: React.FC<ServiceWaitlistCTAProps> = ({
  serviceTitle,
  buttonText = 'Create Customer Account',
  headline = `Explore ${serviceTitle} in the Web Portal`,
  subheadline = 'Create a free Beyond Financials account to access the responsive web portal today — with official iOS and Android apps coming soon.',
}) => {
  const { isAuthenticated } = useAuth();

  return (
    <section className="py-20 bg-[#001B40] text-white border-t border-white/10">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center space-y-6">
        <p className="text-xs font-semibold tracking-wide text-[#FBBF24]">
          Customer Web Portal · iOS &amp; Android Coming Soon
        </p>

        <div className="space-y-3">
          <h2 className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-white text-balance">
            {headline}
          </h2>
          <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl mx-auto">
            {subheadline}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3.5 pt-2">
          <Link
            to={isAuthenticated ? '/app' : '/register'}
            className="w-full sm:w-auto bg-[#FBBF24] text-[#001B40] px-7 py-3.5 rounded-xl font-bold text-sm sm:text-base hover:bg-amber-300 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <span>{isAuthenticated ? 'Open Customer Portal' : buttonText}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/contact"
            className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm sm:text-base border border-white/20 transition-colors inline-flex items-center justify-center whitespace-nowrap"
          >
            Contact Our Team
          </Link>
        </div>
      </div>
    </section>
  );
};
