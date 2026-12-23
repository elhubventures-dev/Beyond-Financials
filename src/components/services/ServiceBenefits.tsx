/**
 * Beyond Financials - Service Benefits Component
 */

import React from 'react';
import { ServiceAudienceBenefit } from '../../types/services';

export interface ServiceBenefitsProps {
  badge?: string;
  title: string;
  subtitle: string;
  benefits: ServiceAudienceBenefit[];
}

export const ServiceBenefits: React.FC<ServiceBenefitsProps> = ({
  badge = 'Who It Serves',
  title,
  subtitle,
  benefits,
}) => {
  return (
    <section className="py-20 bg-white dark:bg-[#091326] border-b border-slate-200/70 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="max-w-3xl space-y-3">
          <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
            {badge}
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
            {title}
          </h2>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed">
            {subtitle}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {benefits.map((benefit, idx) => (
            <div
              key={idx}
              className="p-7 rounded-2xl bg-[#F8FAFC] dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <p className="text-xs font-semibold text-[#0046AD] dark:text-blue-400">
                  {benefit.audience}
                </p>

                <h3 className="text-xl font-bold font-display text-[#001B40] dark:text-white">
                  {benefit.headline}
                </h3>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {benefit.description}
                </p>

                <ul className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                  {benefit.keyPoints.map((point, pIdx) => (
                    <li
                      key={pIdx}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-200"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[#0046AD] dark:bg-blue-400 mt-2 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
