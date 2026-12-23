/**
 * Beyond Financials - Reusable Feature Card & Grid Components
 */

import React from 'react';
import { ServiceFeatureItem } from '../../types/services';

export interface FeatureCardProps {
  feature: ServiceFeatureItem;
  index: number;
}

export const FeatureCard: React.FC<FeatureCardProps> = ({ feature, index }) => {
  return (
    <div className="p-6 rounded-2xl flex flex-col justify-between border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#0C172B] hover:border-[#0046AD]/40 dark:hover:border-blue-500/40 transition-colors">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-mono font-bold text-[#0046AD] dark:text-blue-400 tabular-nums">
            {String(index + 1).padStart(2, '0')}
          </span>
          {feature.tag && (
            <span className="font-medium text-slate-500 dark:text-slate-400">
              {feature.tag}
            </span>
          )}
        </div>

        <div className="space-y-2">
          <h3 className="text-base sm:text-lg font-bold font-display text-[#001B40] dark:text-white">
            {feature.title}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {feature.description}
          </p>
        </div>
      </div>
    </div>
  );
};

export interface FeatureGridProps {
  id?: string;
  badge?: string;
  title: string;
  subtitle: string;
  features: ServiceFeatureItem[];
}

export const FeatureGrid: React.FC<FeatureGridProps> = ({
  id = 'features',
  badge = 'Platform Capabilities',
  title,
  subtitle,
  features,
}) => {
  return (
    <section
      id={id}
      className="py-20 bg-[#F8FAFC] dark:bg-[#060D1B] border-b border-slate-200/70 dark:border-slate-800"
    >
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
          {features.map((feat, idx) => (
            <FeatureCard key={feat.title} feature={feat} index={idx} />
          ))}
        </div>
      </div>
    </section>
  );
};
