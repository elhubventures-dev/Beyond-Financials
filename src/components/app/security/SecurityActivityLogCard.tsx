import React, { useMemo, useState } from 'react';
import { Clock, Info, RefreshCw } from 'lucide-react';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { LoadingState } from '../../ui/LoadingState';
import { SecurityEvent } from '../../../types/auth';
import {
  SecurityEventCategory,
  filterSecurityEvents,
  formatSecurityEventDescription,
} from '../../../utils/profileSecurityViewModel';

interface SecurityActivityLogCardProps {
  events: SecurityEvent[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const CATEGORY_TABS: ReadonlyArray<[SecurityEventCategory, string]> = [
  ['ALL', 'All Events'],
  ['SIGN_IN', 'Sign-Ins'],
  ['PASSKEYS', 'Passkeys'],
  ['CREDENTIALS_SESSIONS', 'Password & Sessions'],
];

function eventBadgeProps(type: string): { variant: BadgeVariant; label: string } {
  switch (type) {
    case 'LOGIN_SUCCESS':
      return { variant: 'emerald', label: 'Login Success' };
    case 'WEBAUTHN_LOGIN_SUCCESS':
      return { variant: 'emerald', label: 'Biometric Login' };
    case 'LOGIN_FAILURE':
      return { variant: 'danger', label: 'Login Failed' };
    case 'WEBAUTHN_LOGIN_FAILURE':
      return { variant: 'danger', label: 'Biometric Failed' };
    case 'WEBAUTHN_CREDENTIAL_REGISTERED':
      return { variant: 'blue', label: 'Passkey Added' };
    case 'WEBAUTHN_CREDENTIAL_REVOKED':
      return { variant: 'amber', label: 'Passkey Removed' };
    case 'PASSWORD_CHANGED':
    case 'PASSWORD_RESET_COMPLETED':
      return { variant: 'blue', label: 'Password Changed' };
    case 'EMAIL_VERIFIED':
      return { variant: 'emerald', label: 'Email Verified' };
    case 'REGISTRATION_SUCCESS':
      return { variant: 'amber', label: 'Registered' };
    case 'SESSION_REVOKED':
      return { variant: 'slate', label: 'Session Revoked' };
    default:
      return { variant: 'slate', label: type.replace(/_/g, ' ') };
  }
}

function formatDateTime(isoDate: string): string {
  if (!isoDate) return '—';
  return new Date(isoDate).toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SecurityActivityLogCard: React.FC<SecurityActivityLogCardProps> = ({
  events,
  isLoading,
  error,
  onRefresh,
}) => {
  const [category, setCategory] = useState<SecurityEventCategory>('ALL');

  const filteredEvents = useMemo(
    () => filterSecurityEvents(events, category),
    [events, category]
  );

  return (
    <Card padding="lg" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-xl shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#001B40] dark:text-white">
              Security Activity Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Recent authentication, biometric passkey, password, and session events recorded on your account.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          isLoading={isLoading}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {/* Category Filter */}
      <div
        role="group"
        aria-label="Filter security activity log"
        className="flex items-center gap-1.5 flex-wrap"
      >
        {CATEGORY_TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setCategory(key)}
            className={`min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0046AD] ${
              category === key
                ? 'bg-[#0046AD] text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#001B40] dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <LoadingState variant="skeleton" rows={3} compact label="Loading security activity log…" />
      ) : error ? (
        <EmptyState
          compact
          title="Could Not Load Security Activity"
          description={error}
          action={
            <Button type="button" variant="outline" size="sm" onClick={onRefresh}>
              Retry
            </Button>
          }
        />
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          compact
          icon={<Clock className="w-5 h-5" />}
          title="No security events in this category"
          description="Sign-ins, passkey enrollments, password updates, and session revocations will appear here automatically."
        />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredEvents.map((evt) => {
            const badge = eventBadgeProps(evt.eventType);
            return (
              <li
                key={evt.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={badge.variant} size="sm">
                      {badge.label}
                    </Badge>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {formatSecurityEventDescription(evt)}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Recorded IP: {evt.ipAddress || 'Unavailable'}
                  </div>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                  {formatDateTime(evt.createdAt)}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <Info className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Activity logs record server-side authentication events and request IP addresses. Automated geographic location mapping and device risk scoring are not enabled.
        </p>
      </div>
    </Card>
  );
};
