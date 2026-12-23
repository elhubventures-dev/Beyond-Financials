import React, { useState } from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export interface PWAInstallButtonProps {
  /** Visual variant matched to its host container */
  variant?: 'surface' | 'dark-bar' | 'drawer' | 'banner';
  className?: string;
}

/**
 * In-app Progressive Web App installation trigger for the Beyond Financials /app portal.
 * - Automatically hides when already running in standalone installed mode.
 * - Triggers the native Chromium/Android/Desktop install prompt when available.
 * - Provides guided Add-to-Home-Screen instructions for iOS Safari users.
 */
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'surface',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClasses = (() => {
    switch (variant) {
      case 'dark-bar':
        return 'min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[#FBBF24] hover:bg-amber-300 text-[#001B40] px-2.5 py-1.5 text-xs font-bold shadow-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]';
      case 'drawer':
        return 'w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0046AD] hover:bg-blue-600 text-white px-3 py-2.5 text-sm font-bold shadow-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]';
      case 'banner':
        return 'w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#0046AD]/25 dark:border-blue-400/30 bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-100/80 dark:hover:bg-blue-950/50 text-[#001B40] dark:text-blue-100 px-4 py-2.5 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]';
      case 'surface':
      default:
        return 'min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[#001B40] hover:bg-[#002960] dark:bg-[#0046AD] dark:hover:bg-blue-600 text-white px-3.5 py-2 text-xs font-bold shadow-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]';
    }
  })();

  const label =
    variant === 'banner'
      ? isIOS
        ? 'Install Beyond App on iPhone / iPad'
        : 'Install Beyond Web App to Home Screen'
      : variant === 'dark-bar'
        ? 'Install'
        : 'Install App';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={isIOS ? 'Install Beyond Financials app on iOS' : 'Install Beyond Financials app'}
        className={`${buttonClasses} ${className}`.trim()}
      >
        {variant === 'banner' ? (
          <Smartphone className="w-4 h-4 shrink-0 text-[#0046AD] dark:text-blue-400" aria-hidden="true" />
        ) : (
          <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-ios-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0C172B] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl text-slate-900 dark:text-slate-100">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="pwa-ios-guide-title"
                  className="font-display text-lg font-bold text-[#001B40] dark:text-white"
                >
                  Install Beyond Financials
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Add the customer portal to your iPhone or iPad Home Screen for one-tap access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close installation guide"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-200">
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  Tap the <strong className="inline-flex items-center gap-1 font-semibold"><Share className="w-3.5 h-3.5 inline" aria-hidden="true" /> Share</strong> button in Safari&apos;s toolbar.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  Scroll down and tap <strong className="inline-flex items-center gap-1 font-semibold"><PlusSquare className="w-3.5 h-3.5 inline" aria-hidden="true" /> Add to Home Screen</strong>, then tap <strong>Add</strong>.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[42px] rounded-xl bg-[#0046AD] hover:bg-blue-700 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
