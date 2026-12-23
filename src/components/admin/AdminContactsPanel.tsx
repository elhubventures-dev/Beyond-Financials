/**
 * Beyond Financials - Administrative Contact Enquiries Desk
 *
 * Connected directly to GET /api/admin/contacts and PATCH /api/admin/contacts/:id/status.
 * Supports live status triage (PENDING_REVIEW -> ROUTED -> RESOLVED), search, mobile cards,
 * and a clean message inspection modal.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Inbox,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { KpiGrid, StatCard } from '../ui/StatCard';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { apiFetch } from '../../utils/apiSession';
import {
  ContactEnquiryRecord,
  ContactEnquiryStatus,
  formatAdminDate,
  formatAdminTimestamp,
} from '../../utils/adminViewModel';

interface AdminContactsPanelProps {
  getAuthHeaders: () => Record<string, string>;
  hasAdminCredential: boolean;
  onRequireAuth: () => void;
  onErrorNotice?: (message: string | null) => void;
  onOpenCountChange?: (count: number) => void;
  refreshSignal?: number;
}

const STATUS_OPTIONS: Array<{ value: ContactEnquiryStatus | 'ALL'; label: string }> = [
  { value: 'ALL', label: 'All Enquiries' },
  { value: 'PENDING_REVIEW', label: 'Pending Review' },
  { value: 'ROUTED', label: 'Routed' },
  { value: 'RESOLVED', label: 'Resolved' },
];

export const AdminContactsPanel: React.FC<AdminContactsPanelProps> = ({
  getAuthHeaders,
  hasAdminCredential,
  onRequireAuth,
  onErrorNotice,
  onOpenCountChange,
  refreshSignal = 0,
}) => {
  const [contacts, setContacts] = useState<ContactEnquiryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ContactEnquiryStatus | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedContact, setSelectedContact] = useState<ContactEnquiryRecord | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const fetchContacts = useCallback(async () => {
    if (!hasAdminCredential) {
      onRequireAuth();
      return;
    }

    setIsLoading(true);
    setLocalError(null);
    try {
      const response = await apiFetch('/api/admin/contacts?limit=150', {
        headers: getAuthHeaders(),
      });

      if (response.status === 401 || response.status === 503) {
        onRequireAuth();
        const msg =
          response.status === 503
            ? 'Administrator access is not configured.'
            : 'Unauthorized: Please verify your administrator credentials.';
        setLocalError(msg);
        onErrorNotice?.(msg);
        return;
      }

      const payload = await response.json().catch(() => null);
      if (response.status === 403) {
        const msg = payload?.message || 'Access forbidden: administrator privileges required.';
        setLocalError(msg);
        onErrorNotice?.(msg);
        return;
      }

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to retrieve contact enquiries.');
      }

      const rows: ContactEnquiryRecord[] = Array.isArray(payload.data) ? payload.data : [];
      setContacts(rows);
      onErrorNotice?.(null);

      const openCount = rows.filter(
        (c) => c.status === 'PENDING_REVIEW' || c.status === 'ROUTED'
      ).length;
      onOpenCountChange?.(openCount);
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to load contact enquiries.');
    } finally {
      setIsLoading(false);
    }
  }, [getAuthHeaders, hasAdminCredential, onErrorNotice, onOpenCountChange, onRequireAuth]);

  useEffect(() => {
    fetchContacts();
  }, [fetchContacts, refreshSignal]);

  const stats = useMemo(() => {
    let pending = 0;
    let routed = 0;
    let resolved = 0;
    for (const item of contacts) {
      if (item.status === 'PENDING_REVIEW') pending += 1;
      else if (item.status === 'ROUTED') routed += 1;
      else if (item.status === 'RESOLVED') resolved += 1;
    }
    return {
      total: contacts.length,
      pending,
      routed,
      resolved,
    };
  }, [contacts]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contacts.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        item.id,
        item.firstName,
        item.lastName,
        item.email,
        item.phoneNumber || '',
        item.category,
        item.subject || '',
        item.message,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [contacts, searchQuery, statusFilter]);

  const handleUpdateStatus = async (id: string, nextStatus: ContactEnquiryStatus) => {
    setUpdatingId(id);
    setLocalError(null);
    setActionNotice(null);
    try {
      const response = await apiFetch(`/api/admin/contacts/${id}/status`, {
        method: 'PATCH',
        headers: getAuthHeaders(),
        body: JSON.stringify({ status: nextStatus }),
      });

      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to update contact enquiry status.');
      }

      const updated: ContactEnquiryRecord = payload.data;
      setContacts((prev) => {
        const nextList = prev.map((c) => (c.id === id ? updated : c));
        const openCount = nextList.filter(
          (c) => c.status === 'PENDING_REVIEW' || c.status === 'ROUTED'
        ).length;
        onOpenCountChange?.(openCount);
        return nextList;
      });
      setSelectedContact((prev) => (prev && prev.id === id ? updated : prev));
      setActionNotice(`Enquiry ${id} updated to ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to update enquiry status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const renderStatusBadge = (status: ContactEnquiryStatus) => {
    switch (status) {
      case 'PENDING_REVIEW':
        return <Badge variant="warning" size="sm">Pending Review</Badge>;
      case 'ROUTED':
        return <Badge variant="blue" size="sm">Routed</Badge>;
      case 'RESOLVED':
        return <Badge variant="success" size="sm">Resolved</Badge>;
      default:
        return <Badge variant="default" size="sm">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-5">
      {/* Standardized 4-Column KPI Strip */}
      <KpiGrid columns={4} label="Contact enquiries overview">
        <StatCard
          tone="brand"
          label="Total Enquiries"
          value={stats.total.toLocaleString()}
          icon={<Inbox />}
          badge={<Badge variant="blue" size="sm">Live Inbox</Badge>}
          subtext="Customer and partner submissions"
        />
        <StatCard
          label="Pending Review"
          value={stats.pending.toLocaleString()}
          icon={<Clock />}
          badge={
            <Badge variant={stats.pending > 0 ? 'warning' : 'success'} size="sm">
              {stats.pending > 0 ? 'Action Needed' : 'Clear'}
            </Badge>
          }
          subtext="New enquiries awaiting triage"
        />
        <StatCard
          label="Routed to Desk"
          value={stats.routed.toLocaleString()}
          icon={<Send />}
          badge={<Badge variant="info" size="sm">In Progress</Badge>}
          subtext="Assigned for operational follow-up"
        />
        <StatCard
          label="Resolved"
          value={stats.resolved.toLocaleString()}
          icon={<CheckCircle2 />}
          badge={<Badge variant="success" size="sm">Closed</Badge>}
          subtext="Completed enquiry threads"
        />
      </KpiGrid>

      {localError && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{localError}</span>
          </div>
          <button
            type="button"
            onClick={() => setLocalError(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="font-semibold hover:underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search sender name, email, category, subject, or message..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {STATUS_OPTIONS.map((opt) => {
              const active = statusFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setStatusFilter(opt.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                      : 'text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={fetchContacts}
              disabled={isLoading}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
          <span className="tabular-nums">
            Showing <strong className="text-[#001B40] dark:text-white">{filteredContacts.length}</strong>{' '}
            of {contacts.length} enquir{contacts.length === 1 ? 'y' : 'ies'}
          </span>
        </div>
      </div>

      {/* Contacts Table (Desktop) / Stacked Cards (Mobile) */}
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
        {isLoading && contacts.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-[#0046AD] dark:text-blue-400" />
            <p className="text-xs font-medium">Loading inbound contact enquiries...</p>
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-[#001B40] dark:text-white">
              No contact enquiries found
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {searchQuery || statusFilter !== 'ALL'
                ? 'Try clearing your active filter or search term.'
                : 'Inbound submissions from the Beyond Financials Contact page will appear here.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-[#081020] border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Sender</th>
                    <th className="py-3 px-4">Category &amp; Subject</th>
                    <th className="py-3 px-4">Message Preview</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Submitted</th>
                    <th className="py-3 px-4 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {filteredContacts.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => setSelectedContact(item)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group"
                    >
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#001B40] dark:text-white">
                          {item.firstName} {item.lastName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                          {item.email}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-[#001B40] dark:text-slate-100 capitalize">
                          {item.category.toLowerCase().replace(/_/g, ' ')}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px] mt-0.5">
                          {item.subject || item.id}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <p className="text-slate-600 dark:text-slate-300 line-clamp-2">
                          {item.message}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {renderStatusBadge(item.status)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {formatAdminDate(item.submittedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0046AD] dark:text-blue-400">
                          <span>Open</span>
                          <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredContacts.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setSelectedContact(item)}
                  className="w-full text-left p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                        {item.firstName} {item.lastName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                        {item.email}
                      </p>
                    </div>
                    {renderStatusBadge(item.status)}
                  </div>

                  <p className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 capitalize">
                    {item.category.toLowerCase().replace(/_/g, ' ')}
                    {item.subject ? ` · ${item.subject}` : ''}
                  </p>

                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {item.message}
                  </p>

                  <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono tabular-nums">{formatAdminDate(item.submittedAt)}</span>
                    <span className="inline-flex items-center font-semibold text-[#0046AD] dark:text-blue-400">
                      Open <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Contact Enquiry Detail & Status Triage Modal */}
      <Modal
        isOpen={Boolean(selectedContact)}
        onClose={() => setSelectedContact(null)}
        title={
          selectedContact
            ? `${selectedContact.firstName} ${selectedContact.lastName}`
            : 'Contact Enquiry'
        }
        subtitle={selectedContact ? `Enquiry Reference: ${selectedContact.id}` : undefined}
        maxWidth="lg"
      >
        {selectedContact && (
          <div className="space-y-5">
            <div className="bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-bold text-[#001B40] dark:text-white capitalize">
                    {selectedContact.category.toLowerCase().replace(/_/g, ' ')}
                  </span>
                  {renderStatusBadge(selectedContact.status)}
                </div>
                {selectedContact.subject && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                    Subject: {selectedContact.subject}
                  </p>
                )}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 sm:text-right">
                Submitted: {formatAdminTimestamp(selectedContact.submittedAt)}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 uppercase font-semibold mb-1">
                  <Mail className="w-3.5 h-3.5" /> Email
                </div>
                <p className="font-mono text-[#001B40] dark:text-slate-100 break-all">
                  {selectedContact.email}
                </p>
              </div>
              <div className="p-3 bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 uppercase font-semibold mb-1">
                  <Phone className="w-3.5 h-3.5" /> Phone
                </div>
                <p className="font-mono text-[#001B40] dark:text-slate-100">
                  {selectedContact.phoneNumber || 'Not provided'}
                </p>
              </div>
            </div>

            <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Enquiry Message
              </h4>
              <p className="text-sm text-[#001B40] dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                {selectedContact.message}
              </p>
            </div>

            {/* Triage Status Controls */}
            <div className="bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#001B40] dark:text-white">
                Update Triage Status
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                {(['PENDING_REVIEW', 'ROUTED', 'RESOLVED'] as ContactEnquiryStatus[]).map(
                  (statusOpt) => {
                    const isCurrent = selectedContact.status === statusOpt;
                    return (
                      <Button
                        key={statusOpt}
                        size="sm"
                        variant={isCurrent ? 'primary' : 'outline'}
                        disabled={isCurrent || updatingId === selectedContact.id}
                        isLoading={updatingId === selectedContact.id && !isCurrent}
                        onClick={() => handleUpdateStatus(selectedContact.id, statusOpt)}
                      >
                        {statusOpt === 'PENDING_REVIEW'
                          ? 'Mark Pending Review'
                          : statusOpt === 'ROUTED'
                            ? 'Mark Routed'
                            : 'Mark Resolved'}
                      </Button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <Button variant="ghost" size="md" onClick={() => setSelectedContact(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
