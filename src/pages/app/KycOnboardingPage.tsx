/**
 * Beyond Financials - Customer KYC & Tiered Onboarding Portal
 * Route: /app/kyc
 *
 * Implements CBN-aligned tiered verification (Tier 0 -> Tier 3):
 * - Tier 1: Personal & residency profile (auto-activated on valid submission)
 * - Tier 2: AES-256-GCM encrypted BVN/NIN + Government ID + Selfie -> Compliance Review
 * - Tier 3: Proof of Address (Utility Bill or Bank Statement) -> Enhanced Compliance Review
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Fingerprint,
  Home,
  Lock,
  RefreshCw,
  Send,
  Upload,
  UserCheck,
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
import { LoadingState } from '../../components/ui/LoadingState';
import { KycTierProgressSection } from '../../components/app/kyc/KycTierProgressSection';
import { KycSubmittedVsVerifiedCard } from '../../components/app/kyc/KycSubmittedVsVerifiedCard';
import { KycDocumentVault } from '../../components/app/kyc/KycDocumentVault';
import {
  KYC_DOCUMENT_LABELS,
  KycDocumentMetadata,
  KycDocumentType,
  KycDossier,
  NIGERIAN_STATES,
} from '../../types/kyc';
import {
  KYC_TIER_ORDER,
  Tier1FormValues,
  validateKycUploadFile,
  validateTier1ProfileInput,
} from '../../utils/kycViewModel';

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

const GENDER_OPTIONS = [
  { value: 'FEMALE', label: 'Female' },
  { value: 'MALE', label: 'Male' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
];

const STATE_OPTIONS = NIGERIAN_STATES.map((st) => ({ value: st, label: st }));

const GOV_ID_OPTIONS = [
  { value: 'NATIONAL_ID', label: 'National ID (NIN Slip / Card)' },
  { value: 'PASSPORT', label: 'International Passport' },
  { value: 'DRIVERS_LICENSE', label: "Driver's License" },
  { value: 'VOTERS_CARD', label: "Voter's Card (PVC)" },
];

const ADDRESS_DOC_OPTIONS = [
  { value: 'UTILITY_BILL', label: 'Utility Bill (Last 3 Months)' },
  { value: 'BANK_STATEMENT', label: 'Bank Statement (Last 3 Months)' },
];

export const KycOnboardingPage: React.FC = () => {
  const { user } = useAuth();
  const [dossier, setDossier] = useState<KycDossier | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Tier 1 form state
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState<Tier1FormValues['gender']>('MALE');
  const [nationality, setNationality] = useState('NG');
  const [residentialAddress, setResidentialAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Lagos');
  const [postalCode, setPostalCode] = useState('');
  const [occupation, setOccupation] = useState('');
  const [sourceOfFunds, setSourceOfFunds] = useState('');
  const [tier1FieldErrors, setTier1FieldErrors] = useState<
    Partial<Record<keyof Tier1FormValues, string>>
  >({});
  const [isSavingTier1, setIsSavingTier1] = useState(false);

  // Identity (BVN/NIN) form state
  const [idType, setIdType] = useState<'BVN' | 'NIN'>('BVN');
  const [idNumber, setIdNumber] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [isSubmittingId, setIsSubmittingId] = useState(false);

  // Document upload & submission state
  const [govIdType, setGovIdType] = useState<KycDocumentType>('NATIONAL_ID');
  const [addressDocType, setAddressDocType] = useState<KycDocumentType>('UTILITY_BILL');
  const [uploadingSlot, setUploadingSlot] = useState<'GOV_ID' | 'SELFIE' | 'ADDRESS' | null>(
    null
  );
  const [pendingSubmitTier, setPendingSubmitTier] = useState<'TIER_2' | 'TIER_3' | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const authHeaders = useCallback((): Record<string, string> => {
    return { 'Content-Type': 'application/json' };
  }, []);

  const hydrateFormFromDossier = (data: KycDossier) => {
    const p = data.profile;
    setDateOfBirth(p.dateOfBirth || '');
    if (
      p.gender === 'FEMALE' ||
      p.gender === 'MALE' ||
      p.gender === 'OTHER' ||
      p.gender === 'PREFER_NOT_TO_SAY'
    ) {
      setGender(p.gender);
    }
    setNationality(p.nationality || 'NG');
    setResidentialAddress(p.residentialAddress || '');
    setCity(p.city || '');
    if (p.state) setStateName(p.state);
    setPostalCode(p.postalCode || '');
    setOccupation(p.occupation || '');
    setSourceOfFunds(p.sourceOfFunds || '');
  };

  const fetchKycStatus = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/kyc/status', { headers: authHeaders() });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Unable to load KYC verification status.');
      }
      setDossier(payload.data);
      hydrateFormFromDossier(payload.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load KYC verification status.');
    } finally {
      setIsLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    if (user) {
      fetchKycStatus();
    }
  }, [user, fetchKycStatus]);

  const handleSaveTier1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const values: Tier1FormValues = {
      dateOfBirth,
      gender,
      nationality,
      residentialAddress,
      city,
      state: stateName,
      postalCode,
      occupation,
      sourceOfFunds,
    };
    const validationErrors = validateTier1ProfileInput(values);
    setTier1FieldErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      setError('Please correct the highlighted Tier 1 profile fields before saving.');
      return;
    }

    setIsSavingTier1(true);
    try {
      const res = await apiFetch('/api/kyc/tier-1', {
        method: 'PUT',
        headers: authHeaders(),
        body: JSON.stringify({
          dateOfBirth,
          gender,
          nationality: nationality.trim().toUpperCase(),
          residentialAddress: residentialAddress.trim(),
          city: city.trim(),
          state: stateName,
          postalCode: postalCode.trim() || undefined,
          occupation: occupation.trim(),
          sourceOfFunds: sourceOfFunds.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Failed to save Tier 1 details.');
      }
      setDossier(payload.data);
      hydrateFormFromDossier(payload.data);
      setSuccessMsg(payload.message || 'Tier 1 personal profile saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Tier 1 details.');
    } finally {
      setIsSavingTier1(false);
    }
  };

  const handleSubmitIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const cleaned = idNumber.replace(/\D/g, '');
    if (cleaned.length !== 11) {
      setError(`${idType} must be exactly 11 numeric digits.`);
      return;
    }
    if (!consentAccepted) {
      setError('Please accept the identity verification consent checkbox before submitting.');
      return;
    }

    setIsSubmittingId(true);
    try {
      const res = await apiFetch('/api/kyc/identity', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          type: idType,
          identityNumber: cleaned,
          consentAccepted: true,
        }),
      });
      const payload = await res.json();
      if (payload.data?.dossier) {
        setDossier(payload.data.dossier);
      }
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || `${idType} submission could not be processed.`);
      }
      setIdNumber('');
      setConsentAccepted(false);
      setSuccessMsg(
        payload.message ||
          `${idType} encrypted and recorded in your dossier. Independent verification status is shown in the verification matrix above.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit identity number.');
    } finally {
      setIsSubmittingId(false);
    }
  };

  const handleUploadDocument = async (
    slot: 'GOV_ID' | 'SELFIE' | 'ADDRESS',
    documentType: KycDocumentType,
    file: File | null
  ) => {
    if (!file) return;
    setError(null);
    setSuccessMsg(null);

    const fileError = validateKycUploadFile(file, slot);
    if (fileError) {
      setError(fileError);
      return;
    }

    setUploadingSlot(slot);
    try {
      const base64Data = await readFileAsBase64(file);
      const res = await apiFetch('/api/kyc/documents', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({
          documentType,
          fileName: file.name,
          mimeType: file.type,
          base64Data,
        }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Document upload failed.');
      }
      setDossier(payload.data.dossier);
      setSuccessMsg(
        `${KYC_DOCUMENT_LABELS[documentType]} encrypted and uploaded. Compliance review is required to mark it verified.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleConfirmSubmitForReview = async () => {
    if (!pendingSubmitTier) return;
    const targetTier = pendingSubmitTier;
    setError(null);
    setSuccessMsg(null);
    setIsSubmittingReview(true);
    try {
      const res = await apiFetch('/api/kyc/submit', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ targetTier }),
      });
      const payload = await res.json();
      if (!res.ok || !payload.success) {
        throw new Error(payload.message || 'Could not submit KYC dossier for review.');
      }
      setDossier(payload.data);
      setPendingSubmitTier(null);
      setSuccessMsg(
        payload.message ||
          `Your ${targetTier.replace('_', ' ')} dossier has been submitted for compliance review.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit KYC dossier for review.');
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleDownloadDocument = async (doc: KycDocumentMetadata) => {
    setError(null);
    setDownloadingDocId(doc.id);
    try {
      const res = await apiFetch(`/api/kyc/documents/${encodeURIComponent(doc.id)}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('Unable to download encrypted KYC document.');
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = doc.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloadingDocId(null);
    }
  };

  const profile = dossier?.profile;
  const checklist = dossier?.checklist;
  const currentTierRank = profile ? KYC_TIER_ORDER[profile.currentTier] : 0;

  return (
    <AppShell activeTab="kyc">
      <div className="space-y-6">
        <PageHeader
          eyebrow="CBN-Aligned Identity Governance"
          title="Identity & KYC Verification"
          subtitle="Complete tiered verification to unlock higher wallet and transaction limits. Sensitive identifiers and documents are encrypted with AES-256-GCM at rest."
          actions={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchKycStatus}
              isLoading={isLoading}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              Refresh Status
            </Button>
          }
        />

        {error && (
          <AlertBanner variant="error" title="Action Could Not Be Completed" onDismiss={() => setError(null)}>
            {error}
          </AlertBanner>
        )}

        {successMsg && (
          <AlertBanner variant="success" title="Dossier Updated" onDismiss={() => setSuccessMsg(null)}>
            {successMsg}
          </AlertBanner>
        )}

        {isLoading && !dossier ? (
          <Card padding="lg">
            <LoadingState variant="skeleton" rows={4} label="Loading your KYC dossier…" />
          </Card>
        ) : dossier && profile ? (
          <>
            {/* Overview KPI Strip + Status Explanation + Tier Limits */}
            <KycTierProgressSection dossier={dossier} />

            {/* Explicit Customer-Submitted vs. Independently Verified Matrix */}
            <KycSubmittedVsVerifiedCard dossier={dossier} />

            {/* STEP 1: TIER 1 PERSONAL & RESIDENCY PROFILE */}
            <Card padding="md" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                      Step 1 — Tier 1 Personal &amp; Residency Profile
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Saving your customer-declared residency and occupation details activates Tier 1 wallet limits immediately.
                    </p>
                  </div>
                </div>
                <Badge variant={checklist?.tier1ProfileComplete ? 'emerald' : 'slate'} size="sm" dot>
                  {checklist?.tier1ProfileComplete ? 'Submitted' : 'Required for Tier 1'}
                </Badge>
              </div>

              <form onSubmit={handleSaveTier1} noValidate className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Input
                    id="kyc-dob"
                    label="Date of Birth (18+)"
                    type="date"
                    required
                    value={dateOfBirth}
                    error={tier1FieldErrors.dateOfBirth}
                    onChange={(e) => {
                      setDateOfBirth(e.target.value);
                      if (tier1FieldErrors.dateOfBirth) {
                        setTier1FieldErrors((prev) => ({ ...prev, dateOfBirth: undefined }));
                      }
                    }}
                  />
                  <Select
                    id="kyc-gender"
                    label="Gender"
                    value={gender}
                    options={GENDER_OPTIONS}
                    onChange={(e) =>
                      setGender(e.target.value as Tier1FormValues['gender'])
                    }
                  />
                  <Input
                    id="kyc-nationality"
                    label="Nationality (2-Letter ISO)"
                    type="text"
                    required
                    maxLength={2}
                    placeholder="NG"
                    value={nationality}
                    error={tier1FieldErrors.nationality}
                    onChange={(e) => {
                      setNationality(e.target.value.toUpperCase());
                      if (tier1FieldErrors.nationality) {
                        setTier1FieldErrors((prev) => ({ ...prev, nationality: undefined }));
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <Input
                      id="kyc-address"
                      label="Residential Street Address"
                      type="text"
                      required
                      placeholder="14 Adeola Odeku Street, Victoria Island"
                      value={residentialAddress}
                      error={tier1FieldErrors.residentialAddress}
                      onChange={(e) => {
                        setResidentialAddress(e.target.value);
                        if (tier1FieldErrors.residentialAddress) {
                          setTier1FieldErrors((prev) => ({
                            ...prev,
                            residentialAddress: undefined,
                          }));
                        }
                      }}
                    />
                  </div>
                  <Input
                    id="kyc-city"
                    label="City / LGA"
                    type="text"
                    required
                    placeholder="Lagos"
                    value={city}
                    error={tier1FieldErrors.city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      if (tier1FieldErrors.city) {
                        setTier1FieldErrors((prev) => ({ ...prev, city: undefined }));
                      }
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <Select
                    id="kyc-state"
                    label="State"
                    value={stateName}
                    options={STATE_OPTIONS}
                    error={tier1FieldErrors.state}
                    onChange={(e) => setStateName(e.target.value)}
                  />
                  <Input
                    id="kyc-postal"
                    label="Postal Code (Optional)"
                    type="text"
                    placeholder="106104"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                  />
                  <Input
                    id="kyc-occupation"
                    label="Occupation / Business"
                    type="text"
                    required
                    placeholder="Software Engineer"
                    value={occupation}
                    error={tier1FieldErrors.occupation}
                    onChange={(e) => {
                      setOccupation(e.target.value);
                      if (tier1FieldErrors.occupation) {
                        setTier1FieldErrors((prev) => ({ ...prev, occupation: undefined }));
                      }
                    }}
                  />
                  <Input
                    id="kyc-sof"
                    label="Primary Source of Funds"
                    type="text"
                    required
                    placeholder="Salary / Business Revenue"
                    value={sourceOfFunds}
                    error={tier1FieldErrors.sourceOfFunds}
                    onChange={(e) => {
                      setSourceOfFunds(e.target.value);
                      if (tier1FieldErrors.sourceOfFunds) {
                        setTier1FieldErrors((prev) => ({ ...prev, sourceOfFunds: undefined }));
                      }
                    }}
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" variant="primary" size="md" isLoading={isSavingTier1}>
                    {checklist?.tier1ProfileComplete
                      ? 'Update Tier 1 Profile'
                      : 'Save & Activate Tier 1'}
                  </Button>
                </div>
              </form>
            </Card>

            {/* STEP 2: TIER 2 IDENTITY NUMBER (BVN/NIN) + GOV ID + SELFIE */}
            <Card padding="md" className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 shrink-0">
                    <Fingerprint className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                      Step 2 — Tier 2 Identity Verification (BVN / NIN &amp; Documents)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Submit your 11-digit BVN or NIN, upload a Government Photo ID and Portrait Selfie, then submit your dossier for compliance review.
                    </p>
                  </div>
                </div>
                <Badge
                  variant={
                    currentTierRank >= 2
                      ? 'emerald'
                      : checklist?.canSubmitTier2
                        ? 'blue'
                        : 'slate'
                  }
                  size="sm"
                  dot
                >
                  {currentTierRank >= 2
                    ? 'Tier 2 Verified'
                    : checklist?.canSubmitTier2
                      ? 'Ready to Submit'
                      : 'In Progress'}
                </Badge>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 2A: Encrypted BVN / NIN submission */}
                <form
                  onSubmit={handleSubmitIdentity}
                  className="p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#001B40] dark:text-white">
                      Submit BVN or NIN
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <Lock className="w-3 h-3" /> AES-256-GCM Encrypted
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge
                      variant={
                        profile.bvnVerifiedAt
                          ? 'emerald'
                          : profile.bvnSubmitted
                            ? 'amber'
                            : 'slate'
                      }
                      size="sm"
                    >
                      BVN:{' '}
                      {profile.bvnSubmitted
                        ? `${profile.bvnMasked || 'Recorded'} (${
                            profile.bvnVerifiedAt ? 'Verified' : 'Submitted'
                          })`
                        : 'Not submitted'}
                    </Badge>
                    <Badge
                      variant={
                        profile.ninVerifiedAt
                          ? 'emerald'
                          : profile.ninSubmitted
                            ? 'amber'
                            : 'slate'
                      }
                      size="sm"
                    >
                      NIN:{' '}
                      {profile.ninSubmitted
                        ? `${profile.ninMasked || 'Recorded'} (${
                            profile.ninVerifiedAt ? 'Verified' : 'Submitted'
                          })`
                        : 'Not submitted'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Select
                      id="kyc-id-type"
                      label="Identifier"
                      value={idType}
                      options={[
                        { value: 'BVN', label: 'BVN (11 digits)' },
                        { value: 'NIN', label: 'NIN (11 digits)' },
                      ]}
                      onChange={(e) => setIdType(e.target.value as 'BVN' | 'NIN')}
                    />
                    <div className="sm:col-span-2">
                      <Input
                        id="kyc-id-number"
                        label={`11-Digit ${idType}`}
                        type="password"
                        inputMode="numeric"
                        maxLength={11}
                        placeholder="Enter 11 digits"
                        value={idNumber}
                        onChange={(e) =>
                          setIdNumber(e.target.value.replace(/\D/g, '').slice(0, 11))
                        }
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => setConsentAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#0046AD] focus:ring-[#0046AD]"
                    />
                    <span className="leading-relaxed">
                      I consent to Beyond Financials encrypting and recording my {idType} strictly for regulatory KYC onboarding and compliance verification.
                    </span>
                  </label>

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    fullWidth
                    isLoading={isSubmittingId}
                  >
                    Encrypt &amp; Submit {idType}
                  </Button>
                </form>

                {/* 2B: Government ID & Selfie Uploaders */}
                <div className="space-y-4">
                  {/* Government ID Upload */}
                  <div className="p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#001B40] dark:text-white">
                        Government-Issued Photo ID
                      </span>
                      <Badge variant={checklist?.govIdUploaded ? 'emerald' : 'slate'} size="sm">
                        {checklist?.govIdUploaded ? 'Uploaded' : 'Required'}
                      </Badge>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end">
                      <div className="flex-1">
                        <Select
                          id="kyc-gov-id-type"
                          aria-label="Government ID document type"
                          value={govIdType}
                          options={GOV_ID_OPTIONS}
                          onChange={(e) => setGovIdType(e.target.value as KycDocumentType)}
                        />
                      </div>
                      <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold cursor-pointer transition-colors shrink-0">
                        <Upload className="w-4 h-4" />
                        <span>{uploadingSlot === 'GOV_ID' ? 'Uploading…' : 'Upload ID'}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          className="hidden"
                          disabled={uploadingSlot !== null}
                          onChange={(e) => {
                            handleUploadDocument('GOV_ID', govIdType, e.target.files?.[0] || null);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      JPEG, PNG, WEBP, or PDF up to 3 MB. Magic-byte validated &amp; encrypted at rest.
                    </p>
                  </div>

                  {/* Selfie Upload */}
                  <div className="p-5 rounded-2xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#001B40] dark:text-white">
                        Portrait Selfie
                      </span>
                      <Badge variant={checklist?.selfieUploaded ? 'emerald' : 'slate'} size="sm">
                        {checklist?.selfieUploaded ? 'Uploaded' : 'Required'}
                      </Badge>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Upload a clear, well-lit front-facing photo matching your Government ID (JPEG, PNG, or WEBP up to 3 MB).
                      </p>
                      <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#0046AD] hover:bg-[#00388A] text-white text-xs font-bold cursor-pointer transition-colors shrink-0">
                        <Upload className="w-4 h-4" />
                        <span>{uploadingSlot === 'SELFIE' ? 'Uploading…' : 'Upload Selfie'}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp"
                          className="hidden"
                          disabled={uploadingSlot !== null}
                          onChange={(e) => {
                            handleUploadDocument('SELFIE', 'SELFIE', e.target.files?.[0] || null);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Submit Tier 2 Bar */}
              {currentTierRank < 2 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    {profile.status === 'PENDING_REVIEW' && profile.targetTier === 'TIER_2' ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                        <Clock className="w-4 h-4 shrink-0" />
                        Your Tier 2 dossier is currently in the compliance review queue.
                      </span>
                    ) : checklist?.canSubmitTier2 ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                        All Tier 2 submission requirements are ready. Submit now for compliance review.
                      </span>
                    ) : (
                      <span>
                        Complete Tier 1, submit BVN or NIN, and upload both a Government ID and Portrait Selfie to submit.
                      </span>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    disabled={!checklist?.canSubmitTier2 || isSubmittingReview}
                    isLoading={isSubmittingReview && pendingSubmitTier === 'TIER_2'}
                    onClick={() => setPendingSubmitTier('TIER_2')}
                    leftIcon={<Send className="w-4 h-4" />}
                  >
                    Submit for Tier 2 Review
                  </Button>
                </div>
              )}
            </Card>

            {/* STEP 3: TIER 3 ENHANCED KYC (PROOF OF ADDRESS) */}
            <Card padding="md" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#0046AD] dark:text-blue-400 shrink-0">
                    <Home className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-[#001B40] dark:text-white">
                      Step 3 — Tier 3 Enhanced KYC (Proof of Address)
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Upload a recent Utility Bill or Bank Statement (dated within the last 3 months) for Tier 3 review.
                    </p>
                  </div>
                </div>
                <Badge
                  variant={
                    currentTierRank >= 3
                      ? 'emerald'
                      : checklist?.addressDocUploaded
                        ? 'blue'
                        : 'slate'
                  }
                  size="sm"
                  dot
                >
                  {currentTierRank >= 3
                    ? 'Tier 3 Verified'
                    : checklist?.addressDocUploaded
                      ? 'Document Uploaded'
                      : 'Optional Upgrade'}
                </Badge>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="sm:w-72">
                  <Select
                    id="kyc-address-doc-type"
                    label="Document Type"
                    value={addressDocType}
                    options={ADDRESS_DOC_OPTIONS}
                    onChange={(e) => setAddressDocType(e.target.value as KycDocumentType)}
                  />
                </div>
                <label className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#001B40] hover:bg-[#06285A] dark:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-bold cursor-pointer transition-colors shrink-0">
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadingSlot === 'ADDRESS' ? 'Uploading…' : 'Upload Proof of Address'}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    className="hidden"
                    disabled={uploadingSlot !== null}
                    onChange={(e) => {
                      handleUploadDocument('ADDRESS', addressDocType, e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />
                </label>

                {currentTierRank < 3 && (
                  <div className="sm:ml-auto">
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      disabled={!checklist?.canSubmitTier3 || isSubmittingReview}
                      isLoading={isSubmittingReview && pendingSubmitTier === 'TIER_3'}
                      onClick={() => setPendingSubmitTier('TIER_3')}
                      leftIcon={<Send className="w-4 h-4" />}
                    >
                      Submit for Tier 3 Review
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            {/* ENCRYPTED KYC VAULT & VERIFICATION CHECKS */}
            <KycDocumentVault
              dossier={dossier}
              downloadingDocId={downloadingDocId}
              onRefresh={fetchKycStatus}
              onDownloadDocument={handleDownloadDocument}
            />
          </>
        ) : null}

        {/* Confirmation Dialog before submitting KYC Dossier to Compliance */}
        <ConfirmDialog
          isOpen={pendingSubmitTier !== null}
          onClose={() => setPendingSubmitTier(null)}
          onConfirm={handleConfirmSubmitForReview}
          title={
            pendingSubmitTier === 'TIER_3'
              ? 'Submit Dossier for Tier 3 Review?'
              : 'Submit Dossier for Tier 2 Review?'
          }
          description="Your encrypted identity records and documents will be queued for compliance review."
          confirmLabel={
            pendingSubmitTier === 'TIER_3' ? 'Submit Tier 3 Dossier' : 'Submit Tier 2 Dossier'
          }
          isConfirming={isSubmittingReview}
        >
          <p>
            Submitting your dossier places your account into{' '}
            <strong className="font-semibold text-[#001B40] dark:text-white">
              Pending Review
            </strong>{' '}
            for {pendingSubmitTier?.replace('_', ' ')}. Account limits will update only after a compliance reviewer verifies your submitted information and documents.
          </p>
        </ConfirmDialog>
      </div>
    </AppShell>
  );
};
