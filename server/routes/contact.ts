/**
 * Beyond Financials - Public Contact & Enquiry API Route
 *
 * SECURITY & PRIVACY CONTROLS:
 * - Server-side validation and sanitization
 * - Sensitive credential rejection (BVN, NIN, card PANs, PINs, passwords, seed phrases)
 * - Rate limiting / flood prevention
 * - Persistent storage via ContactStoreService (PostgreSQL + unified audit trail)
 */

import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/errorHandler';
import { notifyContactAccepted } from '../services/notificationService';
import { CryptoService } from '../services/cryptoService';
import { contactStore, StoredContactMessage } from '../services/contactStore';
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

export type { StoredContactMessage };
export const contactRouter = Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NIGERIAN_PHONE_REGEX = /^(?:\+234|0)[789][01]\d{8}$/;

// Regex detection for sensitive financial keywords / numbers
const SENSITIVE_KEYWORDS = [
  /\bbvn\b[\s\S]{0,15}\d{11}/i,
  /\bnin\b[\s\S]{0,15}\d{11}/i,
  /\b(?:\d[ -]*?){13,19}\b/,
  /\bpassword\b/i,
  /\bcvv\b[\s\S]{0,10}\d{3,4}/i,
  /\b(?:card|atm|secret)\s+pin\b/i,
  /\bseed\s*phrase\b/i,
  /\bprivate\s*key\b/i,
];

const VALID_CATEGORIES = [
  'general',
  'partnership',
  'banking',
  'savings',
  'loans',
  'payments',
  'investments',
  'crypto',
  'merchants',
  'agents',
  'support',
  'other',
];

// Distributed flood protection: max 5 contact submissions per 10 minutes per hashed IP & hashed email.
// Explicitly fail-open for this non-security public contact intake route.
async function enforceContactRateLimit(
  req: Request,
  res: Response,
  email?: unknown
): Promise<boolean> {
  const windowMs = readRateLimitEnvInt('RATE_LIMIT_CONTACT_WINDOW_MS', 10 * 60 * 1000);
  const maxRequests = readRateLimitEnvInt('RATE_LIMIT_CONTACT_MAX', 5, 1, 10_000);

  const ipDecision = await rateLimitStore.consume({
    scope: 'public:contact',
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
      scope: 'public:contact',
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

contactRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      category = 'general',
      subject,
      message,
      consentAccepted,
    } = req.body;

    const validationErrors: Record<string, string[]> = {};

    if (!(await enforceContactRateLimit(req, res, email))) {
      throw new AppError(
        'Too many contact requests submitted recently. Please wait a few minutes before submitting another enquiry.',
        429,
        'RATE_LIMIT_EXCEEDED'
      );
    }

    if (!firstName || typeof firstName !== 'string' || firstName.trim().length < 2) {
      validationErrors.firstName = ['First name is required (minimum 2 characters).'];
    }

    if (!lastName || typeof lastName !== 'string' || lastName.trim().length < 2) {
      validationErrors.lastName = ['Last name is required (minimum 2 characters).'];
    }

    if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      validationErrors.email = ['A valid email address is required.'];
    }

    if (phoneNumber && typeof phoneNumber === 'string' && phoneNumber.trim().length > 0) {
      const sanitizedPhone = phoneNumber.replace(/[\s-]/g, '');
      if (!NIGERIAN_PHONE_REGEX.test(sanitizedPhone) && sanitizedPhone.length < 10) {
        validationErrors.phoneNumber = ['Please provide a valid phone number (e.g. 08012345678 or +2348012345678).'];
      }
    }

    if (!category || !VALID_CATEGORIES.includes(category)) {
      validationErrors.category = ['Please select a valid enquiry category.'];
    }

    if (!message || typeof message !== 'string' || message.trim().length < 10) {
      validationErrors.message = ['Please provide a descriptive message of at least 10 characters.'];
    } else if (message.trim().length > 2000) {
      validationErrors.message = ['Message exceeds the maximum allowable length of 2,000 characters.'];
    }

    const combinedText = `${subject || ''} ${message || ''}`;
    for (const pattern of SENSITIVE_KEYWORDS) {
      if (pattern.test(combinedText)) {
        validationErrors.message = [
          'Security Notice: For your safety, do NOT include BVN, NIN, card details, PINs, passwords, or recovery phrases in contact enquiries. Beyond Financials representatives will never ask for your confidential financial secrets.',
        ];
        break;
      }
    }

    if (!consentAccepted) {
      validationErrors.consentAccepted = ['You must agree to our communication terms and privacy practices.'];
    }

    if (Object.keys(validationErrors).length > 0) {
      throw new AppError('Contact submission failed validation.', 422, 'VALIDATION_FAILED', validationErrors);
    }

    const newContactEntry = await contactStore.createContactEnquiry({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim().toLowerCase(),
      phoneNumber: phoneNumber ? phoneNumber.trim() : undefined,
      category,
      subject: subject && typeof subject === 'string' ? subject.trim().slice(0, 150) : undefined,
      message: message.trim(),
      consentAccepted: Boolean(consentAccepted),
      ip: req.ip,
      source: 'web_portal_contact_form',
    });

    const correlationId = typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id'].slice(0, 80)
      : CryptoService.generateId('req', 8);

    const emailConfirmation = await notifyContactAccepted({
      referenceId: newContactEntry.id,
      firstName: newContactEntry.firstName,
      lastName: newContactEntry.lastName,
      email: newContactEntry.email,
      phoneNumber: newContactEntry.phoneNumber,
      category: newContactEntry.category,
      subject: newContactEntry.subject,
      message: newContactEntry.message,
      correlationId,
    });

    return res.status(201).json({
      success: true,
      message: 'Thank you for reaching out to Beyond Financials. Your enquiry has been received and routed to our team.',
      data: {
        referenceId: newContactEntry.id,
        firstName: newContactEntry.firstName,
        category: newContactEntry.category,
        submittedAt: newContactEntry.submittedAt,
        expectedResponseTime: '1 to 2 business days',
        emailConfirmation,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

contactRouter.get('/categories', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: [
      { id: 'general', label: 'General Information & Questions' },
      { id: 'partnership', label: 'Institutional & Ecosystem Partnerships' },
      { id: 'banking', label: 'Digital Banking & Virtual Accounts' },
      { id: 'savings', label: 'Disciplined & Goal Savings' },
      { id: 'loans', label: 'Structured Loans & Credit Facilities' },
      { id: 'payments', label: 'Utility & Everyday Bill Payments' },
      { id: 'investments', label: 'Investments & Capital Markets (Future Scope)' },
      { id: 'crypto', label: 'Digital Assets & Web3 (Future Scope)' },
      { id: 'merchants', label: 'Merchant & POS Settlement Solutions' },
      { id: 'agents', label: 'Agency Banking & Float Management' },
      { id: 'support', label: 'Waitlist & Early Access Support' },
      { id: 'other', label: 'Other Enquiries' },
    ],
    timestamp: new Date().toISOString(),
  });
});
