/**
 * Beyond Financials - Phase 10 Identity & KYC View Model
 * Pure helpers for CBN-aligned Tier 0 -> Tier 3 progress tracking, explicit distinction
 * between customer-submitted records and independently verified records, status explanations,
 * and client-side form/upload validation.
 */

import {
  KycDocumentMetadata,
  KycDocumentType,
  KycDossier,
  KycStatus,
  KycTier,
  KycVerificationRecord,
  PublicKycProfile,
} from '../types/kyc';

export type VerificationMatrixState =
  | 'NOT_SUBMITTED'
  | 'SUBMITTED_PENDING'
  | 'INDEPENDENTLY_VERIFIED'
  | 'FAILED_OR_REJECTED';

export interface KycVerificationMatrixItem {
  key: 'TIER_1_PROFILE' | 'BVN' | 'NIN' | 'GOV_ID' | 'SELFIE' | 'PROOF_OF_ADDRESS';
  label: string;
  requiredFor: string;
  submittedSummary: string;
  verificationSummary: string;
  state: VerificationMatrixState;
  detailNote?: string | null;
}

export interface KycProgressSummary {
  currentTier: KycTier;
  currentTierRank: number;
  completedChecklistCount: number;
  totalChecklistCount: number;
  progressPercent: number;
  nextMilestoneLabel: string;
  outstandingForTier2: string[];
  outstandingForTier3: string[];
}

export interface KycStatusExplanation {
  tone: 'info' | 'success' | 'warning' | 'error';
  heading: string;
  detail: string;
  nextStep: string;
}

export interface Tier1FormValues {
  dateOfBirth: string;
  gender: 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
  nationality: string;
  residentialAddress: string;
  city: string;
  state: string;
  postalCode: string;
  occupation: string;
  sourceOfFunds: string;
}

export const KYC_TIER_ORDER: Record<KycTier, number> = {
  TIER_0: 0,
  TIER_1: 1,
  TIER_2: 2,
  TIER_3: 3,
};

export const KYC_MAX_FILE_BYTES = 3 * 1024 * 1024;
export const KYC_ALLOWED_DOCUMENT_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export const KYC_ALLOWED_SELFIE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const GOV_ID_DOC_TYPES: ReadonlySet<KycDocumentType> = new Set([
  'NATIONAL_ID',
  'PASSPORT',
  'DRIVERS_LICENSE',
  'VOTERS_CARD',
]);

const ADDRESS_DOC_TYPES: ReadonlySet<KycDocumentType> = new Set([
  'UTILITY_BILL',
  'BANK_STATEMENT',
]);

function getLatestVerification(
  verifications: KycVerificationRecord[],
  type: KycVerificationRecord['verificationType']
): KycVerificationRecord | undefined {
  return verifications
    .filter((v) => v.verificationType === type)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
}

function getLatestDocument(
  documents: KycDocumentMetadata[],
  types: ReadonlySet<KycDocumentType>
): KycDocumentMetadata | undefined {
  return documents
    .filter((d) => types.has(d.documentType))
    .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())[0];
}

function buildIdentityNumberRow(
  key: 'BVN' | 'NIN',
  label: string,
  submitted: boolean,
  masked: string | null,
  verifiedAt: string | null,
  latestCheck?: KycVerificationRecord
): KycVerificationMatrixItem {
  if (!submitted) {
    return {
      key,
      label,
      requiredFor: 'Tier 2 (BVN or NIN)',
      submittedSummary: 'Not submitted',
      verificationSummary: 'Not verified',
      state: 'NOT_SUBMITTED',
      detailNote:
        latestCheck?.status === 'FAILED'
          ? latestCheck.failureReason || 'Previous check did not succeed.'
          : null,
    };
  }

  if (verifiedAt || latestCheck?.status === 'VERIFIED') {
    return {
      key,
      label,
      requiredFor: 'Tier 2 (BVN or NIN)',
      submittedSummary: `Submitted (${masked || 'Encrypted'})`,
      verificationSummary: verifiedAt
        ? `Independently verified (${new Date(verifiedAt).toLocaleDateString('en-NG', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })})`
        : 'Independently verified',
      state: 'INDEPENDENTLY_VERIFIED',
      detailNote: latestCheck?.provider ? `Verification record: ${latestCheck.provider}` : null,
    };
  }

  if (latestCheck?.status === 'FAILED') {
    return {
      key,
      label,
      requiredFor: 'Tier 2 (BVN or NIN)',
      submittedSummary: `Submitted (${masked || 'Encrypted'})`,
      verificationSummary: 'Verification failed — review required',
      state: 'FAILED_OR_REJECTED',
      detailNote:
        latestCheck.failureReason || 'Re-check your 11-digit number or upload matching ID documents.',
    };
  }

  return {
    key,
    label,
    requiredFor: 'Tier 2 (BVN or NIN)',
    submittedSummary: `Submitted & encrypted (${masked || 'Masked'})`,
    verificationSummary:
      latestCheck?.status === 'MANUAL_REVIEW'
        ? 'Awaiting compliance verification (not yet independently verified)'
        : 'Pending verification (not yet independently verified)',
    state: 'SUBMITTED_PENDING',
    detailNote:
      'Encrypted storage confirms submission only; independent verification requires provider or compliance sign-off.',
  };
}

function buildDocumentRow(
  key: 'GOV_ID' | 'SELFIE' | 'PROOF_OF_ADDRESS',
  label: string,
  requiredFor: string,
  latestDoc: KycDocumentMetadata | undefined,
  profileVerifiedAt?: string | null
): KycVerificationMatrixItem {
  if (!latestDoc) {
    return {
      key,
      label,
      requiredFor,
      submittedSummary: 'Not uploaded',
      verificationSummary: 'Not verified',
      state: 'NOT_SUBMITTED',
      detailNote: null,
    };
  }

  if (latestDoc.status === 'VERIFIED' || Boolean(profileVerifiedAt)) {
    return {
      key,
      label,
      requiredFor,
      submittedSummary: `Uploaded (${latestDoc.fileName})`,
      verificationSummary: 'Verified by compliance review',
      state: 'INDEPENDENTLY_VERIFIED',
      detailNote: latestDoc.reviewedAt
        ? `Reviewed ${new Date(latestDoc.reviewedAt).toLocaleDateString('en-NG', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })}`
        : null,
    };
  }

  if (latestDoc.status === 'REJECTED') {
    return {
      key,
      label,
      requiredFor,
      submittedSummary: `Uploaded (${latestDoc.fileName})`,
      verificationSummary: 'Rejected — upload a replacement document',
      state: 'FAILED_OR_REJECTED',
      detailNote: latestDoc.rejectionReason || 'Please upload a clearer, valid document.',
    };
  }

  return {
    key,
    label,
    requiredFor,
    submittedSummary: `Uploaded & encrypted (${latestDoc.fileName})`,
    verificationSummary: 'Pending compliance review (not yet verified)',
    state: 'SUBMITTED_PENDING',
    detailNote: 'Stored in your AES-256-GCM encrypted vault awaiting compliance review.',
  };
}

/**
 * Builds an explicit side-by-side matrix distinguishing customer-submitted information
 * from independently verified identity information.
 */
export function buildKycVerificationMatrix(
  dossier: KycDossier
): KycVerificationMatrixItem[] {
  const { profile, verifications, documents, checklist } = dossier;
  const tierRank = KYC_TIER_ORDER[profile.currentTier];

  const tier1Item: KycVerificationMatrixItem = checklist.tier1ProfileComplete
    ? {
        key: 'TIER_1_PROFILE',
        label: 'Personal & Residency Details',
        requiredFor: 'Tier 1',
        submittedSummary: 'Submitted by customer',
        verificationSummary:
          tierRank >= 2
            ? 'Reviewed with Tier 2+ dossier'
            : 'Self-declared (Tier 1 active; independent review at Tier 2+)',
        state: tierRank >= 2 ? 'INDEPENDENTLY_VERIFIED' : 'SUBMITTED_PENDING',
        detailNote:
          tierRank >= 2
            ? null
            : 'Tier 1 activates from your customer-submitted residency profile.',
      }
    : {
        key: 'TIER_1_PROFILE',
        label: 'Personal & Residency Details',
        requiredFor: 'Tier 1',
        submittedSummary: 'Incomplete',
        verificationSummary: 'Not verified',
        state: 'NOT_SUBMITTED',
        detailNote: 'Complete date of birth, residential address, occupation, and source of funds.',
      };

  const bvnItem = buildIdentityNumberRow(
    'BVN',
    'Bank Verification Number (BVN)',
    profile.bvnSubmitted,
    profile.bvnMasked,
    profile.bvnVerifiedAt,
    getLatestVerification(verifications, 'BVN')
  );

  const ninItem = buildIdentityNumberRow(
    'NIN',
    'National Identification Number (NIN)',
    profile.ninSubmitted,
    profile.ninMasked,
    profile.ninVerifiedAt,
    getLatestVerification(verifications, 'NIN')
  );

  const govIdItem = buildDocumentRow(
    'GOV_ID',
    'Government-Issued Photo ID',
    'Tier 2',
    getLatestDocument(documents, GOV_ID_DOC_TYPES)
  );

  const selfieItem = buildDocumentRow(
    'SELFIE',
    'Portrait Selfie',
    'Tier 2',
    getLatestDocument(documents, new Set<KycDocumentType>(['SELFIE'])),
    profile.selfieVerifiedAt
  );

  const addressItem = buildDocumentRow(
    'PROOF_OF_ADDRESS',
    'Proof of Residential Address',
    'Tier 3',
    getLatestDocument(documents, ADDRESS_DOC_TYPES),
    profile.addressVerifiedAt
  );

  return [tier1Item, bvnItem, ninItem, govIdItem, selfieItem, addressItem];
}

export function computeKycProgress(dossier: KycDossier): KycProgressSummary {
  const { profile, checklist } = dossier;
  const currentTierRank = KYC_TIER_ORDER[profile.currentTier];

  const items = [
    checklist.tier1ProfileComplete,
    checklist.identityNumberSubmitted,
    checklist.govIdUploaded,
    checklist.selfieUploaded,
    checklist.addressDocUploaded,
  ];
  const completedChecklistCount = items.filter(Boolean).length;
  const totalChecklistCount = items.length;
  const progressPercent = Math.round((completedChecklistCount / totalChecklistCount) * 100);

  const outstandingForTier2: string[] = [];
  if (!checklist.tier1ProfileComplete) outstandingForTier2.push('Complete Tier 1 personal & residency profile');
  if (!checklist.identityNumberSubmitted) outstandingForTier2.push('Submit your 11-digit BVN or NIN');
  if (!checklist.govIdUploaded) outstandingForTier2.push('Upload a Government-Issued Photo ID');
  if (!checklist.selfieUploaded) outstandingForTier2.push('Upload a clear Portrait Selfie');

  const outstandingForTier3: string[] = [...outstandingForTier2];
  if (!checklist.addressDocUploaded) {
    outstandingForTier3.push('Upload Proof of Address (Utility Bill or Bank Statement)');
  }

  let nextMilestoneLabel = 'Tier 3 Enhanced KYC complete';
  if (currentTierRank === 0) {
    nextMilestoneLabel = 'Complete Step 1 to activate Tier 1';
  } else if (currentTierRank === 1) {
    nextMilestoneLabel =
      profile.status === 'PENDING_REVIEW'
        ? `Awaiting ${profile.targetTier.replace('_', ' ')} compliance decision`
        : checklist.canSubmitTier2
          ? 'Ready to submit for Tier 2 review'
          : `${outstandingForTier2.length} item${outstandingForTier2.length === 1 ? '' : 's'} left for Tier 2`;
  } else if (currentTierRank === 2) {
    nextMilestoneLabel =
      profile.status === 'PENDING_REVIEW' && profile.targetTier === 'TIER_3'
        ? 'Awaiting Tier 3 compliance decision'
        : checklist.canSubmitTier3
          ? 'Ready to submit for Tier 3 review'
          : 'Upload Proof of Address for Tier 3';
  }

  return {
    currentTier: profile.currentTier,
    currentTierRank,
    completedChecklistCount,
    totalChecklistCount,
    progressPercent,
    nextMilestoneLabel,
    outstandingForTier2,
    outstandingForTier3,
  };
}

export function getKycStatusExplanation(profile: PublicKycProfile): KycStatusExplanation {
  const status: KycStatus = profile.status;
  switch (status) {
    case 'APPROVED':
      return {
        tone: 'success',
        heading: `${profile.currentTier.replace('_', ' ')} Approved`,
        detail:
          profile.currentTier === 'TIER_3'
            ? 'Your account has completed enhanced Tier 3 verification with the highest available wallet and transaction ceilings.'
            : `Your account is verified at ${profile.currentTier.replace('_', ' ')}. You may submit additional documents below whenever you want to upgrade to a higher tier.`,
        nextStep:
          profile.currentTier === 'TIER_3'
            ? 'No further identity action is required.'
            : 'Complete the next tier checklist below to raise your daily limits.',
      };
    case 'PENDING_REVIEW':
      return {
        tone: 'warning',
        heading: `Submitted for ${profile.targetTier.replace('_', ' ')} Compliance Review`,
        detail:
          'Your encrypted identity dossier is in our compliance review queue. Submission alone does not raise limits until a compliance reviewer verifies your records.',
        nextStep:
          'You will receive an in-app and email update once review completes. You may still refresh status or inspect uploaded documents below.',
      };
    case 'RESUBMISSION_REQUIRED':
      return {
        tone: 'warning',
        heading: 'Resubmission Required by Compliance',
        detail:
          profile.rejectionReason ||
          'A compliance reviewer requested updated identity details or clearer document images before approving your target tier.',
        nextStep:
          'Review the feedback above, upload replacement documents or update details, and re-submit your dossier for review.',
      };
    case 'REJECTED':
      return {
        tone: 'error',
        heading: 'Verification Dossier Rejected',
        detail:
          profile.rejectionReason ||
          'Your recent verification submission could not be approved. Your previous verified tier limits remain in effect.',
        nextStep:
          'Correct any flagged discrepancies or upload valid documents before submitting a fresh dossier.',
      };
    case 'IN_PROGRESS':
      return {
        tone: 'info',
        heading: 'Verification In Progress',
        detail:
          'Some onboarding details have been saved, but your dossier has not yet been submitted for the next compliance tier.',
        nextStep:
          'Finish the remaining checklist items below and submit your dossier when ready.',
      };
    default:
      return {
        tone: 'info',
        heading: 'Start Tier 1 Identity Onboarding',
        detail:
          'Complete your personal and residency details in Step 1 to unlock Tier 1 wallet eligibility immediately, then add BVN/NIN and documents for higher limits.',
        nextStep: 'Fill out Step 1 below to activate Tier 1.',
      };
  }
}

export function validateTier1ProfileInput(
  values: Tier1FormValues,
  now: Date = new Date()
): Partial<Record<keyof Tier1FormValues, string>> {
  const errors: Partial<Record<keyof Tier1FormValues, string>> = {};

  if (!values.dateOfBirth) {
    errors.dateOfBirth = 'Date of birth is required.';
  } else {
    const dob = new Date(`${values.dateOfBirth}T00:00:00Z`);
    if (Number.isNaN(dob.getTime())) {
      errors.dateOfBirth = 'Enter a valid date of birth.';
    } else {
      const minAdultDob = new Date(
        Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate())
      );
      if (dob > minAdultDob) {
        errors.dateOfBirth = 'Account holders must be at least 18 years old.';
      }
    }
  }

  const iso = values.nationality.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(iso)) {
    errors.nationality = 'Use a 2-letter ISO country code (e.g. NG).';
  }

  if (values.residentialAddress.trim().length < 5) {
    errors.residentialAddress = 'Enter your full residential street address (at least 5 characters).';
  }

  if (values.city.trim().length < 2) {
    errors.city = 'Enter your city or local government area.';
  }

  if (!values.state.trim()) {
    errors.state = 'Select your state of residence.';
  }

  if (values.occupation.trim().length < 2) {
    errors.occupation = 'Enter your occupation or business activity.';
  }

  if (values.sourceOfFunds.trim().length < 2) {
    errors.sourceOfFunds = 'Enter your primary source of funds.';
  }

  return errors;
}

export function validateKycUploadFile(
  file: { name: string; type: string; size: number },
  slot: 'GOV_ID' | 'SELFIE' | 'ADDRESS'
): string | null {
  const allowed: readonly string[] =
    slot === 'SELFIE' ? KYC_ALLOWED_SELFIE_MIMES : KYC_ALLOWED_DOCUMENT_MIMES;

  if (!allowed.includes(file.type)) {
    return slot === 'SELFIE'
      ? 'Portrait selfies must be JPEG, PNG, or WEBP images.'
      : 'Only JPEG, PNG, WEBP, and PDF files are supported.';
  }

  if (file.size <= 0) {
    return 'Selected file appears to be empty.';
  }

  if (file.size > KYC_MAX_FILE_BYTES) {
    return 'File exceeds the 3 MB maximum size limit.';
  }

  return null;
}
