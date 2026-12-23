import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/usePWAInstall';

/**
 * Displays a non-intrusive connectivity notice whenever the browser goes offline.
 */
export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-4 right-4 sm:right-auto z-50 inline-flex items-center gap-2 rounded-xl bg-[#001B40] border border-amber-400/40 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-lg"
    >
      <WifiOff className="w-4 h-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
      <span>You are offline — live balances and transactions require an internet connection.</span>
    </div>
  );
};
