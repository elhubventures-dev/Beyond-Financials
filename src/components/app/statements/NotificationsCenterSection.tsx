import React from 'react';
import { Bell, Check, CheckCheck, SlidersHorizontal } from 'lucide-react';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { LoadingState } from '../../ui/LoadingState';
import {
  CustomerNotification,
  NotificationCategory,
  NotificationPreferences,
  formatNotificationCategoryLabel,
} from '../../../types/notificationsStatements';
import { formatStatementDateTime } from '../../../utils/statementsViewModel';

export type NotificationFilterOption = 'ALL' | 'UNREAD' | NotificationCategory;

interface NotificationsCenterSectionProps {
  notifications: CustomerNotification[];
  unreadCount: number;
  preferences: NotificationPreferences | null;
  activeCategory: NotificationFilterOption;
  isLoading: boolean;
  isSavingPreferences: boolean;
  onCategoryChange: (category: NotificationFilterOption) => void;
  onMarkRead: (item: CustomerNotification, openLink: boolean) => void;
  onMarkAllRead: () => void;
  onTogglePreference: (
    key: keyof Omit<NotificationPreferences, 'userId' | 'updatedAt'>
  ) => void;
}

const FILTER_OPTIONS: ReadonlyArray<[NotificationFilterOption, string]> = [
  ['ALL', 'All'],
  ['UNREAD', 'Unread'],
  ['WALLET', 'Wallet'],
  ['LOANS', 'Loans'],
  ['BILLS', 'Bills'],
  ['INVESTMENTS', 'Investments'],
  ['KYC', 'KYC'],
  ['SECURITY', 'Security'],
];

const PREFERENCE_ITEMS = [
  {
    key: 'emailWalletAlerts',
    label: 'Wallet & Payout Email Receipts',
    desc: 'P2P debits/credits, settlement funding, and bank payouts',
  },
  {
    key: 'emailLoanAlerts',
    label: 'Credit & Loan Alerts',
    desc: 'Underwriting decisions, disbursements, and repayments',
  },
  {
    key: 'emailBillReceipts',
    label: 'Utility Bill & Token Receipts',
    desc: 'Airtime, data, cable, and 20-digit electricity tokens',
  },
  {
    key: 'emailInvestmentAlerts',
    label: 'Capital Markets Receipts',
    desc: 'Subscriptions, yield payouts, and redemptions',
  },
  {
    key: 'emailKycSecurityAlerts',
    label: 'KYC & Compliance Email Alerts',
    desc: 'Identity tier upgrades and document review notices',
  },
  {
    key: 'inAppEnabled',
    label: 'In-App Activity Notifications',
    desc: 'Show live alerts in the portal notification bell',
  },
] as const;

export const NotificationsCenterSection: React.FC<NotificationsCenterSectionProps> = ({
  notifications,
  unreadCount,
  preferences,
  activeCategory,
  isLoading,
  isSavingPreferences,
  onCategoryChange,
  onMarkRead,
  onMarkAllRead,
  onTogglePreference,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      {/* Live Notifications Feed */}
      <Card padding="none" className="lg:col-span-2 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            className="flex items-center gap-1.5 flex-wrap"
            role="group"
            aria-label="Filter notifications by category"
          >
            {FILTER_OPTIONS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => onCategoryChange(key)}
                className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
                  activeCategory === key
                    ? 'bg-[#0046AD] text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={unreadCount === 0}
            onClick={onMarkAllRead}
            leftIcon={<CheckCheck className="w-3.5 h-3.5" />}
          >
            Mark All Read
          </Button>
        </div>

        {isLoading ? (
          <div className="p-5">
            <LoadingState variant="skeleton" rows={3} label="Loading notifications…" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-6">
            <EmptyState
              compact
              icon={<Bell className="w-5 h-5" />}
              title="No notifications match this filter"
              description="Transfers, loan decisions, utility bill receipts, yield distributions, and KYC updates appear here in real time."
            />
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((item) => (
              <li
                key={item.id}
                className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 transition-colors ${
                  item.isRead
                    ? 'bg-transparent'
                    : 'bg-blue-50/50 dark:bg-blue-950/25'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-[#0046AD] dark:text-blue-400">
                      {formatNotificationCategoryLabel(item.category)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatStatementDateTime(item.createdAt)}
                    </span>
                    {item.reference && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{item.reference}</span>
                      </>
                    )}
                    {item.emailStatus && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Email: {item.emailStatus === 'accepted' ? 'Submitted' : item.emailStatus}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {item.message}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-start">
                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(item, false)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Mark Read</span>
                    </button>
                  )}
                  {item.actionUrl && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(item, true)}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      Open
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Transactional Email & Alert Preferences */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
          <h2 className="text-sm font-bold text-[#001B40] dark:text-white">
            Alert &amp; Email Receipt Preferences
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Choose which transactional receipts and account alerts are delivered to your verified email address. Security and compliance updates remain protected.
        </p>

        {preferences ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {PREFERENCE_ITEMS.map((pref) => {
              const checked = preferences[pref.key];
              return (
                <label
                  key={pref.key}
                  className="py-3 flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {pref.label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {pref.desc}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={isSavingPreferences}
                    onChange={() => onTogglePreference(pref.key)}
                    className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD] cursor-pointer shrink-0"
                  />
                </label>
              );
            })}
          </div>
        ) : (
          <LoadingState variant="skeleton" rows={3} compact label="Loading preferences…" />
        )}
      </Card>
    </div>
  );
};
