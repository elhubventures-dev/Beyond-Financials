/**
 * Beyond Financials - Printable Single-Transaction Receipt Modal
 *
 * Renders an official, print-ready double-entry ledger transaction receipt
 * with one-click reference/ID copying, plain-text summary sharing, and isolated
 * print/PDF output.
 */

import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import {
  CustomerStatementEntry,
  formatKoboToNgn,
  formatTransactionTypeLabel,
} from '../../types/ledger';
import { getReceiptPartyDetails } from '../../utils/walletTransferViewModel';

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

  if (!isOpen || !entry) return null;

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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Transaction receipt"
      onClick={onClose}
    >
      <div
        className="bf-receipt-document w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#0C172B] rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Brand Strip */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo variant="icon-only" size="sm" />
            <div className="min-w-0">
              <div className="text-sm font-display font-extrabold text-[#001B40] dark:text-white tracking-tight">
                Beyond Financials
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Official Double-Entry Ledger Receipt
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="no-print min-h-[44px] min-w-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Amount Hero */}
        <div className="px-6 py-6 text-center border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#081020]/60">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold mb-2">
            {isReversed ? (
              <>
                <RotateCcw className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-300 uppercase tracking-wider">
                  Transaction Reversed
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-700 dark:text-emerald-300 uppercase tracking-wider">
                  Posted &amp; Settled
                </span>
              </>
            )}
          </div>

          <div
            className={`text-3xl font-black font-mono tabular-nums tracking-tight ${
              isCredit
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-[#001B40] dark:text-white'
            }`}
          >
            {isCredit ? '+' : '-'}
            {formatKoboToNgn(entry.amountKobo)}
          </div>

          <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            {isCredit ? (
              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ArrowUpRight className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            )}
            <span>
              {formatTransactionTypeLabel(entry.transactionType)} &middot; {formattedLocalDate}
            </span>
          </div>
        </div>

        {/* Structured Receipt Fields */}
        <dl className="px-5 sm:px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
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
            <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
              {formatKoboToNgn(entry.feeKobo)}
            </dd>
          </div>

          {party.totalDebitKobo !== null && (
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="font-semibold text-[#001B40] dark:text-white shrink-0">Total Debit</dt>
              <dd className="font-mono font-bold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(party.totalDebitKobo)}
              </dd>
            </div>
          )}

          <div className="py-3 flex items-center justify-between gap-4">
            <dt className="text-slate-500 dark:text-slate-400 shrink-0">Running Balance After</dt>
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
            <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {entry.postedAt}
            </dd>
          </div>
        </dl>

        {/* Compliance Footnote */}
        <div className="px-5 sm:px-6 py-3 bg-slate-50/70 dark:bg-[#081020]/60 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Generated from the immutable Beyond Financials double-entry NGN ledger. Keep your
          reference ID for reconciliation or support enquiries.
        </div>

        {/* Action Footer (Hidden when Printing) */}
        <div className="no-print px-5 sm:px-6 py-4 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pb-safe">
          <button
            type="button"
            onClick={handleCopySummary}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedField === 'summary' ? (
              <>
                <ClipboardCheck className="w-4 h-4 text-emerald-600" />
                <span>Receipt Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
