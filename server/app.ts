/**
 * Express application used by the server entrypoint and by API tests.
 * Does not listen, and does not start Vite.
 */

import express from 'express';
import { requestLogger } from './middleware/logger';
import { errorHandler } from './middleware/errorHandler';
import { healthRouter } from './routes/health';
import { waitlistRouter } from './routes/waitlist';
import { contactRouter } from './routes/contact';
import { adminRouter } from './routes/adminLeads';
import { authRouter } from './routes/auth';
import { webauthnRouter } from './routes/webauthn';
import { kycRouter } from './routes/kyc';
import { adminKycRouter } from './routes/adminKyc';
import { walletRouter } from './routes/wallet';
import { adminLedgerRouter } from './routes/adminLedger';
import { savingsRouter } from './routes/savings';
import { paymentsRouter, paymentWebhookRouter } from './routes/payments';
import { loansRouter } from './routes/loans';
import { adminLoansRouter } from './routes/adminLoans';
import { billsRouter } from './routes/bills';
import { investmentsRouter } from './routes/investments';
import { notificationsRouter } from './routes/notifications';
import { statementsRouter } from './routes/statements';
import { wealthRouter } from './routes/wealth';
import { adminWealthRouter } from './routes/adminWealth';
import { adminStaffRouter } from './routes/adminStaff';
import { internalMaintenanceRouter } from './routes/internalMaintenance';
import { resolveTrustProxySetting } from './services/rateLimitStore';
import { csrfProtectionMiddleware } from './middleware/csrfProtection';
import { securityHeadersMiddleware } from './middleware/securityHeaders';
import { normalizeExactOrigin, resolveAllowedOrigins } from './services/sessionCookie';

export function createApp() {
  const app = express();

  app.set('trust proxy', resolveTrustProxySetting());
  app.disable('x-powered-by');
  // Apply security headers before body parsing so malformed JSON (400) and oversized
  // payloads (413) never bypass CSP, nosniff, X-Frame-Options, HSTS, or no-store headers.
  app.use(securityHeadersMiddleware);
  // Preserve exact raw bytes for HMAC-SHA512 signature verification on payment webhooks
  app.use('/api/webhooks/payments', express.raw({ type: 'application/json', limit: '512kb' }));
  // Allow up to 5 MB JSON payload strictly for base64-encoded 3 MB KYC document uploads
  app.use('/api/kyc/documents', express.json({ limit: '5mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);

  app.use((req, res, next) => {
    // Strict allowlisted CORS handling for /api/* (NEVER emits wildcard '*' with credentials)
    if (req.path.startsWith('/api')) {
      res.setHeader('Vary', 'Origin');
      const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
      if (rawOrigin) {
        const normalizedOrigin = normalizeExactOrigin(rawOrigin);
        const allowedOrigins = resolveAllowedOrigins(req);
        if (normalizedOrigin && allowedOrigins.has(normalizedOrigin)) {
          res.setHeader('Access-Control-Allow-Origin', rawOrigin);
          res.setHeader('Access-Control-Allow-Credentials', 'true');
          res.setHeader(
            'Access-Control-Allow-Headers',
            'Content-Type, Authorization, X-CSRF-Token, X-Auth-Client, X-Admin-Key, X-Request-Id, Idempotency-Key'
          );
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
          res.setHeader('Access-Control-Max-Age', '600');
          if (req.method === 'OPTIONS') {
            return res.status(204).end();
          }
        } else if (req.method === 'OPTIONS') {
          return res.status(403).json({
            success: false,
            message: 'Cross-origin preflight rejected: untrusted request origin.',
            error: { code: 'CSRF_ORIGIN_REJECTED' },
            timestamp: new Date().toISOString(),
          });
        }
      }
    }

    next();
  });

  // Enforce Origin allowlist and per-session CSRF token validation across all /api/* mutations
  app.use('/api', csrfProtectionMiddleware);

  app.use('/api', healthRouter);
  app.use('/api/auth/webauthn', webauthnRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/kyc', kycRouter);
  app.use('/api/wallet', walletRouter);
  app.use('/api/savings', savingsRouter);
  app.use('/api/loans', loansRouter);
  app.use('/api/bills', billsRouter);
  app.use('/api/investments', investmentsRouter);
  app.use('/api/wealth', wealthRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/statements', statementsRouter);
  app.use('/api/payments', paymentsRouter);
  app.use('/api/webhooks/payments', paymentWebhookRouter);
  app.use('/api/waitlist', waitlistRouter);
  app.use('/api/contact', contactRouter);
  app.use('/api/admin/kyc', adminKycRouter);
  app.use('/api/admin/wealth', adminWealthRouter);
  app.use('/api/admin/ledger', adminLedgerRouter);
  app.use('/api/admin/loans', adminLoansRouter);
  app.use('/api/admin/staff', adminStaffRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/internal/maintenance', internalMaintenanceRouter);

  app.all('/api/*', (_req, res) => {
    res.status(404).json({
      success: false,
      message: 'API endpoint not found on Beyond Financials gateway.',
      error: { code: 'NOT_FOUND' },
      timestamp: new Date().toISOString(),
    });
  });

  app.use(errorHandler);
  return app;
}
