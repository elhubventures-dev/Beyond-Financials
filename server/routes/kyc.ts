/**
 * Beyond Financials - Customer KYC & Tiered Onboarding API Routes
 * Route Prefix: /api/kyc
 *
 * Security & Compliance Controls:
 * - Strictly authenticated via persistent session (`requireAuth`) and RBAC permissions
 * - Per-user sliding-window rate limiter on identity submissions & document uploads
 * - Strict input validation (age 18+, Nigerian/ISO nationality, 11-digit BVN/NIN, explicit consent)
 * - BVN/NIN are NEVER logged or returned in plaintext (AES-256-GCM + masked display only)
 * - Encrypted KYC documents downloaded only by document owner with `nosniff` & `no-store`
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth, requirePermission } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Permission } from '../types/auth';
import {
  KycDocumentType,
  KycTier,
  VALID_KYC_DOCUMENT_TYPES,
} from '../types/kyc';
import { kycStore } from '../services/kycStore';
import { createDistributedRateLimiter } from '../middleware/authRateLimit';
import { buildUserOrHashedIpSubject } from '../services/rateLimitStore';

export const kycRouter = Router();

const VALID_GENDERS = new Set(['FEMALE', 'MALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const);
type AllowedGender = 'FEMALE' | 'MALE' | 'OTHER' | 'PREFER_NOT_TO_SAY';

// Persistent distributed rate limiter for sensitive KYC actions (identity checks & document uploads)
const kycActionRateLimiter = createDistributedRateLimiter({
  scope: 'kyc:action',
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  windowMsEnvVar: 'RATE_LIMIT_KYC_WINDOW_MS',
  maxRequestsEnvVar: 'RATE_LIMIT_KYC_MAX',
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: 'KYC_RATE_LIMITED',
  failureMode: 'fail-closed',
  message: 'Too many KYC verification requests. Please wait a few minutes before trying again.',
});

function validateDateOfBirth(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new AppError('Date of birth is required (YYYY-MM-DD).', 400, 'INVALID_DOB');
  }
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new AppError('Date of birth must be in YYYY-MM-DD format.', 400, 'INVALID_DOB');
  }

  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new AppError('Date of birth is not a valid calendar date.', 400, 'INVALID_DOB');
  }

  const today = new Date();
  let age = today.getUTCFullYear() - year;
  const monthDiff = today.getUTCMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getUTCDate() < day)) {
    age -= 1;
  }

  if (age < 18) {
    throw new AppError(
      'You must be at least 18 years old to complete Beyond Financials KYC verification.',
      400,
      'UNDERAGE_APPLICANT'
    );
  }
  if (age > 120) {
    throw new AppError('Please enter a valid date of birth.', 400, 'INVALID_DOB');
  }

  return trimmed;
}

function requireTrimmedString(
  value: unknown,
  fieldLabel: string,
  minLen: number,
  maxLen: number
): string {
  if (typeof value !== 'string') {
    throw new AppError(`${fieldLabel} is required.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new AppError(
      `${fieldLabel} must be between ${minLen} and ${maxLen} characters.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
}

// All customer KYC routes require an active authenticated session
kycRouter.use(requireAuth);

/**
 * GET /api/kyc/status
 * Returns the customer's KYC tier, limits, checklist, masked identity status, and uploaded documents.
 */
kycRouter.get(
  '/status',
  requirePermission(Permission.KYC_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const dossier = await kycStore.getCustomerDossier(req.user!.id);
      return res.json({
        success: true,
        data: dossier,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /api/kyc/tier-1
 * Saves personal & residency details and automatically activates Tier 1 Basic Identity.
 */
kycRouter.put(
  '/tier-1',
  requirePermission(Permission.KYC_SUBMIT),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const dateOfBirth = validateDateOfBirth(body.dateOfBirth);

      const rawGender = typeof body.gender === 'string' ? body.gender.trim().toUpperCase() : '';
      if (!VALID_GENDERS.has(rawGender as AllowedGender)) {
        throw new AppError(
          'Gender must be one of FEMALE, MALE, OTHER, or PREFER_NOT_TO_SAY.',
          400,
          'INVALID_GENDER'
        );
      }

      const nationality =
        typeof body.nationality === 'string' && body.nationality.trim()
          ? body.nationality.trim().toUpperCase()
          : 'NG';
      if (!/^[A-Z]{2}$/.test(nationality)) {
        throw new AppError('Nationality must be a 2-letter ISO country code (e.g. NG).', 400, 'INVALID_NATIONALITY');
      }

      const residentialAddress = requireTrimmedString(body.residentialAddress, 'Residential address', 5, 200);
      const city = requireTrimmedString(body.city, 'City', 2, 80);
      const state = requireTrimmedString(body.state, 'State', 2, 80);
      const occupation = requireTrimmedString(body.occupation, 'Occupation', 2, 100);
      const sourceOfFunds = requireTrimmedString(body.sourceOfFunds, 'Source of funds', 2, 100);

      let postalCode: string | undefined;
      if (body.postalCode !== undefined && body.postalCode !== null && String(body.postalCode).trim() !== '') {
        postalCode = requireTrimmedString(String(body.postalCode), 'Postal code', 2, 20);
      }

      const dossier = await kycStore.updateTier1Profile(
        req.user!.id,
        {
          dateOfBirth,
          gender: rawGender as AllowedGender,
          nationality,
          residentialAddress,
          city,
          state,
          postalCode,
          occupation,
          sourceOfFunds,
        },
        req.ip,
        req.headers['user-agent']
      );

      return res.json({
        success: true,
        message: 'Tier 1 personal and residency profile saved.',
        data: dossier,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/kyc/identity
 * Encrypts and checks a customer's 11-digit BVN or NIN via the pluggable verification provider.
 */
kycRouter.post(
  '/identity',
  requirePermission(Permission.KYC_SUBMIT),
  kycActionRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const type = typeof body.type === 'string' ? body.type.trim().toUpperCase() : '';
      if (type !== 'BVN' && type !== 'NIN') {
        throw new AppError('Identity verification type must be BVN or NIN.', 400, 'INVALID_IDENTITY_TYPE');
      }

      if (body.consentAccepted !== true) {
        throw new AppError(
          'You must accept identity verification consent before submitting your BVN or NIN.',
          400,
          'CONSENT_REQUIRED'
        );
      }

      if (typeof body.identityNumber !== 'string') {
        throw new AppError(`${type} must be an 11-digit number.`, 400, 'INVALID_IDENTITY_NUMBER');
      }

      const cleaned = body.identityNumber.replace(/\D/g, '');
      if (!/^\d{11}$/.test(cleaned)) {
        throw new AppError(`${type} must be exactly 11 numeric digits.`, 400, 'INVALID_IDENTITY_NUMBER');
      }

      try {
        const result = await kycStore.submitIdentityNumber(req.user!.id, {
          type,
          identityNumber: cleaned,
        });

        return res.status(result.verification.status === 'FAILED' ? 422 : 200).json({
          success: result.verification.status !== 'FAILED',
          message:
            result.verification.status === 'FAILED'
              ? result.verification.failureReason || `${type} verification could not be completed.`
              : result.verification.status === 'VERIFIED'
                ? `${type} verified successfully.`
                : `${type} encrypted and queued for compliance verification.`,
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to process identity number.';
        if (msg.includes('already associated')) {
          throw new AppError(msg, 409, 'IDENTITY_ALREADY_IN_USE');
        }
        throw new AppError(msg, 400, 'IDENTITY_SUBMISSION_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/kyc/documents
 * Uploads a base64-encoded KYC document (Gov ID, Selfie, Proof of Address),
 * validates MIME & binary magic bytes, and encrypts at rest with AES-256-GCM.
 */
kycRouter.post(
  '/documents',
  requirePermission(Permission.KYC_SUBMIT),
  kycActionRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.body || {};
      const documentType =
        typeof body.documentType === 'string' ? body.documentType.trim().toUpperCase() : '';

      if (!VALID_KYC_DOCUMENT_TYPES.includes(documentType as KycDocumentType)) {
        throw new AppError(
          `Unsupported document type. Allowed: ${VALID_KYC_DOCUMENT_TYPES.join(', ')}`,
          400,
          'INVALID_DOCUMENT_TYPE'
        );
      }

      if (typeof body.fileName !== 'string' || !body.fileName.trim()) {
        throw new AppError('File name is required.', 400, 'INVALID_FILE_NAME');
      }
      if (typeof body.mimeType !== 'string' || !body.mimeType.trim()) {
        throw new AppError('MIME type is required.', 400, 'INVALID_MIME_TYPE');
      }
      if (typeof body.base64Data !== 'string' || !body.base64Data.trim()) {
        throw new AppError('Document file data is required.', 400, 'INVALID_DOCUMENT_DATA');
      }

      try {
        const result = await kycStore.uploadDocument(req.user!.id, {
          documentType: documentType as KycDocumentType,
          fileName: body.fileName,
          mimeType: body.mimeType,
          base64Data: body.base64Data,
        });

        return res.status(201).json({
          success: true,
          message: 'Document encrypted and uploaded for KYC review.',
          data: result,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to upload KYC document.';
        throw new AppError(msg, 400, 'DOCUMENT_UPLOAD_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/kyc/documents/:documentId
 * Downloads the decrypted KYC document strictly for the owning customer.
 */
kycRouter.get(
  '/documents/:documentId',
  requirePermission(Permission.KYC_READ_OWN),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { documentId } = req.params;
      if (!documentId || documentId.length > 64) {
        throw new AppError('Invalid document identifier.', 400, 'INVALID_DOCUMENT_ID');
      }

      const file = await kycStore.getDocumentForDownload(documentId, {
        ownerUserId: req.user!.id,
        isComplianceReviewer: false,
        actor: req.user!.id,
      });

      if (!file) {
        throw new AppError('KYC document not found.', 404, 'DOCUMENT_NOT_FOUND');
      }

      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, private');
      return res.send(file.buffer);
    } catch (error) {
      next(error);
    }
  }
);

/**
 * POST /api/kyc/submit
 * Submits the customer's completed Tier 2 or Tier 3 KYC dossier for compliance review.
 */
kycRouter.post(
  '/submit',
  requirePermission(Permission.KYC_SUBMIT),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetTier =
        typeof req.body?.targetTier === 'string' ? req.body.targetTier.trim().toUpperCase() : '';

      if (targetTier !== KycTier.TIER_2 && targetTier !== KycTier.TIER_3) {
        throw new AppError(
          'Target tier for compliance submission must be TIER_2 or TIER_3.',
          400,
          'INVALID_TARGET_TIER'
        );
      }

      try {
        const dossier = await kycStore.submitForComplianceReview(req.user!.id, targetTier);
        return res.json({
          success: true,
          message: `Your ${targetTier.replace('_', ' ')} KYC dossier has been queued for compliance review.`,
          data: dossier,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to submit KYC dossier.';
        throw new AppError(msg, 400, 'KYC_SUBMISSION_ERROR');
      }
    } catch (error) {
      next(error);
    }
  }
);
