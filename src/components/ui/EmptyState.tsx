import React from 'react';
import { Inbox } from 'lucide-react';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-900/40 ${
        compact ? 'px-5 py-8' : 'px-6 py-12'
      } ${className}`}
    >
      <div
        className={`rounded-2xl bg-white dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/80 shadow-xs flex items-center justify-center text-slate-400 dark:text-slate-500 ${
          compact ? 'w-11 h-11 mb-3' : 'w-14 h-14 mb-4'
        }`}
        aria-hidden="true"
      >
        {icon ?? <Inbox className={compact ? 'w-5 h-5' : 'w-6 h-6'} />}
      </div>

      <h3 className="font-display text-base sm:text-lg font-bold text-[#001B40] dark:text-white">
        {title}
      </h3>

      {description && (
        <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
          {description}
        </p>
      )}

      {action && <div className="mt-5 flex flex-wrap justify-center gap-2.5">{action}</div>}
    </div>
  );
};
