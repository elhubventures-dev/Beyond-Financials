/**
 * Beyond Financials - Guided Investment Redemption Modal (Phase 7)
 *
 * 2-step full-position redemption workflow backed by POST /api/investments/positions/:positionId/redeem:
 *   1. Review & Authorize (exact integer-kobo payout breakdown, early-exit fee confirmation if unmatured & locked, explicit authorization, single-use Idempotency-Key)
 *   2. Status Outcome (distinct SUCCESS / FAILED / UNCERTAIN states; zero automatic retries on UNCERTAIN)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../../utils/apiSession';
import { formatKoboToNgn } from '../../../types/ledger';
import { InvestmentPosition, formatBpsPercent } from '../../../types/investments';
import {
  CAPITAL_MARKETS_DISCLOSURES,
  CapitalMarketsMutationOutcome,
  RedemptionStep,
  buildCapitalMarketsIdempotencyKey,
  computeRedemptionBreakdown,
  formatCapitalMarketsDate,
  normalizeCapitalMarketsOutcome,
} from '../../../utils/capitalMarketsViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { ReceiptImageActions } from '../ReceiptImageActions';
import { buildInvestmentReceiptPayload } from '../../../utils/receiptImageGenerator';
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';

export interface InvestmentRedemptionModalProps {
  position: InvestmentPosition | null;
  isOpen: boolean;
  redemptionsEnabled?: boolean;
  redemptionNotice?: string;
  onClose: () => void;
  onRedeemed: (updatedPosition: InvestmentPosition) => void;
  onRefreshPortfolio: () => void;
}

export const InvestmentRedemptionModal: React.FC<InvestmentRedemptionModalProps> = ({
  position,
  isOpen,
  redemptionsEnabled = false,
  redemptionNotice,
  onClose,
  onRedeemed,
  onRefreshPortfolio,
}) => {
  const [step, setStep] = useState<RedemptionStep>('review');
  const [confirmChecked, setConfirmChecked] = useState<boolean>(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    buildCapitalMarketsIdempotencyKey('inv_red')
  );
  const [outcomeStatus, setOutcomeStatus] = useState<CapitalMarketsMutationOutcome>('IDLE');
  const [outcomeMessage, setOutcomeMessage] = useState<string | null>(null);
  const [isRedemptionBlockedOutcome, setIsRedemptionBlockedOutcome] = useState<boolean>(false);
  const [redeemedPosition, setRedeemedPosition] = useState<InvestmentPosition | null>(null);
  const [wasIdempotentReplay, setWasIdempotentReplay] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !position) return;
    setStep('review');
    setConfirmChecked(false);
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setIsRedemptionBlockedOutcome(false);
    setRedeemedPosition(null);
    setWasIdempotentReplay(false);
    setIdempotencyKey(buildCapitalMarketsIdempotencyKey('inv_red'));
  }, [isOpen, position]);

  const breakdown = useMemo(
    () => (position ? computeRedemptionBreakdown(position) : null),
    [position]
  );

  if (!position || !breakdown) return null;

  const handleConfirmRedemption = async () => {
    if (!redemptionsEnabled || !confirmChecked || outcomeStatus === 'PROCESSING') return;

    setOutcomeStatus('PROCESSING');
    setOutcomeMessage(null);
    setIsRedemptionBlockedOutcome(false);
    setWasIdempotentReplay(false);

    try {
      const res = await apiFetch(
        `/api/investments/positions/${encodeURIComponent(position.id)}/redeem`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify({
            confirmEarlyExit: breakdown.isUnmaturedLocked,
          }),
        }
      );

      let payload: any = null;
      try {
        payload = await res.json();
      } catch {
        setOutcomeStatus('UNCERTAIN');
        setOutcomeMessage(
          'Your redemption response could not be read cleanly. Refresh your positions and NGN wallet balance before attempting another action.'
        );
        setStep('outcome');
        return;
      }

      const normalized = normalizeCapitalMarketsOutcome({
        httpOk: res.ok,
        payloadSuccess: Boolean(payload?.success && payload?.data?.position),
      });

      if (normalized === 'SUCCESS') {
        const updated = payload.data.position as InvestmentPosition;
        setRedeemedPosition(updated);
        setWasIdempotentReplay(Boolean(payload.data.idempotentReplay));
        setOutcomeStatus('SUCCESS');
        setOutcomeMessage(
          payload.message ||
            `${updated.instrumentName} redeemed to your NGN wallet.`
        );
        setStep('outcome');
        onRedeemed(updated);
      } else {
        setOutcomeStatus('FAILED');
        setIsRedemptionBlockedOutcome(
          res.status === 503 || payload?.error?.code === 'INVESTMENT_REDEMPTION_UNAVAILABLE'
        );
        setOutcomeMessage(payload?.message || 'Unable to redeem this investment position.');
        setStep('outcome');
      }
    } catch {
      setOutcomeStatus('UNCERTAIN');
      setOutcomeMessage(
        'The connection dropped before redemption confirmation was received. Refresh your positions and wallet balance to check whether the redemption settled.'
      );
      setStep('outcome');
    }
  };

  const handleRetry = () => {
    setOutcomeStatus('IDLE');
    setOutcomeMessage(null);
    setConfirmChecked(false);
    setIdempotencyKey(buildCapitalMarketsIdempotencyKey('inv_red'));
    setStep('review');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={outcomeStatus === 'PROCESSING' ? () => {} : onClose}
      title="Redeem Investment Position"
      subtitle={`${position.instrumentName} · ${position.reference}`}
      maxWidth="md"
    >
      {!redemptionsEnabled && (
        <div className="space-y-4">
          <AlertBanner variant="warning" title="Self-Service Redemption Unavailable">
            {redemptionNotice || CAPITAL_MARKETS_DISCLOSURES.redemptionPolicyNotice}
          </AlertBanner>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              Close
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled
              leftIcon={<Lock className="w-4 h-4" />}
            >
              Redemption Unavailable
            </Button>
          </div>
        </div>
      )}

      {redemptionsEnabled && step === 'review' && (
        <div className="space-y-4">
          <dl className="rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-slate-500 dark:text-slate-400">Recorded Principal (Internal)</dt>
              <dd className="font-mono tabular-nums font-bold text-[#001B40] dark:text-white">
                {formatKoboToNgn(position.principalKobo)}
              </dd>
            </div>

            {breakdown.remainingMaturityYieldKobo > 0 && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Maturity Yield Credit</dt>
                <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  +{formatKoboToNgn(breakdown.remainingMaturityYieldKobo)}
                </dd>
              </div>
            )}

            {breakdown.earlyExitFeeKobo > 0 && (
              <div className="flex items-center justify-between gap-2 text-rose-700 dark:text-rose-400">
                <dt>Early Liquidation Fee ({formatBpsPercent(position.earlyExitFeeBps)})</dt>
                <dd className="font-mono tabular-nums font-bold">
                  -{formatKoboToNgn(breakdown.earlyExitFeeKobo)}
                </dd>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-800 text-sm">
              <dt className="font-bold text-[#001B40] dark:text-white">Net Credit to NGN Wallet</dt>
              <dd className="font-mono tabular-nums font-extrabold text-[#0046AD] dark:text-blue-400">
                {formatKoboToNgn(breakdown.netPayoutKobo)}
              </dd>
            </div>
          </dl>

          {breakdown.isUnmaturedLocked ? (
            <AlertBanner variant="warning" title="Early Liquidation Fee Applies">
              This fixed-tenor position matures on {formatCapitalMarketsDate(position.maturityDate)}.
              Redeeming early deducts a {formatBpsPercent(position.earlyExitFeeBps)} liquidation fee (
              {formatKoboToNgn(breakdown.earlyExitFeeKobo)}) and forfeits unaccrued maturity yield.
            </AlertBanner>
          ) : (
            <AlertBanner variant="info" title="Full Position Settlement">
              {CAPITAL_MARKETS_DISCLOSURES.redemptionPolicyNotice}
            </AlertBanner>
          )}

          <label
            htmlFor="redeem-confirm-checkbox"
            className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0C172B] p-3.5 cursor-pointer"
          >
            <input
              id="redeem-confirm-checkbox"
              type="checkbox"
              checked={confirmChecked}
              onChange={(e) => setConfirmChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0046AD] focus:ring-[#0046AD] cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {breakdown.isUnmaturedLocked
                ? `I confirm full early liquidation of ${position.reference} before maturity (${formatCapitalMarketsDate(
                    position.maturityDate
                  )}) and accept the ${formatBpsPercent(
                    position.earlyExitFeeBps
                  )} early-exit fee (${formatKoboToNgn(breakdown.earlyExitFeeKobo)}).`
                : `I authorize full redemption of position ${position.reference} and settlement of ${formatKoboToNgn(
                    breakdown.netPayoutKobo
                  )} back to my NGN wallet.`}
            </span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={outcomeStatus === 'PROCESSING'}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant={breakdown.isUnmaturedLocked ? 'danger' : 'primary'}
              className="min-h-[44px]"
              disabled={!confirmChecked || outcomeStatus === 'PROCESSING'}
              isLoading={outcomeStatus === 'PROCESSING'}
              onClick={handleConfirmRedemption}
              leftIcon={<ArrowDownLeft className="w-4 h-4" />}
            >
              Confirm Redemption
            </Button>
          </div>
        </div>
      )}

      {redemptionsEnabled && step === 'outcome' && (
        <div className="space-y-4">
          {outcomeStatus === 'SUCCESS' && redeemedPosition && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2
                  className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                      Redemption Settled
                    </h3>
                    <Badge variant="slate" size="sm">
                      Redeemed
                    </Badge>
                    {wasIdempotentReplay && (
                      <Badge variant="blue" size="sm">
                        Duplicate-Safe Replay
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>

              <dl className="space-y-1.5 pt-2.5 border-t border-emerald-200/70 dark:border-emerald-900/50 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-600 dark:text-slate-400">Net Credited to Wallet</dt>
                  <dd className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                    {formatKoboToNgn(redeemedPosition.netPayoutKobo ?? redeemedPosition.principalKobo)}
                  </dd>
                </div>
                {redeemedPosition.earlyExitFeeKobo > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">Early Exit Fee Deducted</dt>
                    <dd className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      {formatKoboToNgn(redeemedPosition.earlyExitFeeKobo)}
                    </dd>
                  </div>
                )}
                {redeemedPosition.redemptionTransactionId && (
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-slate-600 dark:text-slate-400">Ledger Reference</dt>
                    <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[200px]">
                      {redeemedPosition.redemptionTransactionId}
                    </dd>
                  </div>
                )}
              </dl>

              <div className="pt-2">
                <ReceiptImageActions
                  payload={buildInvestmentReceiptPayload({
                    mode: 'redemption',
                    instrumentName: redeemedPosition.instrumentName,
                    positionReference: redeemedPosition.reference,
                    amountKobo: redeemedPosition.netPayoutKobo ?? redeemedPosition.principalKobo,
                    feeKobo: redeemedPosition.earlyExitFeeKobo,
                    ledgerTransactionId:
                      redeemedPosition.redemptionTransactionId || redeemedPosition.reference,
                    timestampIso: redeemedPosition.redeemedAt || undefined,
                  })}
                  layout="grid"
                  shareLabel="Share Receipt Image"
                  downloadLabel="Download Image"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
                  Done
                </Button>
              </div>
            </div>
          )}

          {outcomeStatus === 'FAILED' && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-rose-950 dark:text-rose-100">
                    Redemption Failed
                  </h3>
                  <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
                  Close
                </Button>
                {!isRedemptionBlockedOutcome && (
                  <Button
                    type="button"
                    variant="primary"
                    className="min-h-[44px]"
                    onClick={handleRetry}
                    leftIcon={<RotateCcw className="w-4 h-4" />}
                  >
                    Try Again
                  </Button>
                )}
              </div>
            </div>
          )}

          {outcomeStatus === 'UNCERTAIN' && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <Clock
                  className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-amber-950 dark:text-amber-100">
                    Redemption Status Unconfirmed
                  </h3>
                  <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    {outcomeMessage}
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="primary"
                  className="min-h-[44px]"
                  onClick={() => {
                    onRefreshPortfolio();
                    onClose();
                  }}
                  leftIcon={<RefreshCw className="w-4 h-4" />}
                >
                  Refresh &amp; Verify
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
