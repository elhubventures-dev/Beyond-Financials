/**
 * Beyond Financials - Related Services Cross-Linking Component
 */

import React from 'react';
import { getServiceBySlug } from '../../data/servicesData';
import { ServiceStatusBadge } from './ServiceStatusBadge';
import { Link } from '../../router/Router';
import { ArrowRight } from 'lucide-react';

export interface RelatedServicesProps {
  currentSlug: string;
  relatedSlugs: string[];
  title?: string;
  subtitle?: string;
}

export const RelatedServices: React.FC<RelatedServicesProps> = ({
  relatedSlugs,
  title = 'Explore Related Products',
  subtitle = 'Discover how Beyond Financials workspaces connect under one secure customer account.',
}) => {
  const related = relatedSlugs
    .map((slug) => getServiceBySlug(slug))
    .filter(Boolean)
    .slice(0, 3);

  if (related.length === 0) return null;

  return (
    <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B] border-b border-slate-200/70 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
              Connected Platform
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight">
              {title}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              {subtitle}
            </p>
          </div>

          <Link
            to="/services"
            className="text-sm font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
          >
            <span>All Products</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {related.map((service) => {
            if (!service) return null;
            return (
              <div
                key={service.id}
                className="p-6 rounded-2xl flex flex-col justify-between border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0C172B] hover:border-[#0046AD]/40 dark:hover:border-blue-500/40 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0046AD] dark:text-blue-400">
                      {service.category}
                    </span>
                    <ServiceStatusBadge status={service.status} size="sm" />
                  </div>

                  <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                    {service.title}
                  </h3>

                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {service.shortDescription}
                  </p>
                </div>

                <div className="pt-4 mt-6 border-t border-slate-100 dark:border-slate-800">
                  <Link
                    to={`/services/${service.slug}`}
                    className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0046AD] dark:text-blue-400 hover:underline"
                  >
                    <span>Explore Product</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
