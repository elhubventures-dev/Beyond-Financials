import React from 'react';

export type StatCardTone = 'default' | 'brand' | 'royal' | 'success' | 'warning' | 'danger';

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  subtext?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  footer?: React.ReactNode;
  tone?: StatCardTone;
  isActive?: boolean;
  onClick?: () => void;
  className?: string;
}

const toneStyles: Record<
  StatCardTone,
  {
    card: string;
    label: string;
    value: string;
    subtext: string;
    iconBox: string;
  }
> = {
  default: {
    card: 'bg-white dark:bg-[#0C172B] border-slate-200/90 dark:border-slate-800',
    label: 'text-slate-500 dark:text-slate-400',
    value: 'text-[#001B40] dark:text-white',
    subtext: 'text-slate-500 dark:text-slate-400',
    iconBox: 'bg-[#0046AD]/10 text-[#0046AD] dark:bg-blue-500/15 dark:text-blue-300',
  },
  brand: {
    card: 'bg-[#001B40] border-white/10',
    label: 'text-slate-300',
    value: 'text-white',
    subtext: 'text-slate-300/80',
    iconBox: 'bg-white/10 text-[#FBBF24]',
  },
  royal: {
    card: 'bg-[#0046AD] border-[#0046AD]',
    label: 'text-blue-100',
    value: 'text-white',
    subtext: 'text-blue-100/85',
    iconBox: 'bg-white/15 text-white',
  },
  success: {
    card: 'bg-white dark:bg-[#0C172B] border-emerald-200/80 dark:border-emerald-900/60',
    label: 'text-slate-500 dark:text-slate-400',
    value: 'text-emerald-700 dark:text-emerald-400',
    subtext: 'text-slate-500 dark:text-slate-400',
    iconBox: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  warning: {
    card: 'bg-white dark:bg-[#0C172B] border-amber-200/80 dark:border-amber-900/60',
    label: 'text-slate-500 dark:text-slate-400',
    value: 'text-amber-700 dark:text-amber-400',
    subtext: 'text-slate-500 dark:text-slate-400',
    iconBox: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  danger: {
    card: 'bg-white dark:bg-[#0C172B] border-rose-200/80 dark:border-rose-900/60',
    label: 'text-slate-500 dark:text-slate-400',
    value: 'text-rose-700 dark:text-rose-400',
    subtext: 'text-slate-500 dark:text-slate-400',
    iconBox: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
};

export interface KpiGridProps {
  columns?: 3 | 4;
  label: string;
  children: React.ReactNode;
  className?: string;
}

export const KpiGrid: React.FC<KpiGridProps> = ({
  columns = 4,
  label,
  children,
  className = '',
}) => {
  const gridCols =
    columns === 3
      ? 'grid-cols-1 lg:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4';

  return (
    <section aria-label={label} className="w-full min-w-0">
      <div className={`grid ${gridCols} gap-4 items-stretch w-full min-w-0 ${className}`}>
        {children}
      </div>
    </section>
  );
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtext,
  icon,
  badge,
  footer,
  tone = 'default',
  isActive = false,
  onClick,
  className = '',
}) => {
  const styles = toneStyles[tone] || toneStyles.default;

  const activeRing = isActive
    ? 'ring-2 ring-[#0046AD] dark:ring-[#FBBF24] border-[#0046AD] dark:border-[#FBBF24]'
    : '';

  const baseClass = `h-full flex flex-col min-w-0 w-full text-left rounded-2xl border p-4 xl:p-5 shadow-xs transition-all duration-150 ${styles.card} ${activeRing} ${
    onClick
      ? 'cursor-pointer hover:border-[#0046AD]/50 dark:hover:border-blue-400/50 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#060D1B]'
      : ''
  } ${className}`.trim();

  const content = (
    <>
      <div className="flex items-start justify-between gap-3 min-h-[40px]">
        <p className={`min-w-0 flex-1 pt-0.5 text-xs font-semibold leading-snug tracking-[0.01em] ${styles.label}`}>
          {label}
        </p>
        {icon && (
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 [&>svg]:w-[18px] [&>svg]:h-[18px] ${styles.iconBox}`}
            aria-hidden="true"
          >
            {icon}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 min-h-[34px] min-w-0">
        <div
          className={`min-w-0 max-w-full break-words font-display text-2xl lg:text-[26px] font-bold tracking-tight tabular-amount leading-tight ${styles.value}`}
        >
          {value}
        </div>
        {badge && <span className="inline-flex items-center shrink-0">{badge}</span>}
      </div>

      {subtext && (
        <p className={`mt-2 min-w-0 text-xs leading-relaxed tabular-amount ${styles.subtext}`}>
          {subtext}
        </p>
      )}

      {footer && (
        <div className="mt-auto pt-3">
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
            {footer}
          </div>
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {content}
      </button>
    );
  }

  return <div className={baseClass}>{content}</div>;
};
