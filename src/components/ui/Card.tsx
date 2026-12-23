import React from 'react';

export type CardVariant = 'default' | 'elevated' | 'muted' | 'brand' | 'royal';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  variant?: CardVariant;
  padding?: CardPadding;
  className?: string;
}

export const Card: React.FC<CardProps> = ({
  children,
  variant = 'default',
  padding = 'md',
  className = '',
  ...props
}) => {
  const variantStyles: Record<CardVariant, string> = {
    default:
      'bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 shadow-xs text-slate-900 dark:text-slate-100',
    elevated:
      'bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-700/90 shadow-md text-slate-900 dark:text-slate-100',
    muted:
      'bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-300',
    brand:
      'bg-[#001B40] border border-white/10 text-white shadow-md',
    royal:
      'bg-[#0046AD] border border-[#0046AD] text-white shadow-md',
  };

  const paddingStyles: Record<CardPadding, string> = {
    none: '',
    sm: 'p-4',
    md: 'p-5 sm:p-6',
    lg: 'p-6 sm:p-8',
  };

  const selectedStyle = variantStyles[variant] || variantStyles.default;
  const selectedPadding = paddingStyles[padding] ?? paddingStyles.md;

  return (
    <div
      className={`rounded-2xl transition-colors duration-200 ${selectedPadding} ${selectedStyle} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
