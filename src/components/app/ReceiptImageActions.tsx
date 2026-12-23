/**
 * Beyond Financials - Reusable Share & Download Receipt Image Actions
 *
 * Provides one-tap "Share Receipt Image" and "Download Image" buttons
 * backed by the single-page high-DPI PNG receipt generator, with clear
 * loading states and non-intrusive status confirmation.
 */

import React, { useEffect, useState } from 'react';
import { Check, ImageDown, Loader2, Share2 } from 'lucide-react';
import {
  ReceiptImagePayload,
  downloadReceiptAsImage,
  shareReceiptAsImage,
} from '../../utils/receiptImageGenerator';

export interface ReceiptImageActionsProps {
  payload: ReceiptImagePayload;
  /** Compact inline layout for post-transaction cards vs full-width modal footer */
  layout?: 'inline' | 'grid';
  /** Optional custom labels */
  shareLabel?: string;
  downloadLabel?: string;
  className?: string;
}

export const ReceiptImageActions: React.FC<ReceiptImageActionsProps> = ({
  payload,
  layout = 'inline',
  shareLabel = 'Share Image',
  downloadLabel = 'Download Image',
  className = '',
}) => {
  const [busyAction, setBusyAction] = useState<'share' | 'download' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const handleShare = async () => {
    if (busyAction) return;
    setBusyAction('share');
    setFeedback(null);
    try {
      const result = await shareReceiptAsImage(payload);
      if (result.method !== 'cancelled' && result.message) {
        setFeedback({ type: 'success', text: result.message });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to prepare receipt image for sharing.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownload = async () => {
    if (busyAction) return;
    setBusyAction('download');
    setFeedback(null);
    try {
      await downloadReceiptAsImage(payload);
      setFeedback({ type: 'success', text: 'Single-page receipt image saved.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to download receipt image.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const containerClass =
    layout === 'grid'
      ? 'grid grid-cols-2 gap-2.5 w-full'
      : 'flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5';

  return (
    <div className={`space-y-2 ${className}`}>
      <div className={containerClass}>
        <button
          type="button"
          onClick={handleShare}
          disabled={busyAction !== null}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0046AD] hover:bg-[#00388A] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0046AD]"
        >
          {busyAction === 'share' ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{busyAction === 'share' ? 'Preparing...' : shareLabel}</span>
        </button>

        <button
          type="button"
          onClick={handleDownload}
          disabled={busyAction !== null}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-[#001B40] dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0046AD]"
        >
          {busyAction === 'download' ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <ImageDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{busyAction === 'download' ? 'Saving...' : downloadLabel}</span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`text-xs font-medium text-center flex items-center justify-center gap-1.5 ${
            feedback.type === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {feedback.type === 'success' && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
};
