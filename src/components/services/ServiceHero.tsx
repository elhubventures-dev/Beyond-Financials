/**
 * Beyond Financials - Shared Service Hero Component
 */

import React from 'react';
import { ServiceDefinition } from '../../types/services';
import { Link } from '../../router/Router';
import { useAuth } from '../../providers/AuthProvider';
import { ChevronRight, ArrowRight } from 'lucide-react';
import { SERVICE_STATUS_MAP } from '../../data/servicesData';

export interface ServiceHeroProps {
  service: ServiceDefinition;
  onOpenWaitlist?: (interest?: string) => void;
  badgeLabel?: string;
}

export const ServiceHero: React.FC<ServiceHeroProps> = ({ service, badgeLabel }) => {
  const { isAuthenticated } = useAuth();
  const statusConfig = SERVICE_STATUS_MAP[service.status] || SERVICE_STATUS_MAP.AVAILABLE;

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-[#001B40] to-[#042454] text-white pt-12 pb-20 lg:pt-16 lg:pb-24 border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 space-y-8">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium text-slate-300">
          <Link to="/" className="hover:text-white transition-colors">
            Home
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          <Link to="/services" className="hover:text-white transition-colors">
            Products
          </Link>
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          <span className="text-[#FBBF24] font-semibold">{service.title}</span>
        </nav>

        <div className="max-w-4xl space-y-6">
          <p className="text-xs sm:text-sm font-semibold text-[#FBBF24]">
            {badgeLabel || service.category} · {statusConfig.label}
          </p>

          <h1 className="text-3xl sm:text-5xl lg:text-[3.25rem] font-extrabold font-display tracking-tight text-white leading-[1.1] text-balance">
            {service.tagline}
          </h1>

          <p className="text-base sm:text-lg text-slate-200 leading-relaxed max-w-3xl">
            {service.fullDescription}
          </p>

          {/* Action CTAs */}
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
            <Link
              to={isAuthenticated ? '/app' : '/register'}
              className="bg-[#FBBF24] text-[#001B40] px-7 py-3.5 rounded-xl font-bold text-sm sm:text-base hover:bg-amber-300 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <span>{isAuthenticated ? 'Open Customer Portal' : service.waitlistButtonText}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <a
              href="#features"
              className="px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm border border-white/20 transition-colors inline-flex items-center justify-center whitespace-nowrap"
            >
              View Capabilities
            </a>
          </div>

          {service.disclaimer && (
            <p className="pt-6 border-t border-white/10 text-xs text-slate-300 leading-relaxed max-w-3xl">
              {service.disclaimer}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
