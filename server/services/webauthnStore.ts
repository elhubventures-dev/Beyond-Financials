/**
 * Beyond Financials - WebAuthn Biometric Credential & Challenge Persistence Store
 *
 * Dual-mode persistence (PostgreSQL when DATABASE_URL is configured; in-memory fallback
 * for isolated unit/integration test runs).
 *
 * Security invariants:
 * - All SQL queries are strictly parameterized ($1, $2, ...).
 * - Challenges are single-use (atomically deleted on consume) with a 5-minute TTL.
 * - Credential mutations (rename/delete) strictly enforce `user_id = $2` ownership.
 * - Public keys are stored as base64url strings and never returned in public credential lists.
 */

import type { AuthenticatorTransport, CredentialDeviceType } from '@simplewebauthn/server';
import { isDatabaseConfigured, query } from '../db/pool';
import { CryptoService } from './cryptoService';
import {
  PublicWebAuthnCredential,
  WebAuthnChallengePurpose,
  WebAuthnChallengeRecord,
  WebAuthnCredentialRecord,
} from '../types/webauthn';

export const WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const MAX_CREDENTIALS_PER_USER = 10;

interface CredentialRow {
  id: string;
  user_id: string;
  credential_id: string;
  public_key: string;
  counter: string | number;
  device_name: string;
  authenticator_attachment: string;
  credential_device_type: string;
  credential_backed_up: boolean;
  transports: unknown;
  aaguid: string | null;
  last_used_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ChallengeRow {
  id: string;
  user_id: string | null;
  purpose: string;
  challenge: string;
  rp_id: string;
  expected_origin: string;
  expires_at: Date | string;
  created_at: Date | string;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function normalizeTransports(raw: unknown): AuthenticatorTransport[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>([
    'ble',
    'cable',
    'hybrid',
    'internal',
    'nfc',
    'smart-card',
    'usb',
  ]);
  return raw.filter(
    (item): item is AuthenticatorTransport => typeof item === 'string' && allowed.has(item)
  );
}

function mapCredentialRow(row: CredentialRow): WebAuthnCredentialRecord {
  return {
    id: row.id,
    userId: row.user_id,
    credentialId: row.credential_id,
    publicKeyBase64Url: row.public_key,
    counter: Number(row.counter) || 0,
    deviceName: row.device_name,
    authenticatorAttachment: row.authenticator_attachment || 'platform',
    credentialDeviceType:
      row.credential_device_type === 'multiDevice' ? 'multiDevice' : 'singleDevice',
    credentialBackedUp: Boolean(row.credential_backed_up),
    transports: normalizeTransports(row.transports),
    aaguid: row.aaguid || null,
    lastUsedAt: toIso(row.last_used_at),
    createdAt: toIso(row.created_at) || new Date().toISOString(),
    updatedAt: toIso(row.updated_at) || new Date().toISOString(),
  };
}

function mapChallengeRow(row: ChallengeRow): WebAuthnChallengeRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose:
      row.purpose === 'REGISTRATION'
        ? 'REGISTRATION'
        : row.purpose === 'STEP_UP'
          ? 'STEP_UP'
          : 'AUTHENTICATION',
    challenge: row.challenge,
    rpId: row.rp_id,
    expectedOrigin: row.expected_origin,
    expiresAt: toIso(row.expires_at) || new Date(0).toISOString(),
    createdAt: toIso(row.created_at) || new Date().toISOString(),
  };
}

export function toPublicWebAuthnCredential(
  record: WebAuthnCredentialRecord
): PublicWebAuthnCredential {
  return {
    id: record.id,
    deviceName: record.deviceName,
    authenticatorAttachment: record.authenticatorAttachment,
    credentialDeviceType: record.credentialDeviceType,
    credentialBackedUp: record.credentialBackedUp,
    transports: record.transports,
    lastUsedAt: record.lastUsedAt,
    createdAt: record.createdAt,
  };
}

class WebAuthnStore {
  private memCredentials = new Map<string, WebAuthnCredentialRecord>(); // keyed by internal id
  private memChallenges = new Map<string, WebAuthnChallengeRecord>();

  public resetForTests(): void {
    this.memCredentials.clear();
    this.memChallenges.clear();
  }

  public async listUserCredentials(userId: string): Promise<WebAuthnCredentialRecord[]> {
    if (isDatabaseConfigured()) {
      const result = await query<CredentialRow>(
        `SELECT id, user_id, credential_id, public_key, counter, device_name,
                authenticator_attachment, credential_device_type, credential_backed_up,
                transports, aaguid, last_used_at, created_at, updated_at
         FROM webauthn_credentials
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [userId]
      );
      return result.rows.map(mapCredentialRow);
    }

    return Array.from(this.memCredentials.values())
      .filter((cred) => cred.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public async hasUserCredentials(userId: string): Promise<boolean> {
    if (isDatabaseConfigured()) {
      const result = await query<{ exists: boolean }>(
        `SELECT EXISTS(
           SELECT 1 FROM webauthn_credentials WHERE user_id = $1
         ) AS exists`,
        [userId]
      );
      return Boolean(result.rows[0]?.exists);
    }

    for (const cred of this.memCredentials.values()) {
      if (cred.userId === userId) {
        return true;
      }
    }
    return false;
  }

  public async findByCredentialId(
    credentialId: string
  ): Promise<WebAuthnCredentialRecord | null> {
    if (isDatabaseConfigured()) {
      const result = await query<CredentialRow>(
        `SELECT id, user_id, credential_id, public_key, counter, device_name,
                authenticator_attachment, credential_device_type, credential_backed_up,
                transports, aaguid, last_used_at, created_at, updated_at
         FROM webauthn_credentials
         WHERE credential_id = $1
         LIMIT 1`,
        [credentialId]
      );
      return result.rows[0] ? mapCredentialRow(result.rows[0]) : null;
    }

    for (const cred of this.memCredentials.values()) {
      if (cred.credentialId === credentialId) {
        return cred;
      }
    }
    return null;
  }

  public async saveCredential(input: {
    userId: string;
    credentialId: string;
    publicKey: Uint8Array;
    counter: number;
    deviceName: string;
    authenticatorAttachment: string;
    credentialDeviceType: CredentialDeviceType;
    credentialBackedUp: boolean;
    transports: AuthenticatorTransport[];
    aaguid?: string | null;
  }): Promise<WebAuthnCredentialRecord> {
    const id = CryptoService.generateId('wcred', 12);
    const now = new Date().toISOString();
    const publicKeyBase64Url = Buffer.from(input.publicKey).toString('base64url');
    const cleanTransports = normalizeTransports(input.transports);

    if (isDatabaseConfigured()) {
      const result = await query<CredentialRow>(
        `INSERT INTO webauthn_credentials (
          id, user_id, credential_id, public_key, counter, device_name,
          authenticator_attachment, credential_device_type, credential_backed_up,
          transports, aaguid, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $12)
        RETURNING id, user_id, credential_id, public_key, counter, device_name,
                  authenticator_attachment, credential_device_type, credential_backed_up,
                  transports, aaguid, last_used_at, created_at, updated_at`,
        [
          id,
          input.userId,
          input.credentialId,
          publicKeyBase64Url,
          input.counter,
          input.deviceName,
          input.authenticatorAttachment,
          input.credentialDeviceType,
          input.credentialBackedUp,
          JSON.stringify(cleanTransports),
          input.aaguid || null,
          now,
        ]
      );
      return mapCredentialRow(result.rows[0]);
    }

    for (const existing of this.memCredentials.values()) {
      if (existing.credentialId === input.credentialId) {
        throw new Error('This biometric passkey is already registered.');
      }
    }

    const record: WebAuthnCredentialRecord = {
      id,
      userId: input.userId,
      credentialId: input.credentialId,
      publicKeyBase64Url,
      counter: input.counter,
      deviceName: input.deviceName,
      authenticatorAttachment: input.authenticatorAttachment,
      credentialDeviceType: input.credentialDeviceType,
      credentialBackedUp: input.credentialBackedUp,
      transports: cleanTransports,
      aaguid: input.aaguid || null,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.memCredentials.set(id, record);
    return record;
  }

  public async recordCredentialUsage(
    recordId: string,
    newCounter: number,
    credentialBackedUp: boolean
  ): Promise<void> {
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      await query(
        `UPDATE webauthn_credentials
         SET counter = $2,
             credential_backed_up = $3,
             last_used_at = $4,
             updated_at = $4
         WHERE id = $1`,
        [recordId, newCounter, credentialBackedUp, now]
      );
      return;
    }

    const existing = this.memCredentials.get(recordId);
    if (existing) {
      existing.counter = newCounter;
      existing.credentialBackedUp = credentialBackedUp;
      existing.lastUsedAt = now;
      existing.updatedAt = now;
    }
  }

  public async renameCredential(
    userId: string,
    recordId: string,
    deviceName: string
  ): Promise<WebAuthnCredentialRecord | null> {
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const result = await query<CredentialRow>(
        `UPDATE webauthn_credentials
         SET device_name = $3, updated_at = $4
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, credential_id, public_key, counter, device_name,
                   authenticator_attachment, credential_device_type, credential_backed_up,
                   transports, aaguid, last_used_at, created_at, updated_at`,
        [recordId, userId, deviceName, now]
      );
      return result.rows[0] ? mapCredentialRow(result.rows[0]) : null;
    }

    const existing = this.memCredentials.get(recordId);
    if (!existing || existing.userId !== userId) return null;
    existing.deviceName = deviceName;
    existing.updatedAt = now;
    return existing;
  }

  public async deleteCredential(
    userId: string,
    recordId: string
  ): Promise<WebAuthnCredentialRecord | null> {
    if (isDatabaseConfigured()) {
      const result = await query<CredentialRow>(
        `DELETE FROM webauthn_credentials
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, credential_id, public_key, counter, device_name,
                   authenticator_attachment, credential_device_type, credential_backed_up,
                   transports, aaguid, last_used_at, created_at, updated_at`,
        [recordId, userId]
      );
      return result.rows[0] ? mapCredentialRow(result.rows[0]) : null;
    }

    const existing = this.memCredentials.get(recordId);
    if (!existing || existing.userId !== userId) return null;
    this.memCredentials.delete(recordId);
    return existing;
  }

  public async createChallenge(input: {
    userId: string | null;
    purpose: WebAuthnChallengePurpose;
    challenge: string;
    rpId: string;
    expectedOrigin: string;
  }): Promise<WebAuthnChallengeRecord> {
    const id = CryptoService.generateId('wchal', 16);
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + WEBAUTHN_CHALLENGE_TTL_MS).toISOString();

    if (isDatabaseConfigured()) {
      // Opportunistically prune expired challenges
      await query('DELETE FROM webauthn_challenges WHERE expires_at < NOW()');
      const result = await query<ChallengeRow>(
        `INSERT INTO webauthn_challenges (id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at`,
        [
          id,
          input.userId,
          input.purpose,
          input.challenge,
          input.rpId,
          input.expectedOrigin,
          expiresAt,
          createdAt,
        ]
      );
      return mapChallengeRow(result.rows[0]);
    }

    // Prune expired in-memory challenges
    for (const [key, item] of this.memChallenges.entries()) {
      if (new Date(item.expiresAt).getTime() <= now) {
        this.memChallenges.delete(key);
      }
    }

    const record: WebAuthnChallengeRecord = {
      id,
      userId: input.userId,
      purpose: input.purpose,
      challenge: input.challenge,
      rpId: input.rpId,
      expectedOrigin: input.expectedOrigin,
      expiresAt,
      createdAt,
    };
    this.memChallenges.set(id, record);
    return record;
  }

  /**
   * Atomically consumes a single-use challenge. Returns null if missing, wrong purpose,
   * mismatched user (for registration), or expired.
   */
  public async consumeChallenge(
    challengeId: string,
    purpose: WebAuthnChallengePurpose,
    expectedUserId?: string
  ): Promise<WebAuthnChallengeRecord | null> {
    if (!challengeId || typeof challengeId !== 'string') return null;

    if (isDatabaseConfigured()) {
      const result = expectedUserId
        ? await query<ChallengeRow>(
            `DELETE FROM webauthn_challenges
             WHERE id = $1 AND purpose = $2 AND user_id = $3 AND expires_at > NOW()
             RETURNING id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at`,
            [challengeId, purpose, expectedUserId]
          )
        : await query<ChallengeRow>(
            `DELETE FROM webauthn_challenges
             WHERE id = $1 AND purpose = $2 AND expires_at > NOW()
             RETURNING id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at`,
            [challengeId, purpose]
          );
      return result.rows[0] ? mapChallengeRow(result.rows[0]) : null;
    }

    const record = this.memChallenges.get(challengeId);
    if (!record) return null;
    this.memChallenges.delete(challengeId);

    if (record.purpose !== purpose) return null;
    if (expectedUserId && record.userId !== expectedUserId) return null;
    if (new Date(record.expiresAt).getTime() <= Date.now()) return null;

    return record;
  }
}

export const webauthnStore = new WebAuthnStore();
