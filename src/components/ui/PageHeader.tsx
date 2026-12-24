import React from 'react';
import { Link } from '../../router/Router';
import { ArrowLeft } from 'lucide-react';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  badge?: React.ReactNode;
  backLink?: {
    to: string;
    label: string;
  };
  actions?: React.ReactNode;
  actionsClassName?: string;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  eyebrow,
  badge,
  backLink,
  actions,
  actionsClassName,
  className = '',
}) => {
  return (
    <div
      className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 ${className}`}
    >
      <div className="min-w-0 space-y-1.5">
        {backLink && (
          <Link
            to={backLink.to}
            className="inline-flex items-center gap-1.5 min-h-[36px] -ml-1 px-1 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0046AD] dark:hover:text-[#FBBF24] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]/50"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{backLink.label}</span>
          </Link>
        )}

        {eyebrow && (
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0046AD] dark:text-[#60A5FA]">
            {eyebrow}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#001B40] dark:text-white leading-tight">
            {title}
          </h1>
          {badge}
        </div>

        {subtitle && (
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div
          className={`${actionsClassName ?? 'flex'} flex-wrap items-center gap-2.5 shrink-0`}
        >
          {actions}
        </div>
      )}
    </div>
  );
};
