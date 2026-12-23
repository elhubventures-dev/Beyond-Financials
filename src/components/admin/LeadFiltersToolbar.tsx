/**
 * Beyond Financials - Lead Management Search & Filtering Toolbar
 *
 * Responsive multi-attribute filtering toolbar with full light & dark mode parity.
 */

import React from 'react';
import { Search, Filter, RotateCcw } from 'lucide-react';
import {
  LeadFilterParams,
  LeadStatus,
  InterestCategory,
  AcquisitionSource,
} from '../../types/domain';

interface LeadFiltersToolbarProps {
  filters: LeadFilterParams;
  onFilterChange: (updated: Partial<LeadFilterParams>) => void;
  onReset: () => void;
  totalResults: number;
}

export const LeadFiltersToolbar: React.FC<LeadFiltersToolbarProps> = ({
  filters,
  onFilterChange,
  onReset,
  totalResults,
}) => {
  const statusOptions: Array<{ value: LeadStatus | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'All Statuses' },
    { value: 'NEW', label: 'New Lead' },
    { value: 'CONTACTED', label: 'Contacted' },
    { value: 'QUALIFIED', label: 'Qualified' },
    { value: 'CONVERTED', label: 'Converted' },
    { value: 'UNSUBSCRIBED', label: 'Unsubscribed' },
  ];

  const interestOptions: Array<{ value: InterestCategory | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'All Interests' },
    { value: 'BANKING', label: 'Digital Banking' },
    { value: 'SAVINGS', label: 'Smart Savings' },
    { value: 'LOANS', label: 'Loans & Credit' },
    { value: 'PAYMENTS', label: 'Bill Payments' },
    { value: 'INVESTMENTS', label: 'Capital Markets' },
    { value: 'CRYPTO', label: 'Digital Assets (Future)' },
    { value: 'MERCHANTS', label: 'Merchant Services' },
    { value: 'AGENTS', label: 'Agency Banking' },
    { value: 'OTHER', label: 'Other Interests' },
  ];

  const sourceOptions: Array<{ value: AcquisitionSource | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'All Sources' },
    { value: 'HOMEPAGE', label: 'Homepage' },
    { value: 'SERVICES', label: 'Services Hub' },
    { value: 'BANKING', label: 'Banking Page' },
    { value: 'SAVINGS', label: 'Savings Page' },
    { value: 'LOANS', label: 'Loans Page' },
    { value: 'PAYMENTS', label: 'Payments Page' },
    { value: 'INVESTMENTS', label: 'Investments Page' },
    { value: 'CRYPTO', label: 'Crypto Page' },
    { value: 'CONTACT', label: 'Contact Form' },
    { value: 'CAMPAIGN', label: 'Marketing Campaign' },
    { value: 'REFERRAL', label: 'Referral' },
    { value: 'DIRECT', label: 'Direct Traffic' },
  ];

  const isFiltered =
    Boolean(filters.q) ||
    (filters.status && filters.status !== 'ALL') ||
    (filters.interest && filters.interest !== 'ALL') ||
    (filters.source && filters.source !== 'ALL') ||
    Boolean(filters.startDate) ||
    Boolean(filters.endDate);

  const selectClass =
    'w-full px-3 py-2 text-xs font-medium text-[#001B40] dark:text-slate-100 bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0046AD] cursor-pointer';

  return (
    <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
      {/* Search and Primary Filters */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        {/* Full Text Search */}
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            id="admin-lead-search"
            placeholder="Search by name, email, phone, or ID..."
            value={filters.q || ''}
            onChange={(e) => onFilterChange({ q: e.target.value, page: 1 })}
            className="w-full pl-9 pr-4 py-2 text-xs text-[#001B40] dark:text-white bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0046AD] placeholder:text-slate-400"
          />
        </div>

        {/* Status Filter */}
        <div className="md:col-span-2">
          <select
            id="admin-filter-status"
            aria-label="Filter by Status"
            value={filters.status || 'ALL'}
            onChange={(e) =>
              onFilterChange({
                status: e.target.value as LeadStatus | 'ALL',
                page: 1,
              })
            }
            className={selectClass}
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Interest Filter */}
        <div className="md:col-span-2">
          <select
            id="admin-filter-interest"
            aria-label="Filter by Interest"
            value={filters.interest || 'ALL'}
            onChange={(e) =>
              onFilterChange({
                interest: e.target.value as InterestCategory | 'ALL',
                page: 1,
              })
            }
            className={selectClass}
          >
            {interestOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Source Filter */}
        <div className="md:col-span-2">
          <select
            id="admin-filter-source"
            aria-label="Filter by Source"
            value={filters.source || 'ALL'}
            onChange={(e) =>
              onFilterChange({
                source: e.target.value as AcquisitionSource | 'ALL',
                page: 1,
              })
            }
            className={selectClass}
          >
            {sourceOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Sort and Reset */}
        <div className="md:col-span-2 flex items-center gap-2">
          <select
            id="admin-sort-by"
            aria-label="Sort Order"
            value={`${filters.sortBy || 'createdAt'}-${filters.sortOrder || 'desc'}`}
            onChange={(e) => {
              const [sortBy, sortOrder] = e.target.value.split('-');
              onFilterChange({
                sortBy: sortBy as 'createdAt' | 'updatedAt' | 'name' | 'status',
                sortOrder: sortOrder as 'asc' | 'desc',
              });
            }}
            className={selectClass}
          >
            <option value="createdAt-desc">Newest First</option>
            <option value="createdAt-asc">Oldest First</option>
            <option value="name-asc">Name (A-Z)</option>
            <option value="status-asc">Status</option>
          </select>

          {isFiltered && (
            <button
              type="button"
              onClick={onReset}
              className="p-2 text-slate-500 dark:text-slate-400 hover:text-[#001B40] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer shrink-0"
              title="Reset all filters"
              aria-label="Reset all filters"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Results Sub-bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2.5">
          <span className="tabular-nums">
            Found <strong className="text-[#001B40] dark:text-white">{totalResults.toLocaleString()}</strong>{' '}
            prospective lead{totalResults === 1 ? '' : 's'}
          </span>
          {isFiltered && (
            <span className="inline-flex items-center gap-1 text-[#0046AD] dark:text-blue-400 font-semibold">
              <Filter className="w-3 h-3" /> Filters active
            </span>
          )}
        </div>

        <div className="text-xs text-slate-400 font-mono tabular-nums">
          Page {filters.page || 1}
        </div>
      </div>
    </div>
  );
};
