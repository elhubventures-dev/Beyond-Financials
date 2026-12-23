/**
 * Beyond Financials - Secure HttpOnly Cookie, Origin Allowlist & CSRF Utilities
 *
 * Security Guarantees:
 * - Zero third-party cookie-parser dependencies.
 * - Session cookie (`bf_session`) is ALWAYS `HttpOnly`, scoped to `Path=/api`
 *   (narrowest practical path covering all backend endpoints), host-only by default
 *   (no broad Domain unless explicitly configured via `COOKIE_DOMAIN`).
 * - `Secure` is ALWAYS enforced in production, on Vercel, on HTTPS requests, or when `SameSite=None`.
 * - `SameSite=Lax` by default in production so top-level cross-site GET return navigations
 *   (such as Paystack checkout callbacks) preserve the user's authenticated session while
 *   blocking cross-site POST/subrequest cookie transmission.
 * - Explicit Origin allowlist (never wildcards `*`) + constant-time per-session CSRF verification.
 * - Never logs raw session tokens or CSRF secrets.
 */

import crypto from 'crypto';
import type { Request, Response } from 'express';

export const SESSION_COOKIE_NAME = 'bf_session';
export const SESSION_COOKIE_PATH = '/api';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export type CookieSameSite = 'Lax' | 'Strict' | 'None';

export interface CookieAttributePolicy {
  name: string;
  path: string;
  domain?: string;
  httpOnly: true;
  secure: boolean;
  sameSite: CookieSameSite;
  partitioned: boolean;
}

/**
 * Safely parses an HTTP `Cookie` header into a null-prototype dictionary.
 * Never throws on malformed percent-encoding and ignores prototype keys.
 */
export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== 'string') {
    return out;
  }

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) continue;

    const rawName = pair.slice(0, eqIndex).trim();
    if (!rawName || rawName === '__proto__' || rawName === 'constructor' || rawName === 'prototype') {
      continue;
    }

    let rawValue = pair.slice(eqIndex + 1).trim();
    if (rawValue.length >= 2 && rawValue.startsWith('"') && rawValue.endsWith('"')) {
      rawValue = rawValue.slice(1, -1);
    }

    try {
      out[rawName] = decodeURIComponent(rawValue);
    } catch {
      out[rawName] = rawValue;
    }
  }

  return out;
}

/**
 * Extracts the raw `bf_session` cookie value from an Express request, if present.
 */
export function extractSessionCookie(req: Request): string | undefined {
  const cookies = parseCookieHeader(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Determines whether the incoming request arrived over HTTPS (directly or via trusted proxy).
 */
export function isRequestHttps(req: Request): boolean {
  if (req.secure) return true;
  const forwardedProto = req.headers['x-forwarded-proto'];
  if (typeof forwardedProto === 'string') {
    const first = forwardedProto.split(',')[0]?.trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

const VALID_HOST_PATTERN = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;

function isProxyTrusted(req: Request): boolean {
  if (Boolean(process.env.VERCEL)) return true;
  try {
    const setting = req.app?.get?.('trust proxy');
    return Boolean(setting);
  } catch {
    return false;
  }
}

/**
 * Resolves the canonical request host.
 * Only honors `X-Forwarded-Host` when Express `trust proxy` (or Vercel) is explicitly enabled,
 * preventing untrusted clients from spoofing `X-Forwarded-Host` to poison same-origin checks.
 */
function resolveRequestHost(req: Request): string {
  const forwardedHost = isProxyTrusted(req) ? req.headers['x-forwarded-host'] : undefined;
  const rawHost =
    typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0].trim()
      : (req.headers.host || '').trim();
  const normalized = rawHost.toLowerCase();
  if (!normalized || !VALID_HOST_PATTERN.test(normalized)) {
    return '';
  }
  return normalized;
}

/**
 * Resolves the exact cookie security attributes for the active deployment topology.
 */
export function resolveCookiePolicy(req: Request): CookieAttributePolicy {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const https = isRequestHttps(req);
  const host = resolveRequestHost(req);

  // Explicit COOKIE_SAMESITE override if provided
  const rawSameSite = process.env.COOKIE_SAMESITE?.trim().toLowerCase();
  let sameSite: CookieSameSite = 'Lax';
  if (rawSameSite === 'strict') {
    sameSite = 'Strict';
  } else if (rawSameSite === 'none') {
    sameSite = 'None';
  } else if (rawSameSite === 'lax') {
    sameSite = 'Lax';
  } else if (!isProd && https && host.endsWith('.run.app')) {
    // Embedded preview iframes over HTTPS require SameSite=None; Secure; Partitioned
    sameSite = 'None';
  }

  const explicitSecure = process.env.COOKIE_SECURE?.trim().toLowerCase();
  let secure = isProd || https || sameSite === 'None';
  if (explicitSecure === 'true' || explicitSecure === '1') {
    secure = true;
  } else if (explicitSecure === 'false' || explicitSecure === '0') {
    // Never allow Secure=false in production or with SameSite=None
    if (!isProd && sameSite !== 'None') {
      secure = false;
    }
  }

  // SameSite=None requires Secure=true in all modern browsers
  if (sameSite === 'None') {
    secure = true;
  }

  const rawDomain = process.env.COOKIE_DOMAIN?.trim();
  // Reject malformed or wildcard cookie domains; host-only (omitted) is preferred default
  const domain =
    rawDomain && /^[a-z0-9.-]+$/i.test(rawDomain) && !rawDomain.startsWith('.') && rawDomain.includes('.')
      ? rawDomain
      : undefined;

  return {
    name: SESSION_COOKIE_NAME,
    path: SESSION_COOKIE_PATH,
    domain,
    httpOnly: true,
    secure,
    sameSite,
    partitioned: sameSite === 'None' && secure,
  };
}

function serializeSetCookie(
  policy: CookieAttributePolicy,
  value: string,
  maxAgeSeconds: number,
  expiresDate: Date
): string {
  const parts: string[] = [
    `${policy.name}=${encodeURIComponent(value)}`,
    `Path=${policy.path}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    `Expires=${expiresDate.toUTCString()}`,
    'HttpOnly',
    `SameSite=${policy.sameSite}`,
  ];

  if (policy.domain) {
    parts.push(`Domain=${policy.domain}`);
  }
  if (policy.secure) {
    parts.push('Secure');
  }
  if (policy.partitioned) {
    parts.push('Partitioned');
  }

  return parts.join('; ');
}

function appendSetCookieHeader(res: Response, cookieHeader: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieHeader);
    return;
  }
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieHeader]);
    return;
  }
  res.setHeader('Set-Cookie', [String(existing), cookieHeader]);
}

/**
 * Sets the `HttpOnly` session cookie with explicit expiration matching the server session.
 */
export function setSessionCookie(
  req: Request,
  res: Response,
  rawSessionToken: string,
  expiresAtIso: string
): void {
  const policy = resolveCookiePolicy(req);
  const expiresDate = new Date(expiresAtIso);
  const maxAgeSeconds = Math.max(1, Math.floor((expiresDate.getTime() - Date.now()) / 1000));
  const serialized = serializeSetCookie(policy, rawSessionToken, maxAgeSeconds, expiresDate);
  appendSetCookieHeader(res, serialized);
}

/**
 * Immediately clears the `HttpOnly` session cookie with matching Path/Domain/SameSite/Secure flags.
 */
export function clearSessionCookie(req: Request, res: Response): void {
  const policy = resolveCookiePolicy(req);
  const serialized = serializeSetCookie(policy, '', 0, new Date(0));
  appendSetCookieHeader(res, serialized);
}

/**
 * Determines whether an authentication-issuing request (login, register, bootstrap, WebAuthn verify)
 * originates from a browser (which MUST receive an HttpOnly cookie session and NEVER receive
 * the raw secret token in JSON) versus a non-browser Bearer API client.
 */
export function isBrowserAuthRequest(req: Request): boolean {
  const explicitClient = String(req.headers['x-auth-client'] || '').trim().toLowerCase();
  if (explicitClient === 'browser' || explicitClient === 'cookie') {
    return true;
  }
  if (explicitClient === 'bearer' || explicitClient === 'api') {
    return false;
  }

  // Real browsers always send Origin (and Sec-Fetch-Site) on POST requests.
  // Note: Node.js undici fetch() sends `sec-fetch-mode: cors` without Origin or Sec-Fetch-Site,
  // so we intentionally check Origin and Sec-Fetch-Site rather than Sec-Fetch-Mode alone.
  const hasOrigin = typeof req.headers.origin === 'string' && req.headers.origin.trim().length > 0;
  const hasSecFetchSite =
    typeof req.headers['sec-fetch-site'] === 'string' &&
    req.headers['sec-fetch-site'].trim().length > 0;

  if (hasOrigin || hasSecFetchSite) {
    return true;
  }

  // If the caller already presented a browser session cookie, stay on cookie transport
  if (extractSessionCookie(req)) {
    return true;
  }

  return false;
}

/**
 * Normalizes a URL or Origin string to a canonical exact origin (`scheme://host[:port]`).
 * Returns null for wildcards, non-http(s) schemes, or malformed URLs.
 */
export function normalizeExactOrigin(raw: string | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*' || trimmed === 'null') return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function isProductionOriginRuntime(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    (process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production'
  );
}

/**
 * Identifies local or temporary preview hostnames that must never be admitted
 * to production origin allowlists via environment variables.
 */
export function isTemporaryPreviewOrLocalHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '[::1]' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local')
  ) {
    return true;
  }
  if (/^ais-(?:dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(lower)) {
    return true;
  }
  if (lower.endsWith('.vercel.app')) {
    return true;
  }
  return false;
}

/**
 * Builds the explicit set of trusted Origins for CSRF & Origin validation.
 * Never allows wildcard (`*`) origins and never admits temporary preview or
 * non-HTTPS origins into production allowlists.
 */
export function resolveAllowedOrigins(req: Request): Set<string> {
  const allowed = new Set<string>();
  const isProd = isProductionOriginRuntime();

  const addOrigin = (
    value: string | undefined,
    options: { requireHttpsInProd?: boolean; rejectPreviewInProd?: boolean } = {}
  ) => {
    const normalized = normalizeExactOrigin(value);
    if (!normalized) return;

    if (isProd) {
      let parsed: URL;
      try {
        parsed = new URL(normalized);
      } catch {
        return;
      }
      if (options.requireHttpsInProd && parsed.protocol !== 'https:') {
        return;
      }
      if (options.rejectPreviewInProd && isTemporaryPreviewOrLocalHost(parsed.hostname)) {
        return;
      }
    }

    allowed.add(normalized);
  };

  // 1. Explicit comma-separated allowlist env vars
  //    Production enforces HTTPS-only and rejects temporary preview/localhost origins.
  const envAllowlist = [
    process.env.ALLOWED_ORIGINS || '',
    process.env.CORS_ALLOWED_ORIGINS || '',
  ]
    .join(',')
    .split(',');
  for (const item of envAllowlist) {
    addOrigin(item, { requireHttpsInProd: true, rejectPreviewInProd: true });
  }

  // 2. Configured application base URL & WebAuthn origin
  //    Matches server/email/config.ts by honoring APP_BASE_URL and APP_URL, while keeping
  //    temporary preview origins strictly confined to non-production environments.
  addOrigin(process.env.APP_BASE_URL, { requireHttpsInProd: true, rejectPreviewInProd: true });
  addOrigin(process.env.WEBAUTHN_ORIGIN, { requireHttpsInProd: true, rejectPreviewInProd: true });

  if (!isProd) {
    addOrigin(process.env.APP_URL);
  } else if (!process.env.APP_BASE_URL?.trim()) {
    addOrigin(process.env.APP_URL, { requireHttpsInProd: true, rejectPreviewInProd: true });
  }

  // 3. Vercel deployment origins scoped by environment:
  //    - Production admits VERCEL_PROJECT_PRODUCTION_URL (custom domain) and excludes
  //      temporary *.vercel.app preview/branch deployment URLs.
  //    - Non-production Vercel previews admit their exact deployment URLs.
  const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdUrl) {
    addOrigin(vercelProdUrl.startsWith('http') ? vercelProdUrl : `https://${vercelProdUrl}`, {
      requireHttpsInProd: true,
      rejectPreviewInProd: true,
    });
  }
  if (!isProd) {
    const vercelUrl = process.env.VERCEL_URL?.trim();
    if (vercelUrl) {
      addOrigin(vercelUrl.startsWith('http') ? vercelUrl : `https://${vercelUrl}`);
    }
    const vercelBranchUrl = process.env.VERCEL_BRANCH_URL?.trim();
    if (vercelBranchUrl) {
      addOrigin(vercelBranchUrl.startsWith('http') ? vercelBranchUrl : `https://${vercelBranchUrl}`);
    }
  }

  // 4. Same-origin derived from the request's verified Host / trusted X-Forwarded-Host
  const host = resolveRequestHost(req);
  if (host) {
    const hostnameOnly = host.startsWith('[')
      ? host.slice(0, host.indexOf(']') + 1)
      : host.split(':')[0];
    const isLocalHost =
      hostnameOnly === 'localhost' || hostnameOnly === '127.0.0.1' || hostnameOnly === '[::1]';
    const isCloudRunPreviewHost =
      !isProd &&
      Boolean(process.env.K_SERVICE?.trim()) &&
      /^ais-(?:dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(hostnameOnly);

    if (isRequestHttps(req) || isProd || isCloudRunPreviewHost) {
      addOrigin(`https://${host}`, { requireHttpsInProd: true, rejectPreviewInProd: false });
    }
    if (!isProd && isLocalHost) {
      addOrigin(`http://${host}`);
    }
  }

  return allowed;
}

/**
 * Constant-time string comparison for CSRF token verification.
 */
export function timingSafeTokenEqual(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    // Perform equal-length dummy comparison to minimize timing variance
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}
