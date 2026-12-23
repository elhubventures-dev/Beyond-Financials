/**
 * Beyond Financials - Centralized Error Handler
 * 
 * Standardizes API error responses and prevents server-side stack trace leaks.
 */

import { Request, Response, NextFunction } from 'express';

export class AppError extends Error {
  public statusCode: number;
  public code: string;
  public details?: Record<string, string[]> | string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST', details?: Record<string, string[]> | string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Redacts connection strings, bearer credentials, session/invitation/CSRF tokens,
 * and sensitive key=value parameters before writing operational diagnostics to logs.
 */
export function sanitizeLogText(input: string): string {
  return String(input || '')
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, '[REDACTED_DB_URL]')
    .replace(/(bearer\s+)[a-z0-9._\-+/=]+/gi, '$1[REDACTED]')
    .replace(/\b(?:sess|sinv|csrf|reset|verify)_[a-z0-9_-]{8,}\b/gi, '[REDACTED_TOKEN]')
    .replace(
      /(\b(?:password|passwd|secret|token|adminkey|apikey|api_key|bvn|nin|authorization|cookie)\s*[=:]\s*)[^\s&,'";]+/gi,
      '$1[REDACTED]'
    );
}

export function errorHandler(err: Error | AppError, _req: Request, res: Response, _next: NextFunction): void {
  const isAppError = err instanceof AppError;
  const isProduction = process.env.NODE_ENV === 'production';
  const statusCode = isAppError ? err.statusCode : 500;
  const code = isAppError ? err.code : 'INTERNAL_SERVER_ERROR';
  const message = isAppError ? err.message : 'An unexpected error occurred. Please try again later.';
  const details = isAppError ? err.details : undefined;

  // Log 5xx server failures as errors; expected 4xx client rejections as warnings.
  // Never log raw unexpected exception messages or stack traces in production.
  if (statusCode >= 500) {
    if (isProduction && !isAppError) {
      const errRecord = err as { name?: unknown; code?: unknown };
      const safeName = typeof errRecord.name === 'string' && errRecord.name.trim() ? errRecord.name.trim() : 'Error';
      const rawCode = typeof errRecord.code === 'string' ? errRecord.code.trim().toUpperCase() : '';
      const safeCode = /^[A-Z0-9_]{2,32}$/.test(rawCode) ? rawCode : 'UNCLASSIFIED';
      console.error(`[ERROR] [${code}] Unexpected server error (${safeName}; driverCode=${safeCode})`);
    } else {
      console.error(
        `[ERROR] [${code}] ${sanitizeLogText(err.message)}`,
        !isProduction && err.stack ? sanitizeLogText(err.stack) : ''
      );
    }
  } else {
    console.warn(`[WARN] [${statusCode}] [${code}] ${sanitizeLogText(err.message)}`);
  }

  res.status(statusCode).json({
    success: false,
    message,
    error: {
      code,
      details,
    },
    timestamp: new Date().toISOString(),
  });
}
