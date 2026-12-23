/**
 * Beyond Financials - Live Security Audit Console
 *
 * Dedicated tab inside the Admin Operations console providing real-time
 * visibility into security events, HTTP 403 ADMIN_ACCESS_DENIED trails,
 * multi-dimensional filtering, detail inspection drawer, responsive mobile cards,
 * and formula-safe CSV export.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Download,
  Fingerprint,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { KpiGrid, StatCard } from '../ui/StatCard';
import { Badge } from '../ui/Badge';
import { apiFetch } from '../../utils/apiSession';
import { SecurityEvent } from '../../types/auth';
import {
  SecurityEventDetailDrawer,
  formatEventLabel,
  getEventSeverity,
} from './SecurityEventDetailDrawer';

interface SecurityAuditConsoleProps {
  getAuthHeaders: () => Record<string, string>;
  hasAdminCredential: boolean;
  onRequireAuth: () => void;
  onErrorNotice?: (message: string | null) => void;
  onDenialCountChange?: (count: number) => void;
  refreshSignal?: number;
}

type CategoryPreset = 'ALL' | 'DENIALS' | 'AUTH_FAILURES' | 'PASSKEYS_SESSIONS' | 'ACCOUNT';

const EVENT_TYPE_OPTIONS: string[] = [
  'ADMIN_ACCESS_DENIED',
  'LOGIN_FAILURE',
  'ACCOUNT_LOCKED',
  'WEBAUTHN_LOGIN_FAILURE',
  'LOGIN_SUCCESS',
  'WEBAUTHN_LOGIN_SUCCESS',
  'WEBAUTHN_CREDENTIAL_REGISTERED',
  'WEBAUTHN_CREDENTIAL_REVOKED',
  'SESSION_CREATED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'REGISTRATION_SUCCESS',
  'LOGOUT',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_COMPLETED',
  'EMAIL_VERIFICATION_REQUESTED',
  'EMAIL_VERIFIED',
  'PHONE_VERIFIED',
  'ACCOUNT_UNLOCKED',
  'PROFILE_UPDATED',
  'SECURITY_SETTINGS_UPDATED',
];

const AUTH_FAILURE_SET = new Set([
  'LOGIN_FAILURE',
  'WEBAUTHN_LOGIN_FAILURE',
  'ACCOUNT_LOCKED',
]);

const PASSKEY_SESSION_SET = new Set([
  'WEBAUTHN_CREDENTIAL_REGISTERED',
  'WEBAUTHN_CREDENTIAL_REVOKED',
  'WEBAUTHN_LOGIN_SUCCESS',
  'WEBAUTHN_LOGIN_FAILURE',
  'SESSION_CREATED',
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'LOGIN_SUCCESS',
  'LOGOUT',
]);

const ACCOUNT_CHANGE_SET = new Set([
  'REGISTRATION_SUCCESS',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET_REQUESTED',
  'PASSWORD_RESET_COMPLETED',
  'EMAIL_VERIFICATION_REQUESTED',
  'EMAIL_VERIFIED',
  'PHONE_VERIFIED',
  'ACCOUNT_UNLOCKED',
  'PROFILE_UPDATED',
  'SECURITY_SETTINGS_UPDATED',
]);

export const SecurityAuditConsole: React.FC<SecurityAuditConsoleProps> = ({
  getAuthHeaders,
  hasAdminCredential,
  onRequireAuth,
  onErrorNotice,
  onDenialCountChange,
  refreshSignal = 0,
}) => {
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // Filters
  const [category, setCategory] = useState<CategoryPreset>('ALL');
  const [selectedEventType, setSelectedEventType] = useState<string>('ALL');
  const [actorFilter, setActorFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [limit, setLimit] = useState<number>(100);

  // Detail Drawer
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);

  const fetchSecurityEvents = useCallback(async () => {
    if (!hasAdminCredential) {
      onRequireAuth();
      return;
    }

    setIsLoading(true);
    setLocalError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      if (selectedEventType !== 'ALL') {
        params.set('eventType', selectedEventType);
      }
      if (actorFilter.trim()) {
        params.set('actorUserId', actorFilter.trim());
      }

      const response = await apiFetch(`/api/admin/security-events?${params.toString()}`, {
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
        const msg =
          payload?.message || 'Access forbidden: requires SECURITY_AUDIT_VIEW permission.';
        setLocalError(msg);
        onErrorNotice?.(msg);
        return;
      }

      if (!response.ok || !payload?.success) {
        throw new Error(payload?.message || 'Failed to retrieve security audit events.');
      }

      const loaded: SecurityEvent[] = Array.isArray(payload.data) ? payload.data : [];
      setEvents(loaded);
      onErrorNotice?.(null);

      // Only broadcast denial badge count when viewing unfiltered all-events feed
      if (selectedEventType === 'ALL' && !actorFilter.trim()) {
        const denials = loaded.filter((e) => e.eventType === 'ADMIN_ACCESS_DENIED').length;
        onDenialCountChange?.(denials);
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to load security audit events.';
      setLocalError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [
    actorFilter,
    getAuthHeaders,
    hasAdminCredential,
    limit,
    onDenialCountChange,
    onErrorNotice,
    onRequireAuth,
    selectedEventType,
  ]);

  useEffect(() => {
    fetchSecurityEvents();
  }, [fetchSecurityEvents, refreshSignal]);

  const stats = useMemo(() => {
    let denials = 0;
    let authFailures = 0;
    let passkeysAndSessions = 0;

    for (const evt of events) {
      if (evt.eventType === 'ADMIN_ACCESS_DENIED') denials += 1;
      if (AUTH_FAILURE_SET.has(evt.eventType)) authFailures += 1;
      if (PASSKEY_SESSION_SET.has(evt.eventType)) passkeysAndSessions += 1;
    }

    return {
      total: events.length,
      denials,
      authFailures,
      passkeysAndSessions,
    };
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((evt) => {
      if (category === 'DENIALS' && evt.eventType !== 'ADMIN_ACCESS_DENIED') return false;
      if (category === 'AUTH_FAILURES' && !AUTH_FAILURE_SET.has(evt.eventType)) return false;
      if (category === 'PASSKEYS_SESSIONS' && !PASSKEY_SESSION_SET.has(evt.eventType)) {
        return false;
      }
      if (category === 'ACCOUNT' && !ACCOUNT_CHANGE_SET.has(evt.eventType)) return false;

      if (!q) return true;
      const haystack = [
        evt.id,
        evt.eventType,
        evt.actorUserId || '',
        evt.targetUserId || '',
        evt.ipAddress || '',
        evt.userAgent || '',
        evt.metadata ? JSON.stringify(evt.metadata) : '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [category, events, searchQuery]);

  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setLocalError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(limit));
      const effectiveEventType =
        selectedEventType !== 'ALL'
          ? selectedEventType
          : category === 'DENIALS'
            ? 'ADMIN_ACCESS_DENIED'
            : '';
      if (effectiveEventType) params.set('eventType', effectiveEventType);
      if (actorFilter.trim()) params.set('actorUserId', actorFilter.trim());
      if (searchQuery.trim()) params.set('q', searchQuery.trim());

      const response = await apiFetch(`/api/admin/security-events/export?${params.toString()}`, {
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(errPayload?.message || 'Failed to generate security audit CSV export.');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `beyond-financials-security-events-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(anchor);
    } catch (err: any) {
      setLocalError(err?.message || 'Unable to export security audit events.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetFilters = () => {
    setCategory('ALL');
    setSelectedEventType('ALL');
    setActorFilter('');
    setSearchQuery('');
  };

  const hasActiveFilters =
    category !== 'ALL' ||
    selectedEventType !== 'ALL' ||
    actorFilter.trim().length > 0 ||
    searchQuery.trim().length > 0;

  const formatTimestamp = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString('en-US', {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const renderContextSummary = (evt: SecurityEvent) => {
    const meta = (evt.metadata || {}) as Record<string, unknown>;
    if (evt.eventType === 'ADMIN_ACCESS_DENIED') {
      const method = typeof meta.method === 'string' ? meta.method : '';
      const path = typeof meta.path === 'string' ? meta.path : '';
      const reqAccess = typeof meta.requiredAccess === 'string' ? meta.requiredAccess : '';
      return (
        <div className="space-y-0.5 min-w-0">
          <div className="font-mono text-xs font-semibold text-rose-700 dark:text-rose-300 truncate">
            {method ? `${method} ` : ''}
            {path || 'Restricted admin endpoint'}
          </div>
          {reqAccess && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
              Required: {reqAccess}
            </div>
          )}
        </div>
      );
    }

    const metaEntries = Object.entries(meta).slice(0, 2);
    return (
      <div className="space-y-0.5 min-w-0">
        <div className="text-xs text-slate-600 dark:text-slate-300 font-mono truncate">
          {evt.ipAddress || 'IP unavailable'}
        </div>
        {metaEntries.length > 0 ? (
          <div className="text-[11px] text-slate-400 font-mono truncate">
            {metaEntries.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
          </div>
        ) : (
          <div className="text-[11px] text-slate-400 truncate">
            {evt.userAgent || 'No client metadata'}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Standardized 4-Column KPI Strip */}
      <KpiGrid columns={4} label="Security audit overview">
        <StatCard
          tone="brand"
          label="Loaded Security Events"
          value={stats.total.toLocaleString()}
          icon={<ShieldCheck />}
          badge={<Badge variant="blue" size="sm">Window {limit}</Badge>}
          subtext="Real-time database audit stream"
        />
        <StatCard
          label="Access Denials (403)"
          value={stats.denials.toLocaleString()}
          icon={<ShieldAlert />}
          badge={
            <Badge variant={stats.denials > 0 ? 'rose' : 'success'} size="sm">
              {stats.denials > 0 ? 'Review' : 'Clear'}
            </Badge>
          }
          subtext="Blocked unauthorized admin calls"
        />
        <StatCard
          label="Auth Failures & Locks"
          value={stats.authFailures.toLocaleString()}
          icon={<AlertTriangle />}
          badge={
            <Badge variant={stats.authFailures > 0 ? 'warning' : 'default'} size="sm">
              Sign-in Risk
            </Badge>
          }
          subtext="Failed logins and account lockouts"
        />
        <StatCard
          label="Passkeys & Sessions"
          value={stats.passkeysAndSessions.toLocaleString()}
          icon={<Fingerprint />}
          badge={<Badge variant="info" size="sm">WebAuthn</Badge>}
          subtext="Credential and session lifecycle"
        />
      </KpiGrid>

      {/* Local Error Banner */}
      {localError && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>{localError}</span>
          </div>
          <button
            type="button"
            onClick={() => setLocalError(null)}
            className="text-rose-600 dark:text-rose-300 hover:underline font-semibold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter & Export Toolbar */}
      <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search actor ID, blocked path, IP address, event ID, or metadata..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
            />
          </div>

          <select
            aria-label="Filter by exact security event type"
            value={selectedEventType}
            onChange={(e) => {
              const next = e.target.value;
              setSelectedEventType(next);
              if (next === 'ADMIN_ACCESS_DENIED') {
                setCategory('DENIALS');
              } else if (next !== 'ALL') {
                setCategory('ALL');
              }
            }}
            className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
          >
            <option value="ALL">All Event Types</option>
            {EVENT_TYPE_OPTIONS.map((type) => (
              <option key={type} value={type}>
                {formatEventLabel(type)}
              </option>
            ))}
          </select>

          <select
            aria-label="Event window limit"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
            className="px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 text-[#001B40] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
          >
            <option value={50}>Latest 50</option>
            <option value={100}>Latest 100</option>
            <option value={200}>Latest 200</option>
          </select>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchSecurityEvents}
              disabled={isLoading}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#081020] hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-[#001B40] dark:text-slate-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={isExporting || isLoading}
              className="px-3.5 py-2 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Export Audit CSV</span>
            </button>
          </div>
        </div>

        {/* Quick Preset Row + Active Actor Chip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: 'All Events' },
                { id: 'DENIALS', label: 'Access Denials (403)' },
                { id: 'AUTH_FAILURES', label: 'Auth Failures' },
                { id: 'PASSKEYS_SESSIONS', label: 'Passkeys & Sessions' },
                { id: 'ACCOUNT', label: 'Account Changes' },
              ] as Array<{ id: CategoryPreset; label: string }>
            ).map((preset) => {
              const active = category === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setCategory(preset.id);
                    if (preset.id === 'DENIALS') {
                      setSelectedEventType('ADMIN_ACCESS_DENIED');
                    } else if (selectedEventType === 'ADMIN_ACCESS_DENIED') {
                      setSelectedEventType('ALL');
                    }
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? preset.id === 'DENIALS'
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#001B40] dark:bg-[#0046AD] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs">
            {actorFilter.trim() && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-300 font-mono font-semibold">
                <span>Actor: {actorFilter}</span>
                <button
                  type="button"
                  onClick={() => setActorFilter('')}
                  aria-label="Clear actor filter"
                  className="hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-slate-500 hover:text-[#0046AD] dark:hover:text-blue-400 cursor-pointer"
              >
                Reset filters
              </button>
            )}
            <span className="text-slate-400 font-mono tabular-nums whitespace-nowrap">
              {filteredEvents.length} shown
            </span>
          </div>
        </div>
      </div>

      {/* Audit Events: Desktop Table + Mobile Stacked Cards */}
      <div className="bg-white dark:bg-[#0C172B] rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
        {isLoading && events.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-[#0046AD] dark:text-blue-400" />
            <p className="text-xs font-medium">Loading live security audit trail...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-[#001B40] dark:text-white">
              No matching security events
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {hasActiveFilters
                ? 'Try clearing your search query or switching back to All Events to view the full audit window.'
                : 'Security events such as logins, passkey registrations, and blocked admin access attempts will appear here in real time.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-[#081020] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Event</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Context &amp; Target</th>
                    <th className="py-3 px-4 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {filteredEvents.map((evt) => {
                    const severity = getEventSeverity(evt.eventType);
                    const dotClass =
                      severity === 'CRITICAL'
                        ? 'bg-rose-500'
                        : severity === 'WARNING'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500';

                    return (
                      <tr
                        key={evt.id}
                        onClick={() => setSelectedEvent(evt)}
                        className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                      >
                        <td className="py-3 px-4 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatTimestamp(evt.createdAt)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${dotClass}`} />
                            <span
                              className={`font-bold ${
                                severity === 'CRITICAL'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : 'text-[#001B40] dark:text-white'
                              }`}
                            >
                              {formatEventLabel(evt.eventType)}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono text-slate-700 dark:text-slate-200">
                          {evt.actorUserId || (
                            <span className="text-slate-400 font-sans">Unauthenticated</span>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-xs">{renderContextSummary(evt)}</td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0046AD] dark:text-blue-400">
                            <span>Details</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredEvents.map((evt) => {
                const severity = getEventSeverity(evt.eventType);
                const badgeVariant =
                  severity === 'CRITICAL'
                    ? 'rose'
                    : severity === 'WARNING'
                      ? 'warning'
                      : 'success';

                return (
                  <button
                    key={evt.id}
                    type="button"
                    onClick={() => setSelectedEvent(evt)}
                    className="w-full text-left p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-bold truncate ${
                            severity === 'CRITICAL'
                              ? 'text-rose-700 dark:text-rose-300'
                              : 'text-[#001B40] dark:text-white'
                          }`}
                        >
                          {formatEventLabel(evt.eventType)}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {formatTimestamp(evt.createdAt)}
                        </p>
                      </div>
                      <Badge variant={badgeVariant} size="sm">
                        {severity}
                      </Badge>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-100 dark:border-slate-800/80 space-y-1">
                      <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
                        Actor: {evt.actorUserId || 'Unauthenticated'}
                      </p>
                      {renderContextSummary(evt)}
                    </div>

                    <div className="flex items-center justify-end text-xs font-semibold text-[#0046AD] dark:text-blue-400">
                      <span>Inspect Event</span>
                      <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Detail Slide-Over Drawer */}
      <SecurityEventDetailDrawer
        event={selectedEvent}
        isOpen={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        onFilterByActor={(actorId) => setActorFilter(actorId)}
      />
    </div>
  );
};
