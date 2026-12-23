/**
 * Beyond Financials - Security Event Detail Slide-Over Drawer
 *
 * Inspects full structured metadata for any security audit event,
 * with specialized access-denial breakdown for ADMIN_ACCESS_DENIED records,
 * actor quick-filtering, and one-click JSON copy.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Filter,
  Globe,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { SecurityEvent } from '../../types/auth';

interface SecurityEventDetailDrawerProps {
  event: SecurityEvent | null;
  isOpen: boolean;
  onClose: () => void;
  onFilterByActor: (actorUserId: string) => void;
}

export function getEventSeverity(eventType: string): 'CRITICAL' | 'WARNING' | 'INFO' {
  if (eventType === 'ADMIN_ACCESS_DENIED' || eventType === 'ACCOUNT_LOCKED') {
    return 'CRITICAL';
  }
  if (
    eventType === 'LOGIN_FAILURE' ||
    eventType === 'WEBAUTHN_LOGIN_FAILURE' ||
    eventType === 'SESSION_REVOKED' ||
    eventType === 'WEBAUTHN_CREDENTIAL_REVOKED'
  ) {
    return 'WARNING';
  }
  return 'INFO';
}

export function formatEventLabel(eventType: string): string {
  return eventType
    .split('_')
    .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
    .join(' ');
}

export const SecurityEventDetailDrawer: React.FC<SecurityEventDetailDrawerProps> = ({
  event,
  isOpen,
  onClose,
  onFilterByActor,
}) => {
  const [copiedKey, setCopiedKey] = useState<'id' | 'json' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !event) return null;

  const severity = getEventSeverity(event.eventType);
  const metadata = (event.metadata || {}) as Record<string, unknown>;
  const deniedPath = typeof metadata.path === 'string' ? metadata.path : null;
  const deniedMethod = typeof metadata.method === 'string' ? metadata.method : null;
  const requiredAccess =
    typeof metadata.requiredAccess === 'string' ? metadata.requiredAccess : null;
  const userRoles = Array.isArray(metadata.userRoles)
    ? metadata.userRoles.map((r) => String(r))
    : [];

  const handleCopy = async (text: string, key: 'id' | 'json') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const formattedLocal = new Date(event.createdAt).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const severityStyles =
    severity === 'CRITICAL'
      ? {
          icon: <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400" />,
          iconBg: 'bg-rose-50 dark:bg-rose-950/60',
          labelClass: 'text-rose-700 dark:text-rose-300',
          label: 'Critical Security Event',
        }
      : severity === 'WARNING'
        ? {
            icon: <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />,
            iconBg: 'bg-amber-50 dark:bg-amber-950/60',
            labelClass: 'text-amber-700 dark:text-amber-300',
            label: 'Security Warning',
          }
        : {
            icon: <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />,
            iconBg: 'bg-emerald-50 dark:bg-emerald-950/60',
            labelClass: 'text-emerald-700 dark:text-emerald-300',
            label: 'Audit Notice',
          };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Security event inspector"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-[#0C172B] h-full shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`p-2 rounded-xl shrink-0 ${severityStyles.iconBg}`}>
              {severityStyles.icon}
            </div>
            <div className="min-w-0">
              <p className={`text-[11px] font-bold uppercase tracking-wider ${severityStyles.labelClass}`}>
                {severityStyles.label}
              </p>
              <h3 className="text-base font-extrabold text-[#001B40] dark:text-white truncate">
                {formatEventLabel(event.eventType)}
              </h3>
              <div className="mt-1 flex items-center gap-2">
                <code className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {event.id}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(event.id, 'id')}
                  className="text-slate-400 hover:text-[#0046AD] dark:hover:text-blue-400 transition-colors cursor-pointer"
                  title="Copy Event ID"
                >
                  {copiedKey === 'id' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Access Denial Highlight Section */}
          {event.eventType === 'ADMIN_ACCESS_DENIED' && (
            <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-rose-800 dark:text-rose-300">
                  Access Denial Context
                </span>
                <span className="text-xs font-mono font-bold text-rose-700 dark:text-rose-300">
                  HTTP 403
                </span>
              </div>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-rose-700/80 dark:text-rose-300/70 font-semibold">
                    Blocked Endpoint
                  </dt>
                  <dd className="mt-0.5 font-mono font-bold text-rose-950 dark:text-white break-all">
                    {deniedMethod ? `${deniedMethod} ` : ''}
                    {deniedPath || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-rose-700/80 dark:text-rose-300/70 font-semibold">
                    Required Privilege
                  </dt>
                  <dd className="mt-0.5 font-mono font-bold text-rose-950 dark:text-white">
                    {requiredAccess || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-rose-700/80 dark:text-rose-300/70 font-semibold">
                    Caller Assigned Roles
                  </dt>
                  <dd className="mt-0.5 font-mono text-rose-950 dark:text-slate-100">
                    {userRoles.length > 0 ? userRoles.join(', ') : 'None recorded'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {/* Core Event Attributes */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Event Record
            </h4>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Timestamp</span>
                </dt>
                <dd className="text-right">
                  <div className="font-semibold text-[#001B40] dark:text-white font-mono tabular-nums">
                    {formattedLocal}
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono">{event.createdAt}</div>
                </dd>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  <span>Actor User ID</span>
                </dt>
                <dd className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-semibold text-[#001B40] dark:text-white truncate">
                    {event.actorUserId || 'System / Unauthenticated'}
                  </span>
                  {event.actorUserId && (
                    <button
                      type="button"
                      onClick={() => {
                        onFilterByActor(event.actorUserId!);
                        onClose();
                      }}
                      className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 hover:bg-[#0046AD] hover:text-white text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Filter className="w-3 h-3" />
                      <span>Filter</span>
                    </button>
                  )}
                </dd>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  <span>Target User ID</span>
                </dt>
                <dd className="font-mono text-[#001B40] dark:text-slate-200 truncate">
                  {event.targetUserId || '—'}
                </dd>
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Source IP (Anonymized)</span>
                </dt>
                <dd className="font-mono font-semibold text-[#001B40] dark:text-white">
                  {event.ipAddress || '—'}
                </dd>
              </div>

              <div className="px-4 py-3 space-y-1">
                <dt className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
                  <Monitor className="w-3.5 h-3.5" />
                  <span>User Agent</span>
                </dt>
                <dd className="font-mono text-[11px] text-slate-600 dark:text-slate-300 break-words leading-relaxed">
                  {event.userAgent || '—'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Sanitized Metadata Payload */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Sanitized Metadata JSON
              </h4>
              <button
                type="button"
                onClick={() => handleCopy(JSON.stringify(metadata, null, 2), 'json')}
                className="text-xs font-semibold text-[#0046AD] dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                {copiedKey === 'json' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy JSON</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed border border-slate-800">
              {JSON.stringify(metadata, null, 2)}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
