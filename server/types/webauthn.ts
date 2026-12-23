/**
 * Beyond Financials - WebAuthn Biometric Authentication Types (Server)
 */

import type { AuthenticatorTransport, CredentialDeviceType } from '@simplewebauthn/server';

export type WebAuthnChallengePurpose = 'REGISTRATION' | 'AUTHENTICATION' | 'STEP_UP';

export type WebAuthnAttachmentPreference = 'platform' | 'any';

/**
 * Internal database entity for a registered WebAuthn credential (never sent verbatim to clients).
 */
export interface WebAuthnCredentialRecord {
  id: string;
  userId: string;
  credentialId: string; // base64url encoded credential ID
  publicKeyBase64Url: string; // base64url encoded COSE public key
  counter: number;
  deviceName: string;
  authenticatorAttachment: string;
  credentialDeviceType: CredentialDeviceType;
  credentialBackedUp: boolean;
  transports: AuthenticatorTransport[];
  aaguid: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Client-safe summary of a registered biometric passkey / security key.
 */
export interface PublicWebAuthnCredential {
  id: string;
  deviceName: string;
  authenticatorAttachment: string;
  credentialDeviceType: CredentialDeviceType;
  credentialBackedUp: boolean;
  transports: AuthenticatorTransport[];
  lastUsedAt: string | null;
  createdAt: string;
}

/**
 * Ephemeral single-use server challenge stored between options & verify steps.
 */
export interface WebAuthnChallengeRecord {
  id: string;
  userId: string | null;
  purpose: WebAuthnChallengePurpose;
  challenge: string;
  rpId: string;
  expectedOrigin: string;
  expiresAt: string;
  createdAt: string;
}
