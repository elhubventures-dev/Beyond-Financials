import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  CircleDashed,
  Loader2,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Link } from '../../../router/Router';
import { Badge } from '../../ui/Badge';
import { Card } from '../../ui/Card';
import { UserAvatar } from '../../ui/UserAvatar';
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
  onUploadAvatar?: (
    imageBase64: string,
    mimeType: string
  ) => Promise<{ success: boolean; message: string }>;
  onRemoveAvatar?: () => Promise<{ success: boolean; message: string }>;
}

const ACCEPTED_FILE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SOURCE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB before client-side resize
const AVATAR_OUTPUT_PX = 320;

async function prepareSquareAvatar(file: File): Promise<{ base64: string; mimeType: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode the selected image file.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_OUTPUT_PX;
    canvas.height = AVATAR_OUTPUT_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Image processing is unavailable in this browser.');
    }

    // Center square crop so portraits look sharp inside circular avatars
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, AVATAR_OUTPUT_PX, AVATAR_OUTPUT_PX);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_OUTPUT_PX, AVATAR_OUTPUT_PX);

    const outputMime = 'image/jpeg';
    const dataUrl = canvas.toDataURL(outputMime, 0.86);
    const base64 = dataUrl.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    return { base64, mimeType: outputMime };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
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
  onUploadAvatar,
  onRemoveAvatar,
}) => {
  const completion = computeProfileCompletion(user, kycDossier);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUpdatingAvatar, setIsUpdatingAvatar] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleOpenFilePicker = () => {
    if (isUpdatingAvatar) return;
    setAvatarFeedback(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onUploadAvatar) return;

    setAvatarFeedback(null);

    if (!ACCEPTED_FILE_TYPES.has(file.type)) {
      setAvatarFeedback({
        type: 'error',
        text: 'Please choose a JPG, PNG, or WebP photo.',
      });
      return;
    }

    if (file.size > MAX_SOURCE_FILE_BYTES) {
      setAvatarFeedback({
        type: 'error',
        text: 'Image is too large. Please select a photo under 10 MB.',
      });
      return;
    }

    setIsUpdatingAvatar(true);
    try {
      const prepared = await prepareSquareAvatar(file);
      const res = await onUploadAvatar(prepared.base64, prepared.mimeType);
      setAvatarFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } catch (err) {
      setAvatarFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to process selected photo.',
      });
    } finally {
      setIsUpdatingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!onRemoveAvatar || isUpdatingAvatar) return;
    setAvatarFeedback(null);
    setIsUpdatingAvatar(true);
    try {
      const res = await onRemoveAvatar();
      setAvatarFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setIsUpdatingAvatar(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Identity Snapshot Card */}
      <Card padding="md" className="space-y-5">
        <div className="text-center space-y-3">
          {/* Interactive Profile Picture Upload */}
          <div className="relative inline-block mx-auto">
            <button
              type="button"
              onClick={handleOpenFilePicker}
              disabled={isUpdatingAvatar || !onUploadAvatar}
              aria-label={user.avatarUrl ? 'Change profile picture' : 'Add profile picture'}
              className="group relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#0046AD] cursor-pointer disabled:cursor-default"
            >
              <UserAvatar
                firstName={user.firstName}
                lastName={user.lastName}
                avatarUrl={user.avatarUrl}
                alt={`${user.firstName} ${user.lastName} profile picture`}
                className="w-20 h-20 rounded-full bg-[#001B40] dark:bg-[#0046AD] text-white text-2xl font-display font-bold shadow-sm ring-2 ring-slate-200 dark:ring-slate-700"
              />
              {onUploadAvatar && (
                <span
                  className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#0046AD] group-hover:bg-blue-700 text-white border-2 border-white dark:border-[#0C172B] shadow-sm flex items-center justify-center transition-colors"
                  aria-hidden="true"
                >
                  {isUpdatingAvatar ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                </span>
              )}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="Upload profile picture"
            />
          </div>

          {onUploadAvatar && (
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleOpenFilePicker}
                disabled={isUpdatingAvatar}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-[#0046AD] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-950/80 transition-colors cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{user.avatarUrl ? 'Change Photo' : 'Add Profile Picture'}</span>
              </button>
              {user.avatarUrl && onRemoveAvatar && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  disabled={isUpdatingAvatar}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          )}

          {avatarFeedback && (
            <div
              role={avatarFeedback.type === 'error' ? 'alert' : 'status'}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                avatarFeedback.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {avatarFeedback.type === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{avatarFeedback.text}</span>
            </div>
          )}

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
