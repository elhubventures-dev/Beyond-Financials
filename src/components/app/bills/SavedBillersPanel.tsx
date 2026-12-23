/**
 * Beyond Financials - Saved Billers Panel & Add Modal (Phase 5)
 *
 * Wired strictly to existing backend endpoints:
 * - GET /api/bills/overview (`savedBillers`)
 * - POST /api/bills/saved (save new biller, max 20 per user, deduplicated server-side)
 * - DELETE /api/bills/saved/:savedId (IDOR-protected delete with ConfirmDialog)
 *
 * Masks sensitive identifiers (phone, meter, smartcard/IUC) in the directory list.
 */

import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Tv,
  Wifi,
  Zap,
  ArrowUpRight,
} from 'lucide-react';
import { Card } from '../../ui/Card';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Input } from '../../ui/Input';
import { Select } from '../../ui/Select';
import { Modal } from '../../ui/Modal';
import { AlertBanner } from '../../ui/AlertBanner';
import { EmptyState } from '../../ui/EmptyState';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { apiFetch } from '../../../utils/apiSession';
import {
  BillCategory,
  BillerDefinition,
  SavedBillerRecord,
  formatBillCategoryLabel,
} from '../../../types/bills';
import {
  MAX_SAVED_BILLERS_PER_USER,
  SUPPORTED_BILL_CATEGORIES,
  filterSavedBillers,
  maskCustomerIdentifier,
  validateCustomerIdentifier,
  validateSavedBillerNickname,
} from '../../../utils/billsViewModel';

export interface SavedBillersPanelProps {
  savedBillers: SavedBillerRecord[];
  catalog: BillerDefinition[];
  onSelectSavedBiller: (saved: SavedBillerRecord) => void;
  onRefreshOverview: () => Promise<void> | void;
  onNotify: (notice: { type: 'success' | 'error'; text: string }) => void;
}

function getCategoryIcon(category: BillCategory): React.ReactNode {
  switch (category) {
    case 'AIRTIME':
      return <Smartphone className="w-4 h-4" />;
    case 'DATA':
      return <Wifi className="w-4 h-4" />;
    case 'ELECTRICITY':
      return <Zap className="w-4 h-4" />;
    case 'CABLE_TV':
      return <Tv className="w-4 h-4" />;
  }
}

export const SavedBillersPanel: React.FC<SavedBillersPanelProps> = ({
  savedBillers,
  catalog,
  onSelectSavedBiller,
  onRefreshOverview,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Add Saved Biller Form State
  const [addCategory, setAddCategory] = useState<BillCategory>('ELECTRICITY');
  const [addBillerCode, setAddBillerCode] = useState('');
  const [addIdentifier, setAddIdentifier] = useState('');
  const [addNickname, setAddNickname] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Delete ConfirmDialog State
  const [pendingDelete, setPendingDelete] = useState<SavedBillerRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const billersInCategory = useMemo(
    () => catalog.filter((b) => b.category === addCategory),
    [catalog, addCategory]
  );

  const activeAddBiller = useMemo(
    () => billersInCategory.find((b) => b.code === addBillerCode) ?? billersInCategory[0] ?? null,
    [billersInCategory, addBillerCode]
  );

  const visibleSavedBillers = useMemo(
    () => filterSavedBillers(savedBillers, 'ALL', searchQuery),
    [savedBillers, searchQuery]
  );

  const canAddMore = savedBillers.length < MAX_SAVED_BILLERS_PER_USER && catalog.length > 0;

  const openAddModal = () => {
    setAddError(null);
    const defaultCat: BillCategory = 'ELECTRICITY';
    const firstBiller = catalog.find((b) => b.category === defaultCat) ?? catalog[0];
    setAddCategory(firstBiller?.category ?? defaultCat);
    setAddBillerCode(firstBiller?.code ?? '');
    setAddIdentifier('');
    setAddNickname('');
    setIsAddModalOpen(true);
  };

  const handleCategoryChange = (nextCategory: BillCategory) => {
    setAddCategory(nextCategory);
    const firstInCat = catalog.find((b) => b.category === nextCategory);
    setAddBillerCode(firstInCat?.code ?? '');
    setAddError(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAddBiller) {
      setAddError('Select a utility provider first.');
      return;
    }

    const idCheck = validateCustomerIdentifier(activeAddBiller, addIdentifier);
    if (!idCheck.isValid) {
      setAddError(idCheck.errorMessage);
      return;
    }

    const nickCheck = validateSavedBillerNickname(addNickname);
    if (!nickCheck.isValid) {
      setAddError(nickCheck.errorMessage);
      return;
    }

    setIsSaving(true);
    setAddError(null);
    try {
      const res = await apiFetch('/api/bills/saved', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          billerCode: activeAddBiller.code,
          customerIdentifier: idCheck.normalized,
          nickname: nickCheck.trimmed,
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to save biller right now.');
      }

      setIsAddModalOpen(false);
      onNotify({
        type: 'success',
        text: `Saved "${nickCheck.trimmed}" for quick repeat utility payments.`,
      });
      await onRefreshOverview();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to save biller right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    try {
      const res = await apiFetch(`/api/bills/saved/${pendingDelete.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to remove saved biller.');
      }
      const deletedName = pendingDelete.nickname;
      setPendingDelete(null);
      onNotify({
        type: 'success',
        text: `Removed "${deletedName}" from your saved billers.`,
      });
      await onRefreshOverview();
    } catch (err) {
      onNotify({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove saved biller.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <Card padding="md" className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0" />
              <h2 className="text-base font-display font-bold text-[#001B40] dark:text-white tracking-tight">
                Saved Billers
              </h2>
              <Badge variant="slate" size="sm">
                {savedBillers.length} / {MAX_SAVED_BILLERS_PER_USER}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              One-click repeat shortcuts stored in your account.
            </p>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={openAddModal}
            disabled={!canAddMore}
            leftIcon={<Plus className="w-4 h-4" />}
            className="min-h-[44px]"
          >
            Save Biller
          </Button>
        </div>

        {savedBillers.length > 3 && (
          <div className="mb-3.5">
            <Input
              aria-label="Search saved billers"
              placeholder="Search saved meters, smartcards, or phones…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftAdornment={<Search className="w-4 h-4" />}
            />
          </div>
        )}

        {savedBillers.length === 0 ? (
          <EmptyState
            compact
            icon={<Bookmark className="w-5 h-5" />}
            title="No saved billers yet"
            description="Save frequent meters, smartcards, or phone numbers here — or check 'Save for repeat payments' during checkout."
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openAddModal}
                leftIcon={<Plus className="w-4 h-4" />}
                className="min-h-[44px]"
              >
                Add First Biller
              </Button>
            }
          />
        ) : visibleSavedBillers.length === 0 ? (
          <EmptyState
            compact
            icon={<Search className="w-5 h-5" />}
            title="No matching saved billers"
            description={`No saved biller matches "${searchQuery}".`}
            action={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSearchQuery('')}
                className="min-h-[44px]"
              >
                Clear search
              </Button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {visibleSavedBillers.map((saved) => (
              <div
                key={saved.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#081020]/60 p-3 flex items-center justify-between gap-3 transition-colors hover:border-[#0046AD]/40 dark:hover:border-blue-500/40"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-[#0046AD]/10 dark:bg-blue-500/15 text-[#0046AD] dark:text-blue-400 flex items-center justify-center shrink-0">
                    {getCategoryIcon(saved.category)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                        {saved.nickname}
                      </span>
                      <Badge variant="slate" size="sm" className="hidden sm:inline-flex shrink-0">
                        {formatBillCategoryLabel(saved.category)}
                      </Badge>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {saved.billerName} &middot;{' '}
                      <span className="font-mono">
                        {maskCustomerIdentifier(saved.customerIdentifier, saved.category)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectSavedBiller(saved)}
                    className="min-h-[44px] px-3 rounded-lg bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Pay</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(saved)}
                    aria-label={`Remove saved biller ${saved.nickname}`}
                    className="min-h-[44px] min-w-[44px] rounded-lg border border-transparent hover:border-rose-200 dark:hover:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Add Saved Biller Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => !isSaving && setIsAddModalOpen(false)}
        title="Save Utility Biller"
        subtitle="Store a meter, smartcard, or mobile number for one-click repeat payments."
        maxWidth="md"
      >
        <form onSubmit={handleAddSubmit} className="space-y-4">
          {addError && <AlertBanner variant="error">{addError}</AlertBanner>}

          <Select
            id="bf-save-biller-category"
            label="Category"
            value={addCategory}
            onChange={(e) => handleCategoryChange(e.target.value as BillCategory)}
            options={SUPPORTED_BILL_CATEGORIES.map((cat) => ({
              value: cat.id,
              label: `${cat.label} (${cat.feeNote})`,
            }))}
          />

          <Select
            id="bf-save-biller-provider"
            label="Utility Provider"
            value={activeAddBiller?.code ?? ''}
            onChange={(e) => setAddBillerCode(e.target.value)}
            options={billersInCategory.map((b) => ({
              value: b.code,
              label: b.name,
            }))}
          />

          <Input
            label={activeAddBiller?.identifierLabel ?? 'Customer Identifier'}
            placeholder={activeAddBiller?.identifierPlaceholder ?? 'Enter identifier'}
            value={addIdentifier}
            onChange={(e) => setAddIdentifier(e.target.value)}
            helperText="Customer-provided identifier — format checked locally and server-side (no live external provider lookup)."
            required
          />

          <Input
            label="Nickname"
            placeholder="e.g. Home Prepaid Meter, Living Room DStv, Work MTN"
            value={addNickname}
            onChange={(e) => setAddNickname(e.target.value)}
            maxLength={60}
            helperText="2 to 60 characters for easy recognition."
            required
          />

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsAddModalOpen(false)}
              disabled={isSaving}
              className="min-h-[44px]"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSaving}
              className="min-h-[44px]"
            >
              Save Biller
            </Button>
          </div>
        </form>
      </Modal>

      {/* Destructive Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        onClose={() => !isDeleting && setPendingDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Remove Saved Biller?"
        description={
          pendingDelete
            ? `Remove "${pendingDelete.nickname}" (${pendingDelete.billerName} · ${maskCustomerIdentifier(
                pendingDelete.customerIdentifier,
                pendingDelete.category
              )}) from your saved shortcuts? Past payment receipts are not affected.`
            : ''
        }
        confirmLabel="Remove Biller"
        cancelLabel="Keep Biller"
        variant="danger"
        isConfirming={isDeleting}
      />
    </>
  );
};
