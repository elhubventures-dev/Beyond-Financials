/**
 * Beyond Financials - Customer Profile Page
 * Route: /app/profile
 *
 * Allows updating only the attributes permitted by PATCH /api/auth/profile
 * (firstName, lastName, phone, country, timezone, locale) with inline validation,
 * dirty-state detection, and explicit confirmation dialog before saving.
 * Read-only identity fields (email, account ID, roles, status, verification state)
 * are clearly labeled and never implied to be editable here.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Info,
  Lock,
  Mail,
  Phone,
  RotateCcw,
  Save,
  Shield,
} from 'lucide-react';
import { AppShell } from '../../components/app/AppShell';
import { useAuth } from '../../providers/AuthProvider';
import { apiFetch } from '../../utils/apiSession';
import { PageHeader } from '../../components/ui/PageHeader';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Link } from '../../router/Router';
import { ProfileOverviewSidebar } from '../../components/app/profile/ProfileOverviewSidebar';
import { KycDossier } from '../../types/kyc';
import {
  PROFILE_COUNTRY_OPTIONS,
  PROFILE_LOCALE_OPTIONS,
  ProfileFormDraft,
  buildProfileDraftFromUser,
  diffProfileDraft,
  validateProfileDraft,
} from '../../utils/profileSecurityViewModel';

export const ProfilePage: React.FC = () => {
  const {
    user,
    updateProfile,
    uploadAvatar,
    removeAvatar,
    resendVerificationEmail,
    refreshSession,
  } = useAuth();

  const [draft, setDraft] = useState<ProfileFormDraft>(() =>
    user
      ? buildProfileDraftFromUser(user)
      : {
          firstName: '',
          lastName: '',
          phone: '',
          country: 'NG',
          timezone: 'Africa/Lagos',
          locale: 'en',
        }
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof ProfileFormDraft, string>>
  >({});

  const [kycDossier, setKycDossier] = useState<KycDossier | null>(null);
  const [isLoadingKyc, setIsLoadingKyc] = useState<boolean>(true);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);

  // Sync draft when user profile refreshes
  useEffect(() => {
    if (user) {
      setDraft(buildProfileDraftFromUser(user));
    }
  }, [user]);

  // Load live KYC summary for accurate profile identity display (graceful fallback on error)
  useEffect(() => {
    let active = true;
    if (!user) return undefined;

    setIsLoadingKyc(true);
    apiFetch('/api/kyc/status')
      .then((res) => res.json().then((payload) => ({ ok: res.ok, payload })))
      .then(({ ok, payload }) => {
        if (active && ok && payload?.success && payload?.data) {
          setKycDossier(payload.data as KycDossier);
        }
      })
      .catch(() => {
        // Non-blocking: sidebar renders a graceful fallback link to /app/kyc
      })
      .finally(() => {
        if (active) setIsLoadingKyc(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const pendingChanges = useMemo(
    () => (user ? diffProfileDraft(user, draft) : []),
    [user, draft]
  );

  const isDirty = pendingChanges.length > 0;

  if (!user) {
    return <AppShell activeTab="profile">{null}</AppShell>;
  }

  const updateField = <K extends keyof ProfileFormDraft>(
    key: K,
    value: ProfileFormDraft[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleCountryChange = (newCountryCode: string) => {
    const matched = PROFILE_COUNTRY_OPTIONS.find((c) => c.code === newCountryCode);
    setDraft((prev) => ({
      ...prev,
      country: newCountryCode,
      timezone: matched ? matched.timezone : prev.timezone,
    }));
    if (fieldErrors.country || fieldErrors.timezone) {
      setFieldErrors((prev) => ({ ...prev, country: undefined, timezone: undefined }));
    }
  };

  const handleDiscard = () => {
    setDraft(buildProfileDraftFromUser(user));
    setFieldErrors({});
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleRequestSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage(null);
    setErrorMessage(null);

    const validationErrors = validateProfileDraft(draft);
    setFieldErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setErrorMessage('Please correct the highlighted fields before saving.');
      return;
    }

    if (!isDirty) {
      setSuccessMessage('No profile changes to save.');
      return;
    }

    setIsConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await updateProfile({
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        phone: draft.phone.trim(),
        country: draft.country.trim().toUpperCase(),
        timezone: draft.timezone.trim(),
        locale: draft.locale.trim(),
      });

      if (res.success) {
        setIsConfirmOpen(false);
        setSuccessMessage('Your profile changes have been saved.');
      } else {
        setIsConfirmOpen(false);
        setErrorMessage(res.message);
      }
    } catch {
      setIsConfirmOpen(false);
      setErrorMessage('Failed to update profile. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setVerificationMessage(null);
    setIsResending(true);
    try {
      const result = await resendVerificationEmail();
      setVerificationMessage(result.message);
      if (result.emailVerification === 'skipped') {
        await refreshSession();
      }
    } catch {
      setVerificationMessage('Unable to request a verification email right now.');
    } finally {
      setIsResending(false);
    }
  };

  const countrySelectOptions = PROFILE_COUNTRY_OPTIONS.map((c) => ({
    value: c.code,
    label: c.name,
  }));

  const localeSelectOptions = PROFILE_LOCALE_OPTIONS.map((l) => ({
    value: l.value,
    label: l.label,
  }));

  return (
    <AppShell activeTab="profile">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Account Settings"
          title="Customer Profile"
          subtitle="Manage your personal contact details and localization preferences. Protected account identifiers remain read-only for security and audit integrity."
          actions={
            <Link
              to="/app/security"
              className="inline-flex items-center gap-2 min-h-[38px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0C172B] text-xs font-bold text-[#001B40] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <Shield className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
              <span>Security Center</span>
            </Link>
          }
        />

        {successMessage && (
          <AlertBanner variant="success" title="Profile Updated" onDismiss={() => setSuccessMessage(null)}>
            {successMessage}
          </AlertBanner>
        )}

        {errorMessage && (
          <AlertBanner variant="error" title="Could Not Save Profile" onDismiss={() => setErrorMessage(null)}>
            {errorMessage}
          </AlertBanner>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Snapshot, Completion, Live KYC */}
          <ProfileOverviewSidebar
            user={user}
            kycDossier={kycDossier}
            isLoadingKyc={isLoadingKyc}
            onUploadAvatar={uploadAvatar}
            onRemoveAvatar={removeAvatar}
          />

          {/* Right Column: Editable Form + Protected Read-Only Account Fields */}
          <div className="lg:col-span-2 space-y-6">
            {/* Editable Personal & Localization Form */}
            <Card padding="lg" className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                    Personal &amp; Contact Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Only the fields below can be updated directly from your profile settings.
                  </p>
                </div>
                {isDirty && (
                  <Badge variant="amber" size="sm" dot>
                    {pendingChanges.length} unsaved{' '}
                    {pendingChanges.length === 1 ? 'change' : 'changes'}
                  </Badge>
                )}
              </div>

              <form onSubmit={handleRequestSave} noValidate className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="profile-first-name"
                    label="First Name"
                    type="text"
                    required
                    value={draft.firstName}
                    error={fieldErrors.firstName}
                    onChange={(e) => updateField('firstName', e.target.value)}
                  />
                  <Input
                    id="profile-last-name"
                    label="Last Name"
                    type="text"
                    required
                    value={draft.lastName}
                    error={fieldErrors.lastName}
                    onChange={(e) => updateField('lastName', e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Input
                    id="profile-phone"
                    label="Phone Number"
                    type="tel"
                    required
                    placeholder="+2348012345678"
                    leftAdornment={<Phone className="w-4 h-4" />}
                    value={draft.phone}
                    error={fieldErrors.phone}
                    helperText={
                      user.phoneVerified
                        ? 'Phone number verified on file.'
                        : 'Saved as your contact number. Independent SMS phone verification is not yet enabled.'
                    }
                    onChange={(e) => updateField('phone', e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Select
                    id="profile-country"
                    label="Country"
                    value={draft.country}
                    options={countrySelectOptions}
                    error={fieldErrors.country}
                    onChange={(e) => handleCountryChange(e.target.value)}
                  />
                  <Input
                    id="profile-timezone"
                    label="Timezone (IANA)"
                    type="text"
                    required
                    placeholder="Africa/Lagos"
                    value={draft.timezone}
                    error={fieldErrors.timezone}
                    onChange={(e) => updateField('timezone', e.target.value)}
                  />
                  <Select
                    id="profile-locale"
                    label="Language Locale"
                    value={draft.locale}
                    options={localeSelectOptions}
                    error={fieldErrors.locale}
                    onChange={(e) => updateField('locale', e.target.value)}
                  />
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    disabled={!isDirty || isSubmitting}
                    onClick={handleDiscard}
                    leftIcon={<RotateCcw className="w-4 h-4" />}
                  >
                    Discard Changes
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={!isDirty || isSubmitting}
                    isLoading={isSubmitting}
                    leftIcon={<Save className="w-4 h-4" />}
                  >
                    Review &amp; Save Changes
                  </Button>
                </div>
              </form>
            </Card>

            {/* Protected Read-Only Account & Email Verification Card */}
            <Card padding="lg" className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                    Protected Account Identifiers (Read-Only)
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    These fields are locked from self-service editing to protect your audit trail and regulatory records.
                  </p>
                </div>
                <Badge variant="slate" size="sm">
                  <Lock className="w-3 h-3" /> Read-Only
                </Badge>
              </div>

              <div className="space-y-3">
                <Input
                  id="profile-email-readonly"
                  label="Primary Email Address"
                  type="email"
                  disabled
                  leftAdornment={<Mail className="w-4 h-4" />}
                  value={user.email}
                  helperText="Email address cannot be edited directly. Contact support for verified email-change assistance."
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Email Verification Status:
                    </span>
                    <Badge variant={user.emailVerified ? 'emerald' : 'amber'} size="sm" dot>
                      {user.emailVerified ? 'Verified' : 'Not Verified'}
                    </Badge>
                  </div>

                  {!user.emailVerified && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      isLoading={isResending}
                      onClick={handleResendVerification}
                    >
                      Send Verification Email
                    </Button>
                  )}
                </div>

                {verificationMessage && (
                  <AlertBanner variant="info" onDismiss={() => setVerificationMessage(null)}>
                    {verificationMessage}
                  </AlertBanner>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                <Info className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Date of birth, residential address, occupation, BVN/NIN, and identity documents are governed separately under{' '}
                  <Link to="/app/kyc" className="font-semibold text-[#0046AD] dark:text-blue-400 hover:underline">
                    Identity &amp; KYC
                  </Link>
                  .
                </p>
              </div>
            </Card>
          </div>
        </div>

        {/* Confirm Profile Update Dialog */}
        <ConfirmDialog
          isOpen={isConfirmOpen}
          onClose={() => setIsConfirmOpen(false)}
          onConfirm={handleConfirmSave}
          title="Confirm Profile Changes"
          description="Review the attributes you are updating on your Beyond Financials profile."
          confirmLabel="Save Changes"
          isConfirming={isSubmitting}
        >
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden text-xs">
            {pendingChanges.map((change) => (
              <li key={change.field} className="p-3 space-y-1 bg-slate-50/70 dark:bg-[#081020]">
                <div className="font-bold text-[#001B40] dark:text-white">{change.label}</div>
                <div className="flex flex-wrap items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="line-through opacity-75">{change.before}</span>
                  <span aria-hidden="true">→</span>
                  <span className="font-semibold text-[#0046AD] dark:text-blue-400">
                    {change.after}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </ConfirmDialog>
      </div>
    </AppShell>
  );
};
