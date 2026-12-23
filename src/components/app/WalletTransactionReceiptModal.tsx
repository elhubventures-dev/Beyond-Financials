/**
 * Beyond Financials - Institutional Single-Page Transaction Receipt Modal
 *
 * Renders an official, print- and image-ready double-entry ledger transaction receipt
 * with high-DPI single-page PNG image sharing/downloading, one-click reference/ID
 * copying, plain-text summary copying, and isolated print/PDF output.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Printer,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { ReceiptImageActions } from './ReceiptImageActions';
import {
  CustomerStatementEntry,
  formatKoboToNgn,
  formatTransactionTypeLabel,
} from '../../types/ledger';
import { getReceiptPartyDetails } from '../../utils/walletTransferViewModel';
import { buildWalletReceiptPayload } from '../../utils/receiptImageGenerator';

interface WalletTransactionReceiptModalProps {
  entry: CustomerStatementEntry | null;
  accountNumber: string;
  accountHolderName: string;
  isOpen: boolean;
  onClose: () => void;
}

export const WalletTransactionReceiptModal: React.FC<WalletTransactionReceiptModalProps> = ({
  entry,
  accountNumber,
  accountHolderName,
  isOpen,
  onClose,
}) => {
  const [copiedField, setCopiedField] = useState<'ref' | 'txId' | 'summary' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    const cleanupPrintClass = () => {
      document.body.classList.remove('bf-printing-receipt');
    };
    window.addEventListener('afterprint', cleanupPrintClass);
    return () => {
      window.removeEventListener('afterprint', cleanupPrintClass);
      cleanupPrintClass();
    };
  }, []);

  const imagePayload = useMemo(() => {
    if (!entry) return null;
    return buildWalletReceiptPayload({ entry, accountNumber, accountHolderName });
  }, [entry, accountNumber, accountHolderName]);

  if (!isOpen || !entry || !imagePayload) return null;

  const isCredit = entry.direction === 'CREDIT';
  const isReversed = entry.status === 'REVERSED';
  const party = getReceiptPartyDetails({ entry, accountHolderName, accountNumber });
  const postedDate = new Date(entry.postedAt);
  const formattedLocalDate = postedDate.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const handleCopy = async (text: string, field: 'ref' | 'txId' | 'summary') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard blocked in restricted frame
    }
  };

  const handleCopySummary = () => {
    const lines = [
      'BEYOND FINANCIALS — TRANSACTION RECEIPT',
      `Status: ${isReversed ? 'REVERSED' : 'SETTLED'}`,
      `Amount: ${isCredit ? '+' : '-'}${formatKoboToNgn(entry.amountKobo)}`,
      `Service Fee: ${formatKoboToNgn(entry.feeKobo)}`,
      party.totalDebitKobo !== null
        ? `Total Debit: ${formatKoboToNgn(party.totalDebitKobo)}`
        : null,
      `Type: ${formatTransactionTypeLabel(entry.transactionType)} (${isCredit ? 'Credit' : 'Debit'})`,
      `${party.primaryLabel}: ${party.primaryName} (${party.primarySublabel})`,
      party.secondaryLabel && party.secondaryValue
        ? `${party.secondaryLabel}: ${party.secondaryValue}`
        : null,
      `Narration: ${entry.narration}`,
      `Reference: ${entry.reference}`,
      `Ledger ID: ${entry.transactionId}`,
      `Running Balance: ${formatKoboToNgn(entry.balanceAfterKobo)}`,
      `Posted: ${entry.postedAt}`,
    ].filter(Boolean);

    handleCopy(lines.join('\n'), 'summary');
  };

  const handlePrint = () => {
    document.body.classList.add('bf-printing-receipt');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('bf-printing-receipt');
    }, 500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Transaction receipt"
      onClick={onClose}
    >
      <div
        className="bf-receipt-document w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0C172B] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-x-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Institutional Deep-Navy Header with Gold Accent Rule */}
        <div className="bg-gradient-to-r from-[#001635] via-[#001B40] to-[#002B66] text-white px-5 sm:px-6 py-4 border-b-[3px] border-[#FBBF24] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="icon-only" size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-display font-extrabold tracking-tight text-white">
                BEYOND FINANCIALS
              </div>
              <div className="text-[11px] text-slate-300 truncate">
                Official Transaction Receipt · beyondfinancials.ng
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="no-print min-h-[44px] min-w-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hero Settlement Summary Band */}
        <div className="px-6 py-6 text-center bg-slate-50/90 dark:bg-[#081020]/80">
          <div className="flex flex-col items-center gap-2">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border ${
                isReversed
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {isReversed ? (
                <RotateCcw className="w-5 h-5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              )}
            </div>

            <span
              className={`text-[11px] font-bold uppercase tracking-[0.12em] ${
                isReversed
                  ? 'text-amber-700 dark:text-amber-300'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {isReversed ? 'Transaction Reversed' : 'Posted & Settled'}
            </span>
          </div>

          <div
            className={`mt-2 text-3xl sm:text-[34px] font-black font-mono tabular-nums tracking-tight ${
              isReversed
                ? 'text-amber-700 dark:text-amber-400 line-through decoration-amber-500/50'
                : isCredit
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[#001B40] dark:text-white'
            }`}
          >
            {isCredit ? '+' : '-'}
            {formatKoboToNgn(entry.amountKobo)}
          </div>

          <div className="mt-1.5 inline-flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {isCredit ? (
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
            )}
            <span>
              {formatTransactionTypeLabel(entry.transactionType)} &middot; {formattedLocalDate}
            </span>
          </div>
        </div>

        {/* Perforated Receipt Divider */}
        <div className="relative flex items-center bg-white dark:bg-[#0C172B]" aria-hidden="true">
          <div className="w-3.5 h-7 rounded-r-full bg-slate-950/20 dark:bg-slate-950/70 -ml-px shrink-0" />
          <div className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700 mx-2" />
          <div className="w-3.5 h-7 rounded-l-full bg-slate-950/20 dark:bg-slate-950/70 -mr-px shrink-0" />
        </div>

        {/* Structured Receipt Details */}
        <div className="px-5 sm:px-6 pt-2 pb-3">
          <div className="pb-2 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
              Transaction Details
            </span>
            <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 truncate">
              {entry.reference}
            </span>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Reference</dt>
              <dd className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono font-bold text-[#001B40] dark:text-white truncate">
                  {entry.reference}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(entry.reference, 'ref')}
                  aria-label="Copy transaction reference"
                  className="no-print min-h-[36px] min-w-[36px] -mr-2 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0"
                >
                  {copiedField === 'ref' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">{party.primaryLabel}</dt>
              <dd className="text-right min-w-0">
                <div className="font-semibold text-[#001B40] dark:text-white truncate">
                  {party.primaryName}
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {party.primarySublabel}
                </div>
              </dd>
            </div>

            {party.secondaryLabel && party.secondaryValue && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                  {party.secondaryLabel}
                </dt>
                <dd className="font-semibold text-[#001B40] dark:text-white text-right truncate">
                  {party.secondaryValue}
                </dd>
              </div>
            )}

            <div className="py-3 flex items-start justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Narration</dt>
              <dd className="font-medium text-[#001B40] dark:text-slate-200 text-right break-words">
                {entry.narration}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Transaction Type</dt>
              <dd className="font-semibold text-[#001B40] dark:text-white">
                {formatTransactionTypeLabel(entry.transactionType)} ({isCredit ? 'Credit' : 'Debit'})
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Transfer Amount</dt>
              <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(entry.amountKobo)}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Service Fee</dt>
              <dd
                className={`font-mono font-semibold tabular-nums ${
                  entry.feeKobo === 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-[#001B40] dark:text-white'
                }`}
              >
                {formatKoboToNgn(entry.feeKobo)}
              </dd>
            </div>

            {party.totalDebitKobo !== null && (
              <div className="py-3 px-3 -mx-3 rounded-xl bg-slate-50 dark:bg-[#081020] flex items-center justify-between gap-4">
                <dt className="font-bold text-[#001B40] dark:text-white shrink-0">Total Debit</dt>
                <dd className="font-mono font-extrabold text-[#001B40] dark:text-white tabular-nums">
                  {formatKoboToNgn(party.totalDebitKobo)}
                </dd>
              </div>
            )}

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Available Balance After</dt>
              <dd className="font-mono font-bold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(entry.balanceAfterKobo)}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Ledger Transaction ID</dt>
              <dd className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {entry.transactionId}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(entry.transactionId, 'txId')}
                  aria-label="Copy ledger transaction ID"
                  className="no-print min-h-[36px] min-w-[36px] -mr-2 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0"
                >
                  {copiedField === 'txId' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">UTC Timestamp</dt>
              <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {entry.postedAt}
              </dd>
            </div>
          </dl>
        </div>

        {/* Institutional Verification Footnote */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/90 dark:bg-[#081020]/70 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed min-w-0">
            <p>
              Generated from the immutable Beyond Financials double-entry NGN ledger. Keep your
              reference ID for reconciliation or support enquiries.
            </p>
            <p className="mt-1 font-semibold text-[#0046AD] dark:text-blue-400">
              support@beyondfinancials.ng &middot; beyondfinancials.ng
            </p>
          </div>
          <div className="hidden sm:flex flex-col items-center justify-center px-3 py-2 rounded-lg border border-[#0046AD]/30 dark:border-blue-500/40 bg-blue-50/60 dark:bg-blue-950/30 text-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400 mb-0.5" aria-hidden="true" />
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#001B40] dark:text-blue-200 whitespace-nowrap">
              {isReversed ? 'Reversed Entry' : 'Verified Ledger'}
            </span>
          </div>
        </div>

        {/* Action Footer (Hidden when Printing) */}
        <div className="no-print px-5 sm:px-6 py-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5 pb-safe bg-white dark:bg-[#0C172B]">
          <ReceiptImageActions
            payload={imagePayload}
            layout="grid"
            shareLabel="Share Image"
            downloadLabel="Download Image"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleCopySummary}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedField === 'summary' ? (
                <>
                  <ClipboardCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Receipt Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
