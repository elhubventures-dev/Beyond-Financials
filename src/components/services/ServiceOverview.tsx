/**
 * Beyond Financials - Service Overview Section
 */

import React from 'react';
import { Layers } from 'lucide-react';

export interface ServiceOverviewProps {
  title: string;
  subtitle: string;
  narrativeParagraphs: string[];
  keyHighlights: string[];
  category: string;
  ecosystemConnectionText?: string;
}

export const ServiceOverview: React.FC<ServiceOverviewProps> = ({
  title,
  subtitle,
  narrativeParagraphs,
  keyHighlights,
  category,
  ecosystemConnectionText,
}) => {
  return (
    <section className="py-20 bg-white dark:bg-[#091326] border-b border-slate-200/70 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Narrative Column */}
          <div className="lg:col-span-7 space-y-5">
            <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
              Product Overview · {category}
            </p>

            <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
              {title}
            </h2>

            <p className="text-base sm:text-lg text-slate-700 dark:text-slate-200 font-medium leading-relaxed">
              {subtitle}
            </p>

            <div className="space-y-4 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              {narrativeParagraphs.map((p, idx) => (
                <p key={idx}>{p}</p>
              ))}
            </div>

            {ecosystemConnectionText && (
              <div className="p-5 bg-[#F8FAFC] dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 rounded-2xl text-xs sm:text-sm text-slate-700 dark:text-slate-300 flex items-start gap-3">
                <Layers className="w-5 h-5 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#001B40] dark:text-white">Connected Platform Flow</p>
                  <p className="mt-1 leading-relaxed">{ecosystemConnectionText}</p>
                </div>
              </div>
            )}
          </div>

          {/* Right Highlights Card */}
          <div className="lg:col-span-5">
            <div className="p-7 rounded-2xl bg-[#F8FAFC] dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 space-y-5">
              <div className="space-y-1">
                <h3 className="text-lg font-bold font-display text-[#001B40] dark:text-white">
                  Key Highlights
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Core product scope and operational transparency
                </p>
              </div>

              <ul className="space-y-3">
                {keyHighlights.map((highlight, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-200"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-[#0046AD] dark:bg-[#FBBF24] mt-2 shrink-0"
                      aria-hidden="true"
                    />
                    <span>{highlight}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                beyondfinancials.ng · Customer Web Portal
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
