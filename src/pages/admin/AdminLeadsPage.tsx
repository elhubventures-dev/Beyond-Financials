/**
 * Beyond Financials - Protected Administrative Leads, Contacts & Security Audit Desk
 * Route: /admin/leads (plus ?tab=contacts and ?tab=security)
 *
 * SCOPE:
 * - Pre-launch prospective user acquisition workspace (search, filter, status workflow, CSV export)
 * - Inbound Contact Enquiries triage queue (/api/admin/contacts)
 * - Live Security Audit Console (/api/admin/security-events & CSV export)
 * - Unified AdminShell navigation, responsive mobile cards, and full light/dark theme parity
 */

import React, { useState, useEffect, useCallback } from 'react';
import { AdminShell } from '../../components/admin/AdminShell';
import { LeadAnalyticsDashboard } from '../../components/admin/LeadAnalyticsDashboard';
import { LeadFiltersToolbar } from '../../components/admin/LeadFiltersToolbar';
import { LeadTable } from '../../components/admin/LeadTable';
import { LeadCardList } from '../../components/admin/LeadCardList';
import { LeadDetailDrawer } from '../../components/admin/LeadDetailDrawer';
import { AdminAuthModal } from '../../components/admin/AdminAuthModal';
import { AdminAuditView, AuditLogEntryView } from '../../components/admin/AdminAuditView';
import { SecurityAuditConsole } from '../../components/admin/SecurityAuditConsole';
import { AdminContactsPanel } from '../../components/admin/AdminContactsPanel';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../providers/AuthProvider';
import { useRouter } from '../../router/Router';
import { apiFetch } from '../../utils/apiSession';
import { AdminDeskId } from '../../utils/adminViewModel';
import {
  WaitlistLead,
  LeadFilterParams,
  LeadAnalyticsSummary,
  LeadStatus,
} from '../../types/domain';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';

type LeadsWorkspaceTab = 'leads' | 'contacts' | 'security';

function parseTabFromUrl(): LeadsWorkspaceTab {
  if (typeof window === 'undefined') return 'leads';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'security') return 'security';
  if (param === 'contacts') return 'contacts';
  return 'leads';
}

export const AdminLeadsPage: React.FC = () => {
  const { user: signedInUser, isLoading: authLoading } = useAuth();
  const { currentPath } = useRouter();

  const isRbacAdmin = Boolean(
    signedInUser?.roles?.some((role) => role === 'ADMIN' || role === 'SUPER_ADMIN')
  );

  // Authentication State (strictly in-memory, never persisted to browser storage)
  const [adminKey, setAdminKey] = useState<string>('');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem('bf_admin_key');
      } catch {
        // Ignore storage restrictions
      }
    }
  }, []);

  // Workspace Tab synced with URL query (?tab=leads|contacts|security)
  const [activeTab, setActiveTab] = useState<LeadsWorkspaceTab>(parseTabFromUrl);

  useEffect(() => {
    setActiveTab(parseTabFromUrl());
  }, [currentPath]);

  const handleTabChange = (nextTab: LeadsWorkspaceTab) => {
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      const targetUrl = nextTab === 'leads' ? '/admin/leads' : `/admin/leads?tab=${nextTab}`;
      if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
        window.history.replaceState({}, '', targetUrl);
      }
    }
  };

  // Leads & Analytics State
  const [leads, setLeads] = useState<WaitlistLead[]>([]);
  const [summary, setSummary] = useState<LeadAnalyticsSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntryView[]>([]);
  const [totalLeads, setTotalLeads] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Active Filters & Pagination
  const [filters, setFilters] = useState<LeadFilterParams>({
    q: '',
    status: 'ALL',
    interest: 'ALL',
    source: 'ALL',
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: 1,
    pageSize: 15,
  });

  // UI / Action State
  const [isLoadingLeads, setIsLoadingLeads] = useState<boolean>(false);
  const [isLoadingStats, setIsLoadingStats] = useState<boolean>(false);
  const [isLoadingAudit, setIsLoadingAudit] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [selectedLead, setSelectedLead] = useState<WaitlistLead | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState<boolean>(false);
  const [isAuditOpen, setIsAuditOpen] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [securityRefreshSignal, setSecurityRefreshSignal] = useState<number>(0);
  const [contactsRefreshSignal, setContactsRefreshSignal] = useState<number>(0);
  const [denialBadgeCount, setDenialBadgeCount] = useState<number>(0);
  const [openContactsCount, setOpenContactsCount] = useState<number>(0);

  const hasAdminCredential = Boolean(adminKey || isRbacAdmin);

  const getAuthHeaders = useCallback(() => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (!isRbacAdmin && adminKey) {
      headers['x-admin-key'] = adminKey;
    }
    return headers;
  }, [adminKey, isRbacAdmin]);

  // Fetch Leads List
  const fetchLeads = useCallback(async () => {
    if (authLoading) return;
    if (!hasAdminCredential) {
      setIsAuthModalOpen(true);
      return;
    }

    setIsLoadingLeads(true);
    setErrorMessage(null);

    try {
      const queryParams = new URLSearchParams();
      if (filters.q) queryParams.set('q', filters.q);
      if (filters.status && filters.status !== 'ALL') queryParams.set('status', filters.status);
      if (filters.interest && filters.interest !== 'ALL') queryParams.set('interest', filters.interest);
      if (filters.source && filters.source !== 'ALL') queryParams.set('source', filters.source);
      if (filters.sortBy) queryParams.set('sortBy', filters.sortBy);
      if (filters.sortOrder) queryParams.set('sortOrder', filters.sortOrder);
      if (filters.page) queryParams.set('page', String(filters.page));
      if (filters.pageSize) queryParams.set('pageSize', String(filters.pageSize));

      const response = await apiFetch(`/api/admin/leads?${queryParams.toString()}`, {
        headers: getAuthHeaders(),
      });

      if (response.status === 401 || response.status === 503) {
        setIsAuthModalOpen(true);
        throw new Error(
          response.status === 503
            ? 'Administrator access is not configured.'
            : 'Unauthorized: Please verify your administrator access credentials.'
        );
      }

      if (response.status === 403) {
        const forbiddenPayload = await response.json().catch(() => null);
        throw new Error(
          forbiddenPayload?.message || 'Access forbidden: administrator privileges required.'
        );
      }

      const result = await response.json();
      if (response.ok && result.success) {
        setLeads(result.data.leads || []);
        setTotalLeads(result.data.total || 0);
        setTotalPages(result.data.totalPages || 1);
      } else {
        throw new Error(result.message || 'Failed to fetch leads.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error communicating with lead management server.');
    } finally {
      setIsLoadingLeads(false);
    }
  }, [authLoading, hasAdminCredential, filters, getAuthHeaders]);

  // Fetch Analytics Summary
  const fetchSummary = useCallback(async () => {
    if (!hasAdminCredential) return;
    setIsLoadingStats(true);
    try {
      const response = await apiFetch('/api/admin/leads/stats', {
        headers: getAuthHeaders(),
      });
      const result = await response.json();
      if (response.ok && result.success) {
        setSummary(result.data);
      }
    } catch {
      // Handled gracefully by summary null fallback
    } finally {
      setIsLoadingStats(false);
    }
  }, [hasAdminCredential, getAuthHeaders]);

  // Fetch Audit Logs
  const fetchAuditLogs = useCallback(async () => {
    if (!hasAdminCredential) return;
    setIsLoadingAudit(true);
    try {
      const response = await apiFetch('/api/admin/audit-logs', {
        headers: getAuthHeaders(),
      });
      const result = await response.json();
      if (response.ok && result.success) {
        setAuditLogs(result.data || []);
      }
    } catch {
      // Handled gracefully
    } finally {
      setIsLoadingAudit(false);
    }
  }, [hasAdminCredential, getAuthHeaders]);

  useEffect(() => {
    if (activeTab === 'leads') {
      fetchLeads();
      fetchSummary();
    }
  }, [activeTab, fetchLeads, fetchSummary]);

  useEffect(() => {
    if (isAuditOpen) {
      fetchAuditLogs();
    }
  }, [isAuditOpen, fetchAuditLogs]);

  const handleFilterChange = (updated: Partial<LeadFilterParams>) => {
    setFilters((prev) => ({ ...prev, ...updated }));
  };

  const handleResetFilters = () => {
    setFilters({
      q: '',
      status: 'ALL',
      interest: 'ALL',
      source: 'ALL',
      sortBy: 'createdAt',
      sortOrder: 'desc',
      page: 1,
      pageSize: 15,
    });
  };

  const handleSelectLead = (lead: WaitlistLead) => {
    setSelectedLead(lead);
    setIsDetailOpen(true);
  };

  const handleStatusUpdate = async (leadId: string, newStatus: LeadStatus, note?: string) => {
    const response = await apiFetch(`/api/admin/leads/${leadId}/status`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status: newStatus, note }),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Failed to update lead status.');
    }

    setLeads((prev) => prev.map((l) => (l.id === leadId ? result.data : l)));
    setSelectedLead(result.data);
    fetchSummary();
  };

  const handleNotesUpdate = async (leadId: string, notes: string) => {
    const response = await apiFetch(`/api/admin/leads/${leadId}/notes`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ notes }),
    });

    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Failed to update lead notes.');
    }

    setLeads((prev) => prev.map((l) => (l.id === leadId ? result.data : l)));
    setSelectedLead(result.data);
  };

  const handleExportCSV = async () => {
    setIsExporting(true);
    try {
      const queryParams = new URLSearchParams();
      if (filters.q) queryParams.set('q', filters.q);
      if (filters.status && filters.status !== 'ALL') queryParams.set('status', filters.status);
      if (filters.interest && filters.interest !== 'ALL') queryParams.set('interest', filters.interest);
      if (filters.source && filters.source !== 'ALL') queryParams.set('source', filters.source);

      const response = await apiFetch(`/api/admin/leads/export?${queryParams.toString()}`, {
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        throw new Error('Failed to generate CSV export.');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `beyond-financials-leads-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to export CSV.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleRefreshActive = () => {
    if (activeTab === 'security') {
      setSecurityRefreshSignal((n) => n + 1);
    } else if (activeTab === 'contacts') {
      setContactsRefreshSignal((n) => n + 1);
    } else {
      fetchLeads();
      fetchSummary();
      if (isAuditOpen) fetchAuditLogs();
    }
  };

  const activeDesk: AdminDeskId =
    activeTab === 'security' ? 'security' : activeTab === 'contacts' ? 'contacts' : 'leads';

  const pageTitle =
    activeTab === 'security'
      ? 'Security Audit Console'
      : activeTab === 'contacts'
        ? 'Contact Enquiries'
        : 'Leads & Waitlist Pipeline';

  const pageSubtitle =
    activeTab === 'security'
      ? 'Real-time authentication telemetry, passkey lifecycle, and HTTP 403 access-denial audit trail'
      : activeTab === 'contacts'
        ? 'Inbound customer and partner support enquiries with server-audited triage status'
        : 'Pre-launch prospective user acquisition metrics, status workflow, and formula-safe CSV export';

  return (
    <AdminShell
      activeDesk={activeDesk}
      title={pageTitle}
      subtitle={pageSubtitle}
      hasAdminKey={Boolean(adminKey)}
      onOpenAuthModal={() => setIsAuthModalOpen(true)}
      badgeCounts={{
        openContacts: openContactsCount || undefined,
        securityDenials: denialBadgeCount || undefined,
      }}
      headerActions={
        <div className="flex items-center gap-2">
          {activeTab === 'leads' && (
            <>
              <button
                type="button"
                onClick={() => setIsAuditOpen((v) => !v)}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isAuditOpen
                    ? 'bg-[#001B40] dark:bg-[#0046AD] text-white border-transparent'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-[#001B40] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Activity className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Audit Log</span>
              </button>

              <button
                type="button"
                onClick={handleExportCSV}
                disabled={isExporting || isLoadingLeads}
                className="px-3 py-2 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {isExporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Export CSV</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleRefreshActive}
            disabled={isLoadingLeads}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingLeads ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Workspace Sub-Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Growth and Security Operations Views"
          className="flex items-center gap-2 overflow-x-auto pb-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'leads'}
            onClick={() => handleTabChange('leads')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'leads'
                ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                : 'bg-white dark:bg-[#0C172B] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Waitlist Leads</span>
            <span className="font-mono tabular-nums opacity-80">({totalLeads})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'contacts'}
            onClick={() => handleTabChange('contacts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'contacts'
                ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                : 'bg-white dark:bg-[#0C172B] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Contact Enquiries</span>
            {openContactsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-mono tabular-nums font-bold">
                {openContactsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'security'}
            onClick={() => handleTabChange('security')}
            className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'security'
                ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                : 'bg-white dark:bg-[#0C172B] text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Security Audit Console</span>
            {denialBadgeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono tabular-nums font-bold">
                {denialBadgeCount}
              </span>
            )}
          </button>
        </div>

        {/* Global Error Notice */}
        {errorMessage && (
          <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl text-xs text-rose-900 dark:text-rose-200 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Authentication / Server Notice</p>
              <p>{errorMessage}</p>
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="font-semibold underline text-rose-800 dark:text-rose-300 hover:text-rose-950 mt-1 cursor-pointer"
              >
                Enter Administrator Access Key
              </button>
            </div>
          </div>
        )}

        {/* Active Tab Content */}
        {activeTab === 'security' ? (
          <SecurityAuditConsole
            getAuthHeaders={getAuthHeaders}
            hasAdminCredential={hasAdminCredential}
            onRequireAuth={() => setIsAuthModalOpen(true)}
            onErrorNotice={setErrorMessage}
            onDenialCountChange={setDenialBadgeCount}
            refreshSignal={securityRefreshSignal}
          />
        ) : activeTab === 'contacts' ? (
          <AdminContactsPanel
            getAuthHeaders={getAuthHeaders}
            hasAdminCredential={hasAdminCredential}
            onRequireAuth={() => setIsAuthModalOpen(true)}
            onErrorNotice={setErrorMessage}
            onOpenCountChange={setOpenContactsCount}
            refreshSignal={contactsRefreshSignal}
          />
        ) : (
          <div className="space-y-5">
            {/* Analytics Overview Section */}
            <LeadAnalyticsDashboard
              summary={summary}
              isLoading={isLoadingStats}
              activeStatus={filters.status || 'ALL'}
              onFilterInterest={(int) => handleFilterChange({ interest: int, page: 1 })}
              onFilterStatus={(stat) =>
                handleFilterChange({ status: stat as LeadStatus | 'ALL', page: 1 })
              }
            />

            {/* Audit Log Panel (Toggleable) */}
            {isAuditOpen && <AdminAuditView logs={auditLogs} isLoading={isLoadingAudit} />}

            {/* Search and Filters Toolbar */}
            <LeadFiltersToolbar
              filters={filters}
              onFilterChange={handleFilterChange}
              onReset={handleResetFilters}
              totalResults={totalLeads}
            />

            {/* Lead Table (Desktop) / Card List (Mobile) */}
            <div>
              <div className="hidden md:block">
                <LeadTable
                  leads={leads}
                  isLoading={isLoadingLeads}
                  onSelectLead={handleSelectLead}
                />
              </div>
              <div className="block md:hidden">
                <LeadCardList
                  leads={leads}
                  isLoading={isLoadingLeads}
                  onSelectLead={handleSelectLead}
                />
              </div>
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 flex items-center justify-between shadow-2xs">
                <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  Page{' '}
                  <strong className="text-[#001B40] dark:text-white">{filters.page || 1}</strong> of{' '}
                  <strong className="text-[#001B40] dark:text-white">{totalPages}</strong>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={(filters.page || 1) <= 1 || isLoadingLeads}
                    onClick={() =>
                      handleFilterChange({ page: Math.max(1, (filters.page || 1) - 1) })
                    }
                    leftIcon={<ChevronLeft className="w-4 h-4" />}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={(filters.page || 1) >= totalPages || isLoadingLeads}
                    onClick={() => handleFilterChange({ page: (filters.page || 1) + 1 })}
                    rightIcon={<ChevronRight className="w-4 h-4" />}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lead Detail Modal */}
      <LeadDetailDrawer
        lead={selectedLead}
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedLead(null);
        }}
        onStatusUpdate={handleStatusUpdate}
        onNotesUpdate={handleNotesUpdate}
      />

      {/* Admin Authentication Modal */}
      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthenticated={(key) => {
          setAdminKey(key);
          setErrorMessage(null);
        }}
      />
    </AdminShell>
  );
};
