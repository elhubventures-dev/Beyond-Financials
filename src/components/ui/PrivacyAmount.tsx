/**
 * Beyond Financials - Smooth Privacy-Masked Currency Figure
 *
 * Cross-fades sensitive monetary figures between their real formatted value and a
 * masked privacy string using compositor-only CSS properties (`opacity`, `transform`,
 * `filter`) in a stacked `inline-grid` cell to prevent layout jitter.
 */

import React from 'react';

interface PrivacyAmountProps {
  value: string;
  hidden: boolean;
  mask?: string;
  className?: string;
  ariaHiddenLabel?: string;
}

export const PrivacyAmount: React.FC<PrivacyAmountProps> = ({
  value,
  hidden,
  mask = '₦••••••',
  className = '',
  ariaHiddenLabel = 'Hidden amount',
}) => {
  return (
    <span
      className={`inline-grid max-w-full items-baseline align-baseline overflow-hidden ${className}`}
      aria-live="polite"
    >
      {/* Revealed figure */}
      <span
        aria-hidden={hidden}
        className={`col-start-1 row-start-1 whitespace-nowrap truncate transition-[opacity,transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[opacity,transform,filter] motion-reduce:transition-none motion-reduce:transform-none ${
          hidden
            ? 'opacity-0 blur-[5px] translate-y-1 scale-[0.98] pointer-events-none select-none'
            : 'opacity-100 blur-0 translate-y-0 scale-100'
        }`}
      >
        {value}
      </span>

      {/* Concealed privacy mask */}
      <span
        aria-hidden={!hidden}
        className={`col-start-1 row-start-1 whitespace-nowrap truncate tracking-wider transition-[opacity,transform,filter] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[opacity,transform,filter] motion-reduce:transition-none motion-reduce:transform-none select-none ${
          hidden
            ? 'opacity-100 blur-0 translate-y-0 scale-100'
            : 'opacity-0 blur-[4px] -translate-y-1 scale-[0.98] pointer-events-none'
        }`}
      >
        {mask}
      </span>

      {hidden && <span className="sr-only">{ariaHiddenLabel}</span>}
    </span>
  );
};
