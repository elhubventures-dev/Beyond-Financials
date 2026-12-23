/**
 * Beyond Financials - Administrative Audit Trail Viewer
 *
 * Inspects system and administrative actions in real time with full light & dark theme parity.
 */

import React from 'react';
import { Activity, User } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { formatAdminTimestamp } from '../../utils/adminViewModel';

export interface AuditLogEntryView {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  targetId?: string;
  details?: Record<string, unknown>;
  level: 'INFO' | 'WARN' | 'SECURITY';
}

interface AdminAuditViewProps {
  logs: AuditLogEntryView[];
  isLoading: boolean;
}

export const AdminAuditView: React.FC<AdminAuditViewProps> = ({ logs, isLoading }) => {
  if (isLoading) {
    return (
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center animate-pulse">
        <p className="text-xs text-slate-500 dark:text-slate-400">Loading audit trail...</p>
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
        No administrative actions recorded yet.
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
      <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-[#081020] border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-[#001B40] dark:text-white uppercase tracking-wider flex items-center gap-2">
          <Activity className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
          Administrative &amp; Acquisition Audit Trail
        </h4>
        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          {logs.length} event{logs.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[400px] overflow-y-auto">
        {logs.map((log) => (
          <div
            key={log.id}
            className="p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors text-xs space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-[#001B40] dark:text-white">
                  {log.action}
                </span>
                <Badge
                  variant={
                    log.level === 'SECURITY'
                      ? 'rose'
                      : log.level === 'WARN'
                        ? 'warning'
                        : 'blue'
                  }
                  size="sm"
                >
                  {log.level}
                </Badge>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {formatAdminTimestamp(log.timestamp)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              <span className="inline-flex items-center gap-1">
                <User className="w-3 h-3 text-slate-400" />
                <span>Actor: {log.actor}</span>
              </span>
              {log.targetId && (
                <span>
                  Target:{' '}
                  <strong className="text-[#001B40] dark:text-slate-200">{log.targetId}</strong>
                </span>
              )}
            </div>

            {log.details && Object.keys(log.details).length > 0 && (
              <pre className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#081020] border border-slate-100 dark:border-slate-800/80 p-2 rounded-lg font-mono overflow-x-auto">
                {JSON.stringify(log.details, null, 2)}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
