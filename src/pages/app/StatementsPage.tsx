/**
 * Beyond Financials - Customer Account Statements & Live Notifications Center
 * Route: /app/statements
 *
 * Capabilities:
 * - Official monthly NGN wallet ledger statement with opening/closing reconciliation & SHA-256 checksum
 * - Client-side transaction search, debit/credit, and type filtering (without fabricating official balances)
 * - Authenticated formula-safe CSV export, print/PDF bank statement layout, and email summary delivery
 * - Official loan facility statement with amortization schedule, repayment history, and CSV export
 * - Live in-app notification center with category filtering, read state controls, and email alert preferences
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, FileSpreadsheet, FileText } from 'lucide-react';
import { AppShell } from '../../components/app/AppShell';
import { PageHeader } from '../../components/ui/PageHeader';
import { AlertBanner } from '../../components/ui/AlertBanner';
import {
  WalletStatementSection,
  WalletStatementKpiGrid,
} from '../../components/app/statements/WalletStatementSection';
import {
  LoanStatementSection,
  LoanSummaryOption,
} from '../../components/app/statements/LoanStatementSection';
import {
  NotificationFilterOption,
  NotificationsCenterSection,
} from '../../components/app/statements/NotificationsCenterSection';
import { useRouter } from '../../router/Router';
import { apiFetch } from '../../utils/apiSession';
import {
  CustomerNotification,
  LoanStatementDocument,
  MonthlyWalletStatement,
  NotificationPreferences,
} from '../../types/notificationsStatements';
import {
  getCurrentMonthIso,
  getRecentStatementMonths,
} from '../../utils/statementsViewModel';

export { WalletStatementKpiGrid };

type ActiveSection = 'wallet' | 'loans' | 'notifications';

function buildAuthHeaders(json = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

export const StatementsPage: React.FC = () => {
  const { navigate } = useRouter();
  const initialTab = useMemo<ActiveSection>(() => {
    if (typeof window === 'undefined') return 'wallet';
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'loans' || tab === 'notifications') return tab;
    return 'wallet';
  }, []);

  const [activeSection, setActiveSection] = useState<ActiveSection>(initialTab);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Wallet Statement State
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthIso());
  const [walletStatement, setWalletStatement] = useState<MonthlyWalletStatement | null>(null);
  const [walletLoading, setWalletLoading] = useState<boolean>(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [isExportingCsv, setIsExportingCsv] = useState<boolean>(false);
  const [isEmailingStatement, setIsEmailingStatement] = useState<boolean>(false);

  // Loan Statements State
  const [loanOptions, setLoanOptions] = useState<LoanSummaryOption[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [loanStatement, setLoanStatement] = useState<LoanStatementDocument | null>(null);
  const [loansLoading, setLoansLoading] = useState<boolean>(false);
  const [loanDocLoading, setLoanDocLoading] = useState<boolean>(false);
  const [loanError, setLoanError] = useState<string | null>(null);

  // Notifications & Preferences State
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [notifCategory, setNotifCategory] = useState<NotificationFilterOption>('ALL');
  const [notifLoading, setNotifLoading] = useState<boolean>(false);
  const [isSavingPrefs, setIsSavingPrefs] = useState<boolean>(false);

  const recentMonths = useMemo(() => getRecentStatementMonths(6), []);

  const fetchWalletStatement = useCallback(async (month: string) => {
    setWalletLoading(true);
    setWalletError(null);
    try {
      const res = await apiFetch(`/api/statements/wallet?month=${encodeURIComponent(month)}`, {
        headers: buildAuthHeaders(false),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        setWalletStatement(null);
        setWalletError(payload.message || 'Unable to load monthly wallet statement.');
        return;
      }
      setWalletStatement(payload.data as MonthlyWalletStatement);
    } catch {
      setWalletError('Unable to reach the statement service right now.');
    } finally {
      setWalletLoading(false);
    }
  }, []);

  const fetchLoanOptions = useCallback(async () => {
    setLoansLoading(true);
    setLoanError(null);
    try {
      const res = await apiFetch('/api/loans/overview', { headers: buildAuthHeaders(false) });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load loan facilities.');
      }
      const loans = (payload.data?.loans || []) as LoanSummaryOption[];
      setLoanOptions(loans);
      setSelectedLoanId((prev) => (prev && loans.some((l) => l.id === prev) ? prev : loans[0]?.id || ''));
    } catch (err) {
      setLoanError(err instanceof Error ? err.message : 'Unable to load credit facilities.');
    } finally {
      setLoansLoading(false);
    }
  }, []);

  const fetchLoanStatement = useCallback(async (loanId: string) => {
    if (!loanId) {
      setLoanStatement(null);
      return;
    }
    setLoanDocLoading(true);
    setLoanError(null);
    try {
      const res = await apiFetch(`/api/statements/loans/${encodeURIComponent(loanId)}`, {
        headers: buildAuthHeaders(false),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load loan statement.');
      }
      setLoanStatement(payload.data as LoanStatementDocument);
    } catch (err) {
      setLoanError(err instanceof Error ? err.message : 'Unable to load loan statement.');
      setLoanStatement(null);
    } finally {
      setLoanDocLoading(false);
    }
  }, []);

  const fetchNotifications = useCallback(async (filter: NotificationFilterOption) => {
    setNotifLoading(true);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (filter === 'UNREAD') {
        params.set('unreadOnly', 'true');
      } else if (filter !== 'ALL') {
        params.set('category', filter);
      }
      const res = await apiFetch(`/api/notifications?${params.toString()}`, {
        headers: buildAuthHeaders(false),
      });
      const payload = await res.json();
      if (res.ok && payload.success) {
        setNotifications(payload.data.notifications || []);
        setUnreadCount(Number(payload.data.unreadCount || 0));
        if (payload.data.preferences) {
          setPreferences(payload.data.preferences as NotificationPreferences);
        }
      }
    } finally {
      setNotifLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeSection === 'wallet') {
      fetchWalletStatement(selectedMonth);
    }
  }, [activeSection, selectedMonth, fetchWalletStatement]);

  useEffect(() => {
    if (activeSection === 'loans') {
      fetchLoanOptions();
    }
  }, [activeSection, fetchLoanOptions]);

  useEffect(() => {
    if (activeSection === 'loans' && selectedLoanId) {
      fetchLoanStatement(selectedLoanId);
    }
  }, [activeSection, selectedLoanId, fetchLoanStatement]);

  useEffect(() => {
    if (activeSection === 'notifications') {
      fetchNotifications(notifCategory);
    }
  }, [activeSection, notifCategory, fetchNotifications]);

  const triggerAuthenticatedCsvDownload = async (url: string, fallbackFileName: string) => {
    setIsExportingCsv(true);
    setNotice(null);
    try {
      const res = await apiFetch(url, { headers: buildAuthHeaders(false) });
      if (!res.ok) {
        let message = 'Unable to export CSV statement.';
        try {
          const json = await res.json();
          if (json?.message) message = json.message;
        } catch {
          // ignore JSON parse failure on non-JSON error
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const disp = res.headers.get('content-disposition') || '';
      const match = disp.match(/filename="([^"]+)"/i);
      const filename = match?.[1] || fallbackFileName;
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      setNotice({ type: 'success', text: `Downloaded ${filename}` });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export CSV statement.',
      });
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleEmailWalletStatement = async () => {
    setIsEmailingStatement(true);
    setNotice(null);
    try {
      const res = await apiFetch('/api/statements/wallet/email', {
        method: 'POST',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ month: selectedMonth }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not queue statement email.');
      }
      setNotice({ type: 'success', text: payload.message });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not queue statement email.',
      });
    } finally {
      setIsEmailingStatement(false);
    }
  };

  const handleMarkNotificationRead = async (item: CustomerNotification, openLink = false) => {
    if (!item.isRead) {
      const res = await apiFetch(`/api/notifications/${encodeURIComponent(item.id)}/read`, {
        method: 'PATCH',
        headers: buildAuthHeaders(false),
      });
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      }
    }
    if (openLink && item.actionUrl) {
      navigate(item.actionUrl);
    }
  };

  const handleMarkAllRead = async () => {
    const res = await apiFetch('/api/notifications/read-all', {
      method: 'POST',
      headers: buildAuthHeaders(false),
    });
    const payload = await res.json();
    if (res.ok && payload.success) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      setNotice({ type: 'success', text: payload.message });
    }
  };

  const handleTogglePreference = async (
    key: keyof Omit<NotificationPreferences, 'userId' | 'updatedAt'>
  ) => {
    if (!preferences) return;
    const nextValue = !preferences[key];
    setPreferences({ ...preferences, [key]: nextValue });
    setIsSavingPrefs(true);
    try {
      const res = await apiFetch('/api/notifications/preferences', {
        method: 'PUT',
        headers: buildAuthHeaders(true),
        body: JSON.stringify({ [key]: nextValue }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to save preference.');
      }
      setPreferences(payload.data.preferences as NotificationPreferences);
      setNotice({ type: 'success', text: 'Notification preferences updated.' });
    } catch (err) {
      setPreferences({ ...preferences, [key]: !nextValue });
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save preference.',
      });
    } finally {
      setIsSavingPrefs(false);
    }
  };

  const sectionTabs = (
    <div
      role="tablist"
      aria-label="Statements and alerts views"
      className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 overflow-x-auto max-w-full"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeSection === 'wallet'}
        onClick={() => {
          setActiveSection('wallet');
          setNotice(null);
        }}
        className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
          activeSection === 'wallet'
            ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
        }`}
      >
        <FileSpreadsheet className="w-3.5 h-3.5" />
        <span>Wallet Statement</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeSection === 'loans'}
        onClick={() => {
          setActiveSection('loans');
          setNotice(null);
        }}
        className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
          activeSection === 'loans'
            ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
        }`}
      >
        <FileText className="w-3.5 h-3.5" />
        <span>Loan Statements</span>
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeSection === 'notifications'}
        onClick={() => {
          setActiveSection('notifications');
          setNotice(null);
        }}
        className={`min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
          activeSection === 'notifications'
            ? 'bg-white dark:bg-[#0046AD] text-[#001B40] dark:text-white shadow-2xs'
            : 'text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
        }`}
      >
        <Bell className="w-3.5 h-3.5" />
        <span>
          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}
        </span>
      </button>
    </div>
  );

  return (
    <AppShell activeTab="statements">
      <div className="space-y-6">
        <PageHeader
          className="no-print"
          eyebrow="Account Governance"
          title="Statements & Alerts"
          subtitle="Review reconciled monthly NGN wallet and credit statements, export verified CSV or print/PDF copies, and manage account alerts."
          actions={sectionTabs}
        />

        {notice && (
          <AlertBanner
            className="no-print"
            variant={notice.type === 'success' ? 'success' : 'error'}
            onDismiss={() => setNotice(null)}
          >
            {notice.text}
          </AlertBanner>
        )}

        {activeSection === 'wallet' && (
          <WalletStatementSection
            selectedMonth={selectedMonth}
            recentMonths={recentMonths}
            statement={walletStatement}
            isLoading={walletLoading}
            error={walletError}
            isExportingCsv={isExportingCsv}
            isEmailing={isEmailingStatement}
            onSelectMonth={setSelectedMonth}
            onRefresh={() => fetchWalletStatement(selectedMonth)}
            onEmailStatement={handleEmailWalletStatement}
            onDownloadCsv={() =>
              triggerAuthenticatedCsvDownload(
                `/api/statements/wallet/csv?month=${encodeURIComponent(selectedMonth)}`,
                `beyond-wallet-statement-${selectedMonth}.csv`
              )
            }
            onPrint={() => window.print()}
          />
        )}

        {activeSection === 'loans' && (
          <LoanStatementSection
            loanOptions={loanOptions}
            selectedLoanId={selectedLoanId}
            loanStatement={loanStatement}
            isLoading={loansLoading || loanDocLoading}
            error={loanError}
            isExportingCsv={isExportingCsv}
            onSelectLoan={setSelectedLoanId}
            onRetry={() => {
              if (selectedLoanId) {
                fetchLoanStatement(selectedLoanId);
              } else {
                fetchLoanOptions();
              }
            }}
            onDownloadCsv={(loanId, reference) =>
              triggerAuthenticatedCsvDownload(
                `/api/statements/loans/${encodeURIComponent(loanId)}/csv`,
                `beyond-loan-statement-${reference}.csv`
              )
            }
            onPrint={() => window.print()}
          />
        )}

        {activeSection === 'notifications' && (
          <NotificationsCenterSection
            notifications={notifications}
            unreadCount={unreadCount}
            preferences={preferences}
            activeCategory={notifCategory}
            isLoading={notifLoading}
            isSavingPreferences={isSavingPrefs}
            onCategoryChange={setNotifCategory}
            onMarkRead={handleMarkNotificationRead}
            onMarkAllRead={handleMarkAllRead}
            onTogglePreference={handleTogglePreference}
          />
        )}
      </div>
    </AppShell>
  );
};
