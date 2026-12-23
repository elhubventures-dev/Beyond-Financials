import React from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Public pre-launch notice. Does not expose system health, providers, or project scope.
 */
export const SystemStatusBanner: React.FC = () => {
  return (
    <div className="bg-[#041434] text-slate-200 border-b border-[#0C2656] text-xs py-2 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <p>
          <strong className="text-[#FBC934]">Pre-launch.</strong>{' '}
          Beyond Financials services are not yet available. Join the waitlist to stay informed.
        </p>
        <span className="inline-flex items-center gap-1 text-slate-200 font-medium">
          <span>Nigeria</span>
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
        </span>
      </div>
    </div>
  );
};
