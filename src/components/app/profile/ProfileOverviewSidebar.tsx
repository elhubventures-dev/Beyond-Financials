import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { Badge } from '../../ui/Badge';
import { Card } from '../../ui/Card';
import { UserProfile, UserRole } from '../../../types/auth';
import {
  KycDossier,
  formatKycStatusLabel,
  formatNgnAmount,
  formatTierShort,
} from '../../../types/kyc';
import { computeProfileCompletion } from '../../../utils/profileSecurityViewModel';
import { kycStatusBadgeVariant } from '../kyc/KycTierProgressSection';

interface ProfileOverviewSidebarProps {
  user: UserProfile;
  kycDossier: KycDossier | null;
  isLoadingKyc: boolean;
}

function formatPrimaryRoleLabel(roles: UserRole[]): string {
  if (roles.includes(UserRole.SUPER_ADMIN)) return 'Super Administrator';
  if (roles.includes(UserRole.ADMIN)) return 'Administrator';
  if (roles.includes(UserRole.COMPLIANCE)) return 'Compliance';
  if (roles.includes(UserRole.FINANCE)) return 'Finance';
  if (roles.includes(UserRole.SUPPORT)) return 'Support';
  if (roles.includes(UserRole.MERCHANT)) return 'Merchant';
  if (roles.includes(UserRole.AGENT)) return 'Agent';
  return 'Retail Customer';
}

function formatDate(iso: string | null): string {
  if (!iso) return 'Not recorded';
  return new Date(iso).toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return 'Not recorded';
  return new Date(iso).toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ProfileOverviewSidebar: React.FC<ProfileOverviewSidebarProps> = ({
  user,
  kycDossier,
  isLoadingKyc,
}) => {
  const completion = computeProfileCompletion(user, kycDossier);
  const initials = `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() || 'BF';

  return (
    <div className="space-y-5">
      {/* Identity Snapshot Card */}
      <Card padding="md" className="space-y-5">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-[#001B40] dark:bg-[#0046AD] text-white text-xl font-display font-bold flex items-center justify-center mx-auto shadow-xs">
            {initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[#001B40] dark:text-white truncate">
              {user.firstName} {user.lastName}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {user.email}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Badge
              variant={user.status === 'ACTIVE' ? 'emerald' : 'amber'}
              size="sm"
              dot
            >
              {user.status.replace(/_/g, ' ')}
            </Badge>
            <Badge variant="blue" size="sm">
              {formatPrimaryRoleLabel(user.roles)}
            </Badge>
            {kycDossier && (
              <Badge
                variant={kycStatusBadgeVariant(kycDossier.profile.status)}
                size="sm"
                dot
              >
                {`${formatTierShort(kycDossier.profile.currentTier)} · ${formatKycStatusLabel(
                  kycDossier.profile.status
                )}`}
              </Badge>
            )}
          </div>
        </div>

        {/* Read-Only Account Metadata */}
        <dl className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Account ID</dt>
            <dd className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[160px]" title={user.id}>
              {user.id}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Member Since</dt>
            <dd className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
              {formatDate(user.createdAt)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Last Sign-In</dt>
            <dd className="font-semibold text-slate-800 dark:text-slate-200 tabular-nums text-right">
              {formatDateTime(user.lastLoginAt)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Country / Timezone</dt>
            <dd className="font-semibold text-slate-800 dark:text-slate-200 text-right">
              {user.country} · {user.timezone}
            </dd>
          </div>
        </dl>
      </Card>

      {/* Profile Completion Indicator */}
      <Card padding="md" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
            <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
              Profile Completion
            </h3>
          </div>
          <span className="text-xs font-bold text-[#0046AD] dark:text-blue-400 tabular-nums">
            {completion.percent}%
          </span>
        </div>

        <div
          className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          role="progressbar"
          aria-valuenow={completion.percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Profile completion percentage"
        >
          <div
            className="h-full rounded-full bg-[#0046AD] dark:bg-blue-500 transition-all duration-300"
            style={{ width: `${completion.percent}%` }}
          />
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">
          {completion.completedCount} of {completion.totalCount} account profile checks complete.
        </p>

        <ul className="space-y-2.5">
          {completion.items.map((item) => (
            <li key={item.key} className="flex items-start gap-2.5 text-xs">
              {item.completed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <CircleDashed className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {item.detail}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {/* Live Identity & KYC Status Card */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0046AD] dark:text-blue-400" />
            <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
              Identity &amp; KYC Tier
            </h3>
          </div>
          {kycDossier && (
            <Badge variant={kycStatusBadgeVariant(kycDossier.profile.status)} size="sm" dot>
              {formatKycStatusLabel(kycDossier.profile.status)}
            </Badge>
          )}
        </div>

        {isLoadingKyc ? (
          <div className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
        ) : kycDossier ? (
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Active Tier</span>
              <span className="font-bold text-[#001B40] dark:text-white">
                {formatTierShort(kycDossier.profile.currentTier)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500 dark:text-slate-400">Daily Limit</span>
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                {formatNgnAmount(kycDossier.profile.limits.dailyTransactionLimitNgn)}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed pt-1">
              Residency, BVN/NIN, and document verification are managed in Identity &amp; KYC.
            </p>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Manage your CBN-aligned identity tier, BVN/NIN submission, and document uploads in the Identity &amp; KYC workspace.
          </p>
        )}

        <Link
          to="/app/kyc"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0046AD] dark:text-blue-400 hover:underline pt-1"
        >
          <span>Open Identity &amp; KYC</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </Card>
    </div>
  );
};
