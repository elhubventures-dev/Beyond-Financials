/**
 * Beyond Financials - Public Waitlist & Early Acquisition API Route
 * 
 * DATA PRIVACY PRINCIPLE:
 * Strictly captures only privacy-safe contact and interest categorization.
 * Rejects and strips any sensitive identifiers (BVN, NIN, card data, passwords).
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import { adminAuthMiddleware, requireAdminPermission } from '../middleware/adminAuth';
import { Permission } from '../types/auth';
import { leadStore } from '../services/leadStore';
import { notifyWaitlistCreated } from '../services/notificationService';
import { CryptoService } from '../services/cryptoService';
import {
  applyRateLimitHeaders,
  selectStrictestRateLimitDecision,
} from '../middleware/authRateLimit';
import {
  buildHashedEmailSubject,
  buildHashedIpSubject,
  rateLimitStore,
  readRateLimitEnvInt,
} from '../services/rateLimitStore';

export const waitlistRouter = Router();

// Validation regex helpers
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CLEAN_REGEX = /^(?:\+234|0)[789][01]\d{8}$/;

// Sensitive keyword detection to prevent accidental submission of financial secrets
const SENSITIVE_KEYWORDS = [
  /\bbvn\b[\s\S]{0,15}\d{11}/i,
  /\bnin\b[\s\S]{0,15}\d{11}/i,
  /\b(?:\d[ -]*?){13,19}\b/, // Potential card PAN
  /\bpassword\b/i,
  /\bcvv\b[\s\S]{0,10}\d{3,4}/i,
  /\b(?:card|atm|secret)\s+pin\b/i,
  /\bseed\s*phrase\b/i,
  /\bprivate\s*key\b/i,
];

// Distributed flood protection: max 6 submissions per 10 minutes per hashed IP & hashed email
// Explicitly fail-open for this non-security public pre-launch marketing intake route.
async function enforceWaitlistRateLimit(
  req: Request,
  res: Response,
  scope: 'public:waitlist' | 'public:waitlist-unsubscribe',
  email?: unknown
): Promise<boolean> {
  const windowMs = readRateLimitEnvInt('RATE_LIMIT_WAITLIST_WINDOW_MS', 10 * 60 * 1000);
  const maxRequests = readRateLimitEnvInt('RATE_LIMIT_WAITLIST_MAX', 6, 1, 10_000);

  const ipDecision = await rateLimitStore.consume({
    scope,
    subjectKey: buildHashedIpSubject(req),
    windowMs,
    maxRequests,
    failureMode: 'fail-open',
  });
  if (!ipDecision.allowed) {
    applyRateLimitHeaders(res, ipDecision);
    return false;
  }

  if (typeof email === 'string' && email.trim().length > 0) {
    const emailDecision = await rateLimitStore.consume({
      scope,
      subjectKey: buildHashedEmailSubject(email),
      windowMs,
      maxRequests,
      failureMode: 'fail-open',
    });
    const effectiveDecision = selectStrictestRateLimitDecision(ipDecision, emailDecision);
    applyRateLimitHeaders(res, effectiveDecision);
    if (!emailDecision.allowed) {
      return false;
    }
    return true;
  }

  applyRateLimitHeaders(res, ipDecision);
  return true;
}

waitlistRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      primaryInterest,
      customerSegment = 'individual',
      notes,
      consentAccepted,
      consent,
      source = 'HOMEPAGE',
      country = 'NG',
      referralCode,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      landingPage,
    } = req.body;

    const validationErrors: Record<string, string[]> = {};

    // 1. Distributed Rate Limiting Check (hashed IP + hashed email, never raw PII)
    if (!(await enforceWaitlistRateLimit(req, res, 'public:waitlist', email))) {
      throw new AppError(
        'Too many waitlist submissions received recently. Please wait a few minutes before trying again.',
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    // 2. First Name validation
    if (!firstName || typeof firstName !== 'string' || firstName.trim().length < 2) {
      validationErrors.firstName = ['First name is required (minimum 2 characters).'];
    }

    // 3. Last Name validation
    if (!lastName || typeof lastName !== 'string' || lastName.trim().length < 2) {
      validationErrors.lastName = ['Last name is required (minimum 2 characters).'];
    }

    // 4. Email validation & normalization
    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      validationErrors.email = ['A valid email address is required.'];
    }

    // 5. Phone validation (optional, but if provided, must be valid format)
    if (phoneNumber && typeof phoneNumber === 'string' && phoneNumber.trim().length > 0) {
      const sanitizedPhone = phoneNumber.replace(/[\s-]/g, '');
      if (!PHONE_CLEAN_REGEX.test(sanitizedPhone) && sanitizedPhone.length < 10) {
        validationErrors.phoneNumber = ['Please provide a valid Nigerian phone number (e.g. 08012345678 or +2348012345678).'];
      }
    }

    // 6. Primary interest validation
    if (!primaryInterest || typeof primaryInterest !== 'string' || primaryInterest.trim().length === 0) {
      validationErrors.primaryInterest = ['Please select a valid area of interest.'];
    }

    // 7. Sensitive data rejection
    const combinedText = `${notes || ''} ${referralCode || ''}`;
    for (const pattern of SENSITIVE_KEYWORDS) {
      if (pattern.test(combinedText)) {
        validationErrors.notes = [
          'Security Notice: For your safety, do NOT include BVN, NIN, card details, PINs, passwords, or recovery phrases in waitlist forms.',
        ];
        break;
      }
    }

    // 8. Explicit Consent validation (accepts either consentAccepted or consent)
    const isConsentGiven = Boolean(consentAccepted !== undefined ? consentAccepted : consent);
    if (!isConsentGiven) {
      validationErrors.consentAccepted = ['You must agree to receive early access updates and communications.'];
    }

    if (Object.keys(validationErrors).length > 0) {
      throw new AppError('Waitlist registration failed validation.', 422, 'VALIDATION_FAILED', validationErrors);
    }

    // Pass to Lead Store
    const { lead, isDuplicate } = await leadStore.createOrUpdateLead({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phoneNumber: phoneNumber ? phoneNumber.trim() : undefined,
      primaryInterest,
      customerSegment,
      notes: notes ? String(notes).trim().slice(0, 300) : undefined,
      consent: isConsentGiven,
      source: String(source),
      country,
      referralCode: referralCode ? String(referralCode).trim().slice(0, 50) : undefined,
      utmSource: utmSource ? String(utmSource).trim().slice(0, 50) : undefined,
      utmMedium: utmMedium ? String(utmMedium).trim().slice(0, 50) : undefined,
      utmCampaign: utmCampaign ? String(utmCampaign).trim().slice(0, 50) : undefined,
      utmContent: utmContent ? String(utmContent).trim().slice(0, 50) : undefined,
      landingPage: landingPage ? String(landingPage).trim().slice(0, 100) : undefined,
      ip: req.ip,
    });

    if (isDuplicate) {
      return res.status(200).json({
        success: true,
        message: "You may already be on the list. If so, we'll keep your existing registration and updated preferences.",
        data: {
          referenceId: lead.id,
          email: lead.email,
          alreadyRegistered: true,
          emailConfirmation: 'skipped',
        },
        timestamp: new Date().toISOString(),
      });
    }

    const correlationId = typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id'].slice(0, 80)
      : CryptoService.generateId('req', 8);

    const emailConfirmation = await notifyWaitlistCreated({
      leadId: lead.id,
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      interest: lead.primaryInterest,
      interests: lead.interests,
      segment: lead.customerSegment,
      correlationId,
    });

    return res.status(201).json({
      success: true,
      message: 'Thank you for joining the Beyond Financials early access waitlist. We look forward to welcoming you.',
      data: {
        referenceId: lead.id,
        firstName: lead.firstName,
        email: lead.email,
        primaryInterest: lead.primaryInterest,
        submittedAt: lead.createdAt,
        alreadyRegistered: false,
        emailConfirmation,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

waitlistRouter.post('/unsubscribe', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!(await enforceWaitlistRateLimit(req, res, 'public:waitlist-unsubscribe'))) {
      throw new AppError(
        'Too many unsubscribe requests. Please wait a few minutes and try again.',
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const result = await leadStore.unsubscribeByToken(token);

    if (!result.success) {
      throw new AppError('This unsubscribe link is invalid or has expired.', 400, 'INVALID_UNSUBSCRIBE_TOKEN');
    }

    return res.json({
      success: true,
      message: 'You are unsubscribed from Beyond Financials waitlist updates.',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// Protected summary metrics route for foundation oversight
waitlistRouter.get(
  '/stats',
  adminAuthMiddleware,
  requireAdminPermission(Permission.REPORT_VIEW),
  async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const stats = await leadStore.getAnalyticsSummary();

    res.json({
      success: true,
      message: 'Waitlist acquisition summary statistics.',
      data: stats,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

