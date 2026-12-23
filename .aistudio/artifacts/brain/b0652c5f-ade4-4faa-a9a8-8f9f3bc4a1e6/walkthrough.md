# Security Summary

## Scope & Threat Model
Production security verification across Beyond Financials milestones P0-A through P0-F2: PostgreSQL migrations (`0011`, `0012`, `0013`), distributed rate limiting, cryptographic key configuration, HttpOnly cookie sessions, CSRF/Origin allowlists, WebAuthn passkeys, RBAC & staff management, emergency break-glass key restrictions, HTTP security headers (Node + Vercel), error/log sanitization, scheduled maintenance authentication, and dependency health (`bun audit`: 0 vulnerabilities across 361 packages).

## Confirmed Defects Remediated
1. **MEDIUM — WebAuthn Forwarded-Host Spoofing (`server/routes/webauthn.ts`)**
   - **Issue:** When `WEBAUTHN_ORIGIN` was unset, `resolveWebAuthnContext` unconditionally read `X-Forwarded-Host` and `X-Forwarded-Proto` without verifying Express `trust proxy` or strict hostname syntax. An untrusted client could supply a forged `X-Forwarded-Host` header to poison WebAuthn `rpId` and `expectedOrigin` stored in `webauthn_challenges`.
   - **Fix:** Gated `X-Forwarded-Host` and `X-Forwarded-Proto` behind Express `trust proxy` (or Vercel runtime), enforced strict hostname/port validation, and fell back to the verified `Host` header when untrusted or malformed.
2. **LOW — Server-Side Error & Request Log Redaction (`server/middleware/errorHandler.ts`, `server/middleware/logger.ts`)**
   - **Issue:** Unexpected 5xx non-`AppError` failures logged raw `err.message` even in production (risking database connection string or token disclosure in server logs), and `requestLogger` only redacted a subset of sensitive query keys.
   - **Fix:** Added `sanitizeLogText` and `sanitizeRequestUrl`; production 5xx non-`AppError` logs now emit only error name and sanitized driver code without raw exception messages or stack traces; request URL logging now also redacts `adminKey`, `apiKey`, `secret`, `key`, `csrf`, `code`, and inline `sess_`/`sinv_`/`csrf_`/`reset_`/`verify_` tokens.

## PoC Verification
- Added `server/routes/p0f3.securityVerification.test.ts`:
  - **Before fix:** Sending `X-Forwarded-Host: evil.attacker.example` to `POST /api/auth/webauthn/login/options` with `TRUST_PROXY_HOPS=0` produced `options.rpId === "evil.attacker.example"`.
  - **After fix:** Verified `options.rpId === "127.0.0.1"` when `trust proxy` is disabled, `beyondfinancials.ng` when `TRUST_PROXY_HOPS=1` with a valid host, and `127.0.0.1` fallback when a malformed `X-Forwarded-Host` is supplied.
  - **Production 5xx log check:** Verified a thrown error containing a `postgresql://` URI, password, and `sess_` token produces a generic HTTP 500 JSON payload and emits zero sensitive fragments to `console.error`.
  - **Node/Vercel header parity check:** Verified `vercel.json` and `server/middleware/securityHeaders.ts` match byte-for-byte on Document CSP, API CSP, `Strict-Transport-Security: max-age=31536000` (no `includeSubDomains`, no `preload`), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy`.
