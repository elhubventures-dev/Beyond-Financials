/**
 * Beyond Financials - Persistent KYC & Tiered Onboarding Store
 *
 * Security & Compliance Controls:
 * - Persists to PostgreSQL (`kyc_profiles`, `kyc_verifications`, `kyc_documents`, `kyc_review_audit`)
 *   with ACID transactions and parameterized SQL queries
 * - Hermetic in-memory fallback in `NODE_ENV=test`
 * - BVN/NIN are NEVER stored in plaintext: AES-256-GCM encrypted + keyed HMAC-SHA256 blind index
 * - Document uploads enforce MIME allowlist, 3 MB limit, binary magic-byte checks, and AES-256-GCM encryption
 * - Strict tier progression & compliance audit trail
 */

import { PoolClient } from 'pg';
import {
  ADDRESS_DOCUMENT_TYPES,
  GOV_ID_DOCUMENT_TYPES,
  KYC_TIER_LIMITS,
  KycChecklist,
  KycDocumentMetadata,
  KycDocumentRecord,
  KycDocumentStatus,
  KycDocumentType,
  KycDossier,
  KycProfileEntity,
  KycReviewAuditEntry,
  KycReviewDecision,
  KycStatus,
  KycTier,
  KycVerificationRecord,
  KycVerificationStatus,
  KycVerificationType,
  PublicKycProfile,
  VALID_KYC_DOCUMENT_TYPES,
} from '../types/kyc';
import { CryptoService } from './cryptoService';
import { isDatabaseConfigured, query, withTransaction } from '../db/pool';
import { getKycProvider } from './kycProvider';
import { userStore } from './userStore';
import { leadStore } from './leadStore';

export const MAX_KYC_DOCUMENT_BYTES = 3 * 1024 * 1024; // 3 MB

export const ALLOWED_KYC_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const TIER_ORDER: Record<KycTier, number> = {
  [KycTier.TIER_0]: 0,
  [KycTier.TIER_1]: 1,
  [KycTier.TIER_2]: 2,
  [KycTier.TIER_3]: 3,
};

const NEXT_TIER_MAP: Record<KycTier, KycTier | null> = {
  [KycTier.TIER_0]: KycTier.TIER_1,
  [KycTier.TIER_1]: KycTier.TIER_2,
  [KycTier.TIER_2]: KycTier.TIER_3,
  [KycTier.TIER_3]: null,
};

interface KycProfileRow {
  user_id: string;
  current_tier: string;
  target_tier: string;
  status: string;
  date_of_birth: Date | string | null;
  gender: string | null;
  nationality: string;
  residential_address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  occupation: string | null;
  source_of_funds: string | null;
  bvn_hash: string | null;
  bvn_encrypted: string | null;
  bvn_last4: string | null;
  bvn_verified_at: Date | string | null;
  nin_hash: string | null;
  nin_encrypted: string | null;
  nin_last4: string | null;
  nin_verified_at: Date | string | null;
  selfie_verified_at: Date | string | null;
  address_verified_at: Date | string | null;
  rejection_reason: string | null;
  reviewer_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  submitted_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface KycVerificationRow {
  id: string;
  user_id: string;
  verification_type: string;
  provider: string;
  provider_reference: string | null;
  status: string;
  match_score: string | number | null;
  masked_identifier: string | null;
  failure_reason: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface KycDocumentRow {
  id: string;
  user_id: string;
  document_type: string;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  sha256_checksum: string;
  encrypted_payload?: string;
  status: string;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  uploaded_at: Date | string;
}

interface KycAuditRow {
  id: string;
  user_id: string;
  action: string;
  actor: string;
  from_tier: string | null;
  to_tier: string | null;
  from_status: string | null;
  to_status: string | null;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  created_at: Date | string;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toDateOnly(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function mapProfileRow(row: KycProfileRow): KycProfileEntity {
  return {
    userId: row.user_id,
    currentTier: row.current_tier as KycTier,
    targetTier: row.target_tier as KycTier,
    status: row.status as KycStatus,
    dateOfBirth: toDateOnly(row.date_of_birth),
    gender: row.gender,
    nationality: row.nationality || 'NG',
    residentialAddress: row.residential_address,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    occupation: row.occupation,
    sourceOfFunds: row.source_of_funds,
    bvnHash: row.bvn_hash,
    bvnEncrypted: row.bvn_encrypted,
    bvnLast4: row.bvn_last4,
    bvnVerifiedAt: toIso(row.bvn_verified_at),
    ninHash: row.nin_hash,
    ninEncrypted: row.nin_encrypted,
    ninLast4: row.nin_last4,
    ninVerifiedAt: toIso(row.nin_verified_at),
    selfieVerifiedAt: toIso(row.selfie_verified_at),
    addressVerifiedAt: toIso(row.address_verified_at),
    rejectionReason: row.rejection_reason,
    reviewerNotes: row.reviewer_notes,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso(row.reviewed_at),
    submittedAt: toIso(row.submitted_at),
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

function mapVerificationRow(row: KycVerificationRow): KycVerificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    verificationType: row.verification_type as KycVerificationType,
    provider: row.provider,
    providerReference: row.provider_reference,
    status: row.status as KycVerificationStatus,
    matchScore: row.match_score !== null && row.match_score !== undefined ? Number(row.match_score) : null,
    maskedIdentifier: row.masked_identifier,
    failureReason: row.failure_reason,
    metadata: row.metadata || {},
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

function mapDocumentMetadata(row: KycDocumentRow): KycDocumentMetadata {
  return {
    id: row.id,
    userId: row.user_id,
    documentType: row.document_type as KycDocumentType,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    sha256Checksum: row.sha256_checksum,
    status: row.status as KycDocumentStatus,
    rejectionReason: row.rejection_reason,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso(row.reviewed_at),
    uploadedAt: toIso(row.uploaded_at) || new Date().toISOString(),
  };
}

function mapAuditRow(row: KycAuditRow): KycReviewAuditEntry {
  return {
    id: row.id,
    userId: row.user_id,
    action: row.action,
    actor: row.actor,
    fromTier: (row.from_tier as KycTier | null) ?? null,
    toTier: (row.to_tier as KycTier | null) ?? null,
    fromStatus: (row.from_status as KycStatus | null) ?? null,
    toStatus: (row.to_status as KycStatus | null) ?? null,
    reason: row.reason,
    metadata: row.metadata || {},
    createdAt: toIso(row.created_at) || new Date().toISOString(),
  };
}

/**
 * Verifies binary magic bytes match the declared MIME type to block disguised files (HTML/SVG/scripts).
 */
export function verifyMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export function sanitizeFileName(raw: string): string {
  const base = raw.replace(/^.*[\\/]/, '').replace(/[^a-zA-Z0-9._-]/g, '_');
  const trimmed = base.slice(0, 120);
  return trimmed.length > 0 ? trimmed : 'kyc_document';
}

export interface Tier1ProfileInput {
  dateOfBirth: string;
  gender: 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';
  nationality?: string;
  residentialAddress: string;
  city: string;
  state: string;
  postalCode?: string;
  occupation: string;
  sourceOfFunds: string;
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

class KycStoreService {
  private profiles = new Map<string, KycProfileEntity>();
  private verifications = new Map<string, KycVerificationRecord[]>();
  private documents = new Map<string, KycDocumentRecord>();
  private auditTrail = new Map<string, KycReviewAuditEntry[]>();

  private buildDefaultProfile(userId: string): KycProfileEntity {
    const now = new Date().toISOString();
    return {
      userId,
      currentTier: KycTier.TIER_0,
      targetTier: KycTier.TIER_1,
      status: KycStatus.NOT_STARTED,
      dateOfBirth: null,
      gender: null,
      nationality: 'NG',
      residentialAddress: null,
      city: null,
      state: null,
      postalCode: null,
      occupation: null,
      sourceOfFunds: null,
      bvnHash: null,
      bvnEncrypted: null,
      bvnLast4: null,
      bvnVerifiedAt: null,
      ninHash: null,
      ninEncrypted: null,
      ninLast4: null,
      ninVerifiedAt: null,
      selfieVerifiedAt: null,
      addressVerifiedAt: null,
      rejectionReason: null,
      reviewerNotes: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  public toPublicProfile(entity: KycProfileEntity): PublicKycProfile {
    const nextTier = NEXT_TIER_MAP[entity.currentTier];
    return {
      userId: entity.userId,
      currentTier: entity.currentTier,
      targetTier: entity.targetTier,
      status: entity.status,
      limits: KYC_TIER_LIMITS[entity.currentTier],
      nextTierLimits: nextTier ? KYC_TIER_LIMITS[nextTier] : null,
      dateOfBirth: entity.dateOfBirth,
      gender: entity.gender,
      nationality: entity.nationality,
      residentialAddress: entity.residentialAddress,
      city: entity.city,
      state: entity.state,
      postalCode: entity.postalCode,
      occupation: entity.occupation,
      sourceOfFunds: entity.sourceOfFunds,
      bvnSubmitted: Boolean(entity.bvnHash),
      bvnMasked: entity.bvnLast4 ? `*******${entity.bvnLast4}` : null,
      bvnVerifiedAt: entity.bvnVerifiedAt,
      ninSubmitted: Boolean(entity.ninHash),
      ninMasked: entity.ninLast4 ? `*******${entity.ninLast4}` : null,
      ninVerifiedAt: entity.ninVerifiedAt,
      selfieVerifiedAt: entity.selfieVerifiedAt,
      addressVerifiedAt: entity.addressVerifiedAt,
      rejectionReason: entity.rejectionReason,
      reviewedAt: entity.reviewedAt,
      submittedAt: entity.submittedAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  public computeChecklist(profile: KycProfileEntity, docs: KycDocumentMetadata[]): KycChecklist {
    const activeDocs = docs.filter((d) => d.status !== 'REJECTED');
    const tier1ProfileComplete = Boolean(
      profile.dateOfBirth &&
        profile.gender &&
        profile.residentialAddress &&
        profile.city &&
        profile.state &&
        profile.occupation &&
        profile.sourceOfFunds
    );
    const identityNumberSubmitted = Boolean(profile.bvnHash || profile.ninHash);
    const govIdUploaded = activeDocs.some((d) => GOV_ID_DOCUMENT_TYPES.includes(d.documentType));
    const selfieUploaded = activeDocs.some((d) => d.documentType === 'SELFIE');
    const addressDocUploaded = activeDocs.some((d) => ADDRESS_DOCUMENT_TYPES.includes(d.documentType));

    const canSubmitTier2 =
      tier1ProfileComplete && identityNumberSubmitted && govIdUploaded && selfieUploaded;
    const canSubmitTier3 =
      (TIER_ORDER[profile.currentTier] >= TIER_ORDER[KycTier.TIER_2] || canSubmitTier2) &&
      addressDocUploaded;

    return {
      tier1ProfileComplete,
      identityNumberSubmitted,
      govIdUploaded,
      selfieUploaded,
      addressDocUploaded,
      canSubmitTier2,
      canSubmitTier3,
    };
  }

  private async insertAuditWithClient(
    client: PoolClient,
    entry: Omit<KycReviewAuditEntry, 'id' | 'createdAt'>
  ): Promise<void> {
    await client.query(
      `INSERT INTO kyc_review_audit
         (id, user_id, action, actor, from_tier, to_tier, from_status, to_status, reason, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
      [
        CryptoService.generateId('kycaud', 10),
        entry.userId,
        entry.action,
        entry.actor,
        entry.fromTier,
        entry.toTier,
        entry.fromStatus,
        entry.toStatus,
        entry.reason,
        JSON.stringify(entry.metadata || {}),
        new Date().toISOString(),
      ]
    );
  }

  private recordMemoryAudit(entry: Omit<KycReviewAuditEntry, 'id' | 'createdAt'>): void {
    const list = this.auditTrail.get(entry.userId) || [];
    list.unshift({
      id: CryptoService.generateId('kycaud', 10),
      createdAt: new Date().toISOString(),
      ...entry,
    });
    this.auditTrail.set(entry.userId, list);
  }

  public async getOrCreateProfile(userId: string): Promise<KycProfileEntity> {
    if (isDatabaseConfigured()) {
      const existing = await query<KycProfileRow>(
        'SELECT * FROM kyc_profiles WHERE user_id = $1 LIMIT 1',
        [userId]
      );
      if (existing.rows[0]) return mapProfileRow(existing.rows[0]);

      const now = new Date().toISOString();
      const inserted = await query<KycProfileRow>(
        `INSERT INTO kyc_profiles (user_id, current_tier, target_tier, status, nationality, created_at, updated_at)
         VALUES ($1, 'TIER_0', 'TIER_1', 'NOT_STARTED', 'NG', $2, $2)
         ON CONFLICT (user_id) DO UPDATE SET updated_at = kyc_profiles.updated_at
         RETURNING *`,
        [userId, now]
      );
      return mapProfileRow(inserted.rows[0]);
    }

    const existing = this.profiles.get(userId);
    if (existing) return existing;
    const created = this.buildDefaultProfile(userId);
    this.profiles.set(userId, created);
    return created;
  }

  public async getCustomerDossier(userId: string): Promise<KycDossier> {
    const profile = await this.getOrCreateProfile(userId);

    if (isDatabaseConfigured()) {
      const [verifRes, docRes] = await Promise.all([
        query<KycVerificationRow>(
          'SELECT * FROM kyc_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25',
          [userId]
        ),
        query<KycDocumentRow>(
          `SELECT id, user_id, document_type, file_name, mime_type, file_size_bytes,
                  sha256_checksum, status, rejection_reason, reviewed_by, reviewed_at, uploaded_at
             FROM kyc_documents
            WHERE user_id = $1
            ORDER BY uploaded_at DESC`,
          [userId]
        ),
      ]);
      const verifications = verifRes.rows.map(mapVerificationRow);
      const documents = docRes.rows.map(mapDocumentMetadata);
      return {
        profile: this.toPublicProfile(profile),
        verifications,
        documents,
        checklist: this.computeChecklist(profile, documents),
      };
    }

    const verifications = [...(this.verifications.get(userId) || [])];
    const documents = Array.from(this.documents.values())
      .filter((d) => d.userId === userId)
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
      .map(({ encryptedPayload: _omit, ...meta }) => meta);

    return {
      profile: this.toPublicProfile(profile),
      verifications,
      documents,
      checklist: this.computeChecklist(profile, documents),
    };
  }

  public async updateTier1Profile(
    userId: string,
    input: Tier1ProfileInput,
    ipAddress?: string,
    userAgent?: string
  ): Promise<KycDossier> {
    const now = new Date().toISOString();
    const nationality = (input.nationality || 'NG').trim().toUpperCase();

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO kyc_profiles (user_id, current_tier, target_tier, status, nationality, created_at, updated_at)
           VALUES ($1, 'TIER_0', 'TIER_1', 'NOT_STARTED', 'NG', $2, $2)
           ON CONFLICT (user_id) DO NOTHING`,
          [userId, now]
        );
        const currentRes = await client.query<KycProfileRow>(
          'SELECT * FROM kyc_profiles WHERE user_id = $1 FOR UPDATE',
          [userId]
        );
        const current = mapProfileRow(currentRes.rows[0]);

        const nextTier =
          TIER_ORDER[current.currentTier] < TIER_ORDER[KycTier.TIER_1]
            ? KycTier.TIER_1
            : current.currentTier;
        const nextTarget =
          TIER_ORDER[current.targetTier] <= TIER_ORDER[KycTier.TIER_1]
            ? KycTier.TIER_2
            : current.targetTier;
        const nextStatus =
          current.status === KycStatus.NOT_STARTED || current.status === KycStatus.IN_PROGRESS
            ? KycStatus.APPROVED
            : current.status;

        await client.query(
          `UPDATE kyc_profiles
              SET current_tier = $2,
                  target_tier = $3,
                  status = $4,
                  date_of_birth = $5,
                  gender = $6,
                  nationality = $7,
                  residential_address = $8,
                  city = $9,
                  state = $10,
                  postal_code = $11,
                  occupation = $12,
                  source_of_funds = $13,
                  updated_at = $14
            WHERE user_id = $1`,
          [
            userId,
            nextTier,
            nextTarget,
            nextStatus,
            input.dateOfBirth,
            input.gender,
            nationality,
            input.residentialAddress.trim(),
            input.city.trim(),
            input.state.trim(),
            input.postalCode?.trim() || null,
            input.occupation.trim(),
            input.sourceOfFunds.trim(),
            now,
          ]
        );

        await this.insertAuditWithClient(client, {
          userId,
          action: nextTier !== current.currentTier ? 'TIER_1_ACTIVATED' : 'TIER_1_PROFILE_UPDATED',
          actor: userId,
          fromTier: current.currentTier,
          toTier: nextTier,
          fromStatus: current.status,
          toStatus: nextStatus,
          reason: null,
          metadata: { state: input.state.trim(), nationality },
        });
      });

      await userStore.recordSecurityEvent('PROFILE_UPDATED', userId, userId, ipAddress, userAgent, {
        scope: 'kyc_tier_1',
      });
      return this.getCustomerDossier(userId);
    }

    // In-memory fallback
    const current = await this.getOrCreateProfile(userId);
    const prevTier = current.currentTier;
    const prevStatus = current.status;

    current.dateOfBirth = input.dateOfBirth;
    current.gender = input.gender;
    current.nationality = nationality;
    current.residentialAddress = input.residentialAddress.trim();
    current.city = input.city.trim();
    current.state = input.state.trim();
    current.postalCode = input.postalCode?.trim() || null;
    current.occupation = input.occupation.trim();
    current.sourceOfFunds = input.sourceOfFunds.trim();
    if (TIER_ORDER[current.currentTier] < TIER_ORDER[KycTier.TIER_1]) {
      current.currentTier = KycTier.TIER_1;
    }
    if (TIER_ORDER[current.targetTier] <= TIER_ORDER[KycTier.TIER_1]) {
      current.targetTier = KycTier.TIER_2;
    }
    if (current.status === KycStatus.NOT_STARTED || current.status === KycStatus.IN_PROGRESS) {
      current.status = KycStatus.APPROVED;
    }
    current.updatedAt = now;

    this.recordMemoryAudit({
      userId,
      action: current.currentTier !== prevTier ? 'TIER_1_ACTIVATED' : 'TIER_1_PROFILE_UPDATED',
      actor: userId,
      fromTier: prevTier,
      toTier: current.currentTier,
      fromStatus: prevStatus,
      toStatus: current.status,
      reason: null,
      metadata: { state: current.state, nationality },
    });

    await userStore.recordSecurityEvent('PROFILE_UPDATED', userId, userId, ipAddress, userAgent, {
      scope: 'kyc_tier_1',
    });
    return this.getCustomerDossier(userId);
  }

  public async submitIdentityNumber(
    userId: string,
    input: { type: 'BVN' | 'NIN'; identityNumber: string }
  ): Promise<{ verification: KycVerificationRecord; dossier: KycDossier }> {
    const cleaned = input.identityNumber.replace(/\D/g, '');
    if (!/^\d{11}$/.test(cleaned)) {
      throw new Error(`${input.type} must be exactly 11 numeric digits.`);
    }

    const user = await userStore.findById(userId);
    if (!user) {
      throw new Error('User account not found.');
    }

    const profile = await this.getOrCreateProfile(userId);
    const blindHash = CryptoService.hashIdentityNumber(input.type, cleaned);
    const encrypted = CryptoService.encryptField(cleaned);
    const last4 = cleaned.slice(-4);
    const masked = CryptoService.maskIdentityNumber(cleaned);

    // Check blind-index uniqueness across other accounts
    if (isDatabaseConfigured()) {
      const col = input.type === 'BVN' ? 'bvn_hash' : 'nin_hash';
      const dupRes = await query<{ user_id: string }>(
        `SELECT user_id FROM kyc_profiles WHERE ${col} = $1 AND user_id <> $2 LIMIT 1`,
        [blindHash, userId]
      );
      if (dupRes.rows[0]) {
        throw new Error(`This ${input.type} is already associated with another account.`);
      }
    } else {
      for (const other of this.profiles.values()) {
        if (other.userId === userId) continue;
        const otherHash = input.type === 'BVN' ? other.bvnHash : other.ninHash;
        if (otherHash && otherHash === blindHash) {
          throw new Error(`This ${input.type} is already associated with another account.`);
        }
      }
    }

    // Invoke pluggable verification provider
    const providerResult = await getKycProvider().verifyIdentityNumber({
      userId,
      type: input.type,
      identityNumber: cleaned,
      firstName: user.firstName,
      lastName: user.lastName,
      dateOfBirth: profile.dateOfBirth,
    });

    const now = new Date().toISOString();
    const verifRecord: KycVerificationRecord = {
      id: CryptoService.generateId('kycv', 10),
      userId,
      verificationType: input.type,
      provider: providerResult.provider,
      providerReference: providerResult.providerReference,
      status: providerResult.status,
      matchScore: providerResult.matchScore,
      maskedIdentifier: masked,
      failureReason: providerResult.failureReason || null,
      metadata: providerResult.metadata || {},
      createdAt: now,
      updatedAt: now,
    };

    const isVerified = providerResult.status === 'VERIFIED';
    const isFailed = providerResult.status === 'FAILED';

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO kyc_verifications
             (id, user_id, verification_type, provider, provider_reference, status, match_score,
              masked_identifier, failure_reason, metadata, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $11)`,
          [
            verifRecord.id,
            userId,
            verifRecord.verificationType,
            verifRecord.provider,
            verifRecord.providerReference,
            verifRecord.status,
            verifRecord.matchScore,
            verifRecord.maskedIdentifier,
            verifRecord.failureReason,
            JSON.stringify(verifRecord.metadata),
            now,
          ]
        );

        if (!isFailed) {
          if (input.type === 'BVN') {
            await client.query(
              `UPDATE kyc_profiles
                  SET bvn_hash = $2,
                      bvn_encrypted = $3,
                      bvn_last4 = $4,
                      bvn_verified_at = COALESCE($5, bvn_verified_at),
                      target_tier = CASE WHEN current_tier IN ('TIER_0', 'TIER_1') THEN 'TIER_2' ELSE target_tier END,
                      status = CASE WHEN status IN ('NOT_STARTED', 'RESUBMISSION_REQUIRED') THEN 'IN_PROGRESS' ELSE status END,
                      updated_at = $6
                WHERE user_id = $1`,
              [userId, blindHash, encrypted, last4, isVerified ? now : null, now]
            );
          } else {
            await client.query(
              `UPDATE kyc_profiles
                  SET nin_hash = $2,
                      nin_encrypted = $3,
                      nin_last4 = $4,
                      nin_verified_at = COALESCE($5, nin_verified_at),
                      target_tier = CASE WHEN current_tier IN ('TIER_0', 'TIER_1') THEN 'TIER_2' ELSE target_tier END,
                      status = CASE WHEN status IN ('NOT_STARTED', 'RESUBMISSION_REQUIRED') THEN 'IN_PROGRESS' ELSE status END,
                      updated_at = $6
                WHERE user_id = $1`,
              [userId, blindHash, encrypted, last4, isVerified ? now : null, now]
            );
          }
        }

        await this.insertAuditWithClient(client, {
          userId,
          action: `${input.type}_VERIFICATION_${providerResult.status}`,
          actor: userId,
          fromTier: profile.currentTier,
          toTier: profile.currentTier,
          fromStatus: profile.status,
          toStatus: profile.status,
          reason: providerResult.failureReason || null,
          metadata: { provider: providerResult.provider, maskedIdentifier: masked },
        });
      });
    } else {
      const existingVerifs = this.verifications.get(userId) || [];
      existingVerifs.unshift(verifRecord);
      this.verifications.set(userId, existingVerifs);

      if (!isFailed) {
        if (input.type === 'BVN') {
          profile.bvnHash = blindHash;
          profile.bvnEncrypted = encrypted;
          profile.bvnLast4 = last4;
          if (isVerified) profile.bvnVerifiedAt = now;
        } else {
          profile.ninHash = blindHash;
          profile.ninEncrypted = encrypted;
          profile.ninLast4 = last4;
          if (isVerified) profile.ninVerifiedAt = now;
        }
        if (TIER_ORDER[profile.currentTier] < TIER_ORDER[KycTier.TIER_2]) {
          profile.targetTier = KycTier.TIER_2;
        }
        if (
          profile.status === KycStatus.NOT_STARTED ||
          profile.status === KycStatus.RESUBMISSION_REQUIRED
        ) {
          profile.status = KycStatus.IN_PROGRESS;
        }
        profile.updatedAt = now;
      }

      this.recordMemoryAudit({
        userId,
        action: `${input.type}_VERIFICATION_${providerResult.status}`,
        actor: userId,
        fromTier: profile.currentTier,
        toTier: profile.currentTier,
        fromStatus: profile.status,
        toStatus: profile.status,
        reason: providerResult.failureReason || null,
        metadata: { provider: providerResult.provider, maskedIdentifier: masked },
      });
    }

    const dossier = await this.getCustomerDossier(userId);
    return { verification: verifRecord, dossier };
  }

  public async uploadDocument(
    userId: string,
    input: {
      documentType: KycDocumentType;
      fileName: string;
      mimeType: string;
      base64Data: string;
    }
  ): Promise<{ document: KycDocumentMetadata; dossier: KycDossier }> {
    if (!VALID_KYC_DOCUMENT_TYPES.includes(input.documentType)) {
      throw new Error('Unsupported KYC document type.');
    }

    const normalizedMime = input.mimeType.trim().toLowerCase();
    if (!ALLOWED_KYC_MIME_TYPES.has(normalizedMime)) {
      throw new Error('Only JPEG, PNG, WEBP, and PDF files are permitted for KYC documents.');
    }

    // Strip optional data URI prefix safely
    const rawBase64 = input.base64Data.includes(',')
      ? input.base64Data.slice(input.base64Data.indexOf(',') + 1).trim()
      : input.base64Data.trim();

    if (!rawBase64 || !/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
      throw new Error('Document data must be valid base64.');
    }

    const decoded = Buffer.from(rawBase64, 'base64');
    if (decoded.length === 0) {
      throw new Error('Uploaded document is empty.');
    }
    if (decoded.length > MAX_KYC_DOCUMENT_BYTES) {
      throw new Error('Document exceeds the maximum size limit of 3 MB.');
    }
    if (!verifyMagicBytes(decoded, normalizedMime)) {
      throw new Error('File content does not match the declared file type.');
    }

    const profile = await this.getOrCreateProfile(userId);
    const safeName = sanitizeFileName(input.fileName);
    const sha256Checksum = CryptoService.sha256Buffer(decoded);
    const encryptedPayload = CryptoService.encryptField(decoded.toString('base64'));
    const now = new Date().toISOString();
    const docId = CryptoService.generateId('kycdoc', 10);

    const metadata: KycDocumentMetadata = {
      id: docId,
      userId,
      documentType: input.documentType,
      fileName: safeName,
      mimeType: normalizedMime,
      fileSizeBytes: decoded.length,
      sha256Checksum,
      status: 'PENDING',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      uploadedAt: now,
    };

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO kyc_documents
             (id, user_id, document_type, file_name, mime_type, file_size_bytes,
              sha256_checksum, encrypted_payload, status, uploaded_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9)`,
          [
            docId,
            userId,
            metadata.documentType,
            metadata.fileName,
            metadata.mimeType,
            metadata.fileSizeBytes,
            metadata.sha256Checksum,
            encryptedPayload,
            now,
          ]
        );

        await client.query(
          `UPDATE kyc_profiles
              SET status = CASE WHEN status IN ('NOT_STARTED', 'RESUBMISSION_REQUIRED') THEN 'IN_PROGRESS' ELSE status END,
                  updated_at = $2
            WHERE user_id = $1`,
          [userId, now]
        );

        await this.insertAuditWithClient(client, {
          userId,
          action: 'KYC_DOCUMENT_UPLOADED',
          actor: userId,
          fromTier: profile.currentTier,
          toTier: profile.currentTier,
          fromStatus: profile.status,
          toStatus: profile.status,
          reason: null,
          metadata: { documentId: docId, documentType: metadata.documentType, mimeType: normalizedMime },
        });
      });
    } else {
      this.documents.set(docId, { ...metadata, encryptedPayload });
      if (
        profile.status === KycStatus.NOT_STARTED ||
        profile.status === KycStatus.RESUBMISSION_REQUIRED
      ) {
        profile.status = KycStatus.IN_PROGRESS;
      }
      profile.updatedAt = now;

      this.recordMemoryAudit({
        userId,
        action: 'KYC_DOCUMENT_UPLOADED',
        actor: userId,
        fromTier: profile.currentTier,
        toTier: profile.currentTier,
        fromStatus: profile.status,
        toStatus: profile.status,
        reason: null,
        metadata: { documentId: docId, documentType: metadata.documentType, mimeType: normalizedMime },
      });
    }

    const dossier = await this.getCustomerDossier(userId);
    return { document: metadata, dossier };
  }

  public async getDocumentForDownload(
    documentId: string,
    requester: { ownerUserId?: string; expectedUserId?: string; isComplianceReviewer: boolean; actor: string }
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
    let record: KycDocumentRecord | null = null;

    if (isDatabaseConfigured()) {
      const res = await query<KycDocumentRow>(
        'SELECT * FROM kyc_documents WHERE id = $1 LIMIT 1',
        [documentId]
      );
      const row = res.rows[0];
      if (!row || !row.encrypted_payload) return null;
      record = { ...mapDocumentMetadata(row), encryptedPayload: row.encrypted_payload };
    } else {
      record = this.documents.get(documentId) || null;
    }

    if (!record) return null;

    if (requester.expectedUserId && record.userId !== requester.expectedUserId) {
      return null;
    }

    if (!requester.isComplianceReviewer && record.userId !== requester.ownerUserId) {
      return null;
    }

    const decryptedBase64 = CryptoService.decryptField(record.encryptedPayload);
    const buffer = Buffer.from(decryptedBase64, 'base64');

    if (requester.isComplianceReviewer) {
      if (isDatabaseConfigured()) {
        await query(
          `INSERT INTO kyc_review_audit (id, user_id, action, actor, metadata, created_at)
           VALUES ($1, $2, 'KYC_DOCUMENT_ACCESSED', $3, $4::jsonb, $5)`,
          [
            CryptoService.generateId('kycaud', 10),
            record.userId,
            requester.actor,
            JSON.stringify({ documentId: record.id, documentType: record.documentType }),
            new Date().toISOString(),
          ]
        );
      } else {
        this.recordMemoryAudit({
          userId: record.userId,
          action: 'KYC_DOCUMENT_ACCESSED',
          actor: requester.actor,
          fromTier: null,
          toTier: null,
          fromStatus: null,
          toStatus: null,
          reason: null,
          metadata: { documentId: record.id, documentType: record.documentType },
        });
      }
    }

    return {
      buffer,
      mimeType: record.mimeType,
      fileName: record.fileName,
    };
  }

  public async submitForComplianceReview(
    userId: string,
    requestedTier: KycTier.TIER_2 | KycTier.TIER_3
  ): Promise<KycDossier> {
    const dossier = await this.getCustomerDossier(userId);
    const { checklist, profile } = dossier;

    if (requestedTier === KycTier.TIER_2 && !checklist.canSubmitTier2) {
      throw new Error(
        'To submit for Tier 2 review, complete your Tier 1 profile, submit your BVN or NIN, and upload both a Government ID and a Selfie.'
      );
    }

    if (requestedTier === KycTier.TIER_3 && !checklist.canSubmitTier3) {
      throw new Error(
        'To submit for Tier 3 review, complete Tier 2 verification requirements and upload a Proof of Address document.'
      );
    }

    if (TIER_ORDER[profile.currentTier] >= TIER_ORDER[requestedTier]) {
      throw new Error(`Your account is already verified at ${profile.currentTier}.`);
    }

    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE kyc_profiles
              SET target_tier = $2,
                  status = 'PENDING_REVIEW',
                  rejection_reason = NULL,
                  submitted_at = $3,
                  updated_at = $3
            WHERE user_id = $1`,
          [userId, requestedTier, now]
        );

        await this.insertAuditWithClient(client, {
          userId,
          action: 'KYC_SUBMITTED_FOR_REVIEW',
          actor: userId,
          fromTier: profile.currentTier,
          toTier: profile.currentTier,
          fromStatus: profile.status,
          toStatus: KycStatus.PENDING_REVIEW,
          reason: null,
          metadata: { requestedTier },
        });
      });
    } else {
      const entity = await this.getOrCreateProfile(userId);
      const prevStatus = entity.status;
      entity.targetTier = requestedTier;
      entity.status = KycStatus.PENDING_REVIEW;
      entity.rejectionReason = null;
      entity.submittedAt = now;
      entity.updatedAt = now;

      this.recordMemoryAudit({
        userId,
        action: 'KYC_SUBMITTED_FOR_REVIEW',
        actor: userId,
        fromTier: entity.currentTier,
        toTier: entity.currentTier,
        fromStatus: prevStatus,
        toStatus: KycStatus.PENDING_REVIEW,
        reason: null,
        metadata: { requestedTier },
      });
    }

    await leadStore.recordAudit({
      action: 'KYC_SUBMISSION_QUEUED',
      actor: userId,
      targetId: userId,
      details: { requestedTier },
      level: 'INFO',
    });

    return this.getCustomerDossier(userId);
  }

  public async listReviewQueue(params: {
    status?: KycStatus | 'ALL';
    tier?: KycTier | 'ALL';
    q?: string;
    limit?: number;
  } = {}): Promise<{ items: KycQueueItem[]; summary: KycQueueSummary }> {
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 50), 200);

    const summary: KycQueueSummary = {
      total: 0,
      notStarted: 0,
      inProgress: 0,
      pendingReview: 0,
      approved: 0,
      resubmissionRequired: 0,
      rejected: 0,
      byTier: {
        [KycTier.TIER_0]: 0,
        [KycTier.TIER_1]: 0,
        [KycTier.TIER_2]: 0,
        [KycTier.TIER_3]: 0,
      },
    };

    if (isDatabaseConfigured()) {
      const [statusStats, tierStats] = await Promise.all([
        query<{ status: string; count: string }>(
          'SELECT status, COUNT(*)::text AS count FROM kyc_profiles GROUP BY status'
        ),
        query<{ current_tier: string; count: string }>(
          'SELECT current_tier, COUNT(*)::text AS count FROM kyc_profiles GROUP BY current_tier'
        ),
      ]);

      for (const row of statusStats.rows) {
        const c = Number(row.count);
        summary.total += c;
        if (row.status === KycStatus.NOT_STARTED) summary.notStarted = c;
        else if (row.status === KycStatus.IN_PROGRESS) summary.inProgress = c;
        else if (row.status === KycStatus.PENDING_REVIEW) summary.pendingReview = c;
        else if (row.status === KycStatus.APPROVED) summary.approved = c;
        else if (row.status === KycStatus.RESUBMISSION_REQUIRED) summary.resubmissionRequired = c;
        else if (row.status === KycStatus.REJECTED) summary.rejected = c;
      }

      for (const row of tierStats.rows) {
        const t = row.current_tier as KycTier;
        if (t in summary.byTier) summary.byTier[t] = Number(row.count);
      }

      const conditions: string[] = [];
      const values: unknown[] = [];

      if (params.status && params.status !== 'ALL') {
        values.push(params.status);
        conditions.push(`p.status = $${values.length}`);
      }
      if (params.tier && params.tier !== 'ALL') {
        values.push(params.tier);
        conditions.push(`p.current_tier = $${values.length}`);
      }
      if (params.q && params.q.trim()) {
        values.push(`%${params.q.trim()}%`);
        const idx = values.length;
        conditions.push(
          `(u.first_name ILIKE $${idx} OR u.last_name ILIKE $${idx} OR u.email ILIKE $${idx} OR u.id ILIKE $${idx})`
        );
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      values.push(safeLimit);

      const rowsRes = await query<{
        user_id: string;
        first_name: string;
        last_name: string;
        email: string;
        phone: string;
        current_tier: string;
        target_tier: string;
        status: string;
        bvn_last4: string | null;
        nin_last4: string | null;
        doc_count: string;
        submitted_at: Date | string | null;
        updated_at: Date | string;
      }>(
        `SELECT p.user_id, u.first_name, u.last_name, u.email, u.phone,
                p.current_tier, p.target_tier, p.status, p.bvn_last4, p.nin_last4,
                p.submitted_at, p.updated_at,
                (SELECT COUNT(*)::text FROM kyc_documents d WHERE d.user_id = p.user_id) AS doc_count
           FROM kyc_profiles p
           JOIN users u ON u.id = p.user_id
           ${whereSql}
          ORDER BY
            CASE WHEN p.status = 'PENDING_REVIEW' THEN 0 ELSE 1 END,
            COALESCE(p.submitted_at, p.updated_at) DESC
          LIMIT $${values.length}`,
        values
      );

      const items: KycQueueItem[] = rowsRes.rows.map((r) => ({
        userId: r.user_id,
        firstName: r.first_name,
        lastName: r.last_name,
        email: r.email,
        phone: r.phone,
        currentTier: r.current_tier as KycTier,
        targetTier: r.target_tier as KycTier,
        status: r.status as KycStatus,
        bvnMasked: r.bvn_last4 ? `*******${r.bvn_last4}` : null,
        ninMasked: r.nin_last4 ? `*******${r.nin_last4}` : null,
        documentCount: Number(r.doc_count || 0),
        submittedAt: toIso(r.submitted_at),
        updatedAt: toIso(r.updated_at) || new Date().toISOString(),
      }));

      return { items, summary };
    }

    // In-memory fallback
    const allProfiles = Array.from(this.profiles.values());
    for (const p of allProfiles) {
      summary.total += 1;
      if (p.status === KycStatus.NOT_STARTED) summary.notStarted += 1;
      else if (p.status === KycStatus.IN_PROGRESS) summary.inProgress += 1;
      else if (p.status === KycStatus.PENDING_REVIEW) summary.pendingReview += 1;
      else if (p.status === KycStatus.APPROVED) summary.approved += 1;
      else if (p.status === KycStatus.RESUBMISSION_REQUIRED) summary.resubmissionRequired += 1;
      else if (p.status === KycStatus.REJECTED) summary.rejected += 1;
      summary.byTier[p.currentTier] = (summary.byTier[p.currentTier] || 0) + 1;
    }

    const items: KycQueueItem[] = [];
    for (const p of allProfiles) {
      if (params.status && params.status !== 'ALL' && p.status !== params.status) continue;
      if (params.tier && params.tier !== 'ALL' && p.currentTier !== params.tier) continue;
      const user = await userStore.findById(p.userId);
      if (!user) continue;

      if (params.q && params.q.trim()) {
        const needle = params.q.trim().toLowerCase();
        const hay = `${user.firstName} ${user.lastName} ${user.email} ${user.id}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }

      const docCount = Array.from(this.documents.values()).filter((d) => d.userId === p.userId).length;
      items.push({
        userId: p.userId,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        currentTier: p.currentTier,
        targetTier: p.targetTier,
        status: p.status,
        bvnMasked: p.bvnLast4 ? `*******${p.bvnLast4}` : null,
        ninMasked: p.ninLast4 ? `*******${p.ninLast4}` : null,
        documentCount: docCount,
        submittedAt: p.submittedAt,
        updatedAt: p.updatedAt,
      });
    }

    items.sort((a, b) => {
      const aPending = a.status === KycStatus.PENDING_REVIEW ? 0 : 1;
      const bPending = b.status === KycStatus.PENDING_REVIEW ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

    return { items: items.slice(0, safeLimit), summary };
  }

  public async getComplianceDossier(userId: string): Promise<KycDossier | null> {
    const user = await userStore.findById(userId);
    if (!user) return null;

    const dossier = await this.getCustomerDossier(userId);
    let auditTrail: KycReviewAuditEntry[] = [];

    if (isDatabaseConfigured()) {
      const auditRes = await query<KycAuditRow>(
        'SELECT * FROM kyc_review_audit WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
        [userId]
      );
      auditTrail = auditRes.rows.map(mapAuditRow);
    } else {
      auditTrail = [...(this.auditTrail.get(userId) || [])];
    }

    return {
      ...dossier,
      auditTrail,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        emailVerified: Boolean(user.emailVerifiedAt),
        status: user.status,
        createdAt: user.createdAt,
      },
    };
  }

  public async reviewSubmission(
    userId: string,
    input: {
      decision: KycReviewDecision;
      reason?: string;
      notes?: string;
    },
    actor: string
  ): Promise<KycDossier> {
    const user = await userStore.findById(userId);
    if (!user) {
      throw new Error('Customer account not found.');
    }

    const needsReason =
      input.decision === 'REJECT' || input.decision === 'REQUEST_RESUBMISSION';
    if (needsReason && (!input.reason || input.reason.trim().length < 5)) {
      throw new Error('A compliance reason (at least 5 characters) is required when rejecting or requesting resubmission.');
    }

    const currentDossier = await this.getCustomerDossier(userId);
    const { profile: currentPublic, checklist } = currentDossier;

    if (input.decision === 'APPROVE_TIER_2' && !checklist.canSubmitTier2) {
      throw new Error('Cannot approve Tier 2: customer has not completed Tier 2 requirements.');
    }
    if (input.decision === 'APPROVE_TIER_3' && !checklist.canSubmitTier3) {
      throw new Error('Cannot approve Tier 3: customer has not uploaded Proof of Address and Tier 2 prerequisites.');
    }

    const now = new Date().toISOString();
    let nextTier: KycTier = currentPublic.currentTier;
    let nextTarget: KycTier = currentPublic.targetTier;
    let nextStatus: KycStatus = currentPublic.status;
    let nextRejection: string | null = null;
    let nextDocStatus: KycDocumentStatus | null = null;

    if (input.decision === 'APPROVE_TIER_1') {
      nextTier = TIER_ORDER[nextTier] < TIER_ORDER[KycTier.TIER_1] ? KycTier.TIER_1 : nextTier;
      nextTarget = KycTier.TIER_2;
      nextStatus = KycStatus.APPROVED;
    } else if (input.decision === 'APPROVE_TIER_2') {
      nextTier = TIER_ORDER[nextTier] < TIER_ORDER[KycTier.TIER_2] ? KycTier.TIER_2 : nextTier;
      nextTarget = KycTier.TIER_3;
      nextStatus = KycStatus.APPROVED;
      nextDocStatus = 'VERIFIED';
    } else if (input.decision === 'APPROVE_TIER_3') {
      nextTier = KycTier.TIER_3;
      nextTarget = KycTier.TIER_3;
      nextStatus = KycStatus.APPROVED;
      nextDocStatus = 'VERIFIED';
    } else if (input.decision === 'REQUEST_RESUBMISSION') {
      nextStatus = KycStatus.RESUBMISSION_REQUIRED;
      nextRejection = input.reason!.trim().slice(0, 500);
    } else if (input.decision === 'REJECT') {
      nextStatus = KycStatus.REJECTED;
      nextRejection = input.reason!.trim().slice(0, 500);
      nextDocStatus = 'REJECTED';
    }

    const cleanNotes = input.notes ? input.notes.trim().slice(0, 1000) : null;

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        const approveTier2Plus =
          input.decision === 'APPROVE_TIER_2' || input.decision === 'APPROVE_TIER_3';
        const approveTier3 = input.decision === 'APPROVE_TIER_3';

        await client.query(
          `UPDATE kyc_profiles
              SET current_tier = $2,
                  target_tier = $3,
                  status = $4,
                  bvn_verified_at = CASE WHEN $5 AND bvn_hash IS NOT NULL THEN COALESCE(bvn_verified_at, $7) ELSE bvn_verified_at END,
                  nin_verified_at = CASE WHEN $5 AND nin_hash IS NOT NULL THEN COALESCE(nin_verified_at, $7) ELSE nin_verified_at END,
                  selfie_verified_at = CASE WHEN $5 THEN COALESCE(selfie_verified_at, $7) ELSE selfie_verified_at END,
                  address_verified_at = CASE WHEN $6 THEN COALESCE(address_verified_at, $7) ELSE address_verified_at END,
                  rejection_reason = $8,
                  reviewer_notes = COALESCE($9, reviewer_notes),
                  reviewed_by = $10,
                  reviewed_at = $7,
                  updated_at = $7
            WHERE user_id = $1`,
          [
            userId,
            nextTier,
            nextTarget,
            nextStatus,
            approveTier2Plus,
            approveTier3,
            now,
            nextRejection,
            cleanNotes,
            actor,
          ]
        );

        if (nextDocStatus) {
          await client.query(
            `UPDATE kyc_documents
                SET status = $2,
                    rejection_reason = CASE WHEN $2 = 'REJECTED' THEN $3 ELSE NULL END,
                    reviewed_by = $4,
                    reviewed_at = $5
              WHERE user_id = $1 AND status = 'PENDING'`,
            [userId, nextDocStatus, nextRejection, actor, now]
          );
        }

        if (approveTier2Plus) {
          await client.query(
            `UPDATE kyc_verifications
                SET status = 'VERIFIED', updated_at = $2
              WHERE user_id = $1 AND status = 'MANUAL_REVIEW'`,
            [userId, now]
          );
        }

        await this.insertAuditWithClient(client, {
          userId,
          action: `COMPLIANCE_${input.decision}`,
          actor,
          fromTier: currentPublic.currentTier,
          toTier: nextTier,
          fromStatus: currentPublic.status,
          toStatus: nextStatus,
          reason: nextRejection,
          metadata: { notesLength: cleanNotes?.length || 0 },
        });
      });
    } else {
      const entity = await this.getOrCreateProfile(userId);
      const approveTier2Plus =
        input.decision === 'APPROVE_TIER_2' || input.decision === 'APPROVE_TIER_3';
      const approveTier3 = input.decision === 'APPROVE_TIER_3';

      entity.currentTier = nextTier;
      entity.targetTier = nextTarget;
      entity.status = nextStatus;
      if (approveTier2Plus) {
        if (entity.bvnHash && !entity.bvnVerifiedAt) entity.bvnVerifiedAt = now;
        if (entity.ninHash && !entity.ninVerifiedAt) entity.ninVerifiedAt = now;
        if (!entity.selfieVerifiedAt) entity.selfieVerifiedAt = now;
      }
      if (approveTier3 && !entity.addressVerifiedAt) {
        entity.addressVerifiedAt = now;
      }
      entity.rejectionReason = nextRejection;
      if (cleanNotes) entity.reviewerNotes = cleanNotes;
      entity.reviewedBy = actor;
      entity.reviewedAt = now;
      entity.updatedAt = now;

      if (nextDocStatus) {
        for (const doc of this.documents.values()) {
          if (doc.userId === userId && doc.status === 'PENDING') {
            doc.status = nextDocStatus;
            doc.rejectionReason = nextDocStatus === 'REJECTED' ? nextRejection : null;
            doc.reviewedBy = actor;
            doc.reviewedAt = now;
          }
        }
      }

      if (approveTier2Plus) {
        const list = this.verifications.get(userId) || [];
        for (const v of list) {
          if (v.status === 'MANUAL_REVIEW') {
            v.status = 'VERIFIED';
            v.updatedAt = now;
          }
        }
      }

      this.recordMemoryAudit({
        userId,
        action: `COMPLIANCE_${input.decision}`,
        actor,
        fromTier: currentPublic.currentTier,
        toTier: nextTier,
        fromStatus: currentPublic.status,
        toStatus: nextStatus,
        reason: nextRejection,
        metadata: { notesLength: cleanNotes?.length || 0 },
      });
    }

    await leadStore.recordAudit({
      action: `KYC_${input.decision}`,
      actor,
      targetId: userId,
      details: {
        fromTier: currentPublic.currentTier,
        toTier: nextTier,
        toStatus: nextStatus,
      },
      level: 'SECURITY',
    });

    const updated = await this.getComplianceDossier(userId);
    if (!updated) throw new Error('Customer account not found.');
    return updated;
  }
}

export const kycStore = new KycStoreService();
