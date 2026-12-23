/**
 * Beyond Financials - Investment Position Detail Modal (Phase 7)
 *
 * Displays complete, authoritative position details, tenor progress,
 * realized yield vs. indicative maturity estimate, ledger transaction IDs,
 * and position-level event timeline loaded from GET /api/investments/positions/:positionId.
 */

import React from 'react';
import { formatKoboToNgn } from '../../../types/ledger';
import {
  InvestmentEventRecord,
  InvestmentPosition,
  formatAssetClassLabel,
  formatBpsPercent,
  formatRiskRatingLabel,
} from '../../../types/investments';
import {
  CAPITAL_MARKETS_DISCLOSURES,
  computeRedemptionBreakdown,
  formatCapitalMarketsDate,
  formatCapitalMarketsDateTime,
  formatEventTypeLabel,
  formatTenorLabel,
  getPositionMaturityProgressPercent,
} from '../../../utils/capitalMarketsViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { CircularProgress } from '../../ui/CircularProgress';
import { Modal } from '../../ui/Modal';
import { ArrowDownLeft, Calendar, Lock, ReceiptText } from 'lucide-react';

export interface InvestmentPositionDetailModalProps {
  position: InvestmentPosition | null;
  events: InvestmentEventRecord[];
  isOpen: boolean;
  isLoadingEvents?: boolean;
  redemptionsEnabled?: boolean;
  redemptionNotice?: string;
  onClose: () => void;
  onStartRedemption: (position: InvestmentPosition) => void;
}

function getEventBadgeVariant(eventType: InvestmentEventRecord['eventType']): BadgeVariant {
  switch (eventType) {
    case 'YIELD_DISTRIBUTION':
      return 'emerald';
    case 'REDEMPTION':
      return 'blue';
    case 'SUBSCRIPTION':
    default:
      return 'slate';
  }
}

export const InvestmentPositionDetailModal: React.FC<InvestmentPositionDetailModalProps> = ({
  position,
  events,
  isOpen,
  isLoadingEvents = false,
  redemptionsEnabled = false,
  redemptionNotice,
  onClose,
  onStartRedemption,
}) => {
  if (!position) return null;

  const progressPct = getPositionMaturityProgressPercent(position);
  const redemption = computeRedemptionBreakdown(position);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${position.instrumentName} · ${position.reference}`}
      subtitle={`${formatAssetClassLabel(position.assetClass)} · ${formatBpsPercent(
        position.indicativeApyBps
      )} p.a. indicative · ${formatTenorLabel(position.tenorDays)}`}
      maxWidth="xl"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2.5 w-full">
          {position.status === 'ACTIVE' &&
            (redemptionsEnabled ? (
              <Button
                type="button"
                variant="primary"
                className="min-h-[44px]"
                onClick={() => onStartRedemption(position)}
                leftIcon={<ArrowDownLeft className="w-4 h-4" />}
              >
                Redeem Position
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                disabled
                leftIcon={<Lock className="w-4 h-4" />}
              >
                Redemption Unavailable
              </Button>
            ))}
          <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Top Summary Band */}
        <div className="rounded-2xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={position.status === 'ACTIVE' ? 'emerald' : 'slate'}>
                {position.status === 'ACTIVE' ? 'Active (Internal Ledger)' : 'Redeemed'}
              </Badge>
              <Badge variant="amber" size="sm">
                Internal Ledger Record
              </Badge>
              <Badge variant="blue" size="sm">
                {formatRiskRatingLabel(position.riskRating)}
              </Badge>
              {position.status === 'ACTIVE' && redemption.isMatured && redemptionsEnabled && (
                <Badge variant="amber" size="sm">
                  Matured · Ready to Redeem
                </Badge>
              )}
              {isLoadingEvents && (
                <span className="text-xs text-slate-500 dark:text-slate-400">Syncing…</span>
              )}
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {position.status === 'ACTIVE'
                  ? 'Recorded Principal (Internal Ledger — Not External Custody)'
                  : 'Original Recorded Principal (Internal Ledger)'}
              </p>
              <p className="text-2xl font-extrabold font-mono tabular-nums text-[#001B40] dark:text-white mt-0.5">
                {formatKoboToNgn(position.principalKobo)}
              </p>
            </div>
          </div>

          {progressPct !== null && (
            <div className="flex items-center gap-3.5 shrink-0">
              <CircularProgress
                value={progressPct}
                size={64}
                strokeWidth={5}
                tone={position.status === 'REDEEMED' || redemption.isMatured ? 'emerald' : 'royal'}
                ariaLabel={`Tenor elapsed ${progressPct}%`}
              />
              <div className="text-xs space-y-0.5">
                <p className="font-bold text-[#001B40] dark:text-white">
                  {position.status === 'REDEEMED'
                    ? 'Settled to Wallet'
                    : redemption.isMatured
                      ? 'Tenor Completed'
                      : `${redemption.daysToMaturity ?? 0} days remaining`}
                </p>
                <p className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <Calendar className="w-3 h-3" aria-hidden="true" />
                  <span>{formatCapitalMarketsDate(position.maturityDate)}</span>
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Authoritative Position Figures */}
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
            Position Accounting &amp; Terms
          </h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Realized Yield Paid</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {formatKoboToNgn(position.realizedYieldKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Indicative Maturity Yield (Est.)</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-[#0046AD] dark:text-blue-400">
                {formatKoboToNgn(position.expectedMaturityYieldKobo)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Early Exit Fee Rule</dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                {position.earlyExitFeeBps === 0
                  ? '0.00% (Penalty-free)'
                  : formatBpsPercent(position.earlyExitFeeBps)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Subscribed On</dt>
              <dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">
                {formatCapitalMarketsDateTime(position.createdAt)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">Maturity Date</dt>
              <dd className="mt-1 font-semibold text-slate-800 dark:text-slate-200">
                {formatCapitalMarketsDate(position.maturityDate)}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3">
              <dt className="text-slate-500 dark:text-slate-400">
                {position.status === 'REDEEMED' ? 'Net Redemption Payout' : 'Current Est. Exit Payout'}
              </dt>
              <dd className="mt-1 font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                {position.status === 'REDEEMED' && position.netPayoutKobo !== null
                  ? formatKoboToNgn(position.netPayoutKobo)
                  : formatKoboToNgn(redemption.netPayoutKobo)}
              </dd>
            </div>
          </dl>

          <div className="mt-3 rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 text-xs space-y-1.5">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Subscription Ledger ID: </span>
              <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                {position.subscriptionTransactionId}
              </span>
            </div>
            {position.redemptionTransactionId && (
              <div>
                <span className="text-slate-500 dark:text-slate-400">Redemption Ledger ID: </span>
                <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                  {position.redemptionTransactionId}
                </span>
              </div>
            )}
            <div>
              <span className="text-slate-500 dark:text-slate-400">Risk Disclosure Accepted: </span>
              <span className="text-slate-800 dark:text-slate-200">
                {formatCapitalMarketsDateTime(position.riskDisclosureAcceptedAt)}
              </span>
            </div>
          </div>
        </div>

        {!redemptionsEnabled && position.status === 'ACTIVE' ? (
          <AlertBanner variant="warning" title="Self-Service Redemption Unavailable">
            {redemptionNotice || CAPITAL_MARKETS_DISCLOSURES.redemptionPolicyNotice}
          </AlertBanner>
        ) : (
          <AlertBanner variant="info" title="Redemption & Valuation Policy">
            {CAPITAL_MARKETS_DISCLOSURES.redemptionPolicyNotice}
          </AlertBanner>
        )}

        {/* Position Ledger Events */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Position Ledger Events ({events.length})
          </h3>
          {events.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4">
              {isLoadingEvents ? 'Loading ledger events…' : 'No ledger events recorded for this position.'}
            </p>
          ) : (
            <div className="space-y-2">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ReceiptText
                      className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={getEventBadgeVariant(ev.eventType)} size="sm">
                          {formatEventTypeLabel(ev.eventType)}
                        </Badge>
                        <span className="text-slate-500 dark:text-slate-400">
                          {formatCapitalMarketsDateTime(ev.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-300 leading-snug">{ev.notes}</p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">
                        Ledger Ref: {ev.ledgerTransactionId}
                      </p>
                    </div>
                  </div>
                  <div className="sm:text-right font-mono tabular-nums shrink-0">
                    <p className="font-bold text-[#001B40] dark:text-white">
                      {formatKoboToNgn(ev.amountKobo)}
                    </p>
                    {ev.feeKobo > 0 && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-400">
                        Fee: {formatKoboToNgn(ev.feeKobo)}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
