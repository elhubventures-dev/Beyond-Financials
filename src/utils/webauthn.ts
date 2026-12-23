/**
 * Beyond Financials - Browser WebAuthn Biometric Authentication Utilities
 *
 * Wraps @simplewebauthn/browser with capability detection, clean error mapping
 * for mobile/desktop browsers, and API calls to /api/auth/webauthn/*.
 */

import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from '@simplewebauthn/browser';
import { BiometricCredential, WebAuthnAttachmentPreference } from '../types/webauthn';
import { SessionInfo, UserProfile } from '../types/auth';
import { apiFetch } from './apiSession';

export interface BiometricSupportStatus {
  supported: boolean;
  platformAvailable: boolean;
  isSecureContext: boolean;
  inCrossOriginFrame: boolean;
}

export async function detectBiometricSupport(): Promise<BiometricSupportStatus> {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      platformAvailable: false,
      isSecureContext: false,
      inCrossOriginFrame: false,
    };
  }

  const supported = browserSupportsWebAuthn();
  const isSecureContext = Boolean(window.isSecureContext);
  let inCrossOriginFrame = false;
  try {
    inCrossOriginFrame = window.self !== window.top && window.top?.location.origin !== window.location.origin;
  } catch {
    inCrossOriginFrame = true;
  }

  let platformAvailable = false;
  if (supported && isSecureContext) {
    try {
      platformAvailable = await platformAuthenticatorIsAvailable();
    } catch {
      platformAvailable = false;
    }
  }

  return {
    supported,
    platformAvailable,
    isSecureContext,
    inCrossOriginFrame,
  };
}

export function formatWebAuthnError(err: unknown): string {
  if (err instanceof WebAuthnError) {
    switch (err.code) {
      case 'ERROR_CEREMONY_ABORTED':
        return 'Biometric prompt was cancelled or timed out. Please try again.';
      case 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED':
        return 'This device already has a registered biometric passkey for your account.';
      case 'ERROR_AUTHENTICATOR_NO_SUPPORTED_PUBKEYCREDPARAMS_ALG':
        return 'Your device authenticator does not support the required cryptographic algorithm.';
      case 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY':
      default:
        break;
    }
  }

  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('publickey-credentials-create') ||
    lower.includes('publickey-credentials-get') ||
    lower.includes('permissions policy') ||
    lower.includes('not allowed in a cross-origin')
  ) {
    return 'Biometric passkeys are restricted inside embedded frames. Open Beyond Financials directly in a standalone browser tab to use Face ID, Touch ID, or Windows Hello.';
  }

  if (lower.includes('notallowederror') || lower.includes('timed out') || lower.includes('not allowed')) {
    return 'Biometric verification was cancelled or did not complete in time. Please try again.';
  }

  if (lower.includes('invalidstateerror')) {
    return 'This device is already registered as a biometric passkey on your account.';
  }

  if (lower.includes('securityerror')) {
    return 'Biometric authentication requires a secure HTTPS connection with a matching domain.';
  }

  return rawMessage || 'Unable to complete biometric authentication on this browser.';
}

export async function fetchBiometricCredentials(): Promise<{
  credentials: BiometricCredential[];
  maxCredentials: number;
}> {
  const res = await apiFetch('/api/auth/webauthn/credentials', {
    credentials: 'include',
  });

  if (res.status === 401) {
    return { credentials: [], maxCredentials: 10 };
  }

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    throw new Error(payload?.message || 'Unable to load registered biometric passkeys.');
  }

  return {
    credentials: Array.isArray(payload.data?.credentials) ? payload.data.credentials : [],
    maxCredentials: typeof payload.data?.maxCredentials === 'number' ? payload.data.maxCredentials : 10,
  };
}

export async function registerBiometricPasskey(params: {
  deviceName?: string;
  attachment?: WebAuthnAttachmentPreference;
}): Promise<{ credential: BiometricCredential; message: string }> {
  if (!browserSupportsWebAuthn()) {
    throw new Error('This browser does not support WebAuthn biometric authentication.');
  }

  // Step 1: Request cryptographic challenge & options from server
  const optRes = await apiFetch('/api/auth/webauthn/register/options', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      attachment: params.attachment || 'platform',
    }),
  });

  const optPayload = await optRes.json().catch(() => null);
  if (!optRes.ok || !optPayload?.success || !optPayload.data?.options) {
    throw new Error(optPayload?.message || 'Unable to initialize biometric passkey registration.');
  }

  // Step 2: Prompt OS biometric sensor (Touch ID, Face ID, Windows Hello, Android Biometrics)
  let attestationResponse;
  try {
    attestationResponse = await startRegistration({
      optionsJSON: optPayload.data.options,
    });
  } catch (err) {
    throw new Error(formatWebAuthnError(err));
  }

  // Step 3: Verify attestation & persist public key on server
  const verifyRes = await apiFetch('/api/auth/webauthn/register/verify', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      challengeId: optPayload.data.challengeId,
      deviceName: params.deviceName?.trim() || undefined,
      response: attestationResponse,
    }),
  });

  const verifyPayload = await verifyRes.json().catch(() => null);
  if (!verifyRes.ok || !verifyPayload?.success || !verifyPayload.data?.credential) {
    throw new Error(verifyPayload?.message || 'Biometric passkey verification failed.');
  }

  return {
    credential: verifyPayload.data.credential as BiometricCredential,
    message: verifyPayload.message || 'Biometric passkey registered successfully.',
  };
}

export async function renameBiometricPasskey(
  credentialRecordId: string,
  deviceName: string
): Promise<BiometricCredential> {
  const res = await apiFetch(
    `/api/auth/webauthn/credentials/${encodeURIComponent(credentialRecordId)}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ deviceName }),
    }
  );

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success || !payload.data?.credential) {
    throw new Error(payload?.message || 'Unable to rename biometric passkey.');
  }

  return payload.data.credential as BiometricCredential;
}

export async function removeBiometricPasskey(credentialRecordId: string): Promise<void> {
  const res = await apiFetch(
    `/api/auth/webauthn/credentials/${encodeURIComponent(credentialRecordId)}`,
    {
      method: 'DELETE',
      credentials: 'include',
    }
  );

  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    throw new Error(payload?.message || 'Unable to remove biometric passkey.');
  }
}

export async function performBiometricLogin(email?: string): Promise<{
  user: UserProfile;
  session: SessionInfo;
  csrfToken?: string;
  message: string;
  deviceName?: string;
}> {
  if (!browserSupportsWebAuthn()) {
    throw new Error('This browser does not support WebAuthn biometric login.');
  }

  // Step 1: Request single-use authentication challenge
  const optRes = await apiFetch('/api/auth/webauthn/login/options', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: email?.trim() || undefined,
    }),
  });

  const optPayload = await optRes.json().catch(() => null);
  if (!optRes.ok || !optPayload?.success || !optPayload.data?.options) {
    throw new Error(optPayload?.message || 'Unable to start biometric sign-in.');
  }

  // Step 2: Prompt device biometric authenticator
  let assertionResponse;
  try {
    assertionResponse = await startAuthentication({
      optionsJSON: optPayload.data.options,
    });
  } catch (err) {
    throw new Error(formatWebAuthnError(err));
  }

  // Step 3: Verify cryptographic signature & receive server HttpOnly cookie session
  const verifyRes = await apiFetch('/api/auth/webauthn/login/verify', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Auth-Client': 'browser',
    },
    body: JSON.stringify({
      challengeId: optPayload.data.challengeId,
      response: assertionResponse,
    }),
  });

  const verifyPayload = await verifyRes.json().catch(() => null);
  if (!verifyRes.ok || !verifyPayload?.success || !verifyPayload.data?.user || !verifyPayload.data?.session) {
    throw new Error(verifyPayload?.message || 'Biometric sign-in failed. Please try again or use your password.');
  }

  return {
    user: verifyPayload.data.user as UserProfile,
    session: verifyPayload.data.session as SessionInfo,
    csrfToken: typeof verifyPayload.data.csrfToken === 'string' ? verifyPayload.data.csrfToken : undefined,
    message: verifyPayload.message || 'Biometric sign-in successful.',
    deviceName: verifyPayload.data.deviceName,
  };
}

export async function performBiometricStepUp(
  purpose: 'TRANSACTION' | 'UNLOCK'
): Promise<{
  authorizationToken?: string;
  expiresAt?: string;
  unlockedAt?: string;
  deviceName?: string;
  message: string;
}> {
  if (!browserSupportsWebAuthn()) {
    throw new Error('This browser does not support biometric verification.');
  }

  // Step 1: Request single-use step-up challenge bound to authenticated user
  const optRes = await apiFetch('/api/auth/webauthn/step-up/options', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ purpose }),
  });

  const optPayload = await optRes.json().catch(() => null);
  if (!optRes.ok || !optPayload?.success || !optPayload.data?.options) {
    throw new Error(
      optPayload?.message || 'Unable to start biometric verification. Use your 6-digit passcode instead.'
    );
  }

  // Step 2: Prompt OS biometric sensor (Face ID, Touch ID, Windows Hello, Android Biometrics)
  let assertionResponse;
  try {
    assertionResponse = await startAuthentication({
      optionsJSON: optPayload.data.options,
    });
  } catch (err) {
    throw new Error(formatWebAuthnError(err));
  }

  // Step 3: Verify cryptographic signature & receive single-use transaction token or unlock proof
  const verifyRes = await apiFetch('/api/auth/webauthn/step-up/verify', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      challengeId: optPayload.data.challengeId,
      purpose,
      response: assertionResponse,
    }),
  });

  const verifyPayload = await verifyRes.json().catch(() => null);
  if (!verifyRes.ok || !verifyPayload?.success || !verifyPayload.data) {
    throw new Error(
      verifyPayload?.message || 'Biometric verification failed. Please try again or use your 6-digit passcode.'
    );
  }

  return {
    authorizationToken:
      typeof verifyPayload.data.authorizationToken === 'string'
        ? verifyPayload.data.authorizationToken
        : undefined,
    expiresAt:
      typeof verifyPayload.data.expiresAt === 'string' ? verifyPayload.data.expiresAt : undefined,
    unlockedAt:
      typeof verifyPayload.data.unlockedAt === 'string' ? verifyPayload.data.unlockedAt : undefined,
    deviceName:
      typeof verifyPayload.data.deviceName === 'string' ? verifyPayload.data.deviceName : undefined,
    message: verifyPayload.message || 'Biometric verification confirmed.',
  };
}

