/**
 * Beyond Financials - KYC & Tiered Onboarding Domain Types
 *
 * Aligns with CBN Tiered KYC framework (Tier 0 -> Tier 3) and prepares
 * account-tier limit metadata for Step 3 (Financial Core & Double-Entry Ledger).
 */

export enum KycTier {
  TIER_0 = 'TIER_0',
  TIER_1 = 'TIER_1',
  TIER_2 = 'TIER_2',
  TIER_3 = 'TIER_3',
}

export enum KycStatus {
  NOT_STARTED = 'NOT_STARTED',
  IN_PROGRESS = 'IN_PROGRESS',
  PENDING_REVIEW = 'PENDING_REVIEW',
  APPROVED = 'APPROVED',
  RESUBMISSION_REQUIRED = 'RESUBMISSION_REQUIRED',
  REJECTED = 'REJECTED',
}

export type KycVerificationType = 'BVN' | 'NIN' | 'SELFIE' | 'ADDRESS';
export type KycVerificationStatus = 'PENDING' | 'VERIFIED' | 'FAILED' | 'MANUAL_REVIEW';

export type KycDocumentType =
  | 'NATIONAL_ID'
  | 'PASSPORT'
  | 'DRIVERS_LICENSE'
  | 'VOTERS_CARD'
  | 'SELFIE'
  | 'UTILITY_BILL'
  | 'BANK_STATEMENT';

export const VALID_KYC_DOCUMENT_TYPES: readonly KycDocumentType[] = [
  'NATIONAL_ID',
  'PASSPORT',
  'DRIVERS_LICENSE',
  'VOTERS_CARD',
  'SELFIE',
  'UTILITY_BILL',
  'BANK_STATEMENT',
];

export const GOV_ID_DOCUMENT_TYPES: readonly KycDocumentType[] = [
  'NATIONAL_ID',
  'PASSPORT',
  'DRIVERS_LICENSE',
  'VOTERS_CARD',
];

export const ADDRESS_DOCUMENT_TYPES: readonly KycDocumentType[] = [
  'UTILITY_BILL',
  'BANK_STATEMENT',
];

export type KycDocumentStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export type KycReviewDecision =
  | 'APPROVE_TIER_1'
  | 'APPROVE_TIER_2'
  | 'APPROVE_TIER_3'
  | 'REQUEST_RESUBMISSION'
  | 'REJECT';

export const VALID_REVIEW_DECISIONS: readonly KycReviewDecision[] = [
  'APPROVE_TIER_1',
  'APPROVE_TIER_2',
  'APPROVE_TIER_3',
  'REQUEST_RESUBMISSION',
  'REJECT',
];

export interface KycTierLimits {
  tier: KycTier;
  label: string;
  singleTransactionLimitNgn: number;
  dailyTransactionLimitNgn: number;
  maxWalletBalanceNgn: number | null; // null = unlimited (Tier 3)
  requirements: string[];
}

export const KYC_TIER_LIMITS: Record<KycTier, KycTierLimits> = {
  [KycTier.TIER_0]: {
    tier: KycTier.TIER_0,
    label: 'Tier 0 — Unverified',
    singleTransactionLimitNgn: 0,
    dailyTransactionLimitNgn: 0,
    maxWalletBalanceNgn: 0,
    requirements: ['Complete personal & residency profile to unlock Tier 1'],
  },
  [KycTier.TIER_1]: {
    tier: KycTier.TIER_1,
    label: 'Tier 1 — Basic Identity',
    singleTransactionLimitNgn: 50_000,
    dailyTransactionLimitNgn: 50_000,
    maxWalletBalanceNgn: 300_000,
    requirements: ['Date of birth (18+)', 'Residential address & state', 'Occupation & source of funds'],
  },
  [KycTier.TIER_2]: {
    tier: KycTier.TIER_2,
    label: 'Tier 2 — Verified Identity',
    singleTransactionLimitNgn: 200_000,
    dailyTransactionLimitNgn: 500_000,
    maxWalletBalanceNgn: 500_000,
    requirements: ['Tier 1 completed', '11-digit BVN or NIN verification', 'Government ID & Selfie upload'],
  },
  [KycTier.TIER_3]: {
    tier: KycTier.TIER_3,
    label: 'Tier 3 — Enhanced KYC',
    singleTransactionLimitNgn: 5_000_000,
    dailyTransactionLimitNgn: 10_000_000,
    maxWalletBalanceNgn: null,
    requirements: ['Tier 2 verified', 'Proof of address (Utility bill or Bank statement)', 'Compliance review'],
  },
};

export interface KycProfileEntity {
  userId: string;
  currentTier: KycTier;
  targetTier: KycTier;
  status: KycStatus;
  dateOfBirth: string | null;
  gender: string | null;
  nationality: string;
  residentialAddress: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  occupation: string | null;
  sourceOfFunds: string | null;
  bvnHash: string | null;
  bvnEncrypted: string | null;
  bvnLast4: string | null;
  bvnVerifiedAt: string | null;
  ninHash: string | null;
  ninEncrypted: string | null;
  ninLast4: string | null;
  ninVerifiedAt: string | null;
  selfieVerifiedAt: string | null;
  addressVerifiedAt: string | null;
  rejectionReason: string | null;
  reviewerNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Client-safe KYC profile view — NEVER exposes encrypted ciphertexts or blind hashes.
 */
export interface PublicKycProfile {
  userId: string;
  currentTier: KycTier;
  targetTier: KycTier;
  status: KycStatus;
  limits: KycTierLimits;
  nextTierLimits: KycTierLimits | null;
  dateOfBirth: string | null;
  gender: string | null;
  nationality: string;
  residentialAddress: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  occupation: string | null;
  sourceOfFunds: string | null;
  bvnSubmitted: boolean;
  bvnMasked: string | null;
  bvnVerifiedAt: string | null;
  ninSubmitted: boolean;
  ninMasked: string | null;
  ninVerifiedAt: string | null;
  selfieVerifiedAt: string | null;
  addressVerifiedAt: string | null;
  rejectionReason: string | null;
  reviewedAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface KycVerificationRecord {
  id: string;
  userId: string;
  verificationType: KycVerificationType;
  provider: string;
  providerReference: string | null;
  status: KycVerificationStatus;
  matchScore: number | null;
  maskedIdentifier: string | null;
  failureReason: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface KycDocumentMetadata {
  id: string;
  userId: string;
  documentType: KycDocumentType;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  status: KycDocumentStatus;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  uploadedAt: string;
}

export interface KycDocumentRecord extends KycDocumentMetadata {
  encryptedPayload: string;
}

export interface KycReviewAuditEntry {
  id: string;
  userId: string;
  action: string;
  actor: string;
  fromTier: KycTier | null;
  toTier: KycTier | null;
  fromStatus: KycStatus | null;
  toStatus: KycStatus | null;
  reason: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface KycChecklist {
  tier1ProfileComplete: boolean;
  identityNumberSubmitted: boolean;
  govIdUploaded: boolean;
  selfieUploaded: boolean;
  addressDocUploaded: boolean;
  canSubmitTier2: boolean;
  canSubmitTier3: boolean;
}

export interface KycDossier {
  profile: PublicKycProfile;
  verifications: KycVerificationRecord[];
  documents: KycDocumentMetadata[];
  checklist: KycChecklist;
  auditTrail?: KycReviewAuditEntry[];
  user?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    emailVerified: boolean;
    status: string;
    createdAt: string;
  };
}
