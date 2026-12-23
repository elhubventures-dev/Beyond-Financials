import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  ClipboardCheck,
  History,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { UnifiedWealthOverview } from '../../../types/wealth';
import {
  WealthActivityCategory,
  WealthBadgeTone,
  buildWealthActivityFeed,
  filterWealthActivityFeed,
  formatWealthDateTime,
} from '../../../utils/wealthViewModel';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { Input } from '../../ui/Input';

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

const ACTIVITY_FILTERS: Array<{ value: WealthActivityCategory; label: string }> = [
  { value: 'ALL', label: 'All Activity' },
  { value: 'SUITABILITY', label: 'Suitability' },
  { value: 'ENROLLMENT', label: 'Enrollments' },
  { value: 'WATCHLIST', label: 'Watchlist' },
];

export interface WealthActivitySectionProps {
  overview: UnifiedWealthOverview;
  onStartSuitability: () => void;
}

export const WealthActivitySection: React.FC<WealthActivitySectionProps> = ({
  overview,
  onStartSuitability,
}) => {
  const [category, setCategory] = useState<WealthActivityCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const allEvents = useMemo(() => buildWealthActivityFeed(overview), [overview]);
  const visibleEvents = useMemo(
    () => filterWealthActivityFeed(allEvents, { category, searchQuery }),
    [allEvents, category, searchQuery]
  );

  const renderCategoryIcon = (cat: 'SUITABILITY' | 'ENROLLMENT' | 'WATCHLIST') => {
    switch (cat) {
      case 'SUITABILITY':
        return <ClipboardCheck className="w-4 h-4" />;
      case 'ENROLLMENT':
        return <ShieldCheck className="w-4 h-4" />;
      case 'WATCHLIST':
        return <Bookmark className="w-4 h-4" />;
    }
  };

  return (
    <div className="space-y-5">
      <Card padding="sm" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-bold text-[#001B40] dark:text-white">
              Recorded Wealth & Compliance Activity
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Authoritative server-recorded profile updates, compliance pre-access requests, and watchlist actions. No trades or transfers occur here.
            </p>
          </div>
          <Badge variant="slate" size="sm">
            {allEvents.length} {allEvents.length === 1 ? 'record' : 'records'}
          </Badge>
        </div>

        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex-1 min-w-0">
            <Input
              aria-label="Search wealth activity"
              placeholder="Search by program, reference ID, or asset..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftAdornment={<Search className="w-4 h-4" aria-hidden="true" />}
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter wealth activity by type"
            className="flex flex-wrap gap-1.5"
          >
            {ACTIVITY_FILTERS.map((opt) => {
              const active = category === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setCategory(opt.value)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                    active
                      ? 'bg-[#001B40] text-white dark:bg-[#0046AD]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {allEvents.length === 0 ? (
        <EmptyState
          icon={<History className="w-6 h-6" />}
          title="No Wealth Activity Recorded Yet"
          description="Your suitability assessment updates, compliance pre-access submissions, and watchlisted reference assets will appear here once recorded."
          action={
            <Button variant="primary" size="sm" onClick={onStartSuitability}>
              Start Suitability Assessment
            </Button>
          }
        />
      ) : visibleEvents.length === 0 ? (
        <EmptyState
          compact
          icon={<Search className="w-5 h-5" />}
          title="No Matching Activity"
          description="Clear your search query or switch category filters to view all recorded wealth events."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setCategory('ALL');
                setSearchQuery('');
              }}
            >
              Reset Activity Filters
            </Button>
          }
        />
      ) : (
        <Card padding="none" className="overflow-hidden">
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visibleEvents.map((event) => (
              <li
                key={event.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800/90 text-[#0046AD] dark:text-[#60A5FA] flex items-center justify-center shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    {renderCategoryIcon(event.category)}
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-[#001B40] dark:text-white">
                        {event.title}
                      </p>
                      <Badge variant={toBadgeVariant(event.statusTone)} size="sm">
                        {event.statusLabel}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {event.detail}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {formatWealthDateTime(event.timestamp)}
                      {event.reference ? ` · Ref: ${event.reference}` : ''}
                    </p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
};
