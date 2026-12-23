import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  fullWidth = false,
  leftIcon,
  rightIcon,
  className = '',
  disabled,
  ...props
}) => {
  const sizeStyles: Record<ButtonSize, string> = {
    sm: 'min-h-[36px] py-2 px-3.5 text-xs font-semibold rounded-xl gap-1.5',
    md: 'min-h-[44px] py-2.5 px-5 text-sm font-bold rounded-xl gap-2',
    lg: 'min-h-[48px] py-3 px-6 text-sm sm:text-base font-bold rounded-xl gap-2.5',
  };

  const variantStyles: Record<ButtonVariant, string> = {
    primary:
      'bg-[#0046AD] text-white hover:bg-[#00388A] active:bg-[#002B6B] shadow-2xs border border-[#0046AD] focus-visible:ring-2 focus-visible:ring-[#0046AD] focus-visible:ring-offset-2 dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-[#0C172B]',
    accent:
      'bg-[#FBBF24] text-[#001B40] hover:bg-[#F59E0B] active:bg-[#D97706] shadow-2xs font-bold border border-[#FBBF24] focus-visible:ring-2 focus-visible:ring-[#FBBF24] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0C172B]',
    secondary:
      'bg-[#001B40] text-white hover:bg-[#06285A] active:bg-[#00122B] dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 shadow-2xs border border-[#001B40] focus-visible:ring-2 focus-visible:ring-[#001B40] focus-visible:ring-offset-2 dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-[#0C172B]',
    outline:
      'bg-white text-[#001B40] hover:bg-slate-50 active:bg-slate-100 border border-slate-200 dark:bg-[#0C172B] dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-[#0046AD] focus-visible:ring-offset-2 dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-[#0C172B]',
    ghost:
      'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-[#001B40] active:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white border border-transparent focus-visible:ring-2 focus-visible:ring-[#0046AD] focus-visible:ring-offset-2 dark:focus-visible:ring-blue-400 dark:focus-visible:ring-offset-[#0C172B]',
    danger:
      'bg-rose-600 text-white hover:bg-rose-700 active:bg-rose-800 shadow-2xs border border-rose-600 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0C172B]',
  };

  const selectedSize = sizeStyles[size] || sizeStyles.md;
  const selectedVariant = variantStyles[variant] || variantStyles.primary;

  return (
    <button
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${fullWidth ? 'w-full' : ''} ${selectedSize} ${selectedVariant} ${className}`}
      {...props}
    >
      {isLoading ? (
        <svg
          className="animate-spin h-4 w-4 text-current shrink-0"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
          />
        </svg>
      ) : (
        leftIcon
      )}
      <span>{children}</span>
      {!isLoading && rightIcon}
    </button>
  );
};
