/**
 * Beyond Financials - Customer Beneficiary Directory & Management (Phase 3A)
 *
 * Displays authoritative saved beneficiaries from GET /api/wallet/overview &
 * GET /api/wallet/beneficiaries, with:
 * - Search & channel filtering (All / Internal Wallet / External Bank)
 * - Clear distinction between internal Beyond Financials wallets and external banks
 * - Quick "Send Money" action launching InternalTransferFlow with recipient pre-selected
 * - Safe deletion via Phase 1B ConfirmDialog -> DELETE /api/wallet/beneficiaries/:id
 * - Honest handling of Add/Edit capabilities (verifies 10-digit internal account via
 *   GET /api/wallet/lookup/:accountNumber and launches transfer with saveBeneficiary: true,
 *   without simulating unimplemented standalone POST/PATCH beneficiary endpoints).
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Loader2,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { apiFetch } from '../../../utils/apiSession';
import { Beneficiary } from '../../../types/ledger';
import { Card } from '../../ui/Card';
import { Button } from '../../ui/Button';
import { Badge } from '../../ui/Badge';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { AlertBanner } from '../../ui/AlertBanner';
import { EmptyState } from '../../ui/EmptyState';
import { UserAvatar } from '../../ui/UserAvatar';
import {
  BeneficiaryFilterChannel,
  VerifiedRecipient,
  classifyBeneficiaryChannel,
  filterBeneficiaries,
  formatWalletAccountDisplay,
  getRecipientInitials,
} from '../../../utils/walletTransferViewModel';

export interface BeneficiaryDirectoryProps {
  beneficiaries: Beneficiary[];
  ownAccountNumber?: string;
  walletActive: boolean;
  onSendToBeneficiary: (recipient: VerifiedRecipient) => void;
  onStartSaveViaTransfer: (recipient: VerifiedRecipient, nickname: string) => void;
  onBeneficiaryDeleted: (deletedId: string) => Promise<void> | void;
}

const CHANNEL_FILTERS: Array<{ id: BeneficiaryFilterChannel; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'INTERNAL', label: 'Internal Wallet' },
  { id: 'EXTERNAL', label: 'External Bank' },
];

export const BeneficiaryDirectory: React.FC<BeneficiaryDirectoryProps> = ({
  beneficiaries,
  ownAccountNumber,
  walletActive,
  onSendToBeneficiary,
  onStartSaveViaTransfer,
  onBeneficiaryDeleted,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [channelFilter, setChannelFilter] = useState<BeneficiaryFilterChannel>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Delete confirmation dialog state
  const [pendingDelete, setPendingDelete] = useState<Beneficiary | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // "Verify & Save Internal Recipient" modal state
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [lookupAccountInput, setLookupAccountInput] = useState('');
  const [lookupNickname, setLookupNickname] = useState('');
  const [verifiedLookup, setVerifiedLookup] = useState<VerifiedRecipient | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const lookupSeqRef = useRef(0);

  const filteredBeneficiaries = useMemo(
    () => filterBeneficiaries(beneficiaries, searchQuery, channelFilter),
    [beneficiaries, searchQuery, channelFilter]
  );

  const internalCount = useMemo(
    () => beneficiaries.filter((b) => classifyBeneficiaryChannel(b) === 'INTERNAL').length,
    [beneficiaries]
  );

  const externalCount = useMemo(
    () => beneficiaries.filter((b) => classifyBeneficiaryChannel(b) === 'EXTERNAL').length,
    [beneficiaries]
  );

  const handleConfirmDelete = async () => {
    if (!pendingDelete || isDeleting) return;
    setIsDeleting(true);
    setFeedback(null);

    try {
      const res = await apiFetch(
        `/api/wallet/beneficiaries/${encodeURIComponent(pendingDelete.id)}`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
        }
      );
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.message || 'Unable to remove beneficiary right now.');
      }

      const removedName = pendingDelete.nickname;
      const removedId = pendingDelete.id;
      setPendingDelete(null);
      await onBeneficiaryDeleted(removedId);
      setFeedback({
        type: 'success',
        text: `${removedName} has been removed from your beneficiary directory.`,
      });
    } catch (err) {
      setPendingDelete(null);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove beneficiary right now.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const resetAddModal = () => {
    setLookupAccountInput('');
    setLookupNickname('');
    setVerifiedLookup(null);
    setLookupError(null);
    setIsLookingUp(false);
  };

  const handleLookupNewRecipient = async (rawValue: string) => {
    const digits = rawValue.replace(/\D/g, '').slice(0, 10);
    setLookupAccountInput(digits);
    setLookupError(null);
    setVerifiedLookup(null);

    if (digits.length !== 10) {
      setIsLookingUp(false);
      return;
    }

    if (ownAccountNumber && digits === ownAccountNumber) {
      setLookupError('You cannot save your own NGN wallet as a transfer beneficiary.');
      return;
    }

    const existing = beneficiaries.find((b) => b.accountNumber === digits);
    if (existing) {
      setLookupError(`Already saved in your directory as "${existing.nickname}".`);
      return;
    }

    const seq = ++lookupSeqRef.current;
    setIsLookingUp(true);
    try {
      const res = await apiFetch(`/api/wallet/lookup/${digits}`, {
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => null);
      if (seq !== lookupSeqRef.current) return;

      if (!res.ok || !payload?.success) {
        setLookupError(payload?.message || 'No Beyond Financials wallet found for that number.');
        return;
      }
      if (!payload.data?.active) {
        setLookupError('This recipient wallet is currently restricted.');
        return;
      }

      setVerifiedLookup({
        accountNumber: payload.data.accountNumber,
        accountName: payload.data.accountName,
        bankName: payload.data.bankName || 'Beyond Financials',
        source: 'lookup',
        avatarUrl: payload.data.avatarUrl ?? null,
      });
    } catch {
      if (seq !== lookupSeqRef.current) return;
      setLookupError('Unable to verify recipient right now. Please try again.');
    } finally {
      if (seq === lookupSeqRef.current) {
        setIsLookingUp(false);
      }
    }
  };

  const handleLaunchTransferAndSave = () => {
    if (!verifiedLookup) return;
    const recipientToPass = verifiedLookup;
    const nicknameToPass = lookupNickname.trim();
    setIsAddModalOpen(false);
    resetAddModal();
    onStartSaveViaTransfer(recipientToPass, nicknameToPass);
  };

  const hasActiveSearch = searchQuery.trim().length > 0;

  return (
    <div className="space-y-5">
      {feedback && (
        <AlertBanner
          variant={feedback.type === 'success' ? 'success' : 'error'}
          onDismiss={() => setFeedback(null)}
        >
          {feedback.text}
        </AlertBanner>
      )}

      <Card padding="lg" className="space-y-5">
        {/* Directory Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#001B40] dark:text-white">
                Beneficiary Directory
              </h2>
              <Badge variant="blue" size="sm">
                {beneficiaries.length} saved
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Verified internal Beyond Financials recipients for faster repeat transfers.
            </p>
          </div>

          <Button
            type="button"
            variant="primary"
            size="md"
            disabled={!walletActive}
            onClick={() => {
              resetAddModal();
              setIsAddModalOpen(true);
            }}
            leftIcon={<UserPlus className="w-4 h-4" />}
            className="w-full sm:w-auto"
          >
            Find &amp; Save Recipient
          </Button>
        </div>

        {/* Search + Channel Filter Controls */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by nickname, account name, or 10-digit account number..."
              aria-label="Search saved beneficiaries"
              className="w-full min-h-[44px] pl-10 pr-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#081020] text-sm text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear beneficiary search"
                className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Filter beneficiaries by channel"
            className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#081020] border border-slate-200/70 dark:border-slate-800 shrink-0"
          >
            {CHANNEL_FILTERS.map((tab) => {
              const count =
                tab.id === 'ALL'
                  ? beneficiaries.length
                  : tab.id === 'INTERNAL'
                    ? internalCount
                    : externalCount;
              const active = channelFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setChannelFilter(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap flex-1 md:flex-initial ${
                    active
                      ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white'
                  }`}
                >
                  {tab.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Directory Content / Honest Empty States */}
        {channelFilter === 'EXTERNAL' && filteredBeneficiaries.length === 0 ? (
          <EmptyState
            icon={<Building2 className="w-6 h-6" />}
            title="External Bank Recipients Live in Bank Payouts"
            description="Your wallet beneficiary directory stores verified internal Beyond Financials wallet recipients. External Nigerian bank payouts are initiated from the dedicated External Payouts desk."
            action={
              <Link
                to="/app/payouts"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-sm font-bold transition-colors"
              >
                <span>Go to External Payouts</span>
                <ArrowUpRight className="w-4 h-4" />
              </Link>
            }
          />
        ) : beneficiaries.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No Saved Beneficiaries Yet"
            description="Verify any 10-digit Beyond Financials wallet account and choose to save it during your next transfer for instant one-tap access."
            action={
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={!walletActive}
                onClick={() => {
                  resetAddModal();
                  setIsAddModalOpen(true);
                }}
                leftIcon={<UserPlus className="w-4 h-4" />}
              >
                Find &amp; Save Recipient
              </Button>
            }
          />
        ) : filteredBeneficiaries.length === 0 ? (
          <EmptyState
            compact
            icon={<Search className="w-5 h-5" />}
            title="No matching beneficiaries"
            description={`No saved recipients matched "${searchQuery}" under the selected filter.`}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setChannelFilter('ALL');
                }}
              >
                Reset filters
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredBeneficiaries.map((ben) => {
              const channel = classifyBeneficiaryChannel(ben);
              const showLegalName =
                ben.nickname.trim().toLowerCase() !== ben.accountName.trim().toLowerCase();

              return (
                <div
                  key={ben.id}
                  className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/40 dark:bg-[#081020]/70 p-4 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <UserAvatar
                        avatarUrl={ben.avatarUrl}
                        initials={getRecipientInitials(ben.accountName)}
                        alt={ben.accountName}
                        className="w-11 h-11 rounded-xl bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                          {ben.nickname}
                        </div>
                        {showLegalName && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {ben.accountName}
                          </div>
                        )}
                        <div className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-1">
                          {formatWalletAccountDisplay(ben.accountNumber)}
                        </div>
                      </div>
                    </div>

                    <Badge variant={channel === 'INTERNAL' ? 'blue' : 'slate'} size="sm">
                      {channel === 'INTERNAL' ? 'Internal Wallet' : 'External Bank'}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {ben.bankName}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${ben.nickname}`}
                        onClick={() => setPendingDelete(ben)}
                        className="min-h-[40px] text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={!walletActive}
                        onClick={() =>
                          onSendToBeneficiary({
                            accountNumber: ben.accountNumber,
                            accountName: ben.accountName,
                            bankName: ben.bankName || 'Beyond Financials',
                            source: 'beneficiary',
                            beneficiaryId: ben.id,
                            nickname: ben.nickname,
                            avatarUrl: ben.avatarUrl ?? null,
                          })
                        }
                        leftIcon={<Send className="w-3.5 h-3.5" />}
                        className="min-h-[40px]"
                      >
                        Send Money
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Honest Capability Footnote */}
        {!hasActiveSearch && (
          <div className="rounded-xl bg-slate-50/80 dark:bg-[#081020]/60 border border-slate-200/80 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Internal recipients are verified against the Beyond Financials ledger and saved when
            you complete a transfer with <strong className="text-[#001B40] dark:text-slate-200">Save recipient</strong>{' '}
            enabled. Standalone editing of saved nicknames is not yet exposed by the wallet API; to
            update a saved entry, remove it and save it again on your next transfer.
          </div>
        )}
      </Card>

      {/* Delete Beneficiary ConfirmDialog */}
      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Remove Saved Beneficiary?"
        description="This removes the shortcut from your directory. Past ledger transactions and receipts are never affected."
        confirmLabel="Remove Beneficiary"
        cancelLabel="Keep Beneficiary"
        variant="danger"
        isConfirming={isDeleting}
      >
        {pendingDelete && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081020] p-3.5 space-y-1">
            <div className="text-sm font-bold text-[#001B40] dark:text-white">
              {pendingDelete.nickname}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {pendingDelete.accountName} &middot;{' '}
              <span className="font-mono">
                {formatWalletAccountDisplay(pendingDelete.accountNumber)}
              </span>
            </div>
          </div>
        )}
      </ConfirmDialog>

      {/* Verify & Save Internal Recipient Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          resetAddModal();
        }}
        title="Find & Save Internal Recipient"
        subtitle="Verify a 10-digit Beyond Financials wallet account and save it on your next transfer."
        maxWidth="sm"
        footer={
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => {
                setIsAddModalOpen(false);
                resetAddModal();
              }}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              disabled={!verifiedLookup || !walletActive}
              onClick={handleLaunchTransferAndSave}
              leftIcon={<Send className="w-4 h-4" />}
              className="w-full sm:w-auto"
            >
              Continue to Transfer &amp; Save
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <AlertBanner variant="info">
            Recipients are saved to your directory once a transfer to them completes. Verify the
            account below to pre-fill your transfer with saving enabled.
          </AlertBanner>

          <Input
            id="bf-add-ben-account"
            label="Recipient 10-Digit Wallet Account"
            type="text"
            inputMode="numeric"
            maxLength={10}
            placeholder="9012345678"
            value={lookupAccountInput}
            onChange={(e) => handleLookupNewRecipient(e.target.value)}
            error={lookupError || undefined}
            rightAdornment={
              isLookingUp ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0046AD]" />
              ) : undefined
            }
          />

          {verifiedLookup && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-3.5 flex items-center gap-3">
              <UserAvatar
                avatarUrl={verifiedLookup.avatarUrl}
                initials={getRecipientInitials(verifiedLookup.accountName)}
                alt={verifiedLookup.accountName}
                className="w-10 h-10 rounded-xl bg-emerald-600 text-white font-display font-bold text-xs ring-2 ring-emerald-500/20"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                    {verifiedLookup.accountName}
                  </span>
                  <UserCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                </div>
                <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  {formatWalletAccountDisplay(verifiedLookup.accountNumber)} &middot; Beyond
                  Financials
                </div>
              </div>
            </div>
          )}

          <Input
            id="bf-add-ben-nickname"
            label="Nickname (Optional)"
            type="text"
            maxLength={60}
            placeholder={verifiedLookup?.accountName || 'e.g. Chinedu, Studio Rent'}
            value={lookupNickname}
            onChange={(e) => setLookupNickname(e.target.value)}
            helperText="Displayed on your quick-select cards and beneficiary list."
          />
        </div>
      </Modal>
    </div>
  );
};
