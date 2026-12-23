import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Fingerprint,
  Info,
  Laptop,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { KpiGrid, StatCard } from '../../ui/StatCard';
import { AlertBanner } from '../../ui/AlertBanner';
import {
  SecurityRecommendation,
  buildSecurityRecommendations,
} from '../../../utils/profileSecurityViewModel';

export interface SecurityCenterKpiGridProps {
  emailVerified: boolean;
  email: string;
  passkeyCount: number | null;
  activeSessionsCount: number;
  isLoadingSessions: boolean;
  recentEventsCount: number;
  isLoadingEvents: boolean;
}

export const SecurityCenterKpiGrid: React.FC<SecurityCenterKpiGridProps> = ({
  emailVerified,
  email,
  passkeyCount,
  activeSessionsCount,
  isLoadingSessions,
  recentEventsCount,
  isLoadingEvents,
}) => {
  return (
    <KpiGrid columns={4} label="Account security posture overview">
      <StatCard
        tone="brand"
        label="Email Verification"
        value={emailVerified ? 'Verified' : 'Unverified'}
        badge={
          <Badge variant={emailVerified ? 'emerald' : 'amber'} size="sm" dot>
            {emailVerified ? 'Confirmed' : 'Action Needed'}
          </Badge>
        }
        subtext={email}
        icon={<Mail />}
      />
      <StatCard
        label="Biometric Passkeys"
        value={passkeyCount === null ? '—' : String(passkeyCount)}
        badge={
          <Badge variant={(passkeyCount ?? 0) > 0 ? 'emerald' : 'slate'} size="sm">
            {(passkeyCount ?? 0) > 0 ? 'WebAuthn Active' : 'Not Enrolled'}
          </Badge>
        }
        subtext="Hardware-bound FIDO2 / WebAuthn keys"
        icon={<Fingerprint />}
      />
      <StatCard
        label="Active Sessions"
        value={isLoadingSessions ? '—' : String(activeSessionsCount)}
        badge={
          <Badge variant={activeSessionsCount > 1 ? 'amber' : 'blue'} size="sm">
            {activeSessionsCount > 1 ? 'Multi-Session' : 'Current Only'}
          </Badge>
        }
        subtext={
          activeSessionsCount > 1
            ? `${activeSessionsCount - 1} other active ${
                activeSessionsCount - 1 === 1 ? 'session' : 'sessions'
              }`
            : 'No other browser sessions active'
        }
        icon={<Laptop />}
      />
      <StatCard
        label="Security Audit Events"
        value={isLoadingEvents ? '—' : String(recentEventsCount)}
        subtext="Recent authentication & credential log"
        icon={<Clock />}
      />
    </KpiGrid>
  );
};

interface SecurityPostureOverviewProps extends SecurityCenterKpiGridProps {
  isResendingVerification: boolean;
  verificationMessage: string | null;
  onDismissVerificationMessage: () => void;
  onResendVerification: () => void;
  onJumpToSection: (sectionId: string) => void;
}

export const SecurityPostureOverview: React.FC<SecurityPostureOverviewProps> = ({
  emailVerified,
  email,
  passkeyCount,
  activeSessionsCount,
  isLoadingSessions,
  recentEventsCount,
  isLoadingEvents,
  isResendingVerification,
  verificationMessage,
  onDismissVerificationMessage,
  onResendVerification,
  onJumpToSection,
}) => {
  const recommendations: SecurityRecommendation[] = buildSecurityRecommendations({
    emailVerified,
    passkeyCount,
    activeSessionsCount,
  });

  return (
    <div className="space-y-5">
      <SecurityCenterKpiGrid
        emailVerified={emailVerified}
        email={email}
        passkeyCount={passkeyCount}
        activeSessionsCount={activeSessionsCount}
        isLoadingSessions={isLoadingSessions}
        recentEventsCount={recentEventsCount}
        isLoadingEvents={isLoadingEvents}
      />

      {verificationMessage && (
        <AlertBanner
          variant="info"
          title="Email Verification"
          onDismiss={onDismissVerificationMessage}
        >
          {verificationMessage}
        </AlertBanner>
      )}

      <Card padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#001B40] dark:text-white">
                Security Recommendations
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live checklist derived from your current email verification, passkeys, and active sessions.
              </p>
            </div>
          </div>
        </div>

        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {recommendations.map((rec) => (
            <li
              key={rec.id}
              className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                {rec.status === 'complete' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : rec.status === 'action_needed' ? (
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#001B40] dark:text-white">
                    {rec.title}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {rec.description}
                  </p>
                </div>
              </div>

              <div className="shrink-0 self-start sm:self-center">
                {rec.actionKind === 'RESEND_EMAIL' && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    isLoading={isResendingVerification}
                    onClick={onResendVerification}
                  >
                    {rec.actionLabel}
                  </Button>
                )}
                {rec.actionKind === 'SCROLL_PASSKEYS' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onJumpToSection('security-passkeys')}
                  >
                    {rec.actionLabel}
                  </Button>
                )}
                {rec.actionKind === 'SCROLL_SESSIONS' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onJumpToSection('security-sessions')}
                  >
                    {rec.actionLabel}
                  </Button>
                )}
                {rec.actionKind === 'LINK_KYC' && (
                  <Link
                    to="/app/kyc"
                    className="inline-flex items-center min-h-[36px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#001B40] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {rec.actionLabel}
                  </Link>
                )}
                {rec.status === 'complete' && (
                  <Badge variant="emerald" size="sm">
                    Active
                  </Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
};
