import React from 'react';
import { Loader2 } from 'lucide-react';

export interface LoadingStateProps {
  label?: string;
  variant?: 'spinner' | 'skeleton';
  rows?: number;
  compact?: boolean;
  className?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = 'Loading data…',
  variant = 'spinner',
  rows = 3,
  compact = false,
  className = '',
}) => {
  if (variant === 'skeleton') {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label={label}
        className={`space-y-3 ${className}`}
      >
        {Array.from({ length: Math.max(1, rows) }).map((_, index) => (
          <div
            key={index}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0D1829] p-4 animate-pulse"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="h-3.5 w-1/3 rounded-md bg-slate-200 dark:bg-slate-700/80" />
                <div className="h-3 w-2/3 rounded-md bg-slate-100 dark:bg-slate-800" />
              </div>
              <div className="h-6 w-20 rounded-md bg-slate-200/80 dark:bg-slate-700/60 shrink-0" />
            </div>
          </div>
        ))}
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-6 gap-2' : 'py-12 gap-3'
      } ${className}`}
    >
      <Loader2
        className={`${
          compact ? 'w-5 h-5' : 'w-7 h-7'
        } animate-spin text-[#0046AD] dark:text-[#60A5FA]`}
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
        {label}
      </p>
    </div>
  );
};
