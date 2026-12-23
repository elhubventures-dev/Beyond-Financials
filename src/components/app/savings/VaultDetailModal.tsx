/**
 * Beyond Financials - Savings Vault Detail Modal (Phase 4)
 *
 * Displays complete authoritative details for a selected vault:
 * - Name, product type, category, and lifecycle status
 * - Current principal balance, target progress, actual accrued interest (₦0.00 / 0.00% custody)
 * - Maturity schedule & countdown (for Time-Locked vaults)
 * - Status-gated management actions (Add Contribution, Withdraw, Close Empty Vault via ConfirmDialog)
 * - Per-vault recent ledger activity filtered from authoritative `recentVaultActivity`
 */

import React, { useMemo } from 'react';
import {
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Unlock,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { formatKoboToNgn } from '../../../types/ledger';
import { SavingsActivityItem, SavingsVault } from '../../../types/savingsPayments';
import { Modal } from '../../ui/Modal';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { AlertBanner } from '../../ui/AlertBanner';
import { EmptyState } from '../../ui/EmptyState';
import { CircularProgress } from '../../ui/CircularProgress';
import {
  classifyVaultLifecycle,
  getVaultRecentActivity,
} from '../../../utils/savingsViewModel';

export interface VaultDetailModalProps {
  vault: SavingsVault | null;
  recentActivity: SavingsActivityItem[];
  hasActiveWallet: boolean;
  isOpen: boolean;
  onClose: () => void;
  onContribute: (vault: SavingsVault) => void;
  onWithdraw: (vault: SavingsVault) => void;
  onRequestCloseVault: (vault: SavingsVault) => void;
}

export const VaultDetailModal: React.FC<VaultDetailModalProps> = ({
  vault,
  recentActivity,
  hasActiveWallet,
  isOpen,
  onClose,
  onContribute,
  onWithdraw,
  onRequestCloseVault,
}) => {
  const lifecycle = useMemo(
    () => (vault ? classifyVaultLifecycle(vault) : null),
    [vault]
  );

  const vaultActivity = useMemo(
    () => (vault ? getVaultRecentActivity(recentActivity, vault.id) : []),
    [recentActivity, vault]
  );

  if (!vault || !lifecycle) return null;

  const isActive = vault.status === 'ACTIVE';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={vault.name}
      subtitle={`${vault.category} · ${vault.vaultType === 'LOCKED' ? 'Time-Locked Vault' : 'Flexible Goal Vault'}`}
      maxWidth="lg"
    >
      <div className="space-y-6">
        {/* Status Hero Card */}
        <div className="rounded-2xl bg-gradient-to-br from-[#001B40] via-[#002863] to-[#0046AD] p-5 sm:p-6 text-white space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-200">
              {vault.vaultType === 'LOCKED' ? (
                <Lock className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
              ) : (
                <Unlock className="w-4 h-4 text-emerald-300" aria-hidden="true" />
              )}
              <span>
                {vault.vaultType === 'LOCKED' ? 'Time-Locked Savings' : 'Flexible Savings Goal'}
              </span>
            </div>
            <Badge variant={lifecycle.badgeVariant} size="sm" dot>
              {lifecycle.label}
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-200">
                Current Principal Balance (1:1 Custody)
              </div>
              <div className="mt-1 text-3xl sm:text-4xl font-black font-mono tabular-nums tracking-tight break-words">
                {formatKoboToNgn(vault.balanceKobo)}
              </div>
              {vault.targetKobo && vault.targetKobo > 0 && lifecycle.targetProgressPct !== null && (
                <div className="mt-1.5 text-xs text-blue-100/90 font-mono tabular-nums">
                  Goal: {formatKoboToNgn(vault.targetKobo)} &middot;{' '}
                  {vault.balanceKobo >= vault.targetKobo
                    ? 'Target reached'
                    : `${formatKoboToNgn(vault.targetKobo - vault.balanceKobo)} remaining`}
                </div>
              )}
            </div>

            {vault.targetKobo && vault.targetKobo > 0 && lifecycle.targetProgressPct !== null && (
              <CircularProgress
                value={lifecycle.targetProgressPct}
                size={68}
                strokeWidth={5.5}
                tone={lifecycle.targetProgressPct >= 100 ? 'emerald' : 'gold'}
                onDark
                ariaLabel={`${vault.name} savings target ${lifecycle.targetProgressPct}% complete`}
              />
            )}
          </div>

          {/* Authoritative Metrics Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-white/15 text-xs">
            <div>
              <div className="text-blue-200/80">Actual Accrued Interest</div>
              <div className="font-mono font-bold text-white mt-0.5">₦0.00</div>
            </div>
            <div>
              <div className="text-blue-200/80">Published Rate</div>
              <div className="font-mono font-bold text-white mt-0.5">0.00% (Custody)</div>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="text-blue-200/80">
                {vault.vaultType === 'LOCKED' ? 'Maturity Date' : 'Liquidity'}
              </div>
              <div className="font-semibold text-white mt-0.5">
                {vault.vaultType === 'LOCKED' && vault.lockUntil
                  ? new Date(vault.lockUntil).toLocaleDateString('en-NG', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })
                  : 'Instant Penalty-Free'}
              </div>
            </div>
          </div>
        </div>

        {/* Lifecycle & Maturity Alerts */}
        {isActive && lifecycle.isMatured && (
          <AlertBanner variant="success" title="Vault Matured — Penalty-Free Withdrawal Unlocked">
            This Time-Locked Vault has reached its maturity date. You may withdraw to your NGN
            wallet with ₦0.00 fee or keep your balance safely held in custody. Automated rollover is
            not currently enabled.
          </AlertBanner>
        )}

        {isActive && lifecycle.isUpcomingMaturity && vault.lockUntil && (
          <AlertBanner variant="warning" title={lifecycle.label}>
            Matures on{' '}
            <strong>
              {new Date(vault.lockUntil).toLocaleDateString('en-NG', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })}
            </strong>
            . Waiting until maturity avoids the {lifecycle.earlyBreakFeePctLabel} early-break fee.
          </AlertBanner>
        )}

        {!isActive && (
          <AlertBanner variant="info" title="Vault Closed">
            This savings vault was closed
            {vault.closedAt
              ? ` on ${new Date(vault.closedAt).toLocaleDateString('en-NG', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}`
              : ''}
            . Historical postings remain preserved in your immutable ledger statements.
          </AlertBanner>
        )}

        {/* Supported Actions (Strictly Gated by Actual Status) */}
        {isActive && (
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={!hasActiveWallet}
              onClick={() => onContribute(vault)}
              leftIcon={<ArrowDownToLine className="w-4 h-4" />}
            >
              Add Contribution
            </Button>

            <Button
              type="button"
              variant="outline"
              size="md"
              disabled={!hasActiveWallet || vault.balanceKobo <= 0}
              onClick={() => onWithdraw(vault)}
              leftIcon={<ArrowUpFromLine className="w-4 h-4" />}
            >
              {lifecycle.isLockedUnmatured
                ? `Withdraw (${lifecycle.earlyBreakFeePctLabel} Early Fee)`
                : 'Withdraw to Wallet'}
            </Button>

            {vault.balanceKobo === 0 && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => onRequestCloseVault(vault)}
                leftIcon={<Archive className="w-4 h-4" />}
                className="text-rose-600 hover:text-rose-700 dark:text-rose-400"
              >
                Close Empty Vault
              </Button>
            )}
          </div>
        )}

        {/* Structured Terms Metadata */}
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020] p-4 text-xs">
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Created On</dt>
            <dd className="font-semibold text-[#001B40] dark:text-white mt-0.5 inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {new Date(vault.createdAt).toLocaleDateString('en-NG', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Withdrawal Fee Policy</dt>
            <dd className="font-semibold text-[#001B40] dark:text-white mt-0.5">
              {vault.vaultType === 'LOCKED'
                ? lifecycle.isMatured
                  ? '₦0.00 (Matured)'
                  : `${lifecycle.earlyBreakFeePctLabel} before maturity · ₦0.00 at maturity`
                : '₦0.00 (Anytime)'}
            </dd>
          </div>
        </dl>

        {/* Per-Vault Recent Contribution & Withdrawal History */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-display font-bold text-[#001B40] dark:text-white">
                Recent Vault Activity
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Filtered from your latest ledger custody postings.
              </p>
            </div>
            <Link
              to="/app/statements"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline min-h-[36px]"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Full Statement</span>
            </Link>
          </div>

          {vaultActivity.length === 0 ? (
            <EmptyState
              compact
              icon={<Clock className="w-5 h-5" />}
              title="No recent postings for this vault"
              description="Contributions and withdrawals appear here immediately once posted to the savings custody ledger."
            />
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#081020]/60 px-4">
              {vaultActivity.map((item) => {
                const isDep = item.transactionType === 'SAVINGS_DEPOSIT';
                return (
                  <div
                    key={item.transactionId}
                    className="py-3 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 font-semibold text-[#001B40] dark:text-white">
                        {isDep ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400 shrink-0" />
                        ) : (
                          <ArrowUpFromLine className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span className="truncate">{item.narration}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {item.reference} &middot;{' '}
                        {new Date(item.postedAt).toLocaleString('en-NG', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div
                        className={`font-bold ${
                          isDep
                            ? 'text-[#0046AD] dark:text-blue-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isDep ? '+' : '-'}
                        {formatKoboToNgn(item.amountKobo)}
                      </div>
                      {item.feeKobo > 0 && (
                        <div className="text-[10px] text-amber-700 dark:text-amber-400">
                          Fee: {formatKoboToNgn(item.feeKobo)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
