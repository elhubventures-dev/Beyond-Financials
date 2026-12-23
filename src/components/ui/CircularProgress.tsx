/**
 * Beyond Financials - Shared Circular Progress Indicator
 *
 * Accessible SVG ring progress indicator for visualizing goal completion percentages
 * across Savings Vault cards and financial trackers in both light and dark themes.
 */

import React from 'react';

export type CircularProgressTone = 'royal' | 'emerald' | 'amber' | 'gold';

export interface CircularProgressProps {
  /** Completion percentage (clamped cleanly to 0–100). */
  value: number;
  /** Outer diameter in pixels. Defaults to 56. */
  size?: number;
  /** Stroke thickness in pixels. Defaults to 5. */
  strokeWidth?: number;
  /** Semantic color tone aligned with Beyond Financials palette. */
  tone?: CircularProgressTone;
  /** Whether to show the centered percentage text. Defaults to true. */
  showLabel?: boolean;
  /** Optional custom center label (defaults to `${clamped}%`). */
  label?: string;
  /** Accessible label for screen readers. */
  ariaLabel?: string;
  /** Use translucent light track & white label when rendered on dark navy cards. */
  onDark?: boolean;
  className?: string;
}

const TONE_STROKE_CLASS: Record<CircularProgressTone, string> = {
  royal: 'stroke-[#0046AD] dark:stroke-[#60A5FA]',
  emerald: 'stroke-emerald-600 dark:stroke-emerald-400',
  amber: 'stroke-amber-500 dark:stroke-amber-400',
  gold: 'stroke-[#FBBF24]',
};

const TONE_TEXT_CLASS: Record<CircularProgressTone, string> = {
  royal: 'text-[#001B40] dark:text-white',
  emerald: 'text-emerald-700 dark:text-emerald-300',
  amber: 'text-amber-700 dark:text-amber-300',
  gold: 'text-[#001B40] dark:text-[#FBBF24]',
};

export const CircularProgress: React.FC<CircularProgressProps> = ({
  value,
  size = 56,
  strokeWidth = 5,
  tone = 'royal',
  showLabel = true,
  label,
  ariaLabel,
  onDark = false,
  className = '',
}) => {
  const safeNumber = Number.isFinite(value) ? value : 0;
  const clamped = Math.max(0, Math.min(100, Math.round(safeNumber)));
  const center = size / 2;
  const radius = Math.max(1, (size - strokeWidth) / 2);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const displayLabel = label ?? `${clamped}%`;

  const trackClass = onDark
    ? 'stroke-white/15'
    : 'stroke-slate-200 dark:stroke-slate-800';

  const labelClass = onDark
    ? 'text-white'
    : TONE_TEXT_CLASS[tone] || TONE_TEXT_CLASS.royal;

  const fontSizeClass = size >= 64 ? 'text-xs' : 'text-[11px]';

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={ariaLabel || `${clamped}% complete`}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          className={trackClass}
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={`transition-[stroke-dashoffset] duration-500 ease-out ${
            TONE_STROKE_CLASS[tone] || TONE_STROKE_CLASS.royal
          }`}
        />
      </svg>

      {showLabel && (
        <span
          className={`absolute inset-0 flex items-center justify-center font-mono font-bold tabular-nums leading-none ${fontSizeClass} ${labelClass}`}
        >
          {displayLabel}
        </span>
      )}
    </div>
  );
};
