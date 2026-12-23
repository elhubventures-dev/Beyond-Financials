/**
 * Beyond Financials - WebAuthn Biometric Authentication Types (Frontend)
 */

export type WebAuthnAttachmentPreference = 'platform' | 'any';

export interface BiometricCredential {
  id: string;
  deviceName: string;
  authenticatorAttachment: string;
  credentialDeviceType: 'singleDevice' | 'multiDevice';
  credentialBackedUp: boolean;
  transports: string[];
  lastUsedAt: string | null;
  createdAt: string;
}
