/**
 * Beyond Financials - Institutional Utility Bill Ledger Receipt Modal
 *
 * Renders an official, print- and image-ready double-entry ledger receipt for a utility bill
 * payment returned by `/api/bills/overview`, `/api/bills/pay`, or `/api/bills/:id/receipt`.
 *
 * Honesty & Safety Controls:
 * - Masks customer identifiers by default with an explicit toggle to reveal full digits.
 * - Clearly labels electricity tokens as simulated internal references (not live DISCO tokens).
 * - Displays refund details transparently when status === 'REFUNDED'.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  Info,
  Printer,
  RotateCcw,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { BrandLogo } from '../../ui/BrandLogo';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { formatKoboToNgn } from '../../../types/ledger';
import { BillPaymentRecord, formatBillCategoryLabel } from '../../../types/bills';
import {
  BILL_FULFILLMENT_DISCLOSURE,
  formatBillTimestamp,
  maskCustomerIdentifier,
} from '../../../utils/billsViewModel';
import { buildBillReceiptPayload } from '../../../utils/receiptImageGenerator';

export interface BillReceiptModalProps {
  bill: BillPaymentRecord | null;
  isOpen: boolean;
  isRefreshingReceipt?: boolean;
  onClose: () => void;
}

export const BillReceiptModal: React.FC<BillReceiptModalProps> = ({
  bill,
  isOpen,
  isRefreshingReceipt = false,
  onClose,
}) => {
  const [copiedField, setCopiedField] = useState<'ref' | 'txId' | 'token' | 'summary' | null>(null);
  const [showFullIdentifier, setShowFullIdentifier] = useState(false);

  useEffect(() => {
    setShowFullIdentifier(false);
    setCopiedField(null);
  }, [bill?.id, isOpen]);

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
    if (!bill) return null;
    return buildBillReceiptPayload({ bill, showFullIdentifier });
  }, [bill, showFullIdentifier]);

  if (!isOpen || !bill || !imagePayload) return null;

  const isRefunded = bill.status === 'REFUNDED';
  const displayedIdentifier = showFullIdentifier
    ? bill.customerIdentifier
    : maskCustomerIdentifier(bill.customerIdentifier, bill.category);

  const handleCopy = async (text: string, field: 'ref' | 'txId' | 'token' | 'summary') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard may be restricted inside sandboxed iframe
    }
  };

  const handleCopySummary = () => {
    const lines = [
      'BEYOND FINANCIALS — UTILITY BILL LEDGER RECEIPT',
      `Status: ${isRefunded ? 'REFUNDED' : 'COMPLETED (INTERNAL LEDGER SIMULATION)'}`,
      `Provider: ${bill.billerName} (${formatBillCategoryLabel(bill.category)})`,
      bill.planName ? `Plan / Bouquet: ${bill.planName}` : null,
      `Customer Identifier (Masked): ${maskCustomerIdentifier(bill.customerIdentifier, bill.category)}`,
      `Principal Amount: ${formatKoboToNgn(bill.amountKobo)}`,
      `Convenience Fee: ${formatKoboToNgn(bill.feeKobo)}`,
      `Total Wallet Debit: ${formatKoboToNgn(bill.totalDebitKobo)}`,
      bill.fulfillmentToken
        ? `${BILL_FULFILLMENT_DISCLOSURE.electricityTokenLabel}: ${bill.fulfillmentToken}`
        : null,
      bill.unitsDescription ? `Indicative Units: ${bill.unitsDescription}` : null,
      `Reference: ${bill.reference}`,
      `Ledger Transaction ID: ${bill.ledgerTransactionId}`,
      isRefunded && bill.refundReason ? `Refund Reason: ${bill.refundReason}` : null,
      isRefunded && bill.refundTransactionId
        ? `Refund Ledger ID: ${bill.refundTransactionId}`
        : null,
      `Timestamp (UTC): ${bill.createdAt}`,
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
      aria-label="Utility bill receipt"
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
                Utility Bill Double-Entry Ledger Receipt
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close bill receipt"
            className="no-print min-h-[44px] min-w-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hero Amount & Status */}
        <div className="px-6 py-6 text-center bg-slate-50/90 dark:bg-[#081020]/80">
          <div className="flex flex-col items-center gap-2">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border ${
                isRefunded
                  ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {isRefunded ? (
                <RotateCcw className="w-5 h-5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] flex flex-wrap items-center justify-center gap-1.5">
              <span
                className={
                  isRefunded
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-700 dark:text-emerald-400'
                }
              >
                {isRefunded ? 'Refunded to Wallet' : 'Ledger Settled'}
              </span>
              <span className="text-slate-400" aria-hidden="true">
                &middot;
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {BILL_FULFILLMENT_DISCLOSURE.badgeLabel}
              </span>
            </div>
          </div>

          <div
            className={`mt-2 text-3xl sm:text-[34px] font-black font-mono tabular-nums tracking-tight ${
              isRefunded
                ? 'text-amber-700 dark:text-amber-400 line-through decoration-amber-500/60'
                : 'text-[#001B40] dark:text-white'
            }`}
          >
            -{formatKoboToNgn(bill.totalDebitKobo)}
          </div>

          <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-semibold text-[#001B40] dark:text-slate-200">
              {bill.billerName}
            </span>{' '}
            &middot; {formatBillTimestamp(bill.createdAt)}
          </div>

          {isRefreshingReceipt && (
            <div className="mt-2 text-[11px] text-[#0046AD] dark:text-blue-400 font-medium">
              Verifying latest ledger record…
            </div>
          )}
        </div>

        {/* Perforated Receipt Divider */}
        <div className="relative flex items-center bg-white dark:bg-[#0C172B]" aria-hidden="true">
          <div className="w-3.5 h-7 rounded-r-full bg-slate-950/20 dark:bg-slate-950/70 -ml-px shrink-0" />
          <div className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700 mx-2" />
          <div className="w-3.5 h-7 rounded-l-full bg-slate-950/20 dark:bg-slate-950/70 -mr-px shrink-0" />
        </div>

        {/* Simulated Electricity Token Highlight (strictly disclosed as simulated internal reference) */}
        {bill.fulfillmentToken && (
          <div className="mx-5 sm:mx-6 mt-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span>{BILL_FULFILLMENT_DISCLOSURE.electricityTokenLabel}</span>
                </div>
                <div className="mt-1.5 font-mono text-lg font-extrabold tracking-widest text-[#001B40] dark:text-white break-all">
                  {bill.fulfillmentToken}
                </div>
                {bill.unitsDescription && (
                  <div className="mt-1 text-xs text-amber-900/80 dark:text-amber-200/80">
                    {bill.unitsDescription}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleCopy(bill.fulfillmentToken!, 'token')}
                className="no-print min-h-[44px] px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-[#0C172B] hover:bg-amber-100/70 dark:hover:bg-amber-900/30 text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                {copiedField === 'token' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-amber-900/80 dark:text-amber-200/75 leading-relaxed">
              {BILL_FULFILLMENT_DISCLOSURE.electricityTokenFootnote}
            </p>
          </div>
        )}

        {/* Refund Notice Banner when Refunded */}
        {isRefunded && (
          <div className="mx-5 sm:mx-6 mt-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 p-3.5 flex items-start gap-2.5 text-xs">
            <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                Full Principal + Fee Refunded ({formatKoboToNgn(bill.totalDebitKobo)})
              </div>
              {bill.refundReason && (
                <p className="mt-0.5 text-amber-800 dark:text-amber-300/90 break-words">
                  Reason: {bill.refundReason}
                </p>
              )}
              {bill.refundedAt && (
                <p className="mt-0.5 text-[11px] text-amber-800/80 dark:text-amber-300/75">
                  Refunded on {formatBillTimestamp(bill.refundedAt)}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Structured Receipt Fields */}
        <div className="px-5 sm:px-6 pt-3 pb-3">
          <div className="pb-2 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
              Bill Payment Details
            </span>
            <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 truncate">
              {bill.reference}
            </span>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Reference</dt>
              <dd className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono font-bold text-[#001B40] dark:text-white truncate">
                  {bill.reference}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(bill.reference, 'ref')}
                  aria-label="Copy bill reference"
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
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Category</dt>
              <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                {formatBillCategoryLabel(bill.category)}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Provider</dt>
              <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                {bill.billerName}
              </dd>
            </div>

            {bill.planName && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">Plan / Bouquet</dt>
                <dd className="font-semibold text-[#001B40] dark:text-white text-right">
                  {bill.planName}
                </dd>
              </div>
            )}

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                Customer Identifier
                <span className="block text-[10px] text-slate-400 dark:text-slate-500">
                  Customer-provided
                </span>
              </dt>
              <dd className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono font-semibold text-[#001B40] dark:text-white">
                  {displayedIdentifier}
                </span>
                <button
                  type="button"
                  onClick={() => setShowFullIdentifier((prev) => !prev)}
                  aria-label={
                    showFullIdentifier ? 'Mask customer identifier' : 'Reveal full customer identifier'
                  }
                  className="no-print min-h-[36px] min-w-[36px] -mr-2 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0"
                >
                  {showFullIdentifier ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </dd>
            </div>

            {bill.customerLabel && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">Saved Nickname</dt>
                <dd className="font-semibold text-[#001B40] dark:text-white text-right truncate">
                  {bill.customerLabel}
                </dd>
              </div>
            )}

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Bill Principal</dt>
              <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(bill.amountKobo)}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Convenience Fee</dt>
              <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(bill.feeKobo)}
              </dd>
            </div>

            <div className="py-3 px-3 -mx-3 rounded-xl bg-slate-50 dark:bg-[#081020] flex items-center justify-between gap-4">
              <dt className="font-bold text-[#001B40] dark:text-white shrink-0">
                Total Wallet Debit
              </dt>
              <dd className="font-mono font-extrabold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(bill.totalDebitKobo)}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Ledger Journal ID</dt>
              <dd className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {bill.ledgerTransactionId}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(bill.ledgerTransactionId, 'txId')}
                  aria-label="Copy ledger journal ID"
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

            {bill.refundTransactionId && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">Refund Journal ID</dt>
                <dd className="font-mono text-[11px] text-amber-700 dark:text-amber-300 truncate">
                  {bill.refundTransactionId}
                </dd>
              </div>
            )}

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">UTC Timestamp</dt>
              <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 text-right tabular-nums">
                {bill.createdAt}
              </dd>
            </div>
          </dl>
        </div>

        {/* Honest Fulfillment & Ledger Footnote */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/90 dark:bg-[#081020]/70 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed min-w-0">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <div>
              <p>{BILL_FULFILLMENT_DISCLOSURE.receiptFootnote}</p>
              <p className="mt-1 font-semibold text-[#0046AD] dark:text-blue-400">
                support@beyondfinancials.ng &middot; beyondfinancials.ng
              </p>
            </div>
          </div>
          <div className="hidden sm:flex flex-col items-center justify-center px-3 py-2 rounded-lg border border-[#0046AD]/30 dark:border-blue-500/40 bg-blue-50/60 dark:bg-blue-950/30 text-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400 mb-0.5" aria-hidden="true" />
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#001B40] dark:text-blue-200 whitespace-nowrap">
              {isRefunded ? 'Refunded Record' : 'Verified Ledger'}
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
