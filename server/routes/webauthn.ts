/**
 * Beyond Financials - WebAuthn / FIDO2 Biometric Authentication API Routes
 * Route Prefix: /api/auth/webauthn
 *
 * Security & Compliance Controls:
 * - Standards-compliant W3C WebAuthn Level 2/3 cryptographic verification (@simplewebauthn/server)
 * - Single-use, 5-minute TTL server-side challenges (atomically consumed on verify)
 * - Strict RP ID & Origin binding derived from server host or explicit env config
 * - Enforced User Verification (`userVerification: 'required'`) for biometric/OS PIN proof
 * - Signature counter verification & update to detect cloned authenticators
 * - Account status & brute-force lockout enforcement identical to password authentication
 * - Enumeration-safe authentication options endpoint (never reveals whether an email exists)
 * - `Cache-Control: no-store, private` on all responses
 */

import { Router, Request, Response, NextFunction } from 'express';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { requireAuth } from '../middleware/auth';
import {
  loginRateLimiter,
  passcodeVerifyRateLimiter,
  webauthnRegisterRateLimiter,
} from '../middleware/authRateLimit';
import { AppError } from '../middleware/errorHandler';
import { CryptoService } from '../services/cryptoService';
import { userStore } from '../services/userStore';
import {
  MAX_CREDENTIALS_PER_USER,
  toPublicWebAuthnCredential,
  webauthnStore,
} from '../services/webauthnStore';
import { transactionAuthService } from '../services/transactionAuthService';
import { customerNotificationStore } from '../services/customerNotificationStore';
import { NotificationCategory, NotificationSeverity } from '../types/notificationsStatements';
import { AuthTransport, UserStatus } from '../types/auth';
import { WebAuthnAttachmentPreference } from '../types/webauthn';
import {
  extractSessionCookie,
  isBrowserAuthRequest,
  setSessionCookie,
} from '../services/sessionCookie';

export const webauthnRouter = Router();

const DEFAULT_RP_NAME = 'Beyond Financials';

function setPrivateNoStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, private');
}

/**
 * Derives authoritative Relying Party ID (rpID) and expected Origin from explicit server env vars
 * or from the server's verified Host / X-Forwarded-Host header (never trusting an arbitrary third-party Origin).
 */
export function resolveWebAuthnContext(req: Request): {
  rpName: string;
  rpID: string;
  expectedOrigin: string;
  expectedTopOrigin?: string[];
} {
  const rpName = (process.env.WEBAUTHN_RP_NAME || DEFAULT_RP_NAME).trim() || DEFAULT_RP_NAME;
  const envOrigin = (process.env.WEBAUTHN_ORIGIN || '').trim();
  const envRpId = (process.env.WEBAUTHN_RP_ID || '').trim();
  const envTopOrigins = (process.env.WEBAUTHN_TOP_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (envOrigin) {
    try {
      const parsed = new URL(envOrigin);
      return {
        rpName,
        rpID: envRpId || parsed.hostname,
        expectedOrigin: parsed.origin,
        ...(envTopOrigins.length > 0 ? { expectedTopOrigin: envTopOrigins } : {}),
      };
    } catch {
      // Fall through to request-host derivation
    }
  }

  // Only honor X-Forwarded-Host / X-Forwarded-Proto when Express `trust proxy` or Vercel is active,
  // preventing untrusted clients from spoofing WebAuthn rpID / expectedOrigin.
  const isProxyTrusted = (() => {
    if (Boolean(process.env.VERCEL)) return true;
    try {
      return Boolean(req.app?.get?.('trust proxy'));
    } catch {
      return false;
    }
  })();

  const VALID_HOST_PATTERN = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;
  const extractValidHost = (candidate: string | undefined): string => {
    if (!candidate) return '';
    const first = candidate.split(',')[0].trim().toLowerCase();
    return first && VALID_HOST_PATTERN.test(first) ? first : '';
  };

  const trustedForwardedHost = isProxyTrusted ? extractValidHost(req.get('x-forwarded-host')) : '';
  const directHost = extractValidHost(req.get('host'));
  const cleanHost = trustedForwardedHost || directHost || 'localhost:3000';

  const hostnameOnly = cleanHost.startsWith('[')
    ? cleanHost.slice(0, cleanHost.indexOf(']') + 1)
    : cleanHost.split(':')[0];

  const isLocalHost =
    hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1' || hostnameOnly === '[::1]';

  const rawForwardedProto = isProxyTrusted ? req.get('x-forwarded-proto') : undefined;
  const rawProto = (rawForwardedProto || (req.secure ? 'https' : req.protocol) || (isLocalHost ? 'http' : 'https'))
    .split(',')[0]
    .trim()
    .toLowerCase();
  const protocol = isLocalHost && rawProto === 'http' ? 'http' : 'https';

  const expectedOrigin = `${protocol}://${cleanHost}`;
  const rpID = envRpId || hostnameOnly.replace(/^\[|\]$/g, '');

  return {
    rpName,
    rpID,
    expectedOrigin,
    ...(envTopOrigins.length > 0 ? { expectedTopOrigin: envTopOrigins } : {}),
  };
}

function inferDefaultDeviceName(userAgent: string | undefined, attachment: string): string {
  const ua = (userAgent || '').toLowerCase();
  if (ua.includes('iphone')) return 'iPhone Face ID / Touch ID';
  if (ua.includes('ipad')) return 'iPad Biometric Passkey';
  if (ua.includes('macintosh') || ua.includes('mac os')) return 'Mac Touch ID Passkey';
  if (ua.includes('android')) return 'Android Biometric Passkey';
  if (ua.includes('windows')) return 'Windows Hello Passkey';
  if (ua.includes('linux')) return 'Linux Platform Passkey';
  return attachment === 'platform' ? 'Device Biometric Passkey' : 'Security Key / Passkey';
}

function sanitizeDeviceName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2) return fallback;
  return cleaned.slice(0, 80);
}

// ==========================================
// 1. LIST REGISTERED BIOMETRIC CREDENTIALS
// ==========================================
webauthnRouter.get(
  '/credentials',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const credentials = await webauthnStore.listUserCredentials(req.user.id);
      res.json({
        success: true,
        data: {
          credentials: credentials.map(toPublicWebAuthnCredential),
          maxCredentials: MAX_CREDENTIALS_PER_USER,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 2. REGISTRATION OPTIONS (ENROLL BIOMETRIC PASSKEY)
// ==========================================
webauthnRouter.post(
  '/register/options',
  requireAuth,
  webauthnRegisterRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const existing = await webauthnStore.listUserCredentials(req.user.id);
      if (existing.length >= MAX_CREDENTIALS_PER_USER) {
        throw new AppError(
          `You can register up to ${MAX_CREDENTIALS_PER_USER} biometric passkeys per account. Please remove an unused device first.`,
          400,
          'WEBAUTHN_CREDENTIAL_LIMIT_REACHED'
        );
      }

      const rawAttachment =
        typeof req.body?.attachment === 'string' ? req.body.attachment.trim().toLowerCase() : 'platform';
      const attachment: WebAuthnAttachmentPreference =
        rawAttachment === 'any' ? 'any' : 'platform';

      const ctx = resolveWebAuthnContext(req);
      const options = await generateRegistrationOptions({
        rpName: ctx.rpName,
        rpID: ctx.rpID,
        userID: new Uint8Array(Buffer.from(req.user.id, 'utf8')),
        userName: req.user.email,
        userDisplayName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        attestationType: 'none',
        timeout: 60_000,
        excludeCredentials: existing.map((cred) => ({
          id: cred.credentialId,
          transports: cred.transports,
        })),
        authenticatorSelection: {
          ...(attachment === 'platform' ? { authenticatorAttachment: 'platform' } : {}),
          residentKey: 'preferred',
          userVerification: 'required',
        },
      });

      const challengeRecord = await webauthnStore.createChallenge({
        userId: req.user.id,
        purpose: 'REGISTRATION',
        challenge: options.challenge,
        rpId: ctx.rpID,
        expectedOrigin: ctx.expectedOrigin,
      });

      res.json({
        success: true,
        data: {
          challengeId: challengeRecord.id,
          options,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 3. REGISTRATION VERIFY (PERSIST PUBLIC KEY)
// ==========================================
webauthnRouter.post(
  '/register/verify',
  requireAuth,
  webauthnRegisterRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim() : '';
      const response = req.body?.response as RegistrationResponseJSON | undefined;
      if (!challengeId || !response || typeof response !== 'object' || typeof response.id !== 'string') {
        throw new AppError(
          'A valid WebAuthn registration response and challengeId are required.',
          400,
          'WEBAUTHN_INVALID_PAYLOAD'
        );
      }

      const challengeRecord = await webauthnStore.consumeChallenge(
        challengeId,
        'REGISTRATION',
        req.user.id
      );
      if (!challengeRecord) {
        throw new AppError(
          'Biometric registration challenge expired or already used. Please try again.',
          400,
          'WEBAUTHN_CHALLENGE_EXPIRED'
        );
      }

      const ctx = resolveWebAuthnContext(req);
      let verification;
      try {
        verification = await verifyRegistrationResponse({
          response,
          expectedChallenge: challengeRecord.challenge,
          expectedOrigin: challengeRecord.expectedOrigin,
          expectedRPID: challengeRecord.rpId,
          requireUserVerification: true,
          ...(ctx.expectedTopOrigin ? { expectedTopOrigin: ctx.expectedTopOrigin } : {}),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cryptographic attestation check failed.';
        throw new AppError(
          `Biometric registration verification failed: ${msg}`,
          400,
          'WEBAUTHN_REGISTRATION_FAILED'
        );
      }

      if (!verification.verified || !verification.registrationInfo) {
        throw new AppError(
          'Biometric registration could not be verified.',
          400,
          'WEBAUTHN_REGISTRATION_FAILED'
        );
      }

      const {
        credential,
        credentialDeviceType,
        credentialBackedUp,
        aaguid,
      } = verification.registrationInfo;

      const existing = await webauthnStore.findByCredentialId(credential.id);
      if (existing) {
        throw new AppError(
          'This biometric credential is already registered.',
          409,
          'WEBAUTHN_CREDENTIAL_EXISTS'
        );
      }

      const attachment =
        typeof response.authenticatorAttachment === 'string'
          ? response.authenticatorAttachment
          : 'platform';
      const userAgent = req.headers['user-agent'];
      const clientIp = req.ip || req.socket.remoteAddress;
      const deviceName = sanitizeDeviceName(
        req.body?.deviceName,
        inferDefaultDeviceName(userAgent, attachment)
      );

      const saved = await webauthnStore.saveCredential({
        userId: req.user.id,
        credentialId: credential.id,
        publicKey: credential.publicKey,
        counter: credential.counter,
        deviceName,
        authenticatorAttachment: attachment,
        credentialDeviceType,
        credentialBackedUp,
        transports: credential.transports || response.response?.transports || [],
        aaguid,
      });

      await userStore.recordSecurityEvent(
        'WEBAUTHN_CREDENTIAL_REGISTERED',
        req.user.id,
        req.user.id,
        clientIp,
        userAgent,
        {
          credentialRecordId: saved.id,
          deviceName: saved.deviceName,
          deviceType: saved.credentialDeviceType,
          backedUp: saved.credentialBackedUp,
        }
      );

      await customerNotificationStore.dispatch({
        userId: req.user.id,
        category: NotificationCategory.SECURITY,
        severity: NotificationSeverity.INFO,
        title: 'Biometric Passkey Registered',
        message: `"${saved.deviceName}" was added for biometric sign-in on your Beyond Financials account.`,
        actionUrl: '/app/security',
      });

      res.status(201).json({
        success: true,
        message: `Biometric passkey "${saved.deviceName}" registered successfully.`,
        data: {
          credential: toPublicWebAuthnCredential(saved),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 4. RENAME & REVOKE CREDENTIALS (OWNER SCOPED)
// ==========================================
webauthnRouter.patch(
  '/credentials/:credentialRecordId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const rawName = typeof req.body?.deviceName === 'string' ? req.body.deviceName.replace(/\s+/g, ' ').trim() : '';
      if (rawName.length < 2 || rawName.length > 80) {
        throw new AppError('Device name must be between 2 and 80 characters.', 400, 'INVALID_DEVICE_NAME');
      }

      const updated = await webauthnStore.renameCredential(
        req.user.id,
        req.params.credentialRecordId,
        rawName
      );
      if (!updated) {
        throw new AppError('Biometric passkey not found.', 404, 'WEBAUTHN_CREDENTIAL_NOT_FOUND');
      }

      res.json({
        success: true,
        message: 'Biometric passkey renamed.',
        data: { credential: toPublicWebAuthnCredential(updated) },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

webauthnRouter.delete(
  '/credentials/:credentialRecordId',
  requireAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const removed = await webauthnStore.deleteCredential(
        req.user.id,
        req.params.credentialRecordId
      );
      if (!removed) {
        throw new AppError('Biometric passkey not found.', 404, 'WEBAUTHN_CREDENTIAL_NOT_FOUND');
      }

      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await userStore.recordSecurityEvent(
        'WEBAUTHN_CREDENTIAL_REVOKED',
        req.user.id,
        req.user.id,
        clientIp,
        userAgent,
        {
          credentialRecordId: removed.id,
          deviceName: removed.deviceName,
        }
      );

      await customerNotificationStore.dispatch({
        userId: req.user.id,
        category: NotificationCategory.SECURITY,
        severity: NotificationSeverity.WARNING,
        title: 'Biometric Passkey Removed',
        message: `"${removed.deviceName}" was removed from biometric sign-in on your account.`,
        actionUrl: '/app/security',
      });

      res.json({
        success: true,
        message: `Biometric passkey "${removed.deviceName}" removed.`,
        data: { removedId: removed.id },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 5. AUTHENTICATION OPTIONS (BIOMETRIC LOGIN)
// ==========================================
webauthnRouter.post(
  '/login/options',
  loginRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);

      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      let scopedUserId: string | null = null;
      let allowCredentials:
        | Array<{ id: string; transports?: ReturnType<typeof toPublicWebAuthnCredential>['transports'] }>
        | undefined;

      // Optional email hint narrows allowCredentials without leaking account existence
      if (rawEmail && CryptoService.isValidEmail(rawEmail)) {
        const normalizedEmail = CryptoService.normalizeEmail(rawEmail);
        const user = await userStore.findByEmail(normalizedEmail);
        if (user) {
          const creds = await webauthnStore.listUserCredentials(user.id);
          if (creds.length > 0) {
            scopedUserId = user.id;
            allowCredentials = creds.map((cred) => ({
              id: cred.credentialId,
              transports: cred.transports,
            }));
          }
        }
      }

      const ctx = resolveWebAuthnContext(req);
      const options = await generateAuthenticationOptions({
        rpID: ctx.rpID,
        timeout: 60_000,
        userVerification: 'required',
        ...(allowCredentials ? { allowCredentials } : {}),
      });

      const challengeRecord = await webauthnStore.createChallenge({
        userId: scopedUserId,
        purpose: 'AUTHENTICATION',
        challenge: options.challenge,
        rpId: ctx.rpID,
        expectedOrigin: ctx.expectedOrigin,
      });

      res.json({
        success: true,
        data: {
          challengeId: challengeRecord.id,
          options,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 6. AUTHENTICATION VERIFY (ISSUE SESSION)
// ==========================================
webauthnRouter.post(
  '/login/verify',
  loginRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);

      const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim() : '';
      const response = req.body?.response as AuthenticationResponseJSON | undefined;
      if (!challengeId || !response || typeof response !== 'object' || typeof response.id !== 'string') {
        throw new AppError(
          'A valid WebAuthn authentication assertion and challengeId are required.',
          400,
          'WEBAUTHN_INVALID_PAYLOAD'
        );
      }

      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      const challengeRecord = await webauthnStore.consumeChallenge(challengeId, 'AUTHENTICATION');
      if (!challengeRecord) {
        await userStore.recordSecurityEvent(
          'WEBAUTHN_LOGIN_FAILURE',
          null,
          null,
          clientIp,
          userAgent,
          { reason: 'Challenge expired or already consumed' }
        );
        throw new AppError(
          'Biometric sign-in challenge expired. Please try again.',
          401,
          'WEBAUTHN_CHALLENGE_EXPIRED'
        );
      }

      const credentialRecord = await webauthnStore.findByCredentialId(response.id);
      if (!credentialRecord) {
        await userStore.recordSecurityEvent(
          'WEBAUTHN_LOGIN_FAILURE',
          null,
          null,
          clientIp,
          userAgent,
          { reason: 'Unknown credential ID' }
        );
        throw new AppError(
          'Biometric credential not recognized. Sign in with your password and register this device in Security settings.',
          401,
          'WEBAUTHN_CREDENTIAL_UNKNOWN'
        );
      }

      // If the challenge was scoped to a specific email's user, enforce that match
      if (challengeRecord.userId && challengeRecord.userId !== credentialRecord.userId) {
        await userStore.recordSecurityEvent(
          'WEBAUTHN_LOGIN_FAILURE',
          null,
          credentialRecord.userId,
          clientIp,
          userAgent,
          { reason: 'Credential user mismatch against scoped challenge' }
        );
        throw new AppError('Biometric authentication failed.', 401, 'WEBAUTHN_AUTH_FAILED');
      }

      const user = await userStore.findById(credentialRecord.userId);
      if (!user) {
        throw new AppError('Biometric authentication failed.', 401, 'WEBAUTHN_AUTH_FAILED');
      }

      if (user.status === UserStatus.SUSPENDED) {
        throw new AppError(
          'Your account has been suspended. Please contact Beyond Financials compliance support.',
          403,
          'ACCOUNT_SUSPENDED'
        );
      }

      if (user.status === UserStatus.DEACTIVATED) {
        throw new AppError('This account has been deactivated.', 403, 'ACCOUNT_DEACTIVATED');
      }

      if (user.status === UserStatus.PENDING_VERIFICATION) {
        throw new AppError(
          'Please verify your account before signing in.',
          403,
          'ACCOUNT_PENDING_VERIFICATION'
        );
      }

      const lockStatus = await userStore.isAccountLocked(user);
      if (lockStatus.isLocked) {
        throw new AppError(
          `Account temporarily locked due to multiple failed login attempts. Please try again in ${lockStatus.remainingMinutes || 15} minutes.`,
          423,
          'ACCOUNT_LOCKED'
        );
      }

      const ctx = resolveWebAuthnContext(req);
      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: challengeRecord.challenge,
          expectedOrigin: challengeRecord.expectedOrigin,
          expectedRPID: challengeRecord.rpId,
          requireUserVerification: true,
          ...(ctx.expectedTopOrigin ? { expectedTopOrigin: ctx.expectedTopOrigin } : {}),
          credential: {
            id: credentialRecord.credentialId,
            publicKey: new Uint8Array(Buffer.from(credentialRecord.publicKeyBase64Url, 'base64url')),
            counter: credentialRecord.counter,
            transports: credentialRecord.transports,
          },
        });
      } catch (err) {
        await userStore.recordFailedLogin(user, clientIp, userAgent);
        await userStore.recordSecurityEvent(
          'WEBAUTHN_LOGIN_FAILURE',
          user.id,
          user.id,
          clientIp,
          userAgent,
          {
            credentialRecordId: credentialRecord.id,
            reason: err instanceof Error ? err.message : 'Signature verification failed',
          }
        );
        throw new AppError(
          'Biometric verification failed. Please try again or sign in with your password.',
          401,
          'WEBAUTHN_AUTH_FAILED'
        );
      }

      if (!verification.verified) {
        await userStore.recordFailedLogin(user, clientIp, userAgent);
        throw new AppError('Biometric authentication failed.', 401, 'WEBAUTHN_AUTH_FAILED');
      }

      await webauthnStore.recordCredentialUsage(
        credentialRecord.id,
        verification.authenticationInfo.newCounter,
        verification.authenticationInfo.credentialBackedUp
      );

      await userStore.recordSuccessfulLogin(user, clientIp, userAgent);
      await userStore.recordSecurityEvent(
        'WEBAUTHN_LOGIN_SUCCESS',
        user.id,
        user.id,
        clientIp,
        userAgent,
        {
          credentialRecordId: credentialRecord.id,
          deviceName: credentialRecord.deviceName,
          userVerified: verification.authenticationInfo.userVerified,
        }
      );

      const isBrowser = isBrowserAuthRequest(req);
      const authTransport: AuthTransport = isBrowser ? 'cookie' : 'bearer';
      const previousCookieToken = extractSessionCookie(req);

      const { session, rawToken } = await userStore.createSession(user.id, clientIp, userAgent, {
        authTransport,
        revokePreviousRawToken: previousCookieToken,
      });
      const publicProfile = userStore.toPublicProfile(user, true);

      if (isBrowser) {
        setSessionCookie(req, res, rawToken, session.expiresAt);
      }

      res.json({
        success: true,
        message: 'Biometric sign-in successful.',
        data: {
          user: publicProfile,
          session: isBrowser
            ? {
                sessionId: session.id,
                expiresAt: session.expiresAt,
                absoluteExpiresAt: session.absoluteExpiresAt,
                createdAt: session.createdAt,
                authTransport: 'cookie',
              }
            : {
                sessionId: rawToken,
                publicSessionId: session.id,
                expiresAt: session.expiresAt,
                absoluteExpiresAt: session.absoluteExpiresAt,
                createdAt: session.createdAt,
                authTransport: 'bearer',
              },
          ...(isBrowser ? { csrfToken: session.csrfToken } : {}),
          authenticationMethod: 'webauthn',
          deviceName: credentialRecord.deviceName,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 7. BIOMETRIC STEP-UP OPTIONS (TRANSACTION AUTH / SESSION UNLOCK)
// ==========================================
webauthnRouter.post(
  '/step-up/options',
  requireAuth,
  passcodeVerifyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const rawPurpose =
        typeof req.body?.purpose === 'string' ? req.body.purpose.trim().toUpperCase() : 'TRANSACTION';
      const purpose: 'TRANSACTION' | 'UNLOCK' = rawPurpose === 'UNLOCK' ? 'UNLOCK' : 'TRANSACTION';

      const creds = await webauthnStore.listUserCredentials(req.user.id);
      if (creds.length === 0) {
        throw new AppError(
          'No biometric passkey is registered on your account yet. Please use your 6-digit passcode.',
          400,
          'WEBAUTHN_NOT_ENROLLED'
        );
      }

      const ctx = resolveWebAuthnContext(req);
      const options = await generateAuthenticationOptions({
        rpID: ctx.rpID,
        timeout: 60_000,
        userVerification: 'required',
        allowCredentials: creds.map((cred) => ({
          id: cred.credentialId,
          transports: cred.transports,
        })),
      });

      const challengeRecord = await webauthnStore.createChallenge({
        userId: req.user.id,
        purpose: 'STEP_UP',
        challenge: options.challenge,
        rpId: ctx.rpID,
        expectedOrigin: ctx.expectedOrigin,
      });

      res.json({
        success: true,
        data: {
          challengeId: challengeRecord.id,
          purpose,
          options,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ==========================================
// 8. BIOMETRIC STEP-UP VERIFY (ISSUE TX TOKEN OR UNLOCK SESSION)
// ==========================================
webauthnRouter.post(
  '/step-up/verify',
  requireAuth,
  passcodeVerifyRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      setPrivateNoStore(res);
      if (!req.user || !req.session) {
        throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
      }

      const challengeId = typeof req.body?.challengeId === 'string' ? req.body.challengeId.trim() : '';
      const response = req.body?.response as AuthenticationResponseJSON | undefined;
      const rawPurpose =
        typeof req.body?.purpose === 'string' ? req.body.purpose.trim().toUpperCase() : 'TRANSACTION';
      const purpose: 'TRANSACTION' | 'UNLOCK' = rawPurpose === 'UNLOCK' ? 'UNLOCK' : 'TRANSACTION';

      if (!challengeId || !response || typeof response !== 'object' || typeof response.id !== 'string') {
        throw new AppError(
          'A valid WebAuthn assertion and challengeId are required.',
          400,
          'WEBAUTHN_INVALID_PAYLOAD'
        );
      }

      const lockStatus = await userStore.isAccountLocked(req.user);
      if (lockStatus.isLocked) {
        throw new AppError(
          `Account temporarily locked due to multiple failed verification attempts. Please try again in ${lockStatus.remainingMinutes || 15} minutes.`,
          423,
          'ACCOUNT_LOCKED'
        );
      }

      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      const challengeRecord = await webauthnStore.consumeChallenge(
        challengeId,
        'STEP_UP',
        req.user.id
      );
      if (!challengeRecord) {
        await userStore.recordSecurityEvent(
          'WEBAUTHN_STEP_UP_FAILURE',
          req.user.id,
          req.user.id,
          clientIp,
          userAgent,
          { purpose, reason: 'Challenge expired or already consumed' }
        );
        throw new AppError(
          'Biometric verification challenge expired. Please try again.',
          401,
          'WEBAUTHN_CHALLENGE_EXPIRED'
        );
      }

      const credentialRecord = await webauthnStore.findByCredentialId(response.id);
      if (!credentialRecord || credentialRecord.userId !== req.user.id) {
        await userStore.recordSecurityEvent(
          'WEBAUTHN_STEP_UP_FAILURE',
          req.user.id,
          req.user.id,
          clientIp,
          userAgent,
          { purpose, reason: 'Credential does not belong to authenticated user' }
        );
        throw new AppError(
          'Biometric credential does not match this account.',
          401,
          'WEBAUTHN_AUTH_FAILED'
        );
      }

      const ctx = resolveWebAuthnContext(req);
      let verification;
      try {
        verification = await verifyAuthenticationResponse({
          response,
          expectedChallenge: challengeRecord.challenge,
          expectedOrigin: challengeRecord.expectedOrigin,
          expectedRPID: challengeRecord.rpId,
          requireUserVerification: true,
          ...(ctx.expectedTopOrigin ? { expectedTopOrigin: ctx.expectedTopOrigin } : {}),
          credential: {
            id: credentialRecord.credentialId,
            publicKey: new Uint8Array(Buffer.from(credentialRecord.publicKeyBase64Url, 'base64url')),
            counter: credentialRecord.counter,
            transports: credentialRecord.transports,
          },
        });
      } catch (err) {
        await userStore.recordFailedLogin(req.user, clientIp, userAgent);
        await userStore.recordSecurityEvent(
          'WEBAUTHN_STEP_UP_FAILURE',
          req.user.id,
          req.user.id,
          clientIp,
          userAgent,
          {
            purpose,
            credentialRecordId: credentialRecord.id,
            reason: err instanceof Error ? err.message : 'Signature verification failed',
          }
        );
        throw new AppError(
          'Biometric verification failed. Please try again or use your 6-digit passcode.',
          401,
          'WEBAUTHN_AUTH_FAILED'
        );
      }

      if (!verification.verified) {
        await userStore.recordFailedLogin(req.user, clientIp, userAgent);
        throw new AppError('Biometric verification failed.', 401, 'WEBAUTHN_AUTH_FAILED');
      }

      await webauthnStore.recordCredentialUsage(
        credentialRecord.id,
        verification.authenticationInfo.newCounter,
        verification.authenticationInfo.credentialBackedUp
      );
      await userStore.recordSuccessfulLogin(req.user, clientIp, userAgent);
      await userStore.recordSecurityEvent(
        'WEBAUTHN_STEP_UP_SUCCESS',
        req.user.id,
        req.user.id,
        clientIp,
        userAgent,
        {
          purpose,
          credentialRecordId: credentialRecord.id,
          deviceName: credentialRecord.deviceName,
        }
      );
      await userStore.recordSessionReauth(req.session.id, req.user.id, clientIp, userAgent);

      if (purpose === 'TRANSACTION') {
        const issued = await transactionAuthService.issueStepUpToken({
          userId: req.user.id,
          sessionId: req.session.id,
          purpose: 'TRANSACTION',
          authMethod: 'WEBAUTHN',
        });

        res.json({
          success: true,
          message: 'Biometric transaction authorization confirmed.',
          data: {
            authorizationToken: issued.token,
            expiresAt: issued.expiresAt,
            method: 'webauthn',
            deviceName: credentialRecord.deviceName,
          },
          timestamp: new Date().toISOString(),
        });
        return;
      }

      res.json({
        success: true,
        message: 'Session unlocked with biometrics.',
        data: {
          unlockedAt: new Date().toISOString(),
          method: 'webauthn',
          deviceName: credentialRecord.deviceName,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);
