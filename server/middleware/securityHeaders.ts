/**
 * Beyond Financials - HTTP Security Headers & Content-Security-Policy Middleware
 *
 * Security Policy Design:
 * - API routes (/api/*): Ultra-strict CSP (`default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`)
 *   and `X-Frame-Options: DENY` across all environments.
 * - Sensitive authenticated & administrative API routes: Always emit `Cache-Control: no-store, private`
 *   (including on 401/403/404/500 responses), without affecting public health/intake routes,
 *   signed payment webhooks, or static assets.
 * - Production HTML/document responses:
 *   - `script-src 'self'` (zero 'unsafe-inline' and zero 'unsafe-eval'; theme-init.js externalized)
 *   - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` (verified technical necessity:
 *     Google Fonts CSS + Recharts & React dynamic inline style attributes)
 *   - `font-src 'self' https://fonts.gstatic.com data:`
 *   - `img-src 'self' data: blob:` (local assets + URL.createObjectURL KYC/statement downloads)
 *   - `connect-src 'self'` (same-origin API & WebAuthn endpoints)
 *   - `frame-src 'none'`, `object-src 'none'`, `worker-src 'none'`, `media-src 'none'`
 *   - `manifest-src 'self'`, `base-uri 'self'`, `form-action 'self'`
 *   - `frame-ancestors 'none'` + `X-Frame-Options: DENY` + `Cross-Origin-Opener-Policy: same-origin`
 *   - Optional staged rollout via `CSP_REPORT_ONLY=true` (keeps enforcing `frame-ancestors 'none'`
 *     so clickjacking protection is never weakened) and validated `CSP_REPORT_URI`.
 * - Development / non-production HTML responses:
 *   - Allows `'unsafe-inline'` in `script-src` and `ws: wss:` in `connect-src` for Vite dev middleware
 *   - Restricts `frame-ancestors` to `'self'` and AI Studio preview origins so preview rendering works
 * - HSTS (`Strict-Transport-Security`): Emitted ONLY on confirmed HTTPS production requests.
 *   Never trusts arbitrary client-supplied `X-Forwarded-Proto` when `trust proxy` is disabled.
 * - Permissions-Policy: Disables camera, microphone, geolocation, payment, usb while explicitly
 *   allowing same-origin WebAuthn (`publickey-credentials-get=(self), publickey-credentials-create=(self)`).
 */

import { Request, Response, NextFunction } from 'express';
import { extractSessionCookie } from '../services/sessionCookie';

export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export const PERMISSIONS_POLICY_VALUE =
  'camera=(), microphone=(), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)';

export const REFERRER_POLICY_VALUE = 'strict-origin-when-cross-origin';

export const HSTS_VALUE = 'max-age=31536000';

export const COOP_VALUE = 'same-origin';

export const SENSITIVE_CACHE_CONTROL_VALUE = 'no-store, private';

/**
 * Exact API path prefixes that always carry or govern sensitive user, financial,
 * authentication, administrative, or internal operational state.
 * Intentionally excludes public intake (/api/health, /api/system/status, /api/contact*,
 * public /api/waitlist POST/unsubscribe) and signed webhooks (/api/webhooks/payments/*).
 */
const SENSITIVE_API_PREFIXES: readonly string[] = [
  '/api/auth',
  '/api/kyc',
  '/api/wallet',
  '/api/savings',
  '/api/payments',
  '/api/loans',
  '/api/bills',
  '/api/investments',
  '/api/wealth',
  '/api/notifications',
  '/api/statements',
  '/api/admin',
  '/api/internal',
  '/api/waitlist/stats',
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Determines whether a request targets a sensitive authenticated or administrative API
 * response that must never be stored in shared or browser HTTP caches.
 */
export function isSensitiveApiRequest(req: Request): boolean {
  const pathname = (req.path || '').split('?')[0];
  if (pathname !== '/api' && !pathname.startsWith('/api/')) {
    return false;
  }

  for (const prefix of SENSITIVE_API_PREFIXES) {
    if (matchesPrefix(pathname, prefix)) {
      return true;
    }
  }

  // Any other /api/* request carrying auth credentials must also be non-cacheable
  const hasAuthHeader =
    typeof req.headers.authorization === 'string' && req.headers.authorization.trim().length > 0;
  const hasAdminKey =
    typeof req.headers['x-admin-key'] === 'string' && req.headers['x-admin-key'].trim().length > 0;
  const hasSessionHeader =
    typeof req.headers['x-session-id'] === 'string' && req.headers['x-session-id'].trim().length > 0;
  if (hasAuthHeader || hasAdminKey || hasSessionHeader || Boolean(extractSessionCookie(req))) {
    return true;
  }

  return false;
}

/**
 * Strictly validates an optional `CSP_REPORT_URI` env var so misconfiguration can never
 * inject CSP directives or non-HTTPS reporting targets.
 * Accepts either a same-origin path starting with `/` (not `//`) or a valid `https://` URL.
 */
export function resolveValidatedCspReportUri(rawValue?: string): string | null {
  const raw = (rawValue ?? process.env.CSP_REPORT_URI ?? '').trim();
  if (!raw || raw.length > 512) return null;
  // Reject directive separators, quotes, whitespace, or control characters
  if (/[;\s'"\\<>\u0000-\u001F\u007F]/.test(raw)) {
    return null;
  }

  if (raw.startsWith('/')) {
    if (raw.startsWith('//')) return null;
    return raw;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildDocumentContentSecurityPolicy(options: {
  isProduction: boolean;
  isHttps: boolean;
  reportUri?: string | null;
}): string {
  const { isProduction, isHttps } = options;

  const directives = [
    "default-src 'self'",
    isProduction ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    isProduction ? "connect-src 'self'" : "connect-src 'self' ws: wss:",
    "frame-src 'none'",
    "object-src 'none'",
    "worker-src 'none'",
    "media-src 'none'",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    isProduction
      ? "frame-ancestors 'none'"
      : "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com",
  ];

  if (isProduction && isHttps) {
    directives.push('upgrade-insecure-requests');
  }

  const validatedReportUri =
    options.reportUri !== undefined
      ? resolveValidatedCspReportUri(options.reportUri ?? '')
      : resolveValidatedCspReportUri();
  if (validatedReportUri) {
    directives.push(`report-uri ${validatedReportUri}`);
  }

  return directives.join('; ');
}

/**
 * Canonical production HTTPS document CSP (must stay byte-for-byte aligned with vercel.json).
 */
export const PRODUCTION_DOCUMENT_CSP = buildDocumentContentSecurityPolicy({
  isProduction: true,
  isHttps: true,
  reportUri: null,
});

function isProxyTrusted(req: Request): boolean {
  if (Boolean(process.env.VERCEL)) {
    return true;
  }
  try {
    return Boolean(req.app?.get?.('trust proxy'));
  } catch {
    return false;
  }
}

/**
 * Returns true ONLY when running in production AND the incoming request is confirmed
 * to have arrived over HTTPS (directly via TLS or via a trusted reverse proxy).
 * Never trusts client-supplied `X-Forwarded-Proto` when Express `trust proxy` is disabled.
 */
export function isConfirmedHttpsProductionRequest(req: Request): boolean {
  if (process.env.NODE_ENV !== 'production') {
    return false;
  }

  if (req.secure) {
    return true;
  }

  if (!isProxyTrusted(req)) {
    return false;
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    const firstProto = forwardedProto.split(',')[0].trim().toLowerCase();
    if (firstProto === 'https') {
      return true;
    }
  }

  return false;
}

export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const isHttpsProd = isConfirmedHttpsProductionRequest(req);
  const isApiRoute = req.path === '/api' || req.path.startsWith('/api/');

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', REFERRER_POLICY_VALUE);
  res.setHeader('Permissions-Policy', PERMISSIONS_POLICY_VALUE);

  if (isApiRoute) {
    res.setHeader('Content-Security-Policy', API_CONTENT_SECURITY_POLICY);
    res.setHeader('X-Frame-Options', 'DENY');
    if (isSensitiveApiRequest(req)) {
      res.setHeader('Cache-Control', SENSITIVE_CACHE_CONTROL_VALUE);
    }
  } else {
    const documentCsp = buildDocumentContentSecurityPolicy({
      isProduction,
      isHttps: isHttpsProd,
    });
    const isReportOnly =
      isProduction && (process.env.CSP_REPORT_ONLY || '').trim().toLowerCase() === 'true';

    if (isReportOnly) {
      // Keep clickjacking protection enforced even during a report-only rollout because
      // browsers ignore `frame-ancestors` inside Content-Security-Policy-Report-Only.
      res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
      res.setHeader('Content-Security-Policy-Report-Only', documentCsp);
    } else {
      res.setHeader('Content-Security-Policy', documentCsp);
    }

    if (isProduction) {
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('Cross-Origin-Opener-Policy', COOP_VALUE);
    }
  }

  if (isHttpsProd) {
    res.setHeader('Strict-Transport-Security', HSTS_VALUE);
  }

  next();
}
