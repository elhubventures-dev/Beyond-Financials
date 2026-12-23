import React from 'react';

export type BadgeVariant =
  | 'blue'
  | 'amber'
  | 'emerald'
  | 'slate'
  | 'purple'
  | 'danger'
  | 'warning'
  | 'success'
  | 'info'
  | 'primary'
  | 'default'
  | 'rose';

interface BadgeProps {
  children: React.ReactNode;
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
  className?: string;
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'blue',
  size = 'md',
  className = '',
  dot = false,
}) => {
  const variantStyles: Record<BadgeVariant, { container: string; dot: string }> = {
    blue: {
      container:
        'bg-blue-50 text-[#0046AD] border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
      dot: 'bg-[#0046AD] dark:bg-blue-400',
    },
    primary: {
      container:
        'bg-blue-50 text-[#0046AD] border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
      dot: 'bg-[#0046AD] dark:bg-blue-400',
    },
    info: {
      container:
        'bg-blue-50 text-[#0046AD] border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
      dot: 'bg-[#0046AD] dark:bg-blue-400',
    },
    amber: {
      container:
        'bg-amber-50 text-amber-900 border-amber-200/90 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
      dot: 'bg-[#F59E0B] dark:bg-[#FBBF24]',
    },
    warning: {
      container:
        'bg-amber-50 text-amber-900 border-amber-200/90 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70',
      dot: 'bg-[#F59E0B] dark:bg-[#FBBF24]',
    },
    emerald: {
      container:
        'bg-emerald-50 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
      dot: 'bg-emerald-500 dark:bg-emerald-400',
    },
    success: {
      container:
        'bg-emerald-50 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70',
      dot: 'bg-emerald-500 dark:bg-emerald-400',
    },
    slate: {
      container:
        'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/90 dark:text-slate-300 dark:border-slate-700',
      dot: 'bg-slate-500 dark:bg-slate-400',
    },
    default: {
      container:
        'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/90 dark:text-slate-300 dark:border-slate-700',
      dot: 'bg-slate-500 dark:bg-slate-400',
    },
    purple: {
      container:
        'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800/70',
      dot: 'bg-purple-600 dark:bg-purple-400',
    },
    danger: {
      container:
        'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
      dot: 'bg-rose-600 dark:bg-rose-400',
    },
    rose: {
      container:
        'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
      dot: 'bg-rose-600 dark:bg-rose-400',
    },
  };

  const sizeStyles = {
    sm: 'px-2 py-0.5 text-[11px] font-semibold tracking-wide',
    md: 'px-2.5 py-1 text-xs font-semibold tracking-wide',
  };

  const selected = variantStyles[variant] || variantStyles.blue;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border whitespace-nowrap select-none transition-colors ${selected.container} ${sizeStyles[size]} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${selected.dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
};
