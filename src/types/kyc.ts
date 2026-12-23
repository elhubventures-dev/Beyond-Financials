/**
 * Beyond Financials - Frontend KYC & Tiered Onboarding Types
 */

export type KycTier = 'TIER_0' | 'TIER_1' | 'TIER_2' | 'TIER_3';

export type KycStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'RESUBMISSION_REQUIRED'
  | 'REJECTED';

export type KycDocumentType =
  | 'NATIONAL_ID'
  | 'PASSPORT'
  | 'DRIVERS_LICENSE'
  | 'VOTERS_CARD'
  | 'SELFIE'
  | 'UTILITY_BILL'
  | 'BANK_STATEMENT';

export type KycReviewDecision =
  | 'APPROVE_TIER_1'
  | 'APPROVE_TIER_2'
  | 'APPROVE_TIER_3'
  | 'REQUEST_RESUBMISSION'
  | 'REJECT';

export interface KycTierLimits {
  tier: KycTier;
  label: string;
  singleTransactionLimitNgn: number;
  dailyTransactionLimitNgn: number;
  maxWalletBalanceNgn: number | null;
  requirements: string[];
}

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
  verificationType: 'BVN' | 'NIN' | 'SELFIE' | 'ADDRESS';
  provider: string;
  providerReference: string | null;
  status: 'PENDING' | 'VERIFIED' | 'FAILED' | 'MANUAL_REVIEW';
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
  status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  uploadedAt: string;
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

export interface KycQueueSummary {
  total: number;
  notStarted: number;
  inProgress: number;
  pendingReview: number;
  approved: number;
  resubmissionRequired: number;
  rejected: number;
  byTier: Record<KycTier, number>;
}

export interface KycQueueItem {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  currentTier: KycTier;
  targetTier: KycTier;
  status: KycStatus;
  bvnMasked: string | null;
  ninMasked: string | null;
  documentCount: number;
  submittedAt: string | null;
  updatedAt: string;
}

export const NIGERIAN_STATES = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'FCT (Abuja)',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
] as const;

export const KYC_DOCUMENT_LABELS: Record<KycDocumentType, string> = {
  NATIONAL_ID: 'National ID (NIN Slip / Card)',
  PASSPORT: 'International Passport',
  DRIVERS_LICENSE: "Driver's License",
  VOTERS_CARD: "Voter's Card (PVC)",
  SELFIE: 'Live Portrait Selfie',
  UTILITY_BILL: 'Utility Bill (Last 3 Months)',
  BANK_STATEMENT: 'Bank Statement (Last 3 Months)',
};

export function formatNgnAmount(amount: number | null): string {
  if (amount === null) return 'Unlimited';
  if (amount === 0) return '₦0';
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatKycStatusLabel(status: KycStatus): string {
  switch (status) {
    case 'NOT_STARTED':
      return 'Not Started';
    case 'IN_PROGRESS':
      return 'In Progress';
    case 'PENDING_REVIEW':
      return 'Pending Review';
    case 'APPROVED':
      return 'Verified';
    case 'RESUBMISSION_REQUIRED':
      return 'Resubmission Required';
    case 'REJECTED':
      return 'Rejected';
    default:
      return status;
  }
}

export function formatTierShort(tier: KycTier): string {
  switch (tier) {
    case 'TIER_0':
      return 'Tier 0';
    case 'TIER_1':
      return 'Tier 1';
    case 'TIER_2':
      return 'Tier 2';
    case 'TIER_3':
      return 'Tier 3';
  }
}
