/**
 * Beyond Financials - Service FAQ Accordion Component
 */

import React, { useState } from 'react';
import { ServiceFAQItem } from '../../types/services';
import { ChevronDown, ChevronUp } from 'lucide-react';

export interface ServiceFAQProps {
  badge?: string;
  title?: string;
  subtitle?: string;
  faqs: ServiceFAQItem[];
}

export const ServiceFAQ: React.FC<ServiceFAQProps> = ({
  badge = 'Common Questions',
  title = 'Frequently Asked Questions',
  subtitle = 'Clear, plain-language answers regarding product scope, review controls, and security.',
  faqs,
}) => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="py-20 bg-white dark:bg-[#091326] border-b border-slate-200/70 dark:border-slate-800">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        <div className="text-center space-y-3">
          <p className="text-xs font-semibold tracking-wide text-[#0046AD] dark:text-blue-400">
            {badge}
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold font-display text-[#001B40] dark:text-white tracking-tight text-balance">
            {title}
          </h2>
          <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto">
            {subtitle}
          </p>
        </div>

        <div className="space-y-3.5">
          {faqs.map((faq, idx) => {
            const isOpen = openIndex === idx;
            return (
              <div
                key={idx}
                className="bg-[#F8FAFC] dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                  className="w-full px-6 py-5 text-left flex items-center justify-between gap-4 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors"
                  aria-expanded={isOpen}
                >
                  <div className="space-y-1 pr-4">
                    {faq.category && (
                      <span className="text-xs font-semibold text-[#0046AD] dark:text-blue-400">
                        {faq.category}
                      </span>
                    )}
                    <h3 className="text-base sm:text-lg font-bold font-display text-[#001B40] dark:text-white">
                      {faq.question}
                    </h3>
                  </div>
                  <div className="p-1.5 rounded-xl bg-white dark:bg-slate-800 text-[#0046AD] dark:text-blue-400 shrink-0 border border-slate-200/80 dark:border-slate-700">
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-6 pb-6 pt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200/70 dark:border-slate-800 bg-white dark:bg-[#0C172B]">
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
