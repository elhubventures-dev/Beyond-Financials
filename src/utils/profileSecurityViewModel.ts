/**
 * Beyond Financials - Phase 10 Customer Profile & Security Center View Model
 * Pure helpers for real profile completion scoring, editable-field validation & diffing,
 * password policy evaluation, honest user-agent formatting, security event filtering,
 * and actionable security recommendations strictly derived from live account state.
 */

import { SecurityEvent, UserProfile } from '../types/auth';
import { KycDossier, KycTier } from '../types/kyc';

export interface ProfileCountryOption {
  code: string;
  name: string;
  timezone: string;
}

export const PROFILE_COUNTRY_OPTIONS: readonly ProfileCountryOption[] = [
  { code: 'NG', name: 'Nigeria (+234)', timezone: 'Africa/Lagos' },
  { code: 'GH', name: 'Ghana (+233)', timezone: 'Africa/Accra' },
  { code: 'KE', name: 'Kenya (+254)', timezone: 'Africa/Nairobi' },
  { code: 'ZA', name: 'South Africa (+27)', timezone: 'Africa/Johannesburg' },
  { code: 'GB', name: 'United Kingdom (+44)', timezone: 'Europe/London' },
  { code: 'US', name: 'United States (+1)', timezone: 'America/New_York' },
  { code: 'CA', name: 'Canada (+1)', timezone: 'America/Toronto' },
];

export const PROFILE_LOCALE_OPTIONS = [
  { value: 'en', label: 'English (en)' },
  { value: 'en-NG', label: 'English — Nigeria (en-NG)' },
  { value: 'fr', label: 'French (fr)' },
] as const;

export interface ProfileFormDraft {
  firstName: string;
  lastName: string;
  phone: string;
  country: string;
  timezone: string;
  locale: string;
}

export interface ProfileFieldChange {
  field: keyof ProfileFormDraft;
  label: string;
  before: string;
  after: string;
}

export interface ProfileCompletionItem {
  key: string;
  label: string;
  completed: boolean;
  detail: string;
  actionTo?: string;
}

export interface ProfileCompletionSummary {
  completedCount: number;
  totalCount: number;
  percent: number;
  items: ProfileCompletionItem[];
}

export function buildProfileDraftFromUser(user: UserProfile): ProfileFormDraft {
  return {
    firstName: user.firstName || '',
    lastName: user.lastName || '',
    phone: user.phone || '',
    country: user.country || 'NG',
    timezone: user.timezone || 'Africa/Lagos',
    locale: user.locale || 'en',
  };
}

export function validateProfileDraft(
  draft: ProfileFormDraft
): Partial<Record<keyof ProfileFormDraft, string>> {
  const errors: Partial<Record<keyof ProfileFormDraft, string>> = {};
  const first = draft.firstName.trim();
  const last = draft.lastName.trim();
  const phone = draft.phone.trim();
  const country = draft.country.trim().toUpperCase();
  const timezone = draft.timezone.trim();
  const locale = draft.locale.trim();

  if (first.length < 2 || first.length > 80) {
    errors.firstName = 'First name must be between 2 and 80 characters.';
  }

  if (last.length < 2 || last.length > 80) {
    errors.lastName = 'Last name must be between 2 and 80 characters.';
  }

  if (!phone) {
    errors.phone = 'Phone number is required.';
  } else if (!/^\+?[0-9\s\-()]{7,20}$/.test(phone)) {
    errors.phone = 'Enter a valid international phone number (e.g. +2348012345678).';
  }

  if (!/^[A-Z]{2}$/.test(country)) {
    errors.country = 'Select a valid 2-letter country code.';
  }

  if (!timezone || !/^[A-Za-z0-9_+\-/]{2,64}$/.test(timezone)) {
    errors.timezone = 'Enter a valid IANA timezone (e.g. Africa/Lagos).';
  }

  if (!locale || !/^[a-z]{2}(-[A-Z]{2})?$/.test(locale)) {
    errors.locale = 'Select a supported language locale.';
  }

  return errors;
}

const FIELD_LABELS: Record<keyof ProfileFormDraft, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  phone: 'Phone Number',
  country: 'Country',
  timezone: 'Timezone',
  locale: 'Language Locale',
};

export function diffProfileDraft(
  user: UserProfile,
  draft: ProfileFormDraft
): ProfileFieldChange[] {
  const baseline = buildProfileDraftFromUser(user);
  const keys: Array<keyof ProfileFormDraft> = [
    'firstName',
    'lastName',
    'phone',
    'country',
    'timezone',
    'locale',
  ];

  const changes: ProfileFieldChange[] = [];
  for (const field of keys) {
    const before = baseline[field].trim();
    const after = draft[field].trim();
    if (before !== after) {
      changes.push({
        field,
        label: FIELD_LABELS[field],
        before: before || '—',
        after: after || '—',
      });
    }
  }
  return changes;
}

/**
 * Derives profile completion strictly from real UserProfile attributes (and live KYC
 * dossier when fetched). Never fabricates verification or completion claims.
 */
export function computeProfileCompletion(
  user: UserProfile,
  kyc?: KycDossier | null
): ProfileCompletionSummary {
  const hasFullName = user.firstName.trim().length >= 2 && user.lastName.trim().length >= 2;
  const hasPhone = user.phone.trim().length >= 7;
  const hasLocalization = Boolean(user.country && user.timezone && user.locale);

  const items: ProfileCompletionItem[] = [
    {
      key: 'name',
      label: 'Legal name recorded',
      completed: hasFullName,
      detail: hasFullName ? `${user.firstName} ${user.lastName}` : 'Add first and last name',
    },
    {
      key: 'email_verified',
      label: 'Primary email verified',
      completed: Boolean(user.emailVerified),
      detail: user.emailVerified
        ? 'Verified for security notices and receipts'
        : 'Verification link pending',
    },
    {
      key: 'phone',
      label: 'Contact phone saved',
      completed: hasPhone,
      detail: hasPhone
        ? user.phoneVerified
          ? 'Saved and verified'
          : 'Saved on file (SMS verification not yet enabled)'
        : 'Add a reachable phone number',
    },
    {
      key: 'localization',
      label: 'Region & timezone configured',
      completed: hasLocalization,
      detail: `${user.country} · ${user.timezone}`,
    },
  ];

  if (kyc) {
    const tierVerified = kyc.profile.currentTier !== 'TIER_0';
    items.push({
      key: 'kyc_tier',
      label: 'Identity onboarding (Tier 1+)',
      completed: tierVerified,
      detail: tierVerified
        ? `${kyc.profile.currentTier.replace('_', ' ')} (${kyc.profile.status.replace(/_/g, ' ')})`
        : 'Not yet completed — finish Step 1 in Identity & KYC',
      actionTo: '/app/kyc',
    });
  }

  const completedCount = items.filter((item) => item.completed).length;
  const totalCount = items.length;
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return {
    completedCount,
    totalCount,
    percent,
    items,
  };
}

// ============================================================================
// SECURITY CENTER VIEW-MODEL HELPERS
// ============================================================================

export interface PasswordCriteria {
  length: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  special: boolean;
}

export interface PasswordStrengthResult {
  criteria: PasswordCriteria;
  score: number;
  label: 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  isStrong: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const criteria: PasswordCriteria = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(password),
  };

  let score = 0;
  if (criteria.length) score += 1;
  if (criteria.uppercase && criteria.lowercase) score += 1;
  if (criteria.number) score += 1;
  if (criteria.special) score += 1;

  const label: PasswordStrengthResult['label'] =
    password.length === 0
      ? 'Empty'
      : score <= 1
        ? 'Weak'
        : score === 2
          ? 'Fair'
          : score === 3
            ? 'Good'
            : 'Strong';

  return {
    criteria,
    score,
    label,
    isStrong: score >= 4,
  };
}

export function formatUserAgentSummary(userAgent?: string): string {
  if (!userAgent || !userAgent.trim()) {
    return 'Web Client (User agent unavailable)';
  }
  const ua = userAgent.trim();

  let browser = 'Web Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (!/Mozilla/i.test(ua)) {
    return ua.length > 48 ? `${ua.slice(0, 45)}…` : ua;
  }

  let os = '';
  if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

export type SecurityEventCategory = 'ALL' | 'SIGN_IN' | 'PASSKEYS' | 'CREDENTIALS_SESSIONS';

export function classifySecurityEvent(
  eventType: string
): Exclude<SecurityEventCategory, 'ALL'> {
  if (eventType.startsWith('WEBAUTHN_')) {
    return 'PASSKEYS';
  }
  if (
    eventType.includes('LOGIN') ||
    eventType === 'REGISTRATION_SUCCESS' ||
    eventType === 'ACCOUNT_LOCKED'
  ) {
    return 'SIGN_IN';
  }
  return 'CREDENTIALS_SESSIONS';
}

export function filterSecurityEvents(
  events: SecurityEvent[],
  category: SecurityEventCategory
): SecurityEvent[] {
  if (category === 'ALL') return events;
  return events.filter((evt) => classifySecurityEvent(evt.eventType) === category);
}

export function formatSecurityEventDescription(event: SecurityEvent): string {
  switch (event.eventType) {
    case 'LOGIN_SUCCESS':
      return 'Password sign-in succeeded';
    case 'WEBAUTHN_LOGIN_SUCCESS':
      return 'Biometric passkey sign-in succeeded';
    case 'LOGIN_FAILURE':
      return 'Failed password sign-in attempt';
    case 'WEBAUTHN_LOGIN_FAILURE':
      return 'Failed biometric passkey sign-in attempt';
    case 'WEBAUTHN_CREDENTIAL_REGISTERED':
      return 'New biometric passkey enrolled';
    case 'WEBAUTHN_CREDENTIAL_REVOKED':
      return 'Biometric passkey removed from account';
    case 'PASSWORD_CHANGED':
      return 'Account password updated (other sessions signed out)';
    case 'PASSWORD_RESET_COMPLETED':
      return 'Password reset completed via recovery flow';
    case 'PASSWORD_RESET_REQUESTED':
      return 'Password reset link requested';
    case 'EMAIL_VERIFIED':
      return 'Primary email address verified';
    case 'EMAIL_VERIFICATION_SENT':
      return 'Email verification message issued';
    case 'REGISTRATION_SUCCESS':
      return 'Account registered';
    case 'SESSION_REVOKED':
      return 'Active session revoked';
    case 'PROFILE_UPDATED':
      return 'Customer profile attributes updated';
    default:
      return event.eventType
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/^\w/, (c) => c.toUpperCase());
  }
}

export interface SecurityRecommendation {
  id: string;
  title: string;
  description: string;
  status: 'complete' | 'action_needed' | 'informational';
  actionKind?: 'RESEND_EMAIL' | 'SCROLL_PASSKEYS' | 'SCROLL_SESSIONS' | 'LINK_KYC';
  actionLabel?: string;
}

export function buildSecurityRecommendations(input: {
  emailVerified: boolean;
  passkeyCount: number | null;
  activeSessionsCount: number;
  kycTier?: KycTier | null;
}): SecurityRecommendation[] {
  const items: SecurityRecommendation[] = [];

  items.push({
    id: 'email-verification',
    title: input.emailVerified
      ? 'Primary email address verified'
      : 'Verify your primary email address',
    description: input.emailVerified
      ? 'Security notices, password change alerts, and statement summaries can be sent to your verified inbox.'
      : 'Verify your email so password recovery and security alerts reach a confirmed inbox.',
    status: input.emailVerified ? 'complete' : 'action_needed',
    actionKind: input.emailVerified ? undefined : 'RESEND_EMAIL',
    actionLabel: input.emailVerified ? undefined : 'Send verification email',
  });

  const hasPasskey = (input.passkeyCount ?? 0) > 0;
  items.push({
    id: 'webauthn-passkey',
    title: hasPasskey
      ? `Biometric passkey active (${input.passkeyCount} enrolled)`
      : 'Enroll a hardware biometric passkey',
    description: hasPasskey
      ? 'Phishing-resistant WebAuthn authentication is enabled for fast, hardware-bound sign-in.'
      : 'Add Face ID, Touch ID, Windows Hello, or a FIDO2 key to harden sign-in beyond password-only access.',
    status: hasPasskey ? 'complete' : 'action_needed',
    actionKind: hasPasskey ? undefined : 'SCROLL_PASSKEYS',
    actionLabel: hasPasskey ? undefined : 'Set up passkey',
  });

  if (input.activeSessionsCount > 1) {
    items.push({
      id: 'active-sessions',
      title: `${input.activeSessionsCount} active sessions detected`,
      description:
        'Review your active browser sessions below and sign out any device you no longer use.',
      status: 'action_needed',
      actionKind: 'SCROLL_SESSIONS',
      actionLabel: 'Review sessions',
    });
  } else {
    items.push({
      id: 'active-sessions',
      title: 'Single active session',
      description: 'Only your current session is active right now.',
      status: 'complete',
    });
  }

  if (input.kycTier && input.kycTier === 'TIER_0') {
    items.push({
      id: 'kyc-onboarding',
      title: 'Complete Identity & KYC onboarding',
      description:
        'Verified identity records strengthen account recovery and unlock higher wallet and transfer limits.',
      status: 'informational',
      actionKind: 'LINK_KYC',
      actionLabel: 'Open Identity & KYC',
    });
  }

  return items;
}
