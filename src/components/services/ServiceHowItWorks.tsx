/**
 * Beyond Financials - Service How It Works Section
 */

import React from 'react';
import { ServiceWorkflowStep } from '../../types/services';

export interface ServiceHowItWorksProps {
  badge?: string;
  title?: string;
  subtitle?: string;
  steps: ServiceWorkflowStep[];
}

export const ServiceHowItWorks: React.FC<ServiceHowItWorksProps> = ({
  badge = 'Step-by-Step Workflow',
  title = 'How It Works',
  subtitle = 'A clear, guided flow inside the Beyond Financials customer web portal.',
  steps,
}) => {
  return (
    <section className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B] border-b border-slate-200/70 dark:border-slate-800">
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {steps.map((step, idx) => (
            <div
              key={step.step}
              className="p-6 rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-3">
                <span className="text-2xl font-extrabold font-mono text-[#0046AD] dark:text-blue-400 tabular-nums">
                  {step.step}
                </span>

                <h3 className="text-base font-bold font-display text-[#001B40] dark:text-white">
                  {step.title}
                </h3>

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {step.description}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-400 tabular-nums">
                Step {idx + 1} of {steps.length}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
