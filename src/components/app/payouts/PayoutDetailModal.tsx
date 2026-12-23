/**
 * Beyond Financials - Institutional External Bank Payout Detail, Acknowledgement & Settlement Receipt Modal
 *
 * Strictly differentiates authoritative backend statuses:
 * - PENDING_REVIEW -> Payout Request Acknowledgement (explicitly NOT a bank settlement receipt)
 * - SETTLED        -> Official External Bank Settlement Receipt (printable & shareable as single-page PNG)
 * - REJECTED       -> Payout Rejection & Refund Notice (with full refunded amount and Treasury reason)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Printer,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../../ui/BrandLogo';
import { AlertBanner } from '../../ui/AlertBanner';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { formatKoboToNgn } from '../../../types/ledger';
import { PayoutRequest } from '../../../types/savingsPayments';
import { getPayoutStatusMeta } from '../../../utils/payoutViewModel';
import { formatWalletAccountDisplay } from '../../../utils/walletTransferViewModel';
import { buildPayoutReceiptPayload } from '../../../utils/receiptImageGenerator';

export interface PayoutDetailModalProps {
  payout: PayoutRequest | null;
  accountHolderName: string;
  isOpen: boolean;
  onClose: () => void;
}

export const PayoutDetailModal: React.FC<PayoutDetailModalProps> = ({
  payout,
  accountHolderName,
  isOpen,
  onClose,
}) => {
  const [copiedField, setCopiedField] = useState<'ref' | 'extRef' | 'summary' | null>(null);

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
    if (!payout) return null;
    return buildPayoutReceiptPayload({ payout, accountHolderName });
  }, [payout, accountHolderName]);

  if (!isOpen || !payout || !imagePayload) return null;

  const statusMeta = getPayoutStatusMeta(payout.status);
  const totalDebitKobo = payout.amountKobo + payout.feeKobo;
  const isSettled = payout.status === 'SETTLED';
  const isRejected = payout.status === 'REJECTED';
  const isPending = payout.status === 'PENDING_REVIEW';

  const handleCopy = async (text: string, field: 'ref' | 'extRef' | 'summary') => {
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
      `BEYOND FINANCIALS — ${statusMeta.documentTitle.toUpperCase()}`,
      `Status: ${statusMeta.label}`,
      `Request Reference: ${payout.reference}`,
      payout.externalReference ? `Bank / Settlement Reference: ${payout.externalReference}` : null,
      `Source Wallet: ${accountHolderName} (#${payout.walletAccountNumber})`,
      `Destination Bank: ${payout.bankName} (${payout.bankCode})`,
      `Destination Account: ${payout.destinationAccountNumber}`,
      `Recipient Name: ${payout.destinationAccountName}${isPending ? ' (Customer-entered)' : ''}`,
      `Principal Amount: ${formatKoboToNgn(payout.amountKobo)}`,
      `Settlement Fee: ${formatKoboToNgn(payout.feeKobo)}`,
      isRejected
        ? `Total Refunded to Wallet: ${formatKoboToNgn(totalDebitKobo)}`
        : `Total Wallet Debit: ${formatKoboToNgn(totalDebitKobo)}`,
      `Narration: ${payout.narration}`,
      payout.rejectionReason ? `Treasury Rejection Reason: ${payout.rejectionReason}` : null,
      `Submitted At: ${payout.createdAt}`,
      payout.reviewedAt
        ? `${isSettled ? 'Settled At' : 'Reviewed At'}: ${payout.reviewedAt}`
        : null,
    ].filter(Boolean);

    handleCopy(lines.join('\n'), 'summary');
  };

  const handlePrint = () => {
    if (!isSettled) return;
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
      aria-label={statusMeta.documentTitle}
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
                {statusMeta.documentTitle}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close payout details"
            className="no-print min-h-[44px] min-w-[44px] -mr-2 rounded-xl inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBBF24]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status & Amount Hero */}
        <div className="px-6 py-6 text-center bg-slate-50/90 dark:bg-[#081020]/80 space-y-2">
          <div className="flex flex-col items-center gap-2">
            <div
              className={`w-11 h-11 rounded-full flex items-center justify-center border ${
                isSettled
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400'
                  : isRejected
                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                    : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400'
              }`}
            >
              {isSettled ? (
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
              ) : isRejected ? (
                <RotateCcw className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Clock className="w-5 h-5" aria-hidden="true" />
              )}
            </div>
            <span
              className={`text-[11px] font-bold uppercase tracking-[0.12em] ${
                isSettled
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : isRejected
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {statusMeta.label}
            </span>
          </div>

          <div className="text-3xl sm:text-[34px] font-black font-mono tabular-nums tracking-tight text-[#001B40] dark:text-white">
            {formatKoboToNgn(payout.amountKobo)}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
            {statusMeta.description}
          </p>
        </div>

        {/* Perforated Receipt Divider */}
        <div className="relative flex items-center bg-white dark:bg-[#0C172B]" aria-hidden="true">
          <div className="w-3.5 h-7 rounded-r-full bg-slate-950/20 dark:bg-slate-950/70 -ml-px shrink-0" />
          <div className="flex-1 border-t border-dashed border-slate-300 dark:border-slate-700 mx-2" />
          <div className="w-3.5 h-7 rounded-l-full bg-slate-950/20 dark:bg-slate-950/70 -mr-px shrink-0" />
        </div>

        {/* Status-Specific Contextual Notice */}
        {(isPending || (isRejected && payout.rejectionReason)) && (
          <div className="px-5 sm:px-6 pt-3">
            {isPending && (
              <AlertBanner variant="warning" title="Request Acknowledgement — Not a Settlement Receipt">
                Your principal is held in suspense custody awaiting manual Treasury bank settlement.
                An official settlement receipt will appear once Treasury confirms disbursement with a
                bank reference.
              </AlertBanner>
            )}

            {isRejected && payout.rejectionReason && (
              <AlertBanner variant="error" title="Treasury Rejection Reason">
                {payout.rejectionReason}
              </AlertBanner>
            )}
          </div>
        )}

        {/* Structured Details */}
        <div className="px-5 sm:px-6 pt-2 pb-3">
          <div className="pb-2 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-slate-500 dark:text-slate-400">
              Payout Details
            </span>
            <span className="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 truncate">
              {payout.reference}
            </span>
          </div>

          <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Request Reference</dt>
              <dd className="flex items-center gap-1.5 min-w-0">
                <span className="font-mono font-bold text-[#001B40] dark:text-white truncate">
                  {payout.reference}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(payout.reference, 'ref')}
                  aria-label="Copy payout request reference"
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

            {isSettled && payout.externalReference && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                  Bank / NIP Settlement Ref
                </dt>
                <dd className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 truncate">
                    {payout.externalReference}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(payout.externalReference!, 'extRef')}
                    aria-label="Copy bank settlement reference"
                    className="no-print min-h-[36px] min-w-[36px] -mr-2 rounded-lg inline-flex items-center justify-center text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors cursor-pointer shrink-0"
                  >
                    {copiedField === 'extRef' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </dd>
              </div>
            )}

            <div className="py-3 flex items-start justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Source Wallet</dt>
              <dd className="text-right min-w-0">
                <div className="font-semibold text-[#001B40] dark:text-white truncate">
                  {accountHolderName}
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  NGN Wallet #{payout.walletAccountNumber}
                </div>
              </dd>
            </div>

            <div className="py-3 flex items-start justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Destination Bank</dt>
              <dd className="text-right min-w-0">
                <div className="font-semibold text-[#001B40] dark:text-white">
                  {payout.bankName} ({payout.bankCode})
                </div>
                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  NUBAN {formatWalletAccountDisplay(payout.destinationAccountNumber)}
                </div>
              </dd>
            </div>

            <div className="py-3 flex items-start justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Recipient Name</dt>
              <dd className="text-right min-w-0 space-y-1">
                <div className="font-semibold text-[#001B40] dark:text-white break-words">
                  {payout.destinationAccountName}
                </div>
                {isPending && (
                  <span className="inline-block text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                    Customer-entered (pending Treasury verification)
                  </span>
                )}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Principal Amount</dt>
              <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(payout.amountKobo)}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Settlement Fee</dt>
              <dd className="font-mono font-semibold text-[#001B40] dark:text-white tabular-nums">
                {formatKoboToNgn(payout.feeKobo)}
              </dd>
            </div>

            <div className="py-3 px-3 -mx-3 rounded-xl bg-slate-50 dark:bg-[#081020] flex items-center justify-between gap-4">
              <dt className="font-bold text-[#001B40] dark:text-white shrink-0">
                {isRejected ? 'Total Refunded to Wallet' : 'Total Wallet Debit'}
              </dt>
              <dd
                className={`font-mono font-extrabold tabular-nums ${
                  isRejected
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-[#001B40] dark:text-white'
                }`}
              >
                {isRejected ? '+' : ''}
                {formatKoboToNgn(totalDebitKobo)}
              </dd>
            </div>

            <div className="py-3 flex items-start justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Narration</dt>
              <dd className="font-medium text-[#001B40] dark:text-slate-200 text-right break-words">
                {payout.narration}
              </dd>
            </div>

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Hold Ledger ID</dt>
              <dd className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {payout.holdTransactionId}
              </dd>
            </div>

            {payout.settlementTransactionId && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                  {isRejected ? 'Refund Ledger ID' : 'Settlement Ledger ID'}
                </dt>
                <dd className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate">
                  {payout.settlementTransactionId}
                </dd>
              </div>
            )}

            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">Submitted</dt>
              <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {new Date(payout.createdAt).toLocaleString()}
              </dd>
            </div>

            {payout.reviewedAt && (
              <div className="py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">
                  {isSettled ? 'Confirmed Settled' : 'Reviewed'}
                </dt>
                <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {new Date(payout.reviewedAt).toLocaleString()}
                </dd>
              </div>
            )}
          </dl>
        </div>

        {/* Institutional Verification Footnote */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50/90 dark:bg-[#081020]/70 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed min-w-0">
            <p>
              {isSettled
                ? 'Confirmed external bank settlement backed by the Beyond Financials double-entry NGN ledger. Keep your settlement reference for bank reconciliation.'
                : isRejected
                  ? 'This request was declined during Treasury review. Both principal and settlement fee were credited back to your NGN wallet.'
                  : 'This acknowledgement confirms your payout request is queued in suspense custody. It is not proof of external bank disbursement.'}
            </p>
            <p className="mt-1 font-semibold text-[#0046AD] dark:text-blue-400">
              support@beyondfinancials.ng &middot; beyondfinancials.ng
            </p>
          </div>
          <div className="hidden sm:flex flex-col items-center justify-center px-3 py-2 rounded-lg border border-[#0046AD]/30 dark:border-blue-500/40 bg-blue-50/60 dark:bg-blue-950/30 text-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400 mb-0.5" aria-hidden="true" />
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#001B40] dark:text-blue-200 whitespace-nowrap">
              {isSettled ? 'Verified Settlement' : isRejected ? 'Refund Notice' : 'Acknowledgement'}
            </span>
          </div>
        </div>

        {/* Action Footer */}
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
                  <span>Details Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>

            {isSettled ? (
              <button
                type="button"
                onClick={handlePrint}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4 shrink-0" />
                <span>Print Settlement Receipt</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#001B40] hover:bg-[#06285A] dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
