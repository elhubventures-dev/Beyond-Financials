import React from 'react';
import {
  Info,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  X,
} from 'lucide-react';

export type AlertBannerVariant = 'info' | 'success' | 'warning' | 'error';

export interface AlertBannerProps {
  variant?: AlertBannerVariant;
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}

const variantConfig: Record<
  AlertBannerVariant,
  {
    container: string;
    iconWrap: string;
    title: string;
    body: string;
    Icon: React.ComponentType<{ className?: string }>;
    role: 'status' | 'alert';
  }
> = {
  info: {
    container:
      'bg-blue-50/90 dark:bg-blue-950/35 border-blue-200/90 dark:border-blue-800/60',
    iconWrap: 'text-[#0046AD] dark:text-blue-400',
    title: 'text-[#001B40] dark:text-blue-100',
    body: 'text-slate-700 dark:text-blue-200/90',
    Icon: Info,
    role: 'status',
  },
  success: {
    container:
      'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-200/90 dark:border-emerald-800/60',
    iconWrap: 'text-emerald-600 dark:text-emerald-400',
    title: 'text-emerald-950 dark:text-emerald-100',
    body: 'text-emerald-800 dark:text-emerald-200/90',
    Icon: CheckCircle2,
    role: 'status',
  },
  warning: {
    container:
      'bg-amber-50/90 dark:bg-amber-950/35 border-amber-200/90 dark:border-amber-800/60',
    iconWrap: 'text-amber-600 dark:text-amber-400',
    title: 'text-amber-950 dark:text-amber-100',
    body: 'text-amber-900/90 dark:text-amber-200/90',
    Icon: AlertTriangle,
    role: 'alert',
  },
  error: {
    container:
      'bg-rose-50/90 dark:bg-rose-950/35 border-rose-200/90 dark:border-rose-800/60',
    iconWrap: 'text-rose-600 dark:text-rose-400',
    title: 'text-rose-950 dark:text-rose-100',
    body: 'text-rose-800 dark:text-rose-200/90',
    Icon: AlertCircle,
    role: 'alert',
  },
};

export const AlertBanner: React.FC<AlertBannerProps> = ({
  variant = 'info',
  title,
  children,
  action,
  onDismiss,
  className = '',
}) => {
  const cfg = variantConfig[variant] ?? variantConfig.info;
  const Icon = cfg.Icon;

  return (
    <div
      role={cfg.role}
      className={`flex items-start gap-3 p-4 rounded-xl border ${cfg.container} ${className}`}
    >
      <Icon
        className={`w-5 h-5 shrink-0 mt-0.5 ${cfg.iconWrap}`}
        aria-hidden="true"
      />

      <div className="min-w-0 flex-1 space-y-1">
        {title && (
          <p className={`text-sm font-semibold leading-snug ${cfg.title}`}>
            {title}
          </p>
        )}
        <div className={`text-sm leading-relaxed ${cfg.body}`}>{children}</div>
        {action && <div className="pt-2">{action}</div>}
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="min-h-[44px] min-w-[44px] -mt-2 -mr-2 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]/50 shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
