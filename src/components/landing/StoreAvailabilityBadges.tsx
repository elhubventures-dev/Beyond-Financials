/**
 * Beyond Financials - Official-Style App Store & Google Play Availability Badges
 *
 * Shared, strictly non-clickable informational store badges clearly marked
 * COMING SOON. Used in both the Hero section (compact adaptive light/dark variant)
 * and the Mobile Apps showcase section (Midnight Navy variant).
 *
 * Operational Honesty:
 * - Zero clickable store links, app IDs, or fake QR codes.
 * - Zero redundant copy; crisp platform -> store wordmark -> COMING SOON hierarchy.
 */

import React from 'react';

export interface StoreAvailabilityBadgesProps {
  variant?: 'hero' | 'showcase';
  className?: string;
}

const AppleStoreMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={`${className} shrink-0`} aria-hidden="true">
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.7-.15 1.85-1.01 2.97 1.07.08 2.16-.54 2.83-1.34z" />
  </svg>
);

const GooglePlayMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 24 24" fill="none" className={`${className} shrink-0`} aria-hidden="true">
    <path
      d="M4.2 2.9C3.9 3.2 3.7 3.7 3.7 4.4V19.6C3.7 20.3 3.9 20.8 4.2 21.1L4.3 21.2L13.1 12.4V12.2V12L4.3 3.2L4.2 2.9Z"
      fill="#38BDF8"
    />
    <path
      d="M16 15.3L13.1 12.4V12.2V12L16 9.1L16.1 9.2L19.6 11.2C20.6 11.8 20.6 12.7 19.6 13.3L16.1 15.3H16Z"
      fill="#FBBF24"
    />
    <path
      d="M16.1 15.3L13.1 12.2L4.2 21.1C4.5 21.5 5.1 21.5 5.8 21.1L16.1 15.3Z"
      fill="#F43F5E"
    />
    <path
      d="M16.1 9.1L5.8 3.3C5.1 2.9 4.5 2.9 4.2 3.3L13.1 12.2L16.1 9.1Z"
      fill="#34D399"
    />
  </svg>
);

const STORES = [
  {
    id: 'ios',
    platform: 'iOS App',
    storeName: 'App Store',
    ariaLabel: 'Apple App Store — Coming Soon',
    icon: 'apple' as const,
  },
  {
    id: 'android',
    platform: 'Android App',
    storeName: 'Google Play',
    ariaLabel: 'Google Play — Coming Soon',
    icon: 'google' as const,
  },
];

export const StoreAvailabilityBadges: React.FC<StoreAvailabilityBadgesProps> = ({
  variant = 'showcase',
  className = '',
}) => {
  const isHero = variant === 'hero';

  return (
    <div
      className={`grid grid-cols-1 sm:grid-cols-2 ${
        isHero ? 'gap-2.5 max-w-lg' : 'gap-3.5 max-w-xl'
      } ${className}`}
    >
      {STORES.map((store) => (
        <div
          key={store.id}
          role="group"
          aria-label={store.ariaLabel}
          className={
            isHero
              ? 'select-none cursor-default flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0C172B] border border-slate-200/90 dark:border-slate-800 shadow-[0_1px_2px_rgba(0,27,64,0.04)]'
              : 'select-none cursor-default flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 rounded-2xl bg-gradient-to-b from-white/[0.09] to-white/[0.04] border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
          }
        >
          {/* Left Store Brand Lockup */}
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={
                isHero
                  ? 'w-9 h-9 rounded-lg bg-slate-100/90 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-center text-[#001B40] dark:text-white shrink-0'
                  : 'w-11 h-11 rounded-xl bg-[#00132E]/90 border border-white/12 flex items-center justify-center text-white shrink-0'
              }
            >
              {store.icon === 'apple' ? (
                <AppleStoreMark className={isHero ? 'w-5 h-5' : 'w-6 h-6'} />
              ) : (
                <GooglePlayMark className={isHero ? 'w-5 h-5' : 'w-6 h-6'} />
              )}
            </div>

            <div className="min-w-0 leading-tight">
              <span
                className={
                  isHero
                    ? 'block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400 truncate'
                    : 'block text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300 truncate'
                }
              >
                {store.platform}
              </span>
              <span
                className={
                  isHero
                    ? 'block text-sm font-bold font-display tracking-[-0.015em] text-[#001B40] dark:text-white truncate mt-0.5'
                    : 'block text-base sm:text-[17px] font-bold font-display tracking-[-0.015em] text-white truncate mt-0.5'
                }
              >
                {store.storeName}
              </span>
            </div>
          </div>

          {/* Right Status Divider + COMING SOON Label */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              aria-hidden="true"
              className={
                isHero
                  ? 'h-6 w-px bg-slate-200 dark:bg-slate-800'
                  : 'h-7 w-px bg-white/15'
              }
            />
            <span
              className={
                isHero
                  ? 'text-[10px] font-bold uppercase tracking-[0.1em] text-amber-700 dark:text-[#FBBF24] whitespace-nowrap'
                  : 'text-[11px] font-bold uppercase tracking-[0.12em] text-[#FBBF24] whitespace-nowrap'
              }
            >
              COMING SOON
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};
