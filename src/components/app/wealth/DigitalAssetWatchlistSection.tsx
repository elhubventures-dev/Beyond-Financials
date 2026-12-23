import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  NotebookPen,
  Search,
  Sparkles,
} from 'lucide-react';
import { UnifiedWealthOverview } from '../../../types/wealth';
import {
  EnrichedWatchlistAsset,
  WEALTH_WORKSPACE_COPY,
  WatchlistCategoryFilter,
  WealthBadgeTone,
  filterAndEnrichWatchlistAssets,
  formatKycTierLabel,
  formatWealthTimestamp,
} from '../../../utils/wealthViewModel';
import { AlertBanner } from '../../ui/AlertBanner';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';

function toBadgeVariant(tone: WealthBadgeTone): BadgeVariant {
  switch (tone) {
    case 'success':
      return 'success';
    case 'warning':
      return 'warning';
    case 'danger':
      return 'danger';
    case 'info':
      return 'info';
    default:
      return 'slate';
  }
}

const CATEGORY_OPTIONS: Array<{ value: WatchlistCategoryFilter; label: string }> = [
  { value: 'ALL', label: 'All Assets' },
  { value: 'REGULATED_DIGITAL_ASSETS', label: 'Digital Assets' },
  { value: 'MULTI_CURRENCY_FX', label: 'Multi-Currency FX' },
  { value: 'GLOBAL_CAPITAL_MARKETS', label: 'Global Markets' },
];

export interface DigitalAssetWatchlistSectionProps {
  overview: UnifiedWealthOverview;
  pendingInstrumentCode: string | null;
  onAddWatchlist: (instrumentCode: string, note?: string) => Promise<boolean>;
  onRemoveWatchlist: (instrumentCode: string) => Promise<boolean>;
}

export const DigitalAssetWatchlistSection: React.FC<
  DigitalAssetWatchlistSectionProps
> = ({
  overview,
  pendingInstrumentCode,
  onAddWatchlist,
  onRemoveWatchlist,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<WatchlistCategoryFilter>('ALL');
  const [watchlistOnly, setWatchlistOnly] = useState(false);

  // Optional personal research note modal (backed by existing POST /api/wealth/watchlist)
  const [noteTarget, setNoteTarget] = useState<EnrichedWatchlistAsset | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const filteredAssets = useMemo(
    () =>
      filterAndEnrichWatchlistAssets(overview, {
        searchQuery,
        category,
        watchlistOnly,
      }),
    [overview, searchQuery, category, watchlistOnly]
  );

  const openNoteModal = (entry: EnrichedWatchlistAsset) => {
    setNoteTarget(entry);
    setNoteDraft(entry.watchlistItem?.note || '');
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTarget) return;
    const ok = await onAddWatchlist(noteTarget.instrument.code, noteDraft.trim());
    if (ok) {
      setNoteTarget(null);
      setNoteDraft('');
    }
  };

  return (
    <div className="space-y-5">
      {/* Explicit Live Market Pricing Notice */}
      <AlertBanner
        variant="warning"
        title="Reference Watchlist — No Live Market Data Feed"
      >
        <p>
          <strong>{WEALTH_WORKSPACE_COPY.livePricingNotice}</strong> Saving an asset to your watchlist records your research interest only—no live prices, quotes, orders, or custody balances exist here.
        </p>
      </AlertBanner>

      {/* Search & Category Controls */}
      <Card padding="sm" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex-1 min-w-0">
            <Input
              aria-label="Search reference assets"
              placeholder="Search by symbol, asset name, category, or custody note..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftAdornment={<Search className="w-4 h-4" aria-hidden="true" />}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={watchlistOnly ? 'primary' : 'outline'}
              size="md"
              onClick={() => setWatchlistOnly((prev) => !prev)}
              leftIcon={
                watchlistOnly ? (
                  <BookmarkCheck className="w-4 h-4" />
                ) : (
                  <Bookmark className="w-4 h-4" />
                )
              }
            >
              Watchlist Only ({overview.watchlist.length})
            </Button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter reference assets by category"
          className="flex flex-wrap gap-1.5 border-t border-slate-100 dark:border-slate-800 pt-3"
        >
          {CATEGORY_OPTIONS.map((option) => {
            const isActive = category === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setCategory(option.value)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                  isActive
                    ? 'bg-[#001B40] text-white dark:bg-[#0046AD]'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Asset List / Empty State */}
      {filteredAssets.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="w-6 h-6" />}
          title={
            watchlistOnly
              ? 'No Watchlisted Assets Match Your Filter'
              : 'No Reference Assets Found'
          }
          description={
            watchlistOnly
              ? 'Add curated digital assets, FX pairs, or global instruments from the catalog to track them here for future reference.'
              : 'Try adjusting your search keywords or switching category filters.'
          }
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setCategory('ALL');
                setWatchlistOnly(false);
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <>
          {/* Desktop Structured Table (lg+) */}
          <Card padding="none" className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#081020] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5">Reference Asset</th>
                    <th className="py-3.5 px-4">Category & Eligibility</th>
                    <th className="py-3.5 px-4">Risk Tier</th>
                    <th className="py-3.5 px-4">Market Feed Status</th>
                    <th className="py-3.5 px-5 text-right">Watchlist</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredAssets.map((entry) => {
                    const { instrument, isWatchlisted, watchlistItem } = entry;
                    const isBusy = pendingInstrumentCode === instrument.code;
                    return (
                      <tr
                        key={instrument.code}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
                      >
                        <td className="py-4 px-5 align-top max-w-md">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#001B40]/5 dark:bg-blue-500/10 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-center font-mono text-xs font-bold text-[#001B40] dark:text-[#60A5FA] shrink-0">
                              {instrument.symbol.slice(0, 4)}
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-display font-bold text-sm text-[#001B40] dark:text-white">
                                  {instrument.name}
                                </span>
                                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                  {instrument.symbol}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                                {instrument.summary}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Custody note: {instrument.custodyNote}
                              </p>
                              {watchlistItem?.note && (
                                <p className="text-xs text-[#0046AD] dark:text-[#60A5FA] font-medium pt-0.5">
                                  Note: &ldquo;{watchlistItem.note}&rdquo;
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-4 align-top">
                          <p className="text-xs font-semibold text-[#001B40] dark:text-white">
                            {entry.categoryLabel}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {entry.requiredProgramName}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Approval gate: {formatKycTierLabel(entry.requiredMinApprovalTier)} ·{' '}
                            {entry.enrollmentStatusLabel}
                          </p>
                        </td>

                        <td className="py-4 px-4 align-top">
                          <Badge
                            variant={toBadgeVariant(entry.riskBadgeTone)}
                            size="sm"
                          >
                            {entry.riskBadgeLabel}
                          </Badge>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                            Denomination: {instrument.denomination}
                          </p>
                        </td>

                        <td className="py-4 px-4 align-top">
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                            No Live Price Feed
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-[200px]">
                            {instrument.indicativeReferenceLabel}
                          </p>
                          {watchlistItem && (
                            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                              Saved {formatWealthTimestamp(watchlistItem.createdAt)}
                            </p>
                          )}
                        </td>

                        <td className="py-4 px-5 align-top text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => openNoteModal(entry)}
                              aria-label={`${
                                watchlistItem?.note ? 'Edit note for' : 'Add note for'
                              } ${instrument.name}`}
                              leftIcon={<NotebookPen className="w-3.5 h-3.5" />}
                            >
                              {watchlistItem?.note ? 'Edit Note' : 'Note'}
                            </Button>

                            <Button
                              type="button"
                              variant={isWatchlisted ? 'secondary' : 'outline'}
                              size="sm"
                              isLoading={isBusy}
                              onClick={() =>
                                isWatchlisted
                                  ? onRemoveWatchlist(instrument.code)
                                  : onAddWatchlist(instrument.code)
                              }
                              leftIcon={
                                isWatchlisted ? (
                                  <BookmarkCheck className="w-3.5 h-3.5" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )
                              }
                            >
                              {isWatchlisted ? 'Watching' : 'Watch'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile & Tablet Stacked Cards (<lg) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:hidden">
            {filteredAssets.map((entry) => {
              const { instrument, isWatchlisted, watchlistItem } = entry;
              const isBusy = pendingInstrumentCode === instrument.code;
              return (
                <Card key={instrument.code} className="flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-bold text-[#0046AD] dark:text-[#60A5FA]">
                          {instrument.symbol}
                        </p>
                        <h3 className="font-display text-base font-bold text-[#001B40] dark:text-white leading-snug">
                          {instrument.name}
                        </h3>
                      </div>
                      <Badge
                        variant={toBadgeVariant(entry.riskBadgeTone)}
                        size="sm"
                      >
                        {entry.riskBadgeLabel}
                      </Badge>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {entry.categoryLabel} · {instrument.denomination} · Approval:{' '}
                      {formatKycTierLabel(entry.requiredMinApprovalTier)}
                    </p>

                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {instrument.summary}
                    </p>

                    <div className="rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 p-3 text-xs space-y-1">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        No live pricing feed · {instrument.indicativeReferenceLabel}
                      </p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {instrument.custodyNote}
                      </p>
                      {watchlistItem?.note && (
                        <p className="text-[#0046AD] dark:text-[#60A5FA] font-medium pt-1">
                          Personal note: &ldquo;{watchlistItem.note}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <Button
                      type="button"
                      variant={isWatchlisted ? 'secondary' : 'primary'}
                      size="md"
                      fullWidth
                      isLoading={isBusy}
                      onClick={() =>
                        isWatchlisted
                          ? onRemoveWatchlist(instrument.code)
                          : onAddWatchlist(instrument.code)
                      }
                      leftIcon={
                        isWatchlisted ? (
                          <BookmarkCheck className="w-4 h-4" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )
                      }
                    >
                      {isWatchlisted ? 'Remove Watch' : 'Add to Watchlist'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      disabled={isBusy}
                      onClick={() => openNoteModal(entry)}
                      aria-label={`Edit research note for ${instrument.name}`}
                    >
                      <NotebookPen className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Personal Watchlist Note Modal */}
      <Modal
        isOpen={Boolean(noteTarget)}
        onClose={() => setNoteTarget(null)}
        title={
          noteTarget
            ? `Watchlist Note: ${noteTarget.instrument.symbol}`
            : 'Watchlist Note'
        }
        subtitle="Save an optional personal research note with this watchlisted asset. Notes are private to your account and do not represent trade instructions."
        maxWidth="sm"
      >
        {noteTarget && (
          <form onSubmit={handleSaveNote} className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="wealth-watchlist-note"
                className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200"
              >
                Research Note (Optional)
              </label>
              <textarea
                id="wealth-watchlist-note"
                rows={3}
                maxLength={200}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="e.g., Monitor regulatory licensing updates before Tier 3 review"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#091224] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]/30 focus:border-[#0046AD]"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {noteDraft.trim().length}/200 characters
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => setNoteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={pendingInstrumentCode === noteTarget.instrument.code}
              >
                Save to Watchlist
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
