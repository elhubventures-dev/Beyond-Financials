/**
 * Beyond Financials - Sanitized Request Logging Middleware
 * 
 * SECURITY PRINCIPLE:
 * Strictly avoids logging passwords, BVN, NIN, card details, or auth tokens.
 */

import { Request, Response, NextFunction } from 'express';

export function sanitizeRequestUrl(rawUrl: string | undefined): string {
  return String(rawUrl || '')
    .replace(
      /([?&](?:bvn|nin|password|token|secret|key|adminKey|apiKey|csrf|code)=)[^&]+/gi,
      '$1[REDACTED]'
    )
    .replace(/(\/sessions\/)[^/?]+/gi, '$1[REDACTED]')
    .replace(/\b(?:sess|sinv|csrf|reset|verify)_[a-z0-9_-]{8,}\b/gi, '[REDACTED_TOKEN]');
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const { method, url } = req;

  res.on('finish', () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode;
    const sanitizedUrl = sanitizeRequestUrl(url);
    console.log(`[HTTP] ${method} ${sanitizedUrl} -> ${statusCode} (${duration}ms)`);
  });

  next();
}
