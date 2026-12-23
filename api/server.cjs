var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// server/vercelHandler.ts
var vercelHandler_exports = {};
__export(vercelHandler_exports, {
  createVercelApp: () => createVercelApp,
  default: () => vercelHandler_default,
  restoreApiPath: () => restoreApiPath
});
module.exports = __toCommonJS(vercelHandler_exports);
var import_express24 = __toESM(require("express"), 1);

// server/app.ts
var import_express23 = __toESM(require("express"), 1);

// server/middleware/logger.ts
function sanitizeRequestUrl(rawUrl) {
  return String(rawUrl || "").replace(
    /([?&](?:bvn|nin|password|token|secret|key|adminKey|apiKey|csrf|code)=)[^&]+/gi,
    "$1[REDACTED]"
  ).replace(/(\/sessions\/)[^/?]+/gi, "$1[REDACTED]").replace(/\b(?:sess|sinv|csrf|reset|verify)_[a-z0-9_-]{8,}\b/gi, "[REDACTED_TOKEN]");
}
function requestLogger(req, res, next) {
  const start = Date.now();
  const { method, url } = req;
  res.on("finish", () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode;
    const sanitizedUrl = sanitizeRequestUrl(url);
    console.log(`[HTTP] ${method} ${sanitizedUrl} -> ${statusCode} (${duration}ms)`);
  });
  next();
}

// server/middleware/errorHandler.ts
var AppError = class extends Error {
  constructor(message, statusCode = 400, code = "BAD_REQUEST", details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
};
function sanitizeLogText(input) {
  return String(input || "").replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "[REDACTED_DB_URL]").replace(/(bearer\s+)[a-z0-9._\-+/=]+/gi, "$1[REDACTED]").replace(/\b(?:sess|sinv|csrf|reset|verify)_[a-z0-9_-]{8,}\b/gi, "[REDACTED_TOKEN]").replace(
    /(\b(?:password|passwd|secret|token|adminkey|apikey|api_key|bvn|nin|authorization|cookie)\s*[=:]\s*)[^\s&,'";]+/gi,
    "$1[REDACTED]"
  );
}
function errorHandler(err, _req, res, _next) {
  const isAppError = err instanceof AppError;
  const isProduction = process.env.NODE_ENV === "production";
  const statusCode = isAppError ? err.statusCode : 500;
  const code = isAppError ? err.code : "INTERNAL_SERVER_ERROR";
  const message = isAppError ? err.message : "An unexpected error occurred. Please try again later.";
  const details = isAppError ? err.details : void 0;
  if (statusCode >= 500) {
    if (isProduction && !isAppError) {
      const errRecord = err;
      const safeName = typeof errRecord.name === "string" && errRecord.name.trim() ? errRecord.name.trim() : "Error";
      const rawCode = typeof errRecord.code === "string" ? errRecord.code.trim().toUpperCase() : "";
      const safeCode = /^[A-Z0-9_]{2,32}$/.test(rawCode) ? rawCode : "UNCLASSIFIED";
      console.error(`[ERROR] [${code}] Unexpected server error (${safeName}; driverCode=${safeCode})`);
    } else {
      console.error(
        `[ERROR] [${code}] ${sanitizeLogText(err.message)}`,
        !isProduction && err.stack ? sanitizeLogText(err.stack) : ""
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
      details
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
}

// server/routes/health.ts
var import_express = require("express");

// server/db/pool.ts
var import_pg2 = require("pg");

// server/db/migrations.ts
var import_pg = require("pg");
var MIGRATIONS = [
  {
    version: "0001",
    name: "initial_persistence_core",
    sql: `
      -- 1. Registered Users & Identity
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL,
        country TEXT NOT NULL DEFAULT 'NG',
        country_code TEXT NOT NULL DEFAULT '+234',
        timezone TEXT NOT NULL DEFAULT 'Africa/Lagos',
        locale TEXT NOT NULL DEFAULT 'en',
        password_hash TEXT NOT NULL,
        status TEXT NOT NULL,
        roles TEXT[] NOT NULL DEFAULT ARRAY['CUSTOMER']::TEXT[],
        permissions TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        failed_login_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TIMESTAMPTZ,
        email_verified_at TIMESTAMPTZ,
        phone_verified_at TIMESTAMPTZ,
        last_login_at TIMESTAMPTZ,
        last_password_change_at TIMESTAMPTZ,
        terms_accepted_at TIMESTAMPTZ NOT NULL,
        terms_version TEXT NOT NULL DEFAULT '2026.1',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_users_status ON users (status);
      CREATE INDEX IF NOT EXISTS idx_users_created_at ON users (created_at DESC);

      -- 2. Authenticated User Sessions
      CREATE TABLE IF NOT EXISTS user_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ip_address TEXT,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        is_revoked BOOLEAN NOT NULL DEFAULT FALSE
      );

      CREATE INDEX IF NOT EXISTS idx_user_sessions_user_active
        ON user_sessions (user_id, is_revoked, expires_at);

      -- 3. Password Reset Tokens (SHA-256 hashed)
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        is_used BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
        ON password_reset_tokens (user_id, is_used);

      -- 4. Email Verification Tokens (SHA-256 hashed)
      CREATE TABLE IF NOT EXISTS email_verification_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        email TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        is_used BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_email_verification_tokens_user
        ON email_verification_tokens (user_id, is_used);

      -- 5. Identity Security Events
      CREATE TABLE IF NOT EXISTS security_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        ip_address TEXT,
        user_agent TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_security_events_target
        ON security_events (target_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_security_events_actor
        ON security_events (actor_user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_security_events_created
        ON security_events (created_at DESC);

      -- 6. Waitlist & Acquisition Leads (strictly separated from registered users)
      CREATE TABLE IF NOT EXISTS waitlist_leads (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        phone_number TEXT,
        primary_interest TEXT NOT NULL,
        interests TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        customer_segment TEXT NOT NULL DEFAULT 'individual',
        consent BOOLEAN NOT NULL DEFAULT TRUE,
        consent_recorded_at TIMESTAMPTZ NOT NULL,
        source TEXT NOT NULL DEFAULT 'DIRECT',
        status TEXT NOT NULL DEFAULT 'NEW',
        status_notes TEXT,
        country TEXT DEFAULT 'NG',
        referral_code TEXT,
        utm_source TEXT,
        utm_medium TEXT,
        utm_campaign TEXT,
        utm_content TEXT,
        landing_page TEXT DEFAULT '/',
        notes TEXT,
        ip_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_waitlist_leads_status ON waitlist_leads (status);
      CREATE INDEX IF NOT EXISTS idx_waitlist_leads_interest ON waitlist_leads (primary_interest);
      CREATE INDEX IF NOT EXISTS idx_waitlist_leads_source ON waitlist_leads (source);
      CREATE INDEX IF NOT EXISTS idx_waitlist_leads_created_at ON waitlist_leads (created_at DESC);

      -- 7. Waitlist Unsubscribe Tokens (SHA-256 hashed)
      CREATE TABLE IF NOT EXISTS waitlist_unsubscribe_tokens (
        token_hash TEXT PRIMARY KEY,
        lead_id TEXT NOT NULL REFERENCES waitlist_leads(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_waitlist_unsubscribe_lead
        ON waitlist_unsubscribe_tokens (lead_id);

      -- 8. Public Contact Enquiries
      CREATE TABLE IF NOT EXISTS contact_enquiries (
        id TEXT PRIMARY KEY,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT NOT NULL,
        phone_number TEXT,
        category TEXT NOT NULL DEFAULT 'general',
        subject TEXT,
        message TEXT NOT NULL,
        consent_accepted BOOLEAN NOT NULL DEFAULT TRUE,
        status TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
        source TEXT NOT NULL DEFAULT 'web_portal_contact_form',
        ip_hash TEXT,
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_contact_enquiries_status ON contact_enquiries (status);
      CREATE INDEX IF NOT EXISTS idx_contact_enquiries_category ON contact_enquiries (category);
      CREATE INDEX IF NOT EXISTS idx_contact_enquiries_submitted_at ON contact_enquiries (submitted_at DESC);

      -- 9. Administrative & Operations Audit Logs
      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        action TEXT NOT NULL,
        actor TEXT NOT NULL,
        target_id TEXT,
        ip_hash TEXT,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        level TEXT NOT NULL DEFAULT 'INFO'
      );

      CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs (timestamp DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_target_id ON audit_logs (target_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);

      -- 10. Transactional Email Delivery & Idempotency Logs
      CREATE TABLE IF NOT EXISTS email_delivery_logs (
        id BIGSERIAL PRIMARY KEY,
        idempotency_key TEXT NOT NULL,
        template TEXT NOT NULL,
        status TEXT NOT NULL,
        reason TEXT,
        recipient_masked TEXT NOT NULL,
        provider_message_id TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        correlation_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_email_delivery_logs_idem
        ON email_delivery_logs (idempotency_key, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_email_delivery_logs_created
        ON email_delivery_logs (created_at DESC);
    `
  },
  {
    version: "0002",
    name: "kyc_onboarding",
    sql: `
      -- 11. Customer KYC Profiles & Tiered Limits State
      CREATE TABLE IF NOT EXISTS kyc_profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        current_tier TEXT NOT NULL DEFAULT 'TIER_0',
        target_tier TEXT NOT NULL DEFAULT 'TIER_1',
        status TEXT NOT NULL DEFAULT 'NOT_STARTED',
        date_of_birth DATE,
        gender TEXT,
        nationality TEXT NOT NULL DEFAULT 'NG',
        residential_address TEXT,
        city TEXT,
        state TEXT,
        postal_code TEXT,
        occupation TEXT,
        source_of_funds TEXT,
        bvn_hash TEXT UNIQUE,
        bvn_encrypted TEXT,
        bvn_last4 TEXT,
        bvn_verified_at TIMESTAMPTZ,
        nin_hash TEXT UNIQUE,
        nin_encrypted TEXT,
        nin_last4 TEXT,
        nin_verified_at TIMESTAMPTZ,
        selfie_verified_at TIMESTAMPTZ,
        address_verified_at TIMESTAMPTZ,
        rejection_reason TEXT,
        reviewer_notes TEXT,
        reviewed_by TEXT,
        reviewed_at TIMESTAMPTZ,
        submitted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_kyc_profiles_status ON kyc_profiles (status);
      CREATE INDEX IF NOT EXISTS idx_kyc_profiles_tier ON kyc_profiles (current_tier);
      CREATE INDEX IF NOT EXISTS idx_kyc_profiles_submitted ON kyc_profiles (submitted_at DESC);

      -- 12. KYC Verification Provider Checks (BVN, NIN, Selfie, Address)
      CREATE TABLE IF NOT EXISTS kyc_verifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        verification_type TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_reference TEXT,
        status TEXT NOT NULL,
        match_score NUMERIC(5,2),
        masked_identifier TEXT,
        failure_reason TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_kyc_verifications_user
        ON kyc_verifications (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_kyc_verifications_type
        ON kyc_verifications (user_id, verification_type);

      -- 13. Encrypted KYC Documents (Gov ID, Selfie, Proof of Address)
      CREATE TABLE IF NOT EXISTS kyc_documents (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        document_type TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size_bytes INTEGER NOT NULL,
        sha256_checksum TEXT NOT NULL,
        encrypted_payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        rejection_reason TEXT,
        reviewed_by TEXT,
        reviewed_at TIMESTAMPTZ,
        uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_kyc_documents_user
        ON kyc_documents (user_id, uploaded_at DESC);
      CREATE INDEX IF NOT EXISTS idx_kyc_documents_status
        ON kyc_documents (status);

      -- 14. Immutable KYC Compliance Review Audit Trail
      CREATE TABLE IF NOT EXISTS kyc_review_audit (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action TEXT NOT NULL,
        actor TEXT NOT NULL,
        from_tier TEXT,
        to_tier TEXT,
        from_status TEXT,
        to_status TEXT,
        reason TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_kyc_review_audit_user
        ON kyc_review_audit (user_id, created_at DESC);
    `
  },
  {
    version: "0003",
    name: "financial_core_ledger",
    sql: `
      -- 15. Chart of Accounts & Customer Wallets (integer kobo minor units)
      CREATE TABLE IF NOT EXISTS ledger_accounts (
        id TEXT PRIMARY KEY,
        account_number TEXT NOT NULL UNIQUE,
        code TEXT UNIQUE,
        user_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
        account_type TEXT NOT NULL CHECK (account_type IN ('ASSET', 'LIABILITY', 'REVENUE', 'EXPENSE')),
        normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
        currency TEXT NOT NULL DEFAULT 'NGN',
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'FROZEN', 'CLOSED')),
        balance_kobo BIGINT NOT NULL DEFAULT 0,
        hold_kobo BIGINT NOT NULL DEFAULT 0 CHECK (hold_kobo >= 0),
        is_system BOOLEAN NOT NULL DEFAULT FALSE,
        label TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_ledger_accounts_user_ngn_unique
        ON ledger_accounts (user_id, currency)
        WHERE user_id IS NOT NULL AND is_system = FALSE;
      CREATE INDEX IF NOT EXISTS idx_ledger_accounts_type ON ledger_accounts (account_type);
      CREATE INDEX IF NOT EXISTS idx_ledger_accounts_status ON ledger_accounts (status);

      -- 16. Immutable Double-Entry Journal Headers
      CREATE TABLE IF NOT EXISTS ledger_transactions (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        idempotency_key TEXT UNIQUE,
        transaction_type TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'REVERSED')),
        currency TEXT NOT NULL DEFAULT 'NGN',
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
        narration TEXT NOT NULL,
        initiated_by TEXT NOT NULL,
        reverses_transaction_id TEXT UNIQUE REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_ledger_transactions_posted
        ON ledger_transactions (posted_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ledger_transactions_type
        ON ledger_transactions (transaction_type, posted_at DESC);

      -- 17. Immutable Double-Entry Journal Lines (SUM(DEBIT) === SUM(CREDIT) per transaction)
      CREATE TABLE IF NOT EXISTS ledger_entries (
        id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
        direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        balance_after_kobo BIGINT NOT NULL,
        entry_index INTEGER NOT NULL DEFAULT 0,
        narration TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_ledger_entries_tx
        ON ledger_entries (transaction_id, entry_index ASC);
      CREATE INDEX IF NOT EXISTS idx_ledger_entries_account_created
        ON ledger_entries (account_id, created_at DESC);

      -- 18. Saved Internal Transfer Beneficiaries
      CREATE TABLE IF NOT EXISTS beneficiaries (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        nickname TEXT NOT NULL,
        account_number TEXT NOT NULL,
        account_name TEXT NOT NULL,
        bank_name TEXT NOT NULL DEFAULT 'Beyond Financials',
        target_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, account_number)
      );

      CREATE INDEX IF NOT EXISTS idx_beneficiaries_user
        ON beneficiaries (user_id, created_at DESC);
    `
  },
  {
    version: "0004",
    name: "savings_and_payment_rails",
    sql: `
      -- 19. Disciplined Savings Vaults (1:1 backed by SYS_SAVINGS_CUSTODY_NGN GL)
      CREATE TABLE IF NOT EXISTS savings_vaults (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'General',
        vault_type TEXT NOT NULL CHECK (vault_type IN ('FLEXIBLE', 'LOCKED')),
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED')),
        currency TEXT NOT NULL DEFAULT 'NGN',
        balance_kobo BIGINT NOT NULL DEFAULT 0 CHECK (balance_kobo >= 0),
        target_kobo BIGINT CHECK (target_kobo IS NULL OR target_kobo > 0),
        lock_until TIMESTAMPTZ,
        early_break_fee_bps INTEGER NOT NULL DEFAULT 0 CHECK (early_break_fee_bps >= 0 AND early_break_fee_bps <= 1000),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        closed_at TIMESTAMPTZ
      );

      CREATE INDEX IF NOT EXISTS idx_savings_vaults_user
        ON savings_vaults (user_id, status, created_at DESC);

      -- 20. External Bank Payout Settlement Queue (held in SYS_SUSPENSE_NGN until settled or refunded)
      CREATE TABLE IF NOT EXISTS payout_requests (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        wallet_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
        wallet_account_number TEXT NOT NULL,
        bank_code TEXT NOT NULL,
        bank_name TEXT NOT NULL,
        destination_account_number TEXT NOT NULL,
        destination_account_name TEXT NOT NULL,
        currency TEXT NOT NULL DEFAULT 'NGN',
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
        narration TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW', 'SETTLED', 'REJECTED')),
        hold_transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        settlement_transaction_id TEXT REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        external_reference TEXT,
        reviewed_by TEXT,
        reviewed_at TIMESTAMPTZ,
        rejection_reason TEXT,
        idempotency_key TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_payout_requests_user
        ON payout_requests (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_payout_requests_status
        ON payout_requests (status, created_at DESC);

      -- 21. Signed Payment Provider Webhook Events (Replay Protection & Audit)
      CREATE TABLE IF NOT EXISTS payment_webhook_events (
        id TEXT PRIMARY KEY,
        provider TEXT NOT NULL,
        provider_event_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('PROCESSED', 'IGNORED', 'FAILED')),
        ledger_transaction_id TEXT REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        amount_kobo BIGINT,
        error_message TEXT,
        payload_hash TEXT NOT NULL,
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        processed_at TIMESTAMPTZ,
        UNIQUE (provider, provider_event_id)
      );

      CREATE INDEX IF NOT EXISTS idx_payment_webhook_events_received
        ON payment_webhook_events (received_at DESC);
    `
  },
  {
    version: "0005",
    name: "credit_and_lending",
    sql: `
      -- 22. Transparent Credit & Structured Loan Facilities (1:1 backed by SYS_LOANS_RECEIVABLE_NGN)
      CREATE TABLE IF NOT EXISTS loans (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        wallet_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
        product_code TEXT NOT NULL CHECK (product_code IN ('PERSONAL_FLEX', 'SALARY_ADVANCE', 'SME_WORKING_CAPITAL')),
        status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('PENDING_REVIEW', 'ACTIVE', 'REPAID', 'REJECTED')),
        currency TEXT NOT NULL DEFAULT 'NGN',
        principal_kobo BIGINT NOT NULL CHECK (principal_kobo > 0),
        monthly_rate_bps INTEGER NOT NULL CHECK (monthly_rate_bps >= 0 AND monthly_rate_bps <= 2000),
        origination_fee_bps INTEGER NOT NULL CHECK (origination_fee_bps >= 0 AND origination_fee_bps <= 1000),
        origination_fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (origination_fee_kobo >= 0),
        net_disbursed_kobo BIGINT NOT NULL CHECK (net_disbursed_kobo > 0),
        tenor_months INTEGER NOT NULL CHECK (tenor_months >= 1 AND tenor_months <= 24),
        total_interest_kobo BIGINT NOT NULL DEFAULT 0 CHECK (total_interest_kobo >= 0),
        total_repayable_kobo BIGINT NOT NULL CHECK (total_repayable_kobo > 0),
        monthly_installment_kobo BIGINT NOT NULL CHECK (monthly_installment_kobo > 0),
        principal_paid_kobo BIGINT NOT NULL DEFAULT 0 CHECK (principal_paid_kobo >= 0),
        interest_paid_kobo BIGINT NOT NULL DEFAULT 0 CHECK (interest_paid_kobo >= 0),
        principal_outstanding_kobo BIGINT NOT NULL DEFAULT 0 CHECK (principal_outstanding_kobo >= 0),
        interest_outstanding_kobo BIGINT NOT NULL DEFAULT 0 CHECK (interest_outstanding_kobo >= 0),
        purpose TEXT NOT NULL,
        monthly_income_kobo BIGINT NOT NULL CHECK (monthly_income_kobo > 0),
        employment_status TEXT NOT NULL,
        kyc_tier_at_application TEXT NOT NULL,
        savings_balance_at_application_kobo BIGINT NOT NULL DEFAULT 0 CHECK (savings_balance_at_application_kobo >= 0),
        disbursement_transaction_id TEXT REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        reviewed_by TEXT,
        reviewed_at TIMESTAMPTZ,
        decision_notes TEXT,
        disbursed_at TIMESTAMPTZ,
        repaid_at TIMESTAMPTZ,
        next_due_date TIMESTAMPTZ,
        idempotency_key TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_loans_user
        ON loans (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_loans_status
        ON loans (status, created_at DESC);

      -- 23. Structured Loan Repayment Schedule Installments
      CREATE TABLE IF NOT EXISTS loan_installments (
        id TEXT PRIMARY KEY,
        loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
        installment_number INTEGER NOT NULL CHECK (installment_number >= 1),
        due_date TIMESTAMPTZ NOT NULL,
        principal_due_kobo BIGINT NOT NULL CHECK (principal_due_kobo >= 0),
        interest_due_kobo BIGINT NOT NULL CHECK (interest_due_kobo >= 0),
        total_due_kobo BIGINT NOT NULL CHECK (total_due_kobo > 0),
        principal_paid_kobo BIGINT NOT NULL DEFAULT 0 CHECK (principal_paid_kobo >= 0),
        interest_paid_kobo BIGINT NOT NULL DEFAULT 0 CHECK (interest_paid_kobo >= 0),
        status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'PARTIAL', 'PAID')),
        paid_at TIMESTAMPTZ,
        UNIQUE (loan_id, installment_number)
      );

      CREATE INDEX IF NOT EXISTS idx_loan_installments_loan
        ON loan_installments (loan_id, installment_number ASC);

      -- 24. Immutable Loan Repayment Ledger Links
      CREATE TABLE IF NOT EXISTS loan_repayment_events (
        id TEXT PRIMARY KEY,
        loan_id TEXT NOT NULL REFERENCES loans(id) ON DELETE RESTRICT,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        ledger_transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        principal_paid_kobo BIGINT NOT NULL CHECK (principal_paid_kobo >= 0),
        interest_paid_kobo BIGINT NOT NULL CHECK (interest_paid_kobo >= 0),
        idempotency_key TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_loan_repayment_events_loan
        ON loan_repayment_events (loan_id, created_at DESC);
    `
  },
  {
    version: "0006",
    name: "utility_bills_and_payments",
    sql: `
      -- 25. Utility Bill Payments (1:1 backed by SYS_BILL_SETTLEMENT_NGN + SYS_FEE_INCOME_NGN)
      CREATE TABLE IF NOT EXISTS bill_payments (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        wallet_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
        category TEXT NOT NULL CHECK (category IN ('AIRTIME', 'DATA', 'ELECTRICITY', 'CABLE_TV')),
        biller_code TEXT NOT NULL,
        biller_name TEXT NOT NULL,
        plan_code TEXT,
        plan_name TEXT,
        customer_identifier TEXT NOT NULL,
        customer_label TEXT,
        currency TEXT NOT NULL DEFAULT 'NGN',
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
        total_debit_kobo BIGINT NOT NULL CHECK (total_debit_kobo > 0),
        status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'REFUNDED')),
        fulfillment_token TEXT,
        units_description TEXT,
        ledger_transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        refund_transaction_id TEXT REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        refund_reason TEXT,
        refunded_by TEXT,
        refunded_at TIMESTAMPTZ,
        idempotency_key TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_bill_payments_user
        ON bill_payments (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_bill_payments_status
        ON bill_payments (status, created_at DESC);

      -- 26. Saved Customer Utility Billers
      CREATE TABLE IF NOT EXISTS saved_billers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL CHECK (category IN ('AIRTIME', 'DATA', 'ELECTRICITY', 'CABLE_TV')),
        biller_code TEXT NOT NULL,
        biller_name TEXT NOT NULL,
        customer_identifier TEXT NOT NULL,
        nickname TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, biller_code, customer_identifier)
      );

      CREATE INDEX IF NOT EXISTS idx_saved_billers_user
        ON saved_billers (user_id, created_at DESC);
    `
  },
  {
    version: "0007",
    name: "capital_markets_investments",
    sql: `
      -- 27. Capital Markets Investment Positions (1:1 principal backed by SYS_INVESTMENT_CUSTODY_NGN)
      CREATE TABLE IF NOT EXISTS investment_positions (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        wallet_account_id TEXT NOT NULL REFERENCES ledger_accounts(id) ON DELETE RESTRICT,
        instrument_code TEXT NOT NULL,
        instrument_name TEXT NOT NULL,
        asset_class TEXT NOT NULL CHECK (asset_class IN ('TREASURY_BILL', 'MONEY_MARKET', 'SOVEREIGN_BOND', 'COMMERCIAL_PAPER')),
        risk_rating TEXT NOT NULL CHECK (risk_rating IN ('LOW', 'LOW_MODERATE', 'MODERATE')),
        status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REDEEMED')),
        currency TEXT NOT NULL DEFAULT 'NGN',
        principal_kobo BIGINT NOT NULL CHECK (principal_kobo > 0),
        indicative_apy_bps INTEGER NOT NULL CHECK (indicative_apy_bps >= 0 AND indicative_apy_bps <= 5000),
        tenor_days INTEGER NOT NULL CHECK (tenor_days >= 0 AND tenor_days <= 3650),
        early_exit_fee_bps INTEGER NOT NULL DEFAULT 0 CHECK (early_exit_fee_bps >= 0 AND early_exit_fee_bps <= 1000),
        expected_maturity_yield_kobo BIGINT NOT NULL DEFAULT 0 CHECK (expected_maturity_yield_kobo >= 0),
        realized_yield_kobo BIGINT NOT NULL DEFAULT 0 CHECK (realized_yield_kobo >= 0),
        early_exit_fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (early_exit_fee_kobo >= 0),
        net_payout_kobo BIGINT CHECK (net_payout_kobo IS NULL OR net_payout_kobo >= 0),
        risk_disclosure_accepted_at TIMESTAMPTZ NOT NULL,
        subscription_transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        redemption_transaction_id TEXT REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        maturity_date TIMESTAMPTZ,
        redeemed_at TIMESTAMPTZ,
        idempotency_key TEXT UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_investment_positions_user
        ON investment_positions (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_investment_positions_status
        ON investment_positions (status, created_at DESC);

      -- 28. Immutable Capital Markets Position Lifecycle Events
      CREATE TABLE IF NOT EXISTS investment_events (
        id TEXT PRIMARY KEY,
        position_id TEXT NOT NULL REFERENCES investment_positions(id) ON DELETE RESTRICT,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        event_type TEXT NOT NULL CHECK (event_type IN ('SUBSCRIPTION', 'YIELD_DISTRIBUTION', 'REDEMPTION')),
        ledger_transaction_id TEXT NOT NULL REFERENCES ledger_transactions(id) ON DELETE RESTRICT,
        amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
        fee_kobo BIGINT NOT NULL DEFAULT 0 CHECK (fee_kobo >= 0),
        notes TEXT NOT NULL,
        created_by TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_investment_events_position
        ON investment_events (position_id, created_at DESC);
    `
  },
  {
    version: "0008",
    name: "notifications_and_statements",
    sql: `
      -- 29. Live In-App Customer Notifications & Email Receipt Tracking
      CREATE TABLE IF NOT EXISTS customer_notifications (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL CHECK (category IN ('WALLET', 'SAVINGS', 'LOANS', 'BILLS', 'INVESTMENTS', 'KYC', 'SECURITY', 'SYSTEM')),
        severity TEXT NOT NULL DEFAULT 'INFO' CHECK (severity IN ('INFO', 'SUCCESS', 'WARNING', 'ALERT')),
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        action_url TEXT,
        reference TEXT,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        read_at TIMESTAMPTZ,
        email_status TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_customer_notifications_user_created
        ON customer_notifications (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_customer_notifications_user_unread
        ON customer_notifications (user_id, is_read, created_at DESC);

      -- 30. Customer Notification & Email Receipt Preferences
      CREATE TABLE IF NOT EXISTS customer_notification_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        email_wallet_alerts BOOLEAN NOT NULL DEFAULT TRUE,
        email_loan_alerts BOOLEAN NOT NULL DEFAULT TRUE,
        email_bill_receipts BOOLEAN NOT NULL DEFAULT TRUE,
        email_investment_alerts BOOLEAN NOT NULL DEFAULT TRUE,
        email_kyc_security_alerts BOOLEAN NOT NULL DEFAULT TRUE,
        in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `
  },
  {
    version: "0009",
    name: "wealth_multicurrency_foundation",
    sql: `
      -- 31. Customer Investor Suitability & Risk Assessment Profiles
      CREATE TABLE IF NOT EXISTS wealth_investor_profiles (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        risk_tolerance TEXT NOT NULL,
        investment_horizon TEXT NOT NULL,
        annual_income_band TEXT NOT NULL,
        source_of_wealth TEXT NOT NULL,
        experience_level TEXT NOT NULL,
        pep_declaration BOOLEAN NOT NULL DEFAULT FALSE,
        sanctions_attested BOOLEAN NOT NULL DEFAULT FALSE,
        suitability_score INTEGER NOT NULL DEFAULT 0,
        risk_profile_label TEXT NOT NULL,
        assessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- 32. Compliance-Gated Future Wealth & Digital Assets Program Enrollments
      CREATE TABLE IF NOT EXISTS wealth_program_enrollments (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        program_code TEXT NOT NULL,
        status TEXT NOT NULL,
        kyc_tier_at_submission TEXT NOT NULL,
        intended_monthly_volume_band TEXT NOT NULL,
        funding_currency_preference TEXT NOT NULL DEFAULT 'NGN',
        objectives TEXT NOT NULL,
        disclosure_version TEXT NOT NULL,
        risk_disclosure_accepted_at TIMESTAMPTZ NOT NULL,
        reviewed_by TEXT,
        reviewed_at TIMESTAMPTZ,
        review_notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, program_code)
      );

      CREATE INDEX IF NOT EXISTS idx_wealth_enrollments_status
        ON wealth_program_enrollments (status, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_wealth_enrollments_user
        ON wealth_program_enrollments (user_id, updated_at DESC);

      -- 33. Customer Curated Multi-Currency & Digital Assets Watchlist
      CREATE TABLE IF NOT EXISTS wealth_watchlist_items (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        instrument_code TEXT NOT NULL,
        note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, instrument_code)
      );

      -- 34. Immutable Wealth & Digital Assets Compliance Audit Log
      CREATE TABLE IF NOT EXISTS wealth_compliance_audit_logs (
        id TEXT PRIMARY KEY,
        enrollment_id TEXT NOT NULL REFERENCES wealth_program_enrollments(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        previous_status TEXT,
        next_status TEXT NOT NULL,
        notes TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_wealth_audit_enrollment
        ON wealth_compliance_audit_logs (enrollment_id, created_at DESC);
    `
  },
  {
    version: "0010",
    name: "webauthn_biometrics",
    sql: `
      -- 35. WebAuthn Biometric & Passkey Credentials (FIDO2 / W3C WebAuthn)
      CREATE TABLE IF NOT EXISTS webauthn_credentials (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        credential_id TEXT NOT NULL UNIQUE,
        public_key TEXT NOT NULL,
        counter BIGINT NOT NULL DEFAULT 0 CHECK (counter >= 0),
        device_name TEXT NOT NULL,
        authenticator_attachment TEXT NOT NULL DEFAULT 'platform',
        credential_device_type TEXT NOT NULL DEFAULT 'singleDevice',
        credential_backed_up BOOLEAN NOT NULL DEFAULT FALSE,
        transports JSONB NOT NULL DEFAULT '[]'::jsonb,
        aaguid TEXT,
        last_used_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_user
        ON webauthn_credentials (user_id, created_at DESC);

      -- 36. Single-Use, Time-Bounded WebAuthn Cryptographic Challenges
      CREATE TABLE IF NOT EXISTS webauthn_challenges (
        id TEXT PRIMARY KEY,
        user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('REGISTRATION', 'AUTHENTICATION')),
        challenge TEXT NOT NULL,
        rp_id TEXT NOT NULL,
        expected_origin TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires
        ON webauthn_challenges (expires_at ASC);
    `
  },
  {
    version: "0011",
    name: "distributed_rate_limits",
    sql: `
      -- 37. Distributed Rate Limiting Buckets (Atomic PostgreSQL Fixed-Window Counters)
      CREATE TABLE IF NOT EXISTS rate_limit_buckets (
        bucket_key TEXT PRIMARY KEY,
        scope TEXT NOT NULL,
        hit_count INTEGER NOT NULL CHECK (hit_count >= 1),
        reset_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_reset_at
        ON rate_limit_buckets (reset_at ASC);
      CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_scope_reset
        ON rate_limit_buckets (scope, reset_at ASC);
    `
  },
  {
    version: "0012",
    name: "hashed_cookie_sessions",
    sql: `
      -- 38. Hashed Session Tokens, Transport Binding, CSRF Tokens & Absolute Expiry
      ALTER TABLE user_sessions
        ADD COLUMN IF NOT EXISTS token_hash TEXT,
        ADD COLUMN IF NOT EXISTS csrf_token TEXT,
        ADD COLUMN IF NOT EXISTS auth_transport TEXT NOT NULL DEFAULT 'bearer',
        ADD COLUMN IF NOT EXISTS absolute_expires_at TIMESTAMPTZ;

      -- Backfill absolute_expires_at for pre-existing rows (non-destructive)
      UPDATE user_sessions
         SET absolute_expires_at = expires_at
       WHERE absolute_expires_at IS NULL;

      -- Revoke legacy pre-0012 raw-token sessions so zero unhashed sessions remain active
      UPDATE user_sessions
         SET is_revoked = TRUE
       WHERE token_hash IS NULL
         AND is_revoked = FALSE;

      CREATE UNIQUE INDEX IF NOT EXISTS idx_user_sessions_token_hash
        ON user_sessions (token_hash)
        WHERE token_hash IS NOT NULL;

      CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_cleanup
        ON user_sessions (expires_at ASC);
    `
  },
  {
    version: "0013",
    name: "staff_access_management",
    sql: `
      -- 39. Staff vs Customer Account Separation & Staff Lifecycle Audit Columns
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS account_type TEXT NOT NULL DEFAULT 'CUSTOMER'
          CHECK (account_type IN ('CUSTOMER', 'STAFF')),
        ADD COLUMN IF NOT EXISTS invited_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS suspended_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
        ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS deactivated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS deactivation_reason TEXT;

      -- Idempotent backfill: classify existing staff-role accounts as STAFF without
      -- modifying any user's role assignments, permissions, or financial records, and
      -- without elevating CUSTOMER, MERCHANT, or AGENT accounts.
      UPDATE users
         SET account_type = 'STAFF'
       WHERE account_type = 'CUSTOMER'
         AND roles && ARRAY['SUPPORT', 'COMPLIANCE', 'FINANCE', 'ADMIN', 'SUPER_ADMIN']::TEXT[];

      CREATE INDEX IF NOT EXISTS idx_users_staff_status
        ON users (account_type, status)
        WHERE account_type = 'STAFF';

      -- 40. Hashed Single-Use Staff Invitations (P0-F Staff Onboarding Schema)
      CREATE TABLE IF NOT EXISTS staff_invitations (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        phone TEXT,
        assigned_roles TEXT[] NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'PENDING'
          CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
        invited_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        accepted_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        accepted_at TIMESTAMPTZ,
        revoked_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        revoked_at TIMESTAMPTZ,
        reason TEXT,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT chk_staff_invitations_roles_nonempty
          CHECK (cardinality(assigned_roles) >= 1),
        CONSTRAINT chk_staff_invitations_roles_staff_only
          CHECK (
            assigned_roles <@ ARRAY['SUPPORT', 'COMPLIANCE', 'FINANCE', 'ADMIN', 'SUPER_ADMIN']::TEXT[]
          )
      );

      CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_invitations_pending_email
        ON staff_invitations (LOWER(email))
        WHERE status = 'PENDING';

      CREATE INDEX IF NOT EXISTS idx_staff_invitations_status_expires
        ON staff_invitations (status, expires_at ASC);

      CREATE INDEX IF NOT EXISTS idx_staff_invitations_invited_by
        ON staff_invitations (invited_by, created_at DESC);

      -- 41. Session-Bound Step-Up Reauthentication Timestamp
      ALTER TABLE user_sessions
        ADD COLUMN IF NOT EXISTS last_reauth_at TIMESTAMPTZ;
    `
  }
];
var MIGRATION_ADVISORY_LOCK_ID = 88240101;
async function runMigrationsWithClient(client) {
  const applied = [];
  const alreadyApplied = [];
  await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_ADVISORY_LOCK_ID]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    const existingRows = await client.query(
      "SELECT version FROM schema_migrations ORDER BY version ASC"
    );
    const appliedSet = new Set(existingRows.rows.map((r) => r.version));
    for (const migration of MIGRATIONS) {
      if (appliedSet.has(migration.version)) {
        alreadyApplied.push(`${migration.version}_${migration.name}`);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(migration.sql);
        await client.query(
          "INSERT INTO schema_migrations (version, name) VALUES ($1, $2)",
          [migration.version, migration.name]
        );
        await client.query("COMMIT");
        applied.push(`${migration.version}_${migration.name}`);
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
    return { applied, alreadyApplied };
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [MIGRATION_ADVISORY_LOCK_ID]).catch(() => {
    });
  }
}
function buildSslConfig(connectionString) {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslMode === "disable") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    const isLocal = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
    if (!isLocal || sslMode === "require" || sslMode === "verify-full" || sslMode === "verify-ca") {
      return { rejectUnauthorized: true };
    }
    return void 0;
  } catch {
    return { rejectUnauthorized: true };
  }
}
async function runMigrations() {
  const connectionString = (process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL_UNPOOLED or DATABASE_URL must be configured to run migrations.");
  }
  const migrationPool = new import_pg.Pool({
    connectionString,
    ssl: buildSslConfig(connectionString),
    max: 1,
    connectionTimeoutMillis: 15e3,
    idleTimeoutMillis: 5e3
  });
  try {
    const client = await migrationPool.connect();
    try {
      return await runMigrationsWithClient(client);
    } finally {
      client.release();
    }
  } finally {
    await migrationPool.end();
  }
}

// server/db/pool.ts
var pool = null;
var schemaReadyPromise = null;
function resolveRuntimeDatabaseUrl() {
  return (process.env.DATABASE_URL || process.env.POSTGRES_URL || "").trim();
}
function isDatabaseConfigured() {
  if (process.env.NODE_ENV === "test" && process.env.TEST_USE_DATABASE !== "true") {
    return false;
  }
  return resolveRuntimeDatabaseUrl().length > 0;
}
function getPool() {
  if (pool) return pool;
  const connectionString = resolveRuntimeDatabaseUrl();
  if (!connectionString) {
    throw new Error("PostgreSQL DATABASE_URL is not configured.");
  }
  pool = new import_pg2.Pool({
    connectionString,
    ssl: buildSslConfig(connectionString),
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 3e4,
    connectionTimeoutMillis: 1e4,
    allowExitOnIdle: Boolean(process.env.VERCEL)
  });
  pool.on("error", () => {
    console.error("[DB] Unexpected idle PostgreSQL client error.");
  });
  return pool;
}
async function ensureSchemaReady() {
  if (!isDatabaseConfigured()) return;
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const hasUnpooled = Boolean(
        (process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || "").trim()
      );
      if (hasUnpooled) {
        await runMigrations();
      } else {
        const client = await getPool().connect();
        try {
          await runMigrationsWithClient(client);
        } finally {
          client.release();
        }
      }
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}
async function query(text, params = []) {
  await ensureSchemaReady();
  return getPool().query(text, params);
}
var VALID_ISOLATIONS = /* @__PURE__ */ new Set([
  "READ COMMITTED",
  "REPEATABLE READ",
  "SERIALIZABLE"
]);
async function withTransaction(fn, options) {
  await ensureSchemaReady();
  const client = await getPool().connect();
  try {
    const isolation = options?.isolationLevel;
    if (isolation && VALID_ISOLATIONS.has(isolation)) {
      await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
    } else {
      await client.query("BEGIN");
    }
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {
    });
    throw err;
  } finally {
    client.release();
  }
}
async function checkDatabaseHealth() {
  if (!isDatabaseConfigured()) {
    return {
      configured: false,
      mode: "memory",
      connected: true
    };
  }
  const startedAt = Date.now();
  try {
    await ensureSchemaReady();
    await getPool().query("SELECT 1");
    return {
      configured: true,
      mode: "postgresql",
      connected: true,
      latencyMs: Date.now() - startedAt
    };
  } catch {
    return {
      configured: true,
      mode: "postgresql",
      connected: false,
      latencyMs: Date.now() - startedAt
    };
  }
}

// server/services/cryptoService.ts
var import_crypto = __toESM(require("crypto"), 1);
var CryptoService = class {
  static {
    this.SCRYPT_KEY_LENGTH = 64;
  }
  static {
    this.SALT_LENGTH = 16;
  }
  /**
   * Hashes a plaintext password using scrypt with a unique random salt.
   * Stored format: "scrypt:salt_hex:derived_key_hex"
   */
  static hashPassword(password) {
    if (!password || typeof password !== "string") {
      throw new Error("Password must be a non-empty string");
    }
    const salt = import_crypto.default.randomBytes(this.SALT_LENGTH).toString("hex");
    const derivedKey = import_crypto.default.scryptSync(password, salt, this.SCRYPT_KEY_LENGTH);
    return `scrypt:${salt}:${derivedKey.toString("hex")}`;
  }
  /**
   * Constant-time verification of a plaintext password against a stored scrypt hash.
   */
  static verifyPassword(password, storedHash) {
    if (!password || !storedHash) return false;
    try {
      const parts = storedHash.split(":");
      if (parts.length !== 3 || parts[0] !== "scrypt") {
        return false;
      }
      const salt = parts[1];
      const originalKeyHex = parts[2];
      const originalKey = Buffer.from(originalKeyHex, "hex");
      const derivedKey = import_crypto.default.scryptSync(password, salt, this.SCRYPT_KEY_LENGTH);
      if (originalKey.length !== derivedKey.length) {
        return false;
      }
      return import_crypto.default.timingSafeEqual(originalKey, derivedKey);
    } catch {
      return false;
    }
  }
  /**
   * Validates password strength according to Beyond Financials Security Policy:
   * - Minimum 8 characters (12+ recommended)
   * - At least 1 uppercase letter
   * - At least 1 lowercase letter
   * - At least 1 number
   * - At least 1 special character
   */
  static validatePasswordStrength(password) {
    const errors = [];
    let score = 0;
    if (!password || typeof password !== "string") {
      return { isValid: false, score: 0, errors: ["Password is required"] };
    }
    if (password.length < 8) {
      errors.push("Password must be at least 8 characters long");
    } else {
      score += 1;
      if (password.length >= 12) score += 1;
    }
    if (!/[A-Z]/.test(password)) {
      errors.push("Password must contain at least one uppercase letter (A-Z)");
    }
    if (!/[a-z]/.test(password)) {
      errors.push("Password must contain at least one lowercase letter (a-z)");
    }
    if (!/[0-9]/.test(password)) {
      errors.push("Password must contain at least one numerical digit (0-9)");
    } else {
      score += 1;
    }
    if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(password)) {
      errors.push("Password must contain at least one special character (!@#$%^&*...)");
    } else {
      score += 1;
    }
    return {
      isValid: errors.length === 0,
      score: Math.min(score, 4),
      errors
    };
  }
  /**
   * Generates a cryptographically secure random identifier.
   */
  static generateId(prefix = "id", byteLength = 16) {
    const randomHex = import_crypto.default.randomBytes(byteLength).toString("hex");
    return `${prefix}_${randomHex}`;
  }
  /**
   * Generates a secure random session token.
   */
  static generateSessionToken() {
    return this.generateId("sess", 24);
  }
  /**
   * Generates a secure random password reset or verification token.
   */
  static generateToken(prefix = "tok") {
    return this.generateId(prefix, 32);
  }
  /**
   * SHA-256 hex digest for reset, verification, and unsubscribe tokens.
   * Only the raw token is emailed. Stores and logs keep this hash.
   */
  static hashToken(token) {
    return import_crypto.default.createHash("sha256").update(token).digest("hex");
  }
  /**
   * Normalizes email address (lowercase, trim).
   */
  static normalizeEmail(email) {
    if (!email || typeof email !== "string") return "";
    return email.trim().toLowerCase();
  }
  /**
   * Validates email format.
   */
  static isValidEmail(email) {
    if (!email || typeof email !== "string") return false;
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email.trim());
  }
  /**
   * Normalizes international phone number.
   * Ensures standard prefix format without punctuation.
   */
  static normalizePhone(phone, defaultCountryCode = "+234") {
    if (!phone || typeof phone !== "string") return "";
    let cleaned = phone.replace(/[\s\-().]/g, "");
    if (cleaned.startsWith("0") && defaultCountryCode === "+234") {
      cleaned = "+234" + cleaned.substring(1);
    } else if (!cleaned.startsWith("+")) {
      cleaned = defaultCountryCode + cleaned;
    }
    return cleaned;
  }
  /**
   * Validates international phone format.
   */
  static isValidPhone(phone) {
    if (!phone || typeof phone !== "string") return false;
    const cleaned = phone.replace(/[\s\-().]/g, "");
    const phoneRegex = /^\+?[1-9]\d{7,14}$/;
    return phoneRegex.test(cleaned);
  }
  /**
   * Anonymizes IP address for privacy-safe security event recording.
   */
  static anonymizeIp(ip) {
    if (!ip) return "0.0.0.0";
    if (ip.includes(":")) {
      const parts2 = ip.split(":");
      return parts2.slice(0, 3).join(":") + "::xxxx";
    }
    const parts = ip.split(".");
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
    }
    return "xxx.xxx.xxx.xxx";
  }
  static {
    this.AES_256_KEY_BYTES = 32;
  }
  static {
    this.AES_256_GCM_IV_BYTES = 12;
  }
  static {
    this.AES_256_GCM_AUTH_TAG_BYTES = 16;
  }
  static {
    this.MIN_IP_SALT_BYTES = 32;
  }
  static {
    this.MIN_UNIQUE_SECRET_BYTES = 12;
  }
  static {
    // Lazily initialized ONLY in explicit local development/test runtimes.
    // Never allocated or used in production or unspecified environments.
    this.devFallbackIpSalt = null;
  }
  static {
    this.devFallbackKycKey = null;
  }
  static isDevOrTestRuntime() {
    if ((process.env.VERCEL_ENV || "").trim().toLowerCase() === "production") {
      return false;
    }
    const env = (process.env.NODE_ENV || "").trim();
    return env === "development" || env === "test";
  }
  static getDevFallbackIpSalt() {
    if (!this.isDevOrTestRuntime()) {
      throw new Error("Development IP_HASH_SALT fallback is forbidden outside development/test.");
    }
    if (!this.devFallbackIpSalt) {
      this.devFallbackIpSalt = import_crypto.default.randomBytes(this.MIN_IP_SALT_BYTES);
    }
    return this.devFallbackIpSalt;
  }
  static getDevFallbackKycKey() {
    if (!this.isDevOrTestRuntime()) {
      throw new Error("Development KYC_ENCRYPTION_KEY fallback is forbidden outside development/test.");
    }
    if (!this.devFallbackKycKey) {
      this.devFallbackKycKey = import_crypto.default.randomBytes(this.AES_256_KEY_BYTES);
    }
    return this.devFallbackKycKey;
  }
  static hasSufficientKeyEntropy(buf) {
    if (buf.every((byte) => byte === 0)) {
      return false;
    }
    return new Set(buf).size >= this.MIN_UNIQUE_SECRET_BYTES;
  }
  /**
   * Decodes and validates a strict 32-byte (256-bit) AES-256-GCM key from an
   * environment variable. Accepts:
   * - 64 hexadecimal characters (exact 32 bytes)
   * - 44-character canonical standard Base64 ending in '=' (exact 32 bytes)
   * - 43-character canonical unpadded Base64URL (exact 32 bytes)
   *
   * Never silently truncates, pads, derives via hashing, or echoes secret values.
   */
  static parseKycEncryptionKey(raw) {
    const trimmed = typeof raw === "string" ? raw.trim() : "";
    let decoded = null;
    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      decoded = Buffer.from(trimmed, "hex");
    } else if (/^[A-Za-z0-9+/]{43}=$/.test(trimmed)) {
      const candidate = Buffer.from(trimmed, "base64");
      if (candidate.length === this.AES_256_KEY_BYTES && candidate.toString("base64") === trimmed) {
        decoded = candidate;
      }
    } else if (/^[A-Za-z0-9_-]{43}$/.test(trimmed)) {
      const candidate = Buffer.from(trimmed, "base64url");
      if (candidate.length === this.AES_256_KEY_BYTES && candidate.toString("base64url") === trimmed) {
        decoded = candidate;
      }
    }
    if (!decoded || decoded.length !== this.AES_256_KEY_BYTES) {
      throw new Error(
        "Invalid cryptographic configuration: KYC_ENCRYPTION_KEY must decode to exactly 32 bytes (256 bits) for AES-256-GCM using 64 hexadecimal characters, canonical 44-character Base64, or canonical 43-character Base64URL."
      );
    }
    if (!this.hasSufficientKeyEntropy(decoded)) {
      throw new Error(
        "Invalid cryptographic configuration: KYC_ENCRYPTION_KEY failed key strength validation (all-zero or low-entropy key material is not permitted). Provide a cryptographically random 32-byte key."
      );
    }
    return decoded;
  }
  /**
   * Decodes and validates IP_HASH_SALT for HMAC-SHA256 IP hashing.
   * Requires at least 32 decoded bytes (256 bits) encoded as:
   * - Even-length hexadecimal (64+ hex characters)
   * - Canonical standard Base64 (decodes to >= 32 bytes)
   * - Canonical unpadded Base64URL (decodes to >= 32 bytes)
   */
  static parseIpHashSalt(raw) {
    const trimmed = typeof raw === "string" ? raw.trim() : "";
    let decoded = null;
    if (/^[0-9a-fA-F]+$/.test(trimmed)) {
      if (trimmed.length % 2 === 0) {
        const candidate = Buffer.from(trimmed, "hex");
        if (candidate.length >= this.MIN_IP_SALT_BYTES) {
          decoded = candidate;
        }
      }
    } else if (/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && trimmed.length % 4 === 0) {
      const candidate = Buffer.from(trimmed, "base64");
      if (candidate.length >= this.MIN_IP_SALT_BYTES && candidate.toString("base64") === trimmed) {
        decoded = candidate;
      }
    } else if (/^[A-Za-z0-9_-]+$/.test(trimmed)) {
      const candidate = Buffer.from(trimmed, "base64url");
      if (candidate.length >= this.MIN_IP_SALT_BYTES && candidate.toString("base64url") === trimmed) {
        decoded = candidate;
      }
    }
    if (!decoded || decoded.length < this.MIN_IP_SALT_BYTES) {
      throw new Error(
        "Invalid cryptographic configuration: IP_HASH_SALT must decode to at least 32 bytes (256 bits) using hexadecimal (64+ even hex characters), canonical Base64, or canonical Base64URL."
      );
    }
    if (!this.hasSufficientKeyEntropy(decoded)) {
      throw new Error(
        "Invalid cryptographic configuration: IP_HASH_SALT failed strength validation (all-zero or low-entropy salt material is not permitted). Provide a cryptographically random 32-byte salt."
      );
    }
    return decoded;
  }
  static areSecretBuffersEqual(a, b) {
    if (a.length !== b.length) {
      return false;
    }
    return import_crypto.default.timingSafeEqual(a, b);
  }
  static assertDistinctProductionSecrets(kycKey, ipHashSalt) {
    if (this.isDevOrTestRuntime()) {
      return;
    }
    if (this.areSecretBuffersEqual(kycKey, ipHashSalt)) {
      throw new Error(
        "Invalid cryptographic configuration: KYC_ENCRYPTION_KEY and IP_HASH_SALT must be independently generated and must not decode to identical secret material in production."
      );
    }
  }
  /**
   * Resolves the HMAC-SHA256 IP hashing salt.
   * Fails closed outside development/test when unset, and always validates format when set.
   */
  static resolveIpHashSalt(checkPeerDistinctness = true) {
    const raw = process.env.IP_HASH_SALT?.trim();
    if (!raw) {
      if (this.isDevOrTestRuntime()) {
        return this.getDevFallbackIpSalt();
      }
      throw new Error(
        "Refusing to run without IP_HASH_SALT in production. Configure a stable >= 32-byte (256-bit) salt encoded as 64+ hex characters, canonical Base64, or canonical Base64URL."
      );
    }
    const salt = this.parseIpHashSalt(raw);
    if (checkPeerDistinctness && !this.isDevOrTestRuntime()) {
      const rawKycKey = process.env.KYC_ENCRYPTION_KEY?.trim();
      if (rawKycKey) {
        let parsedKycKey = null;
        try {
          parsedKycKey = this.parseKycEncryptionKey(rawKycKey);
        } catch {
          parsedKycKey = null;
        }
        if (parsedKycKey) {
          this.assertDistinctProductionSecrets(parsedKycKey, salt);
        }
      }
    }
    return salt;
  }
  /**
   * Resolves the exact 32-byte AES-256-GCM key from KYC_ENCRYPTION_KEY.
   * Fails closed outside development/test when unset, and always validates format when set.
   */
  static resolveKycKey(checkPeerDistinctness = true) {
    const raw = process.env.KYC_ENCRYPTION_KEY?.trim();
    if (!raw) {
      if (this.isDevOrTestRuntime()) {
        return this.getDevFallbackKycKey();
      }
      throw new Error(
        "Refusing to run without KYC_ENCRYPTION_KEY in production. Configure a stable 32-byte (256-bit) AES-256-GCM key encoded as 64 hex characters, canonical 44-character Base64, or canonical 43-character Base64URL."
      );
    }
    const key = this.parseKycEncryptionKey(raw);
    if (checkPeerDistinctness && !this.isDevOrTestRuntime()) {
      const rawSalt = process.env.IP_HASH_SALT?.trim();
      if (rawSalt) {
        let parsedSalt = null;
        try {
          parsedSalt = this.parseIpHashSalt(rawSalt);
        } catch {
          parsedSalt = null;
        }
        if (parsedSalt) {
          this.assertDistinctProductionSecrets(key, parsedSalt);
        }
      }
    }
    return key;
  }
  /**
   * Startup safeguard executed by both the Node server and Vercel serverless handler.
   * - In production (or any non-dev/test mode): requires valid, distinct KYC_ENCRYPTION_KEY and IP_HASH_SALT.
   * - In development/test: allows unset secrets (process-local fallback), but rejects malformed configured values.
   */
  static assertCryptoConfiguration() {
    const kycKey = this.resolveKycKey(false);
    const ipHashSalt = this.resolveIpHashSalt(false);
    this.assertDistinctProductionSecrets(kycKey, ipHashSalt);
  }
  /**
   * Produces a privacy-preserving, non-reversible keyed HMAC-SHA256 digest of a client IP.
   */
  static hashIp(ip) {
    if (!ip || typeof ip !== "string") return void 0;
    const trimmed = ip.trim();
    if (!trimmed) return void 0;
    const salt = this.resolveIpHashSalt();
    return import_crypto.default.createHmac("sha256", salt).update(trimmed).digest("hex").slice(0, 16);
  }
  /**
   * Produces a domain-separated, non-reversible keyed HMAC-SHA256 digest for rate-limit
   * identifiers (e.g., `email`, `ip`, or future subject types) using `IP_HASH_SALT`.
   *
   * Defaults to 32 hex characters (128 bits) for new subject domains; callers preserving
   * existing active bucket keys may pass an explicit compatible length (clamped to 16..64).
   */
  static hashRateLimitSubject(domain, value, hexLength = 32) {
    if (!domain || typeof domain !== "string") return void 0;
    if (!value || typeof value !== "string") return void 0;
    const normalizedDomain = domain.trim().toLowerCase();
    const trimmedValue = value.trim();
    if (!normalizedDomain || !trimmedValue) return void 0;
    const clampedLength = Math.max(16, Math.min(64, Math.floor(hexLength)));
    const salt = this.resolveIpHashSalt();
    return import_crypto.default.createHmac("sha256", salt).update(`${normalizedDomain}:${trimmedValue}`).digest("hex").slice(0, clampedLength);
  }
  /**
   * Encrypts sensitive KYC fields or document payloads using AES-256-GCM.
   * Format: "enc:v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>"
   */
  static encryptField(plaintext) {
    const key = this.resolveKycKey();
    const iv = import_crypto.default.randomBytes(this.AES_256_GCM_IV_BYTES);
    const cipher = import_crypto.default.createCipheriv("aes-256-gcm", key, iv, {
      authTagLength: this.AES_256_GCM_AUTH_TAG_BYTES
    });
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `enc:v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
  }
  /**
   * Decrypts an AES-256-GCM field produced by encryptField.
   * Strictly enforces 12-byte IV, 16-byte authentication tag, and authTagLength: 16.
   */
  static decryptField(payload) {
    if (typeof payload !== "string") {
      throw new Error("Malformed encrypted payload.");
    }
    const parts = payload.split(":");
    if (parts.length !== 5 || parts[0] !== "enc" || parts[1] !== "v1") {
      throw new Error("Malformed encrypted payload.");
    }
    const ivHex = parts[2];
    const authTagHex = parts[3];
    const ciphertextHex = parts[4];
    if (!/^[0-9a-fA-F]{24}$/.test(ivHex) || !/^[0-9a-fA-F]{32}$/.test(authTagHex) || ciphertextHex.length > 0 && !/^(?:[0-9a-fA-F]{2})+$/.test(ciphertextHex)) {
      throw new Error("Malformed encrypted payload.");
    }
    const key = this.resolveKycKey();
    const iv = Buffer.from(ivHex, "hex");
    const authTag = Buffer.from(authTagHex, "hex");
    const ciphertext = Buffer.from(ciphertextHex, "hex");
    if (iv.length !== this.AES_256_GCM_IV_BYTES || authTag.length !== this.AES_256_GCM_AUTH_TAG_BYTES) {
      throw new Error("Malformed encrypted payload.");
    }
    const decipher = import_crypto.default.createDecipheriv("aes-256-gcm", key, iv, {
      authTagLength: this.AES_256_GCM_AUTH_TAG_BYTES
    });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  }
  /**
   * Keyed HMAC-SHA256 blind index for BVN/NIN deduplication without storing plaintext.
   */
  static hashIdentityNumber(kind, value) {
    const normalized = value.replace(/\D/g, "");
    const key = this.resolveKycKey();
    return import_crypto.default.createHmac("sha256", key).update(`${kind}:${normalized}`).digest("hex");
  }
  /**
   * Masks a sensitive identifier leaving only the last 4 digits.
   */
  static maskIdentityNumber(value) {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 4) return "****";
    return `${"*".repeat(digits.length - 4)}${digits.slice(-4)}`;
  }
  /**
   * Computes a SHA-256 hex checksum of raw binary data (e.g., uploaded KYC documents).
   */
  static sha256Buffer(data) {
    return import_crypto.default.createHash("sha256").update(data).digest("hex");
  }
};

// server/email/config.ts
var EMAIL_ADDRESS = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
function isLocalHostname(hostname) {
  const host = hostname.toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host.endsWith(".localhost");
}
function isPrivateOrReservedHost(hostname) {
  const host = hostname.toLowerCase();
  if (isLocalHostname(host) || host === "0.0.0.0" || host.endsWith(".local")) return true;
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a === 10 || a === 127 || a === 0 || a >= 224) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}
function resolveConfiguredOrigin() {
  const raw = (process.env.APP_BASE_URL || process.env.APP_URL || "").trim();
  if (!raw) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const hostname = url.hostname.toLowerCase();
  if (!hostname || hostname.includes(" ")) return null;
  if (isLocalHostname(hostname)) {
    return { origin: url.origin, kind: "local" };
  }
  if (url.protocol !== "https:" || isPrivateOrReservedHost(hostname)) return null;
  return { origin: url.origin, kind: "public" };
}
function getAppBaseUrl() {
  return resolveConfiguredOrigin()?.origin || "";
}
function nodeEnvName() {
  return (process.env.NODE_ENV || "").trim();
}
function allowsDevTokenDisclosure() {
  const nodeEnv = nodeEnvName();
  if (nodeEnv !== "development" && nodeEnv !== "test") return false;
  return resolveConfiguredOrigin()?.kind === "local";
}
function assertProcessMode() {
  const nodeEnv = nodeEnvName();
  const vercelEnv = (process.env.VERCEL_ENV || "").trim().toLowerCase();
  if (vercelEnv === "production" && nodeEnv !== "production") {
    throw new Error(
      "Refusing to start in Vercel production with a non-production NODE_ENV. Set NODE_ENV=production."
    );
  }
  if (nodeEnv === "production") {
    const origin = resolveConfiguredOrigin();
    if (!origin || origin.kind !== "public") {
      throw new Error(
        "Refusing to start in production without a public HTTPS APP_BASE_URL or APP_URL. Localhost and non-HTTPS origins are rejected."
      );
    }
    CryptoService.assertCryptoConfiguration();
    return;
  }
  if (nodeEnv !== "development" && nodeEnv !== "test") {
    throw new Error(
      "Refusing to start with an unspecified NODE_ENV. Set NODE_ENV to production, development, or test. Unspecified mode is not treated as development."
    );
  }
  CryptoService.assertCryptoConfiguration();
}
function isSafeEmailAddress(value) {
  if (!value || value.length > 254) return false;
  if (/[\r\n\0]/.test(value)) return false;
  return EMAIL_ADDRESS.test(value.trim());
}
function isSafeFromAddress(value) {
  const trimmed = value.trim();
  if (!trimmed || /[\r\n\0]/.test(trimmed)) return false;
  const wrapped = trimmed.match(/^([^<>]{1,80})<([^<>]+)>$/);
  if (wrapped) {
    return isSafeEmailAddress(wrapped[2].trim());
  }
  return isSafeEmailAddress(trimmed);
}
function getEmailFrom() {
  return (process.env.EMAIL_FROM || "").trim();
}
function getEmailReplyTo() {
  return (process.env.EMAIL_REPLY_TO || "").trim();
}
function getContactInbox() {
  return (process.env.EMAIL_CONTACT_INBOX || "").trim();
}
function getLeadsInbox() {
  return (process.env.EMAIL_LEADS_INBOX || "").trim();
}
function isPublicHttpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host.endsWith(".local")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
function getEmailLogoUrl() {
  const explicit = (process.env.EMAIL_LOGO_URL || "").trim();
  if (explicit) {
    return isPublicHttpsUrl(explicit) ? explicit : null;
  }
  const base = getAppBaseUrl();
  if (!base || !isPublicHttpsUrl(base)) return null;
  try {
    const url = new URL("/logo.png", `${base}/`);
    return isPublicHttpsUrl(url.toString()) ? url.toString() : null;
  } catch {
    return null;
  }
}
function safeAppUrl(pathnameAndQuery) {
  if (!pathnameAndQuery.startsWith("/") || pathnameAndQuery.startsWith("//")) return null;
  if (/[\\\0\r\n]/.test(pathnameAndQuery)) return null;
  const configured = resolveConfiguredOrigin();
  if (!configured) return null;
  const nodeEnv = nodeEnvName();
  if (configured.kind === "local" && nodeEnv !== "development" && nodeEnv !== "test") return null;
  if (nodeEnv === "production" && configured.kind !== "public") return null;
  try {
    const url = new URL(pathnameAndQuery, `${configured.origin}/`);
    if (url.origin !== configured.origin) return null;
    if (url.username || url.password) return null;
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}
function resolveEmailRuntime() {
  const nodeEnv = nodeEnvName();
  const mode = (process.env.EMAIL_DELIVERY_MODE || "").trim().toLowerCase();
  const hasCredentials = Boolean(process.env.RESEND_API_KEY?.trim() && isSafeFromAddress(getEmailFrom()));
  const origin = resolveConfiguredOrigin();
  if (nodeEnv === "test") {
    return { canSend: false, reason: "test" };
  }
  if (nodeEnv !== "production" && nodeEnv !== "development") {
    return { canSend: false, reason: "dev_hold" };
  }
  if (!hasCredentials) {
    return { canSend: false, reason: "unconfigured" };
  }
  if (nodeEnv === "production" && mode === "log") {
    return { canSend: false, reason: "production_log_mode" };
  }
  if (!origin || nodeEnv === "production" && origin.kind !== "public") {
    return { canSend: false, reason: "invalid_origin" };
  }
  if (nodeEnv !== "production" && mode !== "live") {
    return { canSend: false, reason: "dev_hold" };
  }
  return { canSend: true, reason: "live" };
}

// server/routes/health.ts
var healthRouter = (0, import_express.Router)();
healthRouter.get("/health", async (_req, res) => {
  const db = await checkDatabaseHealth();
  const emailRuntime = resolveEmailRuntime();
  const statusCode = db.configured && !db.connected ? 503 : 200;
  res.status(statusCode).json({
    success: statusCode === 200,
    message: "Beyond Financials is preparing for launch.",
    data: {
      service: "beyond-financials",
      status: "PRE_LAUNCH",
      realTransactionsEnabled: false,
      persistence: {
        mode: db.mode,
        connected: db.connected
      },
      operational: {
        notificationsEnabled: true,
        statementsEnabled: true,
        wealthFoundationEnabled: true,
        webauthnBiometricsEnabled: true,
        emailDelivery: emailRuntime.canSend ? "configured" : emailRuntime.reason
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
healthRouter.get("/system/status", (_req, res) => {
  res.json({
    success: true,
    message: "Beyond Financials services are not yet available to the public.",
    data: {
      status: "PRE_LAUNCH",
      realTransactionsEnabled: false
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});

// server/routes/waitlist.ts
var import_express2 = require("express");

// server/middleware/adminAuth.ts
var import_crypto3 = __toESM(require("crypto"), 1);

// server/types/auth.ts
var UserStatus = /* @__PURE__ */ ((UserStatus2) => {
  UserStatus2["PENDING_VERIFICATION"] = "PENDING_VERIFICATION";
  UserStatus2["ACTIVE"] = "ACTIVE";
  UserStatus2["SUSPENDED"] = "SUSPENDED";
  UserStatus2["LOCKED"] = "LOCKED";
  UserStatus2["DEACTIVATED"] = "DEACTIVATED";
  return UserStatus2;
})(UserStatus || {});
var StaffInvitationStatus = /* @__PURE__ */ ((StaffInvitationStatus2) => {
  StaffInvitationStatus2["PENDING"] = "PENDING";
  StaffInvitationStatus2["ACCEPTED"] = "ACCEPTED";
  StaffInvitationStatus2["REVOKED"] = "REVOKED";
  StaffInvitationStatus2["EXPIRED"] = "EXPIRED";
  return StaffInvitationStatus2;
})(StaffInvitationStatus || {});
var Permission = /* @__PURE__ */ ((Permission4) => {
  Permission4["USER_READ_OWN"] = "USER_READ_OWN";
  Permission4["USER_UPDATE_OWN"] = "USER_UPDATE_OWN";
  Permission4["USER_READ_ALL"] = "USER_READ_ALL";
  Permission4["USER_UPDATE_ALL"] = "USER_UPDATE_ALL";
  Permission4["USER_SUSPEND"] = "USER_SUSPEND";
  Permission4["USER_DELETE"] = "USER_DELETE";
  Permission4["KYC_SUBMIT"] = "KYC_SUBMIT";
  Permission4["KYC_READ_OWN"] = "KYC_READ_OWN";
  Permission4["KYC_READ_ALL"] = "KYC_READ_ALL";
  Permission4["KYC_REVIEW"] = "KYC_REVIEW";
  Permission4["TRANSACTION_READ_OWN"] = "TRANSACTION_READ_OWN";
  Permission4["TRANSACTION_INITIATE"] = "TRANSACTION_INITIATE";
  Permission4["TRANSACTION_READ_ALL"] = "TRANSACTION_READ_ALL";
  Permission4["TRANSACTION_REVIEW"] = "TRANSACTION_REVIEW";
  Permission4["LOAN_APPLY"] = "LOAN_APPLY";
  Permission4["LOAN_READ_OWN"] = "LOAN_READ_OWN";
  Permission4["LOAN_READ_ALL"] = "LOAN_READ_ALL";
  Permission4["LOAN_REVIEW"] = "LOAN_REVIEW";
  Permission4["WEALTH_READ_OWN"] = "WEALTH_READ_OWN";
  Permission4["WEALTH_MANAGE_OWN"] = "WEALTH_MANAGE_OWN";
  Permission4["REPORT_VIEW"] = "REPORT_VIEW";
  Permission4["REPORT_EXPORT"] = "REPORT_EXPORT";
  Permission4["SECURITY_AUDIT_VIEW"] = "SECURITY_AUDIT_VIEW";
  Permission4["SYSTEM_CONFIG_MANAGE"] = "SYSTEM_CONFIG_MANAGE";
  Permission4["ADMIN_MANAGE"] = "ADMIN_MANAGE";
  return Permission4;
})(Permission || {});

// server/services/rbacService.ts
var STAFF_ROLES = [
  "SUPPORT" /* SUPPORT */,
  "COMPLIANCE" /* COMPLIANCE */,
  "FINANCE" /* FINANCE */,
  "ADMIN" /* ADMIN */,
  "SUPER_ADMIN" /* SUPER_ADMIN */
];
var ASSIGNABLE_STAFF_ROLES = [
  "SUPPORT" /* SUPPORT */,
  "COMPLIANCE" /* COMPLIANCE */,
  "FINANCE" /* FINANCE */,
  "ADMIN" /* ADMIN */
];
var CUSTOMER_ROLES = [
  "CUSTOMER" /* CUSTOMER */,
  "MERCHANT" /* MERCHANT */,
  "AGENT" /* AGENT */
];
var STAFF_ROLE_SET = new Set(STAFF_ROLES);
var ASSIGNABLE_STAFF_ROLE_SET = new Set(ASSIGNABLE_STAFF_ROLES);
var CUSTOMER_ROLE_SET = new Set(CUSTOMER_ROLES);
var ROLE_PERMISSIONS = {
  ["CUSTOMER" /* CUSTOMER */]: [
    "USER_READ_OWN" /* USER_READ_OWN */,
    "USER_UPDATE_OWN" /* USER_UPDATE_OWN */,
    "KYC_SUBMIT" /* KYC_SUBMIT */,
    "KYC_READ_OWN" /* KYC_READ_OWN */,
    "TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */,
    "TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */,
    "LOAN_APPLY" /* LOAN_APPLY */,
    "LOAN_READ_OWN" /* LOAN_READ_OWN */,
    "WEALTH_READ_OWN" /* WEALTH_READ_OWN */,
    "WEALTH_MANAGE_OWN" /* WEALTH_MANAGE_OWN */
  ],
  ["MERCHANT" /* MERCHANT */]: [
    "USER_READ_OWN" /* USER_READ_OWN */,
    "USER_UPDATE_OWN" /* USER_UPDATE_OWN */,
    "KYC_SUBMIT" /* KYC_SUBMIT */,
    "KYC_READ_OWN" /* KYC_READ_OWN */,
    "TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */,
    "TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */,
    "REPORT_VIEW" /* REPORT_VIEW */
  ],
  ["AGENT" /* AGENT */]: [
    "USER_READ_OWN" /* USER_READ_OWN */,
    "USER_UPDATE_OWN" /* USER_UPDATE_OWN */,
    "KYC_SUBMIT" /* KYC_SUBMIT */,
    "KYC_READ_OWN" /* KYC_READ_OWN */,
    "TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */,
    "TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */,
    "REPORT_VIEW" /* REPORT_VIEW */
  ],
  ["SUPPORT" /* SUPPORT */]: [
    "USER_READ_OWN" /* USER_READ_OWN */,
    "USER_READ_ALL" /* USER_READ_ALL */,
    "KYC_READ_ALL" /* KYC_READ_ALL */,
    "TRANSACTION_READ_ALL" /* TRANSACTION_READ_ALL */,
    "LOAN_READ_ALL" /* LOAN_READ_ALL */
  ],
  ["COMPLIANCE" /* COMPLIANCE */]: [
    "USER_READ_ALL" /* USER_READ_ALL */,
    "USER_SUSPEND" /* USER_SUSPEND */,
    "KYC_READ_ALL" /* KYC_READ_ALL */,
    "KYC_REVIEW" /* KYC_REVIEW */,
    "TRANSACTION_READ_ALL" /* TRANSACTION_READ_ALL */,
    "REPORT_VIEW" /* REPORT_VIEW */,
    "REPORT_EXPORT" /* REPORT_EXPORT */,
    "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */
  ],
  ["FINANCE" /* FINANCE */]: [
    "USER_READ_ALL" /* USER_READ_ALL */,
    "TRANSACTION_READ_ALL" /* TRANSACTION_READ_ALL */,
    "TRANSACTION_REVIEW" /* TRANSACTION_REVIEW */,
    "LOAN_READ_ALL" /* LOAN_READ_ALL */,
    "LOAN_REVIEW" /* LOAN_REVIEW */,
    "REPORT_VIEW" /* REPORT_VIEW */,
    "REPORT_EXPORT" /* REPORT_EXPORT */
  ],
  ["ADMIN" /* ADMIN */]: [
    "USER_READ_ALL" /* USER_READ_ALL */,
    "USER_UPDATE_ALL" /* USER_UPDATE_ALL */,
    "USER_SUSPEND" /* USER_SUSPEND */,
    "KYC_READ_ALL" /* KYC_READ_ALL */,
    "KYC_REVIEW" /* KYC_REVIEW */,
    "TRANSACTION_READ_ALL" /* TRANSACTION_READ_ALL */,
    "TRANSACTION_REVIEW" /* TRANSACTION_REVIEW */,
    "LOAN_READ_ALL" /* LOAN_READ_ALL */,
    "LOAN_REVIEW" /* LOAN_REVIEW */,
    "REPORT_VIEW" /* REPORT_VIEW */,
    "REPORT_EXPORT" /* REPORT_EXPORT */,
    "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */
  ],
  ["SUPER_ADMIN" /* SUPER_ADMIN */]: Object.values(Permission)
};
var RbacService = class {
  /**
   * Resolves full list of deduplicated permissions for a list of roles.
   */
  static getPermissionsForRoles(roles) {
    const permSet = /* @__PURE__ */ new Set();
    for (const role of roles) {
      const perms = ROLE_PERMISSIONS[role] || [];
      for (const p of perms) {
        permSet.add(p);
      }
    }
    return Array.from(permSet);
  }
  static isStaffRole(role) {
    return STAFF_ROLE_SET.has(role);
  }
  static isAssignableStaffRole(role) {
    return ASSIGNABLE_STAFF_ROLE_SET.has(role);
  }
  static isCustomerRole(role) {
    return CUSTOMER_ROLE_SET.has(role);
  }
  static hasAnyStaffRole(roles) {
    if (!roles || roles.length === 0) return false;
    return roles.some((role) => STAFF_ROLE_SET.has(role));
  }
  /**
   * Enforces strict account-type-to-role separation for newly created accounts:
   * - STAFF accounts may ONLY receive staff roles (never CUSTOMER, MERCHANT, or AGENT).
   * - CUSTOMER accounts may ONLY receive customer roles (never staff roles).
   */
  static assertValidRolesForAccountType(accountType, roles) {
    if (!Array.isArray(roles) || roles.length === 0) {
      throw new Error("At least one valid role is required.");
    }
    const deduped = Array.from(new Set(roles));
    if (accountType === "STAFF" /* STAFF */) {
      const disallowed2 = deduped.filter((role) => !STAFF_ROLE_SET.has(role));
      if (disallowed2.length > 0) {
        throw new Error(
          `Staff accounts cannot be assigned non-staff roles: ${disallowed2.join(", ")}.`
        );
      }
      return deduped;
    }
    const disallowed = deduped.filter((role) => !CUSTOMER_ROLE_SET.has(role));
    if (disallowed.length > 0) {
      throw new Error(
        `Customer accounts cannot be assigned staff roles: ${disallowed.join(", ")}.`
      );
    }
    return deduped;
  }
  /**
   * Validates roles for ordinary staff invitations or staff role mutations.
   * Explicitly forbids SUPER_ADMIN and all customer roles (CUSTOMER, MERCHANT, AGENT).
   */
  static assertAssignableStaffRoles(roles) {
    if (!Array.isArray(roles) || roles.length === 0) {
      throw new Error("At least one assignable staff role is required.");
    }
    const normalized = [];
    for (const raw of roles) {
      if (typeof raw !== "string") {
        throw new Error("Invalid staff role specified.");
      }
      const upper = raw.trim().toUpperCase();
      if (upper === "SUPER_ADMIN" /* SUPER_ADMIN */) {
        throw new Error("SUPER_ADMIN_ROLE_RESTRICTED");
      }
      if (!ASSIGNABLE_STAFF_ROLE_SET.has(upper)) {
        throw new Error(
          `Disallowed staff role '${raw}'. Permitted roles: ${ASSIGNABLE_STAFF_ROLES.join(", ")}.`
        );
      }
      if (!normalized.includes(upper)) {
        normalized.push(upper);
      }
    }
    return normalized;
  }
  /**
   * Checks if user has a specific permission.
   */
  static hasPermission(user, permission) {
    if (!user || !user.permissions) return false;
    return user.permissions.includes(permission);
  }
  /**
   * Checks if user has a specific role.
   */
  static hasRole(user, role) {
    if (!user || !user.roles) return false;
    return user.roles.includes(role);
  }
  /**
   * Checks if user is a STAFF account.
   */
  static isStaffAccount(user) {
    return Boolean(user && user.accountType === "STAFF" /* STAFF */);
  }
  /**
   * Checks if user is an administrator (ADMIN or SUPER_ADMIN).
   */
  static isAdmin(user) {
    return this.hasRole(user, "ADMIN" /* ADMIN */) || this.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */);
  }
  /**
   * Checks if user is a SUPER_ADMIN with STAFF accountType.
   */
  static isSuperAdmin(user) {
    return this.isStaffAccount(user) && this.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */);
  }
};

// server/services/userStore.ts
var StaffDomainError = class extends Error {
  constructor(message, statusCode = 400, code = "STAFF_MANAGEMENT_ERROR") {
    super(message);
    this.name = "StaffDomainError";
    this.statusCode = statusCode;
    this.code = code;
  }
};
function mapStaffInvitationRow(row) {
  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    phone: row.phone ?? null,
    assignedRoles: row.assigned_roles || [],
    tokenHash: row.token_hash,
    status: row.status,
    invitedBy: row.invited_by,
    acceptedUserId: row.accepted_user_id ?? null,
    acceptedAt: toIso(row.accepted_at),
    revokedBy: row.revoked_by ?? null,
    revokedAt: toIso(row.revoked_at),
    reason: row.reason ?? null,
    expiresAt: toIso(row.expires_at) || (/* @__PURE__ */ new Date()).toISOString(),
    createdAt: toIso(row.created_at) || (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: toIso(row.updated_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function maskEmailAddress(email) {
  const normalized = email.trim().toLowerCase();
  const atIndex = normalized.indexOf("@");
  if (atIndex <= 1) {
    return atIndex === 1 ? `${normalized[0]}***@${normalized.slice(2)}` : "***";
  }
  return `${normalized.slice(0, 2)}***@${normalized.slice(atIndex + 1)}`;
}
function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapUserRow(row) {
  const roles = row.roles || ["CUSTOMER" /* CUSTOMER */];
  const accountType = row.account_type === "STAFF" /* STAFF */ ? "STAFF" /* STAFF */ : row.account_type === "CUSTOMER" /* CUSTOMER */ ? "CUSTOMER" /* CUSTOMER */ : RbacService.hasAnyStaffRole(roles) ? "STAFF" /* STAFF */ : "CUSTOMER" /* CUSTOMER */;
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    country: row.country,
    countryCode: row.country_code,
    timezone: row.timezone,
    locale: row.locale,
    passwordHash: row.password_hash,
    accountType,
    status: row.status,
    roles,
    permissions: RbacService.getPermissionsForRoles(roles),
    failedLoginAttempts: Number(row.failed_login_attempts || 0),
    lockedUntil: toIso(row.locked_until),
    emailVerifiedAt: toIso(row.email_verified_at),
    phoneVerifiedAt: toIso(row.phone_verified_at),
    lastLoginAt: toIso(row.last_login_at),
    lastPasswordChangeAt: toIso(row.last_password_change_at),
    termsAcceptedAt: toIso(row.terms_accepted_at) || (/* @__PURE__ */ new Date()).toISOString(),
    termsVersion: row.terms_version,
    invitedBy: row.invited_by ?? null,
    invitedAt: toIso(row.invited_at),
    suspendedAt: toIso(row.suspended_at),
    suspendedBy: row.suspended_by ?? null,
    suspensionReason: row.suspension_reason ?? null,
    deactivatedAt: toIso(row.deactivated_at),
    deactivatedBy: row.deactivated_by ?? null,
    deactivationReason: row.deactivation_reason ?? null,
    createdAt: toIso(row.created_at) || (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: toIso(row.updated_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapSessionRow(row) {
  const expiresAt = toIso(row.expires_at) || (/* @__PURE__ */ new Date()).toISOString();
  return {
    id: row.id,
    userId: row.user_id,
    tokenHash: row.token_hash || "",
    csrfToken: row.csrf_token || "",
    authTransport: row.auth_transport === "cookie" ? "cookie" : "bearer",
    ipAddress: row.ip_address ?? void 0,
    userAgent: row.user_agent ?? void 0,
    createdAt: toIso(row.created_at) || (/* @__PURE__ */ new Date()).toISOString(),
    lastActiveAt: toIso(row.last_active_at) || (/* @__PURE__ */ new Date()).toISOString(),
    lastReauthAt: toIso(row.last_reauth_at),
    expiresAt,
    absoluteExpiresAt: toIso(row.absolute_expires_at) || expiresAt,
    isRevoked: Boolean(row.is_revoked)
  };
}
function mapSecurityEventRow(row) {
  return {
    id: row.id,
    eventType: row.event_type,
    actorUserId: row.actor_user_id,
    targetUserId: row.target_user_id,
    ipAddress: row.ip_address ?? void 0,
    userAgent: row.user_agent ?? void 0,
    metadata: row.metadata || {},
    createdAt: toIso(row.created_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
var UserStore = class _UserStore {
  constructor() {
    this.users = /* @__PURE__ */ new Map();
    this.sessions = /* @__PURE__ */ new Map();
    this.securityEvents = [];
    this.passwordResetTokens = /* @__PURE__ */ new Map();
    this.emailVerificationTokens = /* @__PURE__ */ new Map();
    this.staffInvitations = /* @__PURE__ */ new Map();
    this.seededMemory = false;
    // Test-only hooks (strictly ignored when NODE_ENV === 'production')
    this.testSessionDbError = null;
    this.testClockOffsetMs = 0;
  }
  static {
    // Advisory lock reserved for transactional staff lifecycle / last-SUPER_ADMIN invariants
    this.STAFF_LIFECYCLE_ADVISORY_LOCK_ID = 88240103;
  }
  static {
    // Step-up re-authentication freshness window for sensitive staff-management actions:
    // Approved default and hard maximum = 5 minutes (300,000 ms).
    // STAFF_REAUTH_WINDOW_MS may tighten this window down to 60,000 ms, never extend beyond 5 minutes.
    this.MIN_STAFF_REAUTH_WINDOW_MS = 60 * 1e3;
  }
  static {
    this.DEFAULT_STAFF_REAUTH_WINDOW_MS = 5 * 60 * 1e3;
  }
  static {
    this.MAX_STAFF_REAUTH_WINDOW_MS = 5 * 60 * 1e3;
  }
  static {
    // Default staff invitation expiry: 48 hours (clamped 1h..168h)
    this.DEFAULT_STAFF_INVITE_TTL_HOURS = 48;
  }
  static {
    // Lockout configuration: 5 failed attempts locks account for 15 minutes
    this.MAX_FAILED_ATTEMPTS = 5;
  }
  static {
    this.LOCKOUT_DURATION_MS = 15 * 60 * 1e3;
  }
  static {
    // Bounded session expiry policy (no silent infinite renewal):
    // - Idle timeout: 24 hours (slides on active use, strictly capped by absolute max)
    // - Absolute max lifetime: 7 days from creation (never extended)
    this.DEFAULT_SESSION_IDLE_MS = 24 * 60 * 60 * 1e3;
  }
  static {
    this.DEFAULT_SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1e3;
  }
  static {
    this.ACTIVITY_TOUCH_INTERVAL_MS = 5 * 60 * 1e3;
  }
  getNowMs() {
    return Date.now() + (process.env.NODE_ENV === "test" ? this.testClockOffsetMs : 0);
  }
  static parseStrictIsoTimestampMs(value) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(
      trimmed
    );
    if (!isoMatch) return null;
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    const second = Number(isoMatch[6]);
    const tz = isoMatch[8];
    if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
      return null;
    }
    if (tz !== "Z") {
      const tzHour = Number(tz.slice(1, 3));
      const tzMin = Number(tz.slice(4, 6));
      if (tzHour > 23 || tzMin > 59) return null;
    }
    const calendarCheck = new Date(Date.UTC(year, month - 1, day));
    if (calendarCheck.getUTCFullYear() !== year || calendarCheck.getUTCMonth() !== month - 1 || calendarCheck.getUTCDate() !== day) {
      return null;
    }
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? ms : null;
  }
  static getStaffReauthWindowMs() {
    const rawStr = (process.env.STAFF_REAUTH_WINDOW_MS || "").trim();
    if (!rawStr || !/^\d+$/.test(rawStr)) {
      return _UserStore.DEFAULT_STAFF_REAUTH_WINDOW_MS;
    }
    const parsed = Number(rawStr);
    if (!Number.isSafeInteger(parsed) || parsed < _UserStore.MIN_STAFF_REAUTH_WINDOW_MS) {
      return _UserStore.DEFAULT_STAFF_REAUTH_WINDOW_MS;
    }
    if (parsed > _UserStore.MAX_STAFF_REAUTH_WINDOW_MS) {
      return _UserStore.MAX_STAFF_REAUTH_WINDOW_MS;
    }
    return parsed;
  }
  isSessionRecentlyReauthenticated(session, expectedUserId) {
    if (!session || session.isRevoked) return false;
    if (expectedUserId !== void 0 && session.userId !== expectedUserId) return false;
    const reauthMs = _UserStore.parseStrictIsoTimestampMs(session.lastReauthAt);
    if (reauthMs === null) return false;
    const createdMs = _UserStore.parseStrictIsoTimestampMs(session.createdAt);
    const expiresMs = _UserStore.parseStrictIsoTimestampMs(session.expiresAt);
    const absoluteExpiresMs = _UserStore.parseStrictIsoTimestampMs(session.absoluteExpiresAt);
    if (createdMs === null || expiresMs === null || absoluteExpiresMs === null) return false;
    const nowMs = this.getNowMs();
    if (nowMs >= expiresMs || nowMs >= absoluteExpiresMs) return false;
    if (reauthMs > nowMs) return false;
    if (reauthMs < createdMs) return false;
    const windowMs = Math.min(
      _UserStore.getStaffReauthWindowMs(),
      _UserStore.MAX_STAFF_REAUTH_WINDOW_MS
    );
    const elapsedMs = nowMs - reauthMs;
    return elapsedMs >= 0 && elapsedMs <= windowMs;
  }
  setSessionLastReauthAtForTests(sessionId, lastReauthAt) {
    if (process.env.NODE_ENV !== "test") return;
    const session = this.sessions.get(sessionId);
    if (session) {
      session.lastReauthAt = lastReauthAt;
    }
  }
  getStoredStaffInvitationForTests(invitationId) {
    if (process.env.NODE_ENV === "production") return void 0;
    return this.staffInvitations.get(invitationId);
  }
  static getSessionIdleTimeoutMs() {
    const raw = Number.parseInt(process.env.SESSION_IDLE_TIMEOUT_MS || "", 10);
    if (Number.isInteger(raw) && raw >= 6e4 && raw <= 30 * 24 * 60 * 60 * 1e3) {
      return raw;
    }
    return _UserStore.DEFAULT_SESSION_IDLE_MS;
  }
  static getSessionAbsoluteMaxMs() {
    const raw = Number.parseInt(process.env.SESSION_ABSOLUTE_MAX_MS || "", 10);
    if (Number.isInteger(raw) && raw >= 6e4 && raw <= 30 * 24 * 60 * 60 * 1e3) {
      return raw;
    }
    return _UserStore.DEFAULT_SESSION_ABSOLUTE_MS;
  }
  buildNewSessionRecord(userId, authTransport, ipAddress, userAgent) {
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const absoluteMs = _UserStore.getSessionAbsoluteMaxMs();
    const idleMs = Math.min(_UserStore.getSessionIdleTimeoutMs(), absoluteMs);
    const expiresAt = new Date(nowMs + idleMs).toISOString();
    const absoluteExpiresAt = new Date(nowMs + absoluteMs).toISOString();
    const rawToken = CryptoService.generateId("sess", 32);
    const tokenHash = CryptoService.hashToken(rawToken);
    const csrfToken = CryptoService.generateId("csrf", 32);
    const publicSessionId = CryptoService.generateId("sid", 12);
    const session = {
      id: publicSessionId,
      userId,
      tokenHash,
      csrfToken,
      authTransport,
      ipAddress: CryptoService.anonymizeIp(ipAddress),
      userAgent: userAgent ? userAgent.substring(0, 200) : "Unknown Browser",
      createdAt: nowIso,
      lastActiveAt: nowIso,
      lastReauthAt: null,
      expiresAt,
      absoluteExpiresAt,
      isRevoked: false
    };
    return { session, rawToken };
  }
  setSessionDbErrorForTests(err) {
    if (process.env.NODE_ENV === "production") return;
    this.testSessionDbError = err;
  }
  advanceSessionTestClockMs(deltaMs) {
    if (process.env.NODE_ENV !== "test") return;
    this.testClockOffsetMs += deltaMs;
  }
  resetSessionTestClock() {
    if (process.env.NODE_ENV !== "test") return;
    this.testClockOffsetMs = 0;
  }
  getStoredSessionForTests(publicSessionId) {
    if (process.env.NODE_ENV === "production") return void 0;
    return this.sessions.get(publicSessionId);
  }
  ensureMemorySeeded() {
    if (this.seededMemory) return;
    this.seededMemory = true;
    if (process.env.NODE_ENV === "production" || process.env.DISABLE_DEMO_SEED === "true" || isDatabaseConfigured()) {
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const customerRoles = RbacService.assertValidRolesForAccountType("CUSTOMER" /* CUSTOMER */, [
      "CUSTOMER" /* CUSTOMER */
    ]);
    const customerUser = {
      id: "usr_customer_demo",
      firstName: "Adebayo",
      lastName: "Okonkwo",
      email: "customer@beyondfinancials.ng",
      phone: "+2348023456789",
      country: "NG",
      countryCode: "+234",
      timezone: "Africa/Lagos",
      locale: "en",
      passwordHash: CryptoService.hashPassword("BeyondPass2026!"),
      accountType: "CUSTOMER" /* CUSTOMER */,
      status: "ACTIVE" /* ACTIVE */,
      roles: customerRoles,
      permissions: RbacService.getPermissionsForRoles(customerRoles),
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      lastLoginAt: now,
      lastPasswordChangeAt: now,
      termsAcceptedAt: now,
      termsVersion: "2026.1",
      createdAt: new Date(Date.now() - 30 * 864e5).toISOString(),
      updatedAt: now
    };
    this.users.set(customerUser.id, customerUser);
    const adminRoles = RbacService.assertValidRolesForAccountType("STAFF" /* STAFF */, [
      "ADMIN" /* ADMIN */
    ]);
    const adminUser = {
      id: "usr_admin_demo",
      firstName: "Amara",
      lastName: "Eze",
      email: "admin@beyondfinancials.ng",
      phone: "+2348098765432",
      country: "NG",
      countryCode: "+234",
      timezone: "Africa/Lagos",
      locale: "en",
      passwordHash: CryptoService.hashPassword("AdminMaster2026!"),
      accountType: "STAFF" /* STAFF */,
      status: "ACTIVE" /* ACTIVE */,
      roles: adminRoles,
      permissions: RbacService.getPermissionsForRoles(adminRoles),
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: now,
      phoneVerifiedAt: now,
      lastLoginAt: now,
      lastPasswordChangeAt: now,
      termsAcceptedAt: now,
      termsVersion: "2026.1",
      createdAt: new Date(Date.now() - 60 * 864e5).toISOString(),
      updatedAt: now
    };
    this.users.set(adminUser.id, adminUser);
  }
  async insertSecurityEventWithClient(client, eventType, actorUserId, targetUserId, ipAddress, userAgent, metadata) {
    const event = {
      id: CryptoService.generateId("evt"),
      eventType,
      actorUserId: actorUserId || null,
      targetUserId: targetUserId || null,
      ipAddress: CryptoService.anonymizeIp(ipAddress),
      userAgent: userAgent ? userAgent.substring(0, 150) : void 0,
      metadata: metadata || {},
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    await client.query(
      `INSERT INTO security_events
         (id, event_type, actor_user_id, target_user_id, ip_address, user_agent, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        event.id,
        event.eventType,
        event.actorUserId,
        event.targetUserId,
        event.ipAddress || null,
        event.userAgent || null,
        JSON.stringify(event.metadata || {}),
        event.createdAt
      ]
    );
    return event;
  }
  // ==========================================
  // USER OPERATIONS
  // ==========================================
  async createUser(data) {
    const normalizedEmail = CryptoService.normalizeEmail(data.email);
    const countryCode = data.countryCode || "+234";
    const normalizedPhone = CryptoService.normalizePhone(data.phone, countryCode);
    const passwordValidation = CryptoService.validatePasswordStrength(data.password);
    if (!passwordValidation.isValid) {
      throw new Error(passwordValidation.errors.join(". "));
    }
    if (!data.termsAccepted) {
      throw new Error("You must review and accept the Terms of Service to register.");
    }
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const userId = CryptoService.generateId("usr");
    const passwordHash = CryptoService.hashPassword(data.password);
    const roles = RbacService.assertValidRolesForAccountType("CUSTOMER" /* CUSTOMER */, [
      "CUSTOMER" /* CUSTOMER */
    ]);
    const permissions = RbacService.getPermissionsForRoles(roles);
    const newUser = {
      id: userId,
      firstName: data.firstName.trim(),
      lastName: data.lastName.trim(),
      email: normalizedEmail,
      phone: normalizedPhone,
      country: data.country || "NG",
      countryCode,
      timezone: data.timezone || "Africa/Lagos",
      locale: data.locale || "en",
      passwordHash,
      accountType: "CUSTOMER" /* CUSTOMER */,
      status: "ACTIVE" /* ACTIVE */,
      roles,
      permissions,
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
      lastLoginAt: nowIso,
      lastPasswordChangeAt: nowIso,
      termsAcceptedAt: nowIso,
      termsVersion: "2026.1",
      createdAt: nowIso,
      updatedAt: nowIso
    };
    const authTransport = data.authTransport ?? "bearer";
    if (isDatabaseConfigured()) {
      const issued2 = this.buildNewSessionRecord(
        userId,
        authTransport,
        data.ipAddress,
        data.userAgent
      );
      const { session, rawToken } = issued2;
      try {
        await withTransaction(async (client) => {
          const existing = await client.query(
            "SELECT id FROM users WHERE email = $1 LIMIT 1",
            [normalizedEmail]
          );
          if (existing.rowCount && existing.rowCount > 0) {
            throw new Error("An account with this email address already exists.");
          }
          await client.query(
            `INSERT INTO users (
               id, first_name, last_name, email, phone, country, country_code, timezone, locale,
               password_hash, account_type, status, roles, permissions, failed_login_attempts, locked_until,
               email_verified_at, phone_verified_at, last_login_at, last_password_change_at,
               terms_accepted_at, terms_version, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, $6, $7, $8, $9,
               $10, $11, $12, $13::text[], $14::text[], $15, $16,
               $17, $18, $19, $20,
               $21, $22, $23, $24
             )`,
            [
              newUser.id,
              newUser.firstName,
              newUser.lastName,
              newUser.email,
              newUser.phone,
              newUser.country,
              newUser.countryCode,
              newUser.timezone,
              newUser.locale,
              newUser.passwordHash,
              newUser.accountType,
              newUser.status,
              newUser.roles,
              newUser.permissions,
              newUser.failedLoginAttempts,
              newUser.lockedUntil,
              newUser.emailVerifiedAt,
              newUser.phoneVerifiedAt,
              newUser.lastLoginAt,
              newUser.lastPasswordChangeAt,
              newUser.termsAcceptedAt,
              newUser.termsVersion,
              newUser.createdAt,
              newUser.updatedAt
            ]
          );
          await this.insertSecurityEventWithClient(
            client,
            "REGISTRATION_SUCCESS",
            userId,
            userId,
            data.ipAddress,
            data.userAgent,
            { email: normalizedEmail, country: newUser.country }
          );
          if (data.revokePreviousRawToken) {
            const prevHash = CryptoService.hashToken(data.revokePreviousRawToken);
            await client.query(
              "UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE",
              [prevHash]
            );
          }
          await client.query(
            `INSERT INTO user_sessions
               (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
            [
              session.id,
              session.userId,
              session.tokenHash,
              session.csrfToken,
              session.authTransport,
              session.ipAddress || null,
              session.userAgent || null,
              session.createdAt,
              session.lastActiveAt,
              session.expiresAt,
              session.absoluteExpiresAt
            ]
          );
          await this.insertSecurityEventWithClient(
            client,
            "SESSION_CREATED",
            userId,
            userId,
            data.ipAddress,
            data.userAgent,
            { sessionId: session.id, authTransport: session.authTransport }
          );
        });
      } catch (err) {
        if (typeof err === "object" && err !== null && "code" in err && err.code === "23505") {
          throw new Error("An account with this email address already exists.");
        }
        throw err;
      }
      return {
        user: this.toPublicProfile(newUser),
        session,
        rawToken
      };
    }
    this.ensureMemorySeeded();
    if (await this.findByEmail(normalizedEmail)) {
      throw new Error("An account with this email address already exists.");
    }
    this.users.set(userId, newUser);
    await this.recordSecurityEvent(
      "REGISTRATION_SUCCESS",
      userId,
      userId,
      data.ipAddress,
      data.userAgent,
      { email: normalizedEmail, country: newUser.country }
    );
    const issued = await this.createSession(userId, data.ipAddress, data.userAgent, {
      authTransport,
      revokePreviousRawToken: data.revokePreviousRawToken
    });
    return {
      user: this.toPublicProfile(newUser),
      session: issued.session,
      rawToken: issued.rawToken
    };
  }
  async findByEmail(email) {
    const normalized = CryptoService.normalizeEmail(email);
    if (!normalized) return void 0;
    if (isDatabaseConfigured()) {
      const res = await query("SELECT * FROM users WHERE email = $1 LIMIT 1", [normalized]);
      return res.rows[0] ? mapUserRow(res.rows[0]) : void 0;
    }
    this.ensureMemorySeeded();
    for (const user of this.users.values()) {
      if (user.email === normalized) {
        return user;
      }
    }
    return void 0;
  }
  async findById(id) {
    if (!id) return void 0;
    if (isDatabaseConfigured()) {
      const res = await query("SELECT * FROM users WHERE id = $1 LIMIT 1", [id]);
      return res.rows[0] ? mapUserRow(res.rows[0]) : void 0;
    }
    this.ensureMemorySeeded();
    return this.users.get(id);
  }
  async updateProfile(userId, updates, ipAddress, userAgent) {
    const user = await this.findById(userId);
    if (!user) {
      throw new Error("User not found");
    }
    const nextFirstName = updates.firstName ? updates.firstName.trim() : user.firstName;
    const nextLastName = updates.lastName ? updates.lastName.trim() : user.lastName;
    const nextPhone = updates.phone ? CryptoService.normalizePhone(updates.phone, user.countryCode) : user.phone;
    const nextCountry = updates.country ? updates.country.trim().toUpperCase() : user.country;
    const nextTimezone = updates.timezone ? updates.timezone.trim() : user.timezone;
    const nextLocale = updates.locale ? updates.locale.trim() : user.locale;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query(
          `UPDATE users
             SET first_name = $2,
                 last_name = $3,
                 phone = $4,
                 country = $5,
                 timezone = $6,
                 locale = $7,
                 updated_at = $8
           WHERE id = $1
           RETURNING *`,
          [userId, nextFirstName, nextLastName, nextPhone, nextCountry, nextTimezone, nextLocale, nowIso]
        );
        if (!res.rows[0]) {
          throw new Error("User not found");
        }
        await this.insertSecurityEventWithClient(
          client,
          "PROFILE_UPDATED",
          userId,
          userId,
          ipAddress,
          userAgent
        );
        return mapUserRow(res.rows[0]);
      });
      return this.toPublicProfile(updated);
    }
    user.firstName = nextFirstName;
    user.lastName = nextLastName;
    user.phone = nextPhone;
    user.country = nextCountry;
    user.timezone = nextTimezone;
    user.locale = nextLocale;
    user.updatedAt = nowIso;
    await this.recordSecurityEvent("PROFILE_UPDATED", userId, userId, ipAddress, userAgent);
    return this.toPublicProfile(user);
  }
  async changePassword(userId, currentPassword, newPassword, currentSessionId, ipAddress, userAgent) {
    const user = await this.findById(userId);
    if (!user) {
      throw new Error("User not found");
    }
    if (!CryptoService.verifyPassword(currentPassword, user.passwordHash)) {
      await this.recordSecurityEvent("LOGIN_FAILURE", userId, userId, ipAddress, userAgent, {
        reason: "Password change invalid current password"
      });
      throw new Error("The current password provided is incorrect.");
    }
    const validation = CryptoService.validatePasswordStrength(newPassword);
    if (!validation.isValid) {
      throw new Error(validation.errors.join(". "));
    }
    if (CryptoService.verifyPassword(newPassword, user.passwordHash)) {
      throw new Error("Your new password cannot be the same as your current password.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newHash = CryptoService.hashPassword(newPassword);
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
             SET password_hash = $2,
                 last_password_change_at = $3,
                 updated_at = $3,
                 failed_login_attempts = 0,
                 locked_until = NULL
           WHERE id = $1`,
          [userId, newHash, nowIso]
        );
        if (currentSessionId) {
          await client.query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE AND id <> $2`,
            [userId, currentSessionId]
          );
        } else {
          await client.query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE`,
            [userId]
          );
        }
        await this.insertSecurityEventWithClient(
          client,
          "PASSWORD_CHANGED",
          userId,
          userId,
          ipAddress,
          userAgent
        );
      });
      return;
    }
    user.passwordHash = newHash;
    user.lastPasswordChangeAt = nowIso;
    user.updatedAt = nowIso;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await this.revokeAllUserSessions(userId, currentSessionId);
    await this.recordSecurityEvent("PASSWORD_CHANGED", userId, userId, ipAddress, userAgent);
  }
  // ==========================================
  // AUTHENTICATION & ACCOUNT LOCKING
  // ==========================================
  async isAccountLocked(user) {
    if (user.status === "LOCKED" /* LOCKED */ || user.lockedUntil) {
      if (user.lockedUntil) {
        const lockExpiry = new Date(user.lockedUntil).getTime();
        const now = Date.now();
        if (now < lockExpiry) {
          const remainingMinutes = Math.ceil((lockExpiry - now) / (60 * 1e3));
          return { isLocked: true, remainingMinutes };
        }
        const nowIso = new Date(now).toISOString();
        user.lockedUntil = null;
        user.failedLoginAttempts = 0;
        if (user.status === "LOCKED" /* LOCKED */) {
          user.status = "ACTIVE" /* ACTIVE */;
        }
        user.updatedAt = nowIso;
        if (isDatabaseConfigured()) {
          await query(
            `UPDATE users
                SET locked_until = NULL,
                    failed_login_attempts = 0,
                    status = CASE WHEN status = $2 THEN $3 ELSE status END,
                    updated_at = $4
              WHERE id = $1`,
            [user.id, "LOCKED" /* LOCKED */, "ACTIVE" /* ACTIVE */, nowIso]
          );
        }
        return { isLocked: false };
      }
      return { isLocked: true, remainingMinutes: 15 };
    }
    return { isLocked: false };
  }
  async recordFailedLogin(user, ipAddress, userAgent) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const shouldLock = nextAttempts >= _UserStore.MAX_FAILED_ATTEMPTS;
    const lockUntil = shouldLock ? new Date(Date.now() + _UserStore.LOCKOUT_DURATION_MS).toISOString() : user.lockedUntil;
    const nextStatus = shouldLock ? "LOCKED" /* LOCKED */ : user.status;
    user.failedLoginAttempts = nextAttempts;
    user.lockedUntil = lockUntil;
    user.status = nextStatus;
    user.updatedAt = nowIso;
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
              SET failed_login_attempts = $2,
                  locked_until = $3,
                  status = $4,
                  updated_at = $5
            WHERE id = $1`,
          [user.id, nextAttempts, lockUntil, nextStatus, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          "LOGIN_FAILURE",
          null,
          user.id,
          ipAddress,
          userAgent,
          { attemptNumber: nextAttempts }
        );
        if (shouldLock && lockUntil) {
          await this.insertSecurityEventWithClient(
            client,
            "ACCOUNT_LOCKED",
            null,
            user.id,
            ipAddress,
            userAgent,
            {
              reason: "Maximum failed login attempts exceeded",
              lockedUntil: lockUntil
            }
          );
        }
      });
      return;
    }
    await this.recordSecurityEvent("LOGIN_FAILURE", null, user.id, ipAddress, userAgent, {
      attemptNumber: nextAttempts
    });
    if (shouldLock && lockUntil) {
      await this.recordSecurityEvent("ACCOUNT_LOCKED", null, user.id, ipAddress, userAgent, {
        reason: "Maximum failed login attempts exceeded",
        lockedUntil: lockUntil
      });
    }
  }
  async recordSuccessfulLogin(user, ipAddress, userAgent) {
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    if (user.status === "LOCKED" /* LOCKED */) {
      user.status = "ACTIVE" /* ACTIVE */;
    }
    user.lastLoginAt = nowIso;
    user.updatedAt = nowIso;
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
              SET failed_login_attempts = 0,
                  locked_until = NULL,
                  status = $2,
                  last_login_at = $3,
                  updated_at = $3
            WHERE id = $1`,
          [user.id, user.status, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          "LOGIN_SUCCESS",
          user.id,
          user.id,
          ipAddress,
          userAgent
        );
      });
      return;
    }
    await this.recordSecurityEvent("LOGIN_SUCCESS", user.id, user.id, ipAddress, userAgent);
  }
  // ==========================================
  // SESSION MANAGEMENT (HASHED TOKENS ONLY)
  // ==========================================
  async createSession(userId, ipAddress, userAgent, options) {
    if (this.testSessionDbError && process.env.NODE_ENV !== "production") {
      throw this.testSessionDbError;
    }
    const authTransport = options?.authTransport ?? "bearer";
    const issued = this.buildNewSessionRecord(userId, authTransport, ipAddress, userAgent);
    const { session } = issued;
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        if (options?.revokePreviousRawToken) {
          const prevHash = CryptoService.hashToken(options.revokePreviousRawToken);
          await client.query(
            "UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE",
            [prevHash]
          );
        }
        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          "SESSION_CREATED",
          userId,
          userId,
          ipAddress,
          userAgent,
          { sessionId: session.id, authTransport: session.authTransport }
        );
      });
      return issued;
    }
    this.ensureMemorySeeded();
    if (options?.revokePreviousRawToken) {
      const prevHash = CryptoService.hashToken(options.revokePreviousRawToken);
      for (const existing of this.sessions.values()) {
        if (existing.tokenHash === prevHash && !existing.isRevoked) {
          existing.isRevoked = true;
        }
      }
    }
    this.sessions.set(session.id, session);
    await this.recordSecurityEvent("SESSION_CREATED", userId, userId, ipAddress, userAgent, {
      sessionId: session.id,
      authTransport: session.authTransport
    });
    return issued;
  }
  /**
   * Atomically rotates an active session (revokes old session, issues fresh token & CSRF secret).
   * Used on privilege-sensitive events such as password change and explicit rotation.
   */
  async rotateSession(currentSessionId, userId, authTransport, ipAddress, userAgent) {
    if (this.testSessionDbError && process.env.NODE_ENV !== "production") {
      throw this.testSessionDbError;
    }
    const issued = this.buildNewSessionRecord(userId, authTransport, ipAddress, userAgent);
    const { session } = issued;
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          "UPDATE user_sessions SET is_revoked = TRUE WHERE id = $1 AND user_id = $2 AND is_revoked = FALSE",
          [currentSessionId, userId]
        );
        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          "SESSION_CREATED",
          userId,
          userId,
          ipAddress,
          userAgent,
          { sessionId: session.id, rotatedFrom: currentSessionId, authTransport }
        );
      });
      return issued;
    }
    this.ensureMemorySeeded();
    const prev = this.sessions.get(currentSessionId);
    if (prev && prev.userId === userId) {
      prev.isRevoked = true;
    }
    this.sessions.set(session.id, session);
    await this.recordSecurityEvent("SESSION_CREATED", userId, userId, ipAddress, userAgent, {
      sessionId: session.id,
      rotatedFrom: currentSessionId,
      authTransport
    });
    return issued;
  }
  /**
   * Validates a raw session secret by hashing with SHA-256 and looking up `token_hash`.
   * Enforces:
   * - Non-revoked status
   * - Idle expiry (`expires_at`) and hard absolute expiry cap (`absolute_expires_at`)
   * - Strict transport binding (`cookie` token cannot be replayed as `bearer` and vice versa)
   * - Bounded sliding idle activity update (never exceeds `absolute_expires_at`)
   */
  async validateSession(rawToken, expectedTransport) {
    const invalid = { valid: false, reason: "INVALID_SESSION" };
    if (!rawToken || typeof rawToken !== "string") return invalid;
    if (this.testSessionDbError && process.env.NODE_ENV !== "production") {
      throw this.testSessionDbError;
    }
    const tokenHash = CryptoService.hashToken(rawToken);
    const now = this.getNowMs();
    if (isDatabaseConfigured()) {
      const sessionRes = await query(
        "SELECT * FROM user_sessions WHERE token_hash = $1 LIMIT 1",
        [tokenHash]
      );
      const row = sessionRes.rows[0];
      if (!row || row.is_revoked) return invalid;
      const session2 = mapSessionRow(row);
      if (expectedTransport && session2.authTransport !== expectedTransport) {
        return invalid;
      }
      const idleExpiry2 = new Date(session2.expiresAt).getTime();
      const absoluteExpiry2 = new Date(session2.absoluteExpiresAt).getTime();
      if (now > idleExpiry2 || now > absoluteExpiry2) {
        await query("UPDATE user_sessions SET is_revoked = TRUE WHERE id = $1", [session2.id]);
        return invalid;
      }
      const user2 = await this.findById(session2.userId);
      if (!user2) return invalid;
      if (user2.status === "SUSPENDED" /* SUSPENDED */) {
        return { valid: false, reason: "ACCOUNT_SUSPENDED", user: user2, session: session2 };
      }
      if (user2.status === "DEACTIVATED" /* DEACTIVATED */) {
        return { valid: false, reason: "ACCOUNT_DEACTIVATED", user: user2, session: session2 };
      }
      if (user2.status === "PENDING_VERIFICATION" /* PENDING_VERIFICATION */) {
        return { valid: false, reason: "ACCOUNT_PENDING_VERIFICATION", user: user2, session: session2 };
      }
      const lastActive2 = new Date(session2.lastActiveAt).getTime();
      if (now - lastActive2 > _UserStore.ACTIVITY_TOUCH_INTERVAL_MS) {
        const nextActive = new Date(now).toISOString();
        const nextSlide = Math.min(now + _UserStore.getSessionIdleTimeoutMs(), absoluteExpiry2);
        const nextExpiresAt = new Date(nextSlide).toISOString();
        session2.lastActiveAt = nextActive;
        session2.expiresAt = nextExpiresAt;
        await query(
          "UPDATE user_sessions SET last_active_at = $2, expires_at = $3 WHERE id = $1",
          [session2.id, nextActive, nextExpiresAt]
        );
      }
      return { valid: true, user: user2, session: session2 };
    }
    this.ensureMemorySeeded();
    let session;
    for (const candidate of this.sessions.values()) {
      if (candidate.tokenHash === tokenHash) {
        session = candidate;
        break;
      }
    }
    if (!session || session.isRevoked) return invalid;
    if (expectedTransport && session.authTransport !== expectedTransport) {
      return invalid;
    }
    const idleExpiry = new Date(session.expiresAt).getTime();
    const absoluteExpiry = new Date(session.absoluteExpiresAt).getTime();
    if (now > idleExpiry || now > absoluteExpiry) {
      session.isRevoked = true;
      return invalid;
    }
    const user = this.users.get(session.userId);
    if (!user) return invalid;
    if (user.status === "SUSPENDED" /* SUSPENDED */) {
      return { valid: false, reason: "ACCOUNT_SUSPENDED", user, session };
    }
    if (user.status === "DEACTIVATED" /* DEACTIVATED */) {
      return { valid: false, reason: "ACCOUNT_DEACTIVATED", user, session };
    }
    if (user.status === "PENDING_VERIFICATION" /* PENDING_VERIFICATION */) {
      return { valid: false, reason: "ACCOUNT_PENDING_VERIFICATION", user, session };
    }
    const lastActive = new Date(session.lastActiveAt).getTime();
    if (now - lastActive > _UserStore.ACTIVITY_TOUCH_INTERVAL_MS) {
      session.lastActiveAt = new Date(now).toISOString();
      const nextSlide = Math.min(now + _UserStore.getSessionIdleTimeoutMs(), absoluteExpiry);
      session.expiresAt = new Date(nextSlide).toISOString();
    }
    return { valid: true, user, session };
  }
  /**
   * Revokes a session by public `sessionId` (`sid_...`) OR raw token (hashed via SHA-256)
   * while strictly enforcing ownership (`actorUserId`).
   */
  async revokeSession(sessionIdOrToken, actorUserId, ipAddress, userAgent) {
    if (!sessionIdOrToken) return false;
    if (this.testSessionDbError && process.env.NODE_ENV !== "production") {
      throw this.testSessionDbError;
    }
    const candidateHash = CryptoService.hashToken(sessionIdOrToken);
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const res = await client.query(
          `SELECT * FROM user_sessions
            WHERE (id = $1 OR token_hash = $2)
              AND is_revoked = FALSE
            LIMIT 1
            FOR UPDATE`,
          [sessionIdOrToken, candidateHash]
        );
        const row = res.rows[0];
        if (!row) return false;
        if (actorUserId && row.user_id !== actorUserId) return false;
        await client.query("UPDATE user_sessions SET is_revoked = TRUE WHERE id = $1", [row.id]);
        await this.insertSecurityEventWithClient(
          client,
          "SESSION_REVOKED",
          actorUserId || row.user_id,
          row.user_id,
          ipAddress,
          userAgent,
          { sessionId: row.id }
        );
        return true;
      });
    }
    this.ensureMemorySeeded();
    let session = this.sessions.get(sessionIdOrToken);
    if (!session) {
      for (const candidate of this.sessions.values()) {
        if (candidate.tokenHash === candidateHash) {
          session = candidate;
          break;
        }
      }
    }
    if (!session || session.isRevoked) return false;
    if (actorUserId && session.userId !== actorUserId) return false;
    session.isRevoked = true;
    await this.recordSecurityEvent(
      "SESSION_REVOKED",
      actorUserId || session.userId,
      session.userId,
      ipAddress,
      userAgent,
      { sessionId: session.id }
    );
    return true;
  }
  async revokeAllUserSessions(userId, exceptSessionId) {
    if (isDatabaseConfigured()) {
      const res = exceptSessionId ? await query(
        `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE AND id <> $2`,
        [userId, exceptSessionId]
      ) : await query(
        `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE`,
        [userId]
      );
      return res.rowCount || 0;
    }
    this.ensureMemorySeeded();
    let count = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId && !session.isRevoked) {
        if (exceptSessionId && id === exceptSessionId) continue;
        session.isRevoked = true;
        count++;
      }
    }
    return count;
  }
  async getUserSessions(userId, currentSessionId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM user_sessions
          WHERE user_id = $1
            AND is_revoked = FALSE
            AND expires_at > NOW()
            AND COALESCE(absolute_expires_at, expires_at) > NOW()
          ORDER BY last_active_at DESC`,
        [userId]
      );
      return res.rows.map((row) => {
        const s = mapSessionRow(row);
        return {
          sessionId: s.id,
          expiresAt: s.expiresAt,
          absoluteExpiresAt: s.absoluteExpiresAt,
          createdAt: s.createdAt,
          lastActiveAt: s.lastActiveAt,
          ipAddress: s.ipAddress,
          userAgent: s.userAgent,
          isCurrent: s.id === currentSessionId,
          authTransport: s.authTransport
        };
      });
    }
    this.ensureMemorySeeded();
    const now = this.getNowMs();
    const results = [];
    for (const session of this.sessions.values()) {
      if (session.userId === userId && !session.isRevoked) {
        const idleExpiry = new Date(session.expiresAt).getTime();
        const absExpiry = new Date(session.absoluteExpiresAt).getTime();
        if (now <= idleExpiry && now <= absExpiry) {
          results.push({
            sessionId: session.id,
            expiresAt: session.expiresAt,
            absoluteExpiresAt: session.absoluteExpiresAt,
            createdAt: session.createdAt,
            lastActiveAt: session.lastActiveAt,
            ipAddress: session.ipAddress,
            userAgent: session.userAgent,
            isCurrent: session.id === currentSessionId,
            authTransport: session.authTransport
          });
        }
      }
    }
    return results.sort((a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime());
  }
  /**
   * Prunes expired or long-revoked session rows in bounded batches to prevent unbounded table growth.
   */
  async pruneExpiredSessions(limit = 500) {
    const safeLimit = Math.max(1, Math.min(5e3, Math.floor(limit)));
    if (isDatabaseConfigured()) {
      const res = await query(
        `DELETE FROM user_sessions
          WHERE id IN (
            SELECT id FROM user_sessions
             WHERE expires_at <= NOW() - INTERVAL '7 days'
                OR (is_revoked = TRUE AND last_active_at <= NOW() - INTERVAL '7 days')
             ORDER BY expires_at ASC
             LIMIT $1
          )`,
        [safeLimit]
      );
      return res.rowCount || 0;
    }
    const cutoff = this.getNowMs() - 7 * 24 * 60 * 60 * 1e3;
    let deleted = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (new Date(session.expiresAt).getTime() <= cutoff || session.isRevoked && new Date(session.lastActiveAt).getTime() <= cutoff) {
        this.sessions.delete(id);
        deleted += 1;
        if (deleted >= safeLimit) break;
      }
    }
    return deleted;
  }
  // ==========================================
  // PASSWORD RECOVERY & EMAIL VERIFICATION
  // ==========================================
  async createPasswordResetToken(email, ipAddress, userAgent) {
    const normalizedEmail = CryptoService.normalizeEmail(email);
    const user = await this.findByEmail(normalizedEmail);
    const token = CryptoService.generateToken("reset");
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 60 * 60 * 1e3).toISOString();
    if (!user || user.status === "SUSPENDED" /* SUSPENDED */ || user.status === "DEACTIVATED" /* DEACTIVATED */) {
      CryptoService.hashToken(token);
      return { token: "", emailExists: false };
    }
    const tokenHash = CryptoService.hashToken(token);
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          "DELETE FROM password_reset_tokens WHERE user_id = $1 AND is_used = FALSE",
          [user.id]
        );
        await client.query(
          `INSERT INTO password_reset_tokens
             (token_hash, user_id, email, expires_at, is_used, created_at)
           VALUES ($1, $2, $3, $4, FALSE, $5)`,
          [tokenHash, user.id, normalizedEmail, expiresAt, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          "PASSWORD_RESET_REQUESTED",
          null,
          user.id,
          ipAddress,
          userAgent
        );
      });
      return { token, emailExists: true, userId: user.id, firstName: user.firstName };
    }
    for (const [hash, record] of this.passwordResetTokens) {
      if (record.userId === user.id && !record.isUsed) {
        this.passwordResetTokens.delete(hash);
      }
    }
    this.passwordResetTokens.set(tokenHash, {
      tokenHash,
      userId: user.id,
      email: normalizedEmail,
      expiresAt,
      isUsed: false,
      createdAt: nowIso
    });
    await this.recordSecurityEvent("PASSWORD_RESET_REQUESTED", null, user.id, ipAddress, userAgent);
    return { token, emailExists: true, userId: user.id, firstName: user.firstName };
  }
  async resetPasswordWithToken(token, newPassword, ipAddress, userAgent) {
    const invalid = { success: false, message: "Invalid or expired password reset token." };
    if (!token || typeof token !== "string") return invalid;
    const validation = CryptoService.validatePasswordStrength(newPassword);
    const tokenHash = CryptoService.hashToken(token);
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const tokenRes = await client.query(
          "SELECT * FROM password_reset_tokens WHERE token_hash = $1 FOR UPDATE",
          [tokenHash]
        );
        const record2 = tokenRes.rows[0];
        if (!record2 || record2.is_used) return invalid;
        const expiry = new Date(record2.expires_at).getTime();
        if (Date.now() > expiry) {
          await client.query(
            "UPDATE password_reset_tokens SET is_used = TRUE WHERE token_hash = $1",
            [tokenHash]
          );
          return invalid;
        }
        const userRes = await client.query(
          "SELECT * FROM users WHERE id = $1 FOR UPDATE",
          [record2.user_id]
        );
        const userRow = userRes.rows[0];
        if (!userRow || userRow.status === "SUSPENDED" /* SUSPENDED */ || userRow.status === "DEACTIVATED" /* DEACTIVATED */) {
          return invalid;
        }
        if (!validation.isValid) {
          return { success: false, message: validation.errors.join(". ") };
        }
        const nowIso2 = (/* @__PURE__ */ new Date()).toISOString();
        const passwordHash = CryptoService.hashPassword(newPassword);
        const nextStatus = userRow.status === "LOCKED" /* LOCKED */ ? "ACTIVE" /* ACTIVE */ : userRow.status;
        await client.query(
          `UPDATE users
              SET password_hash = $2,
                  last_password_change_at = $3,
                  updated_at = $3,
                  failed_login_attempts = 0,
                  locked_until = NULL,
                  status = $4
            WHERE id = $1`,
          [userRow.id, passwordHash, nowIso2, nextStatus]
        );
        await client.query("DELETE FROM password_reset_tokens WHERE user_id = $1", [userRow.id]);
        await client.query(
          "UPDATE user_sessions SET is_revoked = TRUE WHERE user_id = $1 AND is_revoked = FALSE",
          [userRow.id]
        );
        await this.insertSecurityEventWithClient(
          client,
          "PASSWORD_RESET_COMPLETED",
          userRow.id,
          userRow.id,
          ipAddress,
          userAgent
        );
        return {
          success: true,
          message: "Password has been successfully reset. Please log in.",
          email: userRow.email,
          firstName: userRow.first_name,
          userId: userRow.id
        };
      });
    }
    this.ensureMemorySeeded();
    const record = this.passwordResetTokens.get(tokenHash);
    if (!record || record.isUsed) return invalid;
    if (Date.now() > new Date(record.expiresAt).getTime()) {
      record.isUsed = true;
      return invalid;
    }
    const user = this.users.get(record.userId);
    if (!user || user.status === "SUSPENDED" /* SUSPENDED */ || user.status === "DEACTIVATED" /* DEACTIVATED */) {
      return invalid;
    }
    if (!validation.isValid) {
      return { success: false, message: validation.errors.join(". ") };
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    user.passwordHash = CryptoService.hashPassword(newPassword);
    user.lastPasswordChangeAt = nowIso;
    user.updatedAt = nowIso;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    if (user.status === "LOCKED" /* LOCKED */) {
      user.status = "ACTIVE" /* ACTIVE */;
    }
    record.isUsed = true;
    for (const [hash, pending] of this.passwordResetTokens) {
      if (pending.userId === user.id) {
        this.passwordResetTokens.delete(hash);
      }
    }
    await this.revokeAllUserSessions(user.id);
    await this.recordSecurityEvent("PASSWORD_RESET_COMPLETED", user.id, user.id, ipAddress, userAgent);
    return {
      success: true,
      message: "Password has been successfully reset. Please log in.",
      email: user.email,
      firstName: user.firstName,
      userId: user.id
    };
  }
  async createEmailVerificationToken(userId, ipAddress, userAgent) {
    const user = await this.findById(userId);
    if (!user || user.emailVerifiedAt) return null;
    const token = CryptoService.generateToken("verify");
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1e3).toISOString();
    const tokenHash = CryptoService.hashToken(token);
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          "DELETE FROM email_verification_tokens WHERE user_id = $1 AND is_used = FALSE",
          [user.id]
        );
        await client.query(
          `INSERT INTO email_verification_tokens
             (token_hash, user_id, email, expires_at, is_used, created_at)
           VALUES ($1, $2, $3, $4, FALSE, $5)`,
          [tokenHash, user.id, user.email, expiresAt, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          "EMAIL_VERIFICATION_REQUESTED",
          user.id,
          user.id,
          ipAddress,
          userAgent
        );
      });
      return { token, email: user.email, firstName: user.firstName };
    }
    for (const [hash, record] of this.emailVerificationTokens) {
      if (record.userId === userId && !record.isUsed) {
        this.emailVerificationTokens.delete(hash);
      }
    }
    this.emailVerificationTokens.set(tokenHash, {
      tokenHash,
      userId: user.id,
      email: user.email,
      expiresAt,
      isUsed: false,
      createdAt: nowIso
    });
    await this.recordSecurityEvent("EMAIL_VERIFICATION_REQUESTED", userId, userId, ipAddress, userAgent);
    return { token, email: user.email, firstName: user.firstName };
  }
  async consumeEmailVerificationToken(token, ipAddress, userAgent) {
    const invalid = { success: false, message: "This verification link is invalid or has expired." };
    if (!token || typeof token !== "string") return invalid;
    const tokenHash = CryptoService.hashToken(token);
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const res = await client.query(
          "SELECT * FROM email_verification_tokens WHERE token_hash = $1 FOR UPDATE",
          [tokenHash]
        );
        const record2 = res.rows[0];
        if (!record2 || record2.is_used) return invalid;
        if (Date.now() > new Date(record2.expires_at).getTime()) return invalid;
        const userRes = await client.query(
          "SELECT id, status FROM users WHERE id = $1 FOR UPDATE",
          [record2.user_id]
        );
        const userRow = userRes.rows[0];
        if (!userRow || userRow.status === "SUSPENDED" /* SUSPENDED */ || userRow.status === "DEACTIVATED" /* DEACTIVATED */) {
          return invalid;
        }
        const nowIso2 = (/* @__PURE__ */ new Date()).toISOString();
        await client.query(
          "UPDATE email_verification_tokens SET is_used = TRUE WHERE token_hash = $1",
          [tokenHash]
        );
        await client.query(
          `UPDATE users
              SET email_verified_at = $2,
                  status = CASE WHEN status = $3 THEN $4 ELSE status END,
                  updated_at = $2
            WHERE id = $1`,
          [record2.user_id, nowIso2, "PENDING_VERIFICATION" /* PENDING_VERIFICATION */, "ACTIVE" /* ACTIVE */]
        );
        await this.insertSecurityEventWithClient(
          client,
          "EMAIL_VERIFIED",
          record2.user_id,
          record2.user_id,
          ipAddress,
          userAgent
        );
        return { success: true, message: "Your email address has been verified." };
      });
    }
    this.ensureMemorySeeded();
    const record = this.emailVerificationTokens.get(tokenHash);
    if (!record || record.isUsed) return invalid;
    if (Date.now() > new Date(record.expiresAt).getTime()) return invalid;
    const user = this.users.get(record.userId);
    if (!user || user.status === "SUSPENDED" /* SUSPENDED */ || user.status === "DEACTIVATED" /* DEACTIVATED */) {
      return invalid;
    }
    record.isUsed = true;
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    user.emailVerifiedAt = nowIso;
    if (user.status === "PENDING_VERIFICATION" /* PENDING_VERIFICATION */) {
      user.status = "ACTIVE" /* ACTIVE */;
    }
    user.updatedAt = nowIso;
    await this.recordSecurityEvent("EMAIL_VERIFIED", user.id, user.id, ipAddress, userAgent);
    return { success: true, message: "Your email address has been verified." };
  }
  // ==========================================
  // SECURITY AUDIT TRAIL
  // ==========================================
  async recordSecurityEvent(eventType, actorUserId, targetUserId, ipAddress, userAgent, metadata) {
    const event = {
      id: CryptoService.generateId("evt"),
      eventType,
      actorUserId: actorUserId || null,
      targetUserId: targetUserId || null,
      ipAddress: CryptoService.anonymizeIp(ipAddress),
      userAgent: userAgent ? userAgent.substring(0, 150) : void 0,
      metadata: metadata || {},
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO security_events
           (id, event_type, actor_user_id, target_user_id, ip_address, user_agent, metadata, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          event.id,
          event.eventType,
          event.actorUserId,
          event.targetUserId,
          event.ipAddress || null,
          event.userAgent || null,
          JSON.stringify(event.metadata || {}),
          event.createdAt
        ]
      );
      return event;
    }
    this.securityEvents.unshift(event);
    if (this.securityEvents.length > 2e3) {
      this.securityEvents.pop();
    }
    return event;
  }
  async getSecurityEventsForUser(userId, limit = 20) {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM security_events
          WHERE target_user_id = $1 OR actor_user_id = $1
          ORDER BY created_at DESC
          LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapSecurityEventRow);
    }
    this.ensureMemorySeeded();
    return this.securityEvents.filter((evt) => evt.targetUserId === userId || evt.actorUserId === userId).slice(0, safeLimit);
  }
  async getAllSecurityEvents(limit = 100, filters) {
    const safeLimit = Math.min(Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 100), 500);
    const eventType = filters?.eventType;
    const actorUserId = filters?.actorUserId?.trim() || void 0;
    if (isDatabaseConfigured()) {
      const clauses = [];
      const params = [];
      if (eventType) {
        params.push(eventType);
        clauses.push(`event_type = $${params.length}`);
      }
      if (actorUserId) {
        params.push(actorUserId);
        clauses.push(`actor_user_id = $${params.length}`);
      }
      params.push(safeLimit);
      const whereClause = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
      const res = await query(
        `SELECT * FROM security_events ${whereClause} ORDER BY created_at DESC LIMIT $${params.length}`,
        params
      );
      return res.rows.map(mapSecurityEventRow);
    }
    this.ensureMemorySeeded();
    return this.securityEvents.filter((evt) => {
      if (eventType && evt.eventType !== eventType) return false;
      if (actorUserId && evt.actorUserId !== actorUserId) return false;
      return true;
    }).slice(0, safeLimit);
  }
  // ==========================================
  // FIRST-RUN SUPER ADMIN BOOTSTRAP (ONE-TIME)
  // ==========================================
  async hasAnyAdminUser() {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT 1 AS exists
           FROM users
          WHERE roles && ARRAY['ADMIN', 'SUPER_ADMIN']::TEXT[]
          LIMIT 1`
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    this.ensureMemorySeeded();
    for (const u of this.users.values()) {
      if (u.roles.includes("ADMIN" /* ADMIN */) || u.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */)) {
        return true;
      }
    }
    return false;
  }
  /**
   * Atomically creates or promotes the first SUPER_ADMIN account.
   * Locks permanently once any ADMIN or SUPER_ADMIN user exists.
   */
  async bootstrapFirstAdmin(data) {
    const normalizedEmail = CryptoService.normalizeEmail(data.email);
    const countryCode = "+234";
    const normalizedPhone = CryptoService.normalizePhone(data.phone, countryCode);
    const authTransport = data.authTransport ?? "bearer";
    const superAdminRoles = RbacService.assertValidRolesForAccountType("STAFF" /* STAFF */, [
      "SUPER_ADMIN" /* SUPER_ADMIN */,
      "ADMIN" /* ADMIN */,
      "COMPLIANCE" /* COMPLIANCE */,
      "FINANCE" /* FINANCE */
    ]);
    const superAdminPermissions = RbacService.getPermissionsForRoles(superAdminRoles);
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [88240102]);
        const adminCheck = await client.query(
          `SELECT id FROM users
            WHERE roles && ARRAY['ADMIN', 'SUPER_ADMIN']::TEXT[]
            LIMIT 1`
        );
        if (adminCheck.rowCount && adminCheck.rowCount > 0) {
          throw new Error("ADMIN_ALREADY_CLAIMED");
        }
        const existingRes = await client.query(
          "SELECT * FROM users WHERE email = $1 LIMIT 1 FOR UPDATE",
          [normalizedEmail]
        );
        let targetUser2;
        let promotedExisting2 = false;
        if (existingRes.rows[0]) {
          const existing2 = mapUserRow(existingRes.rows[0]);
          if (existing2.accountType !== "STAFF" /* STAFF */) {
            throw new Error("CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN");
          }
          const passwordMatches = CryptoService.verifyPassword(data.password, existing2.passwordHash);
          if (!passwordMatches) {
            throw new Error(
              "A staff account with this email already exists. Enter that account\u2019s current password to promote it to Super Admin."
            );
          }
          const updatedRes = await client.query(
            `UPDATE users
                SET roles = $2::text[],
                    permissions = $3::text[],
                    status = 'ACTIVE',
                    email_verified_at = COALESCE(email_verified_at, $4),
                    last_login_at = $4,
                    updated_at = $4
              WHERE id = $1
              RETURNING *`,
            [existing2.id, superAdminRoles, superAdminPermissions, nowIso]
          );
          targetUser2 = mapUserRow(updatedRes.rows[0]);
          promotedExisting2 = true;
        } else {
          const passwordValidation = CryptoService.validatePasswordStrength(data.password);
          if (!passwordValidation.isValid) {
            throw new Error(passwordValidation.errors.join(". "));
          }
          const userId = CryptoService.generateId("usr");
          const passwordHash = CryptoService.hashPassword(data.password);
          const inserted = await client.query(
            `INSERT INTO users (
               id, first_name, last_name, email, phone, country, country_code, timezone, locale,
               password_hash, account_type, status, roles, permissions, failed_login_attempts, locked_until,
               email_verified_at, phone_verified_at, last_login_at, last_password_change_at,
               terms_accepted_at, terms_version, created_at, updated_at
             ) VALUES (
               $1, $2, $3, $4, $5, 'NG', '+234', 'Africa/Lagos', 'en',
               $6, 'STAFF', 'ACTIVE', $7::text[], $8::text[], 0, NULL,
               $9, NULL, $9, $9,
               $9, '2026.1', $9, $9
             )
             RETURNING *`,
            [
              userId,
              data.firstName.trim(),
              data.lastName.trim(),
              normalizedEmail,
              normalizedPhone,
              passwordHash,
              superAdminRoles,
              superAdminPermissions,
              nowIso
            ]
          );
          targetUser2 = mapUserRow(inserted.rows[0]);
        }
        const issued2 = this.buildNewSessionRecord(
          targetUser2.id,
          authTransport,
          data.ipAddress,
          data.userAgent
        );
        const { session, rawToken } = issued2;
        if (data.revokePreviousRawToken) {
          const prevHash = CryptoService.hashToken(data.revokePreviousRawToken);
          await client.query(
            "UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE",
            [prevHash]
          );
        }
        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          "SECURITY_SETTINGS_UPDATED",
          targetUser2.id,
          targetUser2.id,
          data.ipAddress,
          data.userAgent,
          { action: "FIRST_SUPER_ADMIN_CLAIMED", promotedExisting: promotedExisting2 }
        );
        return {
          user: this.toPublicProfile(targetUser2),
          session,
          rawToken,
          promotedExisting: promotedExisting2
        };
      });
    }
    this.ensureMemorySeeded();
    if (await this.hasAnyAdminUser()) {
      throw new Error("ADMIN_ALREADY_CLAIMED");
    }
    const existing = await this.findByEmail(normalizedEmail);
    let targetUser;
    let promotedExisting = false;
    if (existing) {
      if (existing.accountType !== "STAFF" /* STAFF */) {
        throw new Error("CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN");
      }
      if (!CryptoService.verifyPassword(data.password, existing.passwordHash)) {
        throw new Error(
          "A staff account with this email already exists. Enter that account\u2019s current password to promote it to Super Admin."
        );
      }
      existing.roles = superAdminRoles;
      existing.permissions = superAdminPermissions;
      existing.status = "ACTIVE" /* ACTIVE */;
      existing.emailVerifiedAt = existing.emailVerifiedAt || nowIso;
      existing.lastLoginAt = nowIso;
      existing.updatedAt = nowIso;
      targetUser = existing;
      promotedExisting = true;
    } else {
      const passwordValidation = CryptoService.validatePasswordStrength(data.password);
      if (!passwordValidation.isValid) {
        throw new Error(passwordValidation.errors.join(". "));
      }
      targetUser = {
        id: CryptoService.generateId("usr"),
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        email: normalizedEmail,
        phone: normalizedPhone,
        country: "NG",
        countryCode,
        timezone: "Africa/Lagos",
        locale: "en",
        passwordHash: CryptoService.hashPassword(data.password),
        accountType: "STAFF" /* STAFF */,
        status: "ACTIVE" /* ACTIVE */,
        roles: superAdminRoles,
        permissions: superAdminPermissions,
        failedLoginAttempts: 0,
        lockedUntil: null,
        emailVerifiedAt: nowIso,
        phoneVerifiedAt: null,
        lastLoginAt: nowIso,
        lastPasswordChangeAt: nowIso,
        termsAcceptedAt: nowIso,
        termsVersion: "2026.1",
        createdAt: nowIso,
        updatedAt: nowIso
      };
      this.users.set(targetUser.id, targetUser);
    }
    const issued = this.buildNewSessionRecord(
      targetUser.id,
      authTransport,
      data.ipAddress,
      data.userAgent
    );
    if (data.revokePreviousRawToken) {
      const prevHash = CryptoService.hashToken(data.revokePreviousRawToken);
      for (const existingSession of this.sessions.values()) {
        if (existingSession.tokenHash === prevHash && !existingSession.isRevoked) {
          existingSession.isRevoked = true;
        }
      }
    }
    this.sessions.set(issued.session.id, issued.session);
    await this.recordSecurityEvent(
      "SECURITY_SETTINGS_UPDATED",
      targetUser.id,
      targetUser.id,
      data.ipAddress,
      data.userAgent,
      { action: "FIRST_SUPER_ADMIN_CLAIMED", promotedExisting }
    );
    return {
      user: this.toPublicProfile(targetUser),
      session: issued.session,
      rawToken: issued.rawToken,
      promotedExisting
    };
  }
  // ==========================================
  // P0-F2: ACTIVE SUPER_ADMIN CHECK, STEP-UP REAUTH, STAFF DIRECTORY,
  // SECURE INVITATIONS & LIFECYCLE CONTROLS
  // ==========================================
  /**
   * Returns true iff at least one ACTIVE STAFF user currently holds SUPER_ADMIN.
   * Used to enforce ADMIN_API_KEY break-glass retirement on sensitive operations.
   */
  async hasActiveSuperAdmin() {
    if (this.testSessionDbError && process.env.NODE_ENV !== "production") {
      throw this.testSessionDbError;
    }
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT 1 AS exists
           FROM users
          WHERE account_type = 'STAFF'
            AND status = 'ACTIVE'
            AND 'SUPER_ADMIN' = ANY(roles)
          LIMIT 1`
      );
      return Boolean(res.rowCount && res.rowCount > 0);
    }
    this.ensureMemorySeeded();
    for (const u of this.users.values()) {
      if (u.accountType === "STAFF" /* STAFF */ && u.status === "ACTIVE" /* ACTIVE */ && u.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */)) {
        return true;
      }
    }
    return false;
  }
  /**
   * Records a session-bound step-up password confirmation (`last_reauth_at`)
   * on the caller's active session only.
   */
  async recordSessionReauth(sessionId, userId, ipAddress, userAgent) {
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const windowMs = _UserStore.getStaffReauthWindowMs();
    const validUntil = new Date(nowMs + windowMs).toISOString();
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        const res = await client.query(
          `UPDATE user_sessions
              SET last_reauth_at = $3
            WHERE id = $1
              AND user_id = $2
              AND is_revoked = FALSE
            RETURNING id`,
          [sessionId, userId, nowIso]
        );
        if (!res.rows[0]) {
          throw new StaffDomainError("Active session not found.", 401, "INVALID_SESSION");
        }
        await this.insertSecurityEventWithClient(
          client,
          "REAUTH_SUCCESS",
          userId,
          userId,
          ipAddress,
          userAgent,
          { sessionId }
        );
      });
      return {
        reauthenticatedAt: nowIso,
        validUntil,
        windowSeconds: Math.floor(windowMs / 1e3)
      };
    }
    this.ensureMemorySeeded();
    const session = this.sessions.get(sessionId);
    if (!session || session.userId !== userId || session.isRevoked) {
      throw new StaffDomainError("Active session not found.", 401, "INVALID_SESSION");
    }
    session.lastReauthAt = nowIso;
    await this.recordSecurityEvent("REAUTH_SUCCESS", userId, userId, ipAddress, userAgent, {
      sessionId
    });
    return {
      reauthenticatedAt: nowIso,
      validUntil,
      windowSeconds: Math.floor(windowMs / 1e3)
    };
  }
  toPublicStaffInvitation(inv) {
    const nowMs = this.getNowMs();
    const effectiveStatus = inv.status === "PENDING" /* PENDING */ && nowMs > new Date(inv.expiresAt).getTime() ? "EXPIRED" /* EXPIRED */ : inv.status;
    return {
      id: inv.id,
      email: inv.email,
      firstName: inv.firstName,
      lastName: inv.lastName,
      phone: inv.phone,
      assignedRoles: [...inv.assignedRoles],
      status: effectiveStatus,
      invitedBy: inv.invitedBy,
      acceptedUserId: inv.acceptedUserId,
      acceptedAt: inv.acceptedAt,
      revokedBy: inv.revokedBy,
      revokedAt: inv.revokedAt,
      reason: inv.reason,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
      updatedAt: inv.updatedAt
    };
  }
  toStaffMemberSummary(user, activeSessionCount) {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      accountType: user.accountType,
      status: user.status,
      roles: [...user.roles],
      permissions: RbacService.getPermissionsForRoles(user.roles),
      emailVerified: Boolean(user.emailVerifiedAt),
      lastLoginAt: user.lastLoginAt,
      invitedBy: user.invitedBy ?? null,
      invitedAt: user.invitedAt ?? null,
      suspendedAt: user.suspendedAt ?? null,
      suspendedBy: user.suspendedBy ?? null,
      suspensionReason: user.suspensionReason ?? null,
      deactivatedAt: user.deactivatedAt ?? null,
      deactivatedBy: user.deactivatedBy ?? null,
      deactivationReason: user.deactivationReason ?? null,
      activeSessionCount,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt
    };
  }
  countActiveSessionsMemory(userId) {
    const nowMs = this.getNowMs();
    let count = 0;
    for (const s of this.sessions.values()) {
      if (s.userId === userId && !s.isRevoked && nowMs <= new Date(s.expiresAt).getTime() && nowMs <= new Date(s.absoluteExpiresAt).getTime()) {
        count += 1;
      }
    }
    return count;
  }
  countActiveSuperAdminsMemory() {
    let count = 0;
    for (const u of this.users.values()) {
      if (u.accountType === "STAFF" /* STAFF */ && u.status === "ACTIVE" /* ACTIVE */ && u.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */)) {
        count += 1;
      }
    }
    return count;
  }
  revokeUserSessionsSyncMemory(userId, excludeSessionId) {
    let revokedCount = 0;
    for (const s of this.sessions.values()) {
      if (s.userId === userId && !s.isRevoked && s.id !== excludeSessionId) {
        s.isRevoked = true;
        revokedCount += 1;
      }
    }
    return revokedCount;
  }
  assertAssignableRolesInput(roles) {
    try {
      return RbacService.assertAssignableStaffRoles(roles);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Invalid staff roles.";
      if (msg === "SUPER_ADMIN_ROLE_RESTRICTED") {
        throw new StaffDomainError(
          "SUPER_ADMIN cannot be granted through ordinary staff invitations or staff role updates.",
          403,
          "SUPER_ADMIN_ROLE_RESTRICTED"
        );
      }
      throw new StaffDomainError(msg, 400, "INVALID_STAFF_ROLES");
    }
  }
  async listStaffUsers(filters) {
    const nowIso = new Date(this.getNowMs()).toISOString();
    const rawSearch = (filters?.q || "").trim().toLowerCase();
    if (isDatabaseConfigured()) {
      const [usersRes, sessionsRes, pendingInvRes] = await Promise.all([
        query(
          `SELECT * FROM users
            WHERE account_type = 'STAFF'
            ORDER BY created_at DESC`
        ),
        query(
          `SELECT user_id, COUNT(*)::text AS active_count
             FROM user_sessions
            WHERE is_revoked = FALSE
              AND expires_at > $1
              AND absolute_expires_at > $1
            GROUP BY user_id`,
          [nowIso]
        ),
        query(
          `SELECT COUNT(*)::text AS count
             FROM staff_invitations
            WHERE status = 'PENDING' AND expires_at > $1`,
          [nowIso]
        )
      ]);
      const sessionCounts = /* @__PURE__ */ new Map();
      for (const row of sessionsRes.rows) {
        sessionCounts.set(row.user_id, Number(row.active_count || 0));
      }
      const allStaff2 = usersRes.rows.map((row) => {
        const entity = mapUserRow(row);
        return this.toStaffMemberSummary(entity, sessionCounts.get(entity.id) || 0);
      });
      const summary2 = {
        total: allStaff2.length,
        active: allStaff2.filter((s) => s.status === "ACTIVE" /* ACTIVE */).length,
        suspended: allStaff2.filter((s) => s.status === "SUSPENDED" /* SUSPENDED */).length,
        deactivated: allStaff2.filter((s) => s.status === "DEACTIVATED" /* DEACTIVATED */).length,
        superAdmins: allStaff2.filter(
          (s) => s.status === "ACTIVE" /* ACTIVE */ && s.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */)
        ).length,
        pendingInvitations: Number(pendingInvRes.rows[0]?.count || 0)
      };
      const filtered2 = allStaff2.filter((s) => {
        if (filters?.status && filters.status !== "ALL" && s.status !== filters.status) return false;
        if (filters?.role && filters.role !== "ALL" && !s.roles.includes(filters.role)) return false;
        if (rawSearch) {
          const hay = `${s.firstName} ${s.lastName} ${s.email} ${s.id} ${s.roles.join(" ")}`.toLowerCase();
          if (!hay.includes(rawSearch)) return false;
        }
        return true;
      });
      return { staff: filtered2, summary: summary2 };
    }
    this.ensureMemorySeeded();
    const allStaff = Array.from(this.users.values()).filter((u) => u.accountType === "STAFF" /* STAFF */).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((u) => this.toStaffMemberSummary(u, this.countActiveSessionsMemory(u.id)));
    const nowMs = this.getNowMs();
    let pendingInvitations = 0;
    for (const inv of this.staffInvitations.values()) {
      if (inv.status === "PENDING" /* PENDING */ && nowMs <= new Date(inv.expiresAt).getTime()) {
        pendingInvitations += 1;
      }
    }
    const summary = {
      total: allStaff.length,
      active: allStaff.filter((s) => s.status === "ACTIVE" /* ACTIVE */).length,
      suspended: allStaff.filter((s) => s.status === "SUSPENDED" /* SUSPENDED */).length,
      deactivated: allStaff.filter((s) => s.status === "DEACTIVATED" /* DEACTIVATED */).length,
      superAdmins: allStaff.filter(
        (s) => s.status === "ACTIVE" /* ACTIVE */ && s.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */)
      ).length,
      pendingInvitations
    };
    const filtered = allStaff.filter((s) => {
      if (filters?.status && filters.status !== "ALL" && s.status !== filters.status) return false;
      if (filters?.role && filters.role !== "ALL" && !s.roles.includes(filters.role)) return false;
      if (rawSearch) {
        const hay = `${s.firstName} ${s.lastName} ${s.email} ${s.id} ${s.roles.join(" ")}`.toLowerCase();
        if (!hay.includes(rawSearch)) return false;
      }
      return true;
    });
    return { staff: filtered, summary };
  }
  async getStaffUserDetail(userId) {
    const user = await this.findById(userId);
    if (!user || user.accountType !== "STAFF" /* STAFF */) {
      return null;
    }
    const [sessions, recentEvents] = await Promise.all([
      this.getUserSessions(user.id),
      this.getSecurityEventsForUser(user.id, 30)
    ]);
    return {
      staff: this.toStaffMemberSummary(user, sessions.length),
      sessions,
      recentEvents
    };
  }
  async createStaffInvitation(input) {
    const normalizedEmail = CryptoService.normalizeEmail(input.email);
    if (!CryptoService.isValidEmail(normalizedEmail)) {
      throw new StaffDomainError("Please provide a valid work email address.", 400, "INVALID_EMAIL");
    }
    const firstName = (input.firstName || "").trim();
    const lastName = (input.lastName || "").trim();
    if (firstName.length < 2 || lastName.length < 2) {
      throw new StaffDomainError(
        "First name and last name (minimum 2 characters each) are required.",
        400,
        "VALIDATION_ERROR"
      );
    }
    const assignedRoles = this.assertAssignableRolesInput(input.assignedRoles);
    const normalizedPhone = typeof input.phone === "string" && input.phone.trim().length > 0 ? CryptoService.normalizePhone(input.phone.trim(), "+234") : null;
    const reason = typeof input.reason === "string" && input.reason.trim().length > 0 ? input.reason.trim().slice(0, 500) : null;
    const ttlHours = typeof input.expiresInHours === "number" && Number.isFinite(input.expiresInHours) ? Math.min(Math.max(Math.floor(input.expiresInHours), 1), 168) : _UserStore.DEFAULT_STAFF_INVITE_TTL_HOURS;
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + ttlHours * 60 * 60 * 1e3).toISOString();
    const invitationId = CryptoService.generateId("sinv_rec", 12);
    const rawToken = CryptoService.generateToken("sinv");
    const tokenHash = CryptoService.hashToken(rawToken);
    if (isDatabaseConfigured()) {
      const entity2 = await withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [
          _UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID
        ]);
        const existingUserRes = await client.query(
          "SELECT id, account_type FROM users WHERE email = $1 LIMIT 1",
          [normalizedEmail]
        );
        if (existingUserRes.rows[0]) {
          if (existingUserRes.rows[0].account_type !== "STAFF" /* STAFF */) {
            throw new StaffDomainError(
              "An existing customer account uses this email address. Customer accounts cannot be promoted to staff.",
              409,
              "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
            );
          }
          throw new StaffDomainError(
            "A staff account with this email address already exists.",
            409,
            "STAFF_ACCOUNT_EXISTS"
          );
        }
        await client.query(
          `UPDATE staff_invitations
              SET status = 'EXPIRED', updated_at = $2
            WHERE LOWER(email) = LOWER($1)
              AND status = 'PENDING'
              AND expires_at <= $2`,
          [normalizedEmail, nowIso]
        );
        const activePending = await client.query(
          `SELECT id FROM staff_invitations
            WHERE LOWER(email) = LOWER($1)
              AND status = 'PENDING'
            LIMIT 1`,
          [normalizedEmail]
        );
        if (activePending.rows[0]) {
          throw new StaffDomainError(
            "An active pending staff invitation already exists for this email address.",
            409,
            "INVITATION_ALREADY_PENDING"
          );
        }
        const inserted = await client.query(
          `INSERT INTO staff_invitations (
             id, email, first_name, last_name, phone, assigned_roles, token_hash,
             status, invited_by, reason, expires_at, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6::text[], $7,
             'PENDING', $8, $9, $10, $11, $11
           )
           RETURNING *`,
          [
            invitationId,
            normalizedEmail,
            firstName,
            lastName,
            normalizedPhone,
            assignedRoles,
            tokenHash,
            input.actorUserId,
            reason,
            expiresAt,
            nowIso
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_INVITATION_CREATED",
          input.actorUserId,
          null,
          input.ipAddress,
          input.userAgent,
          {
            invitationId,
            email: normalizedEmail,
            assignedRoles,
            expiresAt,
            reason
          }
        );
        return mapStaffInvitationRow(inserted.rows[0]);
      });
      return {
        invitation: this.toPublicStaffInvitation(entity2),
        rawToken
      };
    }
    this.ensureMemorySeeded();
    for (const u of this.users.values()) {
      if (u.email === normalizedEmail) {
        if (u.accountType !== "STAFF" /* STAFF */) {
          throw new StaffDomainError(
            "An existing customer account uses this email address. Customer accounts cannot be promoted to staff.",
            409,
            "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
          );
        }
        throw new StaffDomainError(
          "A staff account with this email address already exists.",
          409,
          "STAFF_ACCOUNT_EXISTS"
        );
      }
    }
    for (const inv of this.staffInvitations.values()) {
      if (inv.email === normalizedEmail && inv.status === "PENDING" /* PENDING */) {
        if (nowMs > new Date(inv.expiresAt).getTime()) {
          inv.status = "EXPIRED" /* EXPIRED */;
          inv.updatedAt = nowIso;
        } else {
          throw new StaffDomainError(
            "An active pending staff invitation already exists for this email address.",
            409,
            "INVITATION_ALREADY_PENDING"
          );
        }
      }
    }
    const entity = {
      id: invitationId,
      email: normalizedEmail,
      firstName,
      lastName,
      phone: normalizedPhone,
      assignedRoles,
      tokenHash,
      status: "PENDING" /* PENDING */,
      invitedBy: input.actorUserId,
      acceptedUserId: null,
      acceptedAt: null,
      revokedBy: null,
      revokedAt: null,
      reason,
      expiresAt,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    this.staffInvitations.set(entity.id, entity);
    await this.recordSecurityEvent(
      "STAFF_INVITATION_CREATED",
      input.actorUserId,
      null,
      input.ipAddress,
      input.userAgent,
      {
        invitationId: entity.id,
        email: entity.email,
        assignedRoles: entity.assignedRoles,
        expiresAt: entity.expiresAt,
        reason: entity.reason
      }
    );
    return {
      invitation: this.toPublicStaffInvitation(entity),
      rawToken
    };
  }
  async listStaffInvitations(filters) {
    const nowIso = new Date(this.getNowMs()).toISOString();
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE staff_invitations
            SET status = 'EXPIRED', updated_at = $1
          WHERE status = 'PENDING' AND expires_at <= $1`,
        [nowIso]
      );
      const res = await query(
        "SELECT * FROM staff_invitations ORDER BY created_at DESC LIMIT 200"
      );
      return res.rows.map((r) => this.toPublicStaffInvitation(mapStaffInvitationRow(r))).filter((inv) => !filters?.status || filters.status === "ALL" || inv.status === filters.status);
    }
    this.ensureMemorySeeded();
    const nowMs = this.getNowMs();
    for (const inv of this.staffInvitations.values()) {
      if (inv.status === "PENDING" /* PENDING */ && nowMs > new Date(inv.expiresAt).getTime()) {
        inv.status = "EXPIRED" /* EXPIRED */;
        inv.updatedAt = nowIso;
      }
    }
    return Array.from(this.staffInvitations.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((inv) => this.toPublicStaffInvitation(inv)).filter((inv) => !filters?.status || filters.status === "ALL" || inv.status === filters.status);
  }
  async resendStaffInvitation(invitationId, actorUserId, ipAddress, userAgent) {
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const nextExpiresAt = new Date(
      nowMs + _UserStore.DEFAULT_STAFF_INVITE_TTL_HOURS * 60 * 60 * 1e3
    ).toISOString();
    const rawToken = CryptoService.generateToken("sinv");
    const tokenHash = CryptoService.hashToken(rawToken);
    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query(
          "SELECT * FROM staff_invitations WHERE id = $1 FOR UPDATE",
          [invitationId]
        );
        const row = res.rows[0];
        if (!row) {
          throw new StaffDomainError("Staff invitation not found.", 404, "INVITATION_NOT_FOUND");
        }
        if (row.status === "ACCEPTED" /* ACCEPTED */) {
          throw new StaffDomainError(
            "Accepted invitations cannot be resent.",
            409,
            "INVITATION_ALREADY_ACCEPTED"
          );
        }
        if (row.status === "REVOKED" /* REVOKED */) {
          throw new StaffDomainError(
            "Revoked invitations cannot be resent. Create a new invitation instead.",
            409,
            "INVITATION_REVOKED"
          );
        }
        if (row.status !== "PENDING" /* PENDING */) {
          throw new StaffDomainError(
            "Expired invitations cannot be resent. Create a new invitation instead.",
            409,
            "INVITATION_EXPIRED"
          );
        }
        const nextRes = await client.query(
          `UPDATE staff_invitations
              SET token_hash = $2,
                  expires_at = $3,
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [invitationId, tokenHash, nextExpiresAt, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_INVITATION_RESENT",
          actorUserId,
          null,
          ipAddress,
          userAgent,
          {
            invitationId,
            email: row.email,
            expiresAt: nextExpiresAt
          }
        );
        return mapStaffInvitationRow(nextRes.rows[0]);
      });
      return {
        invitation: this.toPublicStaffInvitation(updated),
        rawToken
      };
    }
    this.ensureMemorySeeded();
    const inv = this.staffInvitations.get(invitationId);
    if (!inv) {
      throw new StaffDomainError("Staff invitation not found.", 404, "INVITATION_NOT_FOUND");
    }
    if (inv.status === "ACCEPTED" /* ACCEPTED */) {
      throw new StaffDomainError(
        "Accepted invitations cannot be resent.",
        409,
        "INVITATION_ALREADY_ACCEPTED"
      );
    }
    if (inv.status === "REVOKED" /* REVOKED */) {
      throw new StaffDomainError(
        "Revoked invitations cannot be resent. Create a new invitation instead.",
        409,
        "INVITATION_REVOKED"
      );
    }
    if (inv.status !== "PENDING" /* PENDING */) {
      throw new StaffDomainError(
        "Expired invitations cannot be resent. Create a new invitation instead.",
        409,
        "INVITATION_EXPIRED"
      );
    }
    inv.tokenHash = tokenHash;
    inv.expiresAt = nextExpiresAt;
    inv.updatedAt = nowIso;
    await this.recordSecurityEvent(
      "STAFF_INVITATION_RESENT",
      actorUserId,
      null,
      ipAddress,
      userAgent,
      {
        invitationId: inv.id,
        email: inv.email,
        expiresAt: nextExpiresAt
      }
    );
    return {
      invitation: this.toPublicStaffInvitation(inv),
      rawToken
    };
  }
  async revokeStaffInvitation(invitationId, actorUserId, reason, ipAddress, userAgent) {
    const nowIso = new Date(this.getNowMs()).toISOString();
    const cleanReason = typeof reason === "string" && reason.trim().length > 0 ? reason.trim().slice(0, 500) : null;
    if (isDatabaseConfigured()) {
      const updated = await withTransaction(async (client) => {
        const res = await client.query(
          "SELECT * FROM staff_invitations WHERE id = $1 FOR UPDATE",
          [invitationId]
        );
        const row = res.rows[0];
        if (!row) {
          throw new StaffDomainError("Staff invitation not found.", 404, "INVITATION_NOT_FOUND");
        }
        if (row.status === "ACCEPTED" /* ACCEPTED */) {
          throw new StaffDomainError(
            "Accepted invitations cannot be revoked. Suspend or deactivate the staff account instead.",
            409,
            "INVITATION_ALREADY_ACCEPTED"
          );
        }
        if (row.status === "REVOKED" /* REVOKED */) {
          throw new StaffDomainError(
            "This invitation has already been revoked.",
            409,
            "INVITATION_ALREADY_REVOKED"
          );
        }
        const nextRes = await client.query(
          `UPDATE staff_invitations
              SET status = 'REVOKED',
                  revoked_by = $2,
                  revoked_at = $3,
                  reason = COALESCE($4, reason),
                  updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [invitationId, actorUserId, nowIso, cleanReason]
        );
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_INVITATION_REVOKED",
          actorUserId,
          null,
          ipAddress,
          userAgent,
          {
            invitationId,
            email: row.email,
            reason: cleanReason
          }
        );
        return mapStaffInvitationRow(nextRes.rows[0]);
      });
      return this.toPublicStaffInvitation(updated);
    }
    this.ensureMemorySeeded();
    const inv = this.staffInvitations.get(invitationId);
    if (!inv) {
      throw new StaffDomainError("Staff invitation not found.", 404, "INVITATION_NOT_FOUND");
    }
    if (inv.status === "ACCEPTED" /* ACCEPTED */) {
      throw new StaffDomainError(
        "Accepted invitations cannot be revoked. Suspend or deactivate the staff account instead.",
        409,
        "INVITATION_ALREADY_ACCEPTED"
      );
    }
    if (inv.status === "REVOKED" /* REVOKED */) {
      throw new StaffDomainError(
        "This invitation has already been revoked.",
        409,
        "INVITATION_ALREADY_REVOKED"
      );
    }
    inv.status = "REVOKED" /* REVOKED */;
    inv.revokedBy = actorUserId;
    inv.revokedAt = nowIso;
    if (cleanReason) inv.reason = cleanReason;
    inv.updatedAt = nowIso;
    await this.recordSecurityEvent(
      "STAFF_INVITATION_REVOKED",
      actorUserId,
      null,
      ipAddress,
      userAgent,
      {
        invitationId: inv.id,
        email: inv.email,
        reason: cleanReason
      }
    );
    return this.toPublicStaffInvitation(inv);
  }
  async inspectStaffInvitationToken(rawToken) {
    if (!rawToken || typeof rawToken !== "string" || !rawToken.trim()) {
      return { valid: false };
    }
    const tokenHash = CryptoService.hashToken(rawToken.trim());
    const nowMs = this.getNowMs();
    let inv;
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM staff_invitations WHERE token_hash = $1 LIMIT 1",
        [tokenHash]
      );
      inv = res.rows[0] ? mapStaffInvitationRow(res.rows[0]) : void 0;
    } else {
      this.ensureMemorySeeded();
      for (const candidate of this.staffInvitations.values()) {
        if (candidate.tokenHash === tokenHash) {
          inv = candidate;
          break;
        }
      }
    }
    if (!inv || inv.status !== "PENDING" /* PENDING */) {
      return { valid: false };
    }
    if (nowMs > new Date(inv.expiresAt).getTime()) {
      return { valid: false };
    }
    return {
      valid: true,
      invitation: {
        firstName: inv.firstName,
        lastName: inv.lastName,
        maskedEmail: maskEmailAddress(inv.email),
        assignedRoles: [...inv.assignedRoles],
        expiresAt: inv.expiresAt
      }
    };
  }
  async acceptStaffInvitation(input) {
    if (!input.token || typeof input.token !== "string" || !input.token.trim()) {
      throw new StaffDomainError(
        "This staff invitation link is invalid or has expired.",
        400,
        "INVALID_OR_EXPIRED_INVITATION"
      );
    }
    const passwordValidation = CryptoService.validatePasswordStrength(input.password);
    if (!passwordValidation.isValid) {
      throw new StaffDomainError(passwordValidation.errors.join(". "), 400, "WEAK_PASSWORD");
    }
    const tokenHash = CryptoService.hashToken(input.token.trim());
    const nowMs = this.getNowMs();
    const nowIso = new Date(nowMs).toISOString();
    const authTransport = input.authTransport ?? "bearer";
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [
          _UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID
        ]);
        const invRes = await client.query(
          "SELECT * FROM staff_invitations WHERE token_hash = $1 FOR UPDATE",
          [tokenHash]
        );
        const invRow = invRes.rows[0];
        if (!invRow || invRow.status !== "PENDING" /* PENDING */) {
          throw new StaffDomainError(
            "This staff invitation link is invalid or has expired.",
            400,
            "INVALID_OR_EXPIRED_INVITATION"
          );
        }
        const inv2 = mapStaffInvitationRow(invRow);
        if (nowMs > new Date(inv2.expiresAt).getTime()) {
          await client.query(
            `UPDATE staff_invitations SET status = 'EXPIRED', updated_at = $2 WHERE id = $1`,
            [inv2.id, nowIso]
          );
          throw new StaffDomainError(
            "This staff invitation link is invalid or has expired.",
            400,
            "INVALID_OR_EXPIRED_INVITATION"
          );
        }
        const assignedRoles2 = this.assertAssignableRolesInput(inv2.assignedRoles);
        const permissions2 = RbacService.getPermissionsForRoles(assignedRoles2);
        const existingUserRes = await client.query(
          "SELECT id, account_type FROM users WHERE email = $1 LIMIT 1",
          [inv2.email]
        );
        if (existingUserRes.rows[0]) {
          if (existingUserRes.rows[0].account_type !== "STAFF" /* STAFF */) {
            throw new StaffDomainError(
              "Customer accounts cannot be promoted to staff.",
              409,
              "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
            );
          }
          throw new StaffDomainError(
            "A staff account with this email address already exists.",
            409,
            "STAFF_ACCOUNT_EXISTS"
          );
        }
        const firstName2 = (input.firstName?.trim() || inv2.firstName).slice(0, 100);
        const lastName2 = (input.lastName?.trim() || inv2.lastName).slice(0, 100);
        const phoneSource2 = input.phone?.trim() || inv2.phone || "+2348000000000";
        const normalizedPhone2 = CryptoService.normalizePhone(phoneSource2, "+234");
        const userId2 = CryptoService.generateId("usr");
        const passwordHash = CryptoService.hashPassword(input.password);
        const insertedUserRes = await client.query(
          `INSERT INTO users (
             id, first_name, last_name, email, phone, country, country_code, timezone, locale,
             password_hash, account_type, status, roles, permissions, failed_login_attempts, locked_until,
             email_verified_at, phone_verified_at, last_login_at, last_password_change_at,
             terms_accepted_at, terms_version, invited_by, invited_at, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, 'NG', '+234', 'Africa/Lagos', 'en',
             $6, 'STAFF', 'ACTIVE', $7::text[], $8::text[], 0, NULL,
             $9, NULL, $9, $9,
             $9, '2026.1', $10, $11, $9, $9
           )
           RETURNING *`,
          [
            userId2,
            firstName2,
            lastName2,
            inv2.email,
            normalizedPhone2,
            passwordHash,
            assignedRoles2,
            permissions2,
            nowIso,
            inv2.invitedBy,
            inv2.createdAt
          ]
        );
        const newUser2 = mapUserRow(insertedUserRes.rows[0]);
        const updatedInvRes = await client.query(
          `UPDATE staff_invitations
              SET status = 'ACCEPTED',
                  accepted_user_id = $2,
                  accepted_at = $3,
                  updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [inv2.id, newUser2.id, nowIso]
        );
        if (input.revokePreviousRawToken) {
          const prevHash = CryptoService.hashToken(input.revokePreviousRawToken);
          await client.query(
            "UPDATE user_sessions SET is_revoked = TRUE WHERE token_hash = $1 AND is_revoked = FALSE",
            [prevHash]
          );
        }
        const issued2 = this.buildNewSessionRecord(
          newUser2.id,
          authTransport,
          input.ipAddress,
          input.userAgent
        );
        const { session, rawToken } = issued2;
        await client.query(
          `INSERT INTO user_sessions
             (id, user_id, token_hash, csrf_token, auth_transport, ip_address, user_agent, created_at, last_active_at, expires_at, absolute_expires_at, is_revoked)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, FALSE)`,
          [
            session.id,
            session.userId,
            session.tokenHash,
            session.csrfToken,
            session.authTransport,
            session.ipAddress || null,
            session.userAgent || null,
            session.createdAt,
            session.lastActiveAt,
            session.expiresAt,
            session.absoluteExpiresAt
          ]
        );
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_INVITATION_ACCEPTED",
          newUser2.id,
          newUser2.id,
          input.ipAddress,
          input.userAgent,
          {
            invitationId: inv2.id,
            invitedBy: inv2.invitedBy,
            assignedRoles: assignedRoles2
          }
        );
        return {
          user: this.toPublicProfile(newUser2),
          session,
          rawToken,
          invitation: this.toPublicStaffInvitation(mapStaffInvitationRow(updatedInvRes.rows[0]))
        };
      });
    }
    this.ensureMemorySeeded();
    let inv;
    for (const candidate of this.staffInvitations.values()) {
      if (candidate.tokenHash === tokenHash) {
        inv = candidate;
        break;
      }
    }
    if (!inv || inv.status !== "PENDING" /* PENDING */) {
      throw new StaffDomainError(
        "This staff invitation link is invalid or has expired.",
        400,
        "INVALID_OR_EXPIRED_INVITATION"
      );
    }
    if (nowMs > new Date(inv.expiresAt).getTime()) {
      inv.status = "EXPIRED" /* EXPIRED */;
      inv.updatedAt = nowIso;
      throw new StaffDomainError(
        "This staff invitation link is invalid or has expired.",
        400,
        "INVALID_OR_EXPIRED_INVITATION"
      );
    }
    const assignedRoles = this.assertAssignableRolesInput(inv.assignedRoles);
    const permissions = RbacService.getPermissionsForRoles(assignedRoles);
    for (const u of this.users.values()) {
      if (u.email === inv.email) {
        if (u.accountType !== "STAFF" /* STAFF */) {
          throw new StaffDomainError(
            "Customer accounts cannot be promoted to staff.",
            409,
            "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
          );
        }
        throw new StaffDomainError(
          "A staff account with this email address already exists.",
          409,
          "STAFF_ACCOUNT_EXISTS"
        );
      }
    }
    const firstName = (input.firstName?.trim() || inv.firstName).slice(0, 100);
    const lastName = (input.lastName?.trim() || inv.lastName).slice(0, 100);
    const phoneSource = input.phone?.trim() || inv.phone || "+2348000000000";
    const normalizedPhone = CryptoService.normalizePhone(phoneSource, "+234");
    const userId = CryptoService.generateId("usr");
    const newUser = {
      id: userId,
      firstName,
      lastName,
      email: inv.email,
      phone: normalizedPhone,
      country: "NG",
      countryCode: "+234",
      timezone: "Africa/Lagos",
      locale: "en",
      passwordHash: CryptoService.hashPassword(input.password),
      accountType: "STAFF" /* STAFF */,
      status: "ACTIVE" /* ACTIVE */,
      roles: assignedRoles,
      permissions,
      failedLoginAttempts: 0,
      lockedUntil: null,
      emailVerifiedAt: nowIso,
      phoneVerifiedAt: null,
      lastLoginAt: nowIso,
      lastPasswordChangeAt: nowIso,
      termsAcceptedAt: nowIso,
      termsVersion: "2026.1",
      invitedBy: inv.invitedBy,
      invitedAt: inv.createdAt,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    inv.status = "ACCEPTED" /* ACCEPTED */;
    inv.acceptedUserId = newUser.id;
    inv.acceptedAt = nowIso;
    inv.updatedAt = nowIso;
    this.users.set(newUser.id, newUser);
    if (input.revokePreviousRawToken) {
      const prevHash = CryptoService.hashToken(input.revokePreviousRawToken);
      for (const existingSession of this.sessions.values()) {
        if (existingSession.tokenHash === prevHash && !existingSession.isRevoked) {
          existingSession.isRevoked = true;
        }
      }
    }
    const issued = this.buildNewSessionRecord(
      newUser.id,
      authTransport,
      input.ipAddress,
      input.userAgent
    );
    this.sessions.set(issued.session.id, issued.session);
    await this.recordSecurityEvent(
      "STAFF_INVITATION_ACCEPTED",
      newUser.id,
      newUser.id,
      input.ipAddress,
      input.userAgent,
      {
        invitationId: inv.id,
        invitedBy: inv.invitedBy,
        assignedRoles
      }
    );
    return {
      user: this.toPublicProfile(newUser),
      session: issued.session,
      rawToken: issued.rawToken,
      invitation: this.toPublicStaffInvitation(inv)
    };
  }
  async updateStaffRoles(input) {
    const nextRoles = this.assertAssignableRolesInput(input.roles);
    const nextPermissions = RbacService.getPermissionsForRoles(nextRoles);
    const nowIso = new Date(this.getNowMs()).toISOString();
    const cleanReason = typeof input.reason === "string" && input.reason.trim().length > 0 ? input.reason.trim().slice(0, 500) : null;
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [
          _UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID
        ]);
        const targetRes = await client.query(
          "SELECT * FROM users WHERE id = $1 FOR UPDATE",
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
        }
        const target2 = mapUserRow(targetRes.rows[0]);
        if (target2.accountType !== "STAFF" /* STAFF */) {
          throw new StaffDomainError(
            "Customer accounts cannot be managed or promoted through staff endpoints.",
            403,
            "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
          );
        }
        if (target2.status === "DEACTIVATED" /* DEACTIVATED */) {
          throw new StaffDomainError(
            "Deactivated staff accounts cannot have their roles modified.",
            409,
            "STAFF_ACCOUNT_DEACTIVATED"
          );
        }
        const wasSuperAdmin2 = target2.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */);
        if (wasSuperAdmin2 && input.actorUserId === target2.id) {
          throw new StaffDomainError(
            "You cannot remove your own SUPER_ADMIN role.",
            403,
            "SELF_ROLE_DEMOTION_FORBIDDEN"
          );
        }
        if (wasSuperAdmin2 && target2.status === "ACTIVE" /* ACTIVE */) {
          const superAdmins = await client.query(
            `SELECT id FROM users
              WHERE account_type = 'STAFF'
                AND status = 'ACTIVE'
                AND 'SUPER_ADMIN' = ANY(roles)
              FOR UPDATE`
          );
          if (superAdmins.rows.length <= 1) {
            throw new StaffDomainError(
              "Cannot remove SUPER_ADMIN role from the last active SUPER_ADMIN account.",
              409,
              "LAST_SUPER_ADMIN_PROTECTED"
            );
          }
        }
        const previousRoles2 = [...target2.roles];
        const rolesRemoved2 = previousRoles2.some((r) => !nextRoles.includes(r));
        const updatedRes = await client.query(
          `UPDATE users
              SET roles = $2::text[],
                  permissions = $3::text[],
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [target2.id, nextRoles, nextPermissions, nowIso]
        );
        let sessionsRevoked2 = 0;
        if (rolesRemoved2) {
          const revokeRes = await client.query(
            `UPDATE user_sessions
                SET is_revoked = TRUE
              WHERE user_id = $1 AND is_revoked = FALSE`,
            [target2.id]
          );
          sessionsRevoked2 = revokeRes.rowCount || 0;
        }
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_ROLES_UPDATED",
          input.actorUserId,
          target2.id,
          input.ipAddress,
          input.userAgent,
          {
            previousRoles: previousRoles2,
            newRoles: nextRoles,
            sessionsRevoked: sessionsRevoked2,
            reason: cleanReason
          }
        );
        const activeCountRes = await client.query(
          `SELECT COUNT(*)::text AS count
             FROM user_sessions
            WHERE user_id = $1 AND is_revoked = FALSE AND expires_at > $2 AND absolute_expires_at > $2`,
          [target2.id, nowIso]
        );
        return {
          staff: this.toStaffMemberSummary(
            mapUserRow(updatedRes.rows[0]),
            Number(activeCountRes.rows[0]?.count || 0)
          ),
          sessionsRevoked: sessionsRevoked2
        };
      });
    }
    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
    }
    if (target.accountType !== "STAFF" /* STAFF */) {
      throw new StaffDomainError(
        "Customer accounts cannot be managed or promoted through staff endpoints.",
        403,
        "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
      );
    }
    if (target.status === "DEACTIVATED" /* DEACTIVATED */) {
      throw new StaffDomainError(
        "Deactivated staff accounts cannot have their roles modified.",
        409,
        "STAFF_ACCOUNT_DEACTIVATED"
      );
    }
    const wasSuperAdmin = target.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */);
    if (wasSuperAdmin && input.actorUserId === target.id) {
      throw new StaffDomainError(
        "You cannot remove your own SUPER_ADMIN role.",
        403,
        "SELF_ROLE_DEMOTION_FORBIDDEN"
      );
    }
    if (wasSuperAdmin && target.status === "ACTIVE" /* ACTIVE */) {
      if (this.countActiveSuperAdminsMemory() <= 1) {
        throw new StaffDomainError(
          "Cannot remove SUPER_ADMIN role from the last active SUPER_ADMIN account.",
          409,
          "LAST_SUPER_ADMIN_PROTECTED"
        );
      }
    }
    const previousRoles = [...target.roles];
    const rolesRemoved = previousRoles.some((r) => !nextRoles.includes(r));
    target.roles = [...nextRoles];
    target.permissions = [...nextPermissions];
    target.updatedAt = nowIso;
    const sessionsRevoked = rolesRemoved ? this.revokeUserSessionsSyncMemory(target.id) : 0;
    await this.recordSecurityEvent(
      "STAFF_ROLES_UPDATED",
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        previousRoles,
        newRoles: nextRoles,
        sessionsRevoked,
        reason: cleanReason
      }
    );
    return {
      staff: this.toStaffMemberSummary(target, this.countActiveSessionsMemory(target.id)),
      sessionsRevoked
    };
  }
  async suspendStaffUser(input) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 5 || cleanReason.length > 500) {
      throw new StaffDomainError(
        "A suspension reason (5 to 500 characters) is required.",
        400,
        "REASON_REQUIRED"
      );
    }
    if (input.actorUserId === input.targetUserId) {
      throw new StaffDomainError(
        "You cannot suspend your own administrator account.",
        403,
        "SELF_LIFECYCLE_ACTION_FORBIDDEN"
      );
    }
    const nowIso = new Date(this.getNowMs()).toISOString();
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [
          _UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID
        ]);
        const targetRes = await client.query(
          "SELECT * FROM users WHERE id = $1 FOR UPDATE",
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
        }
        const target2 = mapUserRow(targetRes.rows[0]);
        if (target2.accountType !== "STAFF" /* STAFF */) {
          throw new StaffDomainError(
            "Customer accounts cannot be managed through staff lifecycle endpoints.",
            403,
            "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
          );
        }
        if (target2.status === "DEACTIVATED" /* DEACTIVATED */) {
          throw new StaffDomainError(
            "Deactivated staff accounts cannot be suspended.",
            409,
            "STAFF_ACCOUNT_DEACTIVATED"
          );
        }
        if (target2.status === "SUSPENDED" /* SUSPENDED */) {
          throw new StaffDomainError(
            "This staff account is already suspended.",
            409,
            "STAFF_ALREADY_SUSPENDED"
          );
        }
        if (target2.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */) && target2.status === "ACTIVE" /* ACTIVE */) {
          const superAdmins = await client.query(
            `SELECT id FROM users
              WHERE account_type = 'STAFF'
                AND status = 'ACTIVE'
                AND 'SUPER_ADMIN' = ANY(roles)
              FOR UPDATE`
          );
          if (superAdmins.rows.length <= 1) {
            throw new StaffDomainError(
              "Cannot suspend the last active SUPER_ADMIN account.",
              409,
              "LAST_SUPER_ADMIN_PROTECTED"
            );
          }
        }
        const updatedRes = await client.query(
          `UPDATE users
              SET status = 'SUSPENDED',
                  suspended_at = $2,
                  suspended_by = $3,
                  suspension_reason = $4,
                  updated_at = $2
            WHERE id = $1
            RETURNING *`,
          [target2.id, nowIso, input.actorUserId, cleanReason]
        );
        const revokeRes = await client.query(
          `UPDATE user_sessions
              SET is_revoked = TRUE
            WHERE user_id = $1 AND is_revoked = FALSE`,
          [target2.id]
        );
        const sessionsRevoked2 = revokeRes.rowCount || 0;
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_SUSPENDED",
          input.actorUserId,
          target2.id,
          input.ipAddress,
          input.userAgent,
          {
            reason: cleanReason,
            sessionsRevoked: sessionsRevoked2,
            targetRoles: target2.roles
          }
        );
        return {
          staff: this.toStaffMemberSummary(mapUserRow(updatedRes.rows[0]), 0),
          sessionsRevoked: sessionsRevoked2
        };
      });
    }
    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
    }
    if (target.accountType !== "STAFF" /* STAFF */) {
      throw new StaffDomainError(
        "Customer accounts cannot be managed through staff lifecycle endpoints.",
        403,
        "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
      );
    }
    if (target.status === "DEACTIVATED" /* DEACTIVATED */) {
      throw new StaffDomainError(
        "Deactivated staff accounts cannot be suspended.",
        409,
        "STAFF_ACCOUNT_DEACTIVATED"
      );
    }
    if (target.status === "SUSPENDED" /* SUSPENDED */) {
      throw new StaffDomainError(
        "This staff account is already suspended.",
        409,
        "STAFF_ALREADY_SUSPENDED"
      );
    }
    if (target.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */) && target.status === "ACTIVE" /* ACTIVE */) {
      if (this.countActiveSuperAdminsMemory() <= 1) {
        throw new StaffDomainError(
          "Cannot suspend the last active SUPER_ADMIN account.",
          409,
          "LAST_SUPER_ADMIN_PROTECTED"
        );
      }
    }
    target.status = "SUSPENDED" /* SUSPENDED */;
    target.suspendedAt = nowIso;
    target.suspendedBy = input.actorUserId;
    target.suspensionReason = cleanReason;
    target.updatedAt = nowIso;
    const sessionsRevoked = this.revokeUserSessionsSyncMemory(target.id);
    await this.recordSecurityEvent(
      "STAFF_SUSPENDED",
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        reason: cleanReason,
        sessionsRevoked,
        targetRoles: target.roles
      }
    );
    return {
      staff: this.toStaffMemberSummary(target, 0),
      sessionsRevoked
    };
  }
  async reactivateStaffUser(input) {
    const cleanReason = typeof input.reason === "string" && input.reason.trim().length > 0 ? input.reason.trim().slice(0, 500) : null;
    const nowIso = new Date(this.getNowMs()).toISOString();
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [
          _UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID
        ]);
        const targetRes = await client.query(
          "SELECT * FROM users WHERE id = $1 FOR UPDATE",
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
        }
        const target2 = mapUserRow(targetRes.rows[0]);
        if (target2.accountType !== "STAFF" /* STAFF */) {
          throw new StaffDomainError(
            "Customer accounts cannot be managed through staff lifecycle endpoints.",
            403,
            "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
          );
        }
        if (target2.status === "DEACTIVATED" /* DEACTIVATED */) {
          throw new StaffDomainError(
            "Permanently deactivated staff accounts cannot be reactivated.",
            409,
            "STAFF_ACCOUNT_DEACTIVATED"
          );
        }
        if (target2.status === "ACTIVE" /* ACTIVE */) {
          throw new StaffDomainError(
            "This staff account is already active.",
            409,
            "STAFF_ALREADY_ACTIVE"
          );
        }
        const updatedRes = await client.query(
          `UPDATE users
              SET status = 'ACTIVE',
                  failed_login_attempts = 0,
                  locked_until = NULL,
                  suspended_at = NULL,
                  suspended_by = NULL,
                  suspension_reason = NULL,
                  updated_at = $2
            WHERE id = $1
            RETURNING *`,
          [target2.id, nowIso]
        );
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_REACTIVATED",
          input.actorUserId,
          target2.id,
          input.ipAddress,
          input.userAgent,
          {
            previousStatus: target2.status,
            reason: cleanReason
          }
        );
        return {
          staff: this.toStaffMemberSummary(mapUserRow(updatedRes.rows[0]), 0)
        };
      });
    }
    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
    }
    if (target.accountType !== "STAFF" /* STAFF */) {
      throw new StaffDomainError(
        "Customer accounts cannot be managed through staff lifecycle endpoints.",
        403,
        "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
      );
    }
    if (target.status === "DEACTIVATED" /* DEACTIVATED */) {
      throw new StaffDomainError(
        "Permanently deactivated staff accounts cannot be reactivated.",
        409,
        "STAFF_ACCOUNT_DEACTIVATED"
      );
    }
    if (target.status === "ACTIVE" /* ACTIVE */) {
      throw new StaffDomainError(
        "This staff account is already active.",
        409,
        "STAFF_ALREADY_ACTIVE"
      );
    }
    const previousStatus = target.status;
    target.status = "ACTIVE" /* ACTIVE */;
    target.failedLoginAttempts = 0;
    target.lockedUntil = null;
    target.suspendedAt = null;
    target.suspendedBy = null;
    target.suspensionReason = null;
    target.updatedAt = nowIso;
    await this.recordSecurityEvent(
      "STAFF_REACTIVATED",
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        previousStatus,
        reason: cleanReason
      }
    );
    return {
      staff: this.toStaffMemberSummary(target, this.countActiveSessionsMemory(target.id))
    };
  }
  async deactivateStaffUser(input) {
    const cleanReason = (input.reason || "").trim();
    if (cleanReason.length < 5 || cleanReason.length > 500) {
      throw new StaffDomainError(
        "A deactivation reason (5 to 500 characters) is required.",
        400,
        "REASON_REQUIRED"
      );
    }
    if (input.actorUserId === input.targetUserId) {
      throw new StaffDomainError(
        "You cannot deactivate your own administrator account.",
        403,
        "SELF_LIFECYCLE_ACTION_FORBIDDEN"
      );
    }
    const nowIso = new Date(this.getNowMs()).toISOString();
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [
          _UserStore.STAFF_LIFECYCLE_ADVISORY_LOCK_ID
        ]);
        const targetRes = await client.query(
          "SELECT * FROM users WHERE id = $1 FOR UPDATE",
          [input.targetUserId]
        );
        if (!targetRes.rows[0]) {
          throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
        }
        const target2 = mapUserRow(targetRes.rows[0]);
        if (target2.accountType !== "STAFF" /* STAFF */) {
          throw new StaffDomainError(
            "Customer accounts cannot be managed through staff lifecycle endpoints.",
            403,
            "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
          );
        }
        if (target2.status === "DEACTIVATED" /* DEACTIVATED */) {
          throw new StaffDomainError(
            "This staff account is already deactivated.",
            409,
            "STAFF_ALREADY_DEACTIVATED"
          );
        }
        if (target2.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */) && target2.status === "ACTIVE" /* ACTIVE */) {
          const superAdmins = await client.query(
            `SELECT id FROM users
              WHERE account_type = 'STAFF'
                AND status = 'ACTIVE'
                AND 'SUPER_ADMIN' = ANY(roles)
              FOR UPDATE`
          );
          if (superAdmins.rows.length <= 1) {
            throw new StaffDomainError(
              "Cannot deactivate the last active SUPER_ADMIN account.",
              409,
              "LAST_SUPER_ADMIN_PROTECTED"
            );
          }
        }
        const updatedRes = await client.query(
          `UPDATE users
              SET status = 'DEACTIVATED',
                  deactivated_at = $2,
                  deactivated_by = $3,
                  deactivation_reason = $4,
                  updated_at = $2
            WHERE id = $1
            RETURNING *`,
          [target2.id, nowIso, input.actorUserId, cleanReason]
        );
        const revokeRes = await client.query(
          `UPDATE user_sessions
              SET is_revoked = TRUE
            WHERE user_id = $1 AND is_revoked = FALSE`,
          [target2.id]
        );
        const sessionsRevoked2 = revokeRes.rowCount || 0;
        await this.insertSecurityEventWithClient(
          client,
          "STAFF_DEACTIVATED",
          input.actorUserId,
          target2.id,
          input.ipAddress,
          input.userAgent,
          {
            reason: cleanReason,
            sessionsRevoked: sessionsRevoked2,
            targetRoles: target2.roles
          }
        );
        return {
          staff: this.toStaffMemberSummary(mapUserRow(updatedRes.rows[0]), 0),
          sessionsRevoked: sessionsRevoked2
        };
      });
    }
    this.ensureMemorySeeded();
    const target = this.users.get(input.targetUserId);
    if (!target) {
      throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
    }
    if (target.accountType !== "STAFF" /* STAFF */) {
      throw new StaffDomainError(
        "Customer accounts cannot be managed through staff lifecycle endpoints.",
        403,
        "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
      );
    }
    if (target.status === "DEACTIVATED" /* DEACTIVATED */) {
      throw new StaffDomainError(
        "This staff account is already deactivated.",
        409,
        "STAFF_ALREADY_DEACTIVATED"
      );
    }
    if (target.roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */) && target.status === "ACTIVE" /* ACTIVE */) {
      if (this.countActiveSuperAdminsMemory() <= 1) {
        throw new StaffDomainError(
          "Cannot deactivate the last active SUPER_ADMIN account.",
          409,
          "LAST_SUPER_ADMIN_PROTECTED"
        );
      }
    }
    target.status = "DEACTIVATED" /* DEACTIVATED */;
    target.deactivatedAt = nowIso;
    target.deactivatedBy = input.actorUserId;
    target.deactivationReason = cleanReason;
    target.updatedAt = nowIso;
    const sessionsRevoked = this.revokeUserSessionsSyncMemory(target.id);
    await this.recordSecurityEvent(
      "STAFF_DEACTIVATED",
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        reason: cleanReason,
        sessionsRevoked,
        targetRoles: target.roles
      }
    );
    return {
      staff: this.toStaffMemberSummary(target, 0),
      sessionsRevoked
    };
  }
  async revokeStaffSessions(input) {
    const cleanReason = typeof input.reason === "string" && input.reason.trim().length > 0 ? input.reason.trim().slice(0, 500) : null;
    const target = await this.findById(input.targetUserId);
    if (!target) {
      throw new StaffDomainError("Staff account not found.", 404, "STAFF_NOT_FOUND");
    }
    if (target.accountType !== "STAFF" /* STAFF */) {
      throw new StaffDomainError(
        "Customer accounts cannot be managed through staff endpoints.",
        403,
        "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
      );
    }
    const sessionsRevoked = await this.revokeAllUserSessions(target.id, input.excludeSessionId);
    await this.recordSecurityEvent(
      "STAFF_SESSIONS_REVOKED",
      input.actorUserId,
      target.id,
      input.ipAddress,
      input.userAgent,
      {
        sessionsRevoked,
        excludedCurrentSession: Boolean(input.excludeSessionId),
        reason: cleanReason
      }
    );
    return { sessionsRevoked };
  }
  // ==========================================
  // SERIALIZATION & SANITIZATION
  // ==========================================
  toPublicProfile(user) {
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      country: user.country,
      countryCode: user.countryCode,
      timezone: user.timezone,
      locale: user.locale,
      accountType: user.accountType,
      status: user.status,
      roles: user.roles,
      permissions: user.permissions,
      emailVerified: Boolean(user.emailVerifiedAt),
      phoneVerified: Boolean(user.phoneVerifiedAt),
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt
    };
  }
};
var userStore = new UserStore();

// server/services/sessionCookie.ts
var import_crypto2 = __toESM(require("crypto"), 1);
var SESSION_COOKIE_NAME = "bf_session";
var SESSION_COOKIE_PATH = "/api";
var CSRF_HEADER_NAME = "x-csrf-token";
function parseCookieHeader(cookieHeader) {
  const out = /* @__PURE__ */ Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== "string") {
    return out;
  }
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const eqIndex = pair.indexOf("=");
    if (eqIndex <= 0) continue;
    const rawName = pair.slice(0, eqIndex).trim();
    if (!rawName || rawName === "__proto__" || rawName === "constructor" || rawName === "prototype") {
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
function extractSessionCookie(req) {
  const cookies = parseCookieHeader(req.headers.cookie);
  const raw = cookies[SESSION_COOKIE_NAME];
  if (!raw || typeof raw !== "string") return void 0;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : void 0;
}
function isRequestHttps(req) {
  if (req.secure) return true;
  const forwardedProto = req.headers["x-forwarded-proto"];
  if (typeof forwardedProto === "string") {
    const first = forwardedProto.split(",")[0]?.trim().toLowerCase();
    if (first === "https") return true;
  }
  return false;
}
var VALID_HOST_PATTERN = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;
function isProxyTrusted(req) {
  if (Boolean(process.env.VERCEL)) return true;
  try {
    const setting = req.app?.get?.("trust proxy");
    return Boolean(setting);
  } catch {
    return false;
  }
}
function resolveRequestHost(req) {
  const forwardedHost = isProxyTrusted(req) ? req.headers["x-forwarded-host"] : void 0;
  const rawHost = typeof forwardedHost === "string" && forwardedHost.trim() ? forwardedHost.split(",")[0].trim() : (req.headers.host || "").trim();
  const normalized = rawHost.toLowerCase();
  if (!normalized || !VALID_HOST_PATTERN.test(normalized)) {
    return "";
  }
  return normalized;
}
function resolveCookiePolicy(req) {
  const isProd = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const https = isRequestHttps(req);
  const host = resolveRequestHost(req);
  const rawSameSite = process.env.COOKIE_SAMESITE?.trim().toLowerCase();
  let sameSite = "Lax";
  if (rawSameSite === "strict") {
    sameSite = "Strict";
  } else if (rawSameSite === "none") {
    sameSite = "None";
  } else if (rawSameSite === "lax") {
    sameSite = "Lax";
  } else if (!isProd && https && host.endsWith(".run.app")) {
    sameSite = "None";
  }
  const explicitSecure = process.env.COOKIE_SECURE?.trim().toLowerCase();
  let secure = isProd || https || sameSite === "None";
  if (explicitSecure === "true" || explicitSecure === "1") {
    secure = true;
  } else if (explicitSecure === "false" || explicitSecure === "0") {
    if (!isProd && sameSite !== "None") {
      secure = false;
    }
  }
  if (sameSite === "None") {
    secure = true;
  }
  const rawDomain = process.env.COOKIE_DOMAIN?.trim();
  const domain = rawDomain && /^[a-z0-9.-]+$/i.test(rawDomain) && !rawDomain.startsWith(".") && rawDomain.includes(".") ? rawDomain : void 0;
  return {
    name: SESSION_COOKIE_NAME,
    path: SESSION_COOKIE_PATH,
    domain,
    httpOnly: true,
    secure,
    sameSite,
    partitioned: sameSite === "None" && secure
  };
}
function serializeSetCookie(policy, value, maxAgeSeconds, expiresDate) {
  const parts = [
    `${policy.name}=${encodeURIComponent(value)}`,
    `Path=${policy.path}`,
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    `Expires=${expiresDate.toUTCString()}`,
    "HttpOnly",
    `SameSite=${policy.sameSite}`
  ];
  if (policy.domain) {
    parts.push(`Domain=${policy.domain}`);
  }
  if (policy.secure) {
    parts.push("Secure");
  }
  if (policy.partitioned) {
    parts.push("Partitioned");
  }
  return parts.join("; ");
}
function appendSetCookieHeader(res, cookieHeader) {
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", cookieHeader);
    return;
  }
  if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", [...existing, cookieHeader]);
    return;
  }
  res.setHeader("Set-Cookie", [String(existing), cookieHeader]);
}
function setSessionCookie(req, res, rawSessionToken, expiresAtIso) {
  const policy = resolveCookiePolicy(req);
  const expiresDate = new Date(expiresAtIso);
  const maxAgeSeconds = Math.max(1, Math.floor((expiresDate.getTime() - Date.now()) / 1e3));
  const serialized = serializeSetCookie(policy, rawSessionToken, maxAgeSeconds, expiresDate);
  appendSetCookieHeader(res, serialized);
}
function clearSessionCookie(req, res) {
  const policy = resolveCookiePolicy(req);
  const serialized = serializeSetCookie(policy, "", 0, /* @__PURE__ */ new Date(0));
  appendSetCookieHeader(res, serialized);
}
function isBrowserAuthRequest(req) {
  const explicitClient = String(req.headers["x-auth-client"] || "").trim().toLowerCase();
  if (explicitClient === "browser" || explicitClient === "cookie") {
    return true;
  }
  if (explicitClient === "bearer" || explicitClient === "api") {
    return false;
  }
  const hasOrigin = typeof req.headers.origin === "string" && req.headers.origin.trim().length > 0;
  const hasSecFetchSite = typeof req.headers["sec-fetch-site"] === "string" && req.headers["sec-fetch-site"].trim().length > 0;
  if (hasOrigin || hasSecFetchSite) {
    return true;
  }
  if (extractSessionCookie(req)) {
    return true;
  }
  return false;
}
function normalizeExactOrigin(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*" || trimmed === "null") return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}
function isProductionOriginRuntime() {
  return process.env.NODE_ENV === "production" || (process.env.VERCEL_ENV || "").trim().toLowerCase() === "production";
}
function isTemporaryPreviewOrLocalHost(hostname) {
  const lower = hostname.toLowerCase();
  if (lower === "localhost" || lower === "127.0.0.1" || lower === "[::1]" || lower.endsWith(".localhost") || lower.endsWith(".local")) {
    return true;
  }
  if (/^ais-(?:dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(lower)) {
    return true;
  }
  if (lower.endsWith(".vercel.app")) {
    return true;
  }
  return false;
}
function resolveAllowedOrigins(req) {
  const allowed = /* @__PURE__ */ new Set();
  const isProd = isProductionOriginRuntime();
  const addOrigin = (value, options = {}) => {
    const normalized = normalizeExactOrigin(value);
    if (!normalized) return;
    if (isProd) {
      let parsed;
      try {
        parsed = new URL(normalized);
      } catch {
        return;
      }
      if (options.requireHttpsInProd && parsed.protocol !== "https:") {
        return;
      }
      if (options.rejectPreviewInProd && isTemporaryPreviewOrLocalHost(parsed.hostname)) {
        return;
      }
    }
    allowed.add(normalized);
  };
  const envAllowlist = [
    process.env.ALLOWED_ORIGINS || "",
    process.env.CORS_ALLOWED_ORIGINS || ""
  ].join(",").split(",");
  for (const item of envAllowlist) {
    addOrigin(item, { requireHttpsInProd: true, rejectPreviewInProd: true });
  }
  addOrigin(process.env.APP_BASE_URL, { requireHttpsInProd: true, rejectPreviewInProd: true });
  addOrigin(process.env.WEBAUTHN_ORIGIN, { requireHttpsInProd: true, rejectPreviewInProd: true });
  if (!isProd) {
    addOrigin(process.env.APP_URL);
  } else if (!process.env.APP_BASE_URL?.trim()) {
    addOrigin(process.env.APP_URL, { requireHttpsInProd: true, rejectPreviewInProd: true });
  }
  const vercelProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdUrl) {
    addOrigin(vercelProdUrl.startsWith("http") ? vercelProdUrl : `https://${vercelProdUrl}`, {
      requireHttpsInProd: true,
      rejectPreviewInProd: true
    });
  }
  if (!isProd) {
    const vercelUrl = process.env.VERCEL_URL?.trim();
    if (vercelUrl) {
      addOrigin(vercelUrl.startsWith("http") ? vercelUrl : `https://${vercelUrl}`);
    }
    const vercelBranchUrl = process.env.VERCEL_BRANCH_URL?.trim();
    if (vercelBranchUrl) {
      addOrigin(vercelBranchUrl.startsWith("http") ? vercelBranchUrl : `https://${vercelBranchUrl}`);
    }
  }
  const host = resolveRequestHost(req);
  if (host) {
    const hostnameOnly = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
    const isLocalHost = hostnameOnly === "localhost" || hostnameOnly === "127.0.0.1" || hostnameOnly === "[::1]";
    const isCloudRunPreviewHost = !isProd && Boolean(process.env.K_SERVICE?.trim()) && /^ais-(?:dev|pre)-[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/i.test(hostnameOnly);
    if (isRequestHttps(req) || isProd || isCloudRunPreviewHost) {
      addOrigin(`https://${host}`, { requireHttpsInProd: true, rejectPreviewInProd: false });
    }
    if (!isProd && isLocalHost) {
      addOrigin(`http://${host}`);
    }
  }
  return allowed;
}
function timingSafeTokenEqual(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) {
    import_crypto2.default.timingSafeEqual(b, b);
    return false;
  }
  return import_crypto2.default.timingSafeEqual(a, b);
}

// server/middleware/adminAuth.ts
function isAdminApiKeyBreakGlassEnabled() {
  return process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS?.trim().toLowerCase() === "true";
}
function getAdminApiKey() {
  const value = process.env.ADMIN_API_KEY?.trim();
  return value ? value : null;
}
function getAdminBreakGlassPolicySummary() {
  return {
    staffSessionRequired: true,
    breakGlassAvailable: isAdminApiKeyBreakGlassEnabled() && Boolean(getAdminApiKey())
  };
}
function keysMatch(provided, expected) {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  if (providedBuffer.length !== expectedBuffer.length) {
    import_crypto3.default.timingSafeEqual(expectedBuffer, expectedBuffer);
    return false;
  }
  return import_crypto3.default.timingSafeEqual(providedBuffer, expectedBuffer);
}
function readProvidedAdminKey(req) {
  const customHeader = req.headers["x-admin-key"];
  if (typeof customHeader === "string" && customHeader.trim()) {
    return customHeader.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string") return "";
  if (authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith("sess_")) return "";
    return token;
  }
  const trimmed = authHeader.trim();
  if (trimmed.startsWith("sess_")) return "";
  return trimmed;
}
function adminAccessState(provided) {
  const expected = getAdminApiKey();
  if (!expected) return "unconfigured";
  if (!provided || !keysMatch(provided, expected)) return "rejected";
  return "ok";
}
async function recordBreakGlassEvent(req, eventType, scope, metadata = {}) {
  try {
    const rawPath = req.originalUrl || req.path || "";
    const sanitizedPath = rawPath.split("?")[0].slice(0, 200);
    const clientIp = req.ip || req.socket?.remoteAddress;
    const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
    await userStore.recordSecurityEvent(eventType, null, null, clientIp, userAgent, {
      path: sanitizedPath,
      method: req.method,
      scope,
      ...metadata
    });
  } catch {
  }
}
async function authorizeAdminApiKeyBreakGlass(req, scope, options = {}) {
  const providedKey = typeof options.providedKey === "string" ? options.providedKey.trim() : readProvidedAdminKey(req);
  const action = options.action || `${req.method} ${(req.originalUrl || req.path || "").split("?")[0].slice(0, 120)}`;
  if (scope === "staff_management") {
    if (providedKey) {
      await recordBreakGlassEvent(req, "ADMIN_BREAK_GLASS_DENIED", scope, {
        action,
        reason: "FORBIDDEN_FOR_SCOPE"
      });
      return {
        status: "forbidden",
        code: "ADMIN_API_KEY_FORBIDDEN_FOR_SCOPE",
        message: "ADMIN_API_KEY cannot authorize staff management operations. Sign in with an active SUPER_ADMIN account."
      };
    }
    return { status: "unauthorized" };
  }
  if (!isAdminApiKeyBreakGlassEnabled()) {
    if (providedKey) {
      await recordBreakGlassEvent(req, "ADMIN_BREAK_GLASS_DENIED", scope, {
        action,
        reason: "BREAK_GLASS_DISABLED"
      });
      return {
        status: "forbidden",
        code: "ADMIN_API_KEY_BREAK_GLASS_DISABLED",
        message: "Emergency ADMIN_API_KEY break-glass access is disabled. Sign in with an authorized staff account."
      };
    }
    return { status: "unauthorized" };
  }
  const state = adminAccessState(providedKey);
  if (state === "unconfigured") {
    return { status: "unconfigured" };
  }
  if (state !== "ok") {
    if (providedKey) {
      await recordBreakGlassEvent(req, "ADMIN_BREAK_GLASS_DENIED", scope, {
        action,
        reason: "INVALID_ADMIN_KEY"
      });
    }
    return { status: "unauthorized" };
  }
  if (scope === "financial_mutation" || scope === "kyc_document_decrypt") {
    let activeSuperAdminExists;
    try {
      activeSuperAdminExists = await userStore.hasActiveSuperAdmin();
    } catch {
      throw new AppError(
        "Authentication service temporarily unavailable. Please try again shortly.",
        503,
        "AUTH_BACKEND_UNAVAILABLE"
      );
    }
    if (activeSuperAdminExists) {
      await recordBreakGlassEvent(req, "ADMIN_BREAK_GLASS_DENIED", scope, {
        action,
        reason: "SUPERSEDED_BY_ACTIVE_SUPER_ADMIN"
      });
      return {
        status: "forbidden",
        code: "ADMIN_API_KEY_SUPERSEDED",
        message: "ADMIN_API_KEY cannot authorize financial mutations or KYC document decryption once an active SUPER_ADMIN exists."
      };
    }
  }
  await recordBreakGlassEvent(req, "ADMIN_BREAK_GLASS_USED", scope, { action });
  req.adminActor = "BREAK_GLASS_ADMIN_KEY";
  return { status: "authorized" };
}
function resolvePrimaryRoleLabel(roles, preferredRole) {
  if (roles.includes("SUPER_ADMIN" /* SUPER_ADMIN */)) return "SUPER_ADMIN" /* SUPER_ADMIN */;
  if (roles.includes("ADMIN" /* ADMIN */)) return "ADMIN" /* ADMIN */;
  if (preferredRole && roles.includes(preferredRole)) return preferredRole;
  if (roles.includes("FINANCE" /* FINANCE */)) return "FINANCE" /* FINANCE */;
  if (roles.includes("COMPLIANCE" /* COMPLIANCE */)) return "COMPLIANCE" /* COMPLIANCE */;
  if (roles.includes("SUPPORT" /* SUPPORT */)) return "SUPPORT" /* SUPPORT */;
  return roles[0] || "CUSTOMER" /* CUSTOMER */;
}
async function resolveRbacSessionDetailed(req, predicate, preferredRole, res) {
  const hasExplicitAdminKeyHeader = typeof req.headers["x-admin-key"] === "string" && req.headers["x-admin-key"].trim().length > 0;
  if (hasExplicitAdminKeyHeader) {
    return { status: "unauthenticated" };
  }
  const authHeader = req.headers.authorization;
  const hasAuthHeader = typeof authHeader === "string" && authHeader.trim().length > 0;
  const sessionHeader = req.headers["x-session-id"];
  const hasSessionHeader = typeof sessionHeader === "string" && sessionHeader.trim().length > 0;
  let token;
  let transport;
  if (hasAuthHeader) {
    if (!authHeader.startsWith("Bearer ")) {
      return { status: "unauthenticated" };
    }
    const candidate = authHeader.slice(7).trim();
    if (!candidate.startsWith("sess_")) {
      return { status: "unauthenticated" };
    }
    token = candidate;
    transport = "bearer";
  } else if (hasSessionHeader) {
    const candidate = sessionHeader.trim();
    if (!candidate.startsWith("sess_")) {
      return { status: "unauthenticated" };
    }
    token = candidate;
    transport = "bearer";
  } else {
    const cookieToken = extractSessionCookie(req);
    if (!cookieToken) {
      return { status: "unauthenticated" };
    }
    token = cookieToken;
    transport = "cookie";
  }
  let validation;
  try {
    validation = await userStore.validateSession(token, transport);
  } catch {
    throw new AppError(
      "Authentication service temporarily unavailable. Please try again shortly.",
      503,
      "AUTH_BACKEND_UNAVAILABLE"
    );
  }
  if (validation.valid === false) {
    if (transport === "cookie" && res) {
      clearSessionCookie(req, res);
    }
    const failureReason = "reason" in validation ? validation.reason : "INVALID_SESSION";
    if (failureReason === "ACCOUNT_SUSPENDED") {
      throw new AppError(
        "Your account has been suspended. Please contact Beyond Financials support.",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }
    if (failureReason === "ACCOUNT_DEACTIVATED") {
      throw new AppError(
        "This account has been deactivated.",
        403,
        "ACCOUNT_DEACTIVATED"
      );
    }
    if (failureReason === "ACCOUNT_PENDING_VERIFICATION") {
      throw new AppError(
        "Please verify your account before accessing administrative resources.",
        403,
        "ACCOUNT_PENDING_VERIFICATION"
      );
    }
    return { status: "unauthenticated" };
  }
  const { user, session } = validation;
  let lockCheck;
  try {
    lockCheck = await userStore.isAccountLocked(user);
  } catch {
    throw new AppError(
      "Authentication service temporarily unavailable. Please try again shortly.",
      503,
      "AUTH_BACKEND_UNAVAILABLE"
    );
  }
  if (lockCheck.isLocked) {
    if (transport === "cookie" && res) {
      clearSessionCookie(req, res);
    }
    throw new AppError(
      `Your account is temporarily locked. Try again in ${lockCheck.remainingMinutes || 15} minutes.`,
      423,
      "ACCOUNT_LOCKED"
    );
  }
  if (user.status !== "ACTIVE" /* ACTIVE */) {
    if (transport === "cookie" && res) {
      clearSessionCookie(req, res);
    }
    throw new AppError(
      "Your account must be active to access administrative resources.",
      403,
      "ACCOUNT_INACTIVE"
    );
  }
  if (!predicate(user)) {
    return {
      status: "forbidden",
      userId: user.id,
      roles: user.roles
    };
  }
  req.user = user;
  req.userProfile = userStore.toPublicProfile(user);
  req.session = session;
  req.authTransport = transport;
  req.adminActor = `${user.id}:${user.email}`;
  return {
    status: "authorized",
    actor: req.adminActor,
    role: resolvePrimaryRoleLabel(user.roles, preferredRole),
    userId: user.id
  };
}
async function recordAdminAccessDenied(req, userId, roles, requiredAccess) {
  try {
    const rawPath = req.originalUrl || req.path || "";
    const sanitizedPath = rawPath.split("?")[0].slice(0, 200);
    const clientIp = req.ip || req.socket?.remoteAddress;
    const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
    await userStore.recordSecurityEvent(
      "ADMIN_ACCESS_DENIED",
      userId,
      null,
      clientIp,
      userAgent,
      {
        path: sanitizedPath,
        method: req.method,
        requiredAccess,
        userRoles: roles
      }
    );
  } catch {
  }
}
async function resolveAdminRbacSessionDetailed(req, res) {
  return resolveRbacSessionDetailed(req, (user) => RbacService.isAdmin(user), void 0, res);
}
async function resolveComplianceRbacSessionDetailed(req, res) {
  return resolveRbacSessionDetailed(
    req,
    (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "KYC_REVIEW" /* KYC_REVIEW */),
    "COMPLIANCE" /* COMPLIANCE */,
    res
  );
}
async function resolveFinanceRbacSessionDetailed(req, res) {
  return resolveRbacSessionDetailed(
    req,
    (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "TRANSACTION_REVIEW" /* TRANSACTION_REVIEW */),
    "FINANCE" /* FINANCE */,
    res
  );
}
async function resolveLoanReviewRbacSessionDetailed(req, res) {
  return resolveRbacSessionDetailed(
    req,
    (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "LOAN_REVIEW" /* LOAN_REVIEW */),
    "FINANCE" /* FINANCE */,
    res
  );
}
async function enforceBreakGlassFallback(req, scope, messages) {
  const result = await authorizeAdminApiKeyBreakGlass(req, scope);
  if (result.status === "authorized") {
    return;
  }
  if (result.status === "unconfigured") {
    throw new AppError(messages.unconfiguredMessage, 503, "ADMIN_UNCONFIGURED");
  }
  if (result.status === "forbidden") {
    throw new AppError(result.message, 403, result.code);
  }
  throw new AppError(messages.unauthorizedMessage, 401, messages.unauthorizedCode);
}
async function adminAuthMiddleware(req, res, next) {
  try {
    const rbacAdmin = await resolveAdminRbacSessionDetailed(req, res);
    if (rbacAdmin.status === "authorized") {
      return next();
    }
    if (rbacAdmin.status === "forbidden") {
      await recordAdminAccessDenied(req, rbacAdmin.userId, rbacAdmin.roles, "ADMIN_ROLE");
      throw new AppError(
        "Access forbidden: administrator privileges required.",
        403,
        "INSUFFICIENT_ROLE_PRIVILEGES"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Administrator access is not configured.",
      unauthorizedMessage: "Unauthorized: Invalid or missing administrator credentials for Beyond Financials lead management.",
      unauthorizedCode: "ADMIN_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
function requireAdminPermission(permission) {
  return async (req, _res, next) => {
    try {
      if (req.user && !RbacService.hasRole(req.user, "SUPER_ADMIN" /* SUPER_ADMIN */) && !RbacService.hasPermission(req.user, permission)) {
        await recordAdminAccessDenied(req, req.user.id, req.user.roles, permission);
        throw new AppError(
          `Access forbidden: requires ${permission} permission.`,
          403,
          "INSUFFICIENT_PERMISSIONS"
        );
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
async function resolveSecurityAuditRbacSessionDetailed(req, res) {
  return resolveRbacSessionDetailed(
    req,
    (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */),
    "COMPLIANCE" /* COMPLIANCE */,
    res
  );
}
async function securityAuditAuthMiddleware(req, res, next) {
  try {
    const rbacAudit = await resolveSecurityAuditRbacSessionDetailed(req, res);
    if (rbacAudit.status === "authorized") {
      return next();
    }
    if (rbacAudit.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacAudit.userId,
        rbacAudit.roles,
        "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */
      );
      throw new AppError(
        "Access forbidden: requires SECURITY_AUDIT_VIEW permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Security audit oversight access is not configured.",
      unauthorizedMessage: "Unauthorized: Security audit or administrator privileges required.",
      unauthorizedCode: "ADMIN_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function securityAuditExportAuthMiddleware(req, res, next) {
  try {
    const rbacAudit = await resolveSecurityAuditRbacSessionDetailed(req, res);
    if (rbacAudit.status === "authorized") {
      if (req.user && !RbacService.hasRole(req.user, "SUPER_ADMIN" /* SUPER_ADMIN */) && !RbacService.hasPermission(req.user, "REPORT_EXPORT" /* REPORT_EXPORT */)) {
        await recordAdminAccessDenied(
          req,
          req.user.id,
          req.user.roles,
          "REPORT_EXPORT" /* REPORT_EXPORT */
        );
        throw new AppError(
          "Access forbidden: requires REPORT_EXPORT permission.",
          403,
          "INSUFFICIENT_PERMISSIONS"
        );
      }
      return next();
    }
    if (rbacAudit.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacAudit.userId,
        rbacAudit.roles,
        "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */
      );
      throw new AppError(
        "Access forbidden: requires SECURITY_AUDIT_VIEW permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Security audit oversight access is not configured.",
      unauthorizedMessage: "Unauthorized: Security audit or administrator privileges required.",
      unauthorizedCode: "ADMIN_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function kycReadAuthMiddleware(req, res, next) {
  try {
    const rbacKycRead = await resolveRbacSessionDetailed(
      req,
      (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "KYC_READ_ALL" /* KYC_READ_ALL */) || RbacService.hasPermission(user, "KYC_REVIEW" /* KYC_REVIEW */),
      "SUPPORT" /* SUPPORT */,
      res
    );
    if (rbacKycRead.status === "authorized") {
      return next();
    }
    if (rbacKycRead.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacKycRead.userId,
        rbacKycRead.roles,
        "KYC_READ_ALL" /* KYC_READ_ALL */
      );
      throw new AppError(
        "Access forbidden: requires KYC_READ_ALL permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Compliance access is not configured.",
      unauthorizedMessage: "Unauthorized: Compliance, support, or administrator privileges required.",
      unauthorizedCode: "COMPLIANCE_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function ledgerReadAuthMiddleware(req, res, next) {
  try {
    const rbacLedgerRead = await resolveRbacSessionDetailed(
      req,
      (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "TRANSACTION_READ_ALL" /* TRANSACTION_READ_ALL */) || RbacService.hasPermission(user, "TRANSACTION_REVIEW" /* TRANSACTION_REVIEW */),
      "SUPPORT" /* SUPPORT */,
      res
    );
    if (rbacLedgerRead.status === "authorized") {
      return next();
    }
    if (rbacLedgerRead.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacLedgerRead.userId,
        rbacLedgerRead.roles,
        "TRANSACTION_READ_ALL" /* TRANSACTION_READ_ALL */
      );
      throw new AppError(
        "Access forbidden: requires TRANSACTION_READ_ALL permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Treasury & ledger oversight access is not configured.",
      unauthorizedMessage: "Unauthorized: Read-only treasury, compliance, support, or finance privileges required.",
      unauthorizedCode: "FINANCE_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function loanReadAuthMiddleware(req, res, next) {
  try {
    const rbacLoanRead = await resolveRbacSessionDetailed(
      req,
      (user) => RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasPermission(user, "LOAN_READ_ALL" /* LOAN_READ_ALL */) || RbacService.hasPermission(user, "LOAN_REVIEW" /* LOAN_REVIEW */),
      "SUPPORT" /* SUPPORT */,
      res
    );
    if (rbacLoanRead.status === "authorized") {
      return next();
    }
    if (rbacLoanRead.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacLoanRead.userId,
        rbacLoanRead.roles,
        "LOAN_READ_ALL" /* LOAN_READ_ALL */
      );
      throw new AppError(
        "Access forbidden: requires LOAN_READ_ALL permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Credit underwriting oversight access is not configured.",
      unauthorizedMessage: "Unauthorized: Credit oversight, support, or administrator privileges required.",
      unauthorizedCode: "LOAN_REVIEW_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function complianceAuthMiddleware(req, res, next) {
  try {
    const rbacCompliance = await resolveComplianceRbacSessionDetailed(req, res);
    if (rbacCompliance.status === "authorized") {
      return next();
    }
    if (rbacCompliance.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacCompliance.userId,
        rbacCompliance.roles,
        "KYC_REVIEW" /* KYC_REVIEW */
      );
      throw new AppError(
        "Access forbidden: requires KYC_REVIEW permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "general", {
      unconfiguredMessage: "Compliance access is not configured.",
      unauthorizedMessage: "Unauthorized: Compliance officer or administrator privileges required.",
      unauthorizedCode: "COMPLIANCE_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function kycDocumentDecryptAuthMiddleware(req, res, next) {
  try {
    const rbacCompliance = await resolveComplianceRbacSessionDetailed(req, res);
    if (rbacCompliance.status === "authorized") {
      return next();
    }
    if (rbacCompliance.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacCompliance.userId,
        rbacCompliance.roles,
        "KYC_REVIEW" /* KYC_REVIEW */
      );
      throw new AppError(
        "Access forbidden: requires KYC_REVIEW permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "kyc_document_decrypt", {
      unconfiguredMessage: "Compliance access is not configured.",
      unauthorizedMessage: "Unauthorized: Compliance officer or administrator privileges required.",
      unauthorizedCode: "COMPLIANCE_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function financeAuthMiddleware(req, res, next) {
  try {
    const rbacFinance = await resolveFinanceRbacSessionDetailed(req, res);
    if (rbacFinance.status === "authorized") {
      return next();
    }
    if (rbacFinance.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacFinance.userId,
        rbacFinance.roles,
        "TRANSACTION_REVIEW" /* TRANSACTION_REVIEW */
      );
      throw new AppError(
        "Access forbidden: requires TRANSACTION_REVIEW permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "financial_mutation", {
      unconfiguredMessage: "Treasury & ledger oversight access is not configured.",
      unauthorizedMessage: "Unauthorized: Finance officer or administrator privileges required for ledger operations.",
      unauthorizedCode: "FINANCE_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function loanReviewAuthMiddleware(req, res, next) {
  try {
    const rbacLoanReview = await resolveLoanReviewRbacSessionDetailed(req, res);
    if (rbacLoanReview.status === "authorized") {
      return next();
    }
    if (rbacLoanReview.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacLoanReview.userId,
        rbacLoanReview.roles,
        "LOAN_REVIEW" /* LOAN_REVIEW */
      );
      throw new AppError(
        "Access forbidden: requires LOAN_REVIEW permission.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "financial_mutation", {
      unconfiguredMessage: "Credit underwriting oversight access is not configured.",
      unauthorizedMessage: "Unauthorized: Credit underwriting or administrator privileges required.",
      unauthorizedCode: "LOAN_REVIEW_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function staffReadAuthMiddleware(req, res, next) {
  try {
    const rbacStaffRead = await resolveRbacSessionDetailed(
      req,
      (user) => RbacService.isStaffAccount(user) && (RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) || RbacService.hasRole(user, "ADMIN" /* ADMIN */) && RbacService.hasPermission(user, "USER_READ_ALL" /* USER_READ_ALL */)),
      "ADMIN" /* ADMIN */,
      res
    );
    if (rbacStaffRead.status === "authorized") {
      return next();
    }
    if (rbacStaffRead.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacStaffRead.userId,
        rbacStaffRead.roles,
        "STAFF_DIRECTORY_READ"
      );
      throw new AppError(
        "Access forbidden: active ADMIN or SUPER_ADMIN staff account required.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "staff_management", {
      unconfiguredMessage: "Staff administration requires an active SUPER_ADMIN session.",
      unauthorizedMessage: "Unauthorized: Active administrator staff session required to view staff directory.",
      unauthorizedCode: "STAFF_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function staffManageAuthMiddleware(req, res, next) {
  try {
    const rbacStaffManage = await resolveRbacSessionDetailed(
      req,
      (user) => RbacService.isStaffAccount(user) && RbacService.hasRole(user, "SUPER_ADMIN" /* SUPER_ADMIN */) && RbacService.hasPermission(user, "ADMIN_MANAGE" /* ADMIN_MANAGE */),
      "SUPER_ADMIN" /* SUPER_ADMIN */,
      res
    );
    if (rbacStaffManage.status === "authorized") {
      return next();
    }
    if (rbacStaffManage.status === "forbidden") {
      await recordAdminAccessDenied(
        req,
        rbacStaffManage.userId,
        rbacStaffManage.roles,
        "ADMIN_MANAGE" /* ADMIN_MANAGE */
      );
      throw new AppError(
        "Access forbidden: active SUPER_ADMIN account with ADMIN_MANAGE permission required.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      );
    }
    await enforceBreakGlassFallback(req, "staff_management", {
      unconfiguredMessage: "Staff management requires an active SUPER_ADMIN session.",
      unauthorizedMessage: "Unauthorized: Active SUPER_ADMIN staff session required for staff management.",
      unauthorizedCode: "STAFF_UNAUTHORIZED"
    });
    next();
  } catch (error) {
    next(error);
  }
}
async function requireRecentReauthMiddleware(req, _res, next) {
  try {
    if (!req.user || !req.session || req.session.isRevoked || req.session.userId !== req.user.id) {
      throw new AppError(
        "Authentication required for this administrative operation.",
        401,
        "STAFF_UNAUTHORIZED"
      );
    }
    if (!userStore.isSessionRecentlyReauthenticated(req.session, req.user.id)) {
      throw new AppError(
        "Recent password re-authentication is required for this staff management action. Confirm your password and try again.",
        403,
        "REAUTH_REQUIRED"
      );
    }
    next();
  } catch (error) {
    next(error);
  }
}

// server/services/leadStore.ts
var INTEREST_MAP = {
  banking: "BANKING",
  digital_banking: "BANKING",
  savings: "SAVINGS",
  smart_savings: "SAVINGS",
  disciplined_savings: "SAVINGS",
  loans: "LOANS",
  personal_loans: "LOANS",
  business_financing: "LOANS",
  sme: "LOANS",
  payments: "PAYMENTS",
  bill_payments: "PAYMENTS",
  bills: "PAYMENTS",
  investments: "INVESTMENTS",
  investments_future: "INVESTMENTS",
  crypto: "CRYPTO",
  crypto_future: "CRYPTO",
  merchants: "MERCHANTS",
  merchant_services: "MERCHANTS",
  agents: "AGENTS",
  agency_banking: "AGENTS",
  other: "OTHER"
};
var SOURCE_MAP = {
  direct: "DIRECT",
  homepage: "HOMEPAGE",
  home: "HOMEPAGE",
  services: "SERVICES",
  banking: "BANKING",
  savings: "SAVINGS",
  loans: "LOANS",
  payments: "PAYMENTS",
  investments: "INVESTMENTS",
  crypto: "CRYPTO",
  contact: "CONTACT",
  campaign: "CAMPAIGN",
  referral: "REFERRAL",
  web_portal_foundation: "HOMEPAGE",
  web_portal_contact_form: "CONTACT"
};
var VALID_LEAD_STATUSES = [
  "NEW",
  "CONTACTED",
  "QUALIFIED",
  "CONVERTED",
  "UNSUBSCRIBED"
];
var VALID_INTEREST_CATEGORIES = [
  "BANKING",
  "SAVINGS",
  "LOANS",
  "PAYMENTS",
  "INVESTMENTS",
  "CRYPTO",
  "MERCHANTS",
  "AGENTS",
  "OTHER"
];
var SORT_COLUMN_MAP = {
  createdAt: "created_at",
  updatedAt: "updated_at",
  name: "last_name, first_name",
  status: "status"
};
function normalizeEmail(email) {
  return email.trim().toLowerCase();
}
function normalizePhoneNumber(phone) {
  if (!phone) return void 0;
  const digitsOnly = phone.replace(/[^\d+]/g, "");
  if (!digitsOnly) return void 0;
  if (digitsOnly.startsWith("0") && digitsOnly.length === 11) {
    return `+234${digitsOnly.slice(1)}`;
  }
  if (digitsOnly.startsWith("234") && digitsOnly.length === 13) {
    return `+${digitsOnly}`;
  }
  return digitsOnly;
}
function normalizeInterest(interestStr) {
  const key = interestStr.toLowerCase().trim();
  return INTEREST_MAP[key] || "OTHER";
}
function normalizeSource(sourceStr) {
  if (!sourceStr) return "DIRECT";
  const key = sourceStr.toLowerCase().trim();
  return SOURCE_MAP[key] || sourceStr.toUpperCase().slice(0, 30);
}
function toIso2(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapLeadRow(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phoneNumber: row.phone_number ?? void 0,
    primaryInterest: row.primary_interest,
    interests: row.interests || [row.primary_interest],
    customerSegment: row.customer_segment,
    consent: Boolean(row.consent),
    consentRecordedAt: toIso2(row.consent_recorded_at),
    source: row.source,
    status: row.status,
    statusNotes: row.status_notes ?? void 0,
    country: row.country ?? void 0,
    referralCode: row.referral_code ?? void 0,
    utmSource: row.utm_source ?? void 0,
    utmMedium: row.utm_medium ?? void 0,
    utmCampaign: row.utm_campaign ?? void 0,
    utmContent: row.utm_content ?? void 0,
    landingPage: row.landing_page ?? void 0,
    notes: row.notes ?? void 0,
    createdAt: toIso2(row.created_at),
    updatedAt: toIso2(row.updated_at),
    ipHash: row.ip_hash ?? void 0
  };
}
function mapAuditRow(row) {
  return {
    id: row.id,
    timestamp: toIso2(row.timestamp),
    action: row.action,
    actor: row.actor,
    targetId: row.target_id ?? void 0,
    ipHash: row.ip_hash ?? void 0,
    details: row.details || void 0,
    level: row.level || "INFO"
  };
}
var LeadStoreService = class {
  constructor() {
    this.leads = [];
    this.auditLogs = [];
    this.unsubscribeTokens = /* @__PURE__ */ new Map();
    this.seededMemory = false;
  }
  ensureMemorySeeded() {
    if (this.seededMemory) return;
    this.seededMemory = true;
    if (process.env.NODE_ENV === "production" || process.env.DISABLE_DEMO_SEED === "true" || isDatabaseConfigured()) {
      return;
    }
    const seedData = [
      {
        firstName: "Chidinma",
        lastName: "Okonkwo",
        email: "chidinma.okonkwo@example.com",
        phone: "+2348023456789",
        interest: "SAVINGS",
        segment: "salary_earner",
        source: "HOMEPAGE",
        status: "NEW",
        daysAgo: 1,
        utmSource: "linkedin",
        utmCampaign: "pre_launch_waitlist",
        notes: "Interested in disciplined lock savings for rent."
      },
      {
        firstName: "Tunde",
        lastName: "Adeleke",
        email: "tunde.adeleke@example.com",
        phone: "+2348034567890",
        interest: "BANKING",
        segment: "business_owner",
        source: "BANKING",
        status: "QUALIFIED",
        daysAgo: 3,
        utmSource: "google_search",
        utmCampaign: "virtual_accounts_ng",
        notes: "Runs a retail pharmacy chain in Ikeja, requires multiple sub-accounts."
      },
      {
        firstName: "Ibrahim",
        lastName: "Musa",
        email: "ibrahim.musa@example.com",
        phone: "+2348056789012",
        interest: "LOANS",
        segment: "business_owner",
        source: "LOANS",
        status: "CONTACTED",
        daysAgo: 5,
        utmSource: "twitter_x",
        utmCampaign: "sme_financing",
        notes: "Needs inventory credit financing for seasonal supplies."
      },
      {
        firstName: "Ngozi",
        lastName: "Eze",
        email: "ngozi.eze@example.com",
        phone: "+2348078901234",
        interest: "PAYMENTS",
        segment: "individual",
        source: "SERVICES",
        status: "NEW",
        daysAgo: 2,
        utmSource: "referral",
        utmCampaign: "friend_share"
      },
      {
        firstName: "Babatunde",
        lastName: "Fashola",
        email: "babatunde.f@example.com",
        phone: "+2348101234567",
        interest: "INVESTMENTS",
        segment: "salary_earner",
        source: "INVESTMENTS",
        status: "QUALIFIED",
        daysAgo: 6,
        utmSource: "techcabal",
        utmCampaign: "wealth_tech_review",
        notes: "Inquired about capital market access and curated treasury bills."
      },
      {
        firstName: "Emeka",
        lastName: "Nnamdi",
        email: "emeka.nnamdi@example.com",
        phone: "+2348123456780",
        interest: "CRYPTO",
        segment: "student",
        source: "CRYPTO",
        status: "NEW",
        daysAgo: 4,
        utmSource: "telegram",
        utmCampaign: "web3_community"
      },
      {
        firstName: "Amina",
        lastName: "Bello",
        email: "amina.bello@example.com",
        phone: "+2348145678901",
        interest: "BANKING",
        segment: "individual",
        source: "HOMEPAGE",
        status: "CONVERTED",
        daysAgo: 10,
        utmSource: "direct",
        notes: "Participated in pre-launch product discovery interview."
      },
      {
        firstName: "Kelechi",
        lastName: "Nwosu",
        email: "kelechi.nwosu@example.com",
        phone: "+2348167890123",
        interest: "LOANS",
        segment: "salary_earner",
        source: "LOANS",
        status: "NEW",
        daysAgo: 1,
        utmSource: "facebook",
        utmCampaign: "quick_credit"
      }
    ];
    const now = Date.now();
    for (const item of seedData) {
      const createdTime = new Date(now - item.daysAgo * 864e5).toISOString();
      const leadId = `LEAD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
      this.leads.push({
        id: leadId,
        firstName: item.firstName,
        lastName: item.lastName,
        email: normalizeEmail(item.email),
        phoneNumber: normalizePhoneNumber(item.phone),
        primaryInterest: item.interest,
        interests: [item.interest],
        customerSegment: item.segment,
        consent: true,
        consentRecordedAt: createdTime,
        source: item.source,
        status: item.status,
        statusNotes: item.notes,
        country: "NG",
        utmSource: item.utmSource,
        utmCampaign: item.utmCampaign,
        landingPage: item.source === "HOMEPAGE" ? "/" : `/services/${item.source.toLowerCase()}`,
        notes: item.notes,
        createdAt: createdTime,
        updatedAt: createdTime,
        ipHash: CryptoService.hashIp("127.0.0.1")
      });
    }
    this.auditLogs.unshift({
      id: `AUD-${Date.now()}-BOOT`,
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      action: "SYSTEM_INITIALIZED_SEEDED_PROSPECTS",
      actor: "SYSTEM_BOOTSTRAP",
      details: { seededCount: this.leads.length },
      level: "INFO"
    });
  }
  async insertAuditWithClient(client, entry) {
    const id = CryptoService.generateId("aud", 10);
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    await client.query(
      `INSERT INTO audit_logs (id, timestamp, action, actor, target_id, ip_hash, details, level)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        id,
        timestamp,
        entry.action,
        entry.actor,
        entry.targetId || null,
        entry.ipHash || null,
        JSON.stringify(entry.details || {}),
        entry.level || "INFO"
      ]
    );
  }
  async createOrUpdateLead(input) {
    const cleanEmail = normalizeEmail(input.email);
    const cleanPhone = normalizePhoneNumber(input.phoneNumber);
    const primaryInterest = normalizeInterest(input.primaryInterest);
    const source = normalizeSource(input.source);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const ipHash = CryptoService.hashIp(input.ip);
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const existingRes = await client.query(
          "SELECT * FROM waitlist_leads WHERE email = $1 FOR UPDATE",
          [cleanEmail]
        );
        if (existingRes.rows[0]) {
          const existing = mapLeadRow(existingRes.rows[0]);
          const updatedInterests = Array.from(/* @__PURE__ */ new Set([...existing.interests, primaryInterest]));
          const updatedNotes = input.notes && !existing.notes?.includes(input.notes) ? existing.notes ? `${existing.notes} | ${input.notes}` : input.notes : existing.notes;
          const updatedPhone = existing.phoneNumber || cleanPhone;
          const updatedUtmSource = existing.utmSource || input.utmSource;
          const updatedUtmMedium = existing.utmSource ? existing.utmMedium : input.utmMedium;
          const updatedUtmCampaign = existing.utmSource ? existing.utmCampaign : input.utmCampaign;
          const updatedUtmContent = existing.utmSource ? existing.utmContent : input.utmContent;
          const updatedRes = await client.query(
            `UPDATE waitlist_leads
                SET interests = $2::text[],
                    notes = $3,
                    phone_number = $4,
                    utm_source = $5,
                    utm_medium = $6,
                    utm_campaign = $7,
                    utm_content = $8,
                    updated_at = $9
              WHERE id = $1
              RETURNING *`,
            [
              existing.id,
              updatedInterests,
              updatedNotes || null,
              updatedPhone || null,
              updatedUtmSource || null,
              updatedUtmMedium || null,
              updatedUtmCampaign || null,
              updatedUtmContent || null,
              now
            ]
          );
          await this.insertAuditWithClient(client, {
            action: "LEAD_DUPLICATE_SUBMISSION_CONSOLIDATED",
            actor: "PUBLIC_PROSPECT",
            targetId: existing.id,
            ipHash,
            details: { primaryInterest, source },
            level: "INFO"
          });
          return { lead: mapLeadRow(updatedRes.rows[0]), isDuplicate: true };
        }
        const leadId2 = `LEAD-${Date.now().toString(36).toUpperCase()}-${CryptoService.generateId("x", 3).slice(2).toUpperCase()}`;
        const insertRes = await client.query(
          `INSERT INTO waitlist_leads (
             id, first_name, last_name, email, phone_number, primary_interest, interests,
             customer_segment, consent, consent_recorded_at, source, status, country,
             referral_code, utm_source, utm_medium, utm_campaign, utm_content, landing_page,
             notes, ip_hash, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7::text[],
             $8, $9, $10, $11, 'NEW', $12,
             $13, $14, $15, $16, $17, $18,
             $19, $20, $21, $21
           )
           RETURNING *`,
          [
            leadId2,
            input.firstName.trim(),
            input.lastName.trim(),
            cleanEmail,
            cleanPhone || null,
            primaryInterest,
            [primaryInterest],
            input.customerSegment || "individual",
            Boolean(input.consent),
            now,
            source,
            input.country || "NG",
            input.referralCode || null,
            input.utmSource || null,
            input.utmMedium || null,
            input.utmCampaign || null,
            input.utmContent || null,
            input.landingPage || "/",
            input.notes?.trim() || null,
            ipHash || null,
            now
          ]
        );
        const created = mapLeadRow(insertRes.rows[0]);
        await this.insertAuditWithClient(client, {
          action: "LEAD_REGISTERED",
          actor: "PUBLIC_PROSPECT",
          targetId: created.id,
          ipHash,
          details: {
            interest: created.primaryInterest,
            segment: created.customerSegment,
            source: created.source
          },
          level: "INFO"
        });
        return { lead: created, isDuplicate: false };
      });
    }
    this.ensureMemorySeeded();
    const existingIndex = this.leads.findIndex((lead) => lead.email === cleanEmail);
    if (existingIndex !== -1) {
      const existing = this.leads[existingIndex];
      const updatedInterests = Array.from(/* @__PURE__ */ new Set([...existing.interests, primaryInterest]));
      existing.updatedAt = now;
      existing.interests = updatedInterests;
      if (input.notes && !existing.notes?.includes(input.notes)) {
        existing.notes = existing.notes ? `${existing.notes} | ${input.notes}` : input.notes;
      }
      if (cleanPhone && !existing.phoneNumber) {
        existing.phoneNumber = cleanPhone;
      }
      if (input.utmSource && !existing.utmSource) {
        existing.utmSource = input.utmSource;
        existing.utmMedium = input.utmMedium;
        existing.utmCampaign = input.utmCampaign;
        existing.utmContent = input.utmContent;
      }
      await this.recordAudit({
        action: "LEAD_DUPLICATE_SUBMISSION_CONSOLIDATED",
        actor: "PUBLIC_PROSPECT",
        targetId: existing.id,
        ipHash,
        details: { primaryInterest, source },
        level: "INFO"
      });
      return { lead: existing, isDuplicate: true };
    }
    const leadId = `LEAD-${Date.now().toString(36).toUpperCase()}-${CryptoService.generateId("x", 3).slice(2).toUpperCase()}`;
    const newLead = {
      id: leadId,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: cleanEmail,
      phoneNumber: cleanPhone,
      primaryInterest,
      interests: [primaryInterest],
      customerSegment: input.customerSegment || "individual",
      consent: Boolean(input.consent),
      consentRecordedAt: now,
      source,
      status: "NEW",
      country: input.country || "NG",
      referralCode: input.referralCode,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      utmContent: input.utmContent,
      landingPage: input.landingPage || "/",
      notes: input.notes?.trim(),
      createdAt: now,
      updatedAt: now,
      ipHash
    };
    this.leads.unshift(newLead);
    await this.recordAudit({
      action: "LEAD_REGISTERED",
      actor: "PUBLIC_PROSPECT",
      targetId: newLead.id,
      ipHash,
      details: {
        interest: newLead.primaryInterest,
        segment: newLead.customerSegment,
        source: newLead.source
      },
      level: "INFO"
    });
    return { lead: newLead, isDuplicate: false };
  }
  async getLeads(params = {}) {
    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.min(5e3, Math.max(5, Number(params.pageSize) || 20));
    if (isDatabaseConfigured()) {
      const conditions = [];
      const values = [];
      if (params.q && params.q.trim().length > 0) {
        values.push(`%${params.q.trim()}%`);
        const idx = values.length;
        conditions.push(
          `(first_name ILIKE $${idx} OR last_name ILIKE $${idx} OR (first_name || ' ' || last_name) ILIKE $${idx} OR email ILIKE $${idx} OR COALESCE(phone_number, '') ILIKE $${idx} OR id ILIKE $${idx} OR COALESCE(referral_code, '') ILIKE $${idx} OR COALESCE(notes, '') ILIKE $${idx})`
        );
      }
      if (params.status && params.status !== "ALL") {
        values.push(params.status);
        conditions.push(`status = $${values.length}`);
      }
      if (params.interest && params.interest !== "ALL") {
        values.push(params.interest);
        const idx = values.length;
        conditions.push(`(primary_interest = $${idx} OR $${idx} = ANY(interests))`);
      }
      if (params.source && params.source !== "ALL") {
        values.push(params.source.toUpperCase());
        conditions.push(`UPPER(source) = $${values.length}`);
      }
      if (params.startDate) {
        const parsed = new Date(params.startDate);
        if (!Number.isNaN(parsed.getTime())) {
          values.push(parsed.toISOString());
          conditions.push(`created_at >= $${values.length}`);
        }
      }
      if (params.endDate) {
        const parsed = new Date(params.endDate);
        if (!Number.isNaN(parsed.getTime())) {
          values.push(parsed.toISOString());
          conditions.push(`created_at <= $${values.length}`);
        }
      }
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const orderColumn = SORT_COLUMN_MAP[params.sortBy || "createdAt"] || "created_at";
      const orderDir = params.sortOrder === "asc" ? "ASC" : "DESC";
      const countRes = await query(
        `SELECT COUNT(*)::text AS count FROM waitlist_leads ${whereSql}`,
        values
      );
      const total2 = Number(countRes.rows[0]?.count || 0);
      const totalPages2 = Math.ceil(total2 / pageSize) || 1;
      const offset = (page - 1) * pageSize;
      const listValues = [...values, pageSize, offset];
      const rowsRes = await query(
        `SELECT * FROM waitlist_leads ${whereSql} ORDER BY ${orderColumn} ${orderDir} LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
        listValues
      );
      return {
        leads: rowsRes.rows.map(mapLeadRow),
        total: total2,
        page,
        pageSize,
        totalPages: totalPages2
      };
    }
    this.ensureMemorySeeded();
    let filtered = [...this.leads];
    if (params.q && params.q.trim().length > 0) {
      const q = params.q.trim().toLowerCase();
      filtered = filtered.filter((lead) => {
        const fullName = `${lead.firstName} ${lead.lastName}`.toLowerCase();
        return fullName.includes(q) || lead.email.toLowerCase().includes(q) || (lead.phoneNumber || "").toLowerCase().includes(q) || lead.id.toLowerCase().includes(q) || (lead.referralCode || "").toLowerCase().includes(q) || (lead.notes || "").toLowerCase().includes(q);
      });
    }
    if (params.status && params.status !== "ALL") {
      filtered = filtered.filter((lead) => lead.status === params.status);
    }
    if (params.interest && params.interest !== "ALL") {
      filtered = filtered.filter(
        (lead) => lead.primaryInterest === params.interest || lead.interests.includes(params.interest)
      );
    }
    if (params.source && params.source !== "ALL") {
      filtered = filtered.filter((lead) => lead.source.toUpperCase() === params.source?.toUpperCase());
    }
    if (params.startDate) {
      const start = new Date(params.startDate).getTime();
      filtered = filtered.filter((lead) => new Date(lead.createdAt).getTime() >= start);
    }
    if (params.endDate) {
      const end = new Date(params.endDate).getTime();
      filtered = filtered.filter((lead) => new Date(lead.createdAt).getTime() <= end);
    }
    const sortBy = params.sortBy || "createdAt";
    const sortOrder = params.sortOrder || "desc";
    filtered.sort((a, b) => {
      let comparison = 0;
      if (sortBy === "createdAt") {
        comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else if (sortBy === "updatedAt") {
        comparison = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      } else if (sortBy === "name") {
        comparison = `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
      } else if (sortBy === "status") {
        comparison = a.status.localeCompare(b.status);
      }
      return sortOrder === "desc" ? -comparison : comparison;
    });
    const total = filtered.length;
    const clampedPageSize = Math.min(100, Math.max(5, Number(params.pageSize) || 20));
    const effectiveSize = params.pageSize && params.pageSize > 100 ? Math.min(5e3, params.pageSize) : clampedPageSize;
    const totalPages = Math.ceil(total / effectiveSize) || 1;
    const startIndex = (page - 1) * effectiveSize;
    return {
      leads: filtered.slice(startIndex, startIndex + effectiveSize),
      total,
      page,
      pageSize: effectiveSize,
      totalPages
    };
  }
  async getLeadById(id) {
    if (!id) return void 0;
    if (isDatabaseConfigured()) {
      const res = await query("SELECT * FROM waitlist_leads WHERE id = $1 LIMIT 1", [id]);
      return res.rows[0] ? mapLeadRow(res.rows[0]) : void 0;
    }
    this.ensureMemorySeeded();
    return this.leads.find((lead) => lead.id === id);
  }
  async updateLeadStatus(id, newStatus, note, actor = "ADMINISTRATOR") {
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const existingRes = await client.query(
          "SELECT * FROM waitlist_leads WHERE id = $1 FOR UPDATE",
          [id]
        );
        const existing = existingRes.rows[0];
        if (!existing) return null;
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const nextStatusNotes = note ? note.trim() : existing.status_notes;
        const updatedRes = await client.query(
          `UPDATE waitlist_leads
              SET status = $2,
                  status_notes = $3,
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [id, newStatus, nextStatusNotes, now]
        );
        await this.insertAuditWithClient(client, {
          action: "LEAD_STATUS_UPDATED",
          actor,
          targetId: id,
          details: {
            previousStatus: existing.status,
            newStatus,
            note: note ? note.slice(0, 100) : void 0
          },
          level: "INFO"
        });
        return mapLeadRow(updatedRes.rows[0]);
      });
    }
    this.ensureMemorySeeded();
    const lead = this.leads.find((item) => item.id === id);
    if (!lead) return null;
    const previousStatus = lead.status;
    lead.status = newStatus;
    lead.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    if (note) {
      lead.statusNotes = note.trim();
    }
    await this.recordAudit({
      action: "LEAD_STATUS_UPDATED",
      actor,
      targetId: lead.id,
      details: {
        previousStatus,
        newStatus,
        note: note ? note.slice(0, 100) : void 0
      },
      level: "INFO"
    });
    return lead;
  }
  async updateLeadNotes(id, notes, actor = "ADMINISTRATOR") {
    const trimmed = notes.trim().slice(0, 2e3);
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const now = (/* @__PURE__ */ new Date()).toISOString();
        const updatedRes = await client.query(
          `UPDATE waitlist_leads
              SET notes = $2,
                  updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [id, trimmed, now]
        );
        if (!updatedRes.rows[0]) return null;
        await this.insertAuditWithClient(client, {
          action: "LEAD_NOTES_UPDATED",
          actor,
          targetId: id,
          details: { noteLength: trimmed.length },
          level: "INFO"
        });
        return mapLeadRow(updatedRes.rows[0]);
      });
    }
    this.ensureMemorySeeded();
    const lead = this.leads.find((item) => item.id === id);
    if (!lead) return null;
    lead.notes = trimmed;
    lead.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
    await this.recordAudit({
      action: "LEAD_NOTES_UPDATED",
      actor,
      targetId: lead.id,
      details: { noteLength: trimmed.length },
      level: "INFO"
    });
    return lead;
  }
  async getAnalyticsSummary() {
    const byInterest = {
      BANKING: 0,
      LOANS: 0,
      SAVINGS: 0,
      PAYMENTS: 0,
      INVESTMENTS: 0,
      CRYPTO: 0,
      MERCHANTS: 0,
      AGENTS: 0,
      OTHER: 0
    };
    const dailyMap = /* @__PURE__ */ new Map();
    const today = /* @__PURE__ */ new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dailyMap.set(d.toISOString().slice(0, 10), 0);
    }
    if (isDatabaseConfigured()) {
      const [statusRes, interestRes, sourceRes, segmentRes, dailyRes] = await Promise.all([
        query(
          "SELECT status, COUNT(*)::text AS count FROM waitlist_leads GROUP BY status"
        ),
        query(
          "SELECT primary_interest, COUNT(*)::text AS count FROM waitlist_leads GROUP BY primary_interest"
        ),
        query(
          "SELECT source, COUNT(*)::text AS count FROM waitlist_leads GROUP BY source"
        ),
        query(
          "SELECT customer_segment, COUNT(*)::text AS count FROM waitlist_leads GROUP BY customer_segment"
        ),
        query(
          `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
             FROM waitlist_leads
            WHERE created_at >= NOW() - INTERVAL '7 days'
            GROUP BY day`
        )
      ]);
      let totalLeads2 = 0;
      let newLeads2 = 0;
      let contactedLeads2 = 0;
      let qualifiedLeads2 = 0;
      let convertedLeads2 = 0;
      let unsubscribedLeads2 = 0;
      for (const row of statusRes.rows) {
        const c = Number(row.count);
        totalLeads2 += c;
        if (row.status === "NEW") newLeads2 = c;
        else if (row.status === "CONTACTED") contactedLeads2 = c;
        else if (row.status === "QUALIFIED") qualifiedLeads2 = c;
        else if (row.status === "CONVERTED") convertedLeads2 = c;
        else if (row.status === "UNSUBSCRIBED") unsubscribedLeads2 = c;
      }
      for (const row of interestRes.rows) {
        const key = row.primary_interest;
        if (key in byInterest) {
          byInterest[key] = Number(row.count);
        }
      }
      const bySource2 = {};
      for (const row of sourceRes.rows) {
        bySource2[row.source] = Number(row.count);
      }
      const bySegment2 = {};
      for (const row of segmentRes.rows) {
        bySegment2[row.customer_segment] = Number(row.count);
      }
      for (const row of dailyRes.rows) {
        if (dailyMap.has(row.day)) {
          dailyMap.set(row.day, Number(row.count));
        }
      }
      return {
        totalLeads: totalLeads2,
        newLeads: newLeads2,
        contactedLeads: contactedLeads2,
        qualifiedLeads: qualifiedLeads2,
        convertedLeads: convertedLeads2,
        unsubscribedLeads: unsubscribedLeads2,
        byInterest,
        bySource: bySource2,
        bySegment: bySegment2,
        recentDailyTrend: Array.from(dailyMap.entries()).map(([date, count]) => ({ date, count })),
        lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    this.ensureMemorySeeded();
    const totalLeads = this.leads.length;
    let newLeads = 0;
    let contactedLeads = 0;
    let qualifiedLeads = 0;
    let convertedLeads = 0;
    let unsubscribedLeads = 0;
    const bySource = {};
    const bySegment = {};
    for (const lead of this.leads) {
      if (lead.status === "NEW") newLeads++;
      else if (lead.status === "CONTACTED") contactedLeads++;
      else if (lead.status === "QUALIFIED") qualifiedLeads++;
      else if (lead.status === "CONVERTED") convertedLeads++;
      else if (lead.status === "UNSUBSCRIBED") unsubscribedLeads++;
      byInterest[lead.primaryInterest] = (byInterest[lead.primaryInterest] || 0) + 1;
      bySource[lead.source] = (bySource[lead.source] || 0) + 1;
      bySegment[lead.customerSegment] = (bySegment[lead.customerSegment] || 0) + 1;
      const dateKey = lead.createdAt.slice(0, 10);
      if (dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, (dailyMap.get(dateKey) || 0) + 1);
      }
    }
    return {
      totalLeads,
      newLeads,
      contactedLeads,
      qualifiedLeads,
      convertedLeads,
      unsubscribedLeads,
      byInterest,
      bySource,
      bySegment,
      recentDailyTrend: Array.from(dailyMap.entries()).map(([date, count]) => ({ date, count })),
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  async exportLeadsCSV(params = {}, actor = "ADMINISTRATOR") {
    const { leads } = await this.getLeads({ ...params, page: 1, pageSize: 5e3 });
    const sanitizeCell = (val) => {
      if (val === null || val === void 0) return '""';
      let str = String(val).replace(/"/g, '""');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str}"`;
    };
    const headers = [
      "Reference ID",
      "First Name",
      "Last Name",
      "Email Address",
      "Phone Number",
      "Primary Interest",
      "All Interests",
      "Customer Segment",
      "Status",
      "Acquisition Source",
      "UTM Source",
      "UTM Campaign",
      "Consent Accepted",
      "Registration Date",
      "Last Updated"
    ];
    const rows = leads.map((lead) => [
      sanitizeCell(lead.id),
      sanitizeCell(lead.firstName),
      sanitizeCell(lead.lastName),
      sanitizeCell(lead.email),
      sanitizeCell(lead.phoneNumber || "N/A"),
      sanitizeCell(lead.primaryInterest),
      sanitizeCell(lead.interests.join(", ")),
      sanitizeCell(lead.customerSegment),
      sanitizeCell(lead.status),
      sanitizeCell(lead.source),
      sanitizeCell(lead.utmSource || "N/A"),
      sanitizeCell(lead.utmCampaign || "N/A"),
      sanitizeCell(lead.consent ? "YES" : "NO"),
      sanitizeCell(lead.createdAt),
      sanitizeCell(lead.updatedAt)
    ]);
    await this.recordAudit({
      action: "LEAD_CSV_EXPORT_GENERATED",
      actor,
      details: { exportCount: leads.length },
      level: "INFO"
    });
    return [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
  }
  async recordAudit(entry) {
    const id = CryptoService.generateId("aud", 10);
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO audit_logs (id, timestamp, action, actor, target_id, ip_hash, details, level)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          id,
          timestamp,
          entry.action,
          entry.actor,
          entry.targetId || null,
          entry.ipHash || null,
          JSON.stringify(entry.details || {}),
          entry.level || "INFO"
        ]
      );
      return;
    }
    this.auditLogs.unshift({
      id,
      timestamp,
      ...entry
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs.pop();
    }
  }
  async getAuditLogs(limit = 50) {
    const safeLimit = Math.min(Math.max(1, limit), 200);
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT $1",
        [safeLimit]
      );
      return res.rows.map(mapAuditRow);
    }
    this.ensureMemorySeeded();
    return this.auditLogs.slice(0, safeLimit);
  }
  async createUnsubscribeToken(leadId) {
    const lead = await this.getLeadById(leadId);
    if (!lead) return null;
    const token = CryptoService.generateToken("unsub");
    const tokenHash = CryptoService.hashToken(token);
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query("DELETE FROM waitlist_unsubscribe_tokens WHERE lead_id = $1", [leadId]);
        await client.query(
          "INSERT INTO waitlist_unsubscribe_tokens (token_hash, lead_id, created_at) VALUES ($1, $2, $3)",
          [tokenHash, leadId, (/* @__PURE__ */ new Date()).toISOString()]
        );
      });
      return token;
    }
    for (const [hash, id] of this.unsubscribeTokens) {
      if (id === leadId) this.unsubscribeTokens.delete(hash);
    }
    this.unsubscribeTokens.set(tokenHash, leadId);
    return token;
  }
  async unsubscribeByToken(token) {
    if (!token || typeof token !== "string") return { success: false };
    const tokenHash = CryptoService.hashToken(token);
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT lead_id FROM waitlist_unsubscribe_tokens WHERE token_hash = $1 LIMIT 1",
        [tokenHash]
      );
      const leadId2 = res.rows[0]?.lead_id;
      if (!leadId2) return { success: false };
      const lead2 = await this.getLeadById(leadId2);
      if (!lead2) return { success: false };
      if (lead2.status !== "UNSUBSCRIBED") {
        await this.updateLeadStatus(
          leadId2,
          "UNSUBSCRIBED",
          "Recipient unsubscribed from waitlist email updates.",
          "EMAIL_PREFERENCE"
        );
      }
      return { success: true };
    }
    this.ensureMemorySeeded();
    const leadId = this.unsubscribeTokens.get(tokenHash);
    if (!leadId) return { success: false };
    const lead = this.leads.find((item) => item.id === leadId);
    if (!lead) return { success: false };
    if (lead.status !== "UNSUBSCRIBED") {
      await this.updateLeadStatus(
        leadId,
        "UNSUBSCRIBED",
        "Recipient unsubscribed from waitlist email updates.",
        "EMAIL_PREFERENCE"
      );
    }
    return { success: true };
  }
};
var leadStore = new LeadStoreService();

// server/email/html.ts
var EMAIL_COLORS = {
  navy: "#001B40",
  royal: "#0046AD",
  royalHover: "#00388A",
  gold: "#FBBF24",
  canvas: "#F8FAFC",
  white: "#FFFFFF",
  text: "#1E293B",
  muted: "#475569",
  line: "#E2E8F0",
  panel: "#F8FAFC"
};
var BODY_FONT = "'Plus Jakarta Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
var DISPLAY_FONT = "Outfit, 'Plus Jakarta Sans', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeText(value) {
  return String(value ?? "").replace(/\r/g, "").slice(0, 4e3);
}
function paragraphHtml(text) {
  return `<p style="margin:0 0 16px 0;font-family:${BODY_FONT};font-size:16px;line-height:1.6;color:${EMAIL_COLORS.text};">${text}</p>`;
}
function logoBlock(logoUrl) {
  const wordmark = `
    <p style="margin:0;font-family:${DISPLAY_FONT};font-size:18px;line-height:1.2;font-weight:700;letter-spacing:0.04em;color:${EMAIL_COLORS.navy};">
      BEYOND FINANCIALS
    </p>
    <p style="margin:4px 0 0 0;font-family:${BODY_FONT};font-size:12px;line-height:1.4;color:${EMAIL_COLORS.muted};">
      beyondfinancials.ng
    </p>`;
  if (!logoUrl) {
    return wordmark;
  }
  return `
    <img src="${escapeHtml(logoUrl)}" alt="Beyond Financials" width="168" height="46" style="display:block;border:0;outline:none;text-decoration:none;height:auto;max-width:168px;margin:0 0 10px 0;" />
    ${wordmark}`;
}
function renderEmailDocument(input) {
  const preheader = escapeHtml(input.preheader);
  const heading = escapeHtml(input.heading);
  const body = input.paragraphs.map(paragraphHtml).join("");
  const panel = input.panel ? `
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 20px 0;">
        <tr>
          <td style="background:${EMAIL_COLORS.panel};border:1px solid ${EMAIL_COLORS.line};border-left:4px solid ${EMAIL_COLORS.gold};border-radius:8px;padding:16px 18px;">
            <p style="margin:0 0 8px 0;font-family:${DISPLAY_FONT};font-size:13px;line-height:1.4;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:${EMAIL_COLORS.navy};">${escapeHtml(input.panel.title)}</p>
            ${input.panel.lines.map(
    (line) => `<p style="margin:0 0 6px 0;font-family:${BODY_FONT};font-size:14px;line-height:1.5;color:${EMAIL_COLORS.text};">${line}</p>`
  ).join("")}
          </td>
        </tr>
      </table>` : "";
  const cta = input.cta ? `
      <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:8px 0 12px 0;">
        <tr>
          <td align="center" bgcolor="${EMAIL_COLORS.royal}" style="border-radius:8px;">
            <a href="${escapeHtml(input.cta.href)}" style="display:inline-block;padding:14px 28px;font-family:${BODY_FONT};font-size:16px;line-height:1.2;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px;">${escapeHtml(input.cta.label)}</a>
          </td>
        </tr>
      </table>` : "";
  const secondary = input.secondaryLink ? `<p style="margin:0 0 8px 0;font-family:${BODY_FONT};font-size:14px;line-height:1.5;"><a href="${escapeHtml(input.secondaryLink.href)}" style="color:${EMAIL_COLORS.royal};font-weight:600;text-decoration:underline;">${escapeHtml(input.secondaryLink.label)}</a></p>` : "";
  const unsubscribe = input.unsubscribeUrl ? `<p style="margin:12px 0 0 0;font-family:${BODY_FONT};font-size:12px;line-height:1.5;color:${EMAIL_COLORS.muted};">To stop waitlist updates, <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:${EMAIL_COLORS.royal};text-decoration:underline;">unsubscribe</a>.</p>` : "";
  const footerNote = input.footerNote ? `<p style="margin:0 0 12px 0;font-family:${BODY_FONT};font-size:12px;line-height:1.5;color:${EMAIL_COLORS.muted};">${escapeHtml(input.footerNote)}</p>` : "";
  const siteLink = input.siteUrl ? ` \xB7 <a href="${escapeHtml(input.siteUrl)}" style="color:${EMAIL_COLORS.royal};text-decoration:underline;">beyondfinancials.ng</a>` : " \xB7 beyondfinancials.ng";
  const footerLinks = (input.footerLinks || []).map(
    (link, index) => `${index > 0 ? " \xB7 " : ""}<a href="${escapeHtml(link.href)}" style="color:${EMAIL_COLORS.royal};text-decoration:underline;">${escapeHtml(link.label)}</a>`
  ).join("");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${heading}</title>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@600;700&amp;family=Plus+Jakarta+Sans:wght@400;600;700&amp;display=swap" />
</head>
<body style="margin:0;padding:0;background:${EMAIL_COLORS.canvas};">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${preheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${EMAIL_COLORS.canvas};margin:0;padding:0;">
    <tr>
      <td align="center" style="padding:32px 16px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;">
          <tr>
            <td style="padding:0 0 16px 0;">
              ${logoBlock(input.logoUrl)}
            </td>
          </tr>
          <tr>
            <td style="background:${EMAIL_COLORS.white};border:1px solid ${EMAIL_COLORS.line};border-radius:12px;padding:32px 28px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding:0 0 18px 0;border-bottom:3px solid ${EMAIL_COLORS.gold};">
                    <h1 style="margin:0;font-family:${DISPLAY_FONT};font-size:26px;line-height:1.25;font-weight:700;color:${EMAIL_COLORS.navy};">${heading}</h1>
                  </td>
                </tr>
                <tr>
                  <td style="padding:22px 0 0 0;">
                    ${body}
                    ${panel}
                    ${cta}
                    ${secondary}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 8px 0 8px;">
              ${footerNote}
              <p style="margin:0 0 8px 0;font-family:${BODY_FONT};font-size:12px;line-height:1.5;color:${EMAIL_COLORS.muted};">
                Beyond Financials${siteLink}
              </p>
              <p style="margin:0 0 8px 0;font-family:${BODY_FONT};font-size:12px;line-height:1.5;color:${EMAIL_COLORS.muted};">
                Questions: <a href="mailto:hello@beyondfinancials.ng" style="color:${EMAIL_COLORS.royal};text-decoration:underline;">hello@beyondfinancials.ng</a>
                \xB7 Security: <a href="mailto:security@beyondfinancials.ng" style="color:${EMAIL_COLORS.royal};text-decoration:underline;">security@beyondfinancials.ng</a>
              </p>
              ${footerLinks ? `<p style="margin:0;font-family:${BODY_FONT};font-size:12px;line-height:1.5;color:${EMAIL_COLORS.muted};">${footerLinks}</p>` : ""}
              ${unsubscribe}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
  const textLines = [
    "BEYOND FINANCIALS",
    "beyondfinancials.ng",
    "",
    input.heading,
    "",
    ...input.paragraphs.map((paragraph) => paragraph.replace(/<[^>]+>/g, "")),
    ""
  ];
  if (input.panel) {
    textLines.push(input.panel.title);
    textLines.push(...input.panel.lines.map((line) => line.replace(/<[^>]+>/g, "")));
    textLines.push("");
  }
  if (input.cta) {
    textLines.push(`${input.cta.label}: ${input.cta.href}`);
    textLines.push("");
  }
  if (input.secondaryLink) {
    textLines.push(`${input.secondaryLink.label}: ${input.secondaryLink.href}`);
    textLines.push("");
  }
  if (input.footerNote) {
    textLines.push(input.footerNote);
    textLines.push("");
  }
  textLines.push("Questions: hello@beyondfinancials.ng");
  textLines.push("Security: security@beyondfinancials.ng");
  for (const link of input.footerLinks || []) {
    textLines.push(`${link.label}: ${link.href}`);
  }
  if (input.unsubscribeUrl) {
    textLines.push(`Unsubscribe from waitlist updates: ${input.unsubscribeUrl}`);
  }
  return { html, text: textLines.join("\n") };
}

// server/email/templates.ts
var INTEREST_LABELS = {
  BANKING: "Digital banking",
  SAVINGS: "Savings",
  LOANS: "Loans",
  PAYMENTS: "Payments",
  INVESTMENTS: "Investments",
  CRYPTO: "Digital assets",
  MERCHANTS: "Merchant services",
  AGENTS: "Agency services",
  OTHER: "General interest"
};
var CONTACT_CATEGORY_LABELS = {
  general: "General information",
  partnership: "Partnerships",
  banking: "Digital banking",
  savings: "Savings",
  loans: "Loans",
  payments: "Payments",
  investments: "Investments",
  crypto: "Digital assets",
  merchants: "Merchant services",
  agents: "Agency services",
  support: "Waitlist support",
  other: "Other"
};
function interestLabel(code) {
  return INTEREST_LABELS[code] || "General interest";
}
function categoryLabel(code) {
  return CONTACT_CATEGORY_LABELS[code] || "General information";
}
function configuredPage(path) {
  return safeAppUrl(path);
}
function render(input) {
  const footerLinks = [
    ["Privacy", "/privacy"],
    ["Terms", "/terms"],
    ["Contact", "/contact"]
  ].flatMap(([label, path]) => {
    const href = configuredPage(path);
    return href ? [{ label, href }] : [];
  });
  return renderEmailDocument({
    ...input,
    siteUrl: input.siteUrl === void 0 ? configuredPage("/") : input.siteUrl,
    footerLinks: input.footerLinks === void 0 ? footerLinks : input.footerLinks,
    logoUrl: input.logoUrl === void 0 ? getEmailLogoUrl() : input.logoUrl
  });
}
function renderWaitlistConfirmation(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const interests = input.interests.map(interestLabel);
  const interestLine = interests.length > 0 ? interests.join(", ") : "General interest";
  const servicesUrl = configuredPage("/services");
  const homeUrl = configuredPage("/");
  const document = render({
    preheader: "Your Beyond Financials waitlist registration is saved.",
    heading: "You are on the waitlist",
    paragraphs: [
      `Hello ${name},`,
      "Thank you for registering your interest with Beyond Financials. Your waitlist registration has been saved.",
      "We will email this address when there is news about opening. A place on the waitlist does not open an account, approve a loan, or reserve a product. Services described on the website are not available yet."
    ],
    panel: {
      title: "Your registration",
      lines: [
        `<strong>Reference:</strong> ${escapeHtml(input.referenceId)}`,
        `<strong>Interests:</strong> ${escapeHtml(interestLine)}`
      ]
    },
    ...homeUrl ? { cta: { label: "Visit Beyond Financials", href: homeUrl } } : {},
    ...servicesUrl ? { secondaryLink: { label: "Explore planned services", href: servicesUrl } } : {},
    footerNote: "This message confirms a waitlist registration you submitted.",
    unsubscribeUrl: input.unsubscribeUrl || void 0
  });
  return {
    subject: "You are on the Beyond Financials waitlist",
    ...document
  };
}
function renderContactAcknowledgement(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const contactUrl = configuredPage("/contact");
  const document = render({
    preheader: `We received your message. Reference ${input.referenceId}.`,
    heading: "We received your message",
    paragraphs: [
      `Hello ${name},`,
      "Your enquiry has been received and stored. A member of the Beyond Financials team can review it from the details you submitted.",
      "If you need to add something, reply to this email or write to us again and include your reference number."
    ],
    panel: {
      title: "Enquiry reference",
      lines: [
        `<strong>Reference:</strong> ${escapeHtml(input.referenceId)}`,
        `<strong>Topic:</strong> ${escapeHtml(categoryLabel(input.category))}`
      ]
    },
    ...contactUrl ? { cta: { label: "Contact Beyond Financials", href: contactUrl } } : {},
    footerNote: "This message confirms an enquiry you submitted. It is not a marketing email."
  });
  return {
    subject: "We received your Beyond Financials message",
    ...document
  };
}
function renderInternalContactNotification(input) {
  const lines = [
    `<strong>Reference:</strong> ${escapeHtml(input.referenceId)}`,
    `<strong>Name:</strong> ${escapeHtml(input.firstName)} ${escapeHtml(input.lastName)}`,
    `<strong>Email:</strong> ${escapeHtml(input.email)}`,
    `<strong>Phone:</strong> ${escapeHtml(input.phoneNumber || "Not provided")}`,
    `<strong>Topic:</strong> ${escapeHtml(categoryLabel(input.category))}`,
    `<strong>Subject:</strong> ${escapeHtml(input.subject || "Not provided")}`
  ];
  const document = render({
    preheader: `New contact enquiry ${input.referenceId}.`,
    heading: "New contact enquiry",
    paragraphs: [
      "A contact form submission was accepted and stored. Review the details below. Do not request BVN, NIN, card numbers, passwords, or recovery phrases."
    ],
    panel: {
      title: "Submission",
      lines: [
        ...lines,
        `<strong>Message:</strong><br />${escapeHtml(input.message).replace(/\n/g, "<br />")}`
      ]
    },
    footerNote: "Internal notification for the configured contact inbox."
  });
  return {
    subject: `New contact enquiry ${input.referenceId}`,
    ...document
  };
}
function renderInternalLeadNotification(input) {
  const document = render({
    preheader: `New waitlist registration ${input.referenceId}.`,
    heading: "New waitlist registration",
    paragraphs: [
      "A new waitlist registration was saved. This notice is not sent again when the same email submits a duplicate."
    ],
    panel: {
      title: "Registration",
      lines: [
        `<strong>Reference:</strong> ${escapeHtml(input.referenceId)}`,
        `<strong>Name:</strong> ${escapeHtml(input.firstName)} ${escapeHtml(input.lastName)}`,
        `<strong>Email:</strong> ${escapeHtml(input.email)}`,
        `<strong>Interest:</strong> ${escapeHtml(interestLabel(input.interest))}`,
        `<strong>Segment:</strong> ${escapeHtml(input.segment)}`
      ]
    },
    footerNote: "Internal notification for the configured leads inbox."
  });
  return {
    subject: `New waitlist registration ${input.referenceId}`,
    ...document
  };
}
function renderEmailVerification(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const document = render({
    preheader: "Confirm the email address on your Beyond Financials account.",
    heading: "Verify your email address",
    paragraphs: [
      `Hello ${name},`,
      "Use the button below to confirm this email address for your Beyond Financials account. The link expires in 24 hours and can be used once.",
      "You can still sign in before verification. Verifying this address does not open a financial account.",
      "If you did not create an account, you can ignore this email."
    ],
    cta: { label: "Verify email address", href: input.verifyUrl },
    secondaryLink: { label: "Or copy this verification link", href: input.verifyUrl },
    footerNote: "This message was sent because an account was registered with this email address."
  });
  return {
    subject: "Verify your Beyond Financials email address",
    ...document
  };
}
function renderPasswordReset(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const document = render({
    preheader: "A password reset was requested for your Beyond Financials account.",
    heading: "Reset your password",
    paragraphs: [
      `Hello ${name},`,
      "A password reset was requested for your Beyond Financials account. The link below expires in 1 hour and can be used once.",
      "If you did not request this, you can ignore this email. Your password will stay the same."
    ],
    cta: { label: "Reset password", href: input.resetUrl },
    secondaryLink: { label: "Or copy this reset link", href: input.resetUrl },
    footerNote: "Beyond Financials will never ask you to send your password by email."
  });
  return {
    subject: "Reset your Beyond Financials password",
    ...document
  };
}
function renderPasswordChanged(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const securityUrl = configuredPage("/contact");
  const document = render({
    preheader: "The password on your Beyond Financials account was changed.",
    heading: "Your password was changed",
    paragraphs: [
      `Hello ${name},`,
      "The password for your Beyond Financials account was changed. Other sessions were signed out.",
      "If you made this change, no further action is needed. If you did not, contact security immediately."
    ],
    panel: {
      title: "Security notice",
      lines: [`<strong>When:</strong> ${escapeHtml(input.changedAt)}`]
    },
    ...securityUrl ? { cta: { label: "Contact security support", href: securityUrl } } : {},
    footerNote: "This is a security notice about your account. It does not include your password."
  });
  return {
    subject: "Your Beyond Financials password was changed",
    ...document
  };
}
function renderTransactionReceiptEmail(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const lines = [
    `<strong>Reference:</strong> ${escapeHtml(input.reference)}`,
    `<strong>Amount:</strong> ${escapeHtml(input.amountFormatted)}`,
    ...input.availableBalanceFormatted ? [`<strong>Available Balance:</strong> ${escapeHtml(input.availableBalanceFormatted)}`] : [],
    ...input.directionLabel ? [`<strong>Type:</strong> ${escapeHtml(input.directionLabel)}`] : [],
    ...input.counterparty ? [`<strong>Details:</strong> ${escapeHtml(input.counterparty)}`] : [],
    ...input.token ? [`<strong>Prepaid Token:</strong> ${escapeHtml(input.token)}`] : [],
    `<strong>Date (UTC):</strong> ${escapeHtml(input.occurredAt)}`
  ];
  const ctaUrl = input.actionPath ? configuredPage(input.actionPath) : configuredPage("/app/statements");
  const document = render({
    preheader: `${input.heading} \u2014 ${input.amountFormatted} (Ref: ${input.reference})`,
    heading: input.heading,
    paragraphs: [
      `Hello ${name},`,
      escapeHtml(input.summary),
      "Keep this transaction receipt for your records. You can download your full monthly NGN wallet or loan statement at any time from your Beyond Financials portal."
    ],
    panel: {
      title: "Transaction receipt",
      lines
    },
    ...ctaUrl ? { cta: { label: "View Account Statements", href: ctaUrl } } : {},
    footerNote: "This is an automated transactional receipt for activity on your Beyond Financials account. Do not reply with sensitive credentials."
  });
  return {
    subject: `${input.heading} (${input.amountFormatted}) \u2014 Beyond Financials`,
    ...document
  };
}
function renderAccountAlertEmail(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const lines = [
    `<strong>Status:</strong> ${escapeHtml(input.statusLabel)}`,
    ...input.availableBalanceFormatted ? [`<strong>Available Balance:</strong> ${escapeHtml(input.availableBalanceFormatted)}`] : [],
    ...input.reference ? [`<strong>Reference:</strong> ${escapeHtml(input.reference)}`] : [],
    `<strong>Recorded At (UTC):</strong> ${escapeHtml(input.occurredAt)}`
  ];
  const ctaUrl = input.actionPath ? configuredPage(input.actionPath) : configuredPage("/app");
  const document = render({
    preheader: `${input.heading} \u2014 ${input.statusLabel}`,
    heading: input.heading,
    paragraphs: [
      `Hello ${name},`,
      escapeHtml(input.summary),
      "If you do not recognize this update or need support, sign in to your Beyond Financials portal and contact our compliance team immediately."
    ],
    panel: {
      title: "Account alert",
      lines
    },
    ...ctaUrl ? { cta: { label: "Open Customer Portal", href: ctaUrl } } : {},
    footerNote: "This is an automated operational alert for your Beyond Financials account."
  });
  return {
    subject: `${input.heading} \u2014 Beyond Financials`,
    ...document
  };
}
function renderMonthlyStatementEmail(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const statementsUrl = configuredPage("/app/statements");
  const document = render({
    preheader: `Your Beyond Financials ${input.periodLabel} NGN wallet statement summary.`,
    heading: `Monthly Account Statement \u2014 ${input.periodLabel}`,
    paragraphs: [
      `Hello ${name},`,
      `Here is the verified summary for your Beyond Financials NGN Wallet (${escapeHtml(input.accountNumber)}) covering ${escapeHtml(input.periodLabel)}.`,
      "Sign in to your portal to print the full itemized ledger or export a spreadsheet-ready CSV copy."
    ],
    panel: {
      title: `Statement summary (${input.entryCount} posted entries)`,
      lines: [
        `<strong>Account Number:</strong> ${escapeHtml(input.accountNumber)}`,
        `<strong>Opening Balance:</strong> ${escapeHtml(input.openingBalance)}`,
        `<strong>Total Credits:</strong> ${escapeHtml(input.totalCredits)}`,
        `<strong>Total Debits:</strong> ${escapeHtml(input.totalDebits)}`,
        `<strong>Closing Balance:</strong> ${escapeHtml(input.closingBalance)}`,
        `<strong>Verification Checksum:</strong> ${escapeHtml(input.verificationHash.slice(0, 24))}`
      ]
    },
    ...statementsUrl ? { cta: { label: "Open Full Statement", href: statementsUrl } } : {},
    footerNote: "Requested from your authenticated Beyond Financials customer portal."
  });
  return {
    subject: `Beyond Financials Statement Summary (${input.periodLabel})`,
    ...document
  };
}
function renderStaffInvitation(input) {
  const name = escapeHtml(escapeText(input.firstName).slice(0, 80));
  const inviter = input.inviterName ? escapeHtml(escapeText(input.inviterName).slice(0, 120)) : "A Beyond Financials Super Administrator";
  const rolesLabel = escapeHtml(input.roles.join(", "));
  const expiresLabel = escapeHtml(input.expiresAt);
  const document = render({
    preheader: "You have been invited to activate a Beyond Financials staff account.",
    heading: "You are invited to Beyond Financials",
    paragraphs: [
      `Hello ${name},`,
      `${inviter} has invited you to activate a Beyond Financials staff account. Use the single-use invitation link below to set your password and complete onboarding.`,
      "If you were not expecting this invitation, you can safely ignore this email and no account will be created."
    ],
    panel: {
      title: "Invitation details",
      lines: [
        `<strong>Assigned Role(s):</strong> ${rolesLabel}`,
        `<strong>Expires (UTC):</strong> ${expiresLabel}`
      ]
    },
    cta: { label: "Accept Staff Invitation", href: input.inviteUrl },
    secondaryLink: { label: "Or copy this invitation link", href: input.inviteUrl },
    footerNote: "This single-use staff invitation link expires automatically. Beyond Financials will never ask you to send your password by email."
  });
  return {
    subject: "Your Beyond Financials staff invitation",
    ...document
  };
}

// server/services/emailService.ts
var import_resend = require("resend");
var completed = /* @__PURE__ */ new Map();
var inflight = /* @__PURE__ */ new Map();
var deliveryLog = [];
var MAX_LOG = 500;
var testTransport = null;
var TRANSIENT_STATUS = /* @__PURE__ */ new Set([408, 409, 425, 429, 500, 502, 503, 504]);
var RESEND_API_ORIGIN = "https://api.resend.com";
var AUTH_ERROR_NAMES = /* @__PURE__ */ new Set(["missing_api_key", "invalid_api_key"]);
var PERMISSION_ERROR_NAMES = /* @__PURE__ */ new Set(["restricted_api_key", "invalid_access"]);
var RATE_LIMIT_NAMES = /* @__PURE__ */ new Set(["rate_limit_exceeded"]);
var QUOTA_NAMES = /* @__PURE__ */ new Set(["monthly_quota_exceeded", "daily_quota_exceeded"]);
function classifyProviderFailure(statusCode, name, message) {
  const code = (name || "").trim().toLowerCase();
  const text = (message || "").toLowerCase();
  const domainUnverified = /domain/.test(text) && /verif/.test(text);
  if (AUTH_ERROR_NAMES.has(code) || statusCode === 401 || /invalid api key|missing api key|unauthorized/.test(text)) {
    return { reason: "authentication_error", retry: false };
  }
  if (domainUnverified) {
    return { reason: "domain_unverified", retry: false };
  }
  if (code === "invalid_from_address") {
    return { reason: "invalid_sender", retry: false };
  }
  if (PERMISSION_ERROR_NAMES.has(code) || statusCode === 403) {
    return { reason: "permission_error", retry: false };
  }
  if (QUOTA_NAMES.has(code)) {
    return { reason: "rate_limited", retry: false };
  }
  if (RATE_LIMIT_NAMES.has(code) || statusCode === 429) {
    return { reason: "rate_limited", retry: true };
  }
  if (statusCode === 0 || TRANSIENT_STATUS.has(statusCode) || code === "internal_server_error" || code === "application_error") {
    return { reason: statusCode === 0 ? "network_error" : "provider_error", retry: true };
  }
  return { reason: "provider_error", retry: false };
}
function maskEmail(email) {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.indexOf("@");
  if (at <= 0) return "[redacted]";
  return `${trimmed.slice(0, 1)}***@${trimmed.slice(at + 1)}`;
}
function scrubSensitiveText(value) {
  return value.replace(/re_[A-Za-z0-9_]+/g, "[redacted]").replace(/\b(reset|verify|unsub|sinv)_[a-f0-9]{8,}\b/gi, "[redacted-token]").replace(/([?&]token=)[^&\s]+/gi, "$1[redacted]").slice(0, 300);
}
function activeTransport() {
  if (process.env.NODE_ENV === "production") return null;
  return testTransport;
}
function logDelivery(entry) {
  deliveryLog.unshift(entry);
  if (deliveryLog.length > MAX_LOG) deliveryLog.pop();
  const provider = entry.providerMessageId ? ` provider=${entry.providerMessageId}` : "";
  const correlation = entry.correlationId ? ` correlation=${entry.correlationId}` : "";
  const reason = entry.reason ? ` reason=${entry.reason}` : "";
  console.info(
    `[EMAIL] ${entry.status} template=${entry.template} to=${entry.recipient} attempts=${entry.attempts}${reason}${provider}${correlation}`
  );
}
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
async function resendTransport(apiKey, payload) {
  const resend = new import_resend.Resend(apiKey);
  if (resend.baseUrl !== RESEND_API_ORIGIN) {
    return {
      ok: false,
      statusCode: 0,
      name: "application_error",
      message: "Unexpected email provider endpoint."
    };
  }
  const replyTo = payload.replyTo && isSafeEmailAddress(payload.replyTo) ? payload.replyTo : void 0;
  const result = await resend.emails.send(
    {
      from: payload.from,
      to: payload.to,
      subject: payload.subject,
      html: payload.html,
      text: payload.text,
      replyTo
    },
    { idempotencyKey: payload.idempotencyKey }
  );
  if (result.error) {
    const error = result.error;
    return {
      ok: false,
      statusCode: error.statusCode ?? void 0,
      name: error.name,
      message: error.message || "Email provider rejected the request."
    };
  }
  return { ok: true, id: result.data?.id };
}
async function deliver(input) {
  const base = { template: input.template };
  if (!isSafeEmailAddress(input.to)) {
    return { ...base, status: "failed", reason: "invalid_recipient", attempts: 0 };
  }
  const injected = activeTransport();
  const runtime = resolveEmailRuntime();
  if (!injected && !runtime.canSend) {
    const reason = runtime.reason === "live" ? "unconfigured" : runtime.reason;
    return { ...base, status: "unavailable", reason, attempts: 0 };
  }
  const from = getEmailFrom();
  if (!injected && !isSafeFromAddress(from)) {
    return { ...base, status: "unavailable", reason: "invalid_sender", attempts: 0 };
  }
  const payload = {
    from: from || "Beyond Financials <notifications@example.com>",
    to: input.to.trim(),
    subject: input.subject,
    html: input.html,
    text: input.text,
    replyTo: getEmailReplyTo() || void 0,
    idempotencyKey: input.idempotencyKey
  };
  const transport = injected ? injected : {
    send: (message) => resendTransport(process.env.RESEND_API_KEY.trim(), message)
  };
  const maxAttempts = 2;
  let attempts = 0;
  let lastStatus = 0;
  let lastMessage = "";
  while (attempts < maxAttempts) {
    attempts += 1;
    try {
      const result = await transport.send(payload);
      if (result.ok) {
        return {
          ...base,
          status: "accepted",
          providerMessageId: result.id,
          attempts
        };
      }
      lastStatus = result.statusCode || 0;
      lastMessage = result.message || "provider_error";
      const classified = classifyProviderFailure(lastStatus, result.name, lastMessage);
      console.error(
        `[EMAIL] provider failure template=${input.template} status=${lastStatus || "network"} reason=${classified.reason} detail=${scrubSensitiveText(lastMessage)}`
      );
      if (!classified.retry || attempts >= maxAttempts) {
        return {
          ...base,
          status: "failed",
          reason: classified.reason,
          attempts
        };
      }
    } catch (error) {
      lastStatus = 0;
      lastMessage = error instanceof Error ? error.message : "network_error";
      const classified = classifyProviderFailure(0, void 0, lastMessage);
      console.error(
        `[EMAIL] provider failure template=${input.template} status=network reason=${classified.reason} detail=${scrubSensitiveText(lastMessage)}`
      );
      if (!classified.retry || attempts >= maxAttempts) {
        return {
          ...base,
          status: "failed",
          reason: classified.reason,
          attempts
        };
      }
    }
    const waitMs = process.env.NODE_ENV === "test" ? 20 : 400 * attempts;
    await delay(waitMs);
  }
  return {
    ...base,
    status: "failed",
    reason: lastStatus === 0 ? "network_error" : "provider_error",
    attempts
  };
}
async function lookupPersistedResult(idempotencyKey) {
  if (!isDatabaseConfigured()) return null;
  try {
    const res = await query(
      `SELECT template, status, reason, provider_message_id, attempts
         FROM email_delivery_logs
        WHERE idempotency_key = $1
          AND status <> 'skipped'
        ORDER BY created_at DESC
        LIMIT 1`,
      [idempotencyKey]
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      template: row.template,
      status: row.status,
      reason: row.reason ?? void 0,
      providerMessageId: row.provider_message_id ?? void 0,
      attempts: Number(row.attempts || 0)
    };
  } catch {
    return null;
  }
}
async function persistDeliveryLog(idempotencyKey, entry) {
  if (!isDatabaseConfigured()) return;
  try {
    await query(
      `INSERT INTO email_delivery_logs
         (idempotency_key, template, status, reason, recipient_masked, provider_message_id, attempts, correlation_id, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        idempotencyKey,
        entry.template,
        entry.status,
        entry.reason || null,
        entry.recipient,
        entry.providerMessageId || null,
        entry.attempts,
        entry.correlationId || null,
        entry.at
      ]
    );
  } catch {
  }
}
async function sendEmail(input) {
  const existing = completed.get(input.idempotencyKey) || await lookupPersistedResult(input.idempotencyKey);
  if (existing) {
    completed.set(input.idempotencyKey, existing);
    const duplicate = existing.status === "accepted" ? { ...existing, status: "skipped", reason: "duplicate" } : existing;
    const entry = {
      at: (/* @__PURE__ */ new Date()).toISOString(),
      template: input.template,
      status: duplicate.status,
      reason: duplicate.reason,
      recipient: maskEmail(input.to),
      attempts: 0,
      correlationId: input.correlationId
    };
    logDelivery(entry);
    await persistDeliveryLog(input.idempotencyKey, entry);
    return duplicate;
  }
  const pending = inflight.get(input.idempotencyKey);
  if (pending) return pending;
  const promise = deliver(input).then(async (result) => {
    completed.set(input.idempotencyKey, result);
    const entry = {
      at: (/* @__PURE__ */ new Date()).toISOString(),
      template: input.template,
      status: result.status,
      reason: result.reason,
      recipient: maskEmail(input.to),
      providerMessageId: result.providerMessageId,
      attempts: result.attempts,
      correlationId: input.correlationId
    };
    logDelivery(entry);
    await persistDeliveryLog(input.idempotencyKey, entry);
    return result;
  }).finally(() => {
    inflight.delete(input.idempotencyKey);
  });
  inflight.set(input.idempotencyKey, promise);
  return promise;
}

// server/services/notificationService.ts
function publicStatus(result) {
  return result.status;
}
async function safeSend(input) {
  try {
    return await sendEmail(input);
  } catch (error) {
    const message = error instanceof Error ? error.message : "notification_error";
    console.error(`[EMAIL] notification failed template=${input.template} detail=${scrubSensitiveText(message)}`);
    return {
      status: "failed",
      reason: "network_error",
      attempts: 0,
      template: input.template
    };
  }
}
async function notifyWaitlistCreated(input) {
  if (!isSafeEmailAddress(input.email)) return "failed";
  const unsubscribeToken = await leadStore.createUnsubscribeToken(input.leadId);
  const unsubscribeUrl = unsubscribeToken ? safeAppUrl(`/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`) : null;
  const message = renderWaitlistConfirmation({
    firstName: input.firstName,
    interests: input.interests,
    referenceId: input.leadId,
    unsubscribeUrl
  });
  const confirmation = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: `waitlist-confirmation:${input.leadId}`,
    template: "waitlist-confirmation",
    correlationId: input.correlationId
  });
  const inbox = getLeadsInbox();
  if (isSafeEmailAddress(inbox)) {
    const internal = renderInternalLeadNotification({
      referenceId: input.leadId,
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      interest: input.interest,
      segment: input.segment
    });
    await safeSend({
      to: inbox,
      subject: internal.subject,
      html: internal.html,
      text: internal.text,
      idempotencyKey: `lead-internal:${input.leadId}`,
      template: "lead-internal",
      correlationId: input.correlationId
    });
  }
  return publicStatus(confirmation);
}
async function notifyContactAccepted(input) {
  if (!isSafeEmailAddress(input.email)) return "failed";
  const acknowledgement = renderContactAcknowledgement({
    firstName: input.firstName,
    referenceId: input.referenceId,
    category: input.category
  });
  const confirmation = await safeSend({
    to: input.email,
    subject: acknowledgement.subject,
    html: acknowledgement.html,
    text: acknowledgement.text,
    idempotencyKey: `contact-ack:${input.referenceId}`,
    template: "contact-acknowledgement",
    correlationId: input.correlationId
  });
  const inbox = getContactInbox();
  if (isSafeEmailAddress(inbox)) {
    const internal = renderInternalContactNotification(input);
    await safeSend({
      to: inbox,
      subject: internal.subject,
      html: internal.html,
      text: internal.text,
      idempotencyKey: `contact-internal:${input.referenceId}`,
      template: "contact-internal",
      correlationId: input.correlationId
    });
  }
  return publicStatus(confirmation);
}
async function notifyEmailVerification(input) {
  const verifyUrl = safeAppUrl(`/verify-email?token=${encodeURIComponent(input.token)}`);
  if (!verifyUrl || !isSafeEmailAddress(input.email)) return "failed";
  const message = renderEmailVerification({ firstName: input.firstName, verifyUrl });
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: `email-verify:${input.userId}:${CryptoService.hashToken(input.token).slice(0, 16)}`,
    template: "email-verification",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}
async function notifyPasswordReset(input) {
  const resetUrl = safeAppUrl(`/reset-password?token=${encodeURIComponent(input.token)}`);
  if (!resetUrl || !isSafeEmailAddress(input.email)) return "failed";
  const message = renderPasswordReset({ firstName: input.firstName, resetUrl });
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: `password-reset:${input.userId}:${CryptoService.hashToken(input.token).slice(0, 16)}`,
    template: "password-reset",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}
async function notifyPasswordChanged(input) {
  if (!isSafeEmailAddress(input.email)) return "failed";
  const message = renderPasswordChanged({ firstName: input.firstName, changedAt: input.changedAt });
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: `password-changed:${input.userId}:${input.changedAt}`,
    template: "password-changed",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}
async function notifyTransactionReceipt(input) {
  if (!isSafeEmailAddress(input.email)) return "failed";
  const message = renderTransactionReceiptEmail(input);
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: input.idempotencyKey,
    template: "transaction-receipt",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}
async function notifyAccountAlert(input) {
  if (!isSafeEmailAddress(input.email)) return "failed";
  const message = renderAccountAlertEmail(input);
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: input.idempotencyKey,
    template: "account-alert",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}
async function notifyMonthlyStatementSummary(input) {
  if (!isSafeEmailAddress(input.email)) return "failed";
  const message = renderMonthlyStatementEmail(input);
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: input.idempotencyKey,
    template: "monthly-statement-summary",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}
async function notifyStaffInvitation(input) {
  const inviteUrl = safeAppUrl(`/staff-invite?token=${encodeURIComponent(input.token)}`);
  if (!inviteUrl || !isSafeEmailAddress(input.email)) return "failed";
  const message = renderStaffInvitation({
    firstName: input.firstName,
    inviterName: input.inviterName,
    roles: input.roles,
    inviteUrl,
    expiresAt: input.expiresAt
  });
  const result = await safeSend({
    to: input.email,
    subject: message.subject,
    html: message.html,
    text: message.text,
    idempotencyKey: `staff-invite:${input.invitationId}:${CryptoService.hashToken(input.token).slice(0, 16)}`,
    template: "staff-invitation",
    correlationId: input.correlationId
  });
  return publicStatus(result);
}

// server/services/rateLimitStore.ts
var import_crypto4 = __toESM(require("crypto"), 1);
var CONSUME_BUCKET_SQL = `
  INSERT INTO rate_limit_buckets (bucket_key, scope, hit_count, reset_at, created_at, updated_at)
  VALUES ($1, $2, 1, NOW() + ($3::double precision * INTERVAL '1 millisecond'), NOW(), NOW())
  ON CONFLICT (bucket_key) DO UPDATE
    SET hit_count = CASE
          WHEN rate_limit_buckets.reset_at <= NOW() THEN 1
          ELSE rate_limit_buckets.hit_count + 1
        END,
        reset_at = CASE
          WHEN rate_limit_buckets.reset_at <= NOW() THEN NOW() + ($3::double precision * INTERVAL '1 millisecond')
          ELSE rate_limit_buckets.reset_at
        END,
        updated_at = NOW()
  RETURNING hit_count, reset_at, NOW() AS server_now
`;
var PRUNE_EXPIRED_BUCKETS_SQL = `
  WITH candidates AS (
    SELECT bucket_key
    FROM rate_limit_buckets
    WHERE reset_at <= NOW() - ($1::double precision * INTERVAL '1 millisecond')
    ORDER BY reset_at ASC
    LIMIT $2::integer
    FOR UPDATE SKIP LOCKED
  )
  DELETE FROM rate_limit_buckets AS target
  USING candidates
  WHERE target.bucket_key = candidates.bucket_key
`;
var CLEANUP_EVERY_N_HITS = 100;
var CLEANUP_MIN_INTERVAL_MS = 5 * 60 * 1e3;
var CLEANUP_STARTUP_JITTER_MAX_MS = 2 * 60 * 1e3;
var CLEANUP_GRACE_MS = 60 * 1e3;
var CLEANUP_BATCH_LIMIT = 500;
var CLEANUP_MAX_BATCHES_PER_RUN = 10;
var TEST_MODE_MIN_CEILING = 1e4;
var ALLOWLISTED_PG_SQLSTATES = /* @__PURE__ */ new Set([
  // Class 08 — Connection Exception
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "08007",
  "08P01",
  // Class 28 — Invalid Authorization Specification
  "28000",
  "28P01",
  // Class 40 — Transaction Rollback / Serialization / Deadlock
  "40001",
  "40P01",
  // Class 42 — Schema / Permission Error
  "42501",
  "42703",
  "42883",
  "42P01",
  // Class 53 — Insufficient Resources
  "53000",
  "53100",
  "53200",
  "53300",
  "53400",
  // Class 57 — Operator Intervention / Timeout / Shutdown
  "57000",
  "57014",
  "57P01",
  "57P02",
  "57P03"
]);
var ALLOWLISTED_NODE_NET_CODES = /* @__PURE__ */ new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "ERR_SOCKET_CLOSED",
  "UND_ERR_CONNECT_TIMEOUT"
]);
function extractAllowlistedCode(candidate) {
  if (typeof candidate !== "string") return null;
  const normalized = candidate.trim().toUpperCase();
  if (ALLOWLISTED_PG_SQLSTATES.has(normalized)) {
    return `PG_${normalized}`;
  }
  if (ALLOWLISTED_NODE_NET_CODES.has(normalized)) {
    return `NODE_${normalized}`;
  }
  return null;
}
function classifyDatabaseErrorCode(error) {
  if (error === void 0 || error === null) {
    return "DB_UNCONFIGURED";
  }
  if (typeof error === "object") {
    const record = error;
    const direct = extractAllowlistedCode(record.code);
    if (direct) return direct;
    if (record.cause && typeof record.cause === "object") {
      const nested = extractAllowlistedCode(record.cause.code);
      if (nested) return nested;
    }
  }
  return "UNKNOWN_DB_ERROR";
}
function resolveTrustProxySetting() {
  const raw = process.env.TRUST_PROXY_HOPS?.trim().toLowerCase();
  if (raw !== void 0 && raw !== "") {
    if (raw === "0" || raw === "false" || raw === "off" || raw === "none") {
      return false;
    }
    const parsed = Number.parseInt(raw, 10);
    if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 10) {
      return parsed;
    }
    return false;
  }
  if (Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production") {
    return 1;
  }
  if (process.env.NODE_ENV === "development" && Boolean(process.env.K_SERVICE?.trim())) {
    return 1;
  }
  return false;
}
function readRateLimitEnvInt(envVarName, defaultValue, minValue = 1, maxValue = 864e5) {
  const raw = process.env[envVarName]?.trim();
  if (!raw) return defaultValue;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < minValue || parsed > maxValue) {
    return defaultValue;
  }
  return parsed;
}
function normalizeClientIp(rawIp) {
  if (!rawIp || typeof rawIp !== "string") return "unknown";
  let cleaned = rawIp.trim();
  if (!cleaned) return "unknown";
  const zoneIdx = cleaned.indexOf("%");
  if (zoneIdx !== -1) {
    cleaned = cleaned.slice(0, zoneIdx);
  }
  if (cleaned.toLowerCase().startsWith("::ffff:")) {
    const v4Candidate = cleaned.slice(7);
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(v4Candidate)) {
      cleaned = v4Candidate;
    }
  }
  return cleaned.toLowerCase();
}
function resolveClientIp(req) {
  const raw = req.ip || req.socket?.remoteAddress || "";
  return normalizeClientIp(raw);
}
function buildHashedIpSubject(req) {
  const normalizedIp = resolveClientIp(req);
  const hashed = CryptoService.hashIp(normalizedIp);
  return `ip:${hashed || "unknown"}`;
}
function buildHashedEmailSubject(email) {
  const normalized = CryptoService.normalizeEmail(email);
  if (!normalized) return "email:unknown";
  const hashed = CryptoService.hashRateLimitSubject("email", normalized, 16);
  return `email:${hashed || "unknown"}`;
}
function buildUserOrHashedIpSubject(req) {
  if (req.user?.id) {
    return `user:${req.user.id}`;
  }
  return buildHashedIpSubject(req);
}
var DistributedRateLimitStore = class _DistributedRateLimitStore {
  constructor() {
    this.memBuckets = /* @__PURE__ */ new Map();
    this.hitsSinceCleanup = 0;
    this.lastCleanupAtMs = _DistributedRateLimitStore.computeInitialCleanupTimestamp();
    this.cleanupInFlight = false;
    // Test-only hooks (strictly ignored outside explicit development/test runtimes)
    this.testQueryExecutor = null;
    this.testEnforceLimits = false;
    this.testClockOffsetMs = 0;
  }
  static computeInitialCleanupTimestamp() {
    return Date.now() + import_crypto4.default.randomInt(0, CLEANUP_STARTUP_JITTER_MAX_MS);
  }
  isServerlessRuntime() {
    return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  }
  isDevOrTestRuntime() {
    if ((process.env.VERCEL_ENV || "").trim().toLowerCase() === "production") {
      return false;
    }
    const env = (process.env.NODE_ENV || "").trim();
    return env === "development" || env === "test";
  }
  isTestEnv() {
    return this.isDevOrTestRuntime() && (process.env.NODE_ENV || "").trim() === "test";
  }
  resolveEffectiveLimit(maxRequests, enforceInTests) {
    if (this.isTestEnv() && !enforceInTests && !this.testEnforceLimits) {
      return Math.max(maxRequests, TEST_MODE_MIN_CEILING);
    }
    return maxRequests;
  }
  getExecutor() {
    if (this.testQueryExecutor) {
      return this.testQueryExecutor;
    }
    if (isDatabaseConfigured()) {
      return query;
    }
    return null;
  }
  getMemNowMs() {
    return Date.now() + (this.isTestEnv() ? this.testClockOffsetMs : 0);
  }
  handleBackendUnavailable(scope, windowMs, limit, failureMode, error) {
    const errorCode = classifyDatabaseErrorCode(error);
    if (failureMode === "fail-open") {
      console.warn(
        `[RATE_LIMIT] Persistent rate-limit store unavailable; failing open for non-security scope=${scope} (errorCode=${errorCode}).`
      );
      const now = Date.now();
      return {
        allowed: true,
        hitCount: 0,
        limit,
        remaining: limit,
        resetAtMs: now + windowMs,
        retryAfterSeconds: 0,
        degraded: true
      };
    }
    console.error(
      `[RATE_LIMIT] Persistent rate-limit store unavailable; failing closed for security-sensitive scope=${scope} (errorCode=${errorCode}).`
    );
    throw new AppError(
      "Service temporarily unavailable. Please try again shortly.",
      503,
      "RATE_LIMIT_BACKEND_UNAVAILABLE"
    );
  }
  /**
   * Atomically consumes 1 token from a distributed rate-limit bucket.
   */
  async consume(input) {
    const scope = input.scope.trim();
    const subjectKey = input.subjectKey.trim();
    const windowMs = Math.max(1e3, Math.floor(input.windowMs));
    const limit = Math.max(1, Math.floor(this.resolveEffectiveLimit(input.maxRequests, input.enforceInTests)));
    const failureMode = input.failureMode ?? "fail-closed";
    const bucketKey = `${scope}:${subjectKey}`;
    const executor = this.getExecutor();
    if (!executor) {
      if (!this.isDevOrTestRuntime()) {
        return this.handleBackendUnavailable(scope, windowMs, limit, failureMode);
      }
      return this.consumeInMemory(bucketKey, scope, windowMs, limit);
    }
    try {
      const result = await executor(CONSUME_BUCKET_SQL, [
        bucketKey,
        scope,
        windowMs
      ]);
      const row = result.rows[0];
      if (!row) {
        throw new Error("Rate-limit upsert returned no rows.");
      }
      const hitCount = Number(row.hit_count);
      const resetAtMs = row.reset_at instanceof Date ? row.reset_at.getTime() : new Date(row.reset_at).getTime();
      const serverNowMs = row.server_now instanceof Date ? row.server_now.getTime() : new Date(row.server_now).getTime();
      if (!Number.isFinite(hitCount) || hitCount < 1 || !Number.isFinite(resetAtMs) || !Number.isFinite(serverNowMs)) {
        throw new Error("Rate-limit upsert returned invalid numeric/timestamp values.");
      }
      const remaining = Math.max(0, limit - hitCount);
      const allowed = hitCount <= limit;
      const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((resetAtMs - serverNowMs) / 1e3));
      this.maybeTriggerCleanup(executor);
      return {
        allowed,
        hitCount,
        limit,
        remaining,
        resetAtMs,
        retryAfterSeconds,
        degraded: false
      };
    } catch (error) {
      return this.handleBackendUnavailable(scope, windowMs, limit, failureMode, error);
    }
  }
  consumeInMemory(bucketKey, scope, windowMs, limit) {
    const now = this.getMemNowMs();
    let bucket = this.memBuckets.get(bucketKey);
    if (!bucket || bucket.resetAtMs <= now) {
      bucket = {
        scope,
        hitCount: 1,
        resetAtMs: now + windowMs
      };
      this.memBuckets.set(bucketKey, bucket);
    } else {
      bucket.hitCount += 1;
    }
    this.hitsSinceCleanup += 1;
    if (this.hitsSinceCleanup >= CLEANUP_EVERY_N_HITS) {
      this.hitsSinceCleanup = 0;
      for (const [k, entry] of this.memBuckets.entries()) {
        if (entry.resetAtMs <= now) {
          this.memBuckets.delete(k);
        }
      }
    }
    const allowed = bucket.hitCount <= limit;
    const remaining = Math.max(0, limit - bucket.hitCount);
    const retryAfterSeconds = allowed ? 0 : Math.max(1, Math.ceil((bucket.resetAtMs - now) / 1e3));
    return {
      allowed,
      hitCount: bucket.hitCount,
      limit,
      remaining,
      resetAtMs: bucket.resetAtMs,
      retryAfterSeconds,
      degraded: false
    };
  }
  maybeTriggerCleanup(executor) {
    if (this.isServerlessRuntime()) {
      return;
    }
    this.hitsSinceCleanup += 1;
    const now = Date.now();
    const shouldRun = !this.cleanupInFlight && (this.hitsSinceCleanup >= CLEANUP_EVERY_N_HITS || now - this.lastCleanupAtMs >= CLEANUP_MIN_INTERVAL_MS);
    if (!shouldRun) return;
    this.hitsSinceCleanup = 0;
    this.lastCleanupAtMs = now;
    this.cleanupInFlight = true;
    void executor(PRUNE_EXPIRED_BUCKETS_SQL, [CLEANUP_GRACE_MS, CLEANUP_BATCH_LIMIT]).catch((error) => {
      const errorCode = classifyDatabaseErrorCode(error);
      console.warn(
        `[RATE_LIMIT] Opportunistic cleanup failed (non-fatal; errorCode=${errorCode}).`
      );
    }).finally(() => {
      this.cleanupInFlight = false;
    });
  }
  /**
   * Explicitly removes expired rate-limit rows (bounded batch) for maintenance or tests.
   */
  async pruneExpiredBuckets(graceMs = 0, limit = CLEANUP_BATCH_LIMIT) {
    const safeGrace = Math.max(0, Math.floor(graceMs));
    const safeLimit = Math.max(1, Math.min(1e4, Math.floor(limit)));
    const executor = this.getExecutor();
    if (!executor) {
      if (!this.isDevOrTestRuntime()) {
        throw new AppError(
          "Service temporarily unavailable. Please try again shortly.",
          503,
          "RATE_LIMIT_BACKEND_UNAVAILABLE"
        );
      }
      const cutoff = this.getMemNowMs() - safeGrace;
      let deleted = 0;
      for (const [key, entry] of this.memBuckets.entries()) {
        if (entry.resetAtMs <= cutoff) {
          this.memBuckets.delete(key);
          deleted += 1;
          if (deleted >= safeLimit) break;
        }
      }
      return deleted;
    }
    const res = await executor(PRUNE_EXPIRED_BUCKETS_SQL, [safeGrace, safeLimit]);
    return res.rowCount ?? 0;
  }
  /**
   * Executes bounded sequential batches of `pruneExpiredBuckets()` and awaits completion.
   * Designed for scheduled maintenance endpoints (e.g., Vercel Cron) so table growth stays
   * bounded while each SQL statement deletes at most `batchLimit` unlocked rows.
   */
  async pruneExpiredBucketsBatched(options) {
    const safeGraceMs = Math.max(0, Math.floor(options?.graceMs ?? CLEANUP_GRACE_MS));
    const safeBatchLimit = Math.max(
      1,
      Math.min(CLEANUP_BATCH_LIMIT, Math.floor(options?.batchLimit ?? CLEANUP_BATCH_LIMIT))
    );
    const safeMaxBatches = Math.max(
      1,
      Math.min(CLEANUP_MAX_BATCHES_PER_RUN, Math.floor(options?.maxBatches ?? CLEANUP_MAX_BATCHES_PER_RUN))
    );
    let prunedCount = 0;
    let batchesExecuted = 0;
    let lastBatchDeleted = 0;
    for (let i = 0; i < safeMaxBatches; i += 1) {
      const deleted = await this.pruneExpiredBuckets(safeGraceMs, safeBatchLimit);
      batchesExecuted += 1;
      prunedCount += deleted;
      lastBatchDeleted = deleted;
      if (deleted < safeBatchLimit) {
        break;
      }
    }
    return {
      prunedCount,
      batchesExecuted,
      hasMore: batchesExecuted >= safeMaxBatches && lastBatchDeleted >= safeBatchLimit
    };
  }
  /**
   * Test-only utilities (strictly no-ops outside explicit development/test runtimes).
   */
  resetForTests() {
    if (!this.isDevOrTestRuntime()) return;
    this.memBuckets.clear();
    this.hitsSinceCleanup = 0;
    this.lastCleanupAtMs = _DistributedRateLimitStore.computeInitialCleanupTimestamp();
    this.cleanupInFlight = false;
    this.testClockOffsetMs = 0;
  }
  setEnforceLimitsInTests(enforce) {
    if (!this.isDevOrTestRuntime()) return;
    this.testEnforceLimits = enforce;
  }
  setQueryExecutorForTests(executor) {
    if (executor === null) {
      this.testQueryExecutor = null;
      return;
    }
    if (!this.isTestEnv()) return;
    this.testQueryExecutor = executor;
  }
  advanceTestClockMs(deltaMs) {
    if (!this.isTestEnv()) return;
    this.testClockOffsetMs += deltaMs;
  }
  getInMemoryBucketKeysForTests() {
    if (!this.isDevOrTestRuntime()) return [];
    return Array.from(this.memBuckets.keys());
  }
};
var rateLimitStore = new DistributedRateLimitStore();

// server/middleware/authRateLimit.ts
function applyRateLimitHeaders(res, decision) {
  if (decision.degraded) return;
  res.setHeader("X-RateLimit-Limit", String(decision.limit));
  res.setHeader("X-RateLimit-Remaining", String(decision.remaining));
  res.setHeader("X-RateLimit-Reset", String(Math.ceil(decision.resetAtMs / 1e3)));
  if (!decision.allowed) {
    res.setHeader("Retry-After", String(Math.max(1, decision.retryAfterSeconds)));
  }
}
function selectStrictestRateLimitDecision(primary, ...others) {
  const all = [primary, ...others];
  const nonDegraded = all.filter((d) => !d.degraded);
  if (nonDegraded.length === 0) {
    return primary;
  }
  const blocked = nonDegraded.filter((d) => !d.allowed);
  if (blocked.length > 0) {
    return blocked.reduce((strictest, current) => {
      if (current.retryAfterSeconds !== strictest.retryAfterSeconds) {
        return current.retryAfterSeconds > strictest.retryAfterSeconds ? current : strictest;
      }
      if (current.resetAtMs !== strictest.resetAtMs) {
        return current.resetAtMs > strictest.resetAtMs ? current : strictest;
      }
      return current.limit < strictest.limit ? current : strictest;
    });
  }
  return nonDegraded.reduce((strictest, current) => {
    if (current.remaining !== strictest.remaining) {
      return current.remaining < strictest.remaining ? current : strictest;
    }
    if (current.limit !== strictest.limit) {
      return current.limit < strictest.limit ? current : strictest;
    }
    return current.resetAtMs > strictest.resetAtMs ? current : strictest;
  });
}
function createDistributedRateLimiter(options) {
  const {
    scope,
    windowMs,
    maxRequests,
    windowMsEnvVar,
    maxRequestsEnvVar,
    keyGenerator = buildHashedIpSubject,
    errorCode = "RATE_LIMIT_EXCEEDED",
    message,
    failureMode = "fail-closed",
    enforceInTests,
    store = rateLimitStore
  } = options;
  return async (req, res, next) => {
    try {
      const resolvedWindowMs = windowMsEnvVar ? readRateLimitEnvInt(windowMsEnvVar, windowMs, 1e3, 864e5) : windowMs;
      const resolvedMaxRequests = maxRequestsEnvVar ? readRateLimitEnvInt(maxRequestsEnvVar, maxRequests, 1, 1e5) : maxRequests;
      const subjectKey = keyGenerator(req);
      const decision = await store.consume({
        scope,
        subjectKey,
        windowMs: resolvedWindowMs,
        maxRequests: resolvedMaxRequests,
        failureMode,
        enforceInTests
      });
      applyRateLimitHeaders(res, decision);
      if (!decision.allowed) {
        const retryAfter = Math.max(1, decision.retryAfterSeconds);
        const errorMessage = typeof message === "function" ? message(retryAfter) : message || `Too many requests. Please wait ${retryAfter} seconds before trying again.`;
        return next(new AppError(errorMessage, 429, errorCode));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}
function createAuthRateLimiter(options) {
  const {
    windowMs,
    maxRequests,
    endpointName,
    windowMsEnvVar,
    maxRequestsEnvVar,
    keyGenerator,
    failureMode = "fail-closed"
  } = options;
  return createDistributedRateLimiter({
    scope: `auth:${endpointName}`,
    windowMs,
    maxRequests,
    windowMsEnvVar,
    maxRequestsEnvVar,
    keyGenerator,
    errorCode: "RATE_LIMIT_EXCEEDED",
    failureMode,
    message: (retryAfterSeconds) => `Too many authentication requests for ${endpointName}. Please wait ${retryAfterSeconds} seconds before trying again.`
  });
}
var loginRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 10,
  // 10 login attempts per 15 min per hashed IP
  windowMsEnvVar: "RATE_LIMIT_LOGIN_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_LOGIN_MAX",
  endpointName: "login",
  failureMode: "fail-closed"
});
var registerRateLimiter = createAuthRateLimiter({
  windowMs: 60 * 60 * 1e3,
  // 1 hour
  maxRequests: 10,
  // 10 registrations per hour per hashed IP
  windowMsEnvVar: "RATE_LIMIT_REGISTER_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_REGISTER_MAX",
  endpointName: "register",
  failureMode: "fail-closed"
});
var passwordRecoveryRateLimiter = createAuthRateLimiter({
  windowMs: 30 * 60 * 1e3,
  // 30 mins
  maxRequests: 5,
  // 5 recovery / verification requests per 30 mins per hashed IP
  windowMsEnvVar: "RATE_LIMIT_RECOVERY_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_RECOVERY_MAX",
  endpointName: "recovery",
  failureMode: "fail-closed"
});
var resendVerificationRateLimiter = createAuthRateLimiter({
  windowMs: 30 * 60 * 1e3,
  // 30 mins
  maxRequests: 5,
  // 5 resend requests per 30 mins per authenticated user
  windowMsEnvVar: "RATE_LIMIT_RECOVERY_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_RECOVERY_MAX",
  endpointName: "resend-verification",
  keyGenerator: buildUserOrHashedIpSubject,
  failureMode: "fail-closed"
});
var passwordChangeRateLimiter = createAuthRateLimiter({
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 6,
  // 6 password change attempts per 15 mins per user (or hashed IP)
  windowMsEnvVar: "RATE_LIMIT_PASSWORD_CHANGE_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_PASSWORD_CHANGE_MAX",
  endpointName: "password-change",
  keyGenerator: buildUserOrHashedIpSubject,
  failureMode: "fail-closed"
});
var adminAuthVerifyRateLimiter = createDistributedRateLimiter({
  scope: "admin:auth-verify",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 8,
  // 8 verification attempts per 15 mins per hashed IP
  windowMsEnvVar: "RATE_LIMIT_ADMIN_VERIFY_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_VERIFY_MAX",
  keyGenerator: buildHashedIpSubject,
  errorCode: "RATE_LIMIT_EXCEEDED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many administrator verification requests. Please wait ${retryAfterSeconds} seconds before trying again.`
});
var webauthnRegisterRateLimiter = createDistributedRateLimiter({
  scope: "auth:webauthn-register",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 10,
  // 10 biometric enrollment requests per 15 mins per user
  windowMsEnvVar: "RATE_LIMIT_WEBAUTHN_REGISTER_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_WEBAUTHN_REGISTER_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "RATE_LIMIT_EXCEEDED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many biometric registration requests. Please wait ${retryAfterSeconds} seconds before trying again.`
});
var sessionEndpointRateLimiter = createDistributedRateLimiter({
  scope: "auth:session",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 120,
  // 120 session checks / management ops per 15 mins per hashed IP
  windowMsEnvVar: "RATE_LIMIT_SESSION_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_SESSION_MAX",
  keyGenerator: buildHashedIpSubject,
  errorCode: "RATE_LIMIT_EXCEEDED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many session requests. Please wait ${retryAfterSeconds} seconds before trying again.`
});
var adminKycReviewRateLimiter = createDistributedRateLimiter({
  scope: "admin:kyc-review",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 40,
  // 40 KYC review mutations per 15 mins per reviewer
  windowMsEnvVar: "RATE_LIMIT_ADMIN_KYC_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_KYC_REVIEW_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_KYC_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many KYC review requests. Please wait ${retryAfterSeconds} seconds before retrying.`
});
var adminKycDocumentDownloadRateLimiter = createDistributedRateLimiter({
  scope: "admin:kyc-document-download",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 30,
  // 30 decrypted PII document downloads per 15 mins per reviewer
  windowMsEnvVar: "RATE_LIMIT_ADMIN_KYC_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_KYC_DOC_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_KYC_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many KYC document download requests. Please wait ${retryAfterSeconds} seconds before retrying.`
});
var adminWealthReviewRateLimiter = createDistributedRateLimiter({
  scope: "admin:wealth-review",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 40,
  // 40 wealth enrollment reviews per 15 mins per reviewer
  windowMsEnvVar: "RATE_LIMIT_ADMIN_WEALTH_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_WEALTH_REVIEW_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_WEALTH_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many wealth review requests. Please wait ${retryAfterSeconds} seconds before retrying.`
});
var adminLeadMutationRateLimiter = createDistributedRateLimiter({
  scope: "admin:lead-mutation",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 60,
  // 60 lead mutations per 15 mins per admin
  windowMsEnvVar: "RATE_LIMIT_ADMIN_LEADS_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_LEADS_MUTATION_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_LEADS_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many lead update requests. Please wait ${retryAfterSeconds} seconds before retrying.`
});
var adminContactMutationRateLimiter = createDistributedRateLimiter({
  scope: "admin:contact-mutation",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 60,
  // 60 contact status mutations per 15 mins per admin
  windowMsEnvVar: "RATE_LIMIT_ADMIN_LEADS_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_CONTACTS_MUTATION_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_CONTACTS_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many contact enquiry update requests. Please wait ${retryAfterSeconds} seconds before retrying.`
});
var reauthRateLimiter = createDistributedRateLimiter({
  scope: "auth:reauthenticate",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 6,
  // 6 re-authentication attempts per 15 mins per user/IP
  windowMsEnvVar: "RATE_LIMIT_REAUTH_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_REAUTH_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "RATE_LIMIT_EXCEEDED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many password confirmation attempts. Please wait ${retryAfterSeconds} seconds before trying again.`
});
var staffInviteAcceptRateLimiter = createDistributedRateLimiter({
  scope: "auth:staff-invite-accept",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 10,
  // 10 attempts per 15 mins per hashed IP
  windowMsEnvVar: "RATE_LIMIT_STAFF_INVITE_ACCEPT_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_STAFF_INVITE_ACCEPT_MAX",
  keyGenerator: buildHashedIpSubject,
  errorCode: "STAFF_INVITE_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many staff invitation requests. Please wait ${retryAfterSeconds} seconds before trying again.`
});
var adminStaffMutationRateLimiter = createDistributedRateLimiter({
  scope: "admin:staff-mutation",
  windowMs: 15 * 60 * 1e3,
  // 15 mins
  maxRequests: 30,
  // 30 staff management mutations per 15 mins per SUPER_ADMIN
  windowMsEnvVar: "RATE_LIMIT_ADMIN_STAFF_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_STAFF_MUTATION_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_STAFF_RATE_LIMITED",
  failureMode: "fail-closed",
  message: (retryAfterSeconds) => `Too many staff management requests. Please wait ${retryAfterSeconds} seconds before retrying.`
});

// server/routes/waitlist.ts
var waitlistRouter = (0, import_express2.Router)();
var EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var PHONE_CLEAN_REGEX = /^(?:\+234|0)[789][01]\d{8}$/;
var SENSITIVE_KEYWORDS = [
  /\bbvn\b[\s\S]{0,15}\d{11}/i,
  /\bnin\b[\s\S]{0,15}\d{11}/i,
  /\b(?:\d[ -]*?){13,19}\b/,
  // Potential card PAN
  /\bpassword\b/i,
  /\bcvv\b[\s\S]{0,10}\d{3,4}/i,
  /\b(?:card|atm|secret)\s+pin\b/i,
  /\bseed\s*phrase\b/i,
  /\bprivate\s*key\b/i
];
async function enforceWaitlistRateLimit(req, res, scope, email) {
  const windowMs = readRateLimitEnvInt("RATE_LIMIT_WAITLIST_WINDOW_MS", 10 * 60 * 1e3);
  const maxRequests = readRateLimitEnvInt("RATE_LIMIT_WAITLIST_MAX", 6, 1, 1e4);
  const ipDecision = await rateLimitStore.consume({
    scope,
    subjectKey: buildHashedIpSubject(req),
    windowMs,
    maxRequests,
    failureMode: "fail-open"
  });
  if (!ipDecision.allowed) {
    applyRateLimitHeaders(res, ipDecision);
    return false;
  }
  if (typeof email === "string" && email.trim().length > 0) {
    const emailDecision = await rateLimitStore.consume({
      scope,
      subjectKey: buildHashedEmailSubject(email),
      windowMs,
      maxRequests,
      failureMode: "fail-open"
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
waitlistRouter.post("/", async (req, res, next) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      primaryInterest,
      customerSegment = "individual",
      notes,
      consentAccepted,
      consent,
      source = "HOMEPAGE",
      country = "NG",
      referralCode,
      utmSource,
      utmMedium,
      utmCampaign,
      utmContent,
      landingPage
    } = req.body;
    const validationErrors = {};
    if (!await enforceWaitlistRateLimit(req, res, "public:waitlist", email)) {
      throw new AppError(
        "Too many waitlist submissions received recently. Please wait a few minutes before trying again.",
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }
    if (!firstName || typeof firstName !== "string" || firstName.trim().length < 2) {
      validationErrors.firstName = ["First name is required (minimum 2 characters)."];
    }
    if (!lastName || typeof lastName !== "string" || lastName.trim().length < 2) {
      validationErrors.lastName = ["Last name is required (minimum 2 characters)."];
    }
    if (!email || typeof email !== "string" || !EMAIL_REGEX.test(email.trim().toLowerCase())) {
      validationErrors.email = ["A valid email address is required."];
    }
    if (phoneNumber && typeof phoneNumber === "string" && phoneNumber.trim().length > 0) {
      const sanitizedPhone = phoneNumber.replace(/[\s-]/g, "");
      if (!PHONE_CLEAN_REGEX.test(sanitizedPhone) && sanitizedPhone.length < 10) {
        validationErrors.phoneNumber = ["Please provide a valid Nigerian phone number (e.g. 08012345678 or +2348012345678)."];
      }
    }
    if (!primaryInterest || typeof primaryInterest !== "string" || primaryInterest.trim().length === 0) {
      validationErrors.primaryInterest = ["Please select a valid area of interest."];
    }
    const combinedText = `${notes || ""} ${referralCode || ""}`;
    for (const pattern of SENSITIVE_KEYWORDS) {
      if (pattern.test(combinedText)) {
        validationErrors.notes = [
          "Security Notice: For your safety, do NOT include BVN, NIN, card details, PINs, passwords, or recovery phrases in waitlist forms."
        ];
        break;
      }
    }
    const isConsentGiven = Boolean(consentAccepted !== void 0 ? consentAccepted : consent);
    if (!isConsentGiven) {
      validationErrors.consentAccepted = ["You must agree to receive early access updates and communications."];
    }
    if (Object.keys(validationErrors).length > 0) {
      throw new AppError("Waitlist registration failed validation.", 422, "VALIDATION_FAILED", validationErrors);
    }
    const { lead, isDuplicate } = await leadStore.createOrUpdateLead({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      phoneNumber: phoneNumber ? phoneNumber.trim() : void 0,
      primaryInterest,
      customerSegment,
      notes: notes ? String(notes).trim().slice(0, 300) : void 0,
      consent: isConsentGiven,
      source: String(source),
      country,
      referralCode: referralCode ? String(referralCode).trim().slice(0, 50) : void 0,
      utmSource: utmSource ? String(utmSource).trim().slice(0, 50) : void 0,
      utmMedium: utmMedium ? String(utmMedium).trim().slice(0, 50) : void 0,
      utmCampaign: utmCampaign ? String(utmCampaign).trim().slice(0, 50) : void 0,
      utmContent: utmContent ? String(utmContent).trim().slice(0, 50) : void 0,
      landingPage: landingPage ? String(landingPage).trim().slice(0, 100) : void 0,
      ip: req.ip
    });
    if (isDuplicate) {
      return res.status(200).json({
        success: true,
        message: "You may already be on the list. If so, we'll keep your existing registration and updated preferences.",
        data: {
          referenceId: lead.id,
          email: lead.email,
          alreadyRegistered: true,
          emailConfirmation: "skipped"
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    }
    const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
    const emailConfirmation = await notifyWaitlistCreated({
      leadId: lead.id,
      firstName: lead.firstName,
      lastName: lead.lastName,
      email: lead.email,
      interest: lead.primaryInterest,
      interests: lead.interests,
      segment: lead.customerSegment,
      correlationId
    });
    return res.status(201).json({
      success: true,
      message: "Thank you for joining the Beyond Financials early access waitlist. We look forward to welcoming you.",
      data: {
        referenceId: lead.id,
        firstName: lead.firstName,
        email: lead.email,
        primaryInterest: lead.primaryInterest,
        submittedAt: lead.createdAt,
        alreadyRegistered: false,
        emailConfirmation
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
waitlistRouter.post("/unsubscribe", async (req, res, next) => {
  try {
    if (!await enforceWaitlistRateLimit(req, res, "public:waitlist-unsubscribe")) {
      throw new AppError(
        "Too many unsubscribe requests. Please wait a few minutes and try again.",
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }
    const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const result = await leadStore.unsubscribeByToken(token);
    if (!result.success) {
      throw new AppError("This unsubscribe link is invalid or has expired.", 400, "INVALID_UNSUBSCRIBE_TOKEN");
    }
    return res.json({
      success: true,
      message: "You are unsubscribed from Beyond Financials waitlist updates.",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
waitlistRouter.get(
  "/stats",
  adminAuthMiddleware,
  requireAdminPermission("REPORT_VIEW" /* REPORT_VIEW */),
  async (_req, res, next) => {
    try {
      const stats = await leadStore.getAnalyticsSummary();
      res.json({
        success: true,
        message: "Waitlist acquisition summary statistics.",
        data: stats,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/contact.ts
var import_express3 = require("express");

// server/services/contactStore.ts
var VALID_CONTACT_STATUSES = [
  "PENDING_REVIEW",
  "ROUTED",
  "RESOLVED"
];
function mapContactRow(row) {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phoneNumber: row.phone_number ?? void 0,
    category: row.category,
    subject: row.subject ?? void 0,
    message: row.message,
    consentAccepted: Boolean(row.consent_accepted),
    status: row.status,
    submittedAt: row.submitted_at instanceof Date ? row.submitted_at.toISOString() : new Date(row.submitted_at).toISOString(),
    ipHash: row.ip_hash ?? void 0,
    source: row.source
  };
}
var ContactStoreService = class {
  constructor() {
    this.contacts = [];
  }
  async createContactEnquiry(input) {
    const referenceId = `BF-CNT-${Date.now().toString(36).toUpperCase()}-${CryptoService.generateId("c", 3).slice(2).toUpperCase()}`;
    const submittedAt = (/* @__PURE__ */ new Date()).toISOString();
    const ipHash = CryptoService.hashIp(input.ip);
    const record = {
      id: referenceId,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: input.email.trim().toLowerCase(),
      phoneNumber: input.phoneNumber ? input.phoneNumber.trim() : void 0,
      category: input.category,
      subject: input.subject ? input.subject.trim().slice(0, 150) : void 0,
      message: input.message.trim(),
      consentAccepted: Boolean(input.consentAccepted),
      status: "PENDING_REVIEW",
      submittedAt,
      ipHash,
      source: input.source || "web_portal_contact_form"
    };
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO contact_enquiries (
             id, first_name, last_name, email, phone_number, category, subject, message,
             consent_accepted, status, source, ip_hash, submitted_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8,
             $9, $10, $11, $12, $13, $13
           )`,
          [
            record.id,
            record.firstName,
            record.lastName,
            record.email,
            record.phoneNumber || null,
            record.category,
            record.subject || null,
            record.message,
            record.consentAccepted,
            record.status,
            record.source,
            record.ipHash || null,
            record.submittedAt
          ]
        );
        await client.query(
          `INSERT INTO audit_logs (id, timestamp, action, actor, target_id, ip_hash, details, level)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'INFO')`,
          [
            CryptoService.generateId("aud", 10),
            submittedAt,
            "CONTACT_ENQUIRY_RECORDED",
            "PUBLIC_PROSPECT",
            record.id,
            record.ipHash || null,
            JSON.stringify({ enquiryId: record.id, category: record.category })
          ]
        );
      });
      return record;
    }
    this.contacts.unshift(record);
    await leadStore.recordAudit({
      action: "CONTACT_ENQUIRY_RECORDED",
      actor: "PUBLIC_PROSPECT",
      targetId: record.id,
      ipHash: record.ipHash,
      details: { enquiryId: record.id, category: record.category },
      level: "INFO"
    });
    return record;
  }
  async getContactEnquiries(params = {}) {
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 50), 200);
    if (isDatabaseConfigured()) {
      const conditions = [];
      const values = [];
      if (params.status && params.status !== "ALL") {
        values.push(params.status);
        conditions.push(`status = $${values.length}`);
      }
      if (params.category && params.category !== "ALL") {
        values.push(params.category);
        conditions.push(`category = $${values.length}`);
      }
      values.push(safeLimit);
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const res = await query(
        `SELECT * FROM contact_enquiries ${whereSql} ORDER BY submitted_at DESC LIMIT $${values.length}`,
        values
      );
      return res.rows.map(mapContactRow);
    }
    let items = [...this.contacts];
    if (params.status && params.status !== "ALL") {
      items = items.filter((item) => item.status === params.status);
    }
    if (params.category && params.category !== "ALL") {
      items = items.filter((item) => item.category === params.category);
    }
    return items.slice(0, safeLimit);
  }
  async updateContactStatus(id, status, actor = "ADMINISTRATOR") {
    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE contact_enquiries
            SET status = $2, updated_at = $3
          WHERE id = $1
          RETURNING *`,
        [id, status, (/* @__PURE__ */ new Date()).toISOString()]
      );
      if (!res.rows[0]) return null;
      await leadStore.recordAudit({
        action: "CONTACT_STATUS_UPDATED",
        actor,
        targetId: id,
        details: { status },
        level: "INFO"
      });
      return mapContactRow(res.rows[0]);
    }
    const found = this.contacts.find((item) => item.id === id);
    if (!found) return null;
    found.status = status;
    await leadStore.recordAudit({
      action: "CONTACT_STATUS_UPDATED",
      actor,
      targetId: id,
      details: { status },
      level: "INFO"
    });
    return found;
  }
};
var contactStore = new ContactStoreService();

// server/routes/contact.ts
var contactRouter = (0, import_express3.Router)();
var EMAIL_REGEX2 = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var NIGERIAN_PHONE_REGEX = /^(?:\+234|0)[789][01]\d{8}$/;
var SENSITIVE_KEYWORDS2 = [
  /\bbvn\b[\s\S]{0,15}\d{11}/i,
  /\bnin\b[\s\S]{0,15}\d{11}/i,
  /\b(?:\d[ -]*?){13,19}\b/,
  /\bpassword\b/i,
  /\bcvv\b[\s\S]{0,10}\d{3,4}/i,
  /\b(?:card|atm|secret)\s+pin\b/i,
  /\bseed\s*phrase\b/i,
  /\bprivate\s*key\b/i
];
var VALID_CATEGORIES = [
  "general",
  "partnership",
  "banking",
  "savings",
  "loans",
  "payments",
  "investments",
  "crypto",
  "merchants",
  "agents",
  "support",
  "other"
];
async function enforceContactRateLimit(req, res, email) {
  const windowMs = readRateLimitEnvInt("RATE_LIMIT_CONTACT_WINDOW_MS", 10 * 60 * 1e3);
  const maxRequests = readRateLimitEnvInt("RATE_LIMIT_CONTACT_MAX", 5, 1, 1e4);
  const ipDecision = await rateLimitStore.consume({
    scope: "public:contact",
    subjectKey: buildHashedIpSubject(req),
    windowMs,
    maxRequests,
    failureMode: "fail-open"
  });
  if (!ipDecision.allowed) {
    applyRateLimitHeaders(res, ipDecision);
    return false;
  }
  if (typeof email === "string" && email.trim().length > 0) {
    const emailDecision = await rateLimitStore.consume({
      scope: "public:contact",
      subjectKey: buildHashedEmailSubject(email),
      windowMs,
      maxRequests,
      failureMode: "fail-open"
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
contactRouter.post("/", async (req, res, next) => {
  try {
    const {
      firstName,
      lastName,
      email,
      phoneNumber,
      category = "general",
      subject,
      message,
      consentAccepted
    } = req.body;
    const validationErrors = {};
    if (!await enforceContactRateLimit(req, res, email)) {
      throw new AppError(
        "Too many contact requests submitted recently. Please wait a few minutes before submitting another enquiry.",
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }
    if (!firstName || typeof firstName !== "string" || firstName.trim().length < 2) {
      validationErrors.firstName = ["First name is required (minimum 2 characters)."];
    }
    if (!lastName || typeof lastName !== "string" || lastName.trim().length < 2) {
      validationErrors.lastName = ["Last name is required (minimum 2 characters)."];
    }
    if (!email || typeof email !== "string" || !EMAIL_REGEX2.test(email.trim().toLowerCase())) {
      validationErrors.email = ["A valid email address is required."];
    }
    if (phoneNumber && typeof phoneNumber === "string" && phoneNumber.trim().length > 0) {
      const sanitizedPhone = phoneNumber.replace(/[\s-]/g, "");
      if (!NIGERIAN_PHONE_REGEX.test(sanitizedPhone) && sanitizedPhone.length < 10) {
        validationErrors.phoneNumber = ["Please provide a valid phone number (e.g. 08012345678 or +2348012345678)."];
      }
    }
    if (!category || !VALID_CATEGORIES.includes(category)) {
      validationErrors.category = ["Please select a valid enquiry category."];
    }
    if (!message || typeof message !== "string" || message.trim().length < 10) {
      validationErrors.message = ["Please provide a descriptive message of at least 10 characters."];
    } else if (message.trim().length > 2e3) {
      validationErrors.message = ["Message exceeds the maximum allowable length of 2,000 characters."];
    }
    const combinedText = `${subject || ""} ${message || ""}`;
    for (const pattern of SENSITIVE_KEYWORDS2) {
      if (pattern.test(combinedText)) {
        validationErrors.message = [
          "Security Notice: For your safety, do NOT include BVN, NIN, card details, PINs, passwords, or recovery phrases in contact enquiries. Beyond Financials representatives will never ask for your confidential financial secrets."
        ];
        break;
      }
    }
    if (!consentAccepted) {
      validationErrors.consentAccepted = ["You must agree to our communication terms and privacy practices."];
    }
    if (Object.keys(validationErrors).length > 0) {
      throw new AppError("Contact submission failed validation.", 422, "VALIDATION_FAILED", validationErrors);
    }
    const newContactEntry = await contactStore.createContactEnquiry({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim().toLowerCase(),
      phoneNumber: phoneNumber ? phoneNumber.trim() : void 0,
      category,
      subject: subject && typeof subject === "string" ? subject.trim().slice(0, 150) : void 0,
      message: message.trim(),
      consentAccepted: Boolean(consentAccepted),
      ip: req.ip,
      source: "web_portal_contact_form"
    });
    const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
    const emailConfirmation = await notifyContactAccepted({
      referenceId: newContactEntry.id,
      firstName: newContactEntry.firstName,
      lastName: newContactEntry.lastName,
      email: newContactEntry.email,
      phoneNumber: newContactEntry.phoneNumber,
      category: newContactEntry.category,
      subject: newContactEntry.subject,
      message: newContactEntry.message,
      correlationId
    });
    return res.status(201).json({
      success: true,
      message: "Thank you for reaching out to Beyond Financials. Your enquiry has been received and routed to our team.",
      data: {
        referenceId: newContactEntry.id,
        firstName: newContactEntry.firstName,
        category: newContactEntry.category,
        submittedAt: newContactEntry.submittedAt,
        expectedResponseTime: "1 to 2 business days",
        emailConfirmation
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
contactRouter.get("/categories", (_req, res) => {
  res.json({
    success: true,
    data: [
      { id: "general", label: "General Information & Questions" },
      { id: "partnership", label: "Institutional & Ecosystem Partnerships" },
      { id: "banking", label: "Digital Banking & Virtual Accounts" },
      { id: "savings", label: "Disciplined & Goal Savings" },
      { id: "loans", label: "Structured Loans & Credit Facilities" },
      { id: "payments", label: "Utility & Everyday Bill Payments" },
      { id: "investments", label: "Investments & Capital Markets (Future Scope)" },
      { id: "crypto", label: "Digital Assets & Web3 (Future Scope)" },
      { id: "merchants", label: "Merchant & POS Settlement Solutions" },
      { id: "agents", label: "Agency Banking & Float Management" },
      { id: "support", label: "Waitlist & Early Access Support" },
      { id: "other", label: "Other Enquiries" }
    ],
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});

// server/routes/adminLeads.ts
var import_express4 = require("express");
var adminRouter = (0, import_express4.Router)();
adminRouter.get("/auth/access-policy", (_req, res) => {
  const policy = getAdminBreakGlassPolicySummary();
  return res.json({
    success: true,
    data: {
      ...policy,
      message: policy.breakGlassAvailable ? "Staff session authentication is required for ordinary operations. Restricted emergency break-glass override is enabled and audited." : "Staff session authentication is required. Emergency break-glass key access is disabled by server policy."
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
adminRouter.post(
  "/auth/verify",
  adminAuthVerifyRateLimiter,
  async (req, res, next) => {
    try {
      const policy = getAdminBreakGlassPolicySummary();
      const rbacAdmin = await resolveAdminRbacSessionDetailed(req, res);
      if (rbacAdmin.status === "authorized") {
        return res.json({
          success: true,
          message: "Administrator session authenticated via RBAC.",
          data: {
            authenticated: true,
            role: rbacAdmin.role,
            environment: process.env.NODE_ENV || "development",
            breakGlassAvailable: policy.breakGlassAvailable
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const { adminKey } = req.body || {};
      const headerKey = req.headers["x-admin-key"];
      const token = typeof adminKey === "string" ? adminKey.trim() : typeof headerKey === "string" ? headerKey.trim() : "";
      if (rbacAdmin.status === "forbidden" && !token) {
        await recordAdminAccessDenied(req, rbacAdmin.userId, rbacAdmin.roles, "ADMIN_ROLE");
        return res.status(403).json({
          success: false,
          message: "Access forbidden: administrator privileges required.",
          error: { code: "INSUFFICIENT_ROLE_PRIVILEGES" },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const bg = await authorizeAdminApiKeyBreakGlass(req, "general", {
        providedKey: token,
        action: "admin:auth:verify"
      });
      if (bg.status === "unconfigured") {
        return res.status(503).json({
          success: false,
          message: "Administrator access is not configured.",
          data: { authenticated: false, breakGlassAvailable: false },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status === "forbidden") {
        return res.status(403).json({
          success: false,
          message: bg.message,
          error: { code: bg.code },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status !== "authorized") {
        return res.status(401).json({
          success: false,
          message: "Invalid administrator access key for Beyond Financials lead management.",
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      return res.json({
        success: true,
        message: "Administrator session authenticated.",
        data: {
          authenticated: true,
          role: "ACQUISITION_ADMIN",
          environment: process.env.NODE_ENV || "development",
          breakGlassAvailable: policy.breakGlassAvailable
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/leads",
  adminAuthMiddleware,
  requireAdminPermission("REPORT_VIEW" /* REPORT_VIEW */),
  async (req, res, next) => {
    try {
      const {
        q,
        status,
        interest,
        source,
        startDate,
        endDate,
        sortBy,
        sortOrder,
        page = 1,
        pageSize = 20
      } = req.query;
      const filterStatus = status && VALID_LEAD_STATUSES.includes(status) ? status : status === "ALL" ? "ALL" : void 0;
      const filterInterest = interest && VALID_INTEREST_CATEGORIES.includes(interest) ? interest : interest === "ALL" ? "ALL" : void 0;
      const result = await leadStore.getLeads({
        q: typeof q === "string" ? q : void 0,
        status: filterStatus,
        interest: filterInterest,
        source: typeof source === "string" ? source : void 0,
        startDate: typeof startDate === "string" ? startDate : void 0,
        endDate: typeof endDate === "string" ? endDate : void 0,
        sortBy: typeof sortBy === "string" && ["createdAt", "updatedAt", "name", "status"].includes(sortBy) ? sortBy : "createdAt",
        sortOrder: sortOrder === "asc" ? "asc" : "desc",
        page: Number(page),
        pageSize: Number(pageSize)
      });
      res.json({
        success: true,
        message: "Leads retrieved successfully.",
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/leads/stats",
  adminAuthMiddleware,
  requireAdminPermission("REPORT_VIEW" /* REPORT_VIEW */),
  async (_req, res, next) => {
    try {
      const summary = await leadStore.getAnalyticsSummary();
      res.json({
        success: true,
        message: "Acquisition analytics summary.",
        data: summary,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/leads/export",
  adminAuthMiddleware,
  requireAdminPermission("REPORT_EXPORT" /* REPORT_EXPORT */),
  async (req, res, next) => {
    try {
      if (req.user && !RbacService.hasPermission(req.user, "REPORT_EXPORT" /* REPORT_EXPORT */)) {
        await recordAdminAccessDenied(
          req,
          req.user.id,
          req.user.roles,
          "REPORT_EXPORT" /* REPORT_EXPORT */
        );
        throw new AppError(
          "Access forbidden: requires REPORT_EXPORT permission.",
          403,
          "INSUFFICIENT_PERMISSIONS"
        );
      }
      const { q, status, interest, source, startDate, endDate } = req.query;
      const csvData = await leadStore.exportLeadsCSV(
        {
          q: typeof q === "string" ? q : void 0,
          status,
          interest,
          source,
          startDate: typeof startDate === "string" ? startDate : void 0,
          endDate: typeof endDate === "string" ? endDate : void 0
        },
        req.adminActor || "ADMINISTRATOR"
      );
      const filename = `beyond-financials-leads-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store, private");
      res.send(csvData);
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/leads/:id",
  adminAuthMiddleware,
  requireAdminPermission("REPORT_VIEW" /* REPORT_VIEW */),
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const lead = await leadStore.getLeadById(id);
      if (!lead) {
        throw new AppError(`Waitlist lead with reference ID '${id}' not found.`, 404, "LEAD_NOT_FOUND");
      }
      res.json({
        success: true,
        message: "Lead detail retrieved.",
        data: lead,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.patch(
  "/leads/:id/status",
  adminAuthMiddleware,
  requireAdminPermission("USER_UPDATE_ALL" /* USER_UPDATE_ALL */),
  adminLeadMutationRateLimiter,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status, note } = req.body;
      if (!status || !VALID_LEAD_STATUSES.includes(status)) {
        throw new AppError(
          `Invalid status. Must be one of: ${VALID_LEAD_STATUSES.join(", ")}`,
          422,
          "INVALID_STATUS"
        );
      }
      const updatedLead = await leadStore.updateLeadStatus(
        id,
        status,
        typeof note === "string" ? note : void 0,
        req.adminActor || "ADMINISTRATOR"
      );
      if (!updatedLead) {
        throw new AppError(`Waitlist lead with reference ID '${id}' not found.`, 404, "LEAD_NOT_FOUND");
      }
      res.json({
        success: true,
        message: `Lead status updated to ${status}.`,
        data: updatedLead,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.patch(
  "/leads/:id/notes",
  adminAuthMiddleware,
  requireAdminPermission("USER_UPDATE_ALL" /* USER_UPDATE_ALL */),
  adminLeadMutationRateLimiter,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { notes } = req.body;
      if (typeof notes !== "string") {
        throw new AppError("Notes content must be a string.", 422, "INVALID_NOTES");
      }
      const updatedLead = await leadStore.updateLeadNotes(
        id,
        notes,
        req.adminActor || "ADMINISTRATOR"
      );
      if (!updatedLead) {
        throw new AppError(`Waitlist lead with reference ID '${id}' not found.`, 404, "LEAD_NOT_FOUND");
      }
      res.json({
        success: true,
        message: "Lead notes updated.",
        data: updatedLead,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/contacts",
  adminAuthMiddleware,
  requireAdminPermission("REPORT_VIEW" /* REPORT_VIEW */),
  async (req, res, next) => {
    try {
      const { status, category, limit } = req.query;
      const validStatus = typeof status === "string" && VALID_CONTACT_STATUSES.includes(status) ? status : "ALL";
      const contacts = await contactStore.getContactEnquiries({
        status: validStatus,
        category: typeof category === "string" ? category : void 0,
        limit: limit ? Number(limit) : 50
      });
      res.json({
        success: true,
        message: "Contact enquiries retrieved.",
        data: contacts,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.patch(
  "/contacts/:id/status",
  adminAuthMiddleware,
  requireAdminPermission("USER_UPDATE_ALL" /* USER_UPDATE_ALL */),
  adminContactMutationRateLimiter,
  async (req, res, next) => {
    try {
      const { id } = req.params;
      const { status } = req.body;
      if (!status || !VALID_CONTACT_STATUSES.includes(status)) {
        throw new AppError(
          `Invalid contact status. Must be one of: ${VALID_CONTACT_STATUSES.join(", ")}`,
          422,
          "INVALID_STATUS"
        );
      }
      const updated = await contactStore.updateContactStatus(
        id,
        status,
        req.adminActor || "ADMINISTRATOR"
      );
      if (!updated) {
        throw new AppError(`Contact enquiry '${id}' not found.`, 404, "CONTACT_NOT_FOUND");
      }
      res.json({
        success: true,
        message: `Contact enquiry updated to ${status}.`,
        data: updated,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/audit-logs",
  adminAuthMiddleware,
  requireAdminPermission("SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */),
  async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store, private");
      const limit = Math.min(Number(req.query.limit) || 50, 200);
      const logs = await leadStore.getAuditLogs(limit);
      res.json({
        success: true,
        message: "Administrative audit logs retrieved.",
        data: logs,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
var VALID_SECURITY_EVENT_TYPES = /* @__PURE__ */ new Set([
  "REGISTRATION_SUCCESS",
  "LOGIN_SUCCESS",
  "LOGIN_FAILURE",
  "LOGOUT",
  "PASSWORD_CHANGED",
  "PASSWORD_RESET_REQUESTED",
  "PASSWORD_RESET_COMPLETED",
  "EMAIL_VERIFICATION_REQUESTED",
  "EMAIL_VERIFIED",
  "PHONE_VERIFIED",
  "ACCOUNT_LOCKED",
  "ACCOUNT_UNLOCKED",
  "SESSION_CREATED",
  "SESSION_REVOKED",
  "SESSION_EXPIRED",
  "PROFILE_UPDATED",
  "SECURITY_SETTINGS_UPDATED",
  "WEBAUTHN_CREDENTIAL_REGISTERED",
  "WEBAUTHN_CREDENTIAL_REVOKED",
  "WEBAUTHN_LOGIN_SUCCESS",
  "WEBAUTHN_LOGIN_FAILURE",
  "ADMIN_ACCESS_DENIED",
  "REAUTH_SUCCESS",
  "REAUTH_FAILURE",
  "ADMIN_BREAK_GLASS_USED",
  "ADMIN_BREAK_GLASS_DENIED",
  "STAFF_INVITATION_CREATED",
  "STAFF_INVITATION_RESENT",
  "STAFF_INVITATION_REVOKED",
  "STAFF_INVITATION_ACCEPTED",
  "STAFF_ROLES_UPDATED",
  "STAFF_SUSPENDED",
  "STAFF_REACTIVATED",
  "STAFF_DEACTIVATED",
  "STAFF_SESSIONS_REVOKED"
]);
function escapeCsvCell(value) {
  const raw = value === null || value === void 0 ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
function getSecurityEventSeverity(eventType) {
  if (eventType === "ADMIN_ACCESS_DENIED" || eventType === "ACCOUNT_LOCKED" || eventType === "ADMIN_BREAK_GLASS_DENIED" || eventType === "STAFF_DEACTIVATED") {
    return "CRITICAL";
  }
  if (eventType === "LOGIN_FAILURE" || eventType === "WEBAUTHN_LOGIN_FAILURE" || eventType === "REAUTH_FAILURE" || eventType === "SESSION_REVOKED" || eventType === "WEBAUTHN_CREDENTIAL_REVOKED" || eventType === "ADMIN_BREAK_GLASS_USED" || eventType === "STAFF_SUSPENDED" || eventType === "STAFF_SESSIONS_REVOKED" || eventType === "STAFF_ROLES_UPDATED" || eventType === "STAFF_INVITATION_REVOKED") {
    return "WARNING";
  }
  return "INFO";
}
function filterSecurityEventsBySearch(events, rawQuery) {
  const term = rawQuery.trim().toLowerCase();
  if (!term) return events;
  return events.filter((evt) => {
    const haystack = [
      evt.id,
      evt.eventType,
      evt.actorUserId || "",
      evt.targetUserId || "",
      evt.ipAddress || "",
      evt.userAgent || "",
      evt.metadata ? JSON.stringify(evt.metadata) : ""
    ].join(" ").toLowerCase();
    return haystack.includes(term);
  });
}
async function resolveSecurityEventsQuery(req) {
  if (req.user && !RbacService.hasPermission(req.user, "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */)) {
    await recordAdminAccessDenied(
      req,
      req.user.id,
      req.user.roles,
      "SECURITY_AUDIT_VIEW" /* SECURITY_AUDIT_VIEW */
    );
    throw new AppError(
      "Access forbidden: requires SECURITY_AUDIT_VIEW permission.",
      403,
      "INSUFFICIENT_PERMISSIONS"
    );
  }
  const rawLimit = Number(req.query.limit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 500) : 100;
  const rawEventType = typeof req.query.eventType === "string" ? req.query.eventType.trim().toUpperCase() : "";
  const rawActorUserId = typeof req.query.actorUserId === "string" ? req.query.actorUserId.trim() : "";
  const rawSearch = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (rawEventType && !VALID_SECURITY_EVENT_TYPES.has(rawEventType)) {
    throw new AppError("Invalid security eventType filter.", 400, "INVALID_EVENT_TYPE");
  }
  const fetchLimit = rawSearch ? Math.min(Math.max(limit, 250), 500) : limit;
  const rawEvents = await userStore.getAllSecurityEvents(fetchLimit, {
    eventType: rawEventType ? rawEventType : void 0,
    actorUserId: rawActorUserId || void 0
  });
  return filterSecurityEventsBySearch(rawEvents, rawSearch).slice(0, limit);
}
adminRouter.get(
  "/security-events",
  securityAuditAuthMiddleware,
  async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store, private");
      const events = await resolveSecurityEventsQuery(req);
      res.json({
        success: true,
        message: "Security audit events retrieved.",
        data: events,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminRouter.get(
  "/security-events/export",
  securityAuditExportAuthMiddleware,
  async (req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store, private");
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (req.user && !RbacService.hasPermission(req.user, "REPORT_EXPORT" /* REPORT_EXPORT */)) {
        await recordAdminAccessDenied(
          req,
          req.user.id,
          req.user.roles,
          "REPORT_EXPORT" /* REPORT_EXPORT */
        );
        throw new AppError(
          "Access forbidden: requires REPORT_EXPORT permission.",
          403,
          "INSUFFICIENT_PERMISSIONS"
        );
      }
      const events = await resolveSecurityEventsQuery(req);
      const headers = [
        "Event ID",
        "Timestamp (UTC)",
        "Event Type",
        "Severity",
        "Actor User ID",
        "Target User ID",
        "IP Address",
        "Path",
        "Method",
        "Required Access",
        "User Roles",
        "User Agent",
        "Metadata JSON"
      ];
      const rows = events.map((evt) => {
        const meta = evt.metadata || {};
        const roles = Array.isArray(meta.userRoles) ? meta.userRoles.join("; ") : "";
        return [
          escapeCsvCell(evt.id),
          escapeCsvCell(evt.createdAt),
          escapeCsvCell(evt.eventType),
          escapeCsvCell(getSecurityEventSeverity(evt.eventType)),
          escapeCsvCell(evt.actorUserId || ""),
          escapeCsvCell(evt.targetUserId || ""),
          escapeCsvCell(evt.ipAddress || ""),
          escapeCsvCell(typeof meta.path === "string" ? meta.path : ""),
          escapeCsvCell(typeof meta.method === "string" ? meta.method : ""),
          escapeCsvCell(typeof meta.requiredAccess === "string" ? meta.requiredAccess : ""),
          escapeCsvCell(roles),
          escapeCsvCell(evt.userAgent || ""),
          escapeCsvCell(JSON.stringify(meta))
        ].join(",");
      });
      const csvPayload = [headers.map(escapeCsvCell).join(","), ...rows].join("\r\n");
      const filename = `beyond-financials-security-events-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv`;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(csvPayload);
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/auth.ts
var import_express5 = require("express");

// server/middleware/auth.ts
function extractBearerToken(req) {
  const authHeader = req.headers["authorization"];
  if (authHeader && typeof authHeader === "string") {
    const trimmed = authHeader.trim();
    if (!trimmed) return void 0;
    if (trimmed.toLowerCase().startsWith("bearer ")) {
      const value = trimmed.slice(7).trim();
      return value.length > 0 ? value : void 0;
    }
    return trimmed;
  }
  const customHeader = req.headers["x-session-id"];
  if (customHeader && typeof customHeader === "string") {
    const trimmed = customHeader.trim();
    return trimmed.length > 0 ? trimmed : void 0;
  }
  return void 0;
}
function extractAuthCredential(req) {
  const hasExplicitAuthHeader = typeof req.headers["authorization"] === "string" && req.headers["authorization"].trim().length > 0 || typeof req.headers["x-session-id"] === "string" && req.headers["x-session-id"].trim().length > 0;
  if (hasExplicitAuthHeader) {
    const bearer = extractBearerToken(req);
    return bearer ? { token: bearer, transport: "bearer" } : { token: "", transport: "bearer" };
  }
  const cookieToken = extractSessionCookie(req);
  if (cookieToken) {
    return { token: cookieToken, transport: "cookie" };
  }
  return null;
}
async function requireAuth(req, res, next) {
  try {
    const credential = extractAuthCredential(req);
    if (!credential) {
      throw new AppError(
        "Authentication required. Please log in to access this resource.",
        401,
        "AUTH_REQUIRED"
      );
    }
    if (!credential.token) {
      throw new AppError(
        "Session expired or invalid. Please log in again.",
        401,
        "INVALID_SESSION"
      );
    }
    let validation;
    try {
      validation = await userStore.validateSession(credential.token, credential.transport);
    } catch {
      throw new AppError(
        "Authentication service temporarily unavailable. Please try again shortly.",
        503,
        "AUTH_BACKEND_UNAVAILABLE"
      );
    }
    if (!validation.valid) {
      if (credential.transport === "cookie") {
        clearSessionCookie(req, res);
      }
      if (validation.reason === "ACCOUNT_SUSPENDED") {
        throw new AppError(
          "Your account has been suspended. Please contact Beyond Financials support.",
          403,
          "ACCOUNT_SUSPENDED"
        );
      }
      if (validation.reason === "ACCOUNT_DEACTIVATED") {
        throw new AppError(
          "This account has been deactivated.",
          403,
          "ACCOUNT_DEACTIVATED"
        );
      }
      if (validation.reason === "ACCOUNT_PENDING_VERIFICATION") {
        throw new AppError(
          "Please verify your account before accessing protected resources.",
          403,
          "ACCOUNT_PENDING_VERIFICATION"
        );
      }
      throw new AppError(
        "Session expired or invalid. Please log in again.",
        401,
        "INVALID_SESSION"
      );
    }
    const { user, session } = validation;
    let lockCheck;
    try {
      lockCheck = await userStore.isAccountLocked(user);
    } catch {
      throw new AppError(
        "Authentication service temporarily unavailable. Please try again shortly.",
        503,
        "AUTH_BACKEND_UNAVAILABLE"
      );
    }
    if (lockCheck.isLocked) {
      if (credential.transport === "cookie") {
        clearSessionCookie(req, res);
      }
      throw new AppError(
        `Account temporarily locked due to security attempts. Please try again in ${lockCheck.remainingMinutes || 15} minutes.`,
        423,
        "ACCOUNT_LOCKED"
      );
    }
    if (user.status !== "ACTIVE" /* ACTIVE */) {
      if (credential.transport === "cookie") {
        clearSessionCookie(req, res);
      }
      throw new AppError(
        "Your account must be active to access protected resources.",
        403,
        "ACCOUNT_INACTIVE"
      );
    }
    req.user = user;
    req.userProfile = userStore.toPublicProfile(user);
    req.session = session;
    req.authTransport = credential.transport;
    next();
  } catch (error) {
    next(error);
  }
}
function requirePermission(permission) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError("Authentication required.", 401, "AUTH_REQUIRED"));
    }
    if (!RbacService.hasPermission(req.user, permission)) {
      return next(
        new AppError(
          `Access forbidden: requires ${permission} permission.`,
          403,
          "INSUFFICIENT_PERMISSIONS"
        )
      );
    }
    next();
  };
}

// server/routes/auth.ts
var authRouter = (0, import_express5.Router)();
function setNoStore(res) {
  res.setHeader("Cache-Control", "no-store, private");
}
function buildIssuedSessionPayload(req, res, session, rawToken, isBrowser) {
  setNoStore(res);
  if (isBrowser) {
    setSessionCookie(req, res, rawToken, session.expiresAt);
    return {
      session: {
        sessionId: session.id,
        expiresAt: session.expiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
        createdAt: session.createdAt,
        authTransport: "cookie"
      },
      csrfToken: session.csrfToken
    };
  }
  return {
    session: {
      sessionId: rawToken,
      publicSessionId: session.id,
      expiresAt: session.expiresAt,
      absoluteExpiresAt: session.absoluteExpiresAt,
      createdAt: session.createdAt,
      authTransport: "bearer"
    }
  };
}
var COUNTRY_ISO_REGEX = /^[A-Za-z]{2}$/;
var COUNTRY_CODE_REGEX = /^\+\d{1,4}$/;
var TIMEZONE_REGEX = /^[A-Za-z0-9_+\-/]{2,64}$/;
var LOCALE_REGEX = /^[a-zA-Z]{2}(?:-[a-zA-Z]{2})?$/;
authRouter.post("/register", registerRateLimiter, async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, password, confirmPassword, termsAccepted, country, countryCode } = req.body;
    if (!firstName || typeof firstName !== "string" || firstName.trim().length < 2 || firstName.trim().length > 80) {
      throw new AppError("First name is required (2 to 80 characters).", 400, "INVALID_FIRST_NAME");
    }
    if (!lastName || typeof lastName !== "string" || lastName.trim().length < 2 || lastName.trim().length > 80) {
      throw new AppError("Last name is required (2 to 80 characters).", 400, "INVALID_LAST_NAME");
    }
    if (!email || !CryptoService.isValidEmail(email)) {
      throw new AppError("A valid email address is required.", 400, "INVALID_EMAIL");
    }
    if (!phone || !CryptoService.isValidPhone(phone)) {
      throw new AppError("A valid international phone number is required.", 400, "INVALID_PHONE");
    }
    if (!password || typeof password !== "string") {
      throw new AppError("Password is required.", 400, "PASSWORD_REQUIRED");
    }
    if (password !== confirmPassword) {
      throw new AppError("Passwords do not match.", 400, "PASSWORDS_MISMATCH");
    }
    if (!termsAccepted) {
      throw new AppError("You must acknowledge and accept the Terms of Service to register.", 400, "TERMS_REQUIRED");
    }
    if (country !== void 0 && (typeof country !== "string" || !COUNTRY_ISO_REGEX.test(country.trim()))) {
      throw new AppError("Country must be a valid 2-letter ISO code (e.g. NG).", 400, "INVALID_COUNTRY");
    }
    if (countryCode !== void 0 && (typeof countryCode !== "string" || !COUNTRY_CODE_REGEX.test(countryCode.trim()))) {
      throw new AppError("Country dialing code must be in +NNN format (e.g. +234).", 400, "INVALID_COUNTRY_CODE");
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const isBrowser = isBrowserAuthRequest(req);
    const authTransport = isBrowser ? "cookie" : "bearer";
    const previousCookieToken = extractSessionCookie(req);
    try {
      const result = await userStore.createUser({
        firstName,
        lastName,
        email,
        phone,
        password,
        country: country ? country.trim().toUpperCase() : "NG",
        countryCode: countryCode ? countryCode.trim() : "+234",
        termsAccepted: Boolean(termsAccepted),
        ipAddress: clientIp,
        userAgent,
        authTransport,
        revokePreviousRawToken: previousCookieToken
      });
      const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
      const verification = await userStore.createEmailVerificationToken(result.user.id, clientIp, userAgent);
      let emailVerification = "skipped";
      if (verification) {
        emailVerification = await notifyEmailVerification({
          userId: result.user.id,
          email: verification.email,
          firstName: verification.firstName,
          token: verification.token,
          correlationId
        });
      }
      const issuedPayload = buildIssuedSessionPayload(
        req,
        res,
        result.session,
        result.rawToken,
        isBrowser
      );
      res.status(201).json({
        success: true,
        message: "Account successfully created. Welcome to Beyond Financials.",
        data: {
          user: result.user,
          ...issuedPayload,
          emailVerification,
          ...allowsDevTokenDisclosure() && verification ? { devVerificationToken: verification.token } : {}
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Registration failed";
      throw new AppError(errorMessage, 400, "REGISTRATION_FAILED");
    }
  } catch (error) {
    next(error);
  }
});
authRouter.post("/login", loginRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password || typeof email !== "string" || typeof password !== "string") {
      throw new AppError("Email and password are required.", 400, "MISSING_CREDENTIALS");
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const normalizedEmail = CryptoService.normalizeEmail(email);
    const user = await userStore.findByEmail(normalizedEmail);
    if (!user) {
      CryptoService.verifyPassword(
        password,
        "scrypt:00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000"
      );
      await userStore.recordSecurityEvent("LOGIN_FAILURE", null, null, clientIp, userAgent, {
        reason: "Account not found (enumerated safely)"
      });
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }
    if (user.status === "SUSPENDED" /* SUSPENDED */) {
      throw new AppError(
        "Your account has been suspended. Please contact Beyond Financials compliance support.",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }
    if (user.status === "DEACTIVATED" /* DEACTIVATED */) {
      throw new AppError(
        "This account has been deactivated.",
        403,
        "ACCOUNT_DEACTIVATED"
      );
    }
    if (user.status === "PENDING_VERIFICATION" /* PENDING_VERIFICATION */) {
      throw new AppError(
        "Please verify your account before signing in.",
        403,
        "ACCOUNT_PENDING_VERIFICATION"
      );
    }
    const lockStatus = await userStore.isAccountLocked(user);
    if (lockStatus.isLocked) {
      throw new AppError(
        `Account temporarily locked due to multiple failed login attempts. Please try again in ${lockStatus.remainingMinutes || 15} minutes.`,
        423,
        "ACCOUNT_LOCKED"
      );
    }
    const isPasswordValid = CryptoService.verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      await userStore.recordFailedLogin(user, clientIp, userAgent);
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }
    await userStore.recordSuccessfulLogin(user, clientIp, userAgent);
    const isBrowser = isBrowserAuthRequest(req);
    const authTransport = isBrowser ? "cookie" : "bearer";
    const previousCookieToken = extractSessionCookie(req);
    const { session, rawToken } = await userStore.createSession(user.id, clientIp, userAgent, {
      authTransport,
      revokePreviousRawToken: previousCookieToken
    });
    const publicProfile = userStore.toPublicProfile(user);
    const issuedPayload = buildIssuedSessionPayload(req, res, session, rawToken, isBrowser);
    res.json({
      success: true,
      message: "Login successful.",
      data: {
        user: publicProfile,
        ...issuedPayload
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/logout", sessionEndpointRateLimiter, requireAuth, async (req, res, next) => {
  try {
    setNoStore(res);
    if (req.session) {
      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers["user-agent"];
      await userStore.revokeSession(req.session.id, req.user?.id, clientIp, userAgent);
    }
    if (req.authTransport === "cookie" || extractSessionCookie(req)) {
      clearSessionCookie(req, res);
    }
    res.json({
      success: true,
      message: "Logged out successfully.",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.get("/session", sessionEndpointRateLimiter, requireAuth, (req, res) => {
  setNoStore(res);
  res.json({
    success: true,
    data: {
      user: req.userProfile,
      session: {
        sessionId: req.session?.id,
        expiresAt: req.session?.expiresAt,
        absoluteExpiresAt: req.session?.absoluteExpiresAt,
        createdAt: req.session?.createdAt,
        lastActiveAt: req.session?.lastActiveAt,
        lastReauthAt: req.session?.lastReauthAt ?? null,
        authTransport: req.session?.authTransport
      },
      ...req.authTransport === "cookie" && req.session?.csrfToken ? { csrfToken: req.session.csrfToken } : {}
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
authRouter.post(
  "/reauthenticate",
  requireAuth,
  reauthRateLimiter,
  async (req, res, next) => {
    try {
      setNoStore(res);
      if (!req.user || !req.session) {
        throw new AppError("Unauthorized.", 401, "UNAUTHORIZED");
      }
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      if (!password) {
        throw new AppError("Current password is required to confirm your identity.", 400, "PASSWORD_REQUIRED");
      }
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const isPasswordValid = CryptoService.verifyPassword(password, req.user.passwordHash);
      if (!isPasswordValid) {
        await userStore.recordSecurityEvent(
          "REAUTH_FAILURE",
          req.user.id,
          req.user.id,
          clientIp,
          userAgent,
          { sessionId: req.session.id }
        );
        await userStore.recordFailedLogin(req.user, clientIp, userAgent);
        throw new AppError("Invalid password. Please confirm your current password.", 401, "INVALID_CREDENTIALS");
      }
      const reauth = await userStore.recordSessionReauth(
        req.session.id,
        req.user.id,
        clientIp,
        userAgent
      );
      res.json({
        success: true,
        message: "Identity re-authenticated for sensitive administrative actions.",
        data: reauth,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      if (error instanceof StaffDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);
authRouter.get("/csrf", sessionEndpointRateLimiter, requireAuth, (req, res) => {
  setNoStore(res);
  res.json({
    success: true,
    data: {
      csrfToken: req.session?.csrfToken || null
    },
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
authRouter.get("/profile", requireAuth, (req, res) => {
  res.json({
    success: true,
    data: req.userProfile,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
authRouter.patch("/profile", requireAuth, async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    const { firstName, lastName, phone, country, timezone, locale } = req.body;
    const sanitized = {};
    if (firstName !== void 0) {
      if (typeof firstName !== "string" || firstName.trim().length < 2 || firstName.trim().length > 80) {
        throw new AppError("First name must be between 2 and 80 characters.", 400, "INVALID_FIRST_NAME");
      }
      sanitized.firstName = firstName.trim();
    }
    if (lastName !== void 0) {
      if (typeof lastName !== "string" || lastName.trim().length < 2 || lastName.trim().length > 80) {
        throw new AppError("Last name must be between 2 and 80 characters.", 400, "INVALID_LAST_NAME");
      }
      sanitized.lastName = lastName.trim();
    }
    if (phone !== void 0) {
      if (typeof phone !== "string" || !CryptoService.isValidPhone(phone)) {
        throw new AppError("Please provide a valid international phone number.", 400, "INVALID_PHONE");
      }
      sanitized.phone = phone.trim();
    }
    if (country !== void 0) {
      if (typeof country !== "string" || !COUNTRY_ISO_REGEX.test(country.trim())) {
        throw new AppError("Country must be a valid 2-letter ISO code (e.g. NG).", 400, "INVALID_COUNTRY");
      }
      sanitized.country = country.trim().toUpperCase();
    }
    if (timezone !== void 0) {
      if (typeof timezone !== "string" || !TIMEZONE_REGEX.test(timezone.trim())) {
        throw new AppError("Please provide a valid timezone identifier (e.g. Africa/Lagos).", 400, "INVALID_TIMEZONE");
      }
      sanitized.timezone = timezone.trim();
    }
    if (locale !== void 0) {
      if (typeof locale !== "string" || !LOCALE_REGEX.test(locale.trim())) {
        throw new AppError("Please provide a valid locale code (e.g. en or en-NG).", 400, "INVALID_LOCALE");
      }
      sanitized.locale = locale.trim();
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const updatedProfile = await userStore.updateProfile(
      req.user.id,
      sanitized,
      clientIp,
      userAgent
    );
    res.json({
      success: true,
      message: "Profile updated successfully.",
      data: updatedProfile,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/change-password", requireAuth, passwordChangeRateLimiter, async (req, res, next) => {
  try {
    if (!req.user || !req.session) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword || typeof currentPassword !== "string" || typeof newPassword !== "string") {
      throw new AppError("Current password and new password are required.", 400, "MISSING_FIELDS");
    }
    if (newPassword !== confirmPassword) {
      throw new AppError("New passwords do not match.", 400, "PASSWORDS_MISMATCH");
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    try {
      await userStore.changePassword(
        req.user.id,
        currentPassword,
        newPassword,
        req.session.id,
        clientIp,
        userAgent
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to change password.";
      throw new AppError(message, 400, "PASSWORD_CHANGE_FAILED");
    }
    const changedAt = (/* @__PURE__ */ new Date()).toISOString();
    const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
    const securityNotice = await notifyPasswordChanged({
      userId: req.user.id,
      email: req.user.email,
      firstName: req.user.firstName,
      changedAt,
      correlationId
    });
    let rotatedPayload;
    if (req.authTransport === "cookie") {
      const rotated = await userStore.rotateSession(
        req.session.id,
        req.user.id,
        "cookie",
        clientIp,
        userAgent
      );
      rotatedPayload = buildIssuedSessionPayload(
        req,
        res,
        rotated.session,
        rotated.rawToken,
        true
      );
    } else {
      setNoStore(res);
    }
    res.json({
      success: true,
      message: "Password changed successfully. Other active sessions have been signed out for security.",
      data: {
        securityNotice,
        ...rotatedPayload || {}
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/forgot-password", passwordRecoveryRateLimiter, async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || !CryptoService.isValidEmail(email)) {
      throw new AppError("A valid email address is required.", 400, "INVALID_EMAIL");
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const recovery = await userStore.createPasswordResetToken(email, clientIp, userAgent);
    if (recovery.emailExists && recovery.token && recovery.userId) {
      const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
      await notifyPasswordReset({
        userId: recovery.userId,
        email: CryptoService.normalizeEmail(email),
        firstName: recovery.firstName || "there",
        token: recovery.token,
        correlationId
      });
    }
    res.json({
      success: true,
      message: "If an account exists for this email address, a password reset request has been recorded.",
      data: {
        ...allowsDevTokenDisclosure() && recovery.emailExists ? { devResetToken: recovery.token } : {}
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/reset-password", passwordRecoveryRateLimiter, async (req, res, next) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;
    if (!token || typeof token !== "string") {
      throw new AppError("Reset token is required.", 400, "TOKEN_REQUIRED");
    }
    if (!newPassword || typeof newPassword !== "string") {
      throw new AppError("New password is required.", 400, "PASSWORD_REQUIRED");
    }
    if (newPassword !== confirmPassword) {
      throw new AppError("Passwords do not match.", 400, "PASSWORDS_MISMATCH");
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const result = await userStore.resetPasswordWithToken(token, newPassword, clientIp, userAgent);
    if (!result.success) {
      throw new AppError(result.message, 400, "RESET_FAILED");
    }
    let securityNotice = "skipped";
    if (result.userId && result.email) {
      const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
      securityNotice = await notifyPasswordChanged({
        userId: result.userId,
        email: result.email,
        firstName: result.firstName || "there",
        changedAt: (/* @__PURE__ */ new Date()).toISOString(),
        correlationId
      });
    }
    if (extractSessionCookie(req)) {
      clearSessionCookie(req, res);
    }
    setNoStore(res);
    res.json({
      success: true,
      message: result.message,
      data: { securityNotice },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/verify-email", passwordRecoveryRateLimiter, async (req, res, next) => {
  try {
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const result = await userStore.consumeEmailVerificationToken(token, clientIp, userAgent);
    if (!result.success) {
      throw new AppError(result.message, 400, "VERIFICATION_FAILED");
    }
    res.json({
      success: true,
      message: result.message,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/resend-verification", requireAuth, resendVerificationRateLimiter, async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    if (req.user.emailVerifiedAt) {
      res.json({
        success: true,
        message: "This email address is already verified.",
        data: { emailVerification: "skipped" },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const verification = await userStore.createEmailVerificationToken(req.user.id, clientIp, userAgent);
    if (!verification) {
      res.json({
        success: true,
        message: "This email address is already verified.",
        data: { emailVerification: "skipped" },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
      return;
    }
    const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
    const emailVerification = await notifyEmailVerification({
      userId: req.user.id,
      email: verification.email,
      firstName: verification.firstName,
      token: verification.token,
      correlationId
    });
    const accepted = emailVerification === "accepted";
    res.json({
      success: true,
      message: accepted ? "A verification email was submitted to your email provider. This does not confirm it has reached your inbox." : "We could not send a verification email just now. Your account is unchanged.",
      data: {
        emailVerification,
        ...allowsDevTokenDisclosure() ? { devVerificationToken: verification.token } : {}
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.get("/sessions", sessionEndpointRateLimiter, requireAuth, async (req, res, next) => {
  try {
    setNoStore(res);
    if (!req.user || !req.session) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    const sessions = await userStore.getUserSessions(req.user.id, req.session.id);
    res.json({
      success: true,
      data: sessions,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.delete("/sessions/:sessionId", sessionEndpointRateLimiter, requireAuth, async (req, res, next) => {
  try {
    setNoStore(res);
    if (!req.user) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    const { sessionId } = req.params;
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const revoked = await userStore.revokeSession(sessionId, req.user.id, clientIp, userAgent);
    if (!revoked) {
      throw new AppError("Session not found.", 404, "SESSION_NOT_FOUND");
    }
    if (req.authTransport === "cookie" && req.session && (sessionId === req.session.id || CryptoService.hashToken(sessionId) === req.session.tokenHash)) {
      clearSessionCookie(req, res);
    }
    res.json({
      success: true,
      message: "Session revoked successfully.",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.delete("/sessions", sessionEndpointRateLimiter, requireAuth, async (req, res, next) => {
  try {
    setNoStore(res);
    if (!req.user || !req.session) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    const revokedCount = await userStore.revokeAllUserSessions(req.user.id, req.session.id);
    res.json({
      success: true,
      message: `${revokedCount} other active session(s) revoked successfully.`,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.get("/security-events", requireAuth, async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
    }
    const limit = Math.min(parseInt(req.query.limit, 10) || 20, 50);
    const events = await userStore.getSecurityEventsForUser(req.user.id, limit);
    res.json({
      success: true,
      data: events,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
function isProductionBootstrapContext() {
  return process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL) || (process.env.VERCEL_ENV || "").trim().toLowerCase() === "production";
}
authRouter.get("/admin-bootstrap/status", async (_req, res, next) => {
  try {
    setNoStore(res);
    const hasAdmin = await userStore.hasAnyAdminUser();
    const configuredKey = getAdminApiKey();
    const productionMode = isProductionBootstrapContext();
    res.json({
      success: true,
      data: {
        available: !hasAdmin && (!productionMode || Boolean(configuredKey)),
        requiresAdminKey: productionMode || Boolean(configuredKey)
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});
authRouter.post("/admin-bootstrap", registerRateLimiter, async (req, res, next) => {
  try {
    setNoStore(res);
    const configuredKey = getAdminApiKey();
    if (!configuredKey && isProductionBootstrapContext()) {
      throw new AppError(
        "Super Admin setup requires server ADMIN_API_KEY to be configured in production.",
        503,
        "ADMIN_UNCONFIGURED"
      );
    }
    if (configuredKey) {
      const providedKey = typeof req.body?.adminKey === "string" && req.body.adminKey.trim() ? req.body.adminKey.trim() : typeof req.headers["x-admin-key"] === "string" ? req.headers["x-admin-key"].trim() : "";
      if (adminAccessState(providedKey) !== "ok") {
        throw new AppError(
          "Valid server ADMIN_API_KEY is required to authorize Super Admin setup.",
          401,
          "INVALID_ADMIN_KEY"
        );
      }
    }
    const { firstName, lastName, email, phone, password, confirmPassword } = req.body || {};
    if (!firstName || typeof firstName !== "string" || firstName.trim().length < 2 || firstName.trim().length > 80) {
      throw new AppError("First name is required (2 to 80 characters).", 400, "INVALID_FIRST_NAME");
    }
    if (!lastName || typeof lastName !== "string" || lastName.trim().length < 2 || lastName.trim().length > 80) {
      throw new AppError("Last name is required (2 to 80 characters).", 400, "INVALID_LAST_NAME");
    }
    if (!email || typeof email !== "string" || !CryptoService.isValidEmail(email)) {
      throw new AppError("A valid email address is required.", 400, "INVALID_EMAIL");
    }
    if (!phone || typeof phone !== "string" || !CryptoService.isValidPhone(phone)) {
      throw new AppError("A valid international phone number is required (e.g. +2348012345678).", 400, "INVALID_PHONE");
    }
    if (!password || typeof password !== "string") {
      throw new AppError("Password is required.", 400, "PASSWORD_REQUIRED");
    }
    if (password !== confirmPassword) {
      throw new AppError("Passwords do not match.", 400, "PASSWORDS_MISMATCH");
    }
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers["user-agent"];
    const isBrowser = isBrowserAuthRequest(req);
    const authTransport = isBrowser ? "cookie" : "bearer";
    const previousCookieToken = extractSessionCookie(req);
    try {
      const result = await userStore.bootstrapFirstAdmin({
        firstName,
        lastName,
        email,
        phone,
        password,
        ipAddress: clientIp,
        userAgent,
        authTransport,
        revokePreviousRawToken: previousCookieToken
      });
      const issuedPayload = buildIssuedSessionPayload(
        req,
        res,
        result.session,
        result.rawToken,
        isBrowser
      );
      return res.status(201).json({
        success: true,
        message: result.promotedExisting ? "Existing account promoted to Super Admin. One-time setup is now locked." : "Super Admin account created and signed in. One-time setup is now locked.",
        data: {
          user: result.user,
          ...issuedPayload,
          promotedExisting: result.promotedExisting
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to complete Super Admin setup.";
      if (msg === "ADMIN_ALREADY_CLAIMED") {
        throw new AppError(
          "A Super Admin account has already been configured. One-time bootstrap is permanently locked.",
          409,
          "ADMIN_ALREADY_CLAIMED"
        );
      }
      if (msg === "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN") {
        throw new AppError(
          "Cannot promote an existing customer account into a staff Super Admin account. Please use a dedicated staff email address.",
          409,
          "CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN"
        );
      }
      throw new AppError(msg, 400, "ADMIN_BOOTSTRAP_FAILED");
    }
  } catch (error) {
    next(error);
  }
});
authRouter.post(
  "/staff-invitations/inspect",
  staffInviteAcceptRateLimiter,
  async (req, res, next) => {
    try {
      setNoStore(res);
      const token = typeof req.body?.token === "string" ? req.body.token.trim() : "";
      if (!token) {
        throw new AppError("Invitation token is required.", 400, "TOKEN_REQUIRED");
      }
      const inspection = await userStore.inspectStaffInvitationToken(token);
      if (!inspection.valid) {
        throw new AppError(
          "This staff invitation link is invalid, expired, or has already been used.",
          400,
          "INVALID_OR_EXPIRED_INVITATION"
        );
      }
      return res.json({
        success: true,
        data: {
          invitation: inspection.invitation
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      if (error instanceof StaffDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);
authRouter.post(
  "/staff-invitations/accept",
  staffInviteAcceptRateLimiter,
  async (req, res, next) => {
    try {
      setNoStore(res);
      const { token, password, confirmPassword, firstName, lastName, phone } = req.body || {};
      if (!token || typeof token !== "string" || !token.trim()) {
        throw new AppError("Invitation token is required.", 400, "TOKEN_REQUIRED");
      }
      if (!password || typeof password !== "string") {
        throw new AppError("Password is required.", 400, "PASSWORD_REQUIRED");
      }
      if (password !== confirmPassword) {
        throw new AppError("Passwords do not match.", 400, "PASSWORDS_MISMATCH");
      }
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const isBrowser = isBrowserAuthRequest(req);
      const authTransport = isBrowser ? "cookie" : "bearer";
      const previousCookieToken = extractSessionCookie(req);
      const result = await userStore.acceptStaffInvitation({
        token: token.trim(),
        password,
        firstName: typeof firstName === "string" ? firstName : void 0,
        lastName: typeof lastName === "string" ? lastName : void 0,
        phone: typeof phone === "string" ? phone : void 0,
        ipAddress: clientIp,
        userAgent,
        authTransport,
        revokePreviousRawToken: previousCookieToken
      });
      const issuedPayload = buildIssuedSessionPayload(
        req,
        res,
        result.session,
        result.rawToken,
        isBrowser
      );
      return res.status(201).json({
        success: true,
        message: "Staff account activated successfully.",
        data: {
          user: result.user,
          invitation: result.invitation,
          ...issuedPayload
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      if (error instanceof StaffDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);

// server/routes/webauthn.ts
var import_express6 = require("express");
var import_server = require("@simplewebauthn/server");

// server/services/webauthnStore.ts
var WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1e3;
var MAX_CREDENTIALS_PER_USER = 10;
function toIso3(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function normalizeTransports(raw) {
  if (!Array.isArray(raw)) return [];
  const allowed = /* @__PURE__ */ new Set([
    "ble",
    "cable",
    "hybrid",
    "internal",
    "nfc",
    "smart-card",
    "usb"
  ]);
  return raw.filter(
    (item) => typeof item === "string" && allowed.has(item)
  );
}
function mapCredentialRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    credentialId: row.credential_id,
    publicKeyBase64Url: row.public_key,
    counter: Number(row.counter) || 0,
    deviceName: row.device_name,
    authenticatorAttachment: row.authenticator_attachment || "platform",
    credentialDeviceType: row.credential_device_type === "multiDevice" ? "multiDevice" : "singleDevice",
    credentialBackedUp: Boolean(row.credential_backed_up),
    transports: normalizeTransports(row.transports),
    aaguid: row.aaguid || null,
    lastUsedAt: toIso3(row.last_used_at),
    createdAt: toIso3(row.created_at) || (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: toIso3(row.updated_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapChallengeRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose === "REGISTRATION" ? "REGISTRATION" : "AUTHENTICATION",
    challenge: row.challenge,
    rpId: row.rp_id,
    expectedOrigin: row.expected_origin,
    expiresAt: toIso3(row.expires_at) || (/* @__PURE__ */ new Date(0)).toISOString(),
    createdAt: toIso3(row.created_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function toPublicWebAuthnCredential(record) {
  return {
    id: record.id,
    deviceName: record.deviceName,
    authenticatorAttachment: record.authenticatorAttachment,
    credentialDeviceType: record.credentialDeviceType,
    credentialBackedUp: record.credentialBackedUp,
    transports: record.transports,
    lastUsedAt: record.lastUsedAt,
    createdAt: record.createdAt
  };
}
var WebAuthnStore = class {
  constructor() {
    this.memCredentials = /* @__PURE__ */ new Map();
    // keyed by internal id
    this.memChallenges = /* @__PURE__ */ new Map();
  }
  resetForTests() {
    this.memCredentials.clear();
    this.memChallenges.clear();
  }
  async listUserCredentials(userId) {
    if (isDatabaseConfigured()) {
      const result = await query(
        `SELECT id, user_id, credential_id, public_key, counter, device_name,
                authenticator_attachment, credential_device_type, credential_backed_up,
                transports, aaguid, last_used_at, created_at, updated_at
         FROM webauthn_credentials
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [userId]
      );
      return result.rows.map(mapCredentialRow);
    }
    return Array.from(this.memCredentials.values()).filter((cred) => cred.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  async findByCredentialId(credentialId) {
    if (isDatabaseConfigured()) {
      const result = await query(
        `SELECT id, user_id, credential_id, public_key, counter, device_name,
                authenticator_attachment, credential_device_type, credential_backed_up,
                transports, aaguid, last_used_at, created_at, updated_at
         FROM webauthn_credentials
         WHERE credential_id = $1
         LIMIT 1`,
        [credentialId]
      );
      return result.rows[0] ? mapCredentialRow(result.rows[0]) : null;
    }
    for (const cred of this.memCredentials.values()) {
      if (cred.credentialId === credentialId) {
        return cred;
      }
    }
    return null;
  }
  async saveCredential(input) {
    const id = CryptoService.generateId("wcred", 12);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const publicKeyBase64Url = Buffer.from(input.publicKey).toString("base64url");
    const cleanTransports = normalizeTransports(input.transports);
    if (isDatabaseConfigured()) {
      const result = await query(
        `INSERT INTO webauthn_credentials (
          id, user_id, credential_id, public_key, counter, device_name,
          authenticator_attachment, credential_device_type, credential_backed_up,
          transports, aaguid, created_at, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $12)
        RETURNING id, user_id, credential_id, public_key, counter, device_name,
                  authenticator_attachment, credential_device_type, credential_backed_up,
                  transports, aaguid, last_used_at, created_at, updated_at`,
        [
          id,
          input.userId,
          input.credentialId,
          publicKeyBase64Url,
          input.counter,
          input.deviceName,
          input.authenticatorAttachment,
          input.credentialDeviceType,
          input.credentialBackedUp,
          JSON.stringify(cleanTransports),
          input.aaguid || null,
          now
        ]
      );
      return mapCredentialRow(result.rows[0]);
    }
    for (const existing of this.memCredentials.values()) {
      if (existing.credentialId === input.credentialId) {
        throw new Error("This biometric passkey is already registered.");
      }
    }
    const record = {
      id,
      userId: input.userId,
      credentialId: input.credentialId,
      publicKeyBase64Url,
      counter: input.counter,
      deviceName: input.deviceName,
      authenticatorAttachment: input.authenticatorAttachment,
      credentialDeviceType: input.credentialDeviceType,
      credentialBackedUp: input.credentialBackedUp,
      transports: cleanTransports,
      aaguid: input.aaguid || null,
      lastUsedAt: null,
      createdAt: now,
      updatedAt: now
    };
    this.memCredentials.set(id, record);
    return record;
  }
  async recordCredentialUsage(recordId, newCounter, credentialBackedUp) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE webauthn_credentials
         SET counter = $2,
             credential_backed_up = $3,
             last_used_at = $4,
             updated_at = $4
         WHERE id = $1`,
        [recordId, newCounter, credentialBackedUp, now]
      );
      return;
    }
    const existing = this.memCredentials.get(recordId);
    if (existing) {
      existing.counter = newCounter;
      existing.credentialBackedUp = credentialBackedUp;
      existing.lastUsedAt = now;
      existing.updatedAt = now;
    }
  }
  async renameCredential(userId, recordId, deviceName) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const result = await query(
        `UPDATE webauthn_credentials
         SET device_name = $3, updated_at = $4
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, credential_id, public_key, counter, device_name,
                   authenticator_attachment, credential_device_type, credential_backed_up,
                   transports, aaguid, last_used_at, created_at, updated_at`,
        [recordId, userId, deviceName, now]
      );
      return result.rows[0] ? mapCredentialRow(result.rows[0]) : null;
    }
    const existing = this.memCredentials.get(recordId);
    if (!existing || existing.userId !== userId) return null;
    existing.deviceName = deviceName;
    existing.updatedAt = now;
    return existing;
  }
  async deleteCredential(userId, recordId) {
    if (isDatabaseConfigured()) {
      const result = await query(
        `DELETE FROM webauthn_credentials
         WHERE id = $1 AND user_id = $2
         RETURNING id, user_id, credential_id, public_key, counter, device_name,
                   authenticator_attachment, credential_device_type, credential_backed_up,
                   transports, aaguid, last_used_at, created_at, updated_at`,
        [recordId, userId]
      );
      return result.rows[0] ? mapCredentialRow(result.rows[0]) : null;
    }
    const existing = this.memCredentials.get(recordId);
    if (!existing || existing.userId !== userId) return null;
    this.memCredentials.delete(recordId);
    return existing;
  }
  async createChallenge(input) {
    const id = CryptoService.generateId("wchal", 16);
    const now = Date.now();
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + WEBAUTHN_CHALLENGE_TTL_MS).toISOString();
    if (isDatabaseConfigured()) {
      await query("DELETE FROM webauthn_challenges WHERE expires_at < NOW()");
      const result = await query(
        `INSERT INTO webauthn_challenges (id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at`,
        [
          id,
          input.userId,
          input.purpose,
          input.challenge,
          input.rpId,
          input.expectedOrigin,
          expiresAt,
          createdAt
        ]
      );
      return mapChallengeRow(result.rows[0]);
    }
    for (const [key, item] of this.memChallenges.entries()) {
      if (new Date(item.expiresAt).getTime() <= now) {
        this.memChallenges.delete(key);
      }
    }
    const record = {
      id,
      userId: input.userId,
      purpose: input.purpose,
      challenge: input.challenge,
      rpId: input.rpId,
      expectedOrigin: input.expectedOrigin,
      expiresAt,
      createdAt
    };
    this.memChallenges.set(id, record);
    return record;
  }
  /**
   * Atomically consumes a single-use challenge. Returns null if missing, wrong purpose,
   * mismatched user (for registration), or expired.
   */
  async consumeChallenge(challengeId, purpose, expectedUserId) {
    if (!challengeId || typeof challengeId !== "string") return null;
    if (isDatabaseConfigured()) {
      const result = expectedUserId ? await query(
        `DELETE FROM webauthn_challenges
             WHERE id = $1 AND purpose = $2 AND user_id = $3 AND expires_at > NOW()
             RETURNING id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at`,
        [challengeId, purpose, expectedUserId]
      ) : await query(
        `DELETE FROM webauthn_challenges
             WHERE id = $1 AND purpose = $2 AND expires_at > NOW()
             RETURNING id, user_id, purpose, challenge, rp_id, expected_origin, expires_at, created_at`,
        [challengeId, purpose]
      );
      return result.rows[0] ? mapChallengeRow(result.rows[0]) : null;
    }
    const record = this.memChallenges.get(challengeId);
    if (!record) return null;
    this.memChallenges.delete(challengeId);
    if (record.purpose !== purpose) return null;
    if (expectedUserId && record.userId !== expectedUserId) return null;
    if (new Date(record.expiresAt).getTime() <= Date.now()) return null;
    return record;
  }
};
var webauthnStore = new WebAuthnStore();

// server/types/notificationsStatements.ts
var NotificationCategory = /* @__PURE__ */ ((NotificationCategory2) => {
  NotificationCategory2["WALLET"] = "WALLET";
  NotificationCategory2["SAVINGS"] = "SAVINGS";
  NotificationCategory2["LOANS"] = "LOANS";
  NotificationCategory2["BILLS"] = "BILLS";
  NotificationCategory2["INVESTMENTS"] = "INVESTMENTS";
  NotificationCategory2["KYC"] = "KYC";
  NotificationCategory2["SECURITY"] = "SECURITY";
  NotificationCategory2["SYSTEM"] = "SYSTEM";
  return NotificationCategory2;
})(NotificationCategory || {});

// server/services/ledgerStore.ts
var import_crypto5 = __toESM(require("crypto"), 1);

// server/types/kyc.ts
var KycTier = /* @__PURE__ */ ((KycTier2) => {
  KycTier2["TIER_0"] = "TIER_0";
  KycTier2["TIER_1"] = "TIER_1";
  KycTier2["TIER_2"] = "TIER_2";
  KycTier2["TIER_3"] = "TIER_3";
  return KycTier2;
})(KycTier || {});
var KycStatus = /* @__PURE__ */ ((KycStatus2) => {
  KycStatus2["NOT_STARTED"] = "NOT_STARTED";
  KycStatus2["IN_PROGRESS"] = "IN_PROGRESS";
  KycStatus2["PENDING_REVIEW"] = "PENDING_REVIEW";
  KycStatus2["APPROVED"] = "APPROVED";
  KycStatus2["RESUBMISSION_REQUIRED"] = "RESUBMISSION_REQUIRED";
  KycStatus2["REJECTED"] = "REJECTED";
  return KycStatus2;
})(KycStatus || {});
var VALID_KYC_DOCUMENT_TYPES = [
  "NATIONAL_ID",
  "PASSPORT",
  "DRIVERS_LICENSE",
  "VOTERS_CARD",
  "SELFIE",
  "UTILITY_BILL",
  "BANK_STATEMENT"
];
var GOV_ID_DOCUMENT_TYPES = [
  "NATIONAL_ID",
  "PASSPORT",
  "DRIVERS_LICENSE",
  "VOTERS_CARD"
];
var ADDRESS_DOCUMENT_TYPES = [
  "UTILITY_BILL",
  "BANK_STATEMENT"
];
var VALID_REVIEW_DECISIONS = [
  "APPROVE_TIER_1",
  "APPROVE_TIER_2",
  "APPROVE_TIER_3",
  "REQUEST_RESUBMISSION",
  "REJECT"
];
var KYC_TIER_LIMITS = {
  ["TIER_0" /* TIER_0 */]: {
    tier: "TIER_0" /* TIER_0 */,
    label: "Tier 0 \u2014 Unverified",
    singleTransactionLimitNgn: 0,
    dailyTransactionLimitNgn: 0,
    maxWalletBalanceNgn: 0,
    requirements: ["Complete personal & residency profile to unlock Tier 1"]
  },
  ["TIER_1" /* TIER_1 */]: {
    tier: "TIER_1" /* TIER_1 */,
    label: "Tier 1 \u2014 Basic Identity",
    singleTransactionLimitNgn: 5e4,
    dailyTransactionLimitNgn: 5e4,
    maxWalletBalanceNgn: 3e5,
    requirements: ["Date of birth (18+)", "Residential address & state", "Occupation & source of funds"]
  },
  ["TIER_2" /* TIER_2 */]: {
    tier: "TIER_2" /* TIER_2 */,
    label: "Tier 2 \u2014 Verified Identity",
    singleTransactionLimitNgn: 2e5,
    dailyTransactionLimitNgn: 5e5,
    maxWalletBalanceNgn: 5e5,
    requirements: ["Tier 1 completed", "11-digit BVN or NIN verification", "Government ID & Selfie upload"]
  },
  ["TIER_3" /* TIER_3 */]: {
    tier: "TIER_3" /* TIER_3 */,
    label: "Tier 3 \u2014 Enhanced KYC",
    singleTransactionLimitNgn: 5e6,
    dailyTransactionLimitNgn: 1e7,
    maxWalletBalanceNgn: null,
    requirements: ["Tier 2 verified", "Proof of address (Utility bill or Bank statement)", "Compliance review"]
  }
};

// server/services/kycProvider.ts
var REPEATED_DIGITS_REGEX = /^(\d)\1{10}$/;
var ELEVEN_DIGITS_REGEX = /^\d{11}$/;
var ManualComplianceKycProvider = class {
  constructor() {
    this.name = "manual_compliance";
  }
  async verifyIdentityNumber(req) {
    const cleaned = req.identityNumber.replace(/\D/g, "");
    const providerReference = CryptoService.generateId("kycref", 8);
    if (!ELEVEN_DIGITS_REGEX.test(cleaned) || REPEATED_DIGITS_REGEX.test(cleaned)) {
      return {
        provider: this.name,
        providerReference,
        status: "FAILED",
        matchScore: 0,
        failureReason: `${req.type} failed structural validation. Please provide a valid 11-digit ${req.type}.`
      };
    }
    return {
      provider: this.name,
      providerReference,
      status: "MANUAL_REVIEW",
      matchScore: null,
      metadata: {
        mode: "manual_compliance_queue",
        liveGovernmentLookup: false
      }
    };
  }
};
var defaultProvider = new ManualComplianceKycProvider();
var testProviderOverride = null;
function getKycProvider() {
  if (process.env.NODE_ENV !== "production" && testProviderOverride) {
    return testProviderOverride;
  }
  return defaultProvider;
}

// server/services/kycStore.ts
var MAX_KYC_DOCUMENT_BYTES = 3 * 1024 * 1024;
var ALLOWED_KYC_MIME_TYPES = /* @__PURE__ */ new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf"
]);
var TIER_ORDER = {
  ["TIER_0" /* TIER_0 */]: 0,
  ["TIER_1" /* TIER_1 */]: 1,
  ["TIER_2" /* TIER_2 */]: 2,
  ["TIER_3" /* TIER_3 */]: 3
};
var NEXT_TIER_MAP = {
  ["TIER_0" /* TIER_0 */]: "TIER_1" /* TIER_1 */,
  ["TIER_1" /* TIER_1 */]: "TIER_2" /* TIER_2 */,
  ["TIER_2" /* TIER_2 */]: "TIER_3" /* TIER_3 */,
  ["TIER_3" /* TIER_3 */]: null
};
function toIso4(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function toDateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}
function mapProfileRow(row) {
  return {
    userId: row.user_id,
    currentTier: row.current_tier,
    targetTier: row.target_tier,
    status: row.status,
    dateOfBirth: toDateOnly(row.date_of_birth),
    gender: row.gender,
    nationality: row.nationality || "NG",
    residentialAddress: row.residential_address,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    occupation: row.occupation,
    sourceOfFunds: row.source_of_funds,
    bvnHash: row.bvn_hash,
    bvnEncrypted: row.bvn_encrypted,
    bvnLast4: row.bvn_last4,
    bvnVerifiedAt: toIso4(row.bvn_verified_at),
    ninHash: row.nin_hash,
    ninEncrypted: row.nin_encrypted,
    ninLast4: row.nin_last4,
    ninVerifiedAt: toIso4(row.nin_verified_at),
    selfieVerifiedAt: toIso4(row.selfie_verified_at),
    addressVerifiedAt: toIso4(row.address_verified_at),
    rejectionReason: row.rejection_reason,
    reviewerNotes: row.reviewer_notes,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso4(row.reviewed_at),
    submittedAt: toIso4(row.submitted_at),
    createdAt: toIso4(row.created_at) || (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: toIso4(row.updated_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapVerificationRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    verificationType: row.verification_type,
    provider: row.provider,
    providerReference: row.provider_reference,
    status: row.status,
    matchScore: row.match_score !== null && row.match_score !== void 0 ? Number(row.match_score) : null,
    maskedIdentifier: row.masked_identifier,
    failureReason: row.failure_reason,
    metadata: row.metadata || {},
    createdAt: toIso4(row.created_at) || (/* @__PURE__ */ new Date()).toISOString(),
    updatedAt: toIso4(row.updated_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapDocumentMetadata(row) {
  return {
    id: row.id,
    userId: row.user_id,
    documentType: row.document_type,
    fileName: row.file_name,
    mimeType: row.mime_type,
    fileSizeBytes: Number(row.file_size_bytes),
    sha256Checksum: row.sha256_checksum,
    status: row.status,
    rejectionReason: row.rejection_reason,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso4(row.reviewed_at),
    uploadedAt: toIso4(row.uploaded_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapAuditRow2(row) {
  return {
    id: row.id,
    userId: row.user_id,
    action: row.action,
    actor: row.actor,
    fromTier: row.from_tier ?? null,
    toTier: row.to_tier ?? null,
    fromStatus: row.from_status ?? null,
    toStatus: row.to_status ?? null,
    reason: row.reason,
    metadata: row.metadata || {},
    createdAt: toIso4(row.created_at) || (/* @__PURE__ */ new Date()).toISOString()
  };
}
function verifyMagicBytes(buffer, mimeType) {
  if (buffer.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  }
  if (mimeType === "image/png") {
    return buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10;
  }
  if (mimeType === "image/webp") {
    return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  if (mimeType === "application/pdf") {
    return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  return false;
}
function sanitizeFileName(raw) {
  const base = raw.replace(/^.*[\\/]/, "").replace(/[^a-zA-Z0-9._-]/g, "_");
  const trimmed = base.slice(0, 120);
  return trimmed.length > 0 ? trimmed : "kyc_document";
}
var KycStoreService = class {
  constructor() {
    this.profiles = /* @__PURE__ */ new Map();
    this.verifications = /* @__PURE__ */ new Map();
    this.documents = /* @__PURE__ */ new Map();
    this.auditTrail = /* @__PURE__ */ new Map();
  }
  buildDefaultProfile(userId) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    return {
      userId,
      currentTier: "TIER_0" /* TIER_0 */,
      targetTier: "TIER_1" /* TIER_1 */,
      status: "NOT_STARTED" /* NOT_STARTED */,
      dateOfBirth: null,
      gender: null,
      nationality: "NG",
      residentialAddress: null,
      city: null,
      state: null,
      postalCode: null,
      occupation: null,
      sourceOfFunds: null,
      bvnHash: null,
      bvnEncrypted: null,
      bvnLast4: null,
      bvnVerifiedAt: null,
      ninHash: null,
      ninEncrypted: null,
      ninLast4: null,
      ninVerifiedAt: null,
      selfieVerifiedAt: null,
      addressVerifiedAt: null,
      rejectionReason: null,
      reviewerNotes: null,
      reviewedBy: null,
      reviewedAt: null,
      submittedAt: null,
      createdAt: now,
      updatedAt: now
    };
  }
  toPublicProfile(entity) {
    const nextTier = NEXT_TIER_MAP[entity.currentTier];
    return {
      userId: entity.userId,
      currentTier: entity.currentTier,
      targetTier: entity.targetTier,
      status: entity.status,
      limits: KYC_TIER_LIMITS[entity.currentTier],
      nextTierLimits: nextTier ? KYC_TIER_LIMITS[nextTier] : null,
      dateOfBirth: entity.dateOfBirth,
      gender: entity.gender,
      nationality: entity.nationality,
      residentialAddress: entity.residentialAddress,
      city: entity.city,
      state: entity.state,
      postalCode: entity.postalCode,
      occupation: entity.occupation,
      sourceOfFunds: entity.sourceOfFunds,
      bvnSubmitted: Boolean(entity.bvnHash),
      bvnMasked: entity.bvnLast4 ? `*******${entity.bvnLast4}` : null,
      bvnVerifiedAt: entity.bvnVerifiedAt,
      ninSubmitted: Boolean(entity.ninHash),
      ninMasked: entity.ninLast4 ? `*******${entity.ninLast4}` : null,
      ninVerifiedAt: entity.ninVerifiedAt,
      selfieVerifiedAt: entity.selfieVerifiedAt,
      addressVerifiedAt: entity.addressVerifiedAt,
      rejectionReason: entity.rejectionReason,
      reviewedAt: entity.reviewedAt,
      submittedAt: entity.submittedAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    };
  }
  computeChecklist(profile, docs) {
    const activeDocs = docs.filter((d) => d.status !== "REJECTED");
    const tier1ProfileComplete = Boolean(
      profile.dateOfBirth && profile.gender && profile.residentialAddress && profile.city && profile.state && profile.occupation && profile.sourceOfFunds
    );
    const identityNumberSubmitted = Boolean(profile.bvnHash || profile.ninHash);
    const govIdUploaded = activeDocs.some((d) => GOV_ID_DOCUMENT_TYPES.includes(d.documentType));
    const selfieUploaded = activeDocs.some((d) => d.documentType === "SELFIE");
    const addressDocUploaded = activeDocs.some((d) => ADDRESS_DOCUMENT_TYPES.includes(d.documentType));
    const canSubmitTier2 = tier1ProfileComplete && identityNumberSubmitted && govIdUploaded && selfieUploaded;
    const canSubmitTier3 = (TIER_ORDER[profile.currentTier] >= TIER_ORDER["TIER_2" /* TIER_2 */] || canSubmitTier2) && addressDocUploaded;
    return {
      tier1ProfileComplete,
      identityNumberSubmitted,
      govIdUploaded,
      selfieUploaded,
      addressDocUploaded,
      canSubmitTier2,
      canSubmitTier3
    };
  }
  async insertAuditWithClient(client, entry) {
    await client.query(
      `INSERT INTO kyc_review_audit
         (id, user_id, action, actor, from_tier, to_tier, from_status, to_status, reason, metadata, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
      [
        CryptoService.generateId("kycaud", 10),
        entry.userId,
        entry.action,
        entry.actor,
        entry.fromTier,
        entry.toTier,
        entry.fromStatus,
        entry.toStatus,
        entry.reason,
        JSON.stringify(entry.metadata || {}),
        (/* @__PURE__ */ new Date()).toISOString()
      ]
    );
  }
  recordMemoryAudit(entry) {
    const list = this.auditTrail.get(entry.userId) || [];
    list.unshift({
      id: CryptoService.generateId("kycaud", 10),
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      ...entry
    });
    this.auditTrail.set(entry.userId, list);
  }
  async getOrCreateProfile(userId) {
    if (isDatabaseConfigured()) {
      const existing2 = await query(
        "SELECT * FROM kyc_profiles WHERE user_id = $1 LIMIT 1",
        [userId]
      );
      if (existing2.rows[0]) return mapProfileRow(existing2.rows[0]);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const inserted = await query(
        `INSERT INTO kyc_profiles (user_id, current_tier, target_tier, status, nationality, created_at, updated_at)
         VALUES ($1, 'TIER_0', 'TIER_1', 'NOT_STARTED', 'NG', $2, $2)
         ON CONFLICT (user_id) DO UPDATE SET updated_at = kyc_profiles.updated_at
         RETURNING *`,
        [userId, now]
      );
      return mapProfileRow(inserted.rows[0]);
    }
    const existing = this.profiles.get(userId);
    if (existing) return existing;
    const created = this.buildDefaultProfile(userId);
    this.profiles.set(userId, created);
    return created;
  }
  async getCustomerDossier(userId) {
    const profile = await this.getOrCreateProfile(userId);
    if (isDatabaseConfigured()) {
      const [verifRes, docRes] = await Promise.all([
        query(
          "SELECT * FROM kyc_verifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 25",
          [userId]
        ),
        query(
          `SELECT id, user_id, document_type, file_name, mime_type, file_size_bytes,
                  sha256_checksum, status, rejection_reason, reviewed_by, reviewed_at, uploaded_at
             FROM kyc_documents
            WHERE user_id = $1
            ORDER BY uploaded_at DESC`,
          [userId]
        )
      ]);
      const verifications2 = verifRes.rows.map(mapVerificationRow);
      const documents2 = docRes.rows.map(mapDocumentMetadata);
      return {
        profile: this.toPublicProfile(profile),
        verifications: verifications2,
        documents: documents2,
        checklist: this.computeChecklist(profile, documents2)
      };
    }
    const verifications = [...this.verifications.get(userId) || []];
    const documents = Array.from(this.documents.values()).filter((d) => d.userId === userId).sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()).map(({ encryptedPayload: _omit, ...meta }) => meta);
    return {
      profile: this.toPublicProfile(profile),
      verifications,
      documents,
      checklist: this.computeChecklist(profile, documents)
    };
  }
  async updateTier1Profile(userId, input, ipAddress, userAgent) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const nationality = (input.nationality || "NG").trim().toUpperCase();
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO kyc_profiles (user_id, current_tier, target_tier, status, nationality, created_at, updated_at)
           VALUES ($1, 'TIER_0', 'TIER_1', 'NOT_STARTED', 'NG', $2, $2)
           ON CONFLICT (user_id) DO NOTHING`,
          [userId, now]
        );
        const currentRes = await client.query(
          "SELECT * FROM kyc_profiles WHERE user_id = $1 FOR UPDATE",
          [userId]
        );
        const current2 = mapProfileRow(currentRes.rows[0]);
        const nextTier = TIER_ORDER[current2.currentTier] < TIER_ORDER["TIER_1" /* TIER_1 */] ? "TIER_1" /* TIER_1 */ : current2.currentTier;
        const nextTarget = TIER_ORDER[current2.targetTier] <= TIER_ORDER["TIER_1" /* TIER_1 */] ? "TIER_2" /* TIER_2 */ : current2.targetTier;
        const nextStatus = current2.status === "NOT_STARTED" /* NOT_STARTED */ || current2.status === "IN_PROGRESS" /* IN_PROGRESS */ ? "APPROVED" /* APPROVED */ : current2.status;
        await client.query(
          `UPDATE kyc_profiles
              SET current_tier = $2,
                  target_tier = $3,
                  status = $4,
                  date_of_birth = $5,
                  gender = $6,
                  nationality = $7,
                  residential_address = $8,
                  city = $9,
                  state = $10,
                  postal_code = $11,
                  occupation = $12,
                  source_of_funds = $13,
                  updated_at = $14
            WHERE user_id = $1`,
          [
            userId,
            nextTier,
            nextTarget,
            nextStatus,
            input.dateOfBirth,
            input.gender,
            nationality,
            input.residentialAddress.trim(),
            input.city.trim(),
            input.state.trim(),
            input.postalCode?.trim() || null,
            input.occupation.trim(),
            input.sourceOfFunds.trim(),
            now
          ]
        );
        await this.insertAuditWithClient(client, {
          userId,
          action: nextTier !== current2.currentTier ? "TIER_1_ACTIVATED" : "TIER_1_PROFILE_UPDATED",
          actor: userId,
          fromTier: current2.currentTier,
          toTier: nextTier,
          fromStatus: current2.status,
          toStatus: nextStatus,
          reason: null,
          metadata: { state: input.state.trim(), nationality }
        });
      });
      await userStore.recordSecurityEvent("PROFILE_UPDATED", userId, userId, ipAddress, userAgent, {
        scope: "kyc_tier_1"
      });
      return this.getCustomerDossier(userId);
    }
    const current = await this.getOrCreateProfile(userId);
    const prevTier = current.currentTier;
    const prevStatus = current.status;
    current.dateOfBirth = input.dateOfBirth;
    current.gender = input.gender;
    current.nationality = nationality;
    current.residentialAddress = input.residentialAddress.trim();
    current.city = input.city.trim();
    current.state = input.state.trim();
    current.postalCode = input.postalCode?.trim() || null;
    current.occupation = input.occupation.trim();
    current.sourceOfFunds = input.sourceOfFunds.trim();
    if (TIER_ORDER[current.currentTier] < TIER_ORDER["TIER_1" /* TIER_1 */]) {
      current.currentTier = "TIER_1" /* TIER_1 */;
    }
    if (TIER_ORDER[current.targetTier] <= TIER_ORDER["TIER_1" /* TIER_1 */]) {
      current.targetTier = "TIER_2" /* TIER_2 */;
    }
    if (current.status === "NOT_STARTED" /* NOT_STARTED */ || current.status === "IN_PROGRESS" /* IN_PROGRESS */) {
      current.status = "APPROVED" /* APPROVED */;
    }
    current.updatedAt = now;
    this.recordMemoryAudit({
      userId,
      action: current.currentTier !== prevTier ? "TIER_1_ACTIVATED" : "TIER_1_PROFILE_UPDATED",
      actor: userId,
      fromTier: prevTier,
      toTier: current.currentTier,
      fromStatus: prevStatus,
      toStatus: current.status,
      reason: null,
      metadata: { state: current.state, nationality }
    });
    await userStore.recordSecurityEvent("PROFILE_UPDATED", userId, userId, ipAddress, userAgent, {
      scope: "kyc_tier_1"
    });
    return this.getCustomerDossier(userId);
  }
  async submitIdentityNumber(userId, input) {
    const cleaned = input.identityNumber.replace(/\D/g, "");
    if (!/^\d{11}$/.test(cleaned)) {
      throw new Error(`${input.type} must be exactly 11 numeric digits.`);
    }
    const user = await userStore.findById(userId);
    if (!user) {
      throw new Error("User account not found.");
    }
    const profile = await this.getOrCreateProfile(userId);
    const blindHash = CryptoService.hashIdentityNumber(input.type, cleaned);
    const encrypted = CryptoService.encryptField(cleaned);
    const last4 = cleaned.slice(-4);
    const masked = CryptoService.maskIdentityNumber(cleaned);
    if (isDatabaseConfigured()) {
      const col = input.type === "BVN" ? "bvn_hash" : "nin_hash";
      const dupRes = await query(
        `SELECT user_id FROM kyc_profiles WHERE ${col} = $1 AND user_id <> $2 LIMIT 1`,
        [blindHash, userId]
      );
      if (dupRes.rows[0]) {
        throw new Error(`This ${input.type} is already associated with another account.`);
      }
    } else {
      for (const other of this.profiles.values()) {
        if (other.userId === userId) continue;
        const otherHash = input.type === "BVN" ? other.bvnHash : other.ninHash;
        if (otherHash && otherHash === blindHash) {
          throw new Error(`This ${input.type} is already associated with another account.`);
        }
      }
    }
    const providerResult = await getKycProvider().verifyIdentityNumber({
      userId,
      type: input.type,
      identityNumber: cleaned,
      firstName: user.firstName,
      lastName: user.lastName,
      dateOfBirth: profile.dateOfBirth
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const verifRecord = {
      id: CryptoService.generateId("kycv", 10),
      userId,
      verificationType: input.type,
      provider: providerResult.provider,
      providerReference: providerResult.providerReference,
      status: providerResult.status,
      matchScore: providerResult.matchScore,
      maskedIdentifier: masked,
      failureReason: providerResult.failureReason || null,
      metadata: providerResult.metadata || {},
      createdAt: now,
      updatedAt: now
    };
    const isVerified = providerResult.status === "VERIFIED";
    const isFailed = providerResult.status === "FAILED";
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO kyc_verifications
             (id, user_id, verification_type, provider, provider_reference, status, match_score,
              masked_identifier, failure_reason, metadata, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $11)`,
          [
            verifRecord.id,
            userId,
            verifRecord.verificationType,
            verifRecord.provider,
            verifRecord.providerReference,
            verifRecord.status,
            verifRecord.matchScore,
            verifRecord.maskedIdentifier,
            verifRecord.failureReason,
            JSON.stringify(verifRecord.metadata),
            now
          ]
        );
        if (!isFailed) {
          if (input.type === "BVN") {
            await client.query(
              `UPDATE kyc_profiles
                  SET bvn_hash = $2,
                      bvn_encrypted = $3,
                      bvn_last4 = $4,
                      bvn_verified_at = COALESCE($5, bvn_verified_at),
                      target_tier = CASE WHEN current_tier IN ('TIER_0', 'TIER_1') THEN 'TIER_2' ELSE target_tier END,
                      status = CASE WHEN status IN ('NOT_STARTED', 'RESUBMISSION_REQUIRED') THEN 'IN_PROGRESS' ELSE status END,
                      updated_at = $6
                WHERE user_id = $1`,
              [userId, blindHash, encrypted, last4, isVerified ? now : null, now]
            );
          } else {
            await client.query(
              `UPDATE kyc_profiles
                  SET nin_hash = $2,
                      nin_encrypted = $3,
                      nin_last4 = $4,
                      nin_verified_at = COALESCE($5, nin_verified_at),
                      target_tier = CASE WHEN current_tier IN ('TIER_0', 'TIER_1') THEN 'TIER_2' ELSE target_tier END,
                      status = CASE WHEN status IN ('NOT_STARTED', 'RESUBMISSION_REQUIRED') THEN 'IN_PROGRESS' ELSE status END,
                      updated_at = $6
                WHERE user_id = $1`,
              [userId, blindHash, encrypted, last4, isVerified ? now : null, now]
            );
          }
        }
        await this.insertAuditWithClient(client, {
          userId,
          action: `${input.type}_VERIFICATION_${providerResult.status}`,
          actor: userId,
          fromTier: profile.currentTier,
          toTier: profile.currentTier,
          fromStatus: profile.status,
          toStatus: profile.status,
          reason: providerResult.failureReason || null,
          metadata: { provider: providerResult.provider, maskedIdentifier: masked }
        });
      });
    } else {
      const existingVerifs = this.verifications.get(userId) || [];
      existingVerifs.unshift(verifRecord);
      this.verifications.set(userId, existingVerifs);
      if (!isFailed) {
        if (input.type === "BVN") {
          profile.bvnHash = blindHash;
          profile.bvnEncrypted = encrypted;
          profile.bvnLast4 = last4;
          if (isVerified) profile.bvnVerifiedAt = now;
        } else {
          profile.ninHash = blindHash;
          profile.ninEncrypted = encrypted;
          profile.ninLast4 = last4;
          if (isVerified) profile.ninVerifiedAt = now;
        }
        if (TIER_ORDER[profile.currentTier] < TIER_ORDER["TIER_2" /* TIER_2 */]) {
          profile.targetTier = "TIER_2" /* TIER_2 */;
        }
        if (profile.status === "NOT_STARTED" /* NOT_STARTED */ || profile.status === "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */) {
          profile.status = "IN_PROGRESS" /* IN_PROGRESS */;
        }
        profile.updatedAt = now;
      }
      this.recordMemoryAudit({
        userId,
        action: `${input.type}_VERIFICATION_${providerResult.status}`,
        actor: userId,
        fromTier: profile.currentTier,
        toTier: profile.currentTier,
        fromStatus: profile.status,
        toStatus: profile.status,
        reason: providerResult.failureReason || null,
        metadata: { provider: providerResult.provider, maskedIdentifier: masked }
      });
    }
    const dossier = await this.getCustomerDossier(userId);
    return { verification: verifRecord, dossier };
  }
  async uploadDocument(userId, input) {
    if (!VALID_KYC_DOCUMENT_TYPES.includes(input.documentType)) {
      throw new Error("Unsupported KYC document type.");
    }
    const normalizedMime = input.mimeType.trim().toLowerCase();
    if (!ALLOWED_KYC_MIME_TYPES.has(normalizedMime)) {
      throw new Error("Only JPEG, PNG, WEBP, and PDF files are permitted for KYC documents.");
    }
    const rawBase64 = input.base64Data.includes(",") ? input.base64Data.slice(input.base64Data.indexOf(",") + 1).trim() : input.base64Data.trim();
    if (!rawBase64 || !/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
      throw new Error("Document data must be valid base64.");
    }
    const decoded = Buffer.from(rawBase64, "base64");
    if (decoded.length === 0) {
      throw new Error("Uploaded document is empty.");
    }
    if (decoded.length > MAX_KYC_DOCUMENT_BYTES) {
      throw new Error("Document exceeds the maximum size limit of 3 MB.");
    }
    if (!verifyMagicBytes(decoded, normalizedMime)) {
      throw new Error("File content does not match the declared file type.");
    }
    const profile = await this.getOrCreateProfile(userId);
    const safeName = sanitizeFileName(input.fileName);
    const sha256Checksum = CryptoService.sha256Buffer(decoded);
    const encryptedPayload = CryptoService.encryptField(decoded.toString("base64"));
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const docId = CryptoService.generateId("kycdoc", 10);
    const metadata = {
      id: docId,
      userId,
      documentType: input.documentType,
      fileName: safeName,
      mimeType: normalizedMime,
      fileSizeBytes: decoded.length,
      sha256Checksum,
      status: "PENDING",
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      uploadedAt: now
    };
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO kyc_documents
             (id, user_id, document_type, file_name, mime_type, file_size_bytes,
              sha256_checksum, encrypted_payload, status, uploaded_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING', $9)`,
          [
            docId,
            userId,
            metadata.documentType,
            metadata.fileName,
            metadata.mimeType,
            metadata.fileSizeBytes,
            metadata.sha256Checksum,
            encryptedPayload,
            now
          ]
        );
        await client.query(
          `UPDATE kyc_profiles
              SET status = CASE WHEN status IN ('NOT_STARTED', 'RESUBMISSION_REQUIRED') THEN 'IN_PROGRESS' ELSE status END,
                  updated_at = $2
            WHERE user_id = $1`,
          [userId, now]
        );
        await this.insertAuditWithClient(client, {
          userId,
          action: "KYC_DOCUMENT_UPLOADED",
          actor: userId,
          fromTier: profile.currentTier,
          toTier: profile.currentTier,
          fromStatus: profile.status,
          toStatus: profile.status,
          reason: null,
          metadata: { documentId: docId, documentType: metadata.documentType, mimeType: normalizedMime }
        });
      });
    } else {
      this.documents.set(docId, { ...metadata, encryptedPayload });
      if (profile.status === "NOT_STARTED" /* NOT_STARTED */ || profile.status === "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */) {
        profile.status = "IN_PROGRESS" /* IN_PROGRESS */;
      }
      profile.updatedAt = now;
      this.recordMemoryAudit({
        userId,
        action: "KYC_DOCUMENT_UPLOADED",
        actor: userId,
        fromTier: profile.currentTier,
        toTier: profile.currentTier,
        fromStatus: profile.status,
        toStatus: profile.status,
        reason: null,
        metadata: { documentId: docId, documentType: metadata.documentType, mimeType: normalizedMime }
      });
    }
    const dossier = await this.getCustomerDossier(userId);
    return { document: metadata, dossier };
  }
  async getDocumentForDownload(documentId, requester) {
    let record = null;
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM kyc_documents WHERE id = $1 LIMIT 1",
        [documentId]
      );
      const row = res.rows[0];
      if (!row || !row.encrypted_payload) return null;
      record = { ...mapDocumentMetadata(row), encryptedPayload: row.encrypted_payload };
    } else {
      record = this.documents.get(documentId) || null;
    }
    if (!record) return null;
    if (requester.expectedUserId && record.userId !== requester.expectedUserId) {
      return null;
    }
    if (!requester.isComplianceReviewer && record.userId !== requester.ownerUserId) {
      return null;
    }
    const decryptedBase64 = CryptoService.decryptField(record.encryptedPayload);
    const buffer = Buffer.from(decryptedBase64, "base64");
    if (requester.isComplianceReviewer) {
      if (isDatabaseConfigured()) {
        await query(
          `INSERT INTO kyc_review_audit (id, user_id, action, actor, metadata, created_at)
           VALUES ($1, $2, 'KYC_DOCUMENT_ACCESSED', $3, $4::jsonb, $5)`,
          [
            CryptoService.generateId("kycaud", 10),
            record.userId,
            requester.actor,
            JSON.stringify({ documentId: record.id, documentType: record.documentType }),
            (/* @__PURE__ */ new Date()).toISOString()
          ]
        );
      } else {
        this.recordMemoryAudit({
          userId: record.userId,
          action: "KYC_DOCUMENT_ACCESSED",
          actor: requester.actor,
          fromTier: null,
          toTier: null,
          fromStatus: null,
          toStatus: null,
          reason: null,
          metadata: { documentId: record.id, documentType: record.documentType }
        });
      }
    }
    return {
      buffer,
      mimeType: record.mimeType,
      fileName: record.fileName
    };
  }
  async submitForComplianceReview(userId, requestedTier) {
    const dossier = await this.getCustomerDossier(userId);
    const { checklist, profile } = dossier;
    if (requestedTier === "TIER_2" /* TIER_2 */ && !checklist.canSubmitTier2) {
      throw new Error(
        "To submit for Tier 2 review, complete your Tier 1 profile, submit your BVN or NIN, and upload both a Government ID and a Selfie."
      );
    }
    if (requestedTier === "TIER_3" /* TIER_3 */ && !checklist.canSubmitTier3) {
      throw new Error(
        "To submit for Tier 3 review, complete Tier 2 verification requirements and upload a Proof of Address document."
      );
    }
    if (TIER_ORDER[profile.currentTier] >= TIER_ORDER[requestedTier]) {
      throw new Error(`Your account is already verified at ${profile.currentTier}.`);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE kyc_profiles
              SET target_tier = $2,
                  status = 'PENDING_REVIEW',
                  rejection_reason = NULL,
                  submitted_at = $3,
                  updated_at = $3
            WHERE user_id = $1`,
          [userId, requestedTier, now]
        );
        await this.insertAuditWithClient(client, {
          userId,
          action: "KYC_SUBMITTED_FOR_REVIEW",
          actor: userId,
          fromTier: profile.currentTier,
          toTier: profile.currentTier,
          fromStatus: profile.status,
          toStatus: "PENDING_REVIEW" /* PENDING_REVIEW */,
          reason: null,
          metadata: { requestedTier }
        });
      });
    } else {
      const entity = await this.getOrCreateProfile(userId);
      const prevStatus = entity.status;
      entity.targetTier = requestedTier;
      entity.status = "PENDING_REVIEW" /* PENDING_REVIEW */;
      entity.rejectionReason = null;
      entity.submittedAt = now;
      entity.updatedAt = now;
      this.recordMemoryAudit({
        userId,
        action: "KYC_SUBMITTED_FOR_REVIEW",
        actor: userId,
        fromTier: entity.currentTier,
        toTier: entity.currentTier,
        fromStatus: prevStatus,
        toStatus: "PENDING_REVIEW" /* PENDING_REVIEW */,
        reason: null,
        metadata: { requestedTier }
      });
    }
    await leadStore.recordAudit({
      action: "KYC_SUBMISSION_QUEUED",
      actor: userId,
      targetId: userId,
      details: { requestedTier },
      level: "INFO"
    });
    return this.getCustomerDossier(userId);
  }
  async listReviewQueue(params = {}) {
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 50), 200);
    const summary = {
      total: 0,
      notStarted: 0,
      inProgress: 0,
      pendingReview: 0,
      approved: 0,
      resubmissionRequired: 0,
      rejected: 0,
      byTier: {
        ["TIER_0" /* TIER_0 */]: 0,
        ["TIER_1" /* TIER_1 */]: 0,
        ["TIER_2" /* TIER_2 */]: 0,
        ["TIER_3" /* TIER_3 */]: 0
      }
    };
    if (isDatabaseConfigured()) {
      const [statusStats, tierStats] = await Promise.all([
        query(
          "SELECT status, COUNT(*)::text AS count FROM kyc_profiles GROUP BY status"
        ),
        query(
          "SELECT current_tier, COUNT(*)::text AS count FROM kyc_profiles GROUP BY current_tier"
        )
      ]);
      for (const row of statusStats.rows) {
        const c = Number(row.count);
        summary.total += c;
        if (row.status === "NOT_STARTED" /* NOT_STARTED */) summary.notStarted = c;
        else if (row.status === "IN_PROGRESS" /* IN_PROGRESS */) summary.inProgress = c;
        else if (row.status === "PENDING_REVIEW" /* PENDING_REVIEW */) summary.pendingReview = c;
        else if (row.status === "APPROVED" /* APPROVED */) summary.approved = c;
        else if (row.status === "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */) summary.resubmissionRequired = c;
        else if (row.status === "REJECTED" /* REJECTED */) summary.rejected = c;
      }
      for (const row of tierStats.rows) {
        const t = row.current_tier;
        if (t in summary.byTier) summary.byTier[t] = Number(row.count);
      }
      const conditions = [];
      const values = [];
      if (params.status && params.status !== "ALL") {
        values.push(params.status);
        conditions.push(`p.status = $${values.length}`);
      }
      if (params.tier && params.tier !== "ALL") {
        values.push(params.tier);
        conditions.push(`p.current_tier = $${values.length}`);
      }
      if (params.q && params.q.trim()) {
        values.push(`%${params.q.trim()}%`);
        const idx = values.length;
        conditions.push(
          `(u.first_name ILIKE $${idx} OR u.last_name ILIKE $${idx} OR u.email ILIKE $${idx} OR u.id ILIKE $${idx})`
        );
      }
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      values.push(safeLimit);
      const rowsRes = await query(
        `SELECT p.user_id, u.first_name, u.last_name, u.email, u.phone,
                p.current_tier, p.target_tier, p.status, p.bvn_last4, p.nin_last4,
                p.submitted_at, p.updated_at,
                (SELECT COUNT(*)::text FROM kyc_documents d WHERE d.user_id = p.user_id) AS doc_count
           FROM kyc_profiles p
           JOIN users u ON u.id = p.user_id
           ${whereSql}
          ORDER BY
            CASE WHEN p.status = 'PENDING_REVIEW' THEN 0 ELSE 1 END,
            COALESCE(p.submitted_at, p.updated_at) DESC
          LIMIT $${values.length}`,
        values
      );
      const items2 = rowsRes.rows.map((r) => ({
        userId: r.user_id,
        firstName: r.first_name,
        lastName: r.last_name,
        email: r.email,
        phone: r.phone,
        currentTier: r.current_tier,
        targetTier: r.target_tier,
        status: r.status,
        bvnMasked: r.bvn_last4 ? `*******${r.bvn_last4}` : null,
        ninMasked: r.nin_last4 ? `*******${r.nin_last4}` : null,
        documentCount: Number(r.doc_count || 0),
        submittedAt: toIso4(r.submitted_at),
        updatedAt: toIso4(r.updated_at) || (/* @__PURE__ */ new Date()).toISOString()
      }));
      return { items: items2, summary };
    }
    const allProfiles = Array.from(this.profiles.values());
    for (const p of allProfiles) {
      summary.total += 1;
      if (p.status === "NOT_STARTED" /* NOT_STARTED */) summary.notStarted += 1;
      else if (p.status === "IN_PROGRESS" /* IN_PROGRESS */) summary.inProgress += 1;
      else if (p.status === "PENDING_REVIEW" /* PENDING_REVIEW */) summary.pendingReview += 1;
      else if (p.status === "APPROVED" /* APPROVED */) summary.approved += 1;
      else if (p.status === "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */) summary.resubmissionRequired += 1;
      else if (p.status === "REJECTED" /* REJECTED */) summary.rejected += 1;
      summary.byTier[p.currentTier] = (summary.byTier[p.currentTier] || 0) + 1;
    }
    const items = [];
    for (const p of allProfiles) {
      if (params.status && params.status !== "ALL" && p.status !== params.status) continue;
      if (params.tier && params.tier !== "ALL" && p.currentTier !== params.tier) continue;
      const user = await userStore.findById(p.userId);
      if (!user) continue;
      if (params.q && params.q.trim()) {
        const needle = params.q.trim().toLowerCase();
        const hay = `${user.firstName} ${user.lastName} ${user.email} ${user.id}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }
      const docCount = Array.from(this.documents.values()).filter((d) => d.userId === p.userId).length;
      items.push({
        userId: p.userId,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        currentTier: p.currentTier,
        targetTier: p.targetTier,
        status: p.status,
        bvnMasked: p.bvnLast4 ? `*******${p.bvnLast4}` : null,
        ninMasked: p.ninLast4 ? `*******${p.ninLast4}` : null,
        documentCount: docCount,
        submittedAt: p.submittedAt,
        updatedAt: p.updatedAt
      });
    }
    items.sort((a, b) => {
      const aPending = a.status === "PENDING_REVIEW" /* PENDING_REVIEW */ ? 0 : 1;
      const bPending = b.status === "PENDING_REVIEW" /* PENDING_REVIEW */ ? 0 : 1;
      if (aPending !== bPending) return aPending - bPending;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
    return { items: items.slice(0, safeLimit), summary };
  }
  async getComplianceDossier(userId) {
    const user = await userStore.findById(userId);
    if (!user) return null;
    const dossier = await this.getCustomerDossier(userId);
    let auditTrail = [];
    if (isDatabaseConfigured()) {
      const auditRes = await query(
        "SELECT * FROM kyc_review_audit WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
        [userId]
      );
      auditTrail = auditRes.rows.map(mapAuditRow2);
    } else {
      auditTrail = [...this.auditTrail.get(userId) || []];
    }
    return {
      ...dossier,
      auditTrail,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        emailVerified: Boolean(user.emailVerifiedAt),
        status: user.status,
        createdAt: user.createdAt
      }
    };
  }
  async reviewSubmission(userId, input, actor) {
    const user = await userStore.findById(userId);
    if (!user) {
      throw new Error("Customer account not found.");
    }
    const needsReason = input.decision === "REJECT" || input.decision === "REQUEST_RESUBMISSION";
    if (needsReason && (!input.reason || input.reason.trim().length < 5)) {
      throw new Error("A compliance reason (at least 5 characters) is required when rejecting or requesting resubmission.");
    }
    const currentDossier = await this.getCustomerDossier(userId);
    const { profile: currentPublic, checklist } = currentDossier;
    if (input.decision === "APPROVE_TIER_2" && !checklist.canSubmitTier2) {
      throw new Error("Cannot approve Tier 2: customer has not completed Tier 2 requirements.");
    }
    if (input.decision === "APPROVE_TIER_3" && !checklist.canSubmitTier3) {
      throw new Error("Cannot approve Tier 3: customer has not uploaded Proof of Address and Tier 2 prerequisites.");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let nextTier = currentPublic.currentTier;
    let nextTarget = currentPublic.targetTier;
    let nextStatus = currentPublic.status;
    let nextRejection = null;
    let nextDocStatus = null;
    if (input.decision === "APPROVE_TIER_1") {
      nextTier = TIER_ORDER[nextTier] < TIER_ORDER["TIER_1" /* TIER_1 */] ? "TIER_1" /* TIER_1 */ : nextTier;
      nextTarget = "TIER_2" /* TIER_2 */;
      nextStatus = "APPROVED" /* APPROVED */;
    } else if (input.decision === "APPROVE_TIER_2") {
      nextTier = TIER_ORDER[nextTier] < TIER_ORDER["TIER_2" /* TIER_2 */] ? "TIER_2" /* TIER_2 */ : nextTier;
      nextTarget = "TIER_3" /* TIER_3 */;
      nextStatus = "APPROVED" /* APPROVED */;
      nextDocStatus = "VERIFIED";
    } else if (input.decision === "APPROVE_TIER_3") {
      nextTier = "TIER_3" /* TIER_3 */;
      nextTarget = "TIER_3" /* TIER_3 */;
      nextStatus = "APPROVED" /* APPROVED */;
      nextDocStatus = "VERIFIED";
    } else if (input.decision === "REQUEST_RESUBMISSION") {
      nextStatus = "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */;
      nextRejection = input.reason.trim().slice(0, 500);
    } else if (input.decision === "REJECT") {
      nextStatus = "REJECTED" /* REJECTED */;
      nextRejection = input.reason.trim().slice(0, 500);
      nextDocStatus = "REJECTED";
    }
    const cleanNotes = input.notes ? input.notes.trim().slice(0, 1e3) : null;
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        const approveTier2Plus = input.decision === "APPROVE_TIER_2" || input.decision === "APPROVE_TIER_3";
        const approveTier3 = input.decision === "APPROVE_TIER_3";
        await client.query(
          `UPDATE kyc_profiles
              SET current_tier = $2,
                  target_tier = $3,
                  status = $4,
                  bvn_verified_at = CASE WHEN $5 AND bvn_hash IS NOT NULL THEN COALESCE(bvn_verified_at, $7) ELSE bvn_verified_at END,
                  nin_verified_at = CASE WHEN $5 AND nin_hash IS NOT NULL THEN COALESCE(nin_verified_at, $7) ELSE nin_verified_at END,
                  selfie_verified_at = CASE WHEN $5 THEN COALESCE(selfie_verified_at, $7) ELSE selfie_verified_at END,
                  address_verified_at = CASE WHEN $6 THEN COALESCE(address_verified_at, $7) ELSE address_verified_at END,
                  rejection_reason = $8,
                  reviewer_notes = COALESCE($9, reviewer_notes),
                  reviewed_by = $10,
                  reviewed_at = $7,
                  updated_at = $7
            WHERE user_id = $1`,
          [
            userId,
            nextTier,
            nextTarget,
            nextStatus,
            approveTier2Plus,
            approveTier3,
            now,
            nextRejection,
            cleanNotes,
            actor
          ]
        );
        if (nextDocStatus) {
          await client.query(
            `UPDATE kyc_documents
                SET status = $2,
                    rejection_reason = CASE WHEN $2 = 'REJECTED' THEN $3 ELSE NULL END,
                    reviewed_by = $4,
                    reviewed_at = $5
              WHERE user_id = $1 AND status = 'PENDING'`,
            [userId, nextDocStatus, nextRejection, actor, now]
          );
        }
        if (approveTier2Plus) {
          await client.query(
            `UPDATE kyc_verifications
                SET status = 'VERIFIED', updated_at = $2
              WHERE user_id = $1 AND status = 'MANUAL_REVIEW'`,
            [userId, now]
          );
        }
        await this.insertAuditWithClient(client, {
          userId,
          action: `COMPLIANCE_${input.decision}`,
          actor,
          fromTier: currentPublic.currentTier,
          toTier: nextTier,
          fromStatus: currentPublic.status,
          toStatus: nextStatus,
          reason: nextRejection,
          metadata: { notesLength: cleanNotes?.length || 0 }
        });
      });
    } else {
      const entity = await this.getOrCreateProfile(userId);
      const approveTier2Plus = input.decision === "APPROVE_TIER_2" || input.decision === "APPROVE_TIER_3";
      const approveTier3 = input.decision === "APPROVE_TIER_3";
      entity.currentTier = nextTier;
      entity.targetTier = nextTarget;
      entity.status = nextStatus;
      if (approveTier2Plus) {
        if (entity.bvnHash && !entity.bvnVerifiedAt) entity.bvnVerifiedAt = now;
        if (entity.ninHash && !entity.ninVerifiedAt) entity.ninVerifiedAt = now;
        if (!entity.selfieVerifiedAt) entity.selfieVerifiedAt = now;
      }
      if (approveTier3 && !entity.addressVerifiedAt) {
        entity.addressVerifiedAt = now;
      }
      entity.rejectionReason = nextRejection;
      if (cleanNotes) entity.reviewerNotes = cleanNotes;
      entity.reviewedBy = actor;
      entity.reviewedAt = now;
      entity.updatedAt = now;
      if (nextDocStatus) {
        for (const doc of this.documents.values()) {
          if (doc.userId === userId && doc.status === "PENDING") {
            doc.status = nextDocStatus;
            doc.rejectionReason = nextDocStatus === "REJECTED" ? nextRejection : null;
            doc.reviewedBy = actor;
            doc.reviewedAt = now;
          }
        }
      }
      if (approveTier2Plus) {
        const list = this.verifications.get(userId) || [];
        for (const v of list) {
          if (v.status === "MANUAL_REVIEW") {
            v.status = "VERIFIED";
            v.updatedAt = now;
          }
        }
      }
      this.recordMemoryAudit({
        userId,
        action: `COMPLIANCE_${input.decision}`,
        actor,
        fromTier: currentPublic.currentTier,
        toTier: nextTier,
        fromStatus: currentPublic.status,
        toStatus: nextStatus,
        reason: nextRejection,
        metadata: { notesLength: cleanNotes?.length || 0 }
      });
    }
    await leadStore.recordAudit({
      action: `KYC_${input.decision}`,
      actor,
      targetId: userId,
      details: {
        fromTier: currentPublic.currentTier,
        toTier: nextTier,
        toStatus: nextStatus
      },
      level: "SECURITY"
    });
    const updated = await this.getComplianceDossier(userId);
    if (!updated) throw new Error("Customer account not found.");
    return updated;
  }
};
var kycStore = new KycStoreService();

// server/types/ledger.ts
var LedgerTransactionType = /* @__PURE__ */ ((LedgerTransactionType2) => {
  LedgerTransactionType2["SETTLEMENT_CREDIT"] = "SETTLEMENT_CREDIT";
  LedgerTransactionType2["SETTLEMENT_DEBIT"] = "SETTLEMENT_DEBIT";
  LedgerTransactionType2["P2P_TRANSFER"] = "P2P_TRANSFER";
  LedgerTransactionType2["SAVINGS_DEPOSIT"] = "SAVINGS_DEPOSIT";
  LedgerTransactionType2["SAVINGS_WITHDRAWAL"] = "SAVINGS_WITHDRAWAL";
  LedgerTransactionType2["PAYOUT_HOLD"] = "PAYOUT_HOLD";
  LedgerTransactionType2["PAYOUT_SETTLEMENT"] = "PAYOUT_SETTLEMENT";
  LedgerTransactionType2["PAYOUT_REFUND"] = "PAYOUT_REFUND";
  LedgerTransactionType2["LOAN_DISBURSEMENT"] = "LOAN_DISBURSEMENT";
  LedgerTransactionType2["LOAN_REPAYMENT"] = "LOAN_REPAYMENT";
  LedgerTransactionType2["BILL_PAYMENT"] = "BILL_PAYMENT";
  LedgerTransactionType2["BILL_REFUND"] = "BILL_REFUND";
  LedgerTransactionType2["INVESTMENT_SUBSCRIPTION"] = "INVESTMENT_SUBSCRIPTION";
  LedgerTransactionType2["INVESTMENT_REDEMPTION"] = "INVESTMENT_REDEMPTION";
  LedgerTransactionType2["INVESTMENT_YIELD"] = "INVESTMENT_YIELD";
  LedgerTransactionType2["FEE_CHARGE"] = "FEE_CHARGE";
  LedgerTransactionType2["REVERSAL"] = "REVERSAL";
  return LedgerTransactionType2;
})(LedgerTransactionType || {});
var SYSTEM_ACCOUNT_CODES = {
  SETTLEMENT_POOL_NGN: "SYS_SETTLEMENT_POOL_NGN",
  FEE_INCOME_NGN: "SYS_FEE_INCOME_NGN",
  SUSPENSE_NGN: "SYS_SUSPENSE_NGN",
  SAVINGS_CUSTODY_NGN: "SYS_SAVINGS_CUSTODY_NGN",
  LOANS_RECEIVABLE_NGN: "SYS_LOANS_RECEIVABLE_NGN",
  INTEREST_INCOME_NGN: "SYS_INTEREST_INCOME_NGN",
  BILL_SETTLEMENT_NGN: "SYS_BILL_SETTLEMENT_NGN",
  INVESTMENT_CUSTODY_NGN: "SYS_INVESTMENT_CUSTODY_NGN",
  INVESTMENT_YIELD_EXPENSE_NGN: "SYS_INVESTMENT_YIELD_EXPENSE_NGN"
};
var NORMAL_BALANCE_BY_TYPE = {
  ["ASSET" /* ASSET */]: "DEBIT" /* DEBIT */,
  ["EXPENSE" /* EXPENSE */]: "DEBIT" /* DEBIT */,
  ["LIABILITY" /* LIABILITY */]: "CREDIT" /* CREDIT */,
  ["REVENUE" /* REVENUE */]: "CREDIT" /* CREDIT */
};

// server/services/ledgerStore.ts
var MAX_SINGLE_JOURNAL_KOBO = 1e11;
function toIso5(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapAccountRow(row) {
  return {
    id: row.id,
    accountNumber: row.account_number,
    code: row.code,
    userId: row.user_id,
    accountType: row.account_type,
    normalBalance: row.normal_balance,
    currency: "NGN",
    status: row.status,
    balanceKobo: Number(row.balance_kobo),
    holdKobo: Number(row.hold_kobo),
    isSystem: Boolean(row.is_system),
    label: row.label,
    createdAt: toIso5(row.created_at),
    updatedAt: toIso5(row.updated_at)
  };
}
function mapTransactionRow(row) {
  return {
    id: row.id,
    reference: row.reference,
    idempotencyKey: row.idempotency_key,
    transactionType: row.transaction_type,
    status: row.status,
    currency: "NGN",
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    narration: row.narration,
    initiatedBy: row.initiated_by,
    reversesTransactionId: row.reverses_transaction_id,
    metadata: row.metadata || {},
    postedAt: toIso5(row.posted_at),
    createdAt: toIso5(row.created_at)
  };
}
function mapEntryRow(row) {
  return {
    id: row.id,
    transactionId: row.transaction_id,
    accountId: row.account_id,
    accountNumber: row.account_number,
    accountLabel: row.account_label,
    direction: row.direction,
    amountKobo: Number(row.amount_kobo),
    balanceAfterKobo: Number(row.balance_after_kobo),
    entryIndex: Number(row.entry_index),
    narration: row.narration,
    createdAt: toIso5(row.created_at)
  };
}
function mapBeneficiaryRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    nickname: row.nickname,
    accountNumber: row.account_number,
    accountName: row.account_name,
    bankName: row.bank_name,
    targetAccountId: row.target_account_id,
    createdAt: toIso5(row.created_at)
  };
}
function assertPositiveIntegerKobo(amountKobo, label = "Amount") {
  if (typeof amountKobo !== "number" || !Number.isSafeInteger(amountKobo) || amountKobo <= 0 || amountKobo > MAX_SINGLE_JOURNAL_KOBO) {
    throw new Error(`${label} must be a positive whole kobo integer.`);
  }
  return amountKobo;
}
function assertNonNegativeIntegerKobo(amountKobo, label = "Fee") {
  if (typeof amountKobo !== "number" || !Number.isSafeInteger(amountKobo) || amountKobo < 0 || amountKobo > MAX_SINGLE_JOURNAL_KOBO) {
    throw new Error(`${label} must be a non-negative whole kobo integer.`);
  }
  return amountKobo;
}
function applyEntryDelta(account, direction, amountKobo) {
  return account.normalBalance === direction ? account.balanceKobo + amountKobo : account.balanceKobo - amountKobo;
}
function generateReference(prefix) {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const rand = import_crypto5.default.randomBytes(4).toString("hex").toUpperCase();
  return `BF-${prefix}-${stamp}-${rand}`;
}
function generateInternalAccountNumber() {
  const suffix = import_crypto5.default.randomInt(0, 1e8).toString().padStart(8, "0");
  return `90${suffix}`;
}
function getUtcDayStartIso() {
  const now = /* @__PURE__ */ new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}
var SYSTEM_ACCOUNTS_SEED = [
  {
    id: "acct_sys_settlement_ngn",
    accountNumber: "1000000001",
    code: SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN,
    accountType: "ASSET" /* ASSET */,
    label: "Beyond Settlement Pool (NGN)"
  },
  {
    id: "acct_sys_fee_income_ngn",
    accountNumber: "4000000001",
    code: SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN,
    accountType: "REVENUE" /* REVENUE */,
    label: "Beyond Transaction Fee Income (NGN)"
  },
  {
    id: "acct_sys_suspense_ngn",
    accountNumber: "2000000001",
    code: SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN,
    accountType: "LIABILITY" /* LIABILITY */,
    label: "Beyond Settlement Suspense (NGN)"
  },
  {
    id: "acct_sys_savings_custody_ngn",
    accountNumber: "2000000002",
    code: SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN,
    accountType: "LIABILITY" /* LIABILITY */,
    label: "Beyond Savings Vault Custody (NGN)"
  },
  {
    id: "acct_sys_loans_receivable_ngn",
    accountNumber: "1000000002",
    code: SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN,
    accountType: "ASSET" /* ASSET */,
    label: "Beyond Loans Receivable Portfolio (NGN)"
  },
  {
    id: "acct_sys_interest_income_ngn",
    accountNumber: "4000000002",
    code: SYSTEM_ACCOUNT_CODES.INTEREST_INCOME_NGN,
    accountType: "REVENUE" /* REVENUE */,
    label: "Beyond Loan Interest Income (NGN)"
  },
  {
    id: "acct_sys_bill_settlement_ngn",
    accountNumber: "2000000003",
    code: SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN,
    accountType: "LIABILITY" /* LIABILITY */,
    label: "Beyond Utility Biller Settlement Payable (NGN)"
  },
  {
    id: "acct_sys_investment_custody_ngn",
    accountNumber: "2000000004",
    code: SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN,
    accountType: "LIABILITY" /* LIABILITY */,
    label: "Beyond Capital Markets Custody (NGN)"
  },
  {
    id: "acct_sys_investment_yield_expense_ngn",
    accountNumber: "5000000001",
    code: SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN,
    accountType: "EXPENSE" /* EXPENSE */,
    label: "Beyond Investment Yield Distribution Expense (NGN)"
  }
];
var LedgerStoreService = class {
  constructor() {
    this.memAccounts = /* @__PURE__ */ new Map();
    this.memTransactions = /* @__PURE__ */ new Map();
    this.memEntries = [];
    this.memBeneficiaries = /* @__PURE__ */ new Map();
    this.systemAccountsInitializedDb = false;
  }
  /**
   * Ensures core system GL accounts exist (idempotent in both PostgreSQL and memory).
   */
  async ensureSystemAccounts(client) {
    if (isDatabaseConfigured()) {
      if (this.systemAccountsInitializedDb && !client) return;
      const now2 = (/* @__PURE__ */ new Date()).toISOString();
      const exec = async (qClient) => {
        for (const seed of SYSTEM_ACCOUNTS_SEED) {
          const params = [
            seed.id,
            seed.accountNumber,
            seed.code,
            seed.accountType,
            NORMAL_BALANCE_BY_TYPE[seed.accountType],
            seed.label,
            now2
          ];
          const sql = `
            INSERT INTO ledger_accounts
              (id, account_number, code, user_id, account_type, normal_balance, currency, status, balance_kobo, hold_kobo, is_system, label, created_at, updated_at)
            VALUES ($1, $2, $3, NULL, $4, $5, 'NGN', 'ACTIVE', 0, 0, TRUE, $6, $7, $7)
            ON CONFLICT (id) DO NOTHING
          `;
          if (qClient) {
            await qClient.query(sql, params);
          } else {
            await query(sql, params);
          }
        }
      };
      await exec(client);
      this.systemAccountsInitializedDb = true;
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    for (const seed of SYSTEM_ACCOUNTS_SEED) {
      if (!this.memAccounts.has(seed.id)) {
        this.memAccounts.set(seed.id, {
          id: seed.id,
          accountNumber: seed.accountNumber,
          code: seed.code,
          userId: null,
          accountType: seed.accountType,
          normalBalance: NORMAL_BALANCE_BY_TYPE[seed.accountType],
          currency: "NGN",
          status: "ACTIVE" /* ACTIVE */,
          balanceKobo: 0,
          holdKobo: 0,
          isSystem: true,
          label: seed.label,
          createdAt: now,
          updatedAt: now
        });
      }
    }
  }
  async getSystemAccountByCode(code) {
    await this.ensureSystemAccounts();
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM ledger_accounts WHERE code = $1 LIMIT 1",
        [code]
      );
      if (!res.rows[0]) throw new Error(`System ledger account ${code} not found.`);
      return mapAccountRow(res.rows[0]);
    }
    const found = Array.from(this.memAccounts.values()).find((a) => a.code === code);
    if (!found) throw new Error(`System ledger account ${code} not found.`);
    return { ...found };
  }
  async findCustomerWallet(userId) {
    await this.ensureSystemAccounts();
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM ledger_accounts
          WHERE user_id = $1 AND is_system = FALSE AND currency = 'NGN'
          LIMIT 1`,
        [userId]
      );
      return res.rows[0] ? mapAccountRow(res.rows[0]) : null;
    }
    const found = Array.from(this.memAccounts.values()).find(
      (a) => a.userId === userId && !a.isSystem && a.currency === "NGN"
    );
    return found ? { ...found } : null;
  }
  async findAccountById(accountId) {
    await this.ensureSystemAccounts();
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM ledger_accounts WHERE id = $1 LIMIT 1",
        [accountId]
      );
      return res.rows[0] ? mapAccountRow(res.rows[0]) : null;
    }
    const found = this.memAccounts.get(accountId);
    return found ? { ...found } : null;
  }
  async findAccountByNumber(accountNumber) {
    await this.ensureSystemAccounts();
    const cleaned = accountNumber.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleaned)) return null;
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM ledger_accounts WHERE account_number = $1 LIMIT 1",
        [cleaned]
      );
      return res.rows[0] ? mapAccountRow(res.rows[0]) : null;
    }
    const found = Array.from(this.memAccounts.values()).find((a) => a.accountNumber === cleaned);
    return found ? { ...found } : null;
  }
  /**
   * Provisions an NGN customer wallet (LIABILITY account) once KYC >= TIER_1.
   * Idempotent: returns existing wallet if already provisioned.
   */
  async provisionCustomerWallet(userId) {
    await this.ensureSystemAccounts();
    const user = await userStore.findById(userId);
    if (!user) {
      throw new Error("Customer account not found.");
    }
    const existing = await this.findCustomerWallet(userId);
    if (existing) {
      return existing;
    }
    const kyc = await kycStore.getOrCreateProfile(userId);
    if (kyc.currentTier === "TIER_0" /* TIER_0 */) {
      throw new Error(
        "Complete Tier 1 KYC verification in Identity & KYC before activating your NGN wallet."
      );
    }
    const label = `${user.firstName} ${user.lastName} \u2014 NGN Wallet`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const accountId = CryptoService.generateId("acct", 10);
        const accountNumber2 = generateInternalAccountNumber();
        try {
          const inserted = await query(
            `INSERT INTO ledger_accounts
               (id, account_number, code, user_id, account_type, normal_balance, currency, status, balance_kobo, hold_kobo, is_system, label, created_at, updated_at)
             VALUES ($1, $2, NULL, $3, 'LIABILITY', 'CREDIT', 'NGN', 'ACTIVE', 0, 0, FALSE, $4, $5, $5)
             RETURNING *`,
            [accountId, accountNumber2, userId, label, now]
          );
          await leadStore.recordAudit({
            action: "WALLET_PROVISIONED",
            actor: userId,
            targetId: accountId,
            details: { accountNumber: accountNumber2, kycTier: kyc.currentTier },
            level: "INFO"
          });
          return mapAccountRow(inserted.rows[0]);
        } catch (err) {
          if (err?.code === "23505") {
            const raceExisting = await this.findCustomerWallet(userId);
            if (raceExisting) return raceExisting;
            continue;
          }
          throw err;
        }
      }
      throw new Error("Could not allocate a unique wallet account number. Please try again.");
    }
    let accountNumber = generateInternalAccountNumber();
    while (Array.from(this.memAccounts.values()).some((a) => a.accountNumber === accountNumber)) {
      accountNumber = generateInternalAccountNumber();
    }
    const wallet = {
      id: CryptoService.generateId("acct", 10),
      accountNumber,
      code: null,
      userId,
      accountType: "LIABILITY" /* LIABILITY */,
      normalBalance: "CREDIT" /* CREDIT */,
      currency: "NGN",
      status: "ACTIVE" /* ACTIVE */,
      balanceKobo: 0,
      holdKobo: 0,
      isSystem: false,
      label,
      createdAt: now,
      updatedAt: now
    };
    this.memAccounts.set(wallet.id, wallet);
    await leadStore.recordAudit({
      action: "WALLET_PROVISIONED",
      actor: userId,
      targetId: wallet.id,
      details: { accountNumber, kycTier: kyc.currentTier },
      level: "INFO"
    });
    return { ...wallet };
  }
  /**
   * Computes total outgoing debit kobo for a customer wallet since UTC midnight (excluding reversals).
   */
  async getDailyOutgoingSpendKobo(accountId, client) {
    const dayStart = getUtcDayStartIso();
    if (isDatabaseConfigured()) {
      const sql = `
        SELECT COALESCE(SUM(e.amount_kobo), 0)::text AS total
          FROM ledger_entries e
          JOIN ledger_transactions t ON t.id = e.transaction_id
         WHERE e.account_id = $1
           AND e.direction = 'DEBIT'
           AND t.transaction_type IN ('P2P_TRANSFER', 'SETTLEMENT_DEBIT', 'PAYOUT_HOLD')
           AND t.status = 'POSTED'
           AND e.created_at >= $2
      `;
      const res = client ? await client.query(sql, [accountId, dayStart]) : await query(sql, [accountId, dayStart]);
      return Number(res.rows[0]?.total || 0);
    }
    const startMs = new Date(dayStart).getTime();
    let total = 0;
    for (const entry of this.memEntries) {
      if (entry.accountId !== accountId || entry.direction !== "DEBIT" /* DEBIT */) continue;
      if (new Date(entry.createdAt).getTime() < startMs) continue;
      const tx = this.memTransactions.get(entry.transactionId);
      if (!tx || tx.status !== "POSTED" /* POSTED */) continue;
      if (tx.transactionType === "P2P_TRANSFER" /* P2P_TRANSFER */ || tx.transactionType === "SETTLEMENT_DEBIT" /* SETTLEMENT_DEBIT */ || tx.transactionType === "PAYOUT_HOLD" /* PAYOUT_HOLD */) {
        total += entry.amountKobo;
      }
    }
    return total;
  }
  /**
   * Core atomic double-entry posting engine.
   * Guarantees:
   * - SUM(DEBIT) === SUM(CREDIT), at least 2 lines, positive integer kobo only
   * - Idempotency key deduplication
   * - Deterministic FOR UPDATE locking across all touched accounts in PostgreSQL
   * - Non-negative available balance for non-system (customer) wallets
   * - Optional max balance ceiling checks inside the transaction lock
   */
  async postBalancedJournal(input) {
    await this.ensureSystemAccounts();
    if (!Array.isArray(input.lines) || input.lines.length < 2) {
      throw new Error("A double-entry journal must contain at least 2 entry lines.");
    }
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Transaction amount");
    const feeKobo = assertNonNegativeIntegerKobo(input.feeKobo ?? 0, "Fee");
    let totalDebit = 0;
    let totalCredit = 0;
    for (const line of input.lines) {
      const lineAmount = assertPositiveIntegerKobo(line.amountKobo, "Journal line amount");
      if (line.direction === "DEBIT" /* DEBIT */) {
        totalDebit += lineAmount;
      } else if (line.direction === "CREDIT" /* CREDIT */) {
        totalCredit += lineAmount;
      } else {
        throw new Error("Invalid entry direction. Must be DEBIT or CREDIT.");
      }
    }
    if (totalDebit !== totalCredit || totalDebit <= 0) {
      throw new Error(
        `Double-entry balance violation: total debits (${totalDebit}) do not equal total credits (${totalCredit}).`
      );
    }
    const cleanIdempotencyKey = input.idempotencyKey?.trim() || null;
    const cleanNarration = input.narration.trim().slice(0, 240);
    if (!cleanNarration) {
      throw new Error("Transaction narration is required.");
    }
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        await this.ensureSystemAccounts(client);
        if (cleanIdempotencyKey) {
          const existingTxRes = await client.query(
            "SELECT * FROM ledger_transactions WHERE idempotency_key = $1 LIMIT 1",
            [cleanIdempotencyKey]
          );
          if (existingTxRes.rows[0]) {
            const existingTx = mapTransactionRow(existingTxRes.rows[0]);
            const existingEntriesRes = await client.query(
              `SELECT e.*, a.account_number, a.label AS account_label
                 FROM ledger_entries e
                 JOIN ledger_accounts a ON a.id = e.account_id
                WHERE e.transaction_id = $1
                ORDER BY e.entry_index ASC`,
              [existingTx.id]
            );
            const entries2 = existingEntriesRes.rows.map(mapEntryRow);
            return {
              transaction: { ...existingTx, entries: entries2 },
              entries: entries2,
              idempotentReplay: true
            };
          }
        }
        const uniqueAccountIds2 = Array.from(new Set(input.lines.map((l) => l.accountId))).sort();
        const lockedRes = await client.query(
          `SELECT * FROM ledger_accounts WHERE id = ANY($1::text[]) ORDER BY id ASC FOR UPDATE`,
          [uniqueAccountIds2]
        );
        if (lockedRes.rows.length !== uniqueAccountIds2.length) {
          throw new Error("One or more ledger accounts referenced in this journal do not exist.");
        }
        const accountMap = /* @__PURE__ */ new Map();
        for (const row of lockedRes.rows) {
          accountMap.set(row.id, mapAccountRow(row));
        }
        const runningBalances2 = /* @__PURE__ */ new Map();
        for (const acct of accountMap.values()) {
          if (acct.status === "CLOSED" /* CLOSED */) {
            throw new Error(`Account ${acct.accountNumber} is closed and cannot accept postings.`);
          }
          if (acct.status === "FROZEN" /* FROZEN */ && !input.allowFrozenAccounts) {
            throw new Error(`Account ${acct.accountNumber} is currently frozen.`);
          }
          runningBalances2.set(acct.id, acct.balanceKobo);
        }
        const now2 = (/* @__PURE__ */ new Date()).toISOString();
        const txId2 = CryptoService.generateId("ltx", 12);
        const refPrefix2 = input.transactionType === "P2P_TRANSFER" /* P2P_TRANSFER */ ? "P2P" : input.transactionType === "SETTLEMENT_CREDIT" /* SETTLEMENT_CREDIT */ ? "CR" : input.transactionType === "SETTLEMENT_DEBIT" /* SETTLEMENT_DEBIT */ ? "DR" : input.transactionType === "SAVINGS_DEPOSIT" /* SAVINGS_DEPOSIT */ ? "SAV" : input.transactionType === "SAVINGS_WITHDRAWAL" /* SAVINGS_WITHDRAWAL */ ? "SWD" : input.transactionType === "PAYOUT_HOLD" /* PAYOUT_HOLD */ ? "POH" : input.transactionType === "PAYOUT_SETTLEMENT" /* PAYOUT_SETTLEMENT */ ? "POS" : input.transactionType === "PAYOUT_REFUND" /* PAYOUT_REFUND */ ? "POR" : input.transactionType === "REVERSAL" /* REVERSAL */ ? "REV" : "TXN";
        const reference2 = generateReference(refPrefix2);
        const preparedEntries2 = [];
        input.lines.forEach((line, idx) => {
          const acct = accountMap.get(line.accountId);
          const currentBal = runningBalances2.get(acct.id);
          const nextBal = applyEntryDelta(
            { normalBalance: acct.normalBalance, balanceKobo: currentBal },
            line.direction,
            line.amountKobo
          );
          if (!acct.isSystem && nextBal < acct.holdKobo) {
            throw new Error("Insufficient available balance to complete this transaction.");
          }
          const maxCap = input.maxBalanceByAccountKobo?.[acct.id];
          if (maxCap !== void 0 && maxCap !== null && nextBal > maxCap) {
            throw new Error(
              `Transaction would exceed the recipient wallet maximum balance limit (\u20A6${(maxCap / 100).toLocaleString("en-NG")}).`
            );
          }
          runningBalances2.set(acct.id, nextBal);
          preparedEntries2.push({
            id: CryptoService.generateId("le", 12),
            accountId: acct.id,
            accountNumber: acct.accountNumber,
            accountLabel: acct.label,
            direction: line.direction,
            amountKobo: line.amountKobo,
            balanceAfterKobo: nextBal,
            entryIndex: idx,
            narration: (line.narration || cleanNarration).trim().slice(0, 240)
          });
        });
        await client.query(
          `INSERT INTO ledger_transactions
             (id, reference, idempotency_key, transaction_type, status, currency, amount_kobo, fee_kobo,
              narration, initiated_by, reverses_transaction_id, metadata, posted_at, created_at)
           VALUES ($1, $2, $3, $4, 'POSTED', 'NGN', $5, $6, $7, $8, $9, $10::jsonb, $11, $11)`,
          [
            txId2,
            reference2,
            cleanIdempotencyKey,
            input.transactionType,
            amountKobo,
            feeKobo,
            cleanNarration,
            input.initiatedBy,
            input.reversesTransactionId || null,
            JSON.stringify(input.metadata || {}),
            now2
          ]
        );
        for (const pe of preparedEntries2) {
          await client.query(
            `INSERT INTO ledger_entries
               (id, transaction_id, account_id, direction, amount_kobo, balance_after_kobo, entry_index, narration, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [
              pe.id,
              txId2,
              pe.accountId,
              pe.direction,
              pe.amountKobo,
              pe.balanceAfterKobo,
              pe.entryIndex,
              pe.narration,
              now2
            ]
          );
        }
        for (const [acctId, finalBal] of runningBalances2.entries()) {
          await client.query(
            "UPDATE ledger_accounts SET balance_kobo = $2, updated_at = $3 WHERE id = $1",
            [acctId, finalBal, now2]
          );
        }
        if (input.reversesTransactionId) {
          await client.query(
            "UPDATE ledger_transactions SET status = 'REVERSED' WHERE id = $1",
            [input.reversesTransactionId]
          );
        }
        const entries = preparedEntries2.map((pe) => ({
          id: pe.id,
          transactionId: txId2,
          accountId: pe.accountId,
          accountNumber: pe.accountNumber,
          accountLabel: pe.accountLabel,
          direction: pe.direction,
          amountKobo: pe.amountKobo,
          balanceAfterKobo: pe.balanceAfterKobo,
          entryIndex: pe.entryIndex,
          narration: pe.narration,
          createdAt: now2
        }));
        const transaction2 = {
          id: txId2,
          reference: reference2,
          idempotencyKey: cleanIdempotencyKey,
          transactionType: input.transactionType,
          status: "POSTED" /* POSTED */,
          currency: "NGN",
          amountKobo,
          feeKobo,
          narration: cleanNarration,
          initiatedBy: input.initiatedBy,
          reversesTransactionId: input.reversesTransactionId || null,
          metadata: input.metadata || {},
          postedAt: now2,
          createdAt: now2,
          entries
        };
        return { transaction: transaction2, entries, idempotentReplay: false };
      });
    }
    if (cleanIdempotencyKey) {
      const existingTx = Array.from(this.memTransactions.values()).find(
        (t) => t.idempotencyKey === cleanIdempotencyKey
      );
      if (existingTx) {
        const entries = this.memEntries.filter((e) => e.transactionId === existingTx.id).sort((a, b) => a.entryIndex - b.entryIndex);
        return {
          transaction: { ...existingTx, entries },
          entries,
          idempotentReplay: true
        };
      }
    }
    if (input.reversesTransactionId) {
      const alreadyReversed = Array.from(this.memTransactions.values()).some(
        (t) => t.reversesTransactionId === input.reversesTransactionId
      );
      if (alreadyReversed) {
        throw new Error("This transaction has already been reversed.");
      }
    }
    const uniqueAccountIds = Array.from(new Set(input.lines.map((l) => l.accountId))).sort();
    const runningBalances = /* @__PURE__ */ new Map();
    for (const acctId of uniqueAccountIds) {
      const acct = this.memAccounts.get(acctId);
      if (!acct) {
        throw new Error("One or more ledger accounts referenced in this journal do not exist.");
      }
      if (acct.status === "CLOSED" /* CLOSED */) {
        throw new Error(`Account ${acct.accountNumber} is closed and cannot accept postings.`);
      }
      if (acct.status === "FROZEN" /* FROZEN */ && !input.allowFrozenAccounts) {
        throw new Error(`Account ${acct.accountNumber} is currently frozen.`);
      }
      runningBalances.set(acct.id, acct.balanceKobo);
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const txId = CryptoService.generateId("ltx", 12);
    const refPrefix = input.transactionType === "P2P_TRANSFER" /* P2P_TRANSFER */ ? "P2P" : input.transactionType === "SETTLEMENT_CREDIT" /* SETTLEMENT_CREDIT */ ? "CR" : input.transactionType === "SETTLEMENT_DEBIT" /* SETTLEMENT_DEBIT */ ? "DR" : input.transactionType === "SAVINGS_DEPOSIT" /* SAVINGS_DEPOSIT */ ? "SAV" : input.transactionType === "SAVINGS_WITHDRAWAL" /* SAVINGS_WITHDRAWAL */ ? "SWD" : input.transactionType === "PAYOUT_HOLD" /* PAYOUT_HOLD */ ? "POH" : input.transactionType === "PAYOUT_SETTLEMENT" /* PAYOUT_SETTLEMENT */ ? "POS" : input.transactionType === "PAYOUT_REFUND" /* PAYOUT_REFUND */ ? "POR" : input.transactionType === "REVERSAL" /* REVERSAL */ ? "REV" : "TXN";
    const reference = generateReference(refPrefix);
    const preparedEntries = [];
    input.lines.forEach((line, idx) => {
      const acct = this.memAccounts.get(line.accountId);
      const currentBal = runningBalances.get(acct.id);
      const nextBal = applyEntryDelta(
        { normalBalance: acct.normalBalance, balanceKobo: currentBal },
        line.direction,
        line.amountKobo
      );
      if (!acct.isSystem && nextBal < acct.holdKobo) {
        throw new Error("Insufficient available balance to complete this transaction.");
      }
      const maxCap = input.maxBalanceByAccountKobo?.[acct.id];
      if (maxCap !== void 0 && maxCap !== null && nextBal > maxCap) {
        throw new Error(
          `Transaction would exceed the recipient wallet maximum balance limit (\u20A6${(maxCap / 100).toLocaleString("en-NG")}).`
        );
      }
      runningBalances.set(acct.id, nextBal);
      preparedEntries.push({
        id: CryptoService.generateId("le", 12),
        transactionId: txId,
        accountId: acct.id,
        accountNumber: acct.accountNumber,
        accountLabel: acct.label,
        direction: line.direction,
        amountKobo: line.amountKobo,
        balanceAfterKobo: nextBal,
        entryIndex: idx,
        narration: (line.narration || cleanNarration).trim().slice(0, 240),
        createdAt: now
      });
    });
    for (const [acctId, finalBal] of runningBalances.entries()) {
      const acct = this.memAccounts.get(acctId);
      acct.balanceKobo = finalBal;
      acct.updatedAt = now;
    }
    if (input.reversesTransactionId) {
      const orig = this.memTransactions.get(input.reversesTransactionId);
      if (orig) orig.status = "REVERSED" /* REVERSED */;
    }
    const transaction = {
      id: txId,
      reference,
      idempotencyKey: cleanIdempotencyKey,
      transactionType: input.transactionType,
      status: "POSTED" /* POSTED */,
      currency: "NGN",
      amountKobo,
      feeKobo,
      narration: cleanNarration,
      initiatedBy: input.initiatedBy,
      reversesTransactionId: input.reversesTransactionId || null,
      metadata: input.metadata || {},
      postedAt: now,
      createdAt: now,
      entries: preparedEntries
    };
    this.memTransactions.set(txId, transaction);
    this.memEntries.push(...preparedEntries);
    return { transaction, entries: preparedEntries, idempotentReplay: false };
  }
  async findTransactionByIdempotencyKey(idempotencyKey) {
    if (isDatabaseConfigured()) {
      const txRes = await query(
        "SELECT * FROM ledger_transactions WHERE idempotency_key = $1 LIMIT 1",
        [idempotencyKey]
      );
      if (!txRes.rows[0]) return null;
      const existingTx2 = mapTransactionRow(txRes.rows[0]);
      const entriesRes = await query(
        `SELECT e.*, a.account_number, a.label AS account_label
           FROM ledger_entries e
           JOIN ledger_accounts a ON a.id = e.account_id
          WHERE e.transaction_id = $1
          ORDER BY e.entry_index ASC`,
        [existingTx2.id]
      );
      const entries2 = entriesRes.rows.map(mapEntryRow);
      return {
        transaction: { ...existingTx2, entries: entries2 },
        entries: entries2,
        idempotentReplay: true
      };
    }
    const existingTx = Array.from(this.memTransactions.values()).find(
      (t) => t.idempotencyKey === idempotencyKey
    );
    if (!existingTx) return null;
    const entries = this.memEntries.filter((e) => e.transactionId === existingTx.id).sort((a, b) => a.entryIndex - b.entryIndex);
    return {
      transaction: { ...existingTx, entries },
      entries,
      idempotentReplay: true
    };
  }
  /**
   * Internal zero-fee P2P transfer between two active Beyond Financials customer wallets.
   * Enforces sender KYC single & daily limits, available balance, and recipient max balance cap.
   */
  async transferP2P(senderUserId, input) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Transfer amount");
    const cleanRecipientNumber = input.recipientAccountNumber.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanRecipientNumber)) {
      throw new Error("Recipient account number must be a valid 10-digit Beyond Financials account number.");
    }
    const scopedIdempotency = input.idempotencyKey?.trim() ? `p2p:${senderUserId}:${input.idempotencyKey.trim()}` : void 0;
    if (scopedIdempotency) {
      const existing = await this.findTransactionByIdempotencyKey(scopedIdempotency);
      if (existing) {
        const meta = existing.transaction.metadata || {};
        return {
          ...existing,
          recipientAccountName: typeof meta.recipientName === "string" ? meta.recipientName : "Recipient",
          recipientAccountNumber: typeof meta.recipientAccountNumber === "string" ? meta.recipientAccountNumber : cleanRecipientNumber
        };
      }
    }
    const senderWallet = await this.findCustomerWallet(senderUserId);
    if (!senderWallet) {
      throw new Error("Activate your NGN wallet before initiating transfers.");
    }
    if (senderWallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("Your wallet is currently restricted and cannot initiate transfers.");
    }
    const recipientWallet = await this.findAccountByNumber(cleanRecipientNumber);
    if (!recipientWallet || recipientWallet.isSystem || !recipientWallet.userId) {
      throw new Error("Recipient account number was not found.");
    }
    if (recipientWallet.id === senderWallet.id || recipientWallet.userId === senderUserId) {
      throw new Error("You cannot transfer funds to your own wallet.");
    }
    if (recipientWallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("The recipient wallet is currently unable to receive transfers.");
    }
    const senderKyc = await kycStore.getOrCreateProfile(senderUserId);
    const senderLimits = KYC_TIER_LIMITS[senderKyc.currentTier];
    if (senderKyc.currentTier === "TIER_0" /* TIER_0 */ || senderLimits.singleTransactionLimitNgn <= 0) {
      throw new Error("Complete Tier 1 KYC verification to unlock outgoing transfers.");
    }
    const singleLimitKobo = senderLimits.singleTransactionLimitNgn * 100;
    if (amountKobo > singleLimitKobo) {
      throw new Error(
        `Transfer exceeds your ${senderKyc.currentTier.replace("_", " ")} single-transaction limit of \u20A6${senderLimits.singleTransactionLimitNgn.toLocaleString("en-NG")}. Upgrade your KYC tier for higher limits.`
      );
    }
    const dailyLimitKobo = senderLimits.dailyTransactionLimitNgn * 100;
    const todayUsedKobo = await this.getDailyOutgoingSpendKobo(senderWallet.id);
    if (todayUsedKobo + amountKobo > dailyLimitKobo) {
      const remainingNgn = Math.max(0, Math.floor((dailyLimitKobo - todayUsedKobo) / 100));
      throw new Error(
        `Transfer exceeds your ${senderKyc.currentTier.replace("_", " ")} daily limit of \u20A6${senderLimits.dailyTransactionLimitNgn.toLocaleString("en-NG")}. Remaining today: \u20A6${remainingNgn.toLocaleString("en-NG")}.`
      );
    }
    const recipientKyc = await kycStore.getOrCreateProfile(recipientWallet.userId);
    const recipientLimits = KYC_TIER_LIMITS[recipientKyc.currentTier];
    const recipientMaxCapKobo = recipientLimits.maxWalletBalanceNgn === null ? null : recipientLimits.maxWalletBalanceNgn * 100;
    const recipientUser = await userStore.findById(recipientWallet.userId);
    const recipientDisplayName = recipientUser ? `${recipientUser.firstName} ${recipientUser.lastName}` : recipientWallet.label;
    const senderUser = await userStore.findById(senderUserId);
    const senderDisplayName = senderUser ? `${senderUser.firstName} ${senderUser.lastName}` : senderWallet.label;
    const result = await this.postBalancedJournal({
      transactionType: "P2P_TRANSFER" /* P2P_TRANSFER */,
      amountKobo,
      feeKobo: 0,
      narration: input.narration.trim() || `Transfer to ${recipientDisplayName}`,
      initiatedBy: senderUserId,
      idempotencyKey: scopedIdempotency,
      metadata: {
        senderAccountNumber: senderWallet.accountNumber,
        senderName: senderDisplayName,
        recipientAccountNumber: recipientWallet.accountNumber,
        recipientName: recipientDisplayName
      },
      maxBalanceByAccountKobo: {
        [recipientWallet.id]: recipientMaxCapKobo
      },
      lines: [
        {
          accountId: senderWallet.id,
          direction: "DEBIT" /* DEBIT */,
          amountKobo,
          narration: `Transfer to ${recipientDisplayName} (${recipientWallet.accountNumber}) \u2014 ${input.narration.trim() || "P2P Transfer"}`
        },
        {
          accountId: recipientWallet.id,
          direction: "CREDIT" /* CREDIT */,
          amountKobo,
          narration: `Transfer from ${senderDisplayName} (${senderWallet.accountNumber}) \u2014 ${input.narration.trim() || "P2P Transfer"}`
        }
      ]
    });
    if (input.saveBeneficiary && !result.idempotentReplay) {
      await this.upsertBeneficiary(senderUserId, {
        nickname: input.beneficiaryNickname?.trim() || recipientDisplayName,
        accountNumber: recipientWallet.accountNumber,
        accountName: recipientDisplayName,
        targetAccountId: recipientWallet.id
      }).catch(() => {
      });
    }
    return {
      ...result,
      recipientAccountName: recipientDisplayName,
      recipientAccountNumber: recipientWallet.accountNumber
    };
  }
  /**
   * Finance/Treasury Operation: Credit a customer wallet from Beyond Settlement Pool (NGN).
   * Double-Entry: DEBIT SYS_SETTLEMENT_POOL_NGN (ASSET +) / CREDIT Customer Wallet (LIABILITY +).
   */
  async creditCustomerWalletFromSettlement(targetAccountIdOrUserId, input, actor) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Settlement credit amount");
    await this.ensureSystemAccounts();
    let wallet = await this.findAccountById(targetAccountIdOrUserId);
    if (!wallet) {
      wallet = await this.findCustomerWallet(targetAccountIdOrUserId);
    }
    if (!wallet || wallet.isSystem || !wallet.userId) {
      throw new Error("Target customer wallet not found.");
    }
    const kyc = await kycStore.getOrCreateProfile(wallet.userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    const maxCapKobo = limits.maxWalletBalanceNgn === null ? null : limits.maxWalletBalanceNgn * 100;
    const settlementPool = await this.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN);
    const scopedIdempotency = input.idempotencyKey?.trim() ? `settle_cr:${wallet.id}:${input.idempotencyKey.trim()}` : void 0;
    const result = await this.postBalancedJournal({
      transactionType: "SETTLEMENT_CREDIT" /* SETTLEMENT_CREDIT */,
      amountKobo,
      feeKobo: 0,
      narration: input.narration.trim() || "Verified NGN Settlement Credit",
      initiatedBy: actor,
      idempotencyKey: scopedIdempotency,
      metadata: {
        externalReference: input.externalReference?.trim() || null,
        targetUserId: wallet.userId,
        targetAccountNumber: wallet.accountNumber
      },
      maxBalanceByAccountKobo: {
        [wallet.id]: maxCapKobo
      },
      lines: [
        {
          accountId: settlementPool.id,
          direction: "DEBIT" /* DEBIT */,
          amountKobo,
          narration: `Settlement inflow for ${wallet.accountNumber}`
        },
        {
          accountId: wallet.id,
          direction: "CREDIT" /* CREDIT */,
          amountKobo,
          narration: input.narration.trim() || "Wallet Funding Settlement"
        }
      ]
    });
    if (!result.idempotentReplay) {
      await leadStore.recordAudit({
        action: "LEDGER_SETTLEMENT_CREDIT",
        actor,
        targetId: result.transaction.id,
        details: {
          accountId: wallet.id,
          accountNumber: wallet.accountNumber,
          amountKobo,
          reference: result.transaction.reference
        },
        level: "INFO"
      });
    }
    return result;
  }
  /**
   * Finance/Treasury Operation: Debit a customer wallet to Beyond Settlement Pool (NGN) with optional fee.
   * Double-Entry:
   *   DEBIT Customer Wallet (amount + fee)
   *   CREDIT SYS_SETTLEMENT_POOL_NGN (amount)
   *   [CREDIT SYS_FEE_INCOME_NGN (fee)] if fee > 0
   */
  async debitCustomerWalletToSettlement(targetAccountIdOrUserId, input, actor) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Settlement debit amount");
    const feeKobo = assertNonNegativeIntegerKobo(input.feeKobo ?? 0, "Fee");
    await this.ensureSystemAccounts();
    let wallet = await this.findAccountById(targetAccountIdOrUserId);
    if (!wallet) {
      wallet = await this.findCustomerWallet(targetAccountIdOrUserId);
    }
    if (!wallet || wallet.isSystem || !wallet.userId) {
      throw new Error("Target customer wallet not found.");
    }
    const settlementPool = await this.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN);
    const feeIncome = await this.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);
    const scopedIdempotency = input.idempotencyKey?.trim() ? `settle_dr:${wallet.id}:${input.idempotencyKey.trim()}` : void 0;
    const lines = [
      {
        accountId: wallet.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: amountKobo + feeKobo,
        narration: input.narration.trim() || "Settlement Payout Debit"
      },
      {
        accountId: settlementPool.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo,
        narration: `Settlement outflow from ${wallet.accountNumber}`
      }
    ];
    if (feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: feeKobo,
        narration: `Transaction fee from ${wallet.accountNumber}`
      });
    }
    const result = await this.postBalancedJournal({
      transactionType: "SETTLEMENT_DEBIT" /* SETTLEMENT_DEBIT */,
      amountKobo,
      feeKobo,
      narration: input.narration.trim() || "Settlement Payout Debit",
      initiatedBy: actor,
      idempotencyKey: scopedIdempotency,
      metadata: {
        externalReference: input.externalReference?.trim() || null,
        targetUserId: wallet.userId,
        targetAccountNumber: wallet.accountNumber
      },
      lines
    });
    if (!result.idempotentReplay) {
      await leadStore.recordAudit({
        action: "LEDGER_SETTLEMENT_DEBIT",
        actor,
        targetId: result.transaction.id,
        details: {
          accountId: wallet.id,
          accountNumber: wallet.accountNumber,
          amountKobo,
          feeKobo,
          reference: result.transaction.reference
        },
        level: "INFO"
      });
    }
    return result;
  }
  /**
   * Finance/Treasury Operation: Posts an immutable compensating REVERSAL journal.
   * Swaps every DEBIT <-> CREDIT line of the original transaction atomically.
   */
  async reverseTransaction(transactionId, input, actor) {
    const cleanReason = input.reason.trim();
    if (cleanReason.length < 5) {
      throw new Error("A reversal reason (at least 5 characters) is required for audit compliance.");
    }
    let originalTx = null;
    let originalEntries = [];
    if (isDatabaseConfigured()) {
      const txRes = await query(
        "SELECT * FROM ledger_transactions WHERE id = $1 LIMIT 1",
        [transactionId]
      );
      if (!txRes.rows[0]) {
        throw new Error("Ledger transaction not found.");
      }
      originalTx = mapTransactionRow(txRes.rows[0]);
      const entriesRes = await query(
        "SELECT * FROM ledger_entries WHERE transaction_id = $1 ORDER BY entry_index ASC",
        [transactionId]
      );
      originalEntries = entriesRes.rows.map(mapEntryRow);
    } else {
      originalTx = this.memTransactions.get(transactionId) || null;
      if (!originalTx) throw new Error("Ledger transaction not found.");
      originalEntries = this.memEntries.filter((e) => e.transactionId === transactionId).sort((a, b) => a.entryIndex - b.entryIndex);
    }
    if (originalTx.transactionType === "REVERSAL" /* REVERSAL */) {
      throw new Error("A reversal transaction cannot itself be reversed.");
    }
    if (originalTx.status === "REVERSED" /* REVERSED */) {
      throw new Error("This transaction has already been reversed.");
    }
    if (originalEntries.length < 2) {
      throw new Error("Original transaction entries are incomplete.");
    }
    const reversedLines = originalEntries.map((entry) => ({
      accountId: entry.accountId,
      direction: entry.direction === "DEBIT" /* DEBIT */ ? "CREDIT" /* CREDIT */ : "DEBIT" /* DEBIT */,
      amountKobo: entry.amountKobo,
      narration: `Reversal of ${originalTx.reference}: ${cleanReason}`
    }));
    const scopedIdempotency = input.idempotencyKey?.trim() ? `rev:${transactionId}:${input.idempotencyKey.trim()}` : `rev:${transactionId}`;
    const result = await this.postBalancedJournal({
      transactionType: "REVERSAL" /* REVERSAL */,
      amountKobo: originalTx.amountKobo,
      feeKobo: originalTx.feeKobo,
      narration: `Reversal of ${originalTx.reference} \u2014 ${cleanReason}`,
      initiatedBy: actor,
      idempotencyKey: scopedIdempotency,
      reversesTransactionId: originalTx.id,
      allowFrozenAccounts: true,
      metadata: {
        originalReference: originalTx.reference,
        reason: cleanReason
      },
      lines: reversedLines
    });
    if (!result.idempotentReplay) {
      await leadStore.recordAudit({
        action: "LEDGER_TRANSACTION_REVERSED",
        actor,
        targetId: originalTx.id,
        details: {
          originalReference: originalTx.reference,
          reversalTransactionId: result.transaction.id,
          reversalReference: result.transaction.reference,
          reason: cleanReason
        },
        level: "WARN"
      });
    }
    return result;
  }
  async setAccountStatus(accountId, status, reason, actor) {
    const account = await this.findAccountById(accountId);
    if (!account) {
      throw new Error("Ledger account not found.");
    }
    if (account.isSystem) {
      throw new Error("System GL accounts cannot be frozen.");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const updated = await query(
        "UPDATE ledger_accounts SET status = $2, updated_at = $3 WHERE id = $1 RETURNING *",
        [accountId, status, now]
      );
      await leadStore.recordAudit({
        action: status === "FROZEN" /* FROZEN */ ? "WALLET_FROZEN" : "WALLET_UNFROZEN",
        actor,
        targetId: accountId,
        details: { accountNumber: account.accountNumber, reason: reason.trim() },
        level: status === "FROZEN" /* FROZEN */ ? "WARN" : "INFO"
      });
      return mapAccountRow(updated.rows[0]);
    }
    const memAcct = this.memAccounts.get(accountId);
    memAcct.status = status;
    memAcct.updatedAt = now;
    await leadStore.recordAudit({
      action: status === "FROZEN" /* FROZEN */ ? "WALLET_FROZEN" : "WALLET_UNFROZEN",
      actor,
      targetId: accountId,
      details: { accountNumber: account.accountNumber, reason: reason.trim() },
      level: status === "FROZEN" /* FROZEN */ ? "WARN" : "INFO"
    });
    return { ...memAcct };
  }
  async upsertBeneficiary(userId, input) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = CryptoService.generateId("ben", 8);
    if (isDatabaseConfigured()) {
      const res = await query(
        `INSERT INTO beneficiaries
           (id, user_id, nickname, account_number, account_name, bank_name, target_account_id, created_at)
         VALUES ($1, $2, $3, $4, $5, 'Beyond Financials', $6, $7)
         ON CONFLICT (user_id, account_number)
         DO UPDATE SET nickname = EXCLUDED.nickname, account_name = EXCLUDED.account_name
         RETURNING *`,
        [id, userId, input.nickname.trim().slice(0, 60), input.accountNumber, input.accountName, input.targetAccountId, now]
      );
      return mapBeneficiaryRow(res.rows[0]);
    }
    const existing = Array.from(this.memBeneficiaries.values()).find(
      (b) => b.userId === userId && b.accountNumber === input.accountNumber
    );
    if (existing) {
      existing.nickname = input.nickname.trim().slice(0, 60);
      existing.accountName = input.accountName;
      return { ...existing };
    }
    const created = {
      id,
      userId,
      nickname: input.nickname.trim().slice(0, 60),
      accountNumber: input.accountNumber,
      accountName: input.accountName,
      bankName: "Beyond Financials",
      targetAccountId: input.targetAccountId,
      createdAt: now
    };
    this.memBeneficiaries.set(id, created);
    return { ...created };
  }
  async listBeneficiaries(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM beneficiaries WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30",
        [userId]
      );
      return res.rows.map(mapBeneficiaryRow);
    }
    return Array.from(this.memBeneficiaries.values()).filter((b) => b.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
  async deleteBeneficiary(userId, beneficiaryId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "DELETE FROM beneficiaries WHERE id = $1 AND user_id = $2",
        [beneficiaryId, userId]
      );
      return (res.rowCount || 0) > 0;
    }
    const existing = this.memBeneficiaries.get(beneficiaryId);
    if (!existing || existing.userId !== userId) return false;
    return this.memBeneficiaries.delete(beneficiaryId);
  }
  async listCustomerStatement(userId, params = {}) {
    const wallet = await this.findCustomerWallet(userId);
    if (!wallet) return [];
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 25), 100);
    if (isDatabaseConfigured()) {
      const values = [wallet.id];
      let dirSql = "";
      if (params.direction && params.direction !== "ALL") {
        values.push(params.direction);
        dirSql = `AND e.direction = $${values.length}`;
      }
      values.push(safeLimit);
      const res = await query(
        `SELECT e.id AS entry_id,
                t.id AS transaction_id,
                t.reference,
                t.transaction_type,
                t.status,
                e.direction,
                e.amount_kobo,
                t.fee_kobo,
                e.balance_after_kobo,
                e.narration,
                t.metadata,
                t.posted_at
           FROM ledger_entries e
           JOIN ledger_transactions t ON t.id = e.transaction_id
          WHERE e.account_id = $1
            ${dirSql}
          ORDER BY e.created_at DESC, e.entry_index DESC
          LIMIT $${values.length}`,
        values
      );
      return res.rows.map((r) => {
        const meta = r.metadata || {};
        const counterparty = r.direction === "DEBIT" /* DEBIT */ ? typeof meta.recipientName === "string" ? meta.recipientName : null : typeof meta.senderName === "string" ? meta.senderName : null;
        return {
          entryId: r.entry_id,
          transactionId: r.transaction_id,
          reference: r.reference,
          transactionType: r.transaction_type,
          status: r.status,
          direction: r.direction,
          amountKobo: Number(r.amount_kobo),
          feeKobo: Number(r.fee_kobo),
          balanceAfterKobo: Number(r.balance_after_kobo),
          narration: r.narration,
          counterpartyLabel: counterparty,
          postedAt: toIso5(r.posted_at)
        };
      });
    }
    const entries = this.memEntries.filter((e) => {
      if (e.accountId !== wallet.id) return false;
      if (params.direction && params.direction !== "ALL" && e.direction !== params.direction) {
        return false;
      }
      return true;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, safeLimit);
    return entries.map((e) => {
      const tx = this.memTransactions.get(e.transactionId);
      const meta = tx.metadata || {};
      const counterparty = e.direction === "DEBIT" /* DEBIT */ ? typeof meta.recipientName === "string" ? meta.recipientName : null : typeof meta.senderName === "string" ? meta.senderName : null;
      return {
        entryId: e.id,
        transactionId: tx.id,
        reference: tx.reference,
        transactionType: tx.transactionType,
        status: tx.status,
        direction: e.direction,
        amountKobo: e.amountKobo,
        feeKobo: tx.feeKobo,
        balanceAfterKobo: e.balanceAfterKobo,
        narration: e.narration,
        counterpartyLabel: counterparty,
        postedAt: tx.postedAt
      };
    });
  }
  /**
   * Returns exact opening balance before `startIso` and all posted entries for the
   * customer's NGN wallet strictly inside `[startIso, endIso)` in chronological order.
   */
  async listCustomerPeriodStatement(userId, startIso, endIso) {
    const wallet = await this.findCustomerWallet(userId);
    if (!wallet) return null;
    if (isDatabaseConfigured()) {
      const [openingRes, entriesRes] = await Promise.all([
        query(
          `SELECT e.balance_after_kobo
             FROM ledger_entries e
             JOIN ledger_transactions t ON t.id = e.transaction_id
            WHERE e.account_id = $1
              AND t.posted_at < $2
            ORDER BY t.posted_at DESC, e.created_at DESC, e.entry_index DESC
            LIMIT 1`,
          [wallet.id, startIso]
        ),
        query(
          `SELECT e.id AS entry_id,
                  t.id AS transaction_id,
                  t.reference,
                  t.transaction_type,
                  t.status,
                  e.direction,
                  e.amount_kobo,
                  t.fee_kobo,
                  e.balance_after_kobo,
                  e.narration,
                  t.metadata,
                  t.posted_at
             FROM ledger_entries e
             JOIN ledger_transactions t ON t.id = e.transaction_id
            WHERE e.account_id = $1
              AND t.posted_at >= $2
              AND t.posted_at < $3
            ORDER BY t.posted_at ASC, e.created_at ASC, e.entry_index ASC`,
          [wallet.id, startIso, endIso]
        )
      ]);
      const openingBalanceKobo2 = openingRes.rows[0] ? Number(openingRes.rows[0].balance_after_kobo) : 0;
      const entries = entriesRes.rows.map((r) => {
        const meta = r.metadata || {};
        const counterparty = r.direction === "DEBIT" /* DEBIT */ ? typeof meta.recipientName === "string" ? meta.recipientName : null : typeof meta.senderName === "string" ? meta.senderName : null;
        return {
          entryId: r.entry_id,
          transactionId: r.transaction_id,
          reference: r.reference,
          transactionType: r.transaction_type,
          status: r.status,
          direction: r.direction,
          amountKobo: Number(r.amount_kobo),
          feeKobo: Number(r.fee_kobo),
          balanceAfterKobo: Number(r.balance_after_kobo),
          narration: r.narration,
          counterpartyLabel: counterparty,
          postedAt: toIso5(r.posted_at)
        };
      });
      return { openingBalanceKobo: openingBalanceKobo2, entries };
    }
    const startMs = new Date(startIso).getTime();
    const endMs = new Date(endIso).getTime();
    const walletEntries = this.memEntries.filter((e) => e.accountId === wallet.id).map((e, seq) => ({ entry: e, tx: this.memTransactions.get(e.transactionId), seq })).filter((item) => Boolean(item.tx)).sort((a, b) => {
      const diff = new Date(a.tx.postedAt).getTime() - new Date(b.tx.postedAt).getTime();
      if (diff !== 0) return diff;
      if (a.entry.entryIndex !== b.entry.entryIndex) return a.entry.entryIndex - b.entry.entryIndex;
      return a.seq - b.seq;
    });
    let openingBalanceKobo = 0;
    const periodEntries = [];
    for (const { entry, tx } of walletEntries) {
      const postedMs = new Date(tx.postedAt).getTime();
      if (postedMs < startMs) {
        openingBalanceKobo = entry.balanceAfterKobo;
      } else if (postedMs >= startMs && postedMs < endMs) {
        const meta = tx.metadata || {};
        const counterparty = entry.direction === "DEBIT" /* DEBIT */ ? typeof meta.recipientName === "string" ? meta.recipientName : null : typeof meta.senderName === "string" ? meta.senderName : null;
        periodEntries.push({
          entryId: entry.id,
          transactionId: tx.id,
          reference: tx.reference,
          transactionType: tx.transactionType,
          status: tx.status,
          direction: entry.direction,
          amountKobo: entry.amountKobo,
          feeKobo: tx.feeKobo,
          balanceAfterKobo: entry.balanceAfterKobo,
          narration: entry.narration,
          counterpartyLabel: counterparty,
          postedAt: tx.postedAt
        });
      }
    }
    return { openingBalanceKobo, entries: periodEntries };
  }
  async getWalletOverview(userId) {
    await this.ensureSystemAccounts();
    const kyc = await kycStore.getOrCreateProfile(userId);
    const kycLimits = KYC_TIER_LIMITS[kyc.currentTier];
    const eligibleForWallet = kyc.currentTier !== "TIER_0" /* TIER_0 */;
    const wallet = await this.findCustomerWallet(userId);
    const dailyLimitKobo = kycLimits.dailyTransactionLimitNgn * 100;
    const dailyOutgoingUsedKobo = wallet ? await this.getDailyOutgoingSpendKobo(wallet.id) : 0;
    const dailyOutgoingRemainingKobo = Math.max(0, dailyLimitKobo - dailyOutgoingUsedKobo);
    const availableBalanceKobo = wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0;
    const [recentEntries, beneficiaries] = await Promise.all([
      wallet ? this.listCustomerStatement(userId, { limit: 15 }) : Promise.resolve([]),
      this.listBeneficiaries(userId)
    ]);
    return {
      eligibleForWallet,
      kycTier: kyc.currentTier,
      kycLimits,
      wallet,
      availableBalanceKobo,
      dailyOutgoingUsedKobo,
      dailyOutgoingRemainingKobo,
      recentEntries,
      beneficiaries
    };
  }
  /**
   * Computes a live double-entry Trial Balance across every account and entry in the ledger.
   */
  async getTrialBalance() {
    await this.ensureSystemAccounts();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const totalsByTypeKobo = {
      ["ASSET" /* ASSET */]: 0,
      ["LIABILITY" /* LIABILITY */]: 0,
      ["REVENUE" /* REVENUE */]: 0,
      ["EXPENSE" /* EXPENSE */]: 0
    };
    if (isDatabaseConfigured()) {
      const [entryTotalsRes, accountTypeRes, txCountRes, custStatsRes, sysRes] = await Promise.all([
        query(
          "SELECT direction, COALESCE(SUM(amount_kobo), 0)::text AS total FROM ledger_entries GROUP BY direction"
        ),
        query(
          "SELECT account_type, COALESCE(SUM(balance_kobo), 0)::text AS total FROM ledger_accounts GROUP BY account_type"
        ),
        query("SELECT COUNT(*)::text AS count FROM ledger_transactions"),
        query(
          `SELECT COUNT(*)::text AS count, COALESCE(SUM(balance_kobo), 0)::text AS total
             FROM ledger_accounts
            WHERE is_system = FALSE`
        ),
        query(
          "SELECT * FROM ledger_accounts WHERE is_system = TRUE ORDER BY account_number ASC"
        )
      ]);
      let totalDebitsKobo2 = 0;
      let totalCreditsKobo2 = 0;
      for (const r of entryTotalsRes.rows) {
        if (r.direction === "DEBIT" /* DEBIT */) totalDebitsKobo2 = Number(r.total);
        else if (r.direction === "CREDIT" /* CREDIT */) totalCreditsKobo2 = Number(r.total);
      }
      for (const r of accountTypeRes.rows) {
        const t = r.account_type;
        if (t in totalsByTypeKobo) totalsByTypeKobo[t] = Number(r.total);
      }
      const discrepancyKobo2 = totalDebitsKobo2 - totalCreditsKobo2;
      const accountingEquationDeltaKobo2 = totalsByTypeKobo["ASSET" /* ASSET */] + totalsByTypeKobo["EXPENSE" /* EXPENSE */] - (totalsByTypeKobo["LIABILITY" /* LIABILITY */] + totalsByTypeKobo["REVENUE" /* REVENUE */]);
      return {
        currency: "NGN",
        generatedAt: now,
        isBalanced: discrepancyKobo2 === 0 && accountingEquationDeltaKobo2 === 0,
        totalDebitsKobo: totalDebitsKobo2,
        totalCreditsKobo: totalCreditsKobo2,
        discrepancyKobo: discrepancyKobo2,
        totalsByTypeKobo,
        accountingEquationDeltaKobo: accountingEquationDeltaKobo2,
        totalPostedTransactions: Number(txCountRes.rows[0]?.count || 0),
        totalCustomerWallets: Number(custStatsRes.rows[0]?.count || 0),
        totalCustomerLiabilityKobo: Number(custStatsRes.rows[0]?.total || 0),
        systemAccounts: sysRes.rows.map(mapAccountRow)
      };
    }
    let totalDebitsKobo = 0;
    let totalCreditsKobo = 0;
    for (const e of this.memEntries) {
      if (e.direction === "DEBIT" /* DEBIT */) totalDebitsKobo += e.amountKobo;
      else totalCreditsKobo += e.amountKobo;
    }
    let totalCustomerWallets = 0;
    let totalCustomerLiabilityKobo = 0;
    const systemAccounts = [];
    for (const acct of this.memAccounts.values()) {
      totalsByTypeKobo[acct.accountType] += acct.balanceKobo;
      if (acct.isSystem) {
        systemAccounts.push({ ...acct });
      } else {
        totalCustomerWallets += 1;
        totalCustomerLiabilityKobo += acct.balanceKobo;
      }
    }
    systemAccounts.sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));
    const discrepancyKobo = totalDebitsKobo - totalCreditsKobo;
    const accountingEquationDeltaKobo = totalsByTypeKobo["ASSET" /* ASSET */] + totalsByTypeKobo["EXPENSE" /* EXPENSE */] - (totalsByTypeKobo["LIABILITY" /* LIABILITY */] + totalsByTypeKobo["REVENUE" /* REVENUE */]);
    return {
      currency: "NGN",
      generatedAt: now,
      isBalanced: discrepancyKobo === 0 && accountingEquationDeltaKobo === 0,
      totalDebitsKobo,
      totalCreditsKobo,
      discrepancyKobo,
      totalsByTypeKobo,
      accountingEquationDeltaKobo,
      totalPostedTransactions: this.memTransactions.size,
      totalCustomerWallets,
      totalCustomerLiabilityKobo,
      systemAccounts
    };
  }
  async listAllAccounts(params = {}) {
    await this.ensureSystemAccounts();
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 50), 200);
    if (isDatabaseConfigured()) {
      const conditions = [];
      const values = [];
      if (params.onlyCustomer) {
        conditions.push("a.is_system = FALSE");
      }
      if (params.q && params.q.trim()) {
        values.push(`%${params.q.trim()}%`);
        const idx = values.length;
        conditions.push(
          `(a.account_number ILIKE $${idx} OR a.label ILIKE $${idx} OR COALESCE(u.email, '') ILIKE $${idx} OR a.id ILIKE $${idx})`
        );
      }
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      values.push(safeLimit);
      const res = await query(
        `SELECT a.*, u.email AS owner_email, k.current_tier
           FROM ledger_accounts a
           LEFT JOIN users u ON u.id = a.user_id
           LEFT JOIN kyc_profiles k ON k.user_id = a.user_id
           ${whereSql}
          ORDER BY a.is_system DESC, a.created_at DESC
          LIMIT $${values.length}`,
        values
      );
      return res.rows.map((r) => ({
        ...mapAccountRow(r),
        ownerEmail: r.owner_email,
        kycTier: r.current_tier ?? null
      }));
    }
    const result = [];
    for (const acct of this.memAccounts.values()) {
      if (params.onlyCustomer && acct.isSystem) continue;
      const user = acct.userId ? await userStore.findById(acct.userId) : void 0;
      const kyc = acct.userId ? await kycStore.getOrCreateProfile(acct.userId) : void 0;
      if (params.q && params.q.trim()) {
        const needle = params.q.trim().toLowerCase();
        const hay = `${acct.accountNumber} ${acct.label} ${user?.email || ""} ${acct.id}`.toLowerCase();
        if (!hay.includes(needle)) continue;
      }
      result.push({
        ...acct,
        ownerEmail: user?.email || null,
        kycTier: kyc?.currentTier || null
      });
    }
    result.sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return result.slice(0, safeLimit);
  }
  async listAllTransactions(params = {}) {
    await this.ensureSystemAccounts();
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 40), 150);
    if (isDatabaseConfigured()) {
      const conditions = [];
      const values = [];
      if (params.type && params.type !== "ALL") {
        values.push(params.type);
        conditions.push(`t.transaction_type = $${values.length}`);
      }
      if (params.accountId && params.accountId.trim()) {
        values.push(params.accountId.trim());
        conditions.push(
          `EXISTS (SELECT 1 FROM ledger_entries le WHERE le.transaction_id = t.id AND le.account_id = $${values.length})`
        );
      }
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      values.push(safeLimit);
      const txRes = await query(
        `SELECT t.* FROM ledger_transactions t
           ${whereSql}
          ORDER BY t.posted_at DESC
          LIMIT $${values.length}`,
        values
      );
      if (txRes.rows.length === 0) return [];
      const txIds = txRes.rows.map((r) => r.id);
      const entriesRes = await query(
        `SELECT e.*, a.account_number, a.label AS account_label
           FROM ledger_entries e
           JOIN ledger_accounts a ON a.id = e.account_id
          WHERE e.transaction_id = ANY($1::text[])
          ORDER BY e.entry_index ASC`,
        [txIds]
      );
      const byTx = /* @__PURE__ */ new Map();
      for (const row of entriesRes.rows) {
        const list2 = byTx.get(row.transaction_id) || [];
        list2.push(mapEntryRow(row));
        byTx.set(row.transaction_id, list2);
      }
      return txRes.rows.map((row) => {
        const mapped = mapTransactionRow(row);
        return { ...mapped, entries: byTx.get(mapped.id) || [] };
      });
    }
    const list = Array.from(this.memTransactions.values()).filter((tx) => {
      if (params.type && params.type !== "ALL" && tx.transactionType !== params.type) return false;
      if (params.accountId && params.accountId.trim()) {
        const hasAcct = this.memEntries.some(
          (e) => e.transactionId === tx.id && e.accountId === params.accountId.trim()
        );
        if (!hasAcct) return false;
      }
      return true;
    }).sort((a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime()).slice(0, safeLimit);
    return list.map((tx) => ({
      ...tx,
      entries: this.memEntries.filter((e) => e.transactionId === tx.id).sort((a, b) => a.entryIndex - b.entryIndex)
    }));
  }
  resetForTests() {
    this.memAccounts.clear();
    this.memTransactions.clear();
    this.memEntries = [];
    this.memBeneficiaries.clear();
  }
};
var ledgerStore = new LedgerStoreService();

// server/services/customerNotificationStore.ts
function toIso6(value) {
  return value instanceof Date ? value.toISOString() : String(value);
}
function toIsoOrNull(value) {
  if (!value) return null;
  return toIso6(value);
}
function sanitizeActionUrl(url) {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!/^\/app(\/[a-z0-9-]+)*(\?[a-zA-Z0-9_=&-]+)?$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}
function formatNairaFromKobo(kobo) {
  const naira = kobo / 100;
  return `\u20A6${naira.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}
function mapNotificationRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category,
    severity: row.severity,
    title: row.title,
    message: row.message,
    actionUrl: row.action_url,
    reference: row.reference,
    metadata: row.metadata || {},
    isRead: Boolean(row.is_read),
    readAt: toIsoOrNull(row.read_at),
    emailStatus: row.email_status,
    createdAt: toIso6(row.created_at)
  };
}
function defaultPreferences(userId) {
  return {
    userId,
    emailWalletAlerts: true,
    emailLoanAlerts: true,
    emailBillReceipts: true,
    emailInvestmentAlerts: true,
    emailKycSecurityAlerts: true,
    inAppEnabled: true,
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function mapPreferenceRow(row) {
  return {
    userId: row.user_id,
    emailWalletAlerts: Boolean(row.email_wallet_alerts),
    emailLoanAlerts: Boolean(row.email_loan_alerts),
    emailBillReceipts: Boolean(row.email_bill_receipts),
    emailInvestmentAlerts: Boolean(row.email_investment_alerts),
    emailKycSecurityAlerts: Boolean(row.email_kyc_security_alerts),
    inAppEnabled: Boolean(row.in_app_enabled),
    updatedAt: toIso6(row.updated_at)
  };
}
var CustomerNotificationStoreService = class {
  constructor() {
    this.memNotifications = /* @__PURE__ */ new Map();
    this.memPreferences = /* @__PURE__ */ new Map();
  }
  async getPreferences(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM customer_notification_preferences WHERE user_id = $1 LIMIT 1",
        [userId]
      );
      if (res.rows[0]) {
        return mapPreferenceRow(res.rows[0]);
      }
      const defaults = defaultPreferences(userId);
      await query(
        `INSERT INTO customer_notification_preferences
           (user_id, email_wallet_alerts, email_loan_alerts, email_bill_receipts, email_investment_alerts, email_kyc_security_alerts, in_app_enabled, updated_at)
         VALUES ($1, TRUE, TRUE, TRUE, TRUE, TRUE, TRUE, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [userId, defaults.updatedAt]
      );
      return defaults;
    }
    let existing = this.memPreferences.get(userId);
    if (!existing) {
      existing = defaultPreferences(userId);
      this.memPreferences.set(userId, existing);
    }
    return { ...existing };
  }
  async updatePreferences(userId, patch) {
    const current = await this.getPreferences(userId);
    const updated = {
      userId,
      emailWalletAlerts: typeof patch.emailWalletAlerts === "boolean" ? patch.emailWalletAlerts : current.emailWalletAlerts,
      emailLoanAlerts: typeof patch.emailLoanAlerts === "boolean" ? patch.emailLoanAlerts : current.emailLoanAlerts,
      emailBillReceipts: typeof patch.emailBillReceipts === "boolean" ? patch.emailBillReceipts : current.emailBillReceipts,
      emailInvestmentAlerts: typeof patch.emailInvestmentAlerts === "boolean" ? patch.emailInvestmentAlerts : current.emailInvestmentAlerts,
      emailKycSecurityAlerts: typeof patch.emailKycSecurityAlerts === "boolean" ? patch.emailKycSecurityAlerts : current.emailKycSecurityAlerts,
      inAppEnabled: typeof patch.inAppEnabled === "boolean" ? patch.inAppEnabled : current.inAppEnabled,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO customer_notification_preferences
           (user_id, email_wallet_alerts, email_loan_alerts, email_bill_receipts, email_investment_alerts, email_kyc_security_alerts, in_app_enabled, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET
           email_wallet_alerts = EXCLUDED.email_wallet_alerts,
           email_loan_alerts = EXCLUDED.email_loan_alerts,
           email_bill_receipts = EXCLUDED.email_bill_receipts,
           email_investment_alerts = EXCLUDED.email_investment_alerts,
           email_kyc_security_alerts = EXCLUDED.email_kyc_security_alerts,
           in_app_enabled = EXCLUDED.in_app_enabled,
           updated_at = EXCLUDED.updated_at`,
        [
          updated.userId,
          updated.emailWalletAlerts,
          updated.emailLoanAlerts,
          updated.emailBillReceipts,
          updated.emailInvestmentAlerts,
          updated.emailKycSecurityAlerts,
          updated.inAppEnabled,
          updated.updatedAt
        ]
      );
      return updated;
    }
    this.memPreferences.set(userId, updated);
    return { ...updated };
  }
  shouldSendEmailForCategory(category, prefs) {
    switch (category) {
      case "WALLET" /* WALLET */:
      case "SAVINGS" /* SAVINGS */:
        return prefs.emailWalletAlerts;
      case "LOANS" /* LOANS */:
        return prefs.emailLoanAlerts;
      case "BILLS" /* BILLS */:
        return prefs.emailBillReceipts;
      case "INVESTMENTS" /* INVESTMENTS */:
        return prefs.emailInvestmentAlerts;
      case "KYC" /* KYC */:
      case "SECURITY" /* SECURITY */:
        return prefs.emailKycSecurityAlerts;
      default:
        return true;
    }
  }
  /**
   * Persists an in-app notification and optionally dispatches a transactional email receipt/alert.
   * Never throws to financial callers so core ledger transactions are never disrupted.
   */
  async dispatch(input) {
    try {
      const prefs = await this.getPreferences(input.userId);
      const safeActionUrl = sanitizeActionUrl(input.actionUrl);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      let emailStatus = null;
      if (input.email && this.shouldSendEmailForCategory(input.category, prefs)) {
        const user = await userStore.findById(input.userId);
        if (user && user.email) {
          if (input.email.kind === "receipt") {
            let availableBalanceKobo = input.email.availableBalanceKobo;
            if (typeof availableBalanceKobo !== "number" || !Number.isFinite(availableBalanceKobo)) {
              const wallet = await ledgerStore.findCustomerWallet(input.userId);
              if (wallet) {
                availableBalanceKobo = Math.max(0, wallet.balanceKobo - wallet.holdKobo);
              }
            }
            const availableBalanceFormatted = typeof availableBalanceKobo === "number" && Number.isFinite(availableBalanceKobo) ? formatNairaFromKobo(Math.max(0, availableBalanceKobo)) : void 0;
            emailStatus = await notifyTransactionReceipt({
              email: user.email,
              firstName: user.firstName,
              heading: input.title,
              summary: input.message,
              reference: input.reference || "N/A",
              amountFormatted: formatNairaFromKobo(input.email.amountKobo),
              availableBalanceFormatted,
              directionLabel: input.email.directionLabel,
              counterparty: input.email.counterparty,
              token: input.email.token,
              occurredAt: now,
              actionPath: safeActionUrl || "/app/statements",
              idempotencyKey: input.email.idempotencyKey
            });
          } else {
            const availableBalanceFormatted = typeof input.email.availableBalanceKobo === "number" && Number.isFinite(input.email.availableBalanceKobo) ? formatNairaFromKobo(Math.max(0, input.email.availableBalanceKobo)) : void 0;
            emailStatus = await notifyAccountAlert({
              email: user.email,
              firstName: user.firstName,
              heading: input.title,
              summary: input.message,
              reference: input.reference,
              statusLabel: input.email.statusLabel,
              availableBalanceFormatted,
              occurredAt: now,
              actionPath: safeActionUrl || "/app",
              idempotencyKey: input.email.idempotencyKey
            });
          }
        }
      }
      const mustDeliverInApp = prefs.inAppEnabled || input.category === "SECURITY" /* SECURITY */ || input.category === "KYC" /* KYC */;
      if (!mustDeliverInApp) {
        return null;
      }
      const record = {
        id: CryptoService.generateId("ntf", 10),
        userId: input.userId,
        category: input.category,
        severity: input.severity || "INFO" /* INFO */,
        title: input.title.trim().slice(0, 140),
        message: input.message.trim().slice(0, 500),
        actionUrl: safeActionUrl,
        reference: input.reference ? input.reference.trim().slice(0, 100) : null,
        metadata: input.metadata || {},
        isRead: false,
        readAt: null,
        emailStatus,
        createdAt: now
      };
      if (isDatabaseConfigured()) {
        await query(
          `INSERT INTO customer_notifications
             (id, user_id, category, severity, title, message, action_url, reference, metadata, is_read, read_at, email_status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, FALSE, NULL, $10, $11)`,
          [
            record.id,
            record.userId,
            record.category,
            record.severity,
            record.title,
            record.message,
            record.actionUrl,
            record.reference,
            JSON.stringify(record.metadata),
            record.emailStatus,
            record.createdAt
          ]
        );
        return record;
      }
      this.memNotifications.set(record.id, record);
      return { ...record };
    } catch (err) {
      console.error(
        "[NOTIFICATION_STORE] dispatch failed:",
        err instanceof Error ? err.message : "unknown_error"
      );
      return null;
    }
  }
  async listForUser(userId, opts = {}) {
    const safeLimit = Math.min(Math.max(1, Number(opts.limit) || 30), 100);
    const preferences = await this.getPreferences(userId);
    if (isDatabaseConfigured()) {
      const where = ["user_id = $1"];
      const values = [userId];
      if (opts.unreadOnly) {
        where.push("is_read = FALSE");
      }
      if (opts.category) {
        values.push(opts.category);
        where.push(`category = $${values.length}`);
      }
      values.push(safeLimit);
      const [rowsRes, countRes] = await Promise.all([
        query(
          `SELECT * FROM customer_notifications
            WHERE ${where.join(" AND ")}
            ORDER BY created_at DESC
            LIMIT $${values.length}`,
          values
        ),
        query(
          "SELECT COUNT(*) AS cnt FROM customer_notifications WHERE user_id = $1 AND is_read = FALSE",
          [userId]
        )
      ]);
      return {
        notifications: rowsRes.rows.map(mapNotificationRow),
        unreadCount: Number(countRes.rows[0]?.cnt || 0),
        preferences
      };
    }
    const allUser = Array.from(this.memNotifications.values()).filter((n) => n.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const unreadCount = allUser.filter((n) => !n.isRead).length;
    const filtered = allUser.filter((n) => {
      if (opts.unreadOnly && n.isRead) return false;
      if (opts.category && n.category !== opts.category) return false;
      return true;
    }).slice(0, safeLimit).map((n) => ({ ...n }));
    return { notifications: filtered, unreadCount, preferences };
  }
  async markRead(userId, notificationId) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE customer_notifications
            SET is_read = TRUE,
                read_at = COALESCE(read_at, $3)
          WHERE id = $1 AND user_id = $2
          RETURNING *`,
        [notificationId, userId, now]
      );
      return res.rows[0] ? mapNotificationRow(res.rows[0]) : null;
    }
    const existing = this.memNotifications.get(notificationId);
    if (!existing || existing.userId !== userId) return null;
    existing.isRead = true;
    existing.readAt = existing.readAt || now;
    return { ...existing };
  }
  async markAllRead(userId) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE customer_notifications
            SET is_read = TRUE,
                read_at = $2
          WHERE user_id = $1 AND is_read = FALSE`,
        [userId, now]
      );
      return res.rowCount || 0;
    }
    let updated = 0;
    for (const item of this.memNotifications.values()) {
      if (item.userId === userId && !item.isRead) {
        item.isRead = true;
        item.readAt = now;
        updated += 1;
      }
    }
    return updated;
  }
  resetForTests() {
    if (process.env.NODE_ENV === "production") return;
    this.memNotifications.clear();
    this.memPreferences.clear();
  }
};
var customerNotificationStore = new CustomerNotificationStoreService();

// server/routes/webauthn.ts
var webauthnRouter = (0, import_express6.Router)();
var DEFAULT_RP_NAME = "Beyond Financials";
function setPrivateNoStore(res) {
  res.setHeader("Cache-Control", "no-store, private");
}
function resolveWebAuthnContext(req) {
  const rpName = (process.env.WEBAUTHN_RP_NAME || DEFAULT_RP_NAME).trim() || DEFAULT_RP_NAME;
  const envOrigin = (process.env.WEBAUTHN_ORIGIN || "").trim();
  const envRpId = (process.env.WEBAUTHN_RP_ID || "").trim();
  const envTopOrigins = (process.env.WEBAUTHN_TOP_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (envOrigin) {
    try {
      const parsed = new URL(envOrigin);
      return {
        rpName,
        rpID: envRpId || parsed.hostname,
        expectedOrigin: parsed.origin,
        ...envTopOrigins.length > 0 ? { expectedTopOrigin: envTopOrigins } : {}
      };
    } catch {
    }
  }
  const isProxyTrusted3 = (() => {
    if (Boolean(process.env.VERCEL)) return true;
    try {
      return Boolean(req.app?.get?.("trust proxy"));
    } catch {
      return false;
    }
  })();
  const VALID_HOST_PATTERN2 = /^(?:\[[0-9a-f:]+\]|[a-z0-9.-]+)(?::\d{1,5})?$/i;
  const extractValidHost = (candidate) => {
    if (!candidate) return "";
    const first = candidate.split(",")[0].trim().toLowerCase();
    return first && VALID_HOST_PATTERN2.test(first) ? first : "";
  };
  const trustedForwardedHost = isProxyTrusted3 ? extractValidHost(req.get("x-forwarded-host")) : "";
  const directHost = extractValidHost(req.get("host"));
  const cleanHost = trustedForwardedHost || directHost || "localhost:3000";
  const hostnameOnly = cleanHost.startsWith("[") ? cleanHost.slice(0, cleanHost.indexOf("]") + 1) : cleanHost.split(":")[0];
  const isLocalHost = hostnameOnly === "localhost" || hostnameOnly === "127.0.0.1" || hostnameOnly === "[::1]";
  const rawForwardedProto = isProxyTrusted3 ? req.get("x-forwarded-proto") : void 0;
  const rawProto = (rawForwardedProto || (req.secure ? "https" : req.protocol) || (isLocalHost ? "http" : "https")).split(",")[0].trim().toLowerCase();
  const protocol = isLocalHost && rawProto === "http" ? "http" : "https";
  const expectedOrigin = `${protocol}://${cleanHost}`;
  const rpID = envRpId || hostnameOnly.replace(/^\[|\]$/g, "");
  return {
    rpName,
    rpID,
    expectedOrigin,
    ...envTopOrigins.length > 0 ? { expectedTopOrigin: envTopOrigins } : {}
  };
}
function inferDefaultDeviceName(userAgent, attachment) {
  const ua = (userAgent || "").toLowerCase();
  if (ua.includes("iphone")) return "iPhone Face ID / Touch ID";
  if (ua.includes("ipad")) return "iPad Biometric Passkey";
  if (ua.includes("macintosh") || ua.includes("mac os")) return "Mac Touch ID Passkey";
  if (ua.includes("android")) return "Android Biometric Passkey";
  if (ua.includes("windows")) return "Windows Hello Passkey";
  if (ua.includes("linux")) return "Linux Platform Passkey";
  return attachment === "platform" ? "Device Biometric Passkey" : "Security Key / Passkey";
}
function sanitizeDeviceName(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (cleaned.length < 2) return fallback;
  return cleaned.slice(0, 80);
}
webauthnRouter.get(
  "/credentials",
  requireAuth,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
      }
      const credentials = await webauthnStore.listUserCredentials(req.user.id);
      res.json({
        success: true,
        data: {
          credentials: credentials.map(toPublicWebAuthnCredential),
          maxCredentials: MAX_CREDENTIALS_PER_USER
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
webauthnRouter.post(
  "/register/options",
  requireAuth,
  webauthnRegisterRateLimiter,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
      }
      const existing = await webauthnStore.listUserCredentials(req.user.id);
      if (existing.length >= MAX_CREDENTIALS_PER_USER) {
        throw new AppError(
          `You can register up to ${MAX_CREDENTIALS_PER_USER} biometric passkeys per account. Please remove an unused device first.`,
          400,
          "WEBAUTHN_CREDENTIAL_LIMIT_REACHED"
        );
      }
      const rawAttachment = typeof req.body?.attachment === "string" ? req.body.attachment.trim().toLowerCase() : "platform";
      const attachment = rawAttachment === "any" ? "any" : "platform";
      const ctx = resolveWebAuthnContext(req);
      const options = await (0, import_server.generateRegistrationOptions)({
        rpName: ctx.rpName,
        rpID: ctx.rpID,
        userID: new Uint8Array(Buffer.from(req.user.id, "utf8")),
        userName: req.user.email,
        userDisplayName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        attestationType: "none",
        timeout: 6e4,
        excludeCredentials: existing.map((cred) => ({
          id: cred.credentialId,
          transports: cred.transports
        })),
        authenticatorSelection: {
          ...attachment === "platform" ? { authenticatorAttachment: "platform" } : {},
          residentKey: "preferred",
          userVerification: "required"
        }
      });
      const challengeRecord = await webauthnStore.createChallenge({
        userId: req.user.id,
        purpose: "REGISTRATION",
        challenge: options.challenge,
        rpId: ctx.rpID,
        expectedOrigin: ctx.expectedOrigin
      });
      res.json({
        success: true,
        data: {
          challengeId: challengeRecord.id,
          options
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
webauthnRouter.post(
  "/register/verify",
  requireAuth,
  webauthnRegisterRateLimiter,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
      }
      const challengeId = typeof req.body?.challengeId === "string" ? req.body.challengeId.trim() : "";
      const response = req.body?.response;
      if (!challengeId || !response || typeof response !== "object" || typeof response.id !== "string") {
        throw new AppError(
          "A valid WebAuthn registration response and challengeId are required.",
          400,
          "WEBAUTHN_INVALID_PAYLOAD"
        );
      }
      const challengeRecord = await webauthnStore.consumeChallenge(
        challengeId,
        "REGISTRATION",
        req.user.id
      );
      if (!challengeRecord) {
        throw new AppError(
          "Biometric registration challenge expired or already used. Please try again.",
          400,
          "WEBAUTHN_CHALLENGE_EXPIRED"
        );
      }
      const ctx = resolveWebAuthnContext(req);
      let verification;
      try {
        verification = await (0, import_server.verifyRegistrationResponse)({
          response,
          expectedChallenge: challengeRecord.challenge,
          expectedOrigin: challengeRecord.expectedOrigin,
          expectedRPID: challengeRecord.rpId,
          requireUserVerification: true,
          ...ctx.expectedTopOrigin ? { expectedTopOrigin: ctx.expectedTopOrigin } : {}
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Cryptographic attestation check failed.";
        throw new AppError(
          `Biometric registration verification failed: ${msg}`,
          400,
          "WEBAUTHN_REGISTRATION_FAILED"
        );
      }
      if (!verification.verified || !verification.registrationInfo) {
        throw new AppError(
          "Biometric registration could not be verified.",
          400,
          "WEBAUTHN_REGISTRATION_FAILED"
        );
      }
      const {
        credential,
        credentialDeviceType,
        credentialBackedUp,
        aaguid
      } = verification.registrationInfo;
      const existing = await webauthnStore.findByCredentialId(credential.id);
      if (existing) {
        throw new AppError(
          "This biometric credential is already registered.",
          409,
          "WEBAUTHN_CREDENTIAL_EXISTS"
        );
      }
      const attachment = typeof response.authenticatorAttachment === "string" ? response.authenticatorAttachment : "platform";
      const userAgent = req.headers["user-agent"];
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
        aaguid
      });
      await userStore.recordSecurityEvent(
        "WEBAUTHN_CREDENTIAL_REGISTERED",
        req.user.id,
        req.user.id,
        clientIp,
        userAgent,
        {
          credentialRecordId: saved.id,
          deviceName: saved.deviceName,
          deviceType: saved.credentialDeviceType,
          backedUp: saved.credentialBackedUp
        }
      );
      await customerNotificationStore.dispatch({
        userId: req.user.id,
        category: "SECURITY" /* SECURITY */,
        severity: "INFO" /* INFO */,
        title: "Biometric Passkey Registered",
        message: `"${saved.deviceName}" was added for biometric sign-in on your Beyond Financials account.`,
        actionUrl: "/app/security"
      });
      res.status(201).json({
        success: true,
        message: `Biometric passkey "${saved.deviceName}" registered successfully.`,
        data: {
          credential: toPublicWebAuthnCredential(saved)
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
webauthnRouter.patch(
  "/credentials/:credentialRecordId",
  requireAuth,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
      }
      const rawName = typeof req.body?.deviceName === "string" ? req.body.deviceName.replace(/\s+/g, " ").trim() : "";
      if (rawName.length < 2 || rawName.length > 80) {
        throw new AppError("Device name must be between 2 and 80 characters.", 400, "INVALID_DEVICE_NAME");
      }
      const updated = await webauthnStore.renameCredential(
        req.user.id,
        req.params.credentialRecordId,
        rawName
      );
      if (!updated) {
        throw new AppError("Biometric passkey not found.", 404, "WEBAUTHN_CREDENTIAL_NOT_FOUND");
      }
      res.json({
        success: true,
        message: "Biometric passkey renamed.",
        data: { credential: toPublicWebAuthnCredential(updated) },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
webauthnRouter.delete(
  "/credentials/:credentialRecordId",
  requireAuth,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      if (!req.user) {
        throw new AppError("Unauthorized", 401, "UNAUTHORIZED");
      }
      const removed = await webauthnStore.deleteCredential(
        req.user.id,
        req.params.credentialRecordId
      );
      if (!removed) {
        throw new AppError("Biometric passkey not found.", 404, "WEBAUTHN_CREDENTIAL_NOT_FOUND");
      }
      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers["user-agent"];
      await userStore.recordSecurityEvent(
        "WEBAUTHN_CREDENTIAL_REVOKED",
        req.user.id,
        req.user.id,
        clientIp,
        userAgent,
        {
          credentialRecordId: removed.id,
          deviceName: removed.deviceName
        }
      );
      await customerNotificationStore.dispatch({
        userId: req.user.id,
        category: "SECURITY" /* SECURITY */,
        severity: "WARNING" /* WARNING */,
        title: "Biometric Passkey Removed",
        message: `"${removed.deviceName}" was removed from biometric sign-in on your account.`,
        actionUrl: "/app/security"
      });
      res.json({
        success: true,
        message: `Biometric passkey "${removed.deviceName}" removed.`,
        data: { removedId: removed.id },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
webauthnRouter.post(
  "/login/options",
  loginRateLimiter,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim() : "";
      let scopedUserId = null;
      let allowCredentials;
      if (rawEmail && CryptoService.isValidEmail(rawEmail)) {
        const normalizedEmail = CryptoService.normalizeEmail(rawEmail);
        const user = await userStore.findByEmail(normalizedEmail);
        if (user) {
          const creds = await webauthnStore.listUserCredentials(user.id);
          if (creds.length > 0) {
            scopedUserId = user.id;
            allowCredentials = creds.map((cred) => ({
              id: cred.credentialId,
              transports: cred.transports
            }));
          }
        }
      }
      const ctx = resolveWebAuthnContext(req);
      const options = await (0, import_server.generateAuthenticationOptions)({
        rpID: ctx.rpID,
        timeout: 6e4,
        userVerification: "required",
        ...allowCredentials ? { allowCredentials } : {}
      });
      const challengeRecord = await webauthnStore.createChallenge({
        userId: scopedUserId,
        purpose: "AUTHENTICATION",
        challenge: options.challenge,
        rpId: ctx.rpID,
        expectedOrigin: ctx.expectedOrigin
      });
      res.json({
        success: true,
        data: {
          challengeId: challengeRecord.id,
          options
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
webauthnRouter.post(
  "/login/verify",
  loginRateLimiter,
  async (req, res, next) => {
    try {
      setPrivateNoStore(res);
      const challengeId = typeof req.body?.challengeId === "string" ? req.body.challengeId.trim() : "";
      const response = req.body?.response;
      if (!challengeId || !response || typeof response !== "object" || typeof response.id !== "string") {
        throw new AppError(
          "A valid WebAuthn authentication assertion and challengeId are required.",
          400,
          "WEBAUTHN_INVALID_PAYLOAD"
        );
      }
      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers["user-agent"];
      const challengeRecord = await webauthnStore.consumeChallenge(challengeId, "AUTHENTICATION");
      if (!challengeRecord) {
        await userStore.recordSecurityEvent(
          "WEBAUTHN_LOGIN_FAILURE",
          null,
          null,
          clientIp,
          userAgent,
          { reason: "Challenge expired or already consumed" }
        );
        throw new AppError(
          "Biometric sign-in challenge expired. Please try again.",
          401,
          "WEBAUTHN_CHALLENGE_EXPIRED"
        );
      }
      const credentialRecord = await webauthnStore.findByCredentialId(response.id);
      if (!credentialRecord) {
        await userStore.recordSecurityEvent(
          "WEBAUTHN_LOGIN_FAILURE",
          null,
          null,
          clientIp,
          userAgent,
          { reason: "Unknown credential ID" }
        );
        throw new AppError(
          "Biometric credential not recognized. Sign in with your password and register this device in Security settings.",
          401,
          "WEBAUTHN_CREDENTIAL_UNKNOWN"
        );
      }
      if (challengeRecord.userId && challengeRecord.userId !== credentialRecord.userId) {
        await userStore.recordSecurityEvent(
          "WEBAUTHN_LOGIN_FAILURE",
          null,
          credentialRecord.userId,
          clientIp,
          userAgent,
          { reason: "Credential user mismatch against scoped challenge" }
        );
        throw new AppError("Biometric authentication failed.", 401, "WEBAUTHN_AUTH_FAILED");
      }
      const user = await userStore.findById(credentialRecord.userId);
      if (!user) {
        throw new AppError("Biometric authentication failed.", 401, "WEBAUTHN_AUTH_FAILED");
      }
      if (user.status === "SUSPENDED" /* SUSPENDED */) {
        throw new AppError(
          "Your account has been suspended. Please contact Beyond Financials compliance support.",
          403,
          "ACCOUNT_SUSPENDED"
        );
      }
      if (user.status === "DEACTIVATED" /* DEACTIVATED */) {
        throw new AppError("This account has been deactivated.", 403, "ACCOUNT_DEACTIVATED");
      }
      if (user.status === "PENDING_VERIFICATION" /* PENDING_VERIFICATION */) {
        throw new AppError(
          "Please verify your account before signing in.",
          403,
          "ACCOUNT_PENDING_VERIFICATION"
        );
      }
      const lockStatus = await userStore.isAccountLocked(user);
      if (lockStatus.isLocked) {
        throw new AppError(
          `Account temporarily locked due to multiple failed login attempts. Please try again in ${lockStatus.remainingMinutes || 15} minutes.`,
          423,
          "ACCOUNT_LOCKED"
        );
      }
      const ctx = resolveWebAuthnContext(req);
      let verification;
      try {
        verification = await (0, import_server.verifyAuthenticationResponse)({
          response,
          expectedChallenge: challengeRecord.challenge,
          expectedOrigin: challengeRecord.expectedOrigin,
          expectedRPID: challengeRecord.rpId,
          requireUserVerification: true,
          ...ctx.expectedTopOrigin ? { expectedTopOrigin: ctx.expectedTopOrigin } : {},
          credential: {
            id: credentialRecord.credentialId,
            publicKey: new Uint8Array(Buffer.from(credentialRecord.publicKeyBase64Url, "base64url")),
            counter: credentialRecord.counter,
            transports: credentialRecord.transports
          }
        });
      } catch (err) {
        await userStore.recordFailedLogin(user, clientIp, userAgent);
        await userStore.recordSecurityEvent(
          "WEBAUTHN_LOGIN_FAILURE",
          user.id,
          user.id,
          clientIp,
          userAgent,
          {
            credentialRecordId: credentialRecord.id,
            reason: err instanceof Error ? err.message : "Signature verification failed"
          }
        );
        throw new AppError(
          "Biometric verification failed. Please try again or sign in with your password.",
          401,
          "WEBAUTHN_AUTH_FAILED"
        );
      }
      if (!verification.verified) {
        await userStore.recordFailedLogin(user, clientIp, userAgent);
        throw new AppError("Biometric authentication failed.", 401, "WEBAUTHN_AUTH_FAILED");
      }
      await webauthnStore.recordCredentialUsage(
        credentialRecord.id,
        verification.authenticationInfo.newCounter,
        verification.authenticationInfo.credentialBackedUp
      );
      await userStore.recordSuccessfulLogin(user, clientIp, userAgent);
      await userStore.recordSecurityEvent(
        "WEBAUTHN_LOGIN_SUCCESS",
        user.id,
        user.id,
        clientIp,
        userAgent,
        {
          credentialRecordId: credentialRecord.id,
          deviceName: credentialRecord.deviceName,
          userVerified: verification.authenticationInfo.userVerified
        }
      );
      const isBrowser = isBrowserAuthRequest(req);
      const authTransport = isBrowser ? "cookie" : "bearer";
      const previousCookieToken = extractSessionCookie(req);
      const { session, rawToken } = await userStore.createSession(user.id, clientIp, userAgent, {
        authTransport,
        revokePreviousRawToken: previousCookieToken
      });
      const publicProfile = userStore.toPublicProfile(user);
      if (isBrowser) {
        setSessionCookie(req, res, rawToken, session.expiresAt);
      }
      res.json({
        success: true,
        message: "Biometric sign-in successful.",
        data: {
          user: publicProfile,
          session: isBrowser ? {
            sessionId: session.id,
            expiresAt: session.expiresAt,
            absoluteExpiresAt: session.absoluteExpiresAt,
            createdAt: session.createdAt,
            authTransport: "cookie"
          } : {
            sessionId: rawToken,
            publicSessionId: session.id,
            expiresAt: session.expiresAt,
            absoluteExpiresAt: session.absoluteExpiresAt,
            createdAt: session.createdAt,
            authTransport: "bearer"
          },
          ...isBrowser ? { csrfToken: session.csrfToken } : {},
          authenticationMethod: "webauthn",
          deviceName: credentialRecord.deviceName
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/kyc.ts
var import_express7 = require("express");
var kycRouter = (0, import_express7.Router)();
var VALID_GENDERS = /* @__PURE__ */ new Set(["FEMALE", "MALE", "OTHER", "PREFER_NOT_TO_SAY"]);
var kycActionRateLimiter = createDistributedRateLimiter({
  scope: "kyc:action",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 25,
  windowMsEnvVar: "RATE_LIMIT_KYC_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_KYC_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "KYC_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many KYC verification requests. Please wait a few minutes before trying again."
});
function validateDateOfBirth(raw) {
  if (typeof raw !== "string") {
    throw new AppError("Date of birth is required (YYYY-MM-DD).", 400, "INVALID_DOB");
  }
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    throw new AppError("Date of birth must be in YYYY-MM-DD format.", 400, "INVALID_DOB");
  }
  const [yearStr, monthStr, dayStr] = trimmed.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(parsed.getTime()) || parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    throw new AppError("Date of birth is not a valid calendar date.", 400, "INVALID_DOB");
  }
  const today = /* @__PURE__ */ new Date();
  let age = today.getUTCFullYear() - year;
  const monthDiff = today.getUTCMonth() + 1 - month;
  if (monthDiff < 0 || monthDiff === 0 && today.getUTCDate() < day) {
    age -= 1;
  }
  if (age < 18) {
    throw new AppError(
      "You must be at least 18 years old to complete Beyond Financials KYC verification.",
      400,
      "UNDERAGE_APPLICANT"
    );
  }
  if (age > 120) {
    throw new AppError("Please enter a valid date of birth.", 400, "INVALID_DOB");
  }
  return trimmed;
}
function requireTrimmedString(value, fieldLabel, minLen, maxLen) {
  if (typeof value !== "string") {
    throw new AppError(`${fieldLabel} is required.`, 400, "VALIDATION_ERROR");
  }
  const trimmed = value.trim();
  if (trimmed.length < minLen || trimmed.length > maxLen) {
    throw new AppError(
      `${fieldLabel} must be between ${minLen} and ${maxLen} characters.`,
      400,
      "VALIDATION_ERROR"
    );
  }
  return trimmed;
}
kycRouter.use(requireAuth);
kycRouter.get(
  "/status",
  requirePermission("KYC_READ_OWN" /* KYC_READ_OWN */),
  async (req, res, next) => {
    try {
      const dossier = await kycStore.getCustomerDossier(req.user.id);
      return res.json({
        success: true,
        data: dossier,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
kycRouter.put(
  "/tier-1",
  requirePermission("KYC_SUBMIT" /* KYC_SUBMIT */),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const dateOfBirth = validateDateOfBirth(body.dateOfBirth);
      const rawGender = typeof body.gender === "string" ? body.gender.trim().toUpperCase() : "";
      if (!VALID_GENDERS.has(rawGender)) {
        throw new AppError(
          "Gender must be one of FEMALE, MALE, OTHER, or PREFER_NOT_TO_SAY.",
          400,
          "INVALID_GENDER"
        );
      }
      const nationality = typeof body.nationality === "string" && body.nationality.trim() ? body.nationality.trim().toUpperCase() : "NG";
      if (!/^[A-Z]{2}$/.test(nationality)) {
        throw new AppError("Nationality must be a 2-letter ISO country code (e.g. NG).", 400, "INVALID_NATIONALITY");
      }
      const residentialAddress = requireTrimmedString(body.residentialAddress, "Residential address", 5, 200);
      const city = requireTrimmedString(body.city, "City", 2, 80);
      const state = requireTrimmedString(body.state, "State", 2, 80);
      const occupation = requireTrimmedString(body.occupation, "Occupation", 2, 100);
      const sourceOfFunds = requireTrimmedString(body.sourceOfFunds, "Source of funds", 2, 100);
      let postalCode;
      if (body.postalCode !== void 0 && body.postalCode !== null && String(body.postalCode).trim() !== "") {
        postalCode = requireTrimmedString(String(body.postalCode), "Postal code", 2, 20);
      }
      const dossier = await kycStore.updateTier1Profile(
        req.user.id,
        {
          dateOfBirth,
          gender: rawGender,
          nationality,
          residentialAddress,
          city,
          state,
          postalCode,
          occupation,
          sourceOfFunds
        },
        req.ip,
        req.headers["user-agent"]
      );
      return res.json({
        success: true,
        message: "Tier 1 personal and residency profile saved.",
        data: dossier,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
kycRouter.post(
  "/identity",
  requirePermission("KYC_SUBMIT" /* KYC_SUBMIT */),
  kycActionRateLimiter,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const type = typeof body.type === "string" ? body.type.trim().toUpperCase() : "";
      if (type !== "BVN" && type !== "NIN") {
        throw new AppError("Identity verification type must be BVN or NIN.", 400, "INVALID_IDENTITY_TYPE");
      }
      if (body.consentAccepted !== true) {
        throw new AppError(
          "You must accept identity verification consent before submitting your BVN or NIN.",
          400,
          "CONSENT_REQUIRED"
        );
      }
      if (typeof body.identityNumber !== "string") {
        throw new AppError(`${type} must be an 11-digit number.`, 400, "INVALID_IDENTITY_NUMBER");
      }
      const cleaned = body.identityNumber.replace(/\D/g, "");
      if (!/^\d{11}$/.test(cleaned)) {
        throw new AppError(`${type} must be exactly 11 numeric digits.`, 400, "INVALID_IDENTITY_NUMBER");
      }
      try {
        const result = await kycStore.submitIdentityNumber(req.user.id, {
          type,
          identityNumber: cleaned
        });
        return res.status(result.verification.status === "FAILED" ? 422 : 200).json({
          success: result.verification.status !== "FAILED",
          message: result.verification.status === "FAILED" ? result.verification.failureReason || `${type} verification could not be completed.` : result.verification.status === "VERIFIED" ? `${type} verified successfully.` : `${type} encrypted and queued for compliance verification.`,
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to process identity number.";
        if (msg.includes("already associated")) {
          throw new AppError(msg, 409, "IDENTITY_ALREADY_IN_USE");
        }
        throw new AppError(msg, 400, "IDENTITY_SUBMISSION_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
kycRouter.post(
  "/documents",
  requirePermission("KYC_SUBMIT" /* KYC_SUBMIT */),
  kycActionRateLimiter,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const documentType = typeof body.documentType === "string" ? body.documentType.trim().toUpperCase() : "";
      if (!VALID_KYC_DOCUMENT_TYPES.includes(documentType)) {
        throw new AppError(
          `Unsupported document type. Allowed: ${VALID_KYC_DOCUMENT_TYPES.join(", ")}`,
          400,
          "INVALID_DOCUMENT_TYPE"
        );
      }
      if (typeof body.fileName !== "string" || !body.fileName.trim()) {
        throw new AppError("File name is required.", 400, "INVALID_FILE_NAME");
      }
      if (typeof body.mimeType !== "string" || !body.mimeType.trim()) {
        throw new AppError("MIME type is required.", 400, "INVALID_MIME_TYPE");
      }
      if (typeof body.base64Data !== "string" || !body.base64Data.trim()) {
        throw new AppError("Document file data is required.", 400, "INVALID_DOCUMENT_DATA");
      }
      try {
        const result = await kycStore.uploadDocument(req.user.id, {
          documentType,
          fileName: body.fileName,
          mimeType: body.mimeType,
          base64Data: body.base64Data
        });
        return res.status(201).json({
          success: true,
          message: "Document encrypted and uploaded for KYC review.",
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to upload KYC document.";
        throw new AppError(msg, 400, "DOCUMENT_UPLOAD_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
kycRouter.get(
  "/documents/:documentId",
  requirePermission("KYC_READ_OWN" /* KYC_READ_OWN */),
  async (req, res, next) => {
    try {
      const { documentId } = req.params;
      if (!documentId || documentId.length > 64) {
        throw new AppError("Invalid document identifier.", 400, "INVALID_DOCUMENT_ID");
      }
      const file = await kycStore.getDocumentForDownload(documentId, {
        ownerUserId: req.user.id,
        isComplianceReviewer: false,
        actor: req.user.id
      });
      if (!file) {
        throw new AppError("KYC document not found.", 404, "DOCUMENT_NOT_FOUND");
      }
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store, private");
      return res.send(file.buffer);
    } catch (error) {
      next(error);
    }
  }
);
kycRouter.post(
  "/submit",
  requirePermission("KYC_SUBMIT" /* KYC_SUBMIT */),
  async (req, res, next) => {
    try {
      const targetTier = typeof req.body?.targetTier === "string" ? req.body.targetTier.trim().toUpperCase() : "";
      if (targetTier !== "TIER_2" /* TIER_2 */ && targetTier !== "TIER_3" /* TIER_3 */) {
        throw new AppError(
          "Target tier for compliance submission must be TIER_2 or TIER_3.",
          400,
          "INVALID_TARGET_TIER"
        );
      }
      try {
        const dossier = await kycStore.submitForComplianceReview(req.user.id, targetTier);
        return res.json({
          success: true,
          message: `Your ${targetTier.replace("_", " ")} KYC dossier has been queued for compliance review.`,
          data: dossier,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to submit KYC dossier.";
        throw new AppError(msg, 400, "KYC_SUBMISSION_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/adminKyc.ts
var import_express8 = require("express");
var adminKycRouter = (0, import_express8.Router)();
var VALID_KYC_STATUSES = new Set(Object.values(KycStatus));
var VALID_KYC_TIERS = new Set(Object.values(KycTier));
adminKycRouter.post(
  "/auth/verify",
  adminAuthVerifyRateLimiter,
  async (req, res, next) => {
    try {
      const policy = getAdminBreakGlassPolicySummary();
      const rbacCompliance = await resolveComplianceRbacSessionDetailed(req, res);
      if (rbacCompliance.status === "authorized") {
        return res.json({
          success: true,
          message: "Compliance reviewer session authenticated via RBAC.",
          data: {
            authenticated: true,
            role: rbacCompliance.role,
            environment: process.env.NODE_ENV || "development",
            breakGlassAvailable: policy.breakGlassAvailable
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const { adminKey } = req.body || {};
      const headerKey = req.headers["x-admin-key"];
      const token = typeof adminKey === "string" ? adminKey.trim() : typeof headerKey === "string" ? headerKey.trim() : "";
      if (rbacCompliance.status === "forbidden" && !token) {
        await recordAdminAccessDenied(
          req,
          rbacCompliance.userId,
          rbacCompliance.roles,
          "KYC_REVIEW" /* KYC_REVIEW */
        );
        return res.status(403).json({
          success: false,
          message: "Access forbidden: requires KYC_REVIEW permission.",
          error: { code: "INSUFFICIENT_PERMISSIONS" },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const bg = await authorizeAdminApiKeyBreakGlass(req, "general", {
        providedKey: token,
        action: "kyc:auth:verify"
      });
      if (bg.status === "unconfigured") {
        return res.status(503).json({
          success: false,
          message: "Compliance access is not configured.",
          data: { authenticated: false, breakGlassAvailable: false },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status === "forbidden") {
        return res.status(403).json({
          success: false,
          message: bg.message,
          error: { code: bg.code },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status !== "authorized") {
        return res.status(401).json({
          success: false,
          message: "Invalid credentials for Beyond Financials KYC compliance review.",
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      return res.json({
        success: true,
        message: "Compliance session authenticated.",
        data: {
          authenticated: true,
          role: "COMPLIANCE_ADMIN",
          environment: process.env.NODE_ENV || "development",
          breakGlassAvailable: policy.breakGlassAvailable
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminKycRouter.get(
  "/queue",
  kycReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "ALL";
      const rawTier = typeof req.query.tier === "string" ? req.query.tier.trim().toUpperCase() : "ALL";
      const q = typeof req.query.q === "string" ? req.query.q.trim() : void 0;
      const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : void 0;
      const status = rawStatus === "ALL" ? "ALL" : VALID_KYC_STATUSES.has(rawStatus) ? rawStatus : void 0;
      if (!status) {
        throw new AppError("Invalid KYC status filter.", 400, "INVALID_STATUS_FILTER");
      }
      const tier = rawTier === "ALL" ? "ALL" : VALID_KYC_TIERS.has(rawTier) ? rawTier : void 0;
      if (!tier) {
        throw new AppError("Invalid KYC tier filter.", 400, "INVALID_TIER_FILTER");
      }
      const queue = await kycStore.listReviewQueue({ status, tier, q, limit });
      return res.json({
        success: true,
        data: queue,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminKycRouter.get(
  "/:userId",
  kycReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const { userId } = req.params;
      const dossier = await kycStore.getComplianceDossier(userId);
      if (!dossier) {
        throw new AppError("Customer KYC dossier not found.", 404, "KYC_DOSSIER_NOT_FOUND");
      }
      return res.json({
        success: true,
        data: dossier,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminKycRouter.get(
  "/:userId/documents/:documentId",
  kycDocumentDecryptAuthMiddleware,
  adminKycDocumentDownloadRateLimiter,
  async (req, res, next) => {
    try {
      const { userId, documentId } = req.params;
      const file = await kycStore.getDocumentForDownload(documentId, {
        expectedUserId: userId,
        isComplianceReviewer: true,
        actor: req.adminActor || "COMPLIANCE"
      });
      if (!file) {
        throw new AppError("KYC document not found for this customer.", 404, "DOCUMENT_NOT_FOUND");
      }
      res.setHeader("Content-Type", file.mimeType);
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store, private");
      return res.send(file.buffer);
    } catch (error) {
      next(error);
    }
  }
);
adminKycRouter.post(
  "/:userId/review",
  complianceAuthMiddleware,
  adminKycReviewRateLimiter,
  async (req, res, next) => {
    try {
      const { userId } = req.params;
      const body = req.body || {};
      const decision = typeof body.decision === "string" ? body.decision.trim().toUpperCase() : "";
      if (!VALID_REVIEW_DECISIONS.includes(decision)) {
        throw new AppError(
          `Invalid review decision. Allowed: ${VALID_REVIEW_DECISIONS.join(", ")}`,
          400,
          "INVALID_REVIEW_DECISION"
        );
      }
      const reason = typeof body.reason === "string" ? body.reason.trim() : void 0;
      const notes = typeof body.notes === "string" ? body.notes.trim() : void 0;
      if (reason && reason.length > 500) {
        throw new AppError("Reason cannot exceed 500 characters.", 400, "VALIDATION_ERROR");
      }
      if (notes && notes.length > 1e3) {
        throw new AppError("Reviewer notes cannot exceed 1000 characters.", 400, "VALIDATION_ERROR");
      }
      try {
        const updated = await kycStore.reviewSubmission(
          userId,
          {
            decision,
            reason,
            notes
          },
          req.adminActor || "COMPLIANCE"
        );
        const isApproved = decision.startsWith("APPROVE_");
        const severity = isApproved ? "SUCCESS" /* SUCCESS */ : decision === "REQUEST_RESUBMISSION" ? "WARNING" /* WARNING */ : "ALERT" /* ALERT */;
        const heading = isApproved ? `KYC Upgraded to ${updated.profile.currentTier.replace("_", " ")}` : decision === "REQUEST_RESUBMISSION" ? "KYC Document Resubmission Needed" : "KYC Compliance Update";
        await customerNotificationStore.dispatch({
          userId,
          category: "KYC" /* KYC */,
          severity,
          title: heading,
          message: isApproved ? `Your identity verification has been approved. Your account is now on ${updated.profile.currentTier.replace("_", " ")} limits.` : reason ? `Compliance review update: ${reason}` : "Our compliance desk reviewed your KYC submission. Open Identity & KYC to view details.",
          actionUrl: "/app/kyc",
          reference: updated.profile.currentTier,
          email: {
            kind: "alert",
            statusLabel: decision.replace(/_/g, " "),
            idempotencyKey: `kyc-review:${userId}:${updated.profile.updatedAt}`
          }
        });
        return res.json({
          success: true,
          message: `Compliance review decision (${decision}) recorded.`,
          data: updated,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to apply compliance review.";
        if (msg.includes("not found")) {
          throw new AppError(msg, 404, "KYC_DOSSIER_NOT_FOUND");
        }
        throw new AppError(msg, 400, "KYC_REVIEW_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/wallet.ts
var import_express9 = require("express");
var walletRouter = (0, import_express9.Router)();
function walletRateLimiter(bucket, maxProd) {
  return createDistributedRateLimiter({
    scope: `wallet:${bucket}`,
    windowMs: 15 * 60 * 1e3,
    maxRequests: maxProd,
    windowMsEnvVar: "RATE_LIMIT_WALLET_WINDOW_MS",
    maxRequestsEnvVar: bucket === "lookup" ? "RATE_LIMIT_WALLET_LOOKUP_MAX" : "RATE_LIMIT_WALLET_TRANSFER_MAX",
    keyGenerator: buildUserOrHashedIpSubject,
    errorCode: "WALLET_RATE_LIMITED",
    failureMode: "fail-closed",
    message: "Too many wallet requests. Please wait a few minutes before retrying."
  });
}
var walletProvisionRateLimiter = createDistributedRateLimiter({
  scope: "wallet:provision",
  windowMs: 60 * 60 * 1e3,
  maxRequests: 10,
  windowMsEnvVar: "RATE_LIMIT_WALLET_PROVISION_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_WALLET_PROVISION_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "WALLET_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many wallet activation requests. Please wait before trying again."
});
function parseAmountToKobo(body, fieldName = "amount") {
  if (body.amountKobo !== void 0 && body.amountKobo !== null) {
    const raw = Number(body.amountKobo);
    if (!Number.isSafeInteger(raw) || raw <= 0) {
      throw new AppError(`${fieldName}Kobo must be a positive whole kobo integer.`, 400, "INVALID_AMOUNT");
    }
    return raw;
  }
  if (body.amountNgn !== void 0 && body.amountNgn !== null) {
    const str = String(body.amountNgn).trim();
    if (!/^\d+(\.\d{1,2})?$/.test(str)) {
      throw new AppError(
        `${fieldName}Ngn must be a positive number with up to 2 decimal places.`,
        400,
        "INVALID_AMOUNT"
      );
    }
    const [nairaPart, koboPart = ""] = str.split(".");
    const kobo = Number(nairaPart) * 100 + Number(koboPart.padEnd(2, "0"));
    if (!Number.isSafeInteger(kobo) || kobo <= 0) {
      throw new AppError("Amount must be greater than \u20A60.00.", 400, "INVALID_AMOUNT");
    }
    return kobo;
  }
  throw new AppError("Transfer amount is required.", 400, "INVALID_AMOUNT");
}
function readIdempotencyKey(req) {
  const headerKey = req.headers["idempotency-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === "string" && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return void 0;
}
walletRouter.use(requireAuth);
walletRouter.get(
  "/overview",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const overview = await ledgerStore.getWalletOverview(req.user.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
walletRouter.post(
  "/provision",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  walletProvisionRateLimiter,
  async (req, res, next) => {
    try {
      try {
        const wallet = await ledgerStore.provisionCustomerWallet(req.user.id);
        const overview = await ledgerStore.getWalletOverview(req.user.id);
        await customerNotificationStore.dispatch({
          userId: req.user.id,
          category: "WALLET" /* WALLET */,
          severity: "SUCCESS" /* SUCCESS */,
          title: "NGN Wallet Activated",
          message: `Your Beyond Financials NGN wallet (${wallet.accountNumber}) is active and ready for ledger transfers and monthly statements.`,
          actionUrl: "/app/wallet",
          reference: wallet.accountNumber
        });
        return res.status(201).json({
          success: true,
          message: "Your Beyond Financials NGN wallet is now active.",
          data: { wallet, overview },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to activate wallet.";
        if (msg.includes("Tier 1 KYC")) {
          throw new AppError(msg, 403, "KYC_TIER_REQUIRED");
        }
        throw new AppError(msg, 400, "WALLET_PROVISION_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
walletRouter.get(
  "/lookup/:accountNumber",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  walletRateLimiter("lookup", 30),
  async (req, res, next) => {
    try {
      const cleaned = String(req.params.accountNumber || "").replace(/\D/g, "");
      if (!/^\d{10}$/.test(cleaned)) {
        throw new AppError("Account number must be exactly 10 digits.", 400, "INVALID_ACCOUNT_NUMBER");
      }
      const account = await ledgerStore.findAccountByNumber(cleaned);
      if (!account || account.isSystem || !account.userId) {
        throw new AppError("No Beyond Financials wallet found for that account number.", 404, "ACCOUNT_NOT_FOUND");
      }
      if (account.userId === req.user.id) {
        throw new AppError("You cannot look up your own account as a transfer recipient.", 400, "SELF_TRANSFER_DISALLOWED");
      }
      const recipientUser = await userStore.findById(account.userId);
      const accountName = recipientUser ? `${recipientUser.firstName} ${recipientUser.lastName}` : account.label;
      return res.json({
        success: true,
        data: {
          accountNumber: account.accountNumber,
          accountName,
          bankName: "Beyond Financials",
          active: account.status === "ACTIVE"
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
walletRouter.post(
  "/transfer",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  walletRateLimiter("transfer", 20),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const recipientAccountNumber = typeof body.recipientAccountNumber === "string" ? body.recipientAccountNumber.replace(/\D/g, "") : "";
      if (!/^\d{10}$/.test(recipientAccountNumber)) {
        throw new AppError(
          "Recipient account number must be a valid 10-digit Beyond Financials account number.",
          400,
          "INVALID_ACCOUNT_NUMBER"
        );
      }
      const amountKobo = parseAmountToKobo(body, "amount");
      const narration = typeof body.narration === "string" && body.narration.trim() ? body.narration.trim().slice(0, 140) : "Beyond Financials Transfer";
      const idempotencyKey = readIdempotencyKey(req);
      const saveBeneficiary = Boolean(body.saveBeneficiary);
      const beneficiaryNickname = typeof body.beneficiaryNickname === "string" ? body.beneficiaryNickname.trim() : void 0;
      try {
        const result = await ledgerStore.transferP2P(req.user.id, {
          recipientAccountNumber,
          amountKobo,
          narration,
          idempotencyKey,
          saveBeneficiary,
          beneficiaryNickname
        });
        const overview = await ledgerStore.getWalletOverview(req.user.id);
        if (!result.idempotentReplay) {
          const formatted = formatNairaFromKobo(amountKobo);
          await customerNotificationStore.dispatch({
            userId: req.user.id,
            category: "WALLET" /* WALLET */,
            severity: "SUCCESS" /* SUCCESS */,
            title: "Transfer Sent",
            message: `You sent ${formatted} to ${result.recipientAccountName} (${result.recipientAccountNumber}).`,
            actionUrl: "/app/statements",
            reference: result.transaction.reference,
            email: {
              kind: "receipt",
              amountKobo,
              availableBalanceKobo: overview.availableBalanceKobo,
              directionLabel: "Wallet Debit (P2P Transfer)",
              counterparty: `${result.recipientAccountName} (${result.recipientAccountNumber})`,
              idempotencyKey: `p2p-debit:${result.transaction.id}`
            }
          });
          const recipientAccount = await ledgerStore.findAccountByNumber(result.recipientAccountNumber);
          if (recipientAccount?.userId) {
            const senderName = `${req.user.firstName} ${req.user.lastName}`;
            await customerNotificationStore.dispatch({
              userId: recipientAccount.userId,
              category: "WALLET" /* WALLET */,
              severity: "SUCCESS" /* SUCCESS */,
              title: "Transfer Received",
              message: `You received ${formatted} from ${senderName}. Narration: ${narration}.`,
              actionUrl: "/app/wallet",
              reference: result.transaction.reference,
              email: {
                kind: "receipt",
                amountKobo,
                availableBalanceKobo: Math.max(0, recipientAccount.balanceKobo - recipientAccount.holdKobo),
                directionLabel: "Wallet Credit (P2P Transfer)",
                counterparty: senderName,
                idempotencyKey: `p2p-credit:${result.transaction.id}`
              }
            });
          }
        }
        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay ? "Transfer already processed for this idempotency key." : `Transfer to ${result.recipientAccountName} posted successfully.`,
          data: {
            transaction: result.transaction,
            idempotentReplay: result.idempotentReplay,
            recipient: {
              accountNumber: result.recipientAccountNumber,
              accountName: result.recipientAccountName
            },
            overview
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to complete transfer.";
        if (msg.includes("Insufficient available balance")) {
          throw new AppError(msg, 422, "INSUFFICIENT_FUNDS");
        }
        if (msg.includes("exceeds your") || msg.includes("maximum balance limit")) {
          throw new AppError(msg, 422, "KYC_LIMIT_EXCEEDED");
        }
        if (msg.includes("not found")) {
          throw new AppError(msg, 404, "ACCOUNT_NOT_FOUND");
        }
        if (msg.includes("frozen") || msg.includes("restricted")) {
          throw new AppError(msg, 403, "ACCOUNT_RESTRICTED");
        }
        throw new AppError(msg, 400, "TRANSFER_FAILED");
      }
    } catch (error) {
      next(error);
    }
  }
);
walletRouter.get(
  "/transactions",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 30;
      const rawDir = typeof req.query.direction === "string" ? req.query.direction.trim().toUpperCase() : "ALL";
      const direction = rawDir === "DEBIT" /* DEBIT */ || rawDir === "CREDIT" /* CREDIT */ ? rawDir : "ALL";
      const entries = await ledgerStore.listCustomerStatement(req.user.id, { limit, direction });
      return res.json({
        success: true,
        data: { entries },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
walletRouter.get(
  "/beneficiaries",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const beneficiaries = await ledgerStore.listBeneficiaries(req.user.id);
      return res.json({
        success: true,
        data: { beneficiaries },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
walletRouter.delete(
  "/beneficiaries/:id",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  async (req, res, next) => {
    try {
      const deleted = await ledgerStore.deleteBeneficiary(req.user.id, req.params.id);
      if (!deleted) {
        throw new AppError("Beneficiary not found.", 404, "BENEFICIARY_NOT_FOUND");
      }
      return res.json({
        success: true,
        message: "Saved beneficiary removed.",
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/adminLedger.ts
var import_express10 = require("express");

// server/services/payoutStore.ts
var import_crypto6 = __toESM(require("crypto"), 1);

// server/types/savingsPayments.ts
var NIGERIAN_BANKS = [
  { code: "044", name: "Access Bank" },
  { code: "058", name: "Guaranty Trust Bank (GTBank)" },
  { code: "011", name: "First Bank of Nigeria" },
  { code: "057", name: "Zenith Bank" },
  { code: "033", name: "United Bank for Africa (UBA)" },
  { code: "214", name: "First City Monument Bank (FCMB)" },
  { code: "070", name: "Fidelity Bank" },
  { code: "232", name: "Sterling Bank" },
  { code: "221", name: "Stanbic IBTC Bank" },
  { code: "035", name: "Wema Bank" },
  { code: "101", name: "Providus Bank" },
  { code: "090267", name: "Kuda Microfinance Bank" },
  { code: "999992", name: "OPay Digital Services" },
  { code: "999991", name: "PalmPay" }
];
var EXTERNAL_PAYOUT_FEE_KOBO = 2500;
var LOCKED_VAULT_EARLY_BREAK_BPS = 200;

// server/services/payoutStore.ts
function toIso7(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapPayoutRow(row) {
  const ownerName = row.owner_first_name || row.owner_last_name ? `${row.owner_first_name || ""} ${row.owner_last_name || ""}`.trim() : void 0;
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    walletAccountId: row.wallet_account_id,
    walletAccountNumber: row.wallet_account_number,
    ownerName,
    ownerEmail: row.owner_email || void 0,
    bankCode: row.bank_code,
    bankName: row.bank_name,
    destinationAccountNumber: row.destination_account_number,
    destinationAccountName: row.destination_account_name,
    currency: "NGN",
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    narration: row.narration,
    status: row.status,
    holdTransactionId: row.hold_transaction_id,
    settlementTransactionId: row.settlement_transaction_id,
    externalReference: row.external_reference,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso7(row.reviewed_at),
    rejectionReason: row.rejection_reason,
    idempotencyKey: row.idempotency_key,
    createdAt: toIso7(row.created_at),
    updatedAt: toIso7(row.updated_at)
  };
}
function mapWebhookRow(row) {
  return {
    id: row.id,
    provider: row.provider,
    providerEventId: row.provider_event_id,
    eventType: row.event_type,
    status: row.status,
    ledgerTransactionId: row.ledger_transaction_id,
    targetUserId: row.target_user_id,
    amountKobo: row.amount_kobo !== null && row.amount_kobo !== void 0 ? Number(row.amount_kobo) : null,
    errorMessage: row.error_message,
    receivedAt: toIso7(row.received_at),
    processedAt: toIso7(row.processed_at)
  };
}
function generatePayoutReference() {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const rand = import_crypto6.default.randomBytes(4).toString("hex").toUpperCase();
  return `BF-OUT-${stamp}-${rand}`;
}
var PayoutStoreService = class {
  constructor() {
    this.memPayouts = /* @__PURE__ */ new Map();
    this.memWebhooks = /* @__PURE__ */ new Map();
  }
  async findPayoutById(payoutId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email
           FROM payout_requests p
           LEFT JOIN users u ON u.id = p.user_id
          WHERE p.id = $1 LIMIT 1`,
        [payoutId]
      );
      return res.rows[0] ? mapPayoutRow(res.rows[0]) : null;
    }
    const found = this.memPayouts.get(payoutId);
    return found ? { ...found } : null;
  }
  async findPayoutByIdempotencyKey(key) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email
           FROM payout_requests p
           LEFT JOIN users u ON u.id = p.user_id
          WHERE p.idempotency_key = $1 LIMIT 1`,
        [key]
      );
      return res.rows[0] ? mapPayoutRow(res.rows[0]) : null;
    }
    const found = Array.from(this.memPayouts.values()).find((p) => p.idempotencyKey === key);
    return found ? { ...found } : null;
  }
  async listCustomerPayouts(userId, limit = 25) {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 25, 1), 100);
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM payout_requests WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapPayoutRow);
    }
    return Array.from(this.memPayouts.values()).filter((p) => p.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, safeLimit).map((p) => ({ ...p }));
  }
  async listAllPayouts(options) {
    const safeLimit = Math.min(Math.max(Math.trunc(options?.limit || 40), 1), 150);
    const status = options?.status || "ALL";
    if (isDatabaseConfigured()) {
      const params = [];
      let where = "";
      if (status !== "ALL") {
        params.push(status);
        where = `WHERE p.status = $${params.length}`;
      }
      params.push(safeLimit);
      const res = await query(
        `SELECT p.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.email AS owner_email
           FROM payout_requests p
           LEFT JOIN users u ON u.id = p.user_id
          ${where}
          ORDER BY CASE WHEN p.status = 'PENDING_REVIEW' THEN 0 ELSE 1 END, p.created_at DESC
          LIMIT $${params.length}`,
        params
      );
      return res.rows.map(mapPayoutRow);
    }
    const list = [];
    for (const p of this.memPayouts.values()) {
      if (status !== "ALL" && p.status !== status) continue;
      const user = await userStore.findById(p.userId);
      list.push({
        ...p,
        ownerName: user ? `${user.firstName} ${user.lastName}` : p.ownerName,
        ownerEmail: user?.email || p.ownerEmail
      });
    }
    return list.sort((a, b) => {
      if (a.status !== b.status) {
        if (a.status === "PENDING_REVIEW" /* PENDING_REVIEW */) return -1;
        if (b.status === "PENDING_REVIEW" /* PENDING_REVIEW */) return 1;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }).slice(0, safeLimit);
  }
  /**
   * Customer submits an External Bank Payout request.
   * Places principal in SYS_SUSPENSE_NGN and fee in SYS_FEE_INCOME_NGN immediately so funds cannot be double-spent.
   */
  async createPayoutRequest(userId, input) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Payout amount");
    const cleanNuban = input.destinationAccountNumber.replace(/\D/g, "");
    if (!/^\d{10}$/.test(cleanNuban)) {
      throw new Error("Destination bank account number must be a valid 10-digit NUBAN.");
    }
    const bank = NIGERIAN_BANKS.find((b) => b.code === input.bankCode.trim());
    if (!bank) {
      throw new Error("Selected Nigerian bank is not in the supported settlement directory.");
    }
    const cleanAcctName = input.destinationAccountName.trim().slice(0, 100);
    if (cleanAcctName.length < 3) {
      throw new Error("Destination account holder name is required (min 3 characters).");
    }
    const scopedIdempotency = input.idempotencyKey?.trim() ? `payout_req:${userId}:${input.idempotencyKey.trim()}` : void 0;
    if (scopedIdempotency) {
      const existing = await this.findPayoutByIdempotencyKey(scopedIdempotency);
      if (existing) {
        return { payout: existing, idempotentReplay: true };
      }
    }
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet) {
      throw new Error("Activate your NGN wallet before requesting an external bank payout.");
    }
    if (wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("Your wallet is currently restricted and cannot initiate payouts.");
    }
    const kyc = await kycStore.getOrCreateProfile(userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    if (kyc.currentTier === "TIER_0" /* TIER_0 */ || limits.singleTransactionLimitNgn <= 0) {
      throw new Error("Complete Tier 1 KYC verification before requesting external bank payouts.");
    }
    const feeKobo = EXTERNAL_PAYOUT_FEE_KOBO;
    const totalDebitKobo = amountKobo + feeKobo;
    if (amountKobo > limits.singleTransactionLimitNgn * 100) {
      throw new Error(
        `Payout exceeds your ${kyc.currentTier.replace("_", " ")} single-transaction limit of \u20A6${limits.singleTransactionLimitNgn.toLocaleString("en-NG")}.`
      );
    }
    const dailyLimitKobo = limits.dailyTransactionLimitNgn * 100;
    const usedTodayKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
    if (usedTodayKobo + totalDebitKobo > dailyLimitKobo) {
      const remainingNgn = Math.max(0, Math.floor((dailyLimitKobo - usedTodayKobo) / 100));
      throw new Error(
        `Payout (including \u20A6${(feeKobo / 100).toFixed(2)} settlement fee) exceeds your daily limit. Remaining today: \u20A6${remainingNgn.toLocaleString("en-NG")}.`
      );
    }
    const suspense = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN);
    const feeIncome = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);
    const cleanNarration = (input.narration?.trim() || `Bank payout to ${cleanAcctName} (${bank.name})`).slice(0, 180);
    const lines = [
      {
        accountId: wallet.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: totalDebitKobo,
        narration: `External payout hold -> ${cleanAcctName} (${bank.name} ${cleanNuban})`
      },
      {
        accountId: suspense.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo,
        narration: `Payout suspense hold for ${wallet.accountNumber} -> ${bank.name} ${cleanNuban}`
      }
    ];
    if (feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: feeKobo,
        narration: `External payout settlement fee (${wallet.accountNumber})`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "PAYOUT_HOLD" /* PAYOUT_HOLD */,
      amountKobo,
      feeKobo,
      narration: cleanNarration,
      initiatedBy: userId,
      idempotencyKey: scopedIdempotency,
      metadata: {
        bankCode: bank.code,
        bankName: bank.name,
        destinationAccountNumber: cleanNuban,
        destinationAccountName: cleanAcctName
      },
      lines
    });
    const payoutId = CryptoService.generateId("po", 10);
    const reference = generatePayoutReference();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const inserted = await query(
        `INSERT INTO payout_requests
           (id, reference, user_id, wallet_account_id, wallet_account_number, bank_code, bank_name,
            destination_account_number, destination_account_name, currency, amount_kobo, fee_kobo,
            narration, status, hold_transaction_id, settlement_transaction_id, external_reference,
            reviewed_by, reviewed_at, rejection_reason, idempotency_key, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'NGN', $10, $11, $12, 'PENDING_REVIEW', $13, NULL, NULL, NULL, NULL, NULL, $14, $15, $15)
         RETURNING *`,
        [
          payoutId,
          reference,
          userId,
          wallet.id,
          wallet.accountNumber,
          bank.code,
          bank.name,
          cleanNuban,
          cleanAcctName,
          amountKobo,
          feeKobo,
          cleanNarration,
          journal.transaction.id,
          scopedIdempotency || null,
          now
        ]
      );
      await leadStore.recordAudit({
        action: "PAYOUT_REQUEST_CREATED",
        actor: userId,
        targetId: payoutId,
        details: { reference, bankName: bank.name, amountKobo, feeKobo },
        level: "INFO"
      });
      return { payout: mapPayoutRow(inserted.rows[0]), journal, idempotentReplay: false };
    }
    const payout = {
      id: payoutId,
      reference,
      userId,
      walletAccountId: wallet.id,
      walletAccountNumber: wallet.accountNumber,
      bankCode: bank.code,
      bankName: bank.name,
      destinationAccountNumber: cleanNuban,
      destinationAccountName: cleanAcctName,
      currency: "NGN",
      amountKobo,
      feeKobo,
      narration: cleanNarration,
      status: "PENDING_REVIEW" /* PENDING_REVIEW */,
      holdTransactionId: journal.transaction.id,
      settlementTransactionId: null,
      externalReference: null,
      reviewedBy: null,
      reviewedAt: null,
      rejectionReason: null,
      idempotencyKey: scopedIdempotency || null,
      createdAt: now,
      updatedAt: now
    };
    this.memPayouts.set(payoutId, payout);
    await leadStore.recordAudit({
      action: "PAYOUT_REQUEST_CREATED",
      actor: userId,
      targetId: payoutId,
      details: { reference, bankName: bank.name, amountKobo, feeKobo },
      level: "INFO"
    });
    return { payout: { ...payout }, journal, idempotentReplay: false };
  }
  /**
   * Finance/Treasury Action: Approve & Settle a pending external payout.
   * Double-Entry: DEBIT SYS_SUSPENSE_NGN / CREDIT SYS_SETTLEMENT_POOL_NGN.
   */
  async settlePayoutRequest(payoutId, input, actor) {
    const cleanExtRef = input.externalReference.trim().slice(0, 120);
    if (cleanExtRef.length < 4) {
      throw new Error("An external bank or NIP settlement reference (min 4 characters) is required.");
    }
    const payout = await this.findPayoutById(payoutId);
    if (!payout) {
      throw new Error("Payout request not found.");
    }
    if (payout.status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
      throw new Error(`Payout request is already ${payout.status}.`);
    }
    const suspense = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN);
    const settlementPool = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN
    );
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "PAYOUT_SETTLEMENT" /* PAYOUT_SETTLEMENT */,
      amountKobo: payout.amountKobo,
      feeKobo: 0,
      narration: `External payout settled (${payout.reference} \xB7 Ref ${cleanExtRef})`,
      initiatedBy: actor,
      idempotencyKey: `payout_settle:${payout.id}`,
      metadata: {
        payoutId: payout.id,
        payoutReference: payout.reference,
        externalReference: cleanExtRef,
        bankName: payout.bankName,
        destinationAccountNumber: payout.destinationAccountNumber
      },
      lines: [
        {
          accountId: suspense.id,
          direction: "DEBIT" /* DEBIT */,
          amountKobo: payout.amountKobo,
          narration: `Release payout suspense (${payout.reference})`
        },
        {
          accountId: settlementPool.id,
          direction: "CREDIT" /* CREDIT */,
          amountKobo: payout.amountKobo,
          narration: `External bank settlement outflow (${payout.bankName} \xB7 ${cleanExtRef})`
        }
      ]
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let updated;
    if (isDatabaseConfigured()) {
      updated = await withTransaction(async (client) => {
        const lock = await client.query(
          "SELECT * FROM payout_requests WHERE id = $1 FOR UPDATE",
          [payoutId]
        );
        if (!lock.rows[0]) throw new Error("Payout request not found.");
        if (lock.rows[0].status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
          return mapPayoutRow(lock.rows[0]);
        }
        const res = await client.query(
          `UPDATE payout_requests
              SET status = 'SETTLED',
                  settlement_transaction_id = $2,
                  external_reference = $3,
                  reviewed_by = $4,
                  reviewed_at = $5,
                  updated_at = $5
            WHERE id = $1
            RETURNING *`,
          [payoutId, journal.transaction.id, cleanExtRef, actor, now]
        );
        return mapPayoutRow(res.rows[0]);
      });
    } else {
      const mem = this.memPayouts.get(payoutId);
      mem.status = "SETTLED" /* SETTLED */;
      mem.settlementTransactionId = journal.transaction.id;
      mem.externalReference = cleanExtRef;
      mem.reviewedBy = actor;
      mem.reviewedAt = now;
      mem.updatedAt = now;
      updated = { ...mem };
    }
    await leadStore.recordAudit({
      action: "PAYOUT_REQUEST_SETTLED",
      actor,
      targetId: payoutId,
      details: {
        reference: payout.reference,
        externalReference: cleanExtRef,
        settlementTransactionId: journal.transaction.id,
        amountKobo: payout.amountKobo
      },
      level: "INFO"
    });
    return { payout: updated, journal };
  }
  /**
   * Finance/Treasury Action: Reject a pending external payout and refund principal + fee back to customer wallet.
   */
  async rejectPayoutRequest(payoutId, input, actor) {
    const cleanReason = input.reason.trim().slice(0, 240);
    if (cleanReason.length < 5) {
      throw new Error("A rejection reason (min 5 characters) is required.");
    }
    const payout = await this.findPayoutById(payoutId);
    if (!payout) {
      throw new Error("Payout request not found.");
    }
    if (payout.status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
      throw new Error(`Payout request is already ${payout.status}.`);
    }
    const suspense = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SUSPENSE_NGN);
    const feeIncome = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);
    const totalRefundKobo = payout.amountKobo + payout.feeKobo;
    const lines = [
      {
        accountId: suspense.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: payout.amountKobo,
        narration: `Refund payout suspense (${payout.reference})`
      },
      {
        accountId: payout.walletAccountId,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: totalRefundKobo,
        narration: `Refund of rejected payout (${payout.reference}): ${cleanReason}`
      }
    ];
    if (payout.feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: payout.feeKobo,
        narration: `Refund external payout fee (${payout.reference})`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "PAYOUT_REFUND" /* PAYOUT_REFUND */,
      amountKobo: payout.amountKobo,
      feeKobo: payout.feeKobo,
      narration: `Payout refund (${payout.reference}): ${cleanReason}`,
      initiatedBy: actor,
      idempotencyKey: `payout_refund:${payout.id}`,
      allowFrozenAccounts: true,
      metadata: {
        payoutId: payout.id,
        payoutReference: payout.reference,
        reason: cleanReason
      },
      lines
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let updated;
    if (isDatabaseConfigured()) {
      updated = await withTransaction(async (client) => {
        const lock = await client.query(
          "SELECT * FROM payout_requests WHERE id = $1 FOR UPDATE",
          [payoutId]
        );
        if (!lock.rows[0]) throw new Error("Payout request not found.");
        if (lock.rows[0].status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
          return mapPayoutRow(lock.rows[0]);
        }
        const res = await client.query(
          `UPDATE payout_requests
              SET status = 'REJECTED',
                  settlement_transaction_id = $2,
                  rejection_reason = $3,
                  reviewed_by = $4,
                  reviewed_at = $5,
                  updated_at = $5
            WHERE id = $1
            RETURNING *`,
          [payoutId, journal.transaction.id, cleanReason, actor, now]
        );
        return mapPayoutRow(res.rows[0]);
      });
    } else {
      const mem = this.memPayouts.get(payoutId);
      mem.status = "REJECTED" /* REJECTED */;
      mem.settlementTransactionId = journal.transaction.id;
      mem.rejectionReason = cleanReason;
      mem.reviewedBy = actor;
      mem.reviewedAt = now;
      mem.updatedAt = now;
      updated = { ...mem };
    }
    await leadStore.recordAudit({
      action: "PAYOUT_REQUEST_REJECTED",
      actor,
      targetId: payoutId,
      details: {
        reference: payout.reference,
        reason: cleanReason,
        refundTransactionId: journal.transaction.id,
        refundedKobo: totalRefundKobo
      },
      level: "WARN"
    });
    return { payout: updated, journal };
  }
  /**
   * Processes a signature-verified incoming payment provider webhook with strict replay deduplication.
   */
  async processVerifiedFundingWebhook(input) {
    const cleanProvider = input.provider.trim().toLowerCase().slice(0, 40);
    const cleanEventId = input.providerEventId.trim().slice(0, 140);
    const cleanEventType = input.eventType.trim().slice(0, 80);
    const existing = await this.findWebhookEvent(cleanProvider, cleanEventId);
    if (existing) {
      return {
        event: existing,
        duplicate: true,
        creditedTransactionId: existing.ledgerTransactionId
      };
    }
    const supportedCreditEvents = /* @__PURE__ */ new Set(["charge.success", "dedicatedaccount.credit", "wallet.funding.settled"]);
    const eventRowId = CryptoService.generateId("wh", 10);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (!supportedCreditEvents.has(cleanEventType)) {
      const ignored = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: "IGNORED",
        ledgerTransactionId: null,
        targetUserId: null,
        amountKobo: input.amountKobo ?? null,
        errorMessage: null,
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: now
      });
      return { event: ignored, duplicate: false, creditedTransactionId: null };
    }
    let wallet = input.targetWalletAccountNumber ? await ledgerStore.findAccountByNumber(input.targetWalletAccountNumber) : null;
    if (!wallet && input.targetEmail) {
      const user = await userStore.findByEmail(input.targetEmail);
      if (user) {
        wallet = await ledgerStore.findCustomerWallet(user.id);
      }
    }
    if (!wallet || wallet.isSystem || !wallet.userId) {
      const failed = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: "FAILED",
        ledgerTransactionId: null,
        targetUserId: null,
        amountKobo: input.amountKobo ?? null,
        errorMessage: "Target customer NGN wallet not found.",
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: now
      });
      return { event: failed, duplicate: false, creditedTransactionId: null };
    }
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Webhook settlement amount");
    try {
      const posted = await ledgerStore.creditCustomerWalletFromSettlement(
        wallet.id,
        {
          amountKobo,
          narration: `Verified ${cleanProvider.toUpperCase()} funding (${input.externalReference || cleanEventId})`,
          idempotencyKey: `wh:${cleanProvider}:${cleanEventId}`,
          externalReference: input.externalReference || cleanEventId
        },
        `WEBHOOK:${cleanProvider.toUpperCase()}`
      );
      const processed = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: "PROCESSED",
        ledgerTransactionId: posted.transaction.id,
        targetUserId: wallet.userId,
        amountKobo,
        errorMessage: null,
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return {
        event: processed,
        duplicate: false,
        creditedTransactionId: posted.transaction.id
      };
    } catch (err) {
      const failed = await this.saveWebhookEvent({
        id: eventRowId,
        provider: cleanProvider,
        providerEventId: cleanEventId,
        eventType: cleanEventType,
        status: "FAILED",
        ledgerTransactionId: null,
        targetUserId: wallet.userId,
        amountKobo,
        errorMessage: err instanceof Error ? err.message : "Settlement posting failed.",
        payloadHash: input.rawBodyHash,
        receivedAt: now,
        processedAt: (/* @__PURE__ */ new Date()).toISOString()
      });
      return { event: failed, duplicate: false, creditedTransactionId: null };
    }
  }
  async listRecentWebhooks(limit = 20) {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 20, 1), 100);
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM payment_webhook_events ORDER BY received_at DESC LIMIT $1",
        [safeLimit]
      );
      return res.rows.map(mapWebhookRow);
    }
    return Array.from(this.memWebhooks.values()).sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()).slice(0, safeLimit);
  }
  async findWebhookEvent(provider, providerEventId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM payment_webhook_events
          WHERE provider = $1 AND provider_event_id = $2 LIMIT 1`,
        [provider, providerEventId]
      );
      return res.rows[0] ? mapWebhookRow(res.rows[0]) : null;
    }
    const key = `${provider}:${providerEventId}`;
    const found = this.memWebhooks.get(key);
    return found ? { ...found } : null;
  }
  async saveWebhookEvent(record) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `INSERT INTO payment_webhook_events
           (id, provider, provider_event_id, event_type, status, ledger_transaction_id,
            target_user_id, amount_kobo, error_message, payload_hash, received_at, processed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (provider, provider_event_id) DO UPDATE SET provider_event_id = EXCLUDED.provider_event_id
         RETURNING *`,
        [
          record.id,
          record.provider,
          record.providerEventId,
          record.eventType,
          record.status,
          record.ledgerTransactionId,
          record.targetUserId,
          record.amountKobo,
          record.errorMessage,
          record.payloadHash,
          record.receivedAt,
          record.processedAt
        ]
      );
      return mapWebhookRow(res.rows[0]);
    }
    const { payloadHash: _ignored, ...clean } = record;
    this.memWebhooks.set(`${clean.provider}:${clean.providerEventId}`, clean);
    return { ...clean };
  }
};
var payoutStore = new PayoutStoreService();

// server/services/savingsStore.ts
var MAX_ACTIVE_VAULTS_PER_USER = 10;
function toIso8(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapVaultRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category,
    vaultType: row.vault_type,
    status: row.status,
    currency: "NGN",
    balanceKobo: Number(row.balance_kobo),
    targetKobo: row.target_kobo !== null && row.target_kobo !== void 0 ? Number(row.target_kobo) : null,
    lockUntil: toIso8(row.lock_until),
    earlyBreakFeeBps: Number(row.early_break_fee_bps),
    createdAt: toIso8(row.created_at),
    updatedAt: toIso8(row.updated_at),
    closedAt: toIso8(row.closed_at)
  };
}
var SavingsStoreService = class {
  constructor() {
    this.memVaults = /* @__PURE__ */ new Map();
  }
  async listUserVaults(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM savings_vaults
          WHERE user_id = $1
          ORDER BY CASE WHEN status = 'ACTIVE' THEN 0 ELSE 1 END, created_at DESC`,
        [userId]
      );
      return res.rows.map(mapVaultRow);
    }
    return Array.from(this.memVaults.values()).filter((v) => v.userId === userId).sort((a, b) => {
      if (a.status !== b.status) return a.status === "ACTIVE" /* ACTIVE */ ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    }).map((v) => ({ ...v }));
  }
  async findVaultById(vaultId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM savings_vaults WHERE id = $1 LIMIT 1",
        [vaultId]
      );
      return res.rows[0] ? mapVaultRow(res.rows[0]) : null;
    }
    const found = this.memVaults.get(vaultId);
    return found ? { ...found } : null;
  }
  async getTotalSavingsCustodyKobo() {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT COALESCE(SUM(balance_kobo), 0)::text AS total FROM savings_vaults"
      );
      return Number(res.rows[0]?.total || 0);
    }
    let total = 0;
    for (const v of this.memVaults.values()) {
      total += v.balanceKobo;
    }
    return total;
  }
  async getSavingsOverview(userId) {
    const wallet = await ledgerStore.findCustomerWallet(userId);
    const vaults = await this.listUserVaults(userId);
    const activeVaults = vaults.filter((v) => v.status === "ACTIVE" /* ACTIVE */);
    const totalSavedKobo = activeVaults.reduce((sum, v) => sum + v.balanceKobo, 0);
    const recentTx = await ledgerStore.listAllTransactions({
      accountId: wallet?.id,
      limit: 30
    });
    const recentVaultActivity = recentTx.filter(
      (tx) => tx.transactionType === "SAVINGS_DEPOSIT" /* SAVINGS_DEPOSIT */ || tx.transactionType === "SAVINGS_WITHDRAWAL" /* SAVINGS_WITHDRAWAL */
    ).slice(0, 15).map((tx) => ({
      transactionId: tx.id,
      reference: tx.reference,
      transactionType: tx.transactionType,
      vaultId: typeof tx.metadata?.vaultId === "string" ? tx.metadata.vaultId : null,
      vaultName: typeof tx.metadata?.vaultName === "string" ? tx.metadata.vaultName : null,
      amountKobo: tx.amountKobo,
      feeKobo: tx.feeKobo,
      narration: tx.narration,
      postedAt: tx.postedAt
    }));
    return {
      eligible: Boolean(wallet),
      hasActiveWallet: Boolean(wallet && wallet.status === "ACTIVE" /* ACTIVE */),
      walletBalanceKobo: wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0,
      totalSavedKobo,
      activeVaultCount: activeVaults.length,
      vaults,
      recentVaultActivity
    };
  }
  async createVault(userId, input) {
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("Activate your NGN wallet before creating a Savings Vault.");
    }
    const cleanName = input.name.trim().slice(0, 80);
    if (cleanName.length < 2) {
      throw new Error("Vault name must be at least 2 characters.");
    }
    const cleanCategory = (input.category || "General").trim().slice(0, 40) || "General";
    if (input.vaultType !== "FLEXIBLE" /* FLEXIBLE */ && input.vaultType !== "LOCKED" /* LOCKED */) {
      throw new Error("Vault type must be FLEXIBLE or LOCKED.");
    }
    let targetKobo = null;
    if (input.targetKobo !== void 0 && input.targetKobo !== null) {
      targetKobo = assertPositiveIntegerKobo(input.targetKobo, "Savings target");
    }
    let lockUntilIso = null;
    let earlyBreakFeeBps = 0;
    if (input.vaultType === "LOCKED" /* LOCKED */) {
      if (!input.lockUntil) {
        throw new Error("Locked vaults require a future maturity date.");
      }
      const lockDate = new Date(input.lockUntil);
      if (Number.isNaN(lockDate.getTime())) {
        throw new Error("Invalid lock maturity date.");
      }
      const minLockMs = Date.now() + 7 * 24 * 60 * 60 * 1e3;
      const maxLockMs = Date.now() + 5 * 365 * 24 * 60 * 60 * 1e3;
      if (lockDate.getTime() < minLockMs) {
        throw new Error("Locked vault maturity date must be at least 7 days from today.");
      }
      if (lockDate.getTime() > maxLockMs) {
        throw new Error("Locked vault maturity date cannot exceed 5 years.");
      }
      lockUntilIso = lockDate.toISOString();
      earlyBreakFeeBps = LOCKED_VAULT_EARLY_BREAK_BPS;
    }
    const existing = await this.listUserVaults(userId);
    const activeCount = existing.filter((v) => v.status === "ACTIVE" /* ACTIVE */).length;
    if (activeCount >= MAX_ACTIVE_VAULTS_PER_USER) {
      throw new Error(`You can hold up to ${MAX_ACTIVE_VAULTS_PER_USER} active savings vaults at once.`);
    }
    const id = CryptoService.generateId("sv", 10);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `INSERT INTO savings_vaults
           (id, user_id, name, category, vault_type, status, currency, balance_kobo, target_kobo,
            lock_until, early_break_fee_bps, created_at, updated_at, closed_at)
         VALUES ($1, $2, $3, $4, $5, 'ACTIVE', 'NGN', 0, $6, $7, $8, $9, $9, NULL)
         RETURNING *`,
        [id, userId, cleanName, cleanCategory, input.vaultType, targetKobo, lockUntilIso, earlyBreakFeeBps, now]
      );
      await leadStore.recordAudit({
        action: "SAVINGS_VAULT_CREATED",
        actor: userId,
        targetId: id,
        details: { name: cleanName, vaultType: input.vaultType, targetKobo, lockUntil: lockUntilIso },
        level: "INFO"
      });
      return mapVaultRow(res.rows[0]);
    }
    const vault = {
      id,
      userId,
      name: cleanName,
      category: cleanCategory,
      vaultType: input.vaultType,
      status: "ACTIVE" /* ACTIVE */,
      currency: "NGN",
      balanceKobo: 0,
      targetKobo,
      lockUntil: lockUntilIso,
      earlyBreakFeeBps,
      createdAt: now,
      updatedAt: now,
      closedAt: null
    };
    this.memVaults.set(id, vault);
    await leadStore.recordAudit({
      action: "SAVINGS_VAULT_CREATED",
      actor: userId,
      targetId: id,
      details: { name: cleanName, vaultType: input.vaultType, targetKobo, lockUntil: lockUntilIso },
      level: "INFO"
    });
    return { ...vault };
  }
  /**
   * Moves funds from customer's NGN Wallet into a Savings Vault.
   * Double-Entry: DEBIT Customer Wallet / CREDIT SYS_SAVINGS_CUSTODY_NGN.
   */
  async depositToVault(userId, vaultId, input) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Deposit amount");
    const vault = await this.findVaultById(vaultId);
    if (!vault || vault.userId !== userId) {
      throw new Error("Savings vault not found.");
    }
    if (vault.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("This savings vault is closed and cannot receive deposits.");
    }
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("Your NGN wallet must be active to fund a savings vault.");
    }
    const savingsCustody = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN
    );
    const scopedIdempotency = input.idempotencyKey?.trim() ? `sav_dep:${userId}:${vaultId}:${input.idempotencyKey.trim()}` : void 0;
    const cleanNarration = (input.narration?.trim() || `Deposit to ${vault.name}`).slice(0, 180);
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "SAVINGS_DEPOSIT" /* SAVINGS_DEPOSIT */,
      amountKobo,
      feeKobo: 0,
      narration: cleanNarration,
      initiatedBy: userId,
      idempotencyKey: scopedIdempotency,
      metadata: {
        vaultId: vault.id,
        vaultName: vault.name,
        vaultType: vault.vaultType,
        userId
      },
      lines: [
        {
          accountId: wallet.id,
          direction: "DEBIT" /* DEBIT */,
          amountKobo,
          narration: `Savings deposit -> ${vault.name}`
        },
        {
          accountId: savingsCustody.id,
          direction: "CREDIT" /* CREDIT */,
          amountKobo,
          narration: `Savings custody credit (${vault.name})`
        }
      ]
    });
    if (journal.idempotentReplay) {
      const latest = await this.findVaultById(vaultId) || vault;
      return { vault: latest, journal };
    }
    const updatedVault = await this.adjustVaultBalance(vaultId, amountKobo);
    return { vault: updatedVault, journal };
  }
  /**
   * Withdraws funds from a Savings Vault back to the customer's NGN Wallet.
   * For LOCKED vaults before maturity: requires `confirmEarlyBreak: true` and deducts
   * the disclosed early-break fee into `SYS_FEE_INCOME_NGN`.
   */
  async withdrawFromVault(userId, vaultId, input) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Withdrawal amount");
    const vault = await this.findVaultById(vaultId);
    if (!vault || vault.userId !== userId) {
      throw new Error("Savings vault not found.");
    }
    if (vault.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("This savings vault is closed.");
    }
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new Error("Your NGN wallet must be active to receive vault withdrawals.");
    }
    const isLockedAndUnmatured = vault.vaultType === "LOCKED" /* LOCKED */ && vault.lockUntil !== null && new Date(vault.lockUntil).getTime() > Date.now();
    if (isLockedAndUnmatured && !input.confirmEarlyBreak) {
      const pct = (vault.earlyBreakFeeBps / 100).toFixed(2);
      throw new Error(
        `This vault is locked until ${new Date(vault.lockUntil).toLocaleDateString("en-NG")}. Confirm early withdrawal to proceed with the ${pct}% early-break fee.`
      );
    }
    const penaltyKobo = isLockedAndUnmatured ? Math.floor(amountKobo * vault.earlyBreakFeeBps / 1e4) : 0;
    const netToWalletKobo = amountKobo - penaltyKobo;
    if (netToWalletKobo <= 0) {
      throw new Error("Withdrawal amount is too small after the early-break fee.");
    }
    const kyc = await kycStore.getOrCreateProfile(userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    const maxCapKobo = limits.maxWalletBalanceNgn === null ? null : limits.maxWalletBalanceNgn * 100;
    const savingsCustody = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN
    );
    const feeIncome = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN
    );
    const scopedIdempotency = input.idempotencyKey?.trim() ? `sav_wdr:${userId}:${vaultId}:${input.idempotencyKey.trim()}` : void 0;
    let reserved = false;
    if (!scopedIdempotency) {
      await this.debitVaultBalanceChecked(vaultId, userId, amountKobo);
      reserved = true;
    } else {
      const existingCheck = await ledgerStore.listAllTransactions({ accountId: wallet.id, limit: 50 });
      const alreadyPosted = existingCheck.find((t) => t.idempotencyKey === scopedIdempotency);
      if (!alreadyPosted) {
        await this.debitVaultBalanceChecked(vaultId, userId, amountKobo);
        reserved = true;
      }
    }
    const lines = [
      {
        accountId: savingsCustody.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo,
        narration: `Savings custody release (${vault.name})`
      },
      {
        accountId: wallet.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: netToWalletKobo,
        narration: `Withdrawal from ${vault.name}`
      }
    ];
    if (penaltyKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: penaltyKobo,
        narration: `Locked vault early-break fee (${vault.name})`
      });
    }
    try {
      const journal = await ledgerStore.postBalancedJournal({
        transactionType: "SAVINGS_WITHDRAWAL" /* SAVINGS_WITHDRAWAL */,
        amountKobo,
        feeKobo: penaltyKobo,
        narration: (input.narration?.trim() || `Withdrawal from ${vault.name}`).slice(0, 180),
        initiatedBy: userId,
        idempotencyKey: scopedIdempotency,
        metadata: {
          vaultId: vault.id,
          vaultName: vault.name,
          vaultType: vault.vaultType,
          earlyBreak: isLockedAndUnmatured,
          penaltyKobo,
          userId
        },
        maxBalanceByAccountKobo: {
          [wallet.id]: maxCapKobo
        },
        lines
      });
      const latest = await this.findVaultById(vaultId) || vault;
      return {
        vault: latest,
        journal,
        penaltyKobo: journal.transaction.feeKobo
      };
    } catch (err) {
      if (reserved) {
        await this.adjustVaultBalance(vaultId, amountKobo);
      }
      throw err;
    }
  }
  async closeVault(userId, vaultId) {
    const vault = await this.findVaultById(vaultId);
    if (!vault || vault.userId !== userId) {
      throw new Error("Savings vault not found.");
    }
    if (vault.status === "CLOSED" /* CLOSED */) {
      return vault;
    }
    if (vault.balanceKobo > 0) {
      throw new Error("Withdraw all funds from this vault before closing it.");
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE savings_vaults
            SET status = 'CLOSED', closed_at = $3, updated_at = $3
          WHERE id = $1 AND user_id = $2 AND balance_kobo = 0
          RETURNING *`,
        [vaultId, userId, now]
      );
      if (!res.rows[0]) {
        throw new Error("Withdraw all funds from this vault before closing it.");
      }
      return mapVaultRow(res.rows[0]);
    }
    const mem = this.memVaults.get(vaultId);
    if (mem.balanceKobo > 0) {
      throw new Error("Withdraw all funds from this vault before closing it.");
    }
    mem.status = "CLOSED" /* CLOSED */;
    mem.closedAt = now;
    mem.updatedAt = now;
    return { ...mem };
  }
  async adjustVaultBalance(vaultId, deltaKobo) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE savings_vaults
            SET balance_kobo = balance_kobo + $2, updated_at = $3
          WHERE id = $1
          RETURNING *`,
        [vaultId, deltaKobo, now]
      );
      if (!res.rows[0]) throw new Error("Savings vault not found.");
      return mapVaultRow(res.rows[0]);
    }
    const mem = this.memVaults.get(vaultId);
    if (!mem) throw new Error("Savings vault not found.");
    mem.balanceKobo += deltaKobo;
    mem.updatedAt = now;
    return { ...mem };
  }
  async debitVaultBalanceChecked(vaultId, userId, amountKobo) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const res = await client.query(
          "SELECT * FROM savings_vaults WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [vaultId, userId]
        );
        if (!res.rows[0]) throw new Error("Savings vault not found.");
        const current = mapVaultRow(res.rows[0]);
        if (current.status !== "ACTIVE" /* ACTIVE */) {
          throw new Error("This savings vault is closed.");
        }
        if (current.balanceKobo < amountKobo) {
          throw new Error("Insufficient balance in this savings vault.");
        }
        const updated = await client.query(
          `UPDATE savings_vaults
              SET balance_kobo = balance_kobo - $2, updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [vaultId, amountKobo, now]
        );
        return mapVaultRow(updated.rows[0]);
      });
    }
    const mem = this.memVaults.get(vaultId);
    if (!mem || mem.userId !== userId) throw new Error("Savings vault not found.");
    if (mem.status !== "ACTIVE" /* ACTIVE */) throw new Error("This savings vault is closed.");
    if (mem.balanceKobo < amountKobo) {
      throw new Error("Insufficient balance in this savings vault.");
    }
    mem.balanceKobo -= amountKobo;
    mem.updatedAt = now;
    return { ...mem };
  }
};
var savingsStore = new SavingsStoreService();

// server/services/billStore.ts
var import_crypto7 = __toESM(require("crypto"), 1);

// server/types/bills.ts
var BILLER_CATALOG = [
  // AIRTIME (₦0 fee)
  {
    code: "MTN_AIRTIME",
    name: "MTN Nigeria Airtime",
    category: "AIRTIME" /* AIRTIME */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08031234567",
    feeKobo: 0,
    minAmountKobo: 1e4,
    // ₦100
    maxAmountKobo: 5e6,
    // ₦50,000
    hasFixedPlans: false
  },
  {
    code: "AIRTEL_AIRTIME",
    name: "Airtel Nigeria Airtime",
    category: "AIRTIME" /* AIRTIME */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08021234567",
    feeKobo: 0,
    minAmountKobo: 1e4,
    maxAmountKobo: 5e6,
    hasFixedPlans: false
  },
  {
    code: "GLO_AIRTIME",
    name: "Globacom (Glo) Airtime",
    category: "AIRTIME" /* AIRTIME */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08051234567",
    feeKobo: 0,
    minAmountKobo: 1e4,
    maxAmountKobo: 5e6,
    hasFixedPlans: false
  },
  {
    code: "9MOBILE_AIRTIME",
    name: "9mobile Airtime",
    category: "AIRTIME" /* AIRTIME */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08091234567",
    feeKobo: 0,
    minAmountKobo: 1e4,
    maxAmountKobo: 5e6,
    hasFixedPlans: false
  },
  // MOBILE DATA (₦0 fee, fixed bundles)
  {
    code: "MTN_DATA",
    name: "MTN Data Bundles",
    category: "DATA" /* DATA */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08031234567",
    feeKobo: 0,
    minAmountKobo: 12e4,
    maxAmountKobo: 15e5,
    hasFixedPlans: true,
    plans: [
      { code: "MTN_1_5GB_30D", name: "1.5GB Monthly", description: "1.5GB valid for 30 days", amountKobo: 12e4 },
      { code: "MTN_4_5GB_30D", name: "4.5GB Monthly", description: "4.5GB valid for 30 days", amountKobo: 25e4 },
      { code: "MTN_10GB_30D", name: "10GB Monthly", description: "10GB valid for 30 days", amountKobo: 45e4 },
      { code: "MTN_25GB_30D", name: "25GB Monthly", description: "25GB valid for 30 days", amountKobo: 9e5 }
    ]
  },
  {
    code: "AIRTEL_DATA",
    name: "Airtel Data Bundles",
    category: "DATA" /* DATA */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08021234567",
    feeKobo: 0,
    minAmountKobo: 12e4,
    maxAmountKobo: 15e5,
    hasFixedPlans: true,
    plans: [
      { code: "AIRTEL_2GB_30D", name: "2GB Monthly", description: "2GB valid for 30 days", amountKobo: 15e4 },
      { code: "AIRTEL_6GB_30D", name: "6GB Monthly", description: "6GB valid for 30 days", amountKobo: 3e5 },
      { code: "AIRTEL_12GB_30D", name: "12GB Monthly", description: "12GB valid for 30 days", amountKobo: 5e5 },
      { code: "AIRTEL_30GB_30D", name: "30GB Monthly", description: "30GB valid for 30 days", amountKobo: 1e6 }
    ]
  },
  {
    code: "GLO_DATA",
    name: "Glo Data Bundles",
    category: "DATA" /* DATA */,
    identifierLabel: "Phone Number",
    identifierPlaceholder: "08051234567",
    feeKobo: 0,
    minAmountKobo: 1e5,
    maxAmountKobo: 15e5,
    hasFixedPlans: true,
    plans: [
      { code: "GLO_2_9GB_30D", name: "2.9GB Monthly", description: "2.9GB valid for 30 days", amountKobo: 1e5 },
      { code: "GLO_7_7GB_30D", name: "7.7GB Monthly", description: "7.7GB valid for 30 days", amountKobo: 25e4 },
      { code: "GLO_14GB_30D", name: "14GB Monthly", description: "14GB valid for 30 days", amountKobo: 4e5 }
    ]
  },
  // ELECTRICITY DISCOs (₦100 convenience fee)
  {
    code: "EKEDC_PREPAID",
    name: "Eko Electricity (EKEDC Prepaid)",
    category: "ELECTRICITY" /* ELECTRICITY */,
    identifierLabel: "Prepaid Meter Number",
    identifierPlaceholder: "45012345678",
    feeKobo: 1e4,
    // ₦100
    minAmountKobo: 1e5,
    // ₦1,000
    maxAmountKobo: 25e6,
    // ₦250,000
    hasFixedPlans: false
  },
  {
    code: "IKEDC_PREPAID",
    name: "Ikeja Electric (IKEDC Prepaid)",
    category: "ELECTRICITY" /* ELECTRICITY */,
    identifierLabel: "Prepaid Meter Number",
    identifierPlaceholder: "04123456789",
    feeKobo: 1e4,
    minAmountKobo: 1e5,
    maxAmountKobo: 25e6,
    hasFixedPlans: false
  },
  {
    code: "AEDC_PREPAID",
    name: "Abuja Electricity (AEDC Prepaid)",
    category: "ELECTRICITY" /* ELECTRICITY */,
    identifierLabel: "Prepaid Meter Number",
    identifierPlaceholder: "14123456789",
    feeKobo: 1e4,
    minAmountKobo: 1e5,
    maxAmountKobo: 25e6,
    hasFixedPlans: false
  },
  {
    code: "IBEDC_PREPAID",
    name: "Ibadan Electricity (IBEDC Prepaid)",
    category: "ELECTRICITY" /* ELECTRICITY */,
    identifierLabel: "Prepaid Meter Number",
    identifierPlaceholder: "37123456789",
    feeKobo: 1e4,
    minAmountKobo: 1e5,
    maxAmountKobo: 25e6,
    hasFixedPlans: false
  },
  // CABLE TV (₦100 convenience fee, fixed bouquets)
  {
    code: "DSTV",
    name: "DStv Nigeria",
    category: "CABLE_TV" /* CABLE_TV */,
    identifierLabel: "Smartcard / IUC Number",
    identifierPlaceholder: "7012345678",
    feeKobo: 1e4,
    minAmountKobo: 79e4,
    maxAmountKobo: 37e5,
    hasFixedPlans: true,
    plans: [
      { code: "DSTV_YANGA", name: "DStv Yanga", description: "Monthly bouquet renewal", amountKobo: 51e4 },
      { code: "DSTV_CONFAM", name: "DStv Confam", description: "Monthly bouquet renewal", amountKobo: 93e4 },
      { code: "DSTV_COMPACT", name: "DStv Compact", description: "Monthly bouquet renewal", amountKobo: 157e4 },
      { code: "DSTV_COMPACT_PLUS", name: "DStv Compact Plus", description: "Monthly bouquet renewal", amountKobo: 25e5 }
    ]
  },
  {
    code: "GOTV",
    name: "GOtv Nigeria",
    category: "CABLE_TV" /* CABLE_TV */,
    identifierLabel: "IUC Number",
    identifierPlaceholder: "2012345678",
    feeKobo: 1e4,
    minAmountKobo: 33e4,
    maxAmountKobo: 157e4,
    hasFixedPlans: true,
    plans: [
      { code: "GOTV_JINJA", name: "GOtv Jinja", description: "Monthly bouquet renewal", amountKobo: 33e4 },
      { code: "GOTV_JOLLI", name: "GOtv Jolli", description: "Monthly bouquet renewal", amountKobo: 485e3 },
      { code: "GOTV_MAX", name: "GOtv Max", description: "Monthly bouquet renewal", amountKobo: 72e4 },
      { code: "GOTV_SUPA", name: "GOtv Supa", description: "Monthly bouquet renewal", amountKobo: 96e4 }
    ]
  },
  {
    code: "STARTIMES",
    name: "StarTimes Nigeria",
    category: "CABLE_TV" /* CABLE_TV */,
    identifierLabel: "Smartcard Number",
    identifierPlaceholder: "0212345678",
    feeKobo: 1e4,
    minAmountKobo: 26e4,
    maxAmountKobo: 65e4,
    hasFixedPlans: true,
    plans: [
      { code: "STARTIMES_BASIC", name: "StarTimes Basic", description: "Monthly bouquet renewal", amountKobo: 33e4 },
      { code: "STARTIMES_CLASSIC", name: "StarTimes Classic", description: "Monthly bouquet renewal", amountKobo: 45e4 },
      { code: "STARTIMES_SUPER", name: "StarTimes Super", description: "Monthly bouquet renewal", amountKobo: 65e4 }
    ]
  }
];
var BILLER_MAP = Object.fromEntries(
  BILLER_CATALOG.map((b) => [b.code, b])
);

// server/services/billStore.ts
var MAX_SAVED_BILLERS_PER_USER = 20;
function toIso9(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapBillRow(row) {
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    walletAccountId: row.wallet_account_id,
    category: row.category,
    billerCode: row.biller_code,
    billerName: row.biller_name,
    planCode: row.plan_code,
    planName: row.plan_name,
    customerIdentifier: row.customer_identifier,
    customerLabel: row.customer_label,
    currency: "NGN",
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    totalDebitKobo: Number(row.total_debit_kobo),
    status: row.status,
    fulfillmentToken: row.fulfillment_token,
    unitsDescription: row.units_description,
    ledgerTransactionId: row.ledger_transaction_id,
    refundTransactionId: row.refund_transaction_id,
    refundReason: row.refund_reason,
    refundedBy: row.refunded_by,
    refundedAt: toIso9(row.refunded_at),
    createdAt: toIso9(row.created_at),
    updatedAt: toIso9(row.updated_at)
  };
}
function mapSavedBillerRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    category: row.category,
    billerCode: row.biller_code,
    billerName: row.biller_name,
    customerIdentifier: row.customer_identifier,
    nickname: row.nickname,
    createdAt: toIso9(row.created_at)
  };
}
function generateBillReference() {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const rand = import_crypto7.default.randomBytes(3).toString("hex").toUpperCase();
  return `BF-BL-${stamp}-${rand}`;
}
function generateElectricityToken() {
  const groups = [];
  for (let i = 0; i < 5; i++) {
    groups.push(import_crypto7.default.randomInt(0, 1e4).toString().padStart(4, "0"));
  }
  return groups.join("-");
}
function validateCustomerIdentifier(biller, raw) {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (biller.category === "AIRTIME" /* AIRTIME */ || biller.category === "DATA" /* DATA */) {
    const normalized = cleaned.startsWith("+234") ? `0${cleaned.slice(4)}` : cleaned;
    if (!/^0[789][01]\d{8}$/.test(normalized)) {
      throw new BillDomainError(
        "Please provide a valid 11-digit Nigerian mobile number (e.g. 08031234567).",
        400,
        "INVALID_PHONE_NUMBER"
      );
    }
    return normalized;
  }
  if (biller.category === "ELECTRICITY" /* ELECTRICITY */) {
    if (!/^\d{11,13}$/.test(cleaned)) {
      throw new BillDomainError(
        "Prepaid meter number must be 11 to 13 digits.",
        400,
        "INVALID_METER_NUMBER"
      );
    }
    return cleaned;
  }
  if (!/^\d{10,12}$/.test(cleaned)) {
    throw new BillDomainError(
      "Smartcard / IUC number must be 10 to 12 digits.",
      400,
      "INVALID_SMARTCARD_NUMBER"
    );
  }
  return cleaned;
}
var BillDomainError = class extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
};
var BillStoreService = class {
  constructor() {
    this.memBills = /* @__PURE__ */ new Map();
    this.memSavedBillers = /* @__PURE__ */ new Map();
    this.memIdempotency = /* @__PURE__ */ new Map();
  }
  async findBillById(billId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM bill_payments WHERE id = $1`,
        [billId]
      );
      return res.rows[0] ? mapBillRow(res.rows[0]) : null;
    }
    const found = this.memBills.get(billId);
    return found ? { ...found } : null;
  }
  async listUserBills(userId, limit = 30) {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM bill_payments
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapBillRow);
    }
    return Array.from(this.memBills.values()).filter((b) => b.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, safeLimit).map((b) => ({ ...b }));
  }
  async listSavedBillers(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM saved_billers
          WHERE user_id = $1
          ORDER BY created_at DESC`,
        [userId]
      );
      return res.rows.map(mapSavedBillerRow);
    }
    return Array.from(this.memSavedBillers.values()).filter((s) => s.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((s) => ({ ...s }));
  }
  async getCustomerOverview(userId) {
    const [wallet, kyc, savedBillers, recentBills] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
      this.listSavedBillers(userId),
      this.listUserBills(userId, 25)
    ]);
    const hasActiveWallet = Boolean(wallet && wallet.status === "ACTIVE" /* ACTIVE */);
    const walletBalanceKobo = wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0;
    let dailyOutgoingRemainingKobo = 0;
    if (wallet) {
      const limits = KYC_TIER_LIMITS[kyc.currentTier];
      const dailyLimitKobo = limits.dailyTransactionLimitNgn * 100;
      const usedTodayKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
      dailyOutgoingRemainingKobo = Math.max(0, dailyLimitKobo - usedTodayKobo);
    }
    return {
      hasActiveWallet,
      walletBalanceKobo,
      dailyOutgoingRemainingKobo,
      catalog: [...BILLER_CATALOG],
      savedBillers,
      recentBills
    };
  }
  async saveBiller(userId, input) {
    const biller = BILLER_MAP[String(input.billerCode || "").trim().toUpperCase()];
    if (!biller) {
      throw new BillDomainError("Selected utility biller is invalid.", 400, "INVALID_BILLER");
    }
    const identifier = validateCustomerIdentifier(biller, String(input.customerIdentifier || ""));
    const nickname = String(input.nickname || "").trim();
    if (nickname.length < 2 || nickname.length > 60) {
      throw new BillDomainError(
        "Nickname must be between 2 and 60 characters.",
        400,
        "INVALID_NICKNAME"
      );
    }
    const existing = await this.listSavedBillers(userId);
    const duplicate = existing.find(
      (s) => s.billerCode === biller.code && s.customerIdentifier === identifier
    );
    if (duplicate) {
      return duplicate;
    }
    if (existing.length >= MAX_SAVED_BILLERS_PER_USER) {
      throw new BillDomainError(
        `You can save up to ${MAX_SAVED_BILLERS_PER_USER} billers.`,
        400,
        "SAVED_BILLERS_LIMIT_REACHED"
      );
    }
    const id = CryptoService.generateId("sb", 10);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `INSERT INTO saved_billers
           (id, user_id, category, biller_code, biller_name, customer_identifier, nickname, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [id, userId, biller.category, biller.code, biller.name, identifier, nickname, now]
      );
      return mapSavedBillerRow(res.rows[0]);
    }
    const saved = {
      id,
      userId,
      category: biller.category,
      billerCode: biller.code,
      billerName: biller.name,
      customerIdentifier: identifier,
      nickname,
      createdAt: now
    };
    this.memSavedBillers.set(id, saved);
    return { ...saved };
  }
  async deleteSavedBiller(userId, savedId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `DELETE FROM saved_billers WHERE id = $1 AND user_id = $2`,
        [savedId, userId]
      );
      if (!res.rowCount) {
        throw new BillDomainError("Saved biller not found.", 404, "SAVED_BILLER_NOT_FOUND");
      }
      return;
    }
    const existing = this.memSavedBillers.get(savedId);
    if (!existing || existing.userId !== userId) {
      throw new BillDomainError("Saved biller not found.", 404, "SAVED_BILLER_NOT_FOUND");
    }
    this.memSavedBillers.delete(savedId);
  }
  /**
   * Executes a utility bill payment from the customer's NGN wallet.
   * Server enforces authoritative bundle pricing, convenience fees, KYC limits, and idempotency.
   */
  async payBill(userId, input) {
    const scopedKey = input.idempotencyKey?.trim() ? `bill_pay:${userId}:${input.idempotencyKey.trim()}` : null;
    if (scopedKey) {
      if (isDatabaseConfigured()) {
        const existing = await query(
          `SELECT * FROM bill_payments WHERE idempotency_key = $1`,
          [scopedKey]
        );
        if (existing.rows[0]) {
          return { bill: mapBillRow(existing.rows[0]), idempotentReplay: true };
        }
      } else {
        const existingId = this.memIdempotency.get(scopedKey);
        if (existingId) {
          const existing = await this.findBillById(existingId);
          if (existing) return { bill: existing, idempotentReplay: true };
        }
      }
    }
    const biller = BILLER_MAP[String(input.billerCode || "").trim().toUpperCase()];
    if (!biller) {
      throw new BillDomainError("Selected utility biller is invalid.", 400, "INVALID_BILLER");
    }
    const identifier = validateCustomerIdentifier(biller, String(input.customerIdentifier || ""));
    let amountKobo = 0;
    let planCode = null;
    let planName = null;
    let unitsDescription = null;
    if (biller.hasFixedPlans) {
      const requestedPlanCode = String(input.planCode || "").trim().toUpperCase();
      const plan = biller.plans?.find((p) => p.code === requestedPlanCode);
      if (!plan) {
        throw new BillDomainError(
          `Please select a valid plan/bouquet for ${biller.name}.`,
          400,
          "INVALID_PLAN"
        );
      }
      amountKobo = plan.amountKobo;
      planCode = plan.code;
      planName = plan.name;
      unitsDescription = plan.description;
    } else {
      amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Bill amount");
      if (amountKobo < biller.minAmountKobo || amountKobo > biller.maxAmountKobo) {
        throw new BillDomainError(
          `Amount for ${biller.name} must be between \u20A6${(biller.minAmountKobo / 100).toLocaleString()} and \u20A6${(biller.maxAmountKobo / 100).toLocaleString()}.`,
          400,
          "AMOUNT_OUT_OF_RANGE"
        );
      }
      if (biller.category === "ELECTRICITY" /* ELECTRICITY */) {
        const estKwh = (amountKobo / 20950).toFixed(1);
        unitsDescription = `${estKwh} kWh (est. prepaid units)`;
      } else {
        unitsDescription = `Instant airtime top-up (${identifier})`;
      }
    }
    const feeKobo = biller.feeKobo;
    const totalDebitKobo = amountKobo + feeKobo;
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet) {
      throw new BillDomainError(
        "Activate your NGN wallet before paying utility bills.",
        403,
        "WALLET_REQUIRED"
      );
    }
    if (wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new BillDomainError(
        "Your NGN wallet is currently restricted and cannot pay bills.",
        403,
        "ACCOUNT_RESTRICTED"
      );
    }
    const kyc = await kycStore.getOrCreateProfile(userId);
    const limits = KYC_TIER_LIMITS[kyc.currentTier];
    if (kyc.currentTier === "TIER_0" /* TIER_0 */ || limits.singleTransactionLimitNgn <= 0) {
      throw new BillDomainError(
        "Complete Tier 1 KYC verification before paying utility bills.",
        403,
        "KYC_TIER_INSUFFICIENT"
      );
    }
    if (totalDebitKobo > limits.singleTransactionLimitNgn * 100) {
      throw new BillDomainError(
        `Bill payment exceeds your ${kyc.currentTier.replace("_", " ")} single-transaction limit of \u20A6${limits.singleTransactionLimitNgn.toLocaleString("en-NG")}.`,
        422,
        "KYC_LIMIT_EXCEEDED"
      );
    }
    const dailyLimitKobo = limits.dailyTransactionLimitNgn * 100;
    const usedTodayKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
    if (usedTodayKobo + totalDebitKobo > dailyLimitKobo) {
      const remainingNgn = Math.max(0, Math.floor((dailyLimitKobo - usedTodayKobo) / 100));
      throw new BillDomainError(
        `Bill payment exceeds your daily spending limit. Remaining today: \u20A6${remainingNgn.toLocaleString("en-NG")}.`,
        422,
        "KYC_LIMIT_EXCEEDED"
      );
    }
    const [billSettlement, feeIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN)
    ]);
    const reference = generateBillReference();
    const lines = [
      {
        accountId: wallet.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: totalDebitKobo,
        narration: `${biller.name} (${identifier})`
      },
      {
        accountId: billSettlement.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo,
        narration: `Utility bill settlement payable (${biller.code} \xB7 ${reference})`
      }
    ];
    if (feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: feeKobo,
        narration: `Utility bill convenience fee (${reference})`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "BILL_PAYMENT" /* BILL_PAYMENT */,
      amountKobo,
      feeKobo,
      narration: `${biller.name}${planName ? ` \xB7 ${planName}` : ""} (${identifier})`,
      initiatedBy: userId,
      idempotencyKey: scopedKey || void 0,
      metadata: {
        billReference: reference,
        category: biller.category,
        billerCode: biller.code,
        planCode,
        customerIdentifier: identifier
      },
      lines
    });
    const fulfillmentToken = biller.category === "ELECTRICITY" /* ELECTRICITY */ ? generateElectricityToken() : null;
    const id = CryptoService.generateId("bl", 10);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let created;
    if (isDatabaseConfigured()) {
      const res = await query(
        `INSERT INTO bill_payments (
           id, reference, user_id, wallet_account_id, category, biller_code, biller_name,
           plan_code, plan_name, customer_identifier, customer_label, currency,
           amount_kobo, fee_kobo, total_debit_kobo, status, fulfillment_token, units_description,
           ledger_transaction_id, idempotency_key, created_at, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5, $6, $7,
           $8, $9, $10, $11, 'NGN',
           $12, $13, $14, 'COMPLETED', $15, $16,
           $17, $18, $19, $19
         )
         RETURNING *`,
        [
          id,
          reference,
          userId,
          wallet.id,
          biller.category,
          biller.code,
          biller.name,
          planCode,
          planName,
          identifier,
          input.saveAsNickname?.trim() || null,
          amountKobo,
          feeKobo,
          totalDebitKobo,
          fulfillmentToken,
          unitsDescription,
          journal.transaction.id,
          scopedKey,
          now
        ]
      );
      created = mapBillRow(res.rows[0]);
    } else {
      created = {
        id,
        reference,
        userId,
        walletAccountId: wallet.id,
        category: biller.category,
        billerCode: biller.code,
        billerName: biller.name,
        planCode,
        planName,
        customerIdentifier: identifier,
        customerLabel: input.saveAsNickname?.trim() || null,
        currency: "NGN",
        amountKobo,
        feeKobo,
        totalDebitKobo,
        status: "COMPLETED" /* COMPLETED */,
        fulfillmentToken,
        unitsDescription,
        ledgerTransactionId: journal.transaction.id,
        refundTransactionId: null,
        refundReason: null,
        refundedBy: null,
        refundedAt: null,
        createdAt: now,
        updatedAt: now
      };
      this.memBills.set(id, created);
      if (scopedKey) {
        this.memIdempotency.set(scopedKey, id);
      }
    }
    if (input.saveAsNickname && input.saveAsNickname.trim().length >= 2) {
      await this.saveBiller(userId, {
        billerCode: biller.code,
        customerIdentifier: identifier,
        nickname: input.saveAsNickname.trim().slice(0, 60)
      }).catch(() => {
      });
    }
    await leadStore.recordAudit({
      action: "UTILITY_BILL_PAID",
      actor: userId,
      targetId: id,
      details: {
        reference,
        category: biller.category,
        billerCode: biller.code,
        amountKobo,
        feeKobo,
        ledgerTransactionId: journal.transaction.id
      },
      level: "INFO"
    });
    return { bill: { ...created }, idempotentReplay: false };
  }
  /**
   * Treasury refund for a failed vendor dispense.
   * Double-Entry: DEBIT SYS_BILL_SETTLEMENT_NGN (+ DEBIT SYS_FEE_INCOME_NGN) / CREDIT Customer Wallet.
   */
  async refundBillPayment(billId, reason, actor) {
    const cleanReason = String(reason || "").trim();
    if (cleanReason.length < 5 || cleanReason.length > 240) {
      throw new BillDomainError(
        "Please provide a clear refund reason (5 to 240 characters).",
        400,
        "REFUND_REASON_REQUIRED"
      );
    }
    const bill = await this.findBillById(billId);
    if (!bill) {
      throw new BillDomainError("Utility bill payment not found.", 404, "BILL_NOT_FOUND");
    }
    if (bill.status !== "COMPLETED" /* COMPLETED */) {
      throw new BillDomainError(
        `Bill payment ${bill.reference} has already been refunded.`,
        409,
        "BILL_ALREADY_REFUNDED"
      );
    }
    const [billSettlement, feeIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN)
    ]);
    const lines = [
      {
        accountId: billSettlement.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: bill.amountKobo,
        narration: `Bill refund reversal (${bill.reference})`
      },
      {
        accountId: bill.walletAccountId,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: bill.totalDebitKobo,
        narration: `Utility bill refund \u2014 ${bill.billerName} (${bill.reference})`
      }
    ];
    if (bill.feeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: bill.feeKobo,
        narration: `Bill fee refund (${bill.reference})`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "BILL_REFUND" /* BILL_REFUND */,
      amountKobo: bill.amountKobo,
      feeKobo: bill.feeKobo,
      narration: `Refund for ${bill.billerName} (${bill.reference}): ${cleanReason}`,
      initiatedBy: actor,
      idempotencyKey: `bill_refund:${bill.id}`,
      metadata: {
        billId: bill.id,
        billReference: bill.reference,
        reason: cleanReason
      },
      lines,
      allowFrozenAccounts: true
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE bill_payments
            SET status = 'REFUNDED',
                refund_transaction_id = $2,
                refund_reason = $3,
                refunded_by = $4,
                refunded_at = $5,
                updated_at = $5
          WHERE id = $1 AND status = 'COMPLETED'`,
        [bill.id, journal.transaction.id, cleanReason, actor, now]
      );
    } else {
      const mem = this.memBills.get(bill.id);
      mem.status = "REFUNDED" /* REFUNDED */;
      mem.refundTransactionId = journal.transaction.id;
      mem.refundReason = cleanReason;
      mem.refundedBy = actor;
      mem.refundedAt = now;
      mem.updatedAt = now;
    }
    await leadStore.recordAudit({
      action: "UTILITY_BILL_REFUNDED",
      actor,
      targetId: bill.id,
      details: {
        reference: bill.reference,
        totalRefundKobo: bill.totalDebitKobo,
        reason: cleanReason,
        refundTransactionId: journal.transaction.id
      },
      level: "SECURITY"
    });
    const updated = await this.findBillById(bill.id);
    return { bill: updated, refundTransactionId: journal.transaction.id };
  }
  async getAdminBillsSummary() {
    let bills;
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM bill_payments ORDER BY created_at DESC LIMIT 100`
      );
      bills = res.rows.map(mapBillRow);
    } else {
      bills = Array.from(this.memBills.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((b) => ({ ...b }));
    }
    let totalCompletedCount = 0;
    let totalRefundedCount = 0;
    let totalBillVolumeKobo = 0;
    let totalFeesEarnedKobo = 0;
    for (const bill of bills) {
      if (bill.status === "COMPLETED" /* COMPLETED */) {
        totalCompletedCount++;
        totalBillVolumeKobo += bill.amountKobo;
        totalFeesEarnedKobo += bill.feeKobo;
      } else {
        totalRefundedCount++;
      }
    }
    const gl = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.BILL_SETTLEMENT_NGN);
    return {
      totalCompletedCount,
      totalRefundedCount,
      totalBillVolumeKobo,
      totalFeesEarnedKobo,
      billSettlementGlKobo: gl.balanceKobo,
      isReconciled: gl.balanceKobo === totalBillVolumeKobo,
      bills
    };
  }
};
var billStore = new BillStoreService();

// server/services/investmentStore.ts
var import_crypto8 = __toESM(require("crypto"), 1);

// server/types/investments.ts
var InvestmentAssetClass = /* @__PURE__ */ ((InvestmentAssetClass2) => {
  InvestmentAssetClass2["TREASURY_BILL"] = "TREASURY_BILL";
  InvestmentAssetClass2["MONEY_MARKET"] = "MONEY_MARKET";
  InvestmentAssetClass2["SOVEREIGN_BOND"] = "SOVEREIGN_BOND";
  InvestmentAssetClass2["COMMERCIAL_PAPER"] = "COMMERCIAL_PAPER";
  return InvestmentAssetClass2;
})(InvestmentAssetClass || {});
var INVESTMENT_CATALOG = [
  {
    code: "MMF_NGN_LIQUID",
    name: "NGN Money Market Fund",
    issuer: "Not verified \u2014 no external fund manager connected",
    issuerStatus: "UNVERIFIED" /* UNVERIFIED */,
    verificationStatus: "UNVERIFIED_ILLUSTRATIVE" /* UNVERIFIED_ILLUSTRATIVE */,
    creditRating: null,
    assetClass: "MONEY_MARKET" /* MONEY_MARKET */,
    riskRating: "LOW" /* LOW */,
    indicativeApyBps: 1500,
    // 15.00% p.a. illustrative reference assumption
    rateBasis: "ILLUSTRATIVE_REFERENCE" /* ILLUSTRATIVE_REFERENCE */,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 0,
    // Open-ended reference tenor
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 0,
    minInvestmentKobo: 5e5,
    // ₦5,000
    maxInvestmentKobo: 1e10,
    // ₦100,000,000
    minKycTier: "TIER_1" /* TIER_1 */,
    liquidityTerms: "Open-ended reference tenor; 0.00% disclosed early-exit fee. External fund manager onboarding and custody are not connected.",
    summary: "Illustrative reference specification for an open-ended Naira money market product category. No external fund manager, SEC custody arrangement, or live execution rail is currently connected.",
    riskDisclosure: "Illustrative reference assumption only\u2014not a live market quote, offer, or guaranteed return. Capital is at risk and money market returns fluctuate with liquidity and interest rates.",
    materialRisks: [
      "Capital at risk; returns are not guaranteed and vary with money market yields.",
      "External fund manager, SEC registration mapping, and independent custody are not connected.",
      "Liquidity and counterparty risk apply to underlying money market instruments."
    ]
  },
  {
    code: "FGN_TBILL_91D",
    name: "FGN 91-Day Treasury Bill",
    issuer: "Not verified \u2014 sovereign reference category (no DMO/CBN dealer connection)",
    issuerStatus: "UNVERIFIED" /* UNVERIFIED */,
    verificationStatus: "UNVERIFIED_ILLUSTRATIVE" /* UNVERIFIED_ILLUSTRATIVE */,
    creditRating: null,
    assetClass: "TREASURY_BILL" /* TREASURY_BILL */,
    riskRating: "LOW" /* LOW */,
    indicativeApyBps: 1650,
    // 16.50% p.a. illustrative reference assumption
    rateBasis: "ILLUSTRATIVE_REFERENCE" /* ILLUSTRATIVE_REFERENCE */,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 91,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 150,
    // 1.50% early liquidation fee
    minInvestmentKobo: 1e6,
    // ₦10,000
    maxInvestmentKobo: 5e9,
    // ₦50,000,000
    minKycTier: "TIER_1" /* TIER_1 */,
    liquidityTerms: "91-day fixed reference tenor; 1.50% early-exit fee before maturity. Direct DMO/CBN auction participation and CSCS custody are not connected.",
    summary: "Illustrative reference specification for a 91-day Nigerian Treasury Bill category. Beyond Financials does not currently connect to DMO/CBN auctions, external brokers, or CSCS depository custody.",
    riskDisclosure: "Illustrative reference rate only\u2014not a live DMO/CBN auction quote or guaranteed return. Fixed 91-day tenor carries a 1.50% early-exit fee, interest-rate risk, and liquidity risk.",
    materialRisks: [
      "Illustrative rate is not a live DMO/CBN primary auction or secondary-market quote.",
      "Early exit before 91 days incurs a 1.50% fee and forfeits unaccrued maturity yield.",
      "No external DMO auction settlement or CSCS securities custody is connected."
    ]
  },
  {
    code: "FGN_TBILL_182D",
    name: "FGN 182-Day Treasury Bill",
    issuer: "Not verified \u2014 sovereign reference category (no DMO/CBN dealer connection)",
    issuerStatus: "UNVERIFIED" /* UNVERIFIED */,
    verificationStatus: "UNVERIFIED_ILLUSTRATIVE" /* UNVERIFIED_ILLUSTRATIVE */,
    creditRating: null,
    assetClass: "TREASURY_BILL" /* TREASURY_BILL */,
    riskRating: "LOW" /* LOW */,
    indicativeApyBps: 1825,
    // 18.25% p.a. illustrative reference assumption
    rateBasis: "ILLUSTRATIVE_REFERENCE" /* ILLUSTRATIVE_REFERENCE */,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 182,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 200,
    // 2.00% early liquidation fee
    minInvestmentKobo: 25e5,
    // ₦25,000
    maxInvestmentKobo: 5e9,
    // ₦50,000,000
    minKycTier: "TIER_1" /* TIER_1 */,
    liquidityTerms: "182-day fixed reference tenor; 2.00% early-exit fee before maturity. Direct DMO/CBN auction settlement and external custody are not connected.",
    summary: "Illustrative reference specification for a 182-day Nigerian Treasury Bill category. External auction execution, broker routing, and independent depository custody are not connected.",
    riskDisclosure: "Illustrative reference rate only\u2014not a live DMO/CBN auction quote or guaranteed return. Fixed 182-day tenor carries a 2.00% early-exit fee, interest-rate sensitivity, and liquidity risk.",
    materialRisks: [
      "Illustrative rate is not a live market quote and carries no verified source or effective date.",
      "Early exit before 182 days incurs a 2.00% fee and secondary-market price sensitivity.",
      "No external DMO auction settlement or CSCS securities custody is connected."
    ]
  },
  {
    code: "FGN_SAVINGS_BOND_2Y",
    name: "FGN Retail Savings Bond (2-Year)",
    issuer: "Not verified \u2014 sovereign reference category (no DMO/CSCS distribution connection)",
    issuerStatus: "UNVERIFIED" /* UNVERIFIED */,
    verificationStatus: "UNVERIFIED_ILLUSTRATIVE" /* UNVERIFIED_ILLUSTRATIVE */,
    creditRating: null,
    assetClass: "SOVEREIGN_BOND" /* SOVEREIGN_BOND */,
    riskRating: "LOW_MODERATE" /* LOW_MODERATE */,
    indicativeApyBps: 1950,
    // 19.50% p.a. illustrative reference assumption
    rateBasis: "ILLUSTRATIVE_REFERENCE" /* ILLUSTRATIVE_REFERENCE */,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 365,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 250,
    // 2.50% early liquidation fee
    minInvestmentKobo: 5e6,
    // ₦50,000
    maxInvestmentKobo: 1e10,
    // ₦100,000,000
    minKycTier: "TIER_2" /* TIER_2 */,
    liquidityTerms: "365-day reference lock (2-year category); 2.50% early-exit fee prior to lock expiry. DMO distribution and automated coupon settlement are not connected.",
    summary: "Illustrative reference specification for a retail sovereign savings bond category (Tier 2+ KYC). No DMO distribution agreement, automated coupon payout rail, or CSCS custody is connected.",
    riskDisclosure: "Illustrative reference rate only\u2014not a live DMO offer rate or guaranteed return. Subject to inflation, interest-rate, and liquidity risk with a 2.50% early-exit fee before the 365-day lock.",
    materialRisks: [
      "Illustrative rate is not a verified DMO offer sheet; source and effective date are not verified.",
      "Inflation, interest-rate, and early-exit liquidity risks apply; 2.50% fee before 365 days.",
      "DMO retail distribution, automated coupon payouts, and CSCS custody are not connected."
    ]
  },
  {
    code: "CORP_CP_180D",
    name: "Corporate Commercial Paper (180D)",
    issuer: "Not verified \u2014 no corporate issuer, FMDQ dealer, or rating agency connected",
    issuerStatus: "UNVERIFIED" /* UNVERIFIED */,
    verificationStatus: "UNVERIFIED_ILLUSTRATIVE" /* UNVERIFIED_ILLUSTRATIVE */,
    creditRating: null,
    assetClass: "COMMERCIAL_PAPER" /* COMMERCIAL_PAPER */,
    riskRating: "MODERATE" /* MODERATE */,
    indicativeApyBps: 2100,
    // 21.00% p.a. illustrative reference assumption
    rateBasis: "ILLUSTRATIVE_REFERENCE" /* ILLUSTRATIVE_REFERENCE */,
    rateSource: null,
    rateEffectiveDate: null,
    tenorDays: 180,
    subscriptionFeeBps: 0,
    earlyExitFeeBps: 300,
    // 3.00% early liquidation fee
    minInvestmentKobo: 1e7,
    // ₦100,000
    maxInvestmentKobo: 1e10,
    // ₦100,000,000
    minKycTier: "TIER_2" /* TIER_2 */,
    liquidityTerms: "180-day fixed reference tenor; 3.00% early-exit fee before maturity. No corporate issuer, FMDQ dealer execution, or external settlement is connected.",
    summary: "Illustrative reference specification for a 180-day corporate commercial paper category (Tier 2+ KYC). No specific corporate issuer, credit rating, FMDQ quotation, or execution partner is verified or connected.",
    riskDisclosure: "Illustrative reference assumption only\u2014unrated and unverified. Corporate commercial paper carries issuer default, credit, and liquidity risk; capital is not sovereign-guaranteed and can be lost in full.",
    materialRisks: [
      "Unrated and unverified: no specific corporate issuer or credit rating has been established.",
      "High credit and default risk: capital is not sovereign-guaranteed and may be lost in full.",
      "Fixed 180-day reference tenor (3.00% early-exit fee); no FMDQ execution or external custody is connected."
    ]
  }
];
var INVESTMENT_INSTRUMENT_MAP = Object.fromEntries(INVESTMENT_CATALOG.map((item) => [item.code, item]));
function computeExpectedYieldKobo(principalKobo, indicativeApyBps, tenorDays) {
  const effectiveDays = tenorDays > 0 ? tenorDays : 30;
  return Math.floor(principalKobo * indicativeApyBps * effectiveDays / (1e4 * 365));
}
function computeEarlyExitFeeKobo(principalKobo, earlyExitFeeBps) {
  if (earlyExitFeeBps <= 0) return 0;
  return Math.floor(principalKobo * earlyExitFeeBps / 1e4);
}

// server/services/investmentStore.ts
function isCapitalMarketsExecutionEnabled() {
  return process.env.CAPITAL_MARKETS_EXECUTION_ENABLED === "true";
}
function getCapitalMarketsExecutionStatus() {
  const enabled = isCapitalMarketsExecutionEnabled();
  return {
    liveExecutionEnabled: enabled,
    subscriptionsEnabled: enabled,
    redemptionsEnabled: enabled,
    executionMode: enabled ? "INTERNAL_LEDGER_ENABLED" /* INTERNAL_LEDGER_ENABLED */ : "INTERNAL_LEDGER_PRELAUNCH" /* INTERNAL_LEDGER_PRELAUNCH */,
    externalBrokerConnected: false,
    ngxFmdqConnected: false,
    secCscsCustodyConnected: false,
    dmoAuctionConnected: false,
    externalSettlementConnected: false,
    statusHeadline: enabled ? "Internal Ledger Mode Enabled \u2014 External Execution Disconnected" : "Subscriptions Not Available Yet \u2014 External Execution Not Connected",
    statusNotice: enabled ? "Internal ledger testing mode is explicitly enabled. External broker execution, NGX/FMDQ execution, SEC/CSCS depository custody, DMO auction participation, and independent external custody remain disconnected. Internal ledger entries are not proof of externally held securities." : "New investment subscriptions are disabled because external broker execution, NGX/FMDQ execution, SEC/CSCS depository custody, DMO auction participation, and independent external custody are not connected. Catalog figures are illustrative reference specifications only.",
    redemptionNotice: enabled ? "Self-service internal-ledger redemption is enabled in explicit internal-ledger mode. External market settlement is not connected." : "Self-service investment redemption is currently unavailable because external settlement and custody rails are not connected. Any historical internal-ledger records remain preserved read-only; contact Treasury operations for manual reconciliation."
  };
}
var KYC_TIER_ORDER = {
  ["TIER_0" /* TIER_0 */]: 0,
  ["TIER_1" /* TIER_1 */]: 1,
  ["TIER_2" /* TIER_2 */]: 2,
  ["TIER_3" /* TIER_3 */]: 3
};
function toIso10(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function mapPositionRow(row) {
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    walletAccountId: row.wallet_account_id,
    instrumentCode: row.instrument_code,
    instrumentName: row.instrument_name,
    assetClass: row.asset_class,
    riskRating: row.risk_rating,
    status: row.status,
    currency: "NGN",
    principalKobo: Number(row.principal_kobo),
    indicativeApyBps: Number(row.indicative_apy_bps),
    tenorDays: Number(row.tenor_days),
    earlyExitFeeBps: Number(row.early_exit_fee_bps),
    expectedMaturityYieldKobo: Number(row.expected_maturity_yield_kobo),
    realizedYieldKobo: Number(row.realized_yield_kobo),
    earlyExitFeeKobo: Number(row.early_exit_fee_kobo),
    netPayoutKobo: row.net_payout_kobo !== null ? Number(row.net_payout_kobo) : null,
    riskDisclosureAcceptedAt: toIso10(row.risk_disclosure_accepted_at),
    subscriptionTransactionId: row.subscription_transaction_id,
    redemptionTransactionId: row.redemption_transaction_id,
    maturityDate: toIso10(row.maturity_date),
    redeemedAt: toIso10(row.redeemed_at),
    createdAt: toIso10(row.created_at),
    updatedAt: toIso10(row.updated_at)
  };
}
function mapEventRow(row) {
  return {
    id: row.id,
    positionId: row.position_id,
    userId: row.user_id,
    eventType: row.event_type,
    ledgerTransactionId: row.ledger_transaction_id,
    amountKobo: Number(row.amount_kobo),
    feeKobo: Number(row.fee_kobo),
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: toIso10(row.created_at)
  };
}
function generatePositionReference() {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const rand = import_crypto8.default.randomBytes(3).toString("hex").toUpperCase();
  return `BF-INV-${stamp}-${rand}`;
}
var InvestmentDomainError = class extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
};
var InvestmentStoreService = class {
  constructor() {
    this.memPositions = /* @__PURE__ */ new Map();
    this.memEvents = [];
    this.memIdempotency = /* @__PURE__ */ new Map();
  }
  async findPositionById(positionId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM investment_positions WHERE id = $1`,
        [positionId]
      );
      return res.rows[0] ? mapPositionRow(res.rows[0]) : null;
    }
    const found = this.memPositions.get(positionId);
    return found ? { ...found } : null;
  }
  async listUserPositions(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM investment_positions
          WHERE user_id = $1
          ORDER BY created_at DESC`,
        [userId]
      );
      return res.rows.map(mapPositionRow);
    }
    return Array.from(this.memPositions.values()).filter((p) => p.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((p) => ({ ...p }));
  }
  async listPositionEvents(positionId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM investment_events
          WHERE position_id = $1
          ORDER BY created_at DESC`,
        [positionId]
      );
      return res.rows.map(mapEventRow);
    }
    return this.memEvents.filter((e) => e.positionId === positionId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((e) => ({ ...e }));
  }
  async listUserEvents(userId, limit = 25) {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM investment_events
          WHERE user_id = $1
          ORDER BY created_at DESC
          LIMIT $2`,
        [userId, safeLimit]
      );
      return res.rows.map(mapEventRow);
    }
    return this.memEvents.filter((e) => e.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, safeLimit).map((e) => ({ ...e }));
  }
  async getCustomerOverview(userId) {
    const [wallet, kyc, positions, recentEvents] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
      this.listUserPositions(userId),
      this.listUserEvents(userId, 20)
    ]);
    const tierLimits = KYC_TIER_LIMITS[kyc.currentTier];
    const dailyUsedKobo = wallet ? await ledgerStore.getDailyOutgoingSpendKobo(wallet.id) : 0;
    const dailyCapKobo = tierLimits.dailyTransactionLimitNgn * 100;
    const allocationByAssetClassKobo = {
      ["TREASURY_BILL" /* TREASURY_BILL */]: 0,
      ["MONEY_MARKET" /* MONEY_MARKET */]: 0,
      ["SOVEREIGN_BOND" /* SOVEREIGN_BOND */]: 0,
      ["COMMERCIAL_PAPER" /* COMMERCIAL_PAPER */]: 0
    };
    let totalActivePrincipalKobo = 0;
    let totalRealizedYieldKobo = 0;
    let totalExpectedMaturityYieldKobo = 0;
    for (const pos of positions) {
      totalRealizedYieldKobo += pos.realizedYieldKobo;
      if (pos.status === "ACTIVE" /* ACTIVE */) {
        totalActivePrincipalKobo += pos.principalKobo;
        totalExpectedMaturityYieldKobo += pos.expectedMaturityYieldKobo;
        allocationByAssetClassKobo[pos.assetClass] += pos.principalKobo;
      }
    }
    return {
      executionStatus: getCapitalMarketsExecutionStatus(),
      hasActiveWallet: Boolean(wallet && wallet.status === "ACTIVE" /* ACTIVE */),
      kycTier: kyc.currentTier,
      walletBalanceKobo: wallet ? Math.max(0, wallet.balanceKobo - wallet.holdKobo) : 0,
      dailyOutgoingRemainingKobo: Math.max(0, dailyCapKobo - dailyUsedKobo),
      totalActivePrincipalKobo,
      totalRealizedYieldKobo,
      totalExpectedMaturityYieldKobo,
      allocationByAssetClassKobo,
      catalog: [...INVESTMENT_CATALOG],
      positions,
      recentEvents
    };
  }
  async subscribe(userId, input) {
    if (!isCapitalMarketsExecutionEnabled()) {
      throw new InvestmentDomainError(
        "Investment subscriptions are currently unavailable because external broker execution, settlement, and independent custody arrangements are not yet connected. Your NGN wallet was not debited.",
        503,
        "INVESTMENT_EXECUTION_UNAVAILABLE"
      );
    }
    const instrument = INVESTMENT_INSTRUMENT_MAP[input.instrumentCode.trim().toUpperCase()];
    if (!instrument) {
      throw new InvestmentDomainError(
        "Selected capital markets instrument is not available.",
        400,
        "UNKNOWN_INSTRUMENT"
      );
    }
    if (input.riskDisclosureAccepted !== true) {
      throw new InvestmentDomainError(
        "You must acknowledge the instrument risk disclosure before subscribing.",
        400,
        "RISK_DISCLOSURE_REQUIRED"
      );
    }
    const principalKobo = assertPositiveIntegerKobo(input.principalKobo, "Investment amount");
    const scopedIdemKey = input.idempotencyKey?.trim() ? `inv_sub:${userId}:${input.idempotencyKey.trim().slice(0, 120)}` : void 0;
    if (scopedIdemKey) {
      const existing = await this.findPositionByIdempotencyKey(scopedIdemKey);
      if (existing) {
        return { position: existing, idempotentReplay: true };
      }
    }
    const [wallet, kyc] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId)
    ]);
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new InvestmentDomainError(
        "Activate your NGN wallet before subscribing to capital market instruments.",
        403,
        "WALLET_REQUIRED"
      );
    }
    if (KYC_TIER_ORDER[kyc.currentTier] < KYC_TIER_ORDER[instrument.minKycTier]) {
      throw new InvestmentDomainError(
        `${instrument.name} requires ${instrument.minKycTier.replace("_", " ")} KYC verification.`,
        403,
        "KYC_TIER_INSUFFICIENT"
      );
    }
    if (principalKobo < instrument.minInvestmentKobo) {
      throw new InvestmentDomainError(
        `Minimum subscription for ${instrument.name} is \u20A6${(instrument.minInvestmentKobo / 100).toLocaleString("en-NG")}.`,
        400,
        "AMOUNT_BELOW_MINIMUM"
      );
    }
    if (principalKobo > instrument.maxInvestmentKobo) {
      throw new InvestmentDomainError(
        `Maximum subscription for ${instrument.name} is \u20A6${(instrument.maxInvestmentKobo / 100).toLocaleString("en-NG")}.`,
        400,
        "AMOUNT_ABOVE_MAXIMUM"
      );
    }
    const tierLimits = KYC_TIER_LIMITS[kyc.currentTier];
    const singleLimitKobo = tierLimits.singleTransactionLimitNgn * 100;
    const dailyLimitKobo = tierLimits.dailyTransactionLimitNgn * 100;
    if (principalKobo > singleLimitKobo) {
      throw new InvestmentDomainError(
        `Subscription exceeds your ${kyc.currentTier.replace("_", " ")} single-transaction limit of \u20A6${tierLimits.singleTransactionLimitNgn.toLocaleString("en-NG")}.`,
        422,
        "KYC_LIMIT_EXCEEDED"
      );
    }
    const dailyUsedKobo = await ledgerStore.getDailyOutgoingSpendKobo(wallet.id);
    if (dailyUsedKobo + principalKobo > dailyLimitKobo) {
      throw new InvestmentDomainError(
        `Subscription would exceed your ${kyc.currentTier.replace("_", " ")} daily outgoing limit of \u20A6${tierLimits.dailyTransactionLimitNgn.toLocaleString("en-NG")}.`,
        422,
        "KYC_LIMIT_EXCEEDED"
      );
    }
    const availableKobo = Math.max(0, wallet.balanceKobo - wallet.holdKobo);
    if (availableKobo < principalKobo) {
      throw new InvestmentDomainError(
        "Insufficient available NGN wallet balance for this investment subscription.",
        422,
        "INSUFFICIENT_FUNDS"
      );
    }
    const custodyAccount = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN
    );
    const positionId = CryptoService.generateId("inv");
    const reference = generatePositionReference();
    const now = /* @__PURE__ */ new Date();
    const nowIso = now.toISOString();
    const maturityDate = instrument.tenorDays > 0 ? new Date(now.getTime() + instrument.tenorDays * 24 * 60 * 60 * 1e3).toISOString() : null;
    const expectedMaturityYieldKobo = computeExpectedYieldKobo(
      principalKobo,
      instrument.indicativeApyBps,
      instrument.tenorDays
    );
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "INVESTMENT_SUBSCRIPTION" /* INVESTMENT_SUBSCRIPTION */,
      amountKobo: principalKobo,
      feeKobo: 0,
      narration: `${instrument.name} subscription (${reference})`,
      initiatedBy: userId,
      idempotencyKey: scopedIdemKey ? `led:${scopedIdemKey}` : void 0,
      metadata: {
        positionId,
        reference,
        instrumentCode: instrument.code,
        assetClass: instrument.assetClass
      },
      lines: [
        {
          accountId: wallet.id,
          direction: "DEBIT" /* DEBIT */,
          amountKobo: principalKobo,
          narration: `Invested in ${instrument.name} (${reference})`
        },
        {
          accountId: custodyAccount.id,
          direction: "CREDIT" /* CREDIT */,
          amountKobo: principalKobo,
          narration: `Capital markets custody allocation for ${reference}`
        }
      ]
    });
    const entity = {
      id: positionId,
      reference,
      userId,
      walletAccountId: wallet.id,
      instrumentCode: instrument.code,
      instrumentName: instrument.name,
      assetClass: instrument.assetClass,
      riskRating: instrument.riskRating,
      status: "ACTIVE" /* ACTIVE */,
      currency: "NGN",
      principalKobo,
      indicativeApyBps: instrument.indicativeApyBps,
      tenorDays: instrument.tenorDays,
      earlyExitFeeBps: instrument.earlyExitFeeBps,
      expectedMaturityYieldKobo,
      realizedYieldKobo: 0,
      earlyExitFeeKobo: 0,
      netPayoutKobo: null,
      riskDisclosureAcceptedAt: nowIso,
      subscriptionTransactionId: journal.transaction.id,
      redemptionTransactionId: null,
      maturityDate,
      redeemedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    const eventEntity = {
      id: CryptoService.generateId("ive"),
      positionId,
      userId,
      eventType: "SUBSCRIPTION" /* SUBSCRIPTION */,
      ledgerTransactionId: journal.transaction.id,
      amountKobo: principalKobo,
      feeKobo: 0,
      notes: `Subscribed to ${instrument.name} (${(instrument.indicativeApyBps / 100).toFixed(2)}% p.a. indicative)`,
      createdBy: userId,
      createdAt: nowIso
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO investment_positions (
          id, reference, user_id, wallet_account_id, instrument_code, instrument_name,
          asset_class, risk_rating, status, currency, principal_kobo, indicative_apy_bps,
          tenor_days, early_exit_fee_bps, expected_maturity_yield_kobo, realized_yield_kobo,
          early_exit_fee_kobo, net_payout_kobo, risk_disclosure_accepted_at,
          subscription_transaction_id, maturity_date, idempotency_key, created_at, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, 'NGN', $10, $11,
          $12, $13, $14, 0,
          0, NULL, $15,
          $16, $17, $18, $19, $19
        )`,
        [
          entity.id,
          entity.reference,
          entity.userId,
          entity.walletAccountId,
          entity.instrumentCode,
          entity.instrumentName,
          entity.assetClass,
          entity.riskRating,
          entity.status,
          entity.principalKobo,
          entity.indicativeApyBps,
          entity.tenorDays,
          entity.earlyExitFeeBps,
          entity.expectedMaturityYieldKobo,
          entity.riskDisclosureAcceptedAt,
          entity.subscriptionTransactionId,
          entity.maturityDate,
          scopedIdemKey || null,
          entity.createdAt
        ]
      );
      await query(
        `INSERT INTO investment_events (
          id, position_id, user_id, event_type, ledger_transaction_id,
          amount_kobo, fee_kobo, notes, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9)`,
        [
          eventEntity.id,
          eventEntity.positionId,
          eventEntity.userId,
          eventEntity.eventType,
          eventEntity.ledgerTransactionId,
          eventEntity.amountKobo,
          eventEntity.notes,
          eventEntity.createdBy,
          eventEntity.createdAt
        ]
      );
    } else {
      this.memPositions.set(entity.id, entity);
      this.memEvents.push(eventEntity);
      if (scopedIdemKey) {
        this.memIdempotency.set(scopedIdemKey, entity.id);
      }
    }
    await leadStore.recordAudit({
      level: "INFO",
      action: "INVESTMENT_SUBSCRIBED",
      actor: userId,
      targetId: positionId,
      details: {
        reference,
        instrumentCode: instrument.code,
        instrumentName: instrument.name,
        principalKobo
      }
    });
    return { position: entity, idempotentReplay: false };
  }
  async redeemPosition(userId, positionId, input) {
    const position = await this.findPositionById(positionId);
    if (!position || position.userId !== userId) {
      throw new InvestmentDomainError("Investment position not found.", 404, "POSITION_NOT_FOUND");
    }
    if (!isCapitalMarketsExecutionEnabled()) {
      throw new InvestmentDomainError(
        "Self-service investment redemption is currently unavailable because external settlement and custody rails are not connected. Your historical internal-ledger record remains preserved read-only; contact Treasury operations for reconciliation.",
        503,
        "INVESTMENT_REDEMPTION_UNAVAILABLE"
      );
    }
    const scopedIdemKey = input.idempotencyKey?.trim() ? `inv_red:${userId}:${positionId}:${input.idempotencyKey.trim().slice(0, 120)}` : void 0;
    if (position.status === "REDEEMED" /* REDEEMED */) {
      if (scopedIdemKey && await this.isRedemptionIdempotentMatch(positionId, scopedIdemKey)) {
        return { position, idempotentReplay: true };
      }
      throw new InvestmentDomainError(
        `Position ${position.reference} has already been redeemed.`,
        409,
        "POSITION_ALREADY_REDEEMED"
      );
    }
    const now = /* @__PURE__ */ new Date();
    const isLockedAndUnmatured = Boolean(position.maturityDate) && new Date(position.maturityDate).getTime() > now.getTime() && position.earlyExitFeeBps > 0;
    const earlyExitFeeKobo = isLockedAndUnmatured ? computeEarlyExitFeeKobo(position.principalKobo, position.earlyExitFeeBps) : 0;
    if (isLockedAndUnmatured && input.confirmEarlyExit !== true) {
      const feePct = (position.earlyExitFeeBps / 100).toFixed(2);
      const maturityLabel = new Date(position.maturityDate).toLocaleDateString("en-GB");
      throw new InvestmentDomainError(
        `This position matures on ${maturityLabel}. Confirm early liquidation to proceed with the ${feePct}% early-exit fee (\u20A6${(earlyExitFeeKobo / 100).toLocaleString("en-NG")}).`,
        409,
        "EARLY_EXIT_CONFIRMATION_REQUIRED"
      );
    }
    const isMatured = Boolean(position.maturityDate) && new Date(position.maturityDate).getTime() <= now.getTime();
    const maturityYieldKobo = isMatured ? Math.max(0, position.expectedMaturityYieldKobo - position.realizedYieldKobo) : 0;
    const netPayoutKobo = position.principalKobo + maturityYieldKobo - earlyExitFeeKobo;
    if (netPayoutKobo <= 0) {
      throw new InvestmentDomainError(
        "Net redemption payout must be greater than zero.",
        400,
        "INVALID_REDEMPTION_AMOUNT"
      );
    }
    const [custodyAccount, yieldExpenseAccount, feeAccount] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN)
    ]);
    const lines = [
      {
        accountId: custodyAccount.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: position.principalKobo,
        narration: `Release capital markets custody for ${position.reference}`
      }
    ];
    if (maturityYieldKobo > 0) {
      lines.push({
        accountId: yieldExpenseAccount.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: maturityYieldKobo,
        narration: `Maturity yield payout for ${position.reference}`
      });
    }
    lines.push({
      accountId: position.walletAccountId,
      direction: "CREDIT" /* CREDIT */,
      amountKobo: netPayoutKobo,
      narration: `${position.instrumentName} redemption payout (${position.reference})`
    });
    if (earlyExitFeeKobo > 0) {
      lines.push({
        accountId: feeAccount.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: earlyExitFeeKobo,
        narration: `Early liquidation fee for ${position.reference}`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "INVESTMENT_REDEMPTION" /* INVESTMENT_REDEMPTION */,
      amountKobo: netPayoutKobo,
      feeKobo: earlyExitFeeKobo,
      narration: `${position.instrumentName} redemption (${position.reference})`,
      initiatedBy: userId,
      idempotencyKey: scopedIdemKey ? `led:${scopedIdemKey}` : void 0,
      metadata: {
        positionId: position.id,
        reference: position.reference,
        principalKobo: position.principalKobo,
        maturityYieldKobo,
        earlyExitFeeKobo,
        netPayoutKobo
      },
      lines
    });
    const nowIso = now.toISOString();
    const updated = {
      ...position,
      status: "REDEEMED" /* REDEEMED */,
      realizedYieldKobo: position.realizedYieldKobo + maturityYieldKobo,
      earlyExitFeeKobo,
      netPayoutKobo,
      redemptionTransactionId: journal.transaction.id,
      redeemedAt: nowIso,
      updatedAt: nowIso
    };
    const eventEntity = {
      id: CryptoService.generateId("ive"),
      positionId: position.id,
      userId,
      eventType: "REDEMPTION" /* REDEMPTION */,
      ledgerTransactionId: journal.transaction.id,
      amountKobo: netPayoutKobo,
      feeKobo: earlyExitFeeKobo,
      notes: isLockedAndUnmatured ? `Early liquidation settled to wallet (fee \u20A6${(earlyExitFeeKobo / 100).toLocaleString("en-NG")})` : "Position redeemed to NGN wallet",
      createdBy: userId,
      createdAt: nowIso
    };
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE investment_positions
            SET status = 'REDEEMED',
                realized_yield_kobo = $2,
                early_exit_fee_kobo = $3,
                net_payout_kobo = $4,
                redemption_transaction_id = $5,
                redeemed_at = $6,
                updated_at = $6
          WHERE id = $1`,
        [
          updated.id,
          updated.realizedYieldKobo,
          updated.earlyExitFeeKobo,
          updated.netPayoutKobo,
          updated.redemptionTransactionId,
          nowIso
        ]
      );
      await query(
        `INSERT INTO investment_events (
          id, position_id, user_id, event_type, ledger_transaction_id,
          amount_kobo, fee_kobo, notes, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          eventEntity.id,
          eventEntity.positionId,
          eventEntity.userId,
          eventEntity.eventType,
          eventEntity.ledgerTransactionId,
          eventEntity.amountKobo,
          eventEntity.feeKobo,
          eventEntity.notes,
          eventEntity.createdBy,
          eventEntity.createdAt
        ]
      );
    } else {
      this.memPositions.set(updated.id, updated);
      this.memEvents.push(eventEntity);
      if (scopedIdemKey) {
        this.memIdempotency.set(scopedIdemKey, updated.id);
      }
    }
    await leadStore.recordAudit({
      level: "INFO",
      action: "INVESTMENT_REDEEMED",
      actor: userId,
      targetId: position.id,
      details: {
        reference: position.reference,
        netPayoutKobo,
        earlyExitFeeKobo
      }
    });
    return { position: updated, idempotentReplay: false };
  }
  async distributeYield(positionId, amountKobo, notes, actor) {
    const cleanNotes = notes.trim();
    if (cleanNotes.length < 4) {
      throw new InvestmentDomainError(
        "A distribution memo (min 4 characters) is required.",
        400,
        "DISTRIBUTION_MEMO_REQUIRED"
      );
    }
    const yieldKobo = assertPositiveIntegerKobo(amountKobo, "Yield distribution amount");
    const position = await this.findPositionById(positionId);
    if (!position) {
      throw new InvestmentDomainError("Investment position not found.", 404, "POSITION_NOT_FOUND");
    }
    if (position.status !== "ACTIVE" /* ACTIVE */) {
      throw new InvestmentDomainError(
        `Cannot distribute yield to ${position.status} position ${position.reference}.`,
        409,
        "POSITION_NOT_ACTIVE"
      );
    }
    const yieldExpenseAccount = await ledgerStore.getSystemAccountByCode(
      SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN
    );
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "INVESTMENT_YIELD" /* INVESTMENT_YIELD */,
      amountKobo: yieldKobo,
      feeKobo: 0,
      narration: `Investment yield distribution (${position.reference}): ${cleanNotes}`,
      initiatedBy: actor,
      metadata: {
        positionId: position.id,
        reference: position.reference,
        instrumentCode: position.instrumentCode
      },
      lines: [
        {
          accountId: yieldExpenseAccount.id,
          direction: "DEBIT" /* DEBIT */,
          amountKobo: yieldKobo,
          narration: `Yield payout expense for ${position.reference}`
        },
        {
          accountId: position.walletAccountId,
          direction: "CREDIT" /* CREDIT */,
          amountKobo: yieldKobo,
          narration: `Coupon / yield distribution for ${position.instrumentName} (${position.reference})`
        }
      ]
    });
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const updated = {
      ...position,
      realizedYieldKobo: position.realizedYieldKobo + yieldKobo,
      updatedAt: nowIso
    };
    const eventEntity = {
      id: CryptoService.generateId("ive"),
      positionId: position.id,
      userId: position.userId,
      eventType: "YIELD_DISTRIBUTION" /* YIELD_DISTRIBUTION */,
      ledgerTransactionId: journal.transaction.id,
      amountKobo: yieldKobo,
      feeKobo: 0,
      notes: cleanNotes,
      createdBy: actor,
      createdAt: nowIso
    };
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE investment_positions
            SET realized_yield_kobo = $2,
                updated_at = $3
          WHERE id = $1`,
        [updated.id, updated.realizedYieldKobo, nowIso]
      );
      await query(
        `INSERT INTO investment_events (
          id, position_id, user_id, event_type, ledger_transaction_id,
          amount_kobo, fee_kobo, notes, created_by, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9)`,
        [
          eventEntity.id,
          eventEntity.positionId,
          eventEntity.userId,
          eventEntity.eventType,
          eventEntity.ledgerTransactionId,
          eventEntity.amountKobo,
          eventEntity.notes,
          eventEntity.createdBy,
          eventEntity.createdAt
        ]
      );
    } else {
      this.memPositions.set(updated.id, updated);
      this.memEvents.push(eventEntity);
    }
    await leadStore.recordAudit({
      level: "INFO",
      action: "INVESTMENT_YIELD_DISTRIBUTED",
      actor,
      targetId: position.id,
      details: {
        reference: position.reference,
        yieldKobo,
        notes: cleanNotes
      }
    });
    return { position: updated, event: eventEntity };
  }
  async getAdminInvestmentsSummary() {
    let positions;
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM investment_positions ORDER BY created_at DESC LIMIT 100`
      );
      positions = res.rows.map(mapPositionRow);
    } else {
      positions = Array.from(this.memPositions.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 100).map((p) => ({ ...p }));
    }
    const [custodyGl, yieldExpenseGl] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_CUSTODY_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INVESTMENT_YIELD_EXPENSE_NGN)
    ]);
    let activePositionCount = 0;
    let redeemedPositionCount = 0;
    let totalActivePrincipalKobo = 0;
    let totalRealizedYieldKobo = 0;
    if (isDatabaseConfigured()) {
      const aggRes = await query(`
        SELECT
          COUNT(*) FILTER (WHERE status = 'ACTIVE') AS active_count,
          COUNT(*) FILTER (WHERE status = 'REDEEMED') AS redeemed_count,
          COALESCE(SUM(principal_kobo) FILTER (WHERE status = 'ACTIVE'), 0) AS active_principal,
          COALESCE(SUM(realized_yield_kobo), 0) AS total_realized_yield
        FROM investment_positions
      `);
      const row = aggRes.rows[0];
      activePositionCount = Number(row?.active_count || 0);
      redeemedPositionCount = Number(row?.redeemed_count || 0);
      totalActivePrincipalKobo = Number(row?.active_principal || 0);
      totalRealizedYieldKobo = Number(row?.total_realized_yield || 0);
    } else {
      for (const p of this.memPositions.values()) {
        totalRealizedYieldKobo += p.realizedYieldKobo;
        if (p.status === "ACTIVE" /* ACTIVE */) {
          activePositionCount += 1;
          totalActivePrincipalKobo += p.principalKobo;
        } else {
          redeemedPositionCount += 1;
        }
      }
    }
    return {
      activePositionCount,
      redeemedPositionCount,
      totalActivePrincipalKobo,
      totalRealizedYieldKobo,
      custodyGlKobo: custodyGl.balanceKobo,
      yieldExpenseGlKobo: yieldExpenseGl.balanceKobo,
      isReconciled: custodyGl.balanceKobo === totalActivePrincipalKobo,
      positions
    };
  }
  async findPositionByIdempotencyKey(scopedKey) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM investment_positions WHERE idempotency_key = $1`,
        [scopedKey]
      );
      return res.rows[0] ? mapPositionRow(res.rows[0]) : null;
    }
    const existingId = this.memIdempotency.get(scopedKey);
    if (!existingId) return null;
    const found = this.memPositions.get(existingId);
    return found ? { ...found } : null;
  }
  async isRedemptionIdempotentMatch(positionId, scopedKey) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT id FROM ledger_transactions WHERE idempotency_key = $1`,
        [`led:${scopedKey}`]
      );
      return Boolean(res.rows[0]);
    }
    return this.memIdempotency.get(scopedKey) === positionId;
  }
};
var investmentStore = new InvestmentStoreService();

// server/routes/adminLedger.ts
var adminLedgerRouter = (0, import_express10.Router)();
function adminLedgerMutationRateLimiter(action, maxRequests, maxRequestsEnvVar) {
  return createDistributedRateLimiter({
    scope: `admin:${action}`,
    windowMs: 15 * 60 * 1e3,
    maxRequests,
    windowMsEnvVar: "RATE_LIMIT_ADMIN_LEDGER_WINDOW_MS",
    maxRequestsEnvVar,
    keyGenerator: buildUserOrHashedIpSubject,
    errorCode: "ADMIN_LEDGER_RATE_LIMITED",
    failureMode: "fail-closed",
    message: "Too many treasury ledger mutation requests. Please wait a few minutes before retrying."
  });
}
var VALID_TX_TYPES = new Set(Object.values(LedgerTransactionType));
adminLedgerRouter.post(
  "/auth/verify",
  adminAuthVerifyRateLimiter,
  async (req, res, next) => {
    try {
      const policy = getAdminBreakGlassPolicySummary();
      const rbacFinance = await resolveFinanceRbacSessionDetailed(req, res);
      if (rbacFinance.status === "authorized") {
        return res.json({
          success: true,
          message: "Treasury & ledger session authenticated via RBAC.",
          data: {
            authenticated: true,
            role: rbacFinance.role,
            environment: process.env.NODE_ENV || "development",
            breakGlassAvailable: policy.breakGlassAvailable
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const { adminKey } = req.body || {};
      const headerKey = req.headers["x-admin-key"];
      const token = typeof adminKey === "string" ? adminKey.trim() : typeof headerKey === "string" ? headerKey.trim() : "";
      if (rbacFinance.status === "forbidden" && !token) {
        await recordAdminAccessDenied(
          req,
          rbacFinance.userId,
          rbacFinance.roles,
          "TRANSACTION_REVIEW" /* TRANSACTION_REVIEW */
        );
        return res.status(403).json({
          success: false,
          message: "Access forbidden: requires TRANSACTION_REVIEW permission.",
          error: { code: "INSUFFICIENT_PERMISSIONS" },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const bg = await authorizeAdminApiKeyBreakGlass(req, "general", {
        providedKey: token,
        action: "ledger:auth:verify"
      });
      if (bg.status === "unconfigured") {
        return res.status(503).json({
          success: false,
          message: "Treasury & ledger oversight access is not configured.",
          data: { authenticated: false, breakGlassAvailable: false },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status === "forbidden") {
        return res.status(403).json({
          success: false,
          message: bg.message,
          error: { code: bg.code },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status !== "authorized") {
        return res.status(401).json({
          success: false,
          message: "Invalid credentials for Beyond Financials ledger oversight.",
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      return res.json({
        success: true,
        message: "Treasury session authenticated.",
        data: {
          authenticated: true,
          role: "FINANCE_ADMIN",
          environment: process.env.NODE_ENV || "development",
          breakGlassAvailable: policy.breakGlassAvailable
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.get(
  "/trial-balance",
  ledgerReadAuthMiddleware,
  async (_req, res, next) => {
    try {
      const report = await ledgerStore.getTrialBalance();
      return res.json({
        success: true,
        data: report,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.get(
  "/accounts",
  ledgerReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim() : void 0;
      const onlyCustomer = req.query.onlyCustomer === "true";
      const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
      const accounts = await ledgerStore.listAllAccounts({ q, onlyCustomer, limit });
      return res.json({
        success: true,
        data: { accounts },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.get(
  "/transactions",
  ledgerReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const rawType = typeof req.query.type === "string" ? req.query.type.trim().toUpperCase() : "ALL";
      const type = rawType === "ALL" ? "ALL" : VALID_TX_TYPES.has(rawType) ? rawType : "ALL";
      const accountId = typeof req.query.accountId === "string" ? req.query.accountId.trim() : void 0;
      const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 40;
      const transactions = await ledgerStore.listAllTransactions({ type, accountId, limit });
      return res.json({
        success: true,
        data: { transactions },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/settlement/credit",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-settlement-credit",
    60,
    "RATE_LIMIT_ADMIN_LEDGER_SETTLEMENT_MAX"
  ),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const targetId = typeof body.accountId === "string" && body.accountId.trim() ? body.accountId.trim() : typeof body.userId === "string" && body.userId.trim() ? body.userId.trim() : "";
      if (!targetId) {
        throw new AppError("Target customer accountId or userId is required.", 400, "VALIDATION_ERROR");
      }
      const amountKobo = parseAmountToKobo(body, "amount");
      const narration = typeof body.narration === "string" && body.narration.trim() ? body.narration.trim().slice(0, 200) : "Verified Settlement Wallet Credit";
      const externalReference = typeof body.externalReference === "string" ? body.externalReference.trim().slice(0, 100) : void 0;
      const headerIdemp = req.headers["idempotency-key"];
      const idempotencyKey = typeof headerIdemp === "string" && headerIdemp.trim() ? headerIdemp.trim() : typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : void 0;
      try {
        const result = await ledgerStore.creditCustomerWalletFromSettlement(
          targetId,
          { amountKobo, narration, externalReference, idempotencyKey },
          req.adminActor || "FINANCE"
        );
        const targetUserId = typeof result.transaction.metadata?.targetUserId === "string" ? result.transaction.metadata.targetUserId : null;
        if (!result.idempotentReplay && targetUserId) {
          await customerNotificationStore.dispatch({
            userId: targetUserId,
            category: "WALLET" /* WALLET */,
            severity: "SUCCESS" /* SUCCESS */,
            title: "Wallet Settlement Credit Posted",
            message: `Your NGN wallet was credited with ${formatNairaFromKobo(amountKobo)}. Narration: ${narration}.`,
            actionUrl: "/app/statements",
            reference: result.transaction.reference,
            email: {
              kind: "receipt",
              amountKobo,
              directionLabel: "Wallet Settlement Credit",
              counterparty: narration,
              idempotencyKey: `settle-cr:${result.transaction.id}`
            }
          });
        }
        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay ? "Settlement credit already posted for this idempotency key." : "Settlement credit posted to customer wallet.",
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to post settlement credit.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "ACCOUNT_NOT_FOUND");
        if (msg.includes("maximum balance limit")) throw new AppError(msg, 422, "KYC_LIMIT_EXCEEDED");
        throw new AppError(msg, 400, "SETTLEMENT_CREDIT_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/settlement/debit",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-settlement-debit",
    60,
    "RATE_LIMIT_ADMIN_LEDGER_SETTLEMENT_MAX"
  ),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const targetId = typeof body.accountId === "string" && body.accountId.trim() ? body.accountId.trim() : typeof body.userId === "string" && body.userId.trim() ? body.userId.trim() : "";
      if (!targetId) {
        throw new AppError("Target customer accountId or userId is required.", 400, "VALIDATION_ERROR");
      }
      const amountKobo = parseAmountToKobo(body, "amount");
      let feeKobo = 0;
      if (body.feeKobo !== void 0 && body.feeKobo !== null && Number(body.feeKobo) !== 0) {
        const rawFee = Number(body.feeKobo);
        if (!Number.isSafeInteger(rawFee) || rawFee < 0) {
          throw new AppError("feeKobo must be a non-negative whole kobo integer.", 400, "INVALID_FEE");
        }
        feeKobo = rawFee;
      } else if (body.feeNgn !== void 0 && body.feeNgn !== null && String(body.feeNgn).trim() !== "" && Number(body.feeNgn) !== 0) {
        feeKobo = parseAmountToKobo({ amountNgn: body.feeNgn }, "fee");
      }
      const narration = typeof body.narration === "string" && body.narration.trim() ? body.narration.trim().slice(0, 200) : "Verified Settlement Payout Debit";
      const externalReference = typeof body.externalReference === "string" ? body.externalReference.trim().slice(0, 100) : void 0;
      const headerIdemp = req.headers["idempotency-key"];
      const idempotencyKey = typeof headerIdemp === "string" && headerIdemp.trim() ? headerIdemp.trim() : typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : void 0;
      try {
        const result = await ledgerStore.debitCustomerWalletToSettlement(
          targetId,
          { amountKobo, feeKobo, narration, externalReference, idempotencyKey },
          req.adminActor || "FINANCE"
        );
        const targetUserId = typeof result.transaction.metadata?.targetUserId === "string" ? result.transaction.metadata.targetUserId : null;
        if (!result.idempotentReplay && targetUserId) {
          const totalDebitKobo = amountKobo + feeKobo;
          await customerNotificationStore.dispatch({
            userId: targetUserId,
            category: "WALLET" /* WALLET */,
            severity: "INFO" /* INFO */,
            title: "Wallet Settlement Debit Posted",
            message: `Your NGN wallet was debited ${formatNairaFromKobo(totalDebitKobo)}. Narration: ${narration}.`,
            actionUrl: "/app/statements",
            reference: result.transaction.reference,
            email: {
              kind: "receipt",
              amountKobo: totalDebitKobo,
              directionLabel: "Wallet Settlement Debit",
              counterparty: narration,
              idempotencyKey: `settle-dr:${result.transaction.id}`
            }
          });
        }
        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay ? "Settlement debit already posted for this idempotency key." : "Settlement debit posted from customer wallet.",
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to post settlement debit.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "ACCOUNT_NOT_FOUND");
        if (msg.includes("Insufficient available balance")) throw new AppError(msg, 422, "INSUFFICIENT_FUNDS");
        throw new AppError(msg, 400, "SETTLEMENT_DEBIT_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/transactions/:transactionId/reverse",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter("ledger-reverse", 30, "RATE_LIMIT_ADMIN_LEDGER_REVERSE_MAX"),
  async (req, res, next) => {
    try {
      const { transactionId } = req.params;
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (reason.length < 5) {
        throw new AppError(
          "A compliance/finance reversal reason (at least 5 characters) is required.",
          400,
          "REVERSAL_REASON_REQUIRED"
        );
      }
      const headerIdemp = req.headers["idempotency-key"];
      const idempotencyKey = typeof headerIdemp === "string" && headerIdemp.trim() ? headerIdemp.trim() : typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey.trim() : void 0;
      try {
        const result = await ledgerStore.reverseTransaction(
          transactionId,
          { reason, idempotencyKey },
          req.adminActor || "FINANCE"
        );
        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay ? "Reversal was already posted for this transaction." : "Compensating reversal journal posted.",
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to reverse transaction.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "TRANSACTION_NOT_FOUND");
        if (msg.includes("already been reversed")) throw new AppError(msg, 409, "ALREADY_REVERSED");
        throw new AppError(msg, 400, "REVERSAL_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.patch(
  "/accounts/:accountId/status",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-account-status",
    60,
    "RATE_LIMIT_ADMIN_LEDGER_STATUS_MAX"
  ),
  async (req, res, next) => {
    try {
      const { accountId } = req.params;
      const status = typeof req.body?.status === "string" ? req.body.status.trim().toUpperCase() : "";
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (status !== "ACTIVE" /* ACTIVE */ && status !== "FROZEN" /* FROZEN */) {
        throw new AppError("Status must be ACTIVE or FROZEN.", 400, "INVALID_ACCOUNT_STATUS");
      }
      if (reason.length < 4) {
        throw new AppError("A short operational reason (min 4 characters) is required.", 400, "REASON_REQUIRED");
      }
      try {
        const updated = await ledgerStore.setAccountStatus(
          accountId,
          status,
          reason,
          req.adminActor || "FINANCE"
        );
        return res.json({
          success: true,
          message: `Wallet status updated to ${status}.`,
          data: { account: updated },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to update wallet status.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "ACCOUNT_NOT_FOUND");
        throw new AppError(msg, 400, "ACCOUNT_STATUS_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.get(
  "/payouts",
  ledgerReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "ALL";
      const status = rawStatus === "PENDING_REVIEW" /* PENDING_REVIEW */ || rawStatus === "SETTLED" /* SETTLED */ || rawStatus === "REJECTED" /* REJECTED */ ? rawStatus : "ALL";
      const [payouts, webhooks, totalVaultBalancesKobo, custodyAccount] = await Promise.all([
        payoutStore.listAllPayouts({ status, limit: 50 }),
        payoutStore.listRecentWebhooks(20),
        savingsStore.getTotalSavingsCustodyKobo(),
        ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SAVINGS_CUSTODY_NGN)
      ]);
      return res.json({
        success: true,
        data: {
          payouts,
          webhooks,
          savingsReconciliation: {
            vaultSumKobo: totalVaultBalancesKobo,
            custodyGlKobo: custodyAccount.balanceKobo,
            deltaKobo: custodyAccount.balanceKobo - totalVaultBalancesKobo,
            isReconciled: custodyAccount.balanceKobo === totalVaultBalancesKobo
          }
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/payouts/:payoutId/settle",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-payout-settle",
    60,
    "RATE_LIMIT_ADMIN_LEDGER_PAYOUT_MAX"
  ),
  async (req, res, next) => {
    try {
      const externalReference = typeof req.body?.externalReference === "string" ? req.body.externalReference.trim() : "";
      if (externalReference.length < 4) {
        throw new AppError(
          "External bank/NIP settlement reference (min 4 characters) is required.",
          400,
          "EXTERNAL_REFERENCE_REQUIRED"
        );
      }
      try {
        const result = await payoutStore.settlePayoutRequest(
          req.params.payoutId,
          { externalReference },
          req.adminActor || "FINANCE"
        );
        await customerNotificationStore.dispatch({
          userId: result.payout.userId,
          category: "WALLET" /* WALLET */,
          severity: "SUCCESS" /* SUCCESS */,
          title: "External Bank Payout Settled",
          message: `Your payout of ${formatNairaFromKobo(result.payout.amountKobo)} to ${result.payout.destinationAccountName} (${result.payout.bankName}) has been settled. Bank ref: ${externalReference}.`,
          actionUrl: "/app/payouts",
          reference: result.payout.reference,
          email: {
            kind: "receipt",
            amountKobo: result.payout.amountKobo,
            directionLabel: "External Bank Payout Settled",
            counterparty: `${result.payout.destinationAccountName} \xB7 ${result.payout.bankName} (Ref: ${externalReference})`,
            idempotencyKey: `payout-settled:${result.payout.id}`
          }
        });
        return res.json({
          success: true,
          message: `Payout ${result.payout.reference} settled (Ref: ${externalReference}).`,
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to settle payout.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "PAYOUT_NOT_FOUND");
        if (msg.includes("already")) throw new AppError(msg, 409, "PAYOUT_ALREADY_PROCESSED");
        throw new AppError(msg, 400, "PAYOUT_SETTLE_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/payouts/:payoutId/reject",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-payout-reject",
    60,
    "RATE_LIMIT_ADMIN_LEDGER_PAYOUT_MAX"
  ),
  async (req, res, next) => {
    try {
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      if (reason.length < 5) {
        throw new AppError(
          "A rejection reason (min 5 characters) is required.",
          400,
          "REJECTION_REASON_REQUIRED"
        );
      }
      try {
        const result = await payoutStore.rejectPayoutRequest(
          req.params.payoutId,
          { reason },
          req.adminActor || "FINANCE"
        );
        const refundedWallet = await ledgerStore.findCustomerWallet(result.payout.userId);
        const availableBalanceKobo = refundedWallet ? Math.max(0, refundedWallet.balanceKobo - refundedWallet.holdKobo) : void 0;
        await customerNotificationStore.dispatch({
          userId: result.payout.userId,
          category: "WALLET" /* WALLET */,
          severity: "WARNING" /* WARNING */,
          title: "External Bank Payout Refunded",
          message: `Your payout request ${result.payout.reference} for ${formatNairaFromKobo(result.payout.amountKobo)} could not be completed and was refunded to your NGN wallet. Reason: ${reason}.`,
          actionUrl: "/app/payouts",
          reference: result.payout.reference,
          email: {
            kind: "alert",
            statusLabel: "Payout Rejected & Refunded",
            availableBalanceKobo,
            idempotencyKey: `payout-rejected:${result.payout.id}`
          }
        });
        return res.json({
          success: true,
          message: `Payout ${result.payout.reference} rejected and funds refunded to customer wallet.`,
          data: result,
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to reject payout.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "PAYOUT_NOT_FOUND");
        if (msg.includes("already")) throw new AppError(msg, 409, "PAYOUT_ALREADY_PROCESSED");
        throw new AppError(msg, 400, "PAYOUT_REJECT_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.get(
  "/bills",
  ledgerReadAuthMiddleware,
  async (_req, res, next) => {
    try {
      const summary = await billStore.getAdminBillsSummary();
      return res.json({
        success: true,
        data: summary,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/bills/:billId/refund",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-bill-refund",
    30,
    "RATE_LIMIT_ADMIN_LEDGER_REFUND_MAX"
  ),
  async (req, res, next) => {
    try {
      const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
      const result = await billStore.refundBillPayment(
        req.params.billId,
        reason,
        req.adminActor || "FINANCE"
      );
      await customerNotificationStore.dispatch({
        userId: result.bill.userId,
        category: "BILLS" /* BILLS */,
        severity: "INFO" /* INFO */,
        title: "Utility Bill Refunded",
        message: `${formatNairaFromKobo(result.bill.totalDebitKobo)} for ${result.bill.billerName} (${result.bill.reference}) has been refunded to your NGN wallet.`,
        actionUrl: "/app/bills",
        reference: result.bill.reference,
        email: {
          kind: "receipt",
          amountKobo: result.bill.totalDebitKobo,
          directionLabel: "Utility Bill Refund Credit",
          counterparty: `${result.bill.billerName} \xB7 ${reason}`,
          idempotencyKey: `bill-refund:${result.bill.id}`
        }
      });
      return res.json({
        success: true,
        message: `Bill ${result.bill.reference} refunded to customer wallet.`,
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      if (error instanceof BillDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);
adminLedgerRouter.get(
  "/investments",
  ledgerReadAuthMiddleware,
  async (_req, res, next) => {
    try {
      const summary = await investmentStore.getAdminInvestmentsSummary();
      return res.json({
        success: true,
        data: summary,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
adminLedgerRouter.post(
  "/investments/:positionId/distribute-yield",
  financeAuthMiddleware,
  adminLedgerMutationRateLimiter(
    "ledger-yield-distribute",
    30,
    "RATE_LIMIT_ADMIN_LEDGER_YIELD_MAX"
  ),
  async (req, res, next) => {
    try {
      const amountKobo = parseAmountToKobo(req.body || {}, "yield distribution");
      const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
      const result = await investmentStore.distributeYield(
        req.params.positionId,
        amountKobo,
        notes,
        req.adminActor || "FINANCE"
      );
      await customerNotificationStore.dispatch({
        userId: result.position.userId,
        category: "INVESTMENTS" /* INVESTMENTS */,
        severity: "SUCCESS" /* SUCCESS */,
        title: "Investment Yield Credited",
        message: `Yield payout of ${formatNairaFromKobo(amountKobo)} from ${result.position.instrumentName} (${result.position.reference}) was credited to your NGN wallet.`,
        actionUrl: "/app/investments",
        reference: result.position.reference,
        email: {
          kind: "receipt",
          amountKobo,
          directionLabel: "Capital Markets Yield Credit",
          counterparty: `${result.position.instrumentName} \xB7 ${notes || "Coupon Distribution"}`,
          idempotencyKey: `inv-yield:${result.event.id}`
        }
      });
      return res.json({
        success: true,
        message: `Yield distributed on position ${result.position.reference}.`,
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      if (error instanceof InvestmentDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);

// server/routes/savings.ts
var import_express11 = require("express");
var savingsRouter = (0, import_express11.Router)();
var savingsVaultCreateRateLimiter = createDistributedRateLimiter({
  scope: "savings:vault-create",
  windowMs: 60 * 60 * 1e3,
  maxRequests: 10,
  windowMsEnvVar: "RATE_LIMIT_SAVINGS_CREATE_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_SAVINGS_CREATE_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "SAVINGS_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many savings vault creation requests. Please wait before creating another vault."
});
var savingsDepositRateLimiter = createDistributedRateLimiter({
  scope: "savings:deposit",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 20,
  windowMsEnvVar: "RATE_LIMIT_SAVINGS_DEPOSIT_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_SAVINGS_DEPOSIT_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "SAVINGS_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many savings deposit requests. Please wait a few minutes before retrying."
});
var savingsWithdrawRateLimiter = createDistributedRateLimiter({
  scope: "savings:withdraw",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 15,
  windowMsEnvVar: "RATE_LIMIT_SAVINGS_WITHDRAW_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_SAVINGS_WITHDRAW_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "SAVINGS_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many savings withdrawal requests. Please wait a few minutes before retrying."
});
var savingsVaultCloseRateLimiter = createDistributedRateLimiter({
  scope: "savings:vault-close",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 15,
  windowMsEnvVar: "RATE_LIMIT_SAVINGS_CLOSE_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_SAVINGS_CLOSE_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "SAVINGS_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many vault closure requests. Please wait a few minutes before retrying."
});
savingsRouter.use(requireAuth);
function readIdempotencyKey2(req) {
  const headerKey = req.headers["idempotency-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === "string" && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return void 0;
}
savingsRouter.get(
  "/overview",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const overview = await savingsStore.getSavingsOverview(req.user.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
savingsRouter.post(
  "/vaults",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  savingsVaultCreateRateLimiter,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const category = typeof body.category === "string" ? body.category.trim() : "General";
      const rawType = typeof body.vaultType === "string" ? body.vaultType.trim().toUpperCase() : "FLEXIBLE";
      const vaultType = rawType === "LOCKED" /* LOCKED */ ? "LOCKED" /* LOCKED */ : "FLEXIBLE" /* FLEXIBLE */;
      let targetKobo = null;
      if (body.targetKobo !== void 0 && body.targetKobo !== null && body.targetKobo !== "" || body.targetNgn !== void 0 && body.targetNgn !== null && String(body.targetNgn).trim() !== "") {
        targetKobo = parseAmountToKobo(
          { amountKobo: body.targetKobo, amountNgn: body.targetNgn },
          "target"
        );
      }
      const lockUntil = typeof body.lockUntil === "string" && body.lockUntil.trim() ? body.lockUntil.trim() : null;
      try {
        const vault = await savingsStore.createVault(req.user.id, {
          name,
          category,
          vaultType,
          targetKobo,
          lockUntil
        });
        const overview = await savingsStore.getSavingsOverview(req.user.id);
        return res.status(201).json({
          success: true,
          message: `Savings vault "${vault.name}" created.`,
          data: { vault, overview },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to create savings vault.";
        throw new AppError(msg, 400, "VAULT_CREATE_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
savingsRouter.post(
  "/vaults/:vaultId/deposit",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  savingsDepositRateLimiter,
  async (req, res, next) => {
    try {
      const { vaultId } = req.params;
      const body = req.body || {};
      const amountKobo = parseAmountToKobo(body, "amount");
      const narration = typeof body.narration === "string" ? body.narration.trim() : void 0;
      const idempotencyKey = readIdempotencyKey2(req);
      try {
        const result = await savingsStore.depositToVault(req.user.id, vaultId, {
          amountKobo,
          narration,
          idempotencyKey
        });
        const overview = await savingsStore.getSavingsOverview(req.user.id);
        if (!result.journal.idempotentReplay) {
          await customerNotificationStore.dispatch({
            userId: req.user.id,
            category: "SAVINGS" /* SAVINGS */,
            severity: "SUCCESS" /* SUCCESS */,
            title: "Savings Vault Funded",
            message: `Moved ${formatNairaFromKobo(amountKobo)} into "${result.vault.name}".`,
            actionUrl: "/app/savings",
            reference: result.journal.transaction.reference,
            email: {
              kind: "receipt",
              amountKobo,
              directionLabel: "Wallet Debit (Savings Vault Deposit)",
              counterparty: result.vault.name,
              idempotencyKey: `savings-dep:${result.journal.transaction.id}`
            }
          });
        }
        return res.status(result.journal.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.journal.idempotentReplay ? "Vault deposit already processed for this idempotency key." : `Funded "${result.vault.name}" successfully.`,
          data: {
            vault: result.vault,
            transaction: result.journal.transaction,
            idempotentReplay: result.journal.idempotentReplay,
            overview
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to deposit into savings vault.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "VAULT_NOT_FOUND");
        if (msg.includes("Insufficient available balance")) {
          throw new AppError(msg, 422, "INSUFFICIENT_FUNDS");
        }
        throw new AppError(msg, 400, "VAULT_DEPOSIT_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
savingsRouter.post(
  "/vaults/:vaultId/withdraw",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  savingsWithdrawRateLimiter,
  async (req, res, next) => {
    try {
      const { vaultId } = req.params;
      const body = req.body || {};
      const amountKobo = parseAmountToKobo(body, "amount");
      const narration = typeof body.narration === "string" ? body.narration.trim() : void 0;
      const confirmEarlyBreak = Boolean(body.confirmEarlyBreak);
      const idempotencyKey = readIdempotencyKey2(req);
      try {
        const result = await savingsStore.withdrawFromVault(req.user.id, vaultId, {
          amountKobo,
          narration,
          confirmEarlyBreak,
          idempotencyKey
        });
        const overview = await savingsStore.getSavingsOverview(req.user.id);
        if (!result.journal.idempotentReplay) {
          const netCreditKobo = Math.max(0, amountKobo - result.penaltyKobo);
          await customerNotificationStore.dispatch({
            userId: req.user.id,
            category: "SAVINGS" /* SAVINGS */,
            severity: result.penaltyKobo > 0 ? "WARNING" /* WARNING */ : "INFO" /* INFO */,
            title: "Savings Withdrawal Posted",
            message: result.penaltyKobo > 0 ? `Withdrew ${formatNairaFromKobo(amountKobo)} from "${result.vault.name}" (early-break fee ${formatNairaFromKobo(result.penaltyKobo)} applied).` : `Withdrew ${formatNairaFromKobo(amountKobo)} from "${result.vault.name}" to your NGN wallet.`,
            actionUrl: "/app/savings",
            reference: result.journal.transaction.reference,
            email: {
              kind: "receipt",
              amountKobo: netCreditKobo,
              directionLabel: "Wallet Credit (Savings Vault Withdrawal)",
              counterparty: result.vault.name,
              idempotencyKey: `savings-wd:${result.journal.transaction.id}`
            }
          });
        }
        return res.status(result.journal.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.journal.idempotentReplay ? "Vault withdrawal already processed for this idempotency key." : result.penaltyKobo > 0 ? `Withdrew from "${result.vault.name}" with early-break fee applied.` : `Withdrew from "${result.vault.name}" to your NGN wallet.`,
          data: {
            vault: result.vault,
            transaction: result.journal.transaction,
            penaltyKobo: result.penaltyKobo,
            idempotentReplay: result.journal.idempotentReplay,
            overview
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to withdraw from savings vault.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "VAULT_NOT_FOUND");
        if (msg.includes("Insufficient balance")) {
          throw new AppError(msg, 422, "INSUFFICIENT_VAULT_FUNDS");
        }
        if (msg.includes("Confirm early withdrawal")) {
          throw new AppError(msg, 409, "EARLY_BREAK_CONFIRMATION_REQUIRED");
        }
        if (msg.includes("maximum balance limit")) {
          throw new AppError(msg, 422, "KYC_LIMIT_EXCEEDED");
        }
        throw new AppError(msg, 400, "VAULT_WITHDRAW_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
savingsRouter.post(
  "/vaults/:vaultId/close",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  savingsVaultCloseRateLimiter,
  async (req, res, next) => {
    try {
      try {
        const vault = await savingsStore.closeVault(req.user.id, req.params.vaultId);
        const overview = await savingsStore.getSavingsOverview(req.user.id);
        return res.json({
          success: true,
          message: `Savings vault "${vault.name}" closed.`,
          data: { vault, overview },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to close savings vault.";
        if (msg.includes("not found")) throw new AppError(msg, 404, "VAULT_NOT_FOUND");
        throw new AppError(msg, 400, "VAULT_CLOSE_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);

// server/routes/payments.ts
var import_crypto10 = __toESM(require("crypto"), 1);
var import_express12 = require("express");

// server/services/paymentProvider.ts
var import_crypto9 = __toESM(require("crypto"), 1);
var PAYSTACK_API_ORIGIN = "https://api.paystack.co";
function getConfiguredPaymentProvider() {
  const raw = (process.env.PAYMENT_PROVIDER || "").trim().toLowerCase();
  const hasSecret = Boolean((process.env.PAYMENT_PROVIDER_SECRET_KEY || "").trim());
  if (raw === "paystack" && hasSecret) {
    return "paystack";
  }
  return "disabled";
}
function isWebhookSecretConfigured() {
  return Boolean(
    (process.env.PAYMENT_WEBHOOK_SECRET || process.env.PAYMENT_PROVIDER_SECRET_KEY || "").trim()
  );
}
function getPaymentRailStatus() {
  const provider = getConfiguredPaymentProvider();
  const webhookConfigured = isWebhookSecretConfigured();
  return {
    provider,
    webhookConfigured,
    externalFundingEnabled: provider === "paystack",
    externalPayoutFeeKobo: EXTERNAL_PAYOUT_FEE_KOBO,
    supportedBanks: [...NIGERIAN_BANKS],
    notice: provider === "paystack" ? "External NGN payment rail connected via Paystack. Incoming settlements post automatically upon signed webhook verification; outgoing bank payouts are settled through Treasury oversight." : "External bank settlement partner is not yet connected. You can queue verified external bank payout requests for Treasury settlement review, while internal NGN transfers and Savings Vaults operate live on the double-entry ledger."
  };
}
function verifyWebhookSignature(rawBody, signatureHeader) {
  const secret = (process.env.PAYMENT_WEBHOOK_SECRET || process.env.PAYMENT_PROVIDER_SECRET_KEY || "").trim();
  if (!secret) {
    return { valid: false, reason: "WEBHOOK_SECRET_UNCONFIGURED" };
  }
  if (!signatureHeader || !signatureHeader.trim()) {
    return { valid: false, reason: "MISSING_SIGNATURE" };
  }
  const provided = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(provided)) {
    return { valid: false, reason: "MALFORMED_SIGNATURE" };
  }
  const expected = import_crypto9.default.createHmac("sha512", secret).update(typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const providedBuf = Buffer.from(provided, "hex");
  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: "INVALID_SIGNATURE" };
  }
  const match = import_crypto9.default.timingSafeEqual(expectedBuf, providedBuf);
  return match ? { valid: true } : { valid: false, reason: "INVALID_SIGNATURE" };
}
async function initializeExternalFundingCheckout(input) {
  const provider = getConfiguredPaymentProvider();
  if (provider !== "paystack") {
    throw new Error(
      "External card/bank checkout is not enabled yet. Configure PAYMENT_PROVIDER=paystack and PAYMENT_PROVIDER_SECRET_KEY on the server to enable live checkout funding."
    );
  }
  const secretKey = (process.env.PAYMENT_PROVIDER_SECRET_KEY || "").trim();
  const appBase = (process.env.APP_BASE_URL || "https://beyondfinancials.ng").replace(/\/$/, "");
  const response = await fetch(`${PAYSTACK_API_ORIGIN}/transaction/initialize`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      currency: "NGN",
      reference: input.reference,
      callback_url: `${appBase}/app/wallet`,
      metadata: {
        userId: input.userId,
        walletAccountNumber: input.walletAccountNumber,
        source: "beyond_financials_wallet_funding"
      }
    })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.status || !payload.data?.authorization_url) {
    throw new Error(payload.message || "Payment provider could not initialize checkout session.");
  }
  return {
    authorizationUrl: payload.data.authorization_url,
    accessCode: payload.data.access_code || "",
    reference: payload.data.reference || input.reference
  };
}

// server/routes/payments.ts
var paymentsRouter = (0, import_express12.Router)();
var paymentWebhookRouter = (0, import_express12.Router)();
var payoutRateLimiter = createDistributedRateLimiter({
  scope: "payments:payout",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 12,
  windowMsEnvVar: "RATE_LIMIT_PAYOUT_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_PAYOUT_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "PAYOUT_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many payout requests. Please wait a few minutes before submitting another request."
});
var fundingInitRateLimiter = createDistributedRateLimiter({
  scope: "payments:funding-init",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 15,
  windowMsEnvVar: "RATE_LIMIT_FUNDING_INIT_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_FUNDING_INIT_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "FUNDING_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many funding initialization requests. Please wait a few minutes before trying again."
});
function readIdempotencyKey3(req) {
  const headerKey = req.headers["idempotency-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === "string" && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return void 0;
}
paymentsRouter.use(requireAuth);
paymentsRouter.get(
  "/rail-status",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  (_req, res) => {
    return res.json({
      success: true,
      data: getPaymentRailStatus(),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
);
paymentsRouter.post(
  "/funding/initialize",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  fundingInitRateLimiter,
  async (req, res, next) => {
    try {
      const amountKobo = parseAmountToKobo(req.body || {}, "amount");
      const wallet = await ledgerStore.findCustomerWallet(req.user.id);
      if (!wallet) {
        throw new AppError(
          "Activate your NGN wallet before initiating external funding.",
          400,
          "WALLET_REQUIRED"
        );
      }
      const status = getPaymentRailStatus();
      if (!status.externalFundingEnabled) {
        throw new AppError(
          "External checkout funding is not enabled yet. External partner settlement rails are currently in pre-launch configuration.",
          503,
          "PROVIDER_NOT_CONFIGURED"
        );
      }
      const reference = `BF-FND-${Date.now()}-${CryptoService.generateId("rx", 4).slice(3).toUpperCase()}`;
      const session = await initializeExternalFundingCheckout({
        email: req.user.email,
        amountKobo,
        reference,
        userId: req.user.id,
        walletAccountNumber: wallet.accountNumber
      });
      return res.status(201).json({
        success: true,
        message: "External funding checkout session initialized.",
        data: session,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
paymentsRouter.get(
  "/payouts",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 25;
      const payouts = await payoutStore.listCustomerPayouts(req.user.id, limit);
      return res.json({
        success: true,
        data: { payouts },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      next(error);
    }
  }
);
paymentsRouter.post(
  "/payouts",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  payoutRateLimiter,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const bankCode = typeof body.bankCode === "string" ? body.bankCode.trim() : "";
      const destinationAccountNumber = typeof body.destinationAccountNumber === "string" ? body.destinationAccountNumber.replace(/\D/g, "") : "";
      const destinationAccountName = typeof body.destinationAccountName === "string" ? body.destinationAccountName.trim() : "";
      const amountKobo = parseAmountToKobo(body, "amount");
      const narration = typeof body.narration === "string" ? body.narration.trim() : void 0;
      const idempotencyKey = readIdempotencyKey3(req);
      try {
        const result = await payoutStore.createPayoutRequest(req.user.id, {
          bankCode,
          destinationAccountNumber,
          destinationAccountName,
          amountKobo,
          narration,
          idempotencyKey
        });
        const overview = await ledgerStore.getWalletOverview(req.user.id);
        if (!result.idempotentReplay) {
          await customerNotificationStore.dispatch({
            userId: req.user.id,
            category: "WALLET" /* WALLET */,
            severity: "INFO" /* INFO */,
            title: "External Bank Payout Queued",
            message: `Your payout of ${formatNairaFromKobo(result.payout.amountKobo)} to ${result.payout.destinationAccountName} (${result.payout.bankName}) is queued for Treasury settlement.`,
            actionUrl: "/app/payouts",
            reference: result.payout.reference,
            email: {
              kind: "receipt",
              amountKobo: result.payout.amountKobo,
              availableBalanceKobo: overview.availableBalanceKobo,
              directionLabel: "External Bank Payout (Queued)",
              counterparty: `${result.payout.destinationAccountName} \xB7 ${result.payout.bankName}`,
              idempotencyKey: `payout-queued:${result.payout.id}`
            }
          });
        }
        return res.status(result.idempotentReplay ? 200 : 201).json({
          success: true,
          message: result.idempotentReplay ? "External payout request already queued for this idempotency key." : `External bank payout queued for Treasury settlement (${result.payout.reference}).`,
          data: {
            payout: result.payout,
            idempotentReplay: result.idempotentReplay,
            overview
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to queue payout request.";
        if (msg.includes("Insufficient available balance")) {
          throw new AppError(msg, 422, "INSUFFICIENT_FUNDS");
        }
        if (msg.includes("exceeds your")) {
          throw new AppError(msg, 422, "KYC_LIMIT_EXCEEDED");
        }
        if (msg.includes("restricted") || msg.includes("Tier 1 KYC")) {
          throw new AppError(msg, 403, "ACCOUNT_RESTRICTED");
        }
        throw new AppError(msg, 400, "PAYOUT_REQUEST_ERROR");
      }
    } catch (error) {
      next(error);
    }
  }
);
paymentWebhookRouter.post("/:provider", async (req, res, next) => {
  try {
    const provider = String(req.params.provider || "").trim().toLowerCase();
    if (provider !== "paystack" && provider !== "beyond") {
      throw new AppError("Unsupported payment webhook provider.", 400, "UNSUPPORTED_PROVIDER");
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body || {}), "utf8");
    const signatureHeader = (typeof req.headers["x-paystack-signature"] === "string" ? req.headers["x-paystack-signature"] : void 0) || (typeof req.headers["x-beyond-signature"] === "string" ? req.headers["x-beyond-signature"] : void 0);
    const verification = verifyWebhookSignature(rawBody, signatureHeader);
    if (!verification.valid) {
      if (verification.reason === "WEBHOOK_SECRET_UNCONFIGURED") {
        throw new AppError(
          "Payment webhook verification secret is not configured on the server.",
          503,
          "WEBHOOK_UNCONFIGURED"
        );
      }
      throw new AppError(
        "Invalid webhook cryptographic signature.",
        401,
        "INVALID_WEBHOOK_SIGNATURE"
      );
    }
    let parsed;
    try {
      parsed = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new AppError("Webhook body must be valid JSON.", 400, "INVALID_WEBHOOK_JSON");
    }
    const eventType = typeof parsed.event === "string" ? parsed.event.trim() : "";
    const dataObj = parsed.data && typeof parsed.data === "object" ? parsed.data : {};
    const providerEventId = String(
      parsed.id || dataObj.id || dataObj.reference || ""
    ).trim();
    if (!eventType || !providerEventId) {
      throw new AppError(
        "Webhook payload must include event type and unique event/reference identifier.",
        400,
        "INVALID_WEBHOOK_PAYLOAD"
      );
    }
    const rawBodyHash = import_crypto10.default.createHash("sha256").update(rawBody).digest("hex");
    const amountKobo = typeof dataObj.amount === "number" && Number.isSafeInteger(dataObj.amount) && dataObj.amount > 0 ? dataObj.amount : void 0;
    const targetWalletAccountNumber = typeof dataObj.metadata?.walletAccountNumber === "string" ? dataObj.metadata.walletAccountNumber.replace(/\D/g, "") : typeof dataObj.accountNumber === "string" ? dataObj.accountNumber.replace(/\D/g, "") : void 0;
    const targetEmail = typeof dataObj.customer?.email === "string" ? dataObj.customer.email.trim().toLowerCase() : void 0;
    const externalReference = typeof dataObj.reference === "string" ? dataObj.reference.trim() : providerEventId;
    const result = await payoutStore.processVerifiedFundingWebhook({
      provider,
      providerEventId,
      eventType,
      rawBodyHash,
      targetWalletAccountNumber,
      targetEmail,
      amountKobo,
      externalReference
    });
    if (!result.duplicate && result.event.status === "PROCESSED" && result.event.targetUserId && result.event.amountKobo && result.creditedTransactionId) {
      await customerNotificationStore.dispatch({
        userId: result.event.targetUserId,
        category: "WALLET" /* WALLET */,
        severity: "SUCCESS" /* SUCCESS */,
        title: "Wallet Funding Credited",
        message: `Your NGN wallet was credited with ${formatNairaFromKobo(result.event.amountKobo)} via ${provider.toUpperCase()} (${externalReference}).`,
        actionUrl: "/app/statements",
        reference: externalReference,
        email: {
          kind: "receipt",
          amountKobo: result.event.amountKobo,
          directionLabel: "Wallet Credit (Funding)",
          counterparty: `${provider.toUpperCase()} \xB7 ${externalReference}`,
          idempotencyKey: `wh-credit:${result.creditedTransactionId}`
        }
      });
    }
    return res.status(200).json({
      success: true,
      message: result.duplicate ? "Webhook event already processed (replay ignored)." : `Webhook event recorded (${result.event.status}).`,
      data: result,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    next(error);
  }
});

// server/routes/loans.ts
var import_express13 = require("express");

// server/types/loans.ts
var LoanProductCode = /* @__PURE__ */ ((LoanProductCode3) => {
  LoanProductCode3["PERSONAL_FLEX"] = "PERSONAL_FLEX";
  LoanProductCode3["SALARY_ADVANCE"] = "SALARY_ADVANCE";
  LoanProductCode3["SME_WORKING_CAPITAL"] = "SME_WORKING_CAPITAL";
  return LoanProductCode3;
})(LoanProductCode || {});
var LoanStatus = /* @__PURE__ */ ((LoanStatus2) => {
  LoanStatus2["PENDING_REVIEW"] = "PENDING_REVIEW";
  LoanStatus2["ACTIVE"] = "ACTIVE";
  LoanStatus2["REPAID"] = "REPAID";
  LoanStatus2["REJECTED"] = "REJECTED";
  return LoanStatus2;
})(LoanStatus || {});
var LOAN_PRODUCTS = [
  {
    code: "PERSONAL_FLEX" /* PERSONAL_FLEX */,
    name: "Personal Flex Credit",
    targetAudience: "Everyday personal liquidity",
    description: "Short-term transparent credit for verified Tier 1+ customers with fixed monthly repayments and zero hidden penalties.",
    minKycTier: "TIER_1" /* TIER_1 */,
    minPrincipalKobo: 1e6,
    // ₦10,000
    maxPrincipalKobo: 25e6,
    // ₦250,000
    minTenorMonths: 1,
    maxTenorMonths: 6,
    monthlyRateBps: 350,
    // 3.50% / month
    originationFeeBps: 100
    // 1.00%
  },
  {
    code: "SALARY_ADVANCE" /* SALARY_ADVANCE */,
    name: "Salary & Income Advance",
    targetAudience: "BVN/NIN-verified earners",
    description: "Structured multi-month credit for Tier 2+ verified individuals with lower monthly interest and predictable installments.",
    minKycTier: "TIER_2" /* TIER_2 */,
    minPrincipalKobo: 25e5,
    // ₦25,000
    maxPrincipalKobo: 1e8,
    // ₦1,000,000
    minTenorMonths: 1,
    maxTenorMonths: 12,
    monthlyRateBps: 250,
    // 2.50% / month
    originationFeeBps: 100
    // 1.00%
  },
  {
    code: "SME_WORKING_CAPITAL" /* SME_WORKING_CAPITAL */,
    name: "SME Working Capital",
    targetAudience: "Tier 3 verified businesses",
    description: "Working-capital financing for Tier 3 fully verified merchants and operators to bridge inventory and supplier cycles.",
    minKycTier: "TIER_3" /* TIER_3 */,
    minPrincipalKobo: 1e7,
    // ₦100,000
    maxPrincipalKobo: 5e8,
    // ₦5,000,000
    minTenorMonths: 3,
    maxTenorMonths: 18,
    monthlyRateBps: 225,
    // 2.25% / month
    originationFeeBps: 150
    // 1.50%
  }
];
var LOAN_PRODUCT_MAP = {
  ["PERSONAL_FLEX" /* PERSONAL_FLEX */]: LOAN_PRODUCTS[0],
  ["SALARY_ADVANCE" /* SALARY_ADVANCE */]: LOAN_PRODUCTS[1],
  ["SME_WORKING_CAPITAL" /* SME_WORKING_CAPITAL */]: LOAN_PRODUCTS[2]
};
var KYC_TIER_ORDER2 = {
  ["TIER_0" /* TIER_0 */]: 0,
  ["TIER_1" /* TIER_1 */]: 1,
  ["TIER_2" /* TIER_2 */]: 2,
  ["TIER_3" /* TIER_3 */]: 3
};

// server/services/loanStore.ts
var import_crypto11 = __toESM(require("crypto"), 1);
var ALLOWED_EMPLOYMENT_STATUSES = [
  "EMPLOYED",
  "SELF_EMPLOYED",
  "BUSINESS_OWNER",
  "CONTRACTOR"
];
var MAX_DEBT_TO_INCOME_BPS = 6e3;
function toIso11(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function addMonthsUtc(baseDate, months) {
  const target = new Date(
    Date.UTC(
      baseDate.getUTCFullYear(),
      baseDate.getUTCMonth() + months,
      baseDate.getUTCDate(),
      12,
      0,
      0,
      0
    )
  );
  return target.toISOString();
}
function generateLoanReference() {
  const stamp = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "");
  const rand = import_crypto11.default.randomBytes(3).toString("hex").toUpperCase();
  return `BF-LN-${stamp}-${rand}`;
}
function mapInstallmentRow(row) {
  return {
    id: row.id,
    loanId: row.loan_id,
    installmentNumber: Number(row.installment_number),
    dueDate: toIso11(row.due_date),
    principalDueKobo: Number(row.principal_due_kobo),
    interestDueKobo: Number(row.interest_due_kobo),
    totalDueKobo: Number(row.total_due_kobo),
    principalPaidKobo: Number(row.principal_paid_kobo),
    interestPaidKobo: Number(row.interest_paid_kobo),
    status: row.status,
    paidAt: toIso11(row.paid_at)
  };
}
function mapRepaymentEventRow(row) {
  return {
    id: row.id,
    loanId: row.loan_id,
    userId: row.user_id,
    ledgerTransactionId: row.ledger_transaction_id,
    amountKobo: Number(row.amount_kobo),
    principalPaidKobo: Number(row.principal_paid_kobo),
    interestPaidKobo: Number(row.interest_paid_kobo),
    createdAt: toIso11(row.created_at)
  };
}
function mapLoanRow(row) {
  const productCode = row.product_code;
  const product = LOAN_PRODUCT_MAP[productCode];
  const monthlyIncomeKobo = Number(row.monthly_income_kobo);
  const monthlyInstallmentKobo = Number(row.monthly_installment_kobo);
  const principalOutstandingKobo = Number(row.principal_outstanding_kobo);
  const interestOutstandingKobo = Number(row.interest_outstanding_kobo);
  const borrowerName = row.borrower_first_name && row.borrower_last_name ? `${row.borrower_first_name} ${row.borrower_last_name}`.trim() : void 0;
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    borrowerName,
    borrowerEmail: row.borrower_email,
    walletAccountId: row.wallet_account_id,
    productCode,
    productName: product ? product.name : productCode,
    status: row.status,
    currency: "NGN",
    principalKobo: Number(row.principal_kobo),
    monthlyRateBps: Number(row.monthly_rate_bps),
    originationFeeBps: Number(row.origination_fee_bps),
    originationFeeKobo: Number(row.origination_fee_kobo),
    netDisbursedKobo: Number(row.net_disbursed_kobo),
    tenorMonths: Number(row.tenor_months),
    totalInterestKobo: Number(row.total_interest_kobo),
    totalRepayableKobo: Number(row.total_repayable_kobo),
    monthlyInstallmentKobo,
    principalPaidKobo: Number(row.principal_paid_kobo),
    interestPaidKobo: Number(row.interest_paid_kobo),
    principalOutstandingKobo,
    interestOutstandingKobo,
    totalOutstandingKobo: principalOutstandingKobo + interestOutstandingKobo,
    purpose: row.purpose,
    monthlyIncomeKobo,
    debtToIncomeBps: monthlyIncomeKobo > 0 ? Math.round(monthlyInstallmentKobo * 1e4 / monthlyIncomeKobo) : 0,
    employmentStatus: row.employment_status,
    kycTierAtApplication: row.kyc_tier_at_application,
    savingsBalanceAtApplicationKobo: Number(row.savings_balance_at_application_kobo),
    disbursementTransactionId: row.disbursement_transaction_id,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso11(row.reviewed_at),
    decisionNotes: row.decision_notes,
    disbursedAt: toIso11(row.disbursed_at),
    repaidAt: toIso11(row.repaid_at),
    nextDueDate: toIso11(row.next_due_date),
    createdAt: toIso11(row.created_at),
    updatedAt: toIso11(row.updated_at)
  };
}
var LoanDomainError = class extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
};
var LoanStoreService = class {
  constructor() {
    this.memLoans = /* @__PURE__ */ new Map();
    this.memInstallments = /* @__PURE__ */ new Map();
    this.memRepayments = /* @__PURE__ */ new Map();
    this.memLoanIdempotency = /* @__PURE__ */ new Map();
    this.memRepayIdempotency = /* @__PURE__ */ new Map();
  }
  /**
   * Pure deterministic loan calculator in exact integer kobo.
   */
  calculateQuote(productCode, principalKoboInput, tenorMonthsInput, baseDate = /* @__PURE__ */ new Date()) {
    const product = LOAN_PRODUCT_MAP[productCode];
    if (!product) {
      throw new LoanDomainError("Selected loan product is invalid.", 400, "INVALID_LOAN_PRODUCT");
    }
    const principalKobo = assertPositiveIntegerKobo(principalKoboInput, "Principal amount");
    if (principalKobo < product.minPrincipalKobo || principalKobo > product.maxPrincipalKobo) {
      throw new LoanDomainError(
        `Principal for ${product.name} must be between \u20A6${(product.minPrincipalKobo / 100).toLocaleString()} and \u20A6${(product.maxPrincipalKobo / 100).toLocaleString()}.`,
        400,
        "PRINCIPAL_OUT_OF_RANGE"
      );
    }
    if (typeof tenorMonthsInput !== "number" || !Number.isSafeInteger(tenorMonthsInput) || tenorMonthsInput < product.minTenorMonths || tenorMonthsInput > product.maxTenorMonths) {
      throw new LoanDomainError(
        `Tenor for ${product.name} must be between ${product.minTenorMonths} and ${product.maxTenorMonths} months.`,
        400,
        "TENOR_OUT_OF_RANGE"
      );
    }
    const originationFeeKobo = Math.round(principalKobo * product.originationFeeBps / 1e4);
    const netDisbursedKobo = principalKobo - originationFeeKobo;
    const totalInterestKobo = Math.round(
      principalKobo * product.monthlyRateBps * tenorMonthsInput / 1e4
    );
    const totalRepayableKobo = principalKobo + totalInterestKobo;
    const basePrincipal = Math.floor(principalKobo / tenorMonthsInput);
    const baseInterest = Math.floor(totalInterestKobo / tenorMonthsInput);
    const schedulePreview = [];
    for (let i = 1; i <= tenorMonthsInput; i++) {
      const isLast = i === tenorMonthsInput;
      const principalDueKobo = isLast ? principalKobo - basePrincipal * (tenorMonthsInput - 1) : basePrincipal;
      const interestDueKobo = isLast ? totalInterestKobo - baseInterest * (tenorMonthsInput - 1) : baseInterest;
      schedulePreview.push({
        installmentNumber: i,
        dueDate: addMonthsUtc(baseDate, i),
        principalDueKobo,
        interestDueKobo,
        totalDueKobo: principalDueKobo + interestDueKobo
      });
    }
    const monthlyInstallmentKobo = schedulePreview[0].totalDueKobo;
    return {
      product,
      principalKobo,
      tenorMonths: tenorMonthsInput,
      monthlyRateBps: product.monthlyRateBps,
      annualizedRateBps: product.monthlyRateBps * 12,
      originationFeeBps: product.originationFeeBps,
      originationFeeKobo,
      netDisbursedKobo,
      totalInterestKobo,
      totalRepayableKobo,
      monthlyInstallmentKobo,
      schedulePreview
    };
  }
  async getInstallments(loanId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM loan_installments
          WHERE loan_id = $1
          ORDER BY installment_number ASC`,
        [loanId]
      );
      return res.rows.map(mapInstallmentRow);
    }
    return (this.memInstallments.get(loanId) || []).map((i) => ({ ...i }));
  }
  async getRepayments(loanId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM loan_repayment_events
          WHERE loan_id = $1
          ORDER BY created_at DESC`,
        [loanId]
      );
      return res.rows.map(mapRepaymentEventRow);
    }
    return (this.memRepayments.get(loanId) || []).map((r) => ({ ...r }));
  }
  async findLoanById(loanId, includeDetails = false) {
    let loan = null;
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT l.*, u.first_name AS borrower_first_name, u.last_name AS borrower_last_name, u.email AS borrower_email
           FROM loans l
           LEFT JOIN users u ON u.id = l.user_id
          WHERE l.id = $1`,
        [loanId]
      );
      if (res.rows[0]) {
        loan = mapLoanRow(res.rows[0]);
      }
    } else {
      const found = this.memLoans.get(loanId);
      if (found) {
        const user = await userStore.findById(found.userId);
        loan = {
          ...found,
          borrowerName: user ? `${user.firstName} ${user.lastName}`.trim() : found.borrowerName,
          borrowerEmail: user ? user.email : found.borrowerEmail
        };
      }
    }
    if (!loan) return null;
    if (includeDetails) {
      const [installments, repayments] = await Promise.all([
        this.getInstallments(loan.id),
        this.getRepayments(loan.id)
      ]);
      loan.installments = installments;
      loan.repayments = repayments;
    }
    return loan;
  }
  async listUserLoans(userId) {
    let loans = [];
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT * FROM loans
          WHERE user_id = $1
          ORDER BY created_at DESC`,
        [userId]
      );
      loans = res.rows.map(mapLoanRow);
    } else {
      loans = Array.from(this.memLoans.values()).filter((l) => l.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((l) => ({ ...l }));
    }
    for (const loan of loans) {
      loan.installments = await this.getInstallments(loan.id);
      loan.repayments = await this.getRepayments(loan.id);
    }
    return loans;
  }
  async getEligibilitySummary(userId) {
    const [dossier, wallet, vaults, loans] = await Promise.all([
      kycStore.getCustomerDossier(userId),
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      this.listUserLoans(userId)
    ]);
    const kycTier = dossier.profile.currentTier;
    const hasActiveWallet = Boolean(wallet && wallet.status === "ACTIVE" /* ACTIVE */);
    const savingsBalanceKobo = vaults.reduce((sum, v) => sum + v.balanceKobo, 0);
    const hasOpenLoan = loans.some(
      (l) => l.status === "PENDING_REVIEW" /* PENDING_REVIEW */ || l.status === "ACTIVE" /* ACTIVE */
    );
    const eligibleProducts = LOAN_PRODUCTS.filter(
      (p) => KYC_TIER_ORDER2[kycTier] >= KYC_TIER_ORDER2[p.minKycTier]
    );
    const eligibleProductCodes = eligibleProducts.map((p) => p.code);
    const maxEligiblePrincipalKobo = eligibleProducts.reduce(
      (max, p) => Math.max(max, p.maxPrincipalKobo),
      0
    );
    const blockers = [];
    if (KYC_TIER_ORDER2[kycTier] < KYC_TIER_ORDER2["TIER_1" /* TIER_1 */]) {
      blockers.push("Complete at least Tier 1 KYC verification to unlock credit eligibility.");
    }
    if (!hasActiveWallet) {
      blockers.push("Activate your NGN Wallet so approved credit can be disbursed and repaid.");
    }
    if (hasOpenLoan) {
      blockers.push(
        "You currently have an active or pending credit facility. Settle or await review before applying again."
      );
    }
    return {
      kycTier,
      hasActiveWallet,
      walletAccountNumber: wallet ? wallet.accountNumber : null,
      walletBalanceKobo: wallet ? wallet.balanceKobo - wallet.holdKobo : 0,
      savingsBalanceKobo,
      hasOpenLoan,
      eligibleProductCodes,
      maxEligiblePrincipalKobo,
      blockers
    };
  }
  async getCustomerOverview(userId) {
    const [eligibility, loans] = await Promise.all([
      this.getEligibilitySummary(userId),
      this.listUserLoans(userId)
    ]);
    return {
      eligibility,
      products: [...LOAN_PRODUCTS],
      loans
    };
  }
  /**
   * Submits a responsible-lending credit application into PENDING_REVIEW underwriting queue.
   */
  async applyForLoan(userId, input) {
    const scopedKey = input.idempotencyKey?.trim() ? `loan_apply:${userId}:${input.idempotencyKey.trim()}` : null;
    if (scopedKey) {
      if (isDatabaseConfigured()) {
        const existing = await query(
          `SELECT * FROM loans WHERE idempotency_key = $1`,
          [scopedKey]
        );
        if (existing.rows[0]) {
          return { loan: mapLoanRow(existing.rows[0]), idempotentReplay: true };
        }
      } else {
        const existingId = this.memLoanIdempotency.get(scopedKey);
        if (existingId) {
          const existing = await this.findLoanById(existingId, true);
          if (existing) return { loan: existing, idempotentReplay: true };
        }
      }
    }
    const quote = this.calculateQuote(input.productCode, input.principalKobo, input.tenorMonths);
    const monthlyIncomeKobo = assertPositiveIntegerKobo(input.monthlyIncomeKobo, "Monthly income");
    const cleanEmployment = String(input.employmentStatus || "").trim().toUpperCase();
    if (!ALLOWED_EMPLOYMENT_STATUSES.includes(cleanEmployment)) {
      throw new LoanDomainError(
        `Employment status must be one of: ${ALLOWED_EMPLOYMENT_STATUSES.join(", ")}.`,
        400,
        "INVALID_EMPLOYMENT_STATUS"
      );
    }
    const cleanPurpose = String(input.purpose || "").trim();
    if (cleanPurpose.length < 5 || cleanPurpose.length > 240) {
      throw new LoanDomainError(
        "Please describe the loan purpose (5 to 240 characters).",
        400,
        "INVALID_PURPOSE"
      );
    }
    const [dossier, wallet, vaults, existingLoans] = await Promise.all([
      kycStore.getCustomerDossier(userId),
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      this.listUserLoans(userId)
    ]);
    if (KYC_TIER_ORDER2[dossier.profile.currentTier] < KYC_TIER_ORDER2[quote.product.minKycTier]) {
      throw new LoanDomainError(
        `${quote.product.name} requires ${quote.product.minKycTier.replace("_", " ")} KYC verification.`,
        403,
        "KYC_TIER_INSUFFICIENT"
      );
    }
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new LoanDomainError(
        "An active NGN wallet is required before submitting a credit application.",
        403,
        "WALLET_REQUIRED"
      );
    }
    const hasOpen = existingLoans.some(
      (l) => l.status === "PENDING_REVIEW" /* PENDING_REVIEW */ || l.status === "ACTIVE" /* ACTIVE */
    );
    if (hasOpen) {
      throw new LoanDomainError(
        "You already have a pending or active credit facility. Repay or wait for underwriting review first.",
        409,
        "OPEN_LOAN_EXISTS"
      );
    }
    const dtiBps = Math.round(quote.monthlyInstallmentKobo * 1e4 / monthlyIncomeKobo);
    if (dtiBps > MAX_DEBT_TO_INCOME_BPS) {
      throw new LoanDomainError(
        `Estimated monthly installment (\u20A6${(quote.monthlyInstallmentKobo / 100).toLocaleString()}) exceeds our 60% responsible affordability cap for your declared monthly income. Reduce the amount or select a longer tenor.`,
        422,
        "AFFORDABILITY_CAP_EXCEEDED"
      );
    }
    const savingsBalanceKobo = vaults.reduce((sum, v) => sum + v.balanceKobo, 0);
    const id = CryptoService.generateId("ln", 10);
    const reference = generateLoanReference();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `INSERT INTO loans (
           id, reference, user_id, wallet_account_id, product_code, status, currency,
           principal_kobo, monthly_rate_bps, origination_fee_bps, origination_fee_kobo,
           net_disbursed_kobo, tenor_months, total_interest_kobo, total_repayable_kobo,
           monthly_installment_kobo, principal_paid_kobo, interest_paid_kobo,
           principal_outstanding_kobo, interest_outstanding_kobo,
           purpose, monthly_income_kobo, employment_status,
           kyc_tier_at_application, savings_balance_at_application_kobo,
           idempotency_key, created_at, updated_at
         )
         VALUES (
           $1, $2, $3, $4, $5, 'PENDING_REVIEW', 'NGN',
           $6, $7, $8, $9,
           $10, $11, $12, $13,
           $14, 0, 0,
           0, 0,
           $15, $16, $17,
           $18, $19,
           $20, $21, $21
         )
         RETURNING *`,
        [
          id,
          reference,
          userId,
          wallet.id,
          quote.product.code,
          quote.principalKobo,
          quote.monthlyRateBps,
          quote.originationFeeBps,
          quote.originationFeeKobo,
          quote.netDisbursedKobo,
          quote.tenorMonths,
          quote.totalInterestKobo,
          quote.totalRepayableKobo,
          quote.monthlyInstallmentKobo,
          cleanPurpose,
          monthlyIncomeKobo,
          cleanEmployment,
          dossier.profile.currentTier,
          savingsBalanceKobo,
          scopedKey,
          now
        ]
      );
      await leadStore.recordAudit({
        action: "LOAN_APPLICATION_SUBMITTED",
        actor: userId,
        targetId: id,
        details: {
          reference,
          productCode: quote.product.code,
          principalKobo: quote.principalKobo,
          tenorMonths: quote.tenorMonths,
          debtToIncomeBps: dtiBps
        },
        level: "INFO"
      });
      return { loan: mapLoanRow(res.rows[0]), idempotentReplay: false };
    }
    const loan = {
      id,
      reference,
      userId,
      walletAccountId: wallet.id,
      productCode: quote.product.code,
      productName: quote.product.name,
      status: "PENDING_REVIEW" /* PENDING_REVIEW */,
      currency: "NGN",
      principalKobo: quote.principalKobo,
      monthlyRateBps: quote.monthlyRateBps,
      originationFeeBps: quote.originationFeeBps,
      originationFeeKobo: quote.originationFeeKobo,
      netDisbursedKobo: quote.netDisbursedKobo,
      tenorMonths: quote.tenorMonths,
      totalInterestKobo: quote.totalInterestKobo,
      totalRepayableKobo: quote.totalRepayableKobo,
      monthlyInstallmentKobo: quote.monthlyInstallmentKobo,
      principalPaidKobo: 0,
      interestPaidKobo: 0,
      principalOutstandingKobo: 0,
      interestOutstandingKobo: 0,
      totalOutstandingKobo: 0,
      purpose: cleanPurpose,
      monthlyIncomeKobo,
      debtToIncomeBps: dtiBps,
      employmentStatus: cleanEmployment,
      kycTierAtApplication: dossier.profile.currentTier,
      savingsBalanceAtApplicationKobo: savingsBalanceKobo,
      disbursementTransactionId: null,
      reviewedBy: null,
      reviewedAt: null,
      decisionNotes: null,
      disbursedAt: null,
      repaidAt: null,
      nextDueDate: null,
      createdAt: now,
      updatedAt: now,
      installments: [],
      repayments: []
    };
    this.memLoans.set(id, loan);
    if (scopedKey) {
      this.memLoanIdempotency.set(scopedKey, id);
    }
    await leadStore.recordAudit({
      action: "LOAN_APPLICATION_SUBMITTED",
      actor: userId,
      targetId: id,
      details: {
        reference,
        productCode: quote.product.code,
        principalKobo: quote.principalKobo,
        tenorMonths: quote.tenorMonths,
        debtToIncomeBps: dtiBps
      },
      level: "INFO"
    });
    return { loan: { ...loan }, idempotentReplay: false };
  }
  /**
   * Underwriting approval & atomic double-entry disbursement into borrower's NGN Wallet.
   * Journal:
   *   DEBIT  SYS_LOANS_RECEIVABLE_NGN (principalKobo)
   *   CREDIT Customer Wallet          (netDisbursedKobo)
   *   CREDIT SYS_FEE_INCOME_NGN       (originationFeeKobo, if > 0)
   */
  async approveAndDisburseLoan(loanId, actor, decisionNotes) {
    const existing = await this.findLoanById(loanId);
    if (!existing) {
      throw new LoanDomainError("Loan application not found.", 404, "LOAN_NOT_FOUND");
    }
    if (existing.status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
      throw new LoanDomainError(
        `Loan ${existing.reference} is already ${existing.status} and cannot be approved again.`,
        409,
        "LOAN_NOT_PENDING"
      );
    }
    const wallet = await ledgerStore.findCustomerWallet(existing.userId);
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new LoanDomainError(
        "Borrower NGN wallet is not active; disbursement blocked.",
        422,
        "BORROWER_WALLET_INACTIVE"
      );
    }
    const dossier = await kycStore.getCustomerDossier(existing.userId);
    const tierLimits = KYC_TIER_LIMITS[dossier.profile.currentTier];
    const [loansReceivable, feeIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN)
    ]);
    const lines = [
      {
        accountId: loansReceivable.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo: existing.principalKobo,
        narration: `Loan principal receivable (${existing.reference})`
      },
      {
        accountId: wallet.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: existing.netDisbursedKobo,
        narration: `Loan disbursement net proceeds (${existing.reference})`
      }
    ];
    if (existing.originationFeeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: existing.originationFeeKobo,
        narration: `Loan origination fee (${existing.reference})`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "LOAN_DISBURSEMENT" /* LOAN_DISBURSEMENT */,
      amountKobo: existing.principalKobo,
      feeKobo: existing.originationFeeKobo,
      narration: `Loan disbursement \u2014 ${existing.productName} (${existing.reference})`,
      initiatedBy: actor,
      idempotencyKey: `loan_disb:${existing.id}`,
      metadata: {
        loanId: existing.id,
        loanReference: existing.reference,
        borrowerUserId: existing.userId,
        productCode: existing.productCode,
        originationFeeKobo: existing.originationFeeKobo,
        netDisbursedKobo: existing.netDisbursedKobo
      },
      lines,
      maxBalanceByAccountKobo: {
        [wallet.id]: tierLimits.maxWalletBalanceNgn !== null ? tierLimits.maxWalletBalanceNgn * 100 : null
      }
    });
    const disbursedAtDate = /* @__PURE__ */ new Date();
    const disbursedAtIso = disbursedAtDate.toISOString();
    const quote = this.calculateQuote(
      existing.productCode,
      existing.principalKobo,
      existing.tenorMonths,
      disbursedAtDate
    );
    const cleanNotes = (decisionNotes?.trim() || "Approved and disbursed by Credit Underwriting.").slice(0, 300);
    const nextDueDate = quote.schedulePreview[0]?.dueDate || null;
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        const locked = await client.query(
          `SELECT status FROM loans WHERE id = $1 FOR UPDATE`,
          [existing.id]
        );
        if (!locked.rows[0] || locked.rows[0].status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
          return;
        }
        await client.query(
          `UPDATE loans
              SET status = 'ACTIVE',
                  principal_outstanding_kobo = principal_kobo,
                  interest_outstanding_kobo = total_interest_kobo,
                  disbursement_transaction_id = $2,
                  reviewed_by = $3,
                  reviewed_at = $4,
                  decision_notes = $5,
                  disbursed_at = $4,
                  next_due_date = $6,
                  updated_at = $4
            WHERE id = $1`,
          [existing.id, journal.transaction.id, actor, disbursedAtIso, cleanNotes, nextDueDate]
        );
        for (const item of quote.schedulePreview) {
          const instId = CryptoService.generateId("li", 10);
          await client.query(
            `INSERT INTO loan_installments
               (id, loan_id, installment_number, due_date, principal_due_kobo, interest_due_kobo,
                total_due_kobo, principal_paid_kobo, interest_paid_kobo, status, paid_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, 'UPCOMING', NULL)
             ON CONFLICT (loan_id, installment_number) DO NOTHING`,
            [
              instId,
              existing.id,
              item.installmentNumber,
              item.dueDate,
              item.principalDueKobo,
              item.interestDueKobo,
              item.totalDueKobo
            ]
          );
        }
      });
    } else {
      const mem = this.memLoans.get(existing.id);
      if (mem && mem.status === "PENDING_REVIEW" /* PENDING_REVIEW */) {
        mem.status = "ACTIVE" /* ACTIVE */;
        mem.principalOutstandingKobo = mem.principalKobo;
        mem.interestOutstandingKobo = mem.totalInterestKobo;
        mem.totalOutstandingKobo = mem.principalKobo + mem.totalInterestKobo;
        mem.disbursementTransactionId = journal.transaction.id;
        mem.reviewedBy = actor;
        mem.reviewedAt = disbursedAtIso;
        mem.decisionNotes = cleanNotes;
        mem.disbursedAt = disbursedAtIso;
        mem.nextDueDate = nextDueDate;
        mem.updatedAt = disbursedAtIso;
        const installments = quote.schedulePreview.map((item) => ({
          id: CryptoService.generateId("li", 10),
          loanId: existing.id,
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate,
          principalDueKobo: item.principalDueKobo,
          interestDueKobo: item.interestDueKobo,
          totalDueKobo: item.totalDueKobo,
          principalPaidKobo: 0,
          interestPaidKobo: 0,
          status: "UPCOMING" /* UPCOMING */,
          paidAt: null
        }));
        this.memInstallments.set(existing.id, installments);
      }
    }
    await leadStore.recordAudit({
      action: "LOAN_APPROVED_DISBURSED",
      actor,
      targetId: existing.id,
      details: {
        reference: existing.reference,
        principalKobo: existing.principalKobo,
        netDisbursedKobo: existing.netDisbursedKobo,
        originationFeeKobo: existing.originationFeeKobo,
        ledgerTransactionId: journal.transaction.id
      },
      level: "SECURITY"
    });
    const updated = await this.findLoanById(existing.id, true);
    return { loan: updated, journal };
  }
  /**
   * Rejects a PENDING_REVIEW credit application without posting any ledger movements.
   */
  async rejectLoan(loanId, actor, reason) {
    const cleanReason = String(reason || "").trim();
    if (cleanReason.length < 5 || cleanReason.length > 300) {
      throw new LoanDomainError(
        "Please provide a clear rejection reason (5 to 300 characters).",
        400,
        "REJECTION_REASON_REQUIRED"
      );
    }
    const existing = await this.findLoanById(loanId);
    if (!existing) {
      throw new LoanDomainError("Loan application not found.", 404, "LOAN_NOT_FOUND");
    }
    if (existing.status !== "PENDING_REVIEW" /* PENDING_REVIEW */) {
      throw new LoanDomainError(
        `Loan ${existing.reference} is already ${existing.status} and cannot be rejected.`,
        409,
        "LOAN_NOT_PENDING"
      );
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (isDatabaseConfigured()) {
      const res = await query(
        `UPDATE loans
            SET status = 'REJECTED',
                reviewed_by = $2,
                reviewed_at = $3,
                decision_notes = $4,
                updated_at = $3
          WHERE id = $1 AND status = 'PENDING_REVIEW'
          RETURNING *`,
        [loanId, actor, now, cleanReason]
      );
      if (!res.rows[0]) {
        throw new LoanDomainError("Loan is no longer pending review.", 409, "LOAN_NOT_PENDING");
      }
    } else {
      const mem = this.memLoans.get(loanId);
      mem.status = "REJECTED" /* REJECTED */;
      mem.reviewedBy = actor;
      mem.reviewedAt = now;
      mem.decisionNotes = cleanReason;
      mem.updatedAt = now;
    }
    await leadStore.recordAudit({
      action: "LOAN_APPLICATION_REJECTED",
      actor,
      targetId: loanId,
      details: { reference: existing.reference, reason: cleanReason },
      level: "INFO"
    });
    return await this.findLoanById(loanId, true);
  }
  /**
   * Posts a borrower loan repayment from their NGN Wallet.
   * Allocation: Interest Outstanding first, then Principal Outstanding.
   * Double-Entry:
   *   DEBIT  Customer Wallet          (amountKobo)
   *   CREDIT SYS_INTEREST_INCOME_NGN  (interestPaidKobo, if > 0)
   *   CREDIT SYS_LOANS_RECEIVABLE_NGN (principalPaidKobo, if > 0)
   */
  async repayLoan(userId, loanId, input) {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, "Repayment amount");
    const loan = await this.findLoanById(loanId, true);
    if (!loan || loan.userId !== userId) {
      throw new LoanDomainError("Loan facility not found.", 404, "LOAN_NOT_FOUND");
    }
    const scopedKey = input.idempotencyKey?.trim() ? `loan_repay:${userId}:${loanId}:${input.idempotencyKey.trim()}` : void 0;
    if (scopedKey) {
      if (isDatabaseConfigured()) {
        const existingRep = await query(
          `SELECT * FROM loan_repayment_events WHERE idempotency_key = $1`,
          [scopedKey]
        );
        if (existingRep.rows[0]) {
          const rep = mapRepaymentEventRow(existingRep.rows[0]);
          return {
            loan,
            repayment: rep,
            ledgerTransactionId: rep.ledgerTransactionId,
            idempotentReplay: true
          };
        }
      } else {
        const existingRep = this.memRepayIdempotency.get(scopedKey);
        if (existingRep) {
          return {
            loan,
            repayment: { ...existingRep },
            ledgerTransactionId: existingRep.ledgerTransactionId,
            idempotentReplay: true
          };
        }
      }
    }
    if (loan.status !== "ACTIVE" /* ACTIVE */) {
      throw new LoanDomainError(
        `Loan ${loan.reference} is ${loan.status} and cannot accept repayments.`,
        409,
        "LOAN_NOT_ACTIVE"
      );
    }
    const totalOutstandingKobo = loan.principalOutstandingKobo + loan.interestOutstandingKobo;
    if (amountKobo > totalOutstandingKobo) {
      throw new LoanDomainError(
        `Repayment amount exceeds your remaining loan balance of \u20A6${(totalOutstandingKobo / 100).toLocaleString(void 0, { minimumFractionDigits: 2 })}.`,
        422,
        "REPAYMENT_EXCEEDS_BALANCE"
      );
    }
    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== "ACTIVE" /* ACTIVE */) {
      throw new LoanDomainError(
        "Your NGN wallet must be active to make a loan repayment.",
        403,
        "WALLET_INACTIVE"
      );
    }
    const interestPaidKobo = Math.min(amountKobo, loan.interestOutstandingKobo);
    const principalPaidKobo = amountKobo - interestPaidKobo;
    const [loansReceivable, interestIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INTEREST_INCOME_NGN)
    ]);
    const lines = [
      {
        accountId: wallet.id,
        direction: "DEBIT" /* DEBIT */,
        amountKobo,
        narration: `Loan repayment (${loan.reference})`
      }
    ];
    if (principalPaidKobo > 0) {
      lines.push({
        accountId: loansReceivable.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: principalPaidKobo,
        narration: `Loan principal repayment (${loan.reference})`
      });
    }
    if (interestPaidKobo > 0) {
      lines.push({
        accountId: interestIncome.id,
        direction: "CREDIT" /* CREDIT */,
        amountKobo: interestPaidKobo,
        narration: `Loan interest income (${loan.reference})`
      });
    }
    const journal = await ledgerStore.postBalancedJournal({
      transactionType: "LOAN_REPAYMENT" /* LOAN_REPAYMENT */,
      amountKobo,
      feeKobo: 0,
      narration: `Loan repayment \u2014 ${loan.reference}`,
      initiatedBy: userId,
      idempotencyKey: scopedKey,
      metadata: {
        loanId: loan.id,
        loanReference: loan.reference,
        principalPaidKobo,
        interestPaidKobo
      },
      lines
    });
    const repaymentId = CryptoService.generateId("lr", 10);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newPrincipalPaid = loan.principalPaidKobo + principalPaidKobo;
    const newInterestPaid = loan.interestPaidKobo + interestPaidKobo;
    const newPrincipalOutstanding = loan.principalOutstandingKobo - principalPaidKobo;
    const newInterestOutstanding = loan.interestOutstandingKobo - interestPaidKobo;
    const isFullyRepaid = newPrincipalOutstanding === 0 && newInterestOutstanding === 0;
    const newStatus = isFullyRepaid ? "REPAID" /* REPAID */ : "ACTIVE" /* ACTIVE */;
    const installments = (loan.installments || []).map((inst) => ({ ...inst }));
    let remainingInterest = interestPaidKobo;
    let remainingPrincipal = principalPaidKobo;
    for (const inst of installments) {
      if (inst.status === "PAID" /* PAID */) continue;
      const instInterestGap = Math.max(0, inst.interestDueKobo - inst.interestPaidKobo);
      const instPrincipalGap = Math.max(0, inst.principalDueKobo - inst.principalPaidKobo);
      const addInt = Math.min(remainingInterest, instInterestGap);
      const addPrin = Math.min(remainingPrincipal, instPrincipalGap);
      if (addInt > 0 || addPrin > 0) {
        inst.interestPaidKobo += addInt;
        inst.principalPaidKobo += addPrin;
        remainingInterest -= addInt;
        remainingPrincipal -= addPrin;
        if (inst.interestPaidKobo >= inst.interestDueKobo && inst.principalPaidKobo >= inst.principalDueKobo) {
          inst.status = "PAID" /* PAID */;
          inst.paidAt = now;
        } else {
          inst.status = "PARTIAL" /* PARTIAL */;
        }
      }
      if (remainingInterest === 0 && remainingPrincipal === 0) break;
    }
    const nextOpenInstallment = installments.find((i) => i.status !== "PAID" /* PAID */);
    const nextDueDate = isFullyRepaid ? null : nextOpenInstallment?.dueDate || null;
    const repaymentEvent = {
      id: repaymentId,
      loanId: loan.id,
      userId,
      ledgerTransactionId: journal.transaction.id,
      amountKobo,
      principalPaidKobo,
      interestPaidKobo,
      createdAt: now
    };
    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE loans
              SET status = $2,
                  principal_paid_kobo = $3,
                  interest_paid_kobo = $4,
                  principal_outstanding_kobo = $5,
                  interest_outstanding_kobo = $6,
                  next_due_date = $7,
                  repaid_at = $8,
                  updated_at = $9
            WHERE id = $1`,
          [
            loan.id,
            newStatus,
            newPrincipalPaid,
            newInterestPaid,
            newPrincipalOutstanding,
            newInterestOutstanding,
            nextDueDate,
            isFullyRepaid ? now : null,
            now
          ]
        );
        for (const inst of installments) {
          await client.query(
            `UPDATE loan_installments
                SET principal_paid_kobo = $2,
                    interest_paid_kobo = $3,
                    status = $4,
                    paid_at = $5
              WHERE id = $1`,
            [inst.id, inst.principalPaidKobo, inst.interestPaidKobo, inst.status, inst.paidAt]
          );
        }
        await client.query(
          `INSERT INTO loan_repayment_events
             (id, loan_id, user_id, ledger_transaction_id, amount_kobo, principal_paid_kobo, interest_paid_kobo, idempotency_key, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            repaymentId,
            loan.id,
            userId,
            journal.transaction.id,
            amountKobo,
            principalPaidKobo,
            interestPaidKobo,
            scopedKey || null,
            now
          ]
        );
      });
    } else {
      const mem = this.memLoans.get(loan.id);
      mem.status = newStatus;
      mem.principalPaidKobo = newPrincipalPaid;
      mem.interestPaidKobo = newInterestPaid;
      mem.principalOutstandingKobo = newPrincipalOutstanding;
      mem.interestOutstandingKobo = newInterestOutstanding;
      mem.totalOutstandingKobo = newPrincipalOutstanding + newInterestOutstanding;
      mem.nextDueDate = nextDueDate;
      mem.repaidAt = isFullyRepaid ? now : null;
      mem.updatedAt = now;
      this.memInstallments.set(loan.id, installments);
      const list = this.memRepayments.get(loan.id) || [];
      list.unshift(repaymentEvent);
      this.memRepayments.set(loan.id, list);
      if (scopedKey) {
        this.memRepayIdempotency.set(scopedKey, repaymentEvent);
      }
    }
    await leadStore.recordAudit({
      action: isFullyRepaid ? "LOAN_FULLY_REPAID" : "LOAN_REPAYMENT_POSTED",
      actor: userId,
      targetId: loan.id,
      details: {
        reference: loan.reference,
        amountKobo,
        principalPaidKobo,
        interestPaidKobo,
        remainingOutstandingKobo: newPrincipalOutstanding + newInterestOutstanding,
        ledgerTransactionId: journal.transaction.id
      },
      level: "INFO"
    });
    const updatedLoan = await this.findLoanById(loan.id, true);
    return {
      loan: updatedLoan,
      repayment: repaymentEvent,
      ledgerTransactionId: journal.transaction.id,
      idempotentReplay: false
    };
  }
  /**
   * Admin Credit Portfolio & 1:1 General Ledger Reconciliation Report.
   */
  async getAdminPortfolioReport(filter) {
    let allLoans = [];
    if (isDatabaseConfigured()) {
      const res = await query(
        `SELECT l.*, u.first_name AS borrower_first_name, u.last_name AS borrower_last_name, u.email AS borrower_email
           FROM loans l
           LEFT JOIN users u ON u.id = l.user_id
          ORDER BY
            CASE WHEN l.status = 'PENDING_REVIEW' THEN 0
                 WHEN l.status = 'ACTIVE' THEN 1
                 ELSE 2 END,
            l.created_at DESC`
      );
      allLoans = res.rows.map(mapLoanRow);
    } else {
      const raw = Array.from(this.memLoans.values()).sort((a, b) => {
        const rank = (s) => s === "PENDING_REVIEW" /* PENDING_REVIEW */ ? 0 : s === "ACTIVE" /* ACTIVE */ ? 1 : 2;
        if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
      for (const l of raw) {
        const user = await userStore.findById(l.userId);
        allLoans.push({
          ...l,
          borrowerName: user ? `${user.firstName} ${user.lastName}`.trim() : void 0,
          borrowerEmail: user ? user.email : void 0
        });
      }
    }
    const counts = {
      pendingReview: 0,
      active: 0,
      repaid: 0,
      rejected: 0,
      total: allLoans.length
    };
    let totalDisbursedPrincipalKobo = 0;
    let totalPrincipalOutstandingKobo = 0;
    let totalInterestOutstandingKobo = 0;
    let totalInterestCollectedKobo = 0;
    let totalOriginationFeesKobo = 0;
    for (const loan of allLoans) {
      if (loan.status === "PENDING_REVIEW" /* PENDING_REVIEW */) counts.pendingReview++;
      else if (loan.status === "ACTIVE" /* ACTIVE */) counts.active++;
      else if (loan.status === "REPAID" /* REPAID */) counts.repaid++;
      else if (loan.status === "REJECTED" /* REJECTED */) counts.rejected++;
      if (loan.status === "ACTIVE" /* ACTIVE */ || loan.status === "REPAID" /* REPAID */) {
        totalDisbursedPrincipalKobo += loan.principalKobo;
        totalOriginationFeesKobo += loan.originationFeeKobo;
      }
      if (loan.status === "ACTIVE" /* ACTIVE */) {
        totalPrincipalOutstandingKobo += loan.principalOutstandingKobo;
        totalInterestOutstandingKobo += loan.interestOutstandingKobo;
      }
      totalInterestCollectedKobo += loan.interestPaidKobo;
    }
    const [loansReceivableGl, interestIncomeGl] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INTEREST_INCOME_NGN)
    ]);
    const discrepancyKobo = loansReceivableGl.balanceKobo - totalPrincipalOutstandingKobo;
    let filtered = allLoans;
    if (filter?.status) {
      filtered = filtered.filter((l) => l.status === filter.status);
    }
    if (filter?.q && filter.q.trim()) {
      const needle = filter.q.trim().toLowerCase();
      filtered = filtered.filter(
        (l) => l.reference.toLowerCase().includes(needle) || l.productName.toLowerCase().includes(needle) || (l.borrowerName || "").toLowerCase().includes(needle) || (l.borrowerEmail || "").toLowerCase().includes(needle)
      );
    }
    return {
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      counts,
      totals: {
        totalDisbursedPrincipalKobo,
        totalPrincipalOutstandingKobo,
        totalInterestOutstandingKobo,
        totalInterestCollectedKobo,
        totalOriginationFeesKobo
      },
      reconciliation: {
        loansReceivableGlKobo: loansReceivableGl.balanceKobo,
        activeLoansPrincipalSumKobo: totalPrincipalOutstandingKobo,
        discrepancyKobo,
        isReconciled: discrepancyKobo === 0,
        interestIncomeGlKobo: interestIncomeGl.balanceKobo
      },
      loans: filtered
    };
  }
};
var loanStore = new LoanStoreService();

// server/routes/loans.ts
var loansRouter = (0, import_express13.Router)();
var loanApplyRateLimiter = createDistributedRateLimiter({
  scope: "loans:apply",
  windowMs: 60 * 60 * 1e3,
  maxRequests: 5,
  windowMsEnvVar: "RATE_LIMIT_LOANS_APPLY_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_LOANS_APPLY_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "LOAN_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many credit application requests. Please wait before submitting another application."
});
var loanRepayRateLimiter = createDistributedRateLimiter({
  scope: "loans:repay",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 15,
  windowMsEnvVar: "RATE_LIMIT_LOANS_REPAY_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_LOANS_REPAY_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "LOAN_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many loan repayment requests. Please wait a few minutes before retrying."
});
loansRouter.use(requireAuth);
var VALID_PRODUCT_CODES = new Set(Object.values(LoanProductCode));
function readIdempotencyKey4(req) {
  const headerKey = req.headers["idempotency-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === "string" && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return void 0;
}
function mapLoanError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof LoanDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : "Unable to process credit request.";
  if (msg.toLowerCase().includes("insufficient")) {
    return new AppError(msg, 422, "INSUFFICIENT_FUNDS");
  }
  return new AppError(msg, 400, "LOAN_REQUEST_ERROR");
}
loansRouter.get(
  "/overview",
  requirePermission("LOAN_READ_OWN" /* LOAN_READ_OWN */),
  async (req, res, next) => {
    try {
      const overview = await loanStore.getCustomerOverview(req.user.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);
loansRouter.post(
  "/quote",
  requirePermission("LOAN_READ_OWN" /* LOAN_READ_OWN */),
  async (req, res, next) => {
    try {
      const { productCode, principalNgn, principalKobo, tenorMonths } = req.body || {};
      const cleanCode = String(productCode || "").trim().toUpperCase();
      if (!VALID_PRODUCT_CODES.has(cleanCode)) {
        throw new AppError("Please choose a valid Beyond Financials loan product.", 400, "INVALID_LOAN_PRODUCT");
      }
      const parsedPrincipalKobo = parseAmountToKobo(
        { amountNgn: principalNgn, amountKobo: principalKobo },
        "principal"
      );
      const parsedTenor = Number(tenorMonths);
      const quote = loanStore.calculateQuote(
        cleanCode,
        parsedPrincipalKobo,
        parsedTenor
      );
      return res.json({
        success: true,
        data: quote,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);
loansRouter.post(
  "/apply",
  requirePermission("LOAN_APPLY" /* LOAN_APPLY */),
  loanApplyRateLimiter,
  async (req, res, next) => {
    try {
      const {
        productCode,
        principalNgn,
        principalKobo,
        tenorMonths,
        monthlyIncomeNgn,
        monthlyIncomeKobo,
        employmentStatus,
        purpose
      } = req.body || {};
      const cleanCode = String(productCode || "").trim().toUpperCase();
      if (!VALID_PRODUCT_CODES.has(cleanCode)) {
        throw new AppError("Please choose a valid Beyond Financials loan product.", 400, "INVALID_LOAN_PRODUCT");
      }
      const parsedPrincipalKobo = parseAmountToKobo(
        { amountNgn: principalNgn, amountKobo: principalKobo },
        "principal"
      );
      const parsedIncomeKobo = parseAmountToKobo(
        { amountNgn: monthlyIncomeNgn, amountKobo: monthlyIncomeKobo },
        "monthlyIncome"
      );
      const parsedTenor = Number(tenorMonths);
      const result = await loanStore.applyForLoan(req.user.id, {
        productCode: cleanCode,
        principalKobo: parsedPrincipalKobo,
        tenorMonths: parsedTenor,
        monthlyIncomeKobo: parsedIncomeKobo,
        employmentStatus: String(employmentStatus || ""),
        purpose: String(purpose || ""),
        idempotencyKey: readIdempotencyKey4(req)
      });
      if (!result.idempotentReplay) {
        await customerNotificationStore.dispatch({
          userId: req.user.id,
          category: "LOANS" /* LOANS */,
          severity: "INFO" /* INFO */,
          title: "Credit Application Submitted",
          message: `Your ${result.loan.productName} request for ${formatNairaFromKobo(result.loan.principalKobo)} is now queued for underwriting review.`,
          actionUrl: "/app/loans",
          reference: result.loan.reference
        });
      }
      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay ? "Existing credit application returned (idempotent replay)." : "Credit application submitted for underwriting review.",
        data: {
          loan: result.loan,
          idempotentReplay: result.idempotentReplay
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);
loansRouter.get(
  "/:loanId",
  requirePermission("LOAN_READ_OWN" /* LOAN_READ_OWN */),
  async (req, res, next) => {
    try {
      const loan = await loanStore.findLoanById(req.params.loanId, true);
      if (!loan || loan.userId !== req.user.id) {
        throw new AppError("Loan facility not found.", 404, "LOAN_NOT_FOUND");
      }
      return res.json({
        success: true,
        data: loan,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);
loansRouter.post(
  "/:loanId/repay",
  requirePermission("LOAN_READ_OWN" /* LOAN_READ_OWN */),
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  loanRepayRateLimiter,
  async (req, res, next) => {
    try {
      const { amountNgn, amountKobo } = req.body || {};
      const parsedAmountKobo = parseAmountToKobo(
        { amountNgn, amountKobo },
        "repayment"
      );
      const result = await loanStore.repayLoan(req.user.id, req.params.loanId, {
        amountKobo: parsedAmountKobo,
        idempotencyKey: readIdempotencyKey4(req)
      });
      if (!result.idempotentReplay) {
        await customerNotificationStore.dispatch({
          userId: req.user.id,
          category: "LOANS" /* LOANS */,
          severity: "SUCCESS" /* SUCCESS */,
          title: result.loan.status === "REPAID" ? "Loan Fully Repaid" : "Loan Repayment Posted",
          message: result.loan.status === "REPAID" ? `Repayment of ${formatNairaFromKobo(parsedAmountKobo)} settled your ${result.loan.productName} (${result.loan.reference}) in full.` : `Repayment of ${formatNairaFromKobo(parsedAmountKobo)} applied to loan ${result.loan.reference}.`,
          actionUrl: "/app/statements",
          reference: result.loan.reference,
          email: {
            kind: "receipt",
            amountKobo: parsedAmountKobo,
            directionLabel: "Loan Repayment",
            counterparty: `${result.loan.productName} (${result.loan.reference})`,
            idempotencyKey: `loan-repay:${result.repayment.id}`
          }
        });
      }
      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay ? "Repayment already recorded (idempotent replay)." : result.loan.status === "REPAID" ? "Loan fully repaid and closed." : "Loan repayment posted successfully.",
        data: {
          loan: result.loan,
          repayment: result.repayment,
          ledgerTransactionId: result.ledgerTransactionId,
          idempotentReplay: result.idempotentReplay
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapLoanError(err));
    }
  }
);

// server/routes/adminLoans.ts
var import_express14 = require("express");
var adminLoansRouter = (0, import_express14.Router)();
var adminLoanApproveRateLimiter = createDistributedRateLimiter({
  scope: "admin:loans-approve",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 40,
  windowMsEnvVar: "RATE_LIMIT_ADMIN_LOANS_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_LOANS_APPROVE_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_LOAN_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many loan approval requests. Please wait a few minutes before retrying."
});
var adminLoanRejectRateLimiter = createDistributedRateLimiter({
  scope: "admin:loans-reject",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 60,
  windowMsEnvVar: "RATE_LIMIT_ADMIN_LOANS_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_ADMIN_LOANS_REJECT_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "ADMIN_LOAN_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many loan rejection requests. Please wait a few minutes before retrying."
});
var VALID_LOAN_STATUSES = new Set(Object.values(LoanStatus));
function mapAdminLoanError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof LoanDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : "Unable to process credit underwriting action.";
  if (msg.toLowerCase().includes("maximum wallet balance")) {
    return new AppError(msg, 422, "KYC_BALANCE_CEILING_EXCEEDED");
  }
  return new AppError(msg, 400, "CREDIT_UNDERWRITING_ERROR");
}
adminLoansRouter.post(
  "/auth/verify",
  adminAuthVerifyRateLimiter,
  async (req, res, next) => {
    try {
      const policy = getAdminBreakGlassPolicySummary();
      const rbacLoanReview = await resolveLoanReviewRbacSessionDetailed(req, res);
      if (rbacLoanReview.status === "authorized") {
        return res.json({
          success: true,
          message: "Credit underwriting session authenticated via RBAC.",
          data: {
            authenticated: true,
            role: rbacLoanReview.role,
            environment: process.env.NODE_ENV || "development",
            breakGlassAvailable: policy.breakGlassAvailable
          },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const { adminKey } = req.body || {};
      const headerKey = req.headers["x-admin-key"];
      const token = typeof adminKey === "string" ? adminKey.trim() : typeof headerKey === "string" ? headerKey.trim() : "";
      if (rbacLoanReview.status === "forbidden" && !token) {
        await recordAdminAccessDenied(
          req,
          rbacLoanReview.userId,
          rbacLoanReview.roles,
          "LOAN_REVIEW" /* LOAN_REVIEW */
        );
        return res.status(403).json({
          success: false,
          message: "Access forbidden: requires LOAN_REVIEW permission.",
          error: { code: "INSUFFICIENT_PERMISSIONS" },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      const bg = await authorizeAdminApiKeyBreakGlass(req, "general", {
        providedKey: token,
        action: "loans:auth:verify"
      });
      if (bg.status === "unconfigured") {
        return res.status(503).json({
          success: false,
          message: "Credit underwriting desk access is not configured.",
          data: { authenticated: false, breakGlassAvailable: false },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status === "forbidden") {
        return res.status(403).json({
          success: false,
          message: bg.message,
          error: { code: bg.code },
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      if (bg.status !== "authorized") {
        return res.status(401).json({
          success: false,
          message: "Invalid credentials for Beyond Financials credit underwriting.",
          data: { authenticated: false, breakGlassAvailable: policy.breakGlassAvailable },
          timestamp: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      return res.json({
        success: true,
        message: "Credit underwriting desk unlocked via admin key.",
        data: {
          authenticated: true,
          role: "ADMIN_KEY",
          environment: process.env.NODE_ENV || "development",
          breakGlassAvailable: policy.breakGlassAvailable
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapAdminLoanError(err));
    }
  }
);
adminLoansRouter.get(
  "/portfolio",
  loanReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "";
      const status = VALID_LOAN_STATUSES.has(rawStatus) ? rawStatus : void 0;
      const q = typeof req.query.q === "string" ? req.query.q.trim() : void 0;
      const report = await loanStore.getAdminPortfolioReport({ status, q });
      return res.json({
        success: true,
        data: report,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapAdminLoanError(err));
    }
  }
);
adminLoansRouter.get(
  "/:loanId",
  loanReadAuthMiddleware,
  async (req, res, next) => {
    try {
      const loan = await loanStore.findLoanById(req.params.loanId, true);
      if (!loan) {
        throw new AppError("Loan facility not found.", 404, "LOAN_NOT_FOUND");
      }
      return res.json({
        success: true,
        data: loan,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapAdminLoanError(err));
    }
  }
);
adminLoansRouter.post(
  "/:loanId/approve",
  loanReviewAuthMiddleware,
  adminLoanApproveRateLimiter,
  async (req, res, next) => {
    try {
      const { decisionNotes } = req.body || {};
      const actor = req.adminActor || "admin_underwriter";
      const result = await loanStore.approveAndDisburseLoan(
        req.params.loanId,
        actor,
        typeof decisionNotes === "string" ? decisionNotes : void 0
      );
      await customerNotificationStore.dispatch({
        userId: result.loan.userId,
        category: "LOANS" /* LOANS */,
        severity: "SUCCESS" /* SUCCESS */,
        title: "Loan Approved & Disbursed",
        message: `Your ${result.loan.productName} (${result.loan.reference}) has been approved. Net proceeds of ${formatNairaFromKobo(result.loan.netDisbursedKobo)} were credited to your NGN wallet.`,
        actionUrl: "/app/loans",
        reference: result.loan.reference,
        email: {
          kind: "receipt",
          amountKobo: result.loan.netDisbursedKobo,
          directionLabel: "Loan Disbursement Credit",
          counterparty: `${result.loan.productName} (${result.loan.tenorMonths} mo)`,
          idempotencyKey: `loan-disburse:${result.loan.id}`
        }
      });
      return res.status(200).json({
        success: true,
        message: `Loan ${result.loan.reference} approved and disbursed to borrower wallet.`,
        data: {
          loan: result.loan,
          transaction: result.journal.transaction
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapAdminLoanError(err));
    }
  }
);
adminLoansRouter.post(
  "/:loanId/reject",
  loanReviewAuthMiddleware,
  adminLoanRejectRateLimiter,
  async (req, res, next) => {
    try {
      const { reason } = req.body || {};
      const actor = req.adminActor || "admin_underwriter";
      const loan = await loanStore.rejectLoan(
        req.params.loanId,
        actor,
        typeof reason === "string" ? reason : ""
      );
      await customerNotificationStore.dispatch({
        userId: loan.userId,
        category: "LOANS" /* LOANS */,
        severity: "WARNING" /* WARNING */,
        title: "Credit Application Declined",
        message: `Your ${loan.productName} application (${loan.reference}) was not approved. Note: ${loan.decisionNotes || "Please review underwriting feedback."}`,
        actionUrl: "/app/loans",
        reference: loan.reference,
        email: {
          kind: "alert",
          statusLabel: "Application Declined",
          idempotencyKey: `loan-reject:${loan.id}`
        }
      });
      return res.status(200).json({
        success: true,
        message: `Loan application ${loan.reference} rejected.`,
        data: { loan },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapAdminLoanError(err));
    }
  }
);

// server/routes/bills.ts
var import_express15 = require("express");
var billsRouter = (0, import_express15.Router)();
var billPayRateLimiter = createDistributedRateLimiter({
  scope: "bills:pay",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 20,
  windowMsEnvVar: "RATE_LIMIT_BILLS_PAY_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_BILLS_PAY_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "BILL_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many bill payment requests. Please wait a few minutes before trying again."
});
billsRouter.use(requireAuth);
function readIdempotencyKey5(req) {
  const headerKey = req.headers["idempotency-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === "string" && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return void 0;
}
function mapBillError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof BillDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : "Unable to process utility bill request.";
  if (msg.toLowerCase().includes("insufficient")) {
    return new AppError(msg, 422, "INSUFFICIENT_FUNDS");
  }
  return new AppError(msg, 400, "BILL_PAYMENT_ERROR");
}
billsRouter.get(
  "/overview",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const overview = await billStore.getCustomerOverview(req.user.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);
billsRouter.post(
  "/pay",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  billPayRateLimiter,
  async (req, res, next) => {
    try {
      const {
        billerCode,
        customerIdentifier,
        planCode,
        amountNgn,
        amountKobo,
        saveAsNickname
      } = req.body || {};
      let parsedAmountKobo;
      if (amountKobo !== void 0 || amountNgn !== void 0 && String(amountNgn).trim() !== "") {
        parsedAmountKobo = parseAmountToKobo({ amountNgn, amountKobo }, "bill");
      }
      const result = await billStore.payBill(req.user.id, {
        billerCode: String(billerCode || ""),
        customerIdentifier: String(customerIdentifier || ""),
        planCode: typeof planCode === "string" ? planCode : void 0,
        amountKobo: parsedAmountKobo,
        saveAsNickname: typeof saveAsNickname === "string" ? saveAsNickname : void 0,
        idempotencyKey: readIdempotencyKey5(req)
      });
      if (!result.idempotentReplay) {
        const b = result.bill;
        await customerNotificationStore.dispatch({
          userId: req.user.id,
          category: "BILLS" /* BILLS */,
          severity: "SUCCESS" /* SUCCESS */,
          title: `${b.billerName} Payment Completed`,
          message: b.fulfillmentToken ? `Paid ${formatNairaFromKobo(b.totalDebitKobo)} for meter ${b.customerIdentifier}. Prepaid token: ${b.fulfillmentToken}.` : `Paid ${formatNairaFromKobo(b.totalDebitKobo)} for ${b.billerName} (${b.customerIdentifier}).`,
          actionUrl: "/app/bills",
          reference: b.reference,
          email: {
            kind: "receipt",
            amountKobo: b.totalDebitKobo,
            directionLabel: `Utility Bill (${b.category})`,
            counterparty: `${b.billerName} \xB7 ${b.customerIdentifier}`,
            token: b.fulfillmentToken || void 0,
            idempotencyKey: `bill-pay:${b.id}`
          }
        });
      }
      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay ? "Existing utility bill payment returned (idempotent replay)." : `${result.bill.billerName} payment completed.`,
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);
billsRouter.get(
  "/:billId/receipt",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const bill = await billStore.findBillById(req.params.billId);
      if (!bill || bill.userId !== req.user.id) {
        throw new AppError("Utility bill receipt not found.", 404, "BILL_NOT_FOUND");
      }
      return res.json({
        success: true,
        data: bill,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);
billsRouter.post(
  "/saved",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  async (req, res, next) => {
    try {
      const { billerCode, customerIdentifier, nickname } = req.body || {};
      const saved = await billStore.saveBiller(req.user.id, {
        billerCode: String(billerCode || ""),
        customerIdentifier: String(customerIdentifier || ""),
        nickname: String(nickname || "")
      });
      return res.status(201).json({
        success: true,
        message: "Biller saved for quick repeat payments.",
        data: saved,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);
billsRouter.delete(
  "/saved/:savedId",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  async (req, res, next) => {
    try {
      await billStore.deleteSavedBiller(req.user.id, req.params.savedId);
      return res.json({
        success: true,
        message: "Saved biller removed.",
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapBillError(err));
    }
  }
);

// server/routes/investments.ts
var import_express16 = require("express");
var investmentsRouter = (0, import_express16.Router)();
var investmentSubscribeRateLimiter = createDistributedRateLimiter({
  scope: "investments:subscribe",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 10,
  windowMsEnvVar: "RATE_LIMIT_INVESTMENTS_SUBSCRIBE_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_INVESTMENTS_SUBSCRIBE_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "INVESTMENT_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many investment subscription requests. Please wait a few minutes before retrying."
});
var investmentRedeemRateLimiter = createDistributedRateLimiter({
  scope: "investments:redeem",
  windowMs: 15 * 60 * 1e3,
  maxRequests: 10,
  windowMsEnvVar: "RATE_LIMIT_INVESTMENTS_REDEEM_WINDOW_MS",
  maxRequestsEnvVar: "RATE_LIMIT_INVESTMENTS_REDEEM_MAX",
  keyGenerator: buildUserOrHashedIpSubject,
  errorCode: "INVESTMENT_RATE_LIMITED",
  failureMode: "fail-closed",
  message: "Too many investment redemption requests. Please wait a few minutes before retrying."
});
investmentsRouter.use(requireAuth);
function readIdempotencyKey6(req) {
  const headerKey = req.headers["idempotency-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim().slice(0, 120);
  }
  const bodyKey = req.body?.idempotencyKey;
  if (typeof bodyKey === "string" && bodyKey.trim()) {
    return bodyKey.trim().slice(0, 120);
  }
  return void 0;
}
function mapInvestmentError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof InvestmentDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  const msg = err instanceof Error ? err.message : "Unable to process investment request.";
  if (msg.toLowerCase().includes("insufficient")) {
    return new AppError(msg, 422, "INSUFFICIENT_FUNDS");
  }
  return new AppError(msg, 400, "INVESTMENT_ERROR");
}
investmentsRouter.get(
  "/overview",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const overview = await investmentStore.getCustomerOverview(req.user.id);
      return res.json({
        success: true,
        data: overview,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);
investmentsRouter.post(
  "/subscribe",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  investmentSubscribeRateLimiter,
  async (req, res, next) => {
    try {
      if (!isCapitalMarketsExecutionEnabled()) {
        throw new AppError(
          "Investment subscriptions are currently unavailable because external broker execution, settlement, and independent custody arrangements are not yet connected. Your NGN wallet was not debited.",
          503,
          "INVESTMENT_EXECUTION_UNAVAILABLE"
        );
      }
      const { instrumentCode, amountNgn, amountKobo, riskDisclosureAccepted } = req.body || {};
      const principalKobo = parseAmountToKobo({ amountNgn, amountKobo }, "investment");
      const result = await investmentStore.subscribe(req.user.id, {
        instrumentCode: String(instrumentCode || ""),
        principalKobo,
        riskDisclosureAccepted: Boolean(riskDisclosureAccepted),
        idempotencyKey: readIdempotencyKey6(req)
      });
      if (!result.idempotentReplay) {
        const pos = result.position;
        await customerNotificationStore.dispatch({
          userId: req.user.id,
          category: "INVESTMENTS" /* INVESTMENTS */,
          severity: "SUCCESS" /* SUCCESS */,
          title: "Investment Subscription Confirmed",
          message: `Subscribed ${formatNairaFromKobo(pos.principalKobo)} to ${pos.instrumentName} (${pos.reference}).`,
          actionUrl: "/app/investments",
          reference: pos.reference,
          email: {
            kind: "receipt",
            amountKobo: pos.principalKobo,
            directionLabel: "Capital Markets Subscription",
            counterparty: pos.instrumentName,
            idempotencyKey: `inv-sub:${pos.id}`
          }
        });
      }
      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay ? "Existing investment subscription returned (idempotent replay)." : `Subscribed to ${result.position.instrumentName}.`,
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);
investmentsRouter.get(
  "/positions/:positionId",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const position = await investmentStore.findPositionById(req.params.positionId);
      if (!position || position.userId !== req.user.id) {
        throw new AppError("Investment position not found.", 404, "POSITION_NOT_FOUND");
      }
      const events = await investmentStore.listPositionEvents(position.id);
      return res.json({
        success: true,
        data: { position, events },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);
investmentsRouter.post(
  "/positions/:positionId/redeem",
  requirePermission("TRANSACTION_INITIATE" /* TRANSACTION_INITIATE */),
  investmentRedeemRateLimiter,
  async (req, res, next) => {
    try {
      const { confirmEarlyExit } = req.body || {};
      const result = await investmentStore.redeemPosition(req.user.id, req.params.positionId, {
        confirmEarlyExit: Boolean(confirmEarlyExit),
        idempotencyKey: readIdempotencyKey6(req)
      });
      if (!result.idempotentReplay) {
        const pos = result.position;
        const payoutKobo = pos.netPayoutKobo ?? pos.principalKobo;
        await customerNotificationStore.dispatch({
          userId: req.user.id,
          category: "INVESTMENTS" /* INVESTMENTS */,
          severity: "SUCCESS" /* SUCCESS */,
          title: "Investment Position Redeemed",
          message: `Redeemed ${pos.instrumentName} (${pos.reference}). Net proceeds of ${formatNairaFromKobo(payoutKobo)} credited to your NGN wallet.`,
          actionUrl: "/app/investments",
          reference: pos.reference,
          email: {
            kind: "receipt",
            amountKobo: payoutKobo,
            directionLabel: "Capital Markets Redemption",
            counterparty: pos.instrumentName,
            idempotencyKey: `inv-redeem:${pos.id}`
          }
        });
      }
      return res.status(result.idempotentReplay ? 200 : 201).json({
        success: true,
        message: result.idempotentReplay ? "Existing redemption returned (idempotent replay)." : `${result.position.instrumentName} redeemed to your NGN wallet.`,
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapInvestmentError(err));
    }
  }
);

// server/routes/notifications.ts
var import_express17 = require("express");
var notificationsRouter = (0, import_express17.Router)();
notificationsRouter.use(requireAuth);
var VALID_CATEGORIES2 = new Set(Object.values(NotificationCategory));
notificationsRouter.get("/", async (req, res, next) => {
  try {
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 30;
    const unreadOnly = req.query.unreadOnly === "true" || req.query.unreadOnly === "1";
    const rawCat = typeof req.query.category === "string" ? req.query.category.trim().toUpperCase() : "";
    const category = VALID_CATEGORIES2.has(rawCat) ? rawCat : void 0;
    const data = await customerNotificationStore.listForUser(req.user.id, {
      limit,
      unreadOnly,
      category
    });
    res.setHeader("Cache-Control", "no-store, private");
    return res.json({
      success: true,
      data,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    return next(error);
  }
});
notificationsRouter.patch("/:id/read", async (req, res, next) => {
  try {
    const updated = await customerNotificationStore.markRead(req.user.id, req.params.id);
    if (!updated) {
      throw new AppError("Notification not found.", 404, "NOTIFICATION_NOT_FOUND");
    }
    return res.json({
      success: true,
      data: { notification: updated },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    return next(error);
  }
});
notificationsRouter.post("/read-all", async (req, res, next) => {
  try {
    const markedCount = await customerNotificationStore.markAllRead(req.user.id);
    return res.json({
      success: true,
      message: markedCount > 0 ? `Marked ${markedCount} notification${markedCount === 1 ? "" : "s"} as read.` : "All notifications are already read.",
      data: { markedCount },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    return next(error);
  }
});
notificationsRouter.put("/preferences", async (req, res, next) => {
  try {
    const body = req.body || {};
    const fields = [
      "emailWalletAlerts",
      "emailLoanAlerts",
      "emailBillReceipts",
      "emailInvestmentAlerts",
      "emailKycSecurityAlerts",
      "inAppEnabled"
    ];
    const patch = {};
    for (const key of fields) {
      if (body[key] !== void 0) {
        if (typeof body[key] !== "boolean") {
          throw new AppError(`${key} must be a boolean value.`, 400, "VALIDATION_ERROR");
        }
        patch[key] = body[key];
      }
    }
    const preferences = await customerNotificationStore.updatePreferences(req.user.id, patch);
    return res.json({
      success: true,
      message: "Notification preferences saved.",
      data: { preferences },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    return next(error);
  }
});

// server/routes/statements.ts
var import_express18 = require("express");

// server/services/statementService.ts
var import_crypto12 = __toESM(require("crypto"), 1);
var StatementDomainError = class extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = "StatementDomainError";
  }
};
function sanitizeCsvCell(raw) {
  const str = raw === null || raw === void 0 ? "" : String(raw);
  const cleaned = str.replace(/\r\n/g, " ").replace(/[\r\n]/g, " ");
  const safe = /^[=+\-@\t]|^\s+[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
function csvRow(cells) {
  return cells.map(sanitizeCsvCell).join(",");
}
function koboToDecimalString(kobo) {
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(kobo));
  const naira = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${sign}${naira}.${rem}`;
}
function resolveStatementMonth(rawMonth) {
  let month = (rawMonth || "").trim();
  if (!month) {
    const now = /* @__PURE__ */ new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    month = `${y}-${m}`;
  }
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new StatementDomainError(
      "Statement month must use YYYY-MM format (e.g. 2026-12).",
      400,
      "INVALID_STATEMENT_MONTH"
    );
  }
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  if (year < 2020 || year > 2100) {
    throw new StatementDomainError(
      "Statement year is outside the supported range.",
      400,
      "INVALID_STATEMENT_MONTH"
    );
  }
  const startDate = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0, 0));
  const periodLabel = startDate.toLocaleDateString("en-NG", {
    month: "long",
    year: "numeric",
    timeZone: "UTC"
  });
  return {
    month,
    periodStart: startDate.toISOString(),
    periodEnd: endDate.toISOString(),
    periodLabel
  };
}
var StatementService = class {
  async generateMonthlyWalletStatement(userId, rawMonth) {
    const { month, periodStart, periodEnd, periodLabel } = resolveStatementMonth(rawMonth);
    const [user, wallet, kyc, periodData] = await Promise.all([
      userStore.findById(userId),
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
      ledgerStore.listCustomerPeriodStatement(userId, periodStart, periodEnd)
    ]);
    if (!user) {
      throw new StatementDomainError("Customer account not found.", 404, "USER_NOT_FOUND");
    }
    if (!wallet || !periodData) {
      throw new StatementDomainError(
        "Activate your NGN wallet before generating a monthly wallet statement.",
        404,
        "WALLET_NOT_FOUND"
      );
    }
    let totalCreditsKobo = 0;
    let totalDebitsKobo = 0;
    let totalFeesKobo = 0;
    const entries = periodData.entries.map((entry) => {
      const isCredit = entry.direction === "CREDIT" /* CREDIT */;
      const creditKobo = isCredit ? entry.amountKobo : 0;
      const debitKobo = isCredit ? 0 : entry.amountKobo;
      totalCreditsKobo += creditKobo;
      totalDebitsKobo += debitKobo;
      totalFeesKobo += entry.feeKobo;
      return {
        entryId: entry.entryId,
        transactionId: entry.transactionId,
        postedAt: entry.postedAt,
        reference: entry.reference,
        transactionType: entry.transactionType,
        status: entry.status,
        direction: entry.direction,
        debitKobo,
        creditKobo,
        feeKobo: entry.feeKobo,
        balanceAfterKobo: entry.balanceAfterKobo,
        narration: entry.narration,
        counterpartyLabel: entry.counterpartyLabel
      };
    });
    const openingBalanceKobo = periodData.openingBalanceKobo;
    const expectedClosingKobo = openingBalanceKobo + totalCreditsKobo - totalDebitsKobo;
    const closingBalanceKobo = entries.length > 0 ? entries[entries.length - 1].balanceAfterKobo : openingBalanceKobo;
    const isReconciled = expectedClosingKobo === closingBalanceKobo;
    const canonicalPayload = JSON.stringify({
      userId: user.id,
      accountNumber: wallet.accountNumber,
      month,
      openingBalanceKobo,
      totalCreditsKobo,
      totalDebitsKobo,
      closingBalanceKobo,
      entryIds: entries.map((e) => `${e.entryId}:${e.balanceAfterKobo}`)
    });
    const verificationHash = import_crypto12.default.createHash("sha256").update(canonicalPayload).digest("hex").toUpperCase();
    return {
      statementId: `BF-STM-${month.replace("-", "")}-${wallet.accountNumber.slice(-4)}`,
      month,
      periodLabel,
      periodStart,
      periodEnd,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      currency: "NGN",
      accountHolderName: `${user.firstName} ${user.lastName}`,
      accountHolderEmail: user.email,
      accountNumber: wallet.accountNumber,
      accountStatus: wallet.status,
      kycTier: kyc.currentTier,
      openingBalanceKobo,
      totalCreditsKobo,
      totalDebitsKobo,
      totalFeesKobo,
      netChangeKobo: totalCreditsKobo - totalDebitsKobo,
      closingBalanceKobo,
      entryCount: entries.length,
      isReconciled,
      verificationHash,
      entries
    };
  }
  formatWalletStatementCsv(statement) {
    const lines = [
      csvRow(["Beyond Financials - Official Monthly NGN Wallet Statement"]),
      csvRow(["Statement ID", statement.statementId]),
      csvRow(["Account Holder", statement.accountHolderName]),
      csvRow(["Account Number", statement.accountNumber]),
      csvRow(["KYC Tier", statement.kycTier]),
      csvRow(["Statement Period", `${statement.periodLabel} (${statement.month})`]),
      csvRow(["Generated At (UTC)", statement.generatedAt]),
      csvRow(["Opening Balance (NGN)", koboToDecimalString(statement.openingBalanceKobo)]),
      csvRow(["Total Credits (NGN)", koboToDecimalString(statement.totalCreditsKobo)]),
      csvRow(["Total Debits (NGN)", koboToDecimalString(statement.totalDebitsKobo)]),
      csvRow(["Closing Balance (NGN)", koboToDecimalString(statement.closingBalanceKobo)]),
      csvRow(["Ledger Reconciliation", statement.isReconciled ? "RECONCILED" : "CHECK_REQUIRED"]),
      csvRow(["Verification SHA-256", statement.verificationHash]),
      "",
      csvRow([
        "Posted Date (UTC)",
        "Reference",
        "Transaction Type",
        "Description",
        "Counterparty",
        "Debit (NGN)",
        "Credit (NGN)",
        "Fee (NGN)",
        "Running Balance (NGN)",
        "Status"
      ])
    ];
    for (const entry of statement.entries) {
      lines.push(
        csvRow([
          entry.postedAt,
          entry.reference,
          entry.transactionType,
          entry.narration,
          entry.counterpartyLabel || "",
          entry.debitKobo > 0 ? koboToDecimalString(entry.debitKobo) : "",
          entry.creditKobo > 0 ? koboToDecimalString(entry.creditKobo) : "",
          entry.feeKobo > 0 ? koboToDecimalString(entry.feeKobo) : "0.00",
          koboToDecimalString(entry.balanceAfterKobo),
          entry.status
        ])
      );
    }
    return `${lines.join("\r\n")}\r
`;
  }
  async generateLoanStatement(userId, loanId) {
    const [user, loan] = await Promise.all([
      userStore.findById(userId),
      loanStore.findLoanById(loanId, true)
    ]);
    if (!user) {
      throw new StatementDomainError("Customer account not found.", 404, "USER_NOT_FOUND");
    }
    if (!loan || loan.userId !== userId) {
      throw new StatementDomainError("Loan facility not found.", 404, "LOAN_NOT_FOUND");
    }
    const totalPaidKobo = loan.principalPaidKobo + loan.interestPaidKobo;
    const totalRemainingKobo = loan.principalOutstandingKobo + loan.interestOutstandingKobo;
    const canonicalPayload = JSON.stringify({
      userId: user.id,
      loanId: loan.id,
      reference: loan.reference,
      status: loan.status,
      principalKobo: loan.principalKobo,
      totalPaidKobo,
      totalRemainingKobo,
      repaymentIds: (loan.repayments || []).map((r) => `${r.id}:${r.amountKobo}`)
    });
    const verificationHash = import_crypto12.default.createHash("sha256").update(canonicalPayload).digest("hex").toUpperCase();
    return {
      statementId: `BF-LNSTM-${loan.reference.slice(-6)}`,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      currency: "NGN",
      borrowerName: `${user.firstName} ${user.lastName}`,
      borrowerEmail: user.email,
      loan,
      totalPaidKobo,
      totalRemainingKobo,
      verificationHash
    };
  }
  formatLoanStatementCsv(doc) {
    const { loan } = doc;
    const lines = [
      csvRow(["Beyond Financials - Official Credit Facility Statement"]),
      csvRow(["Statement ID", doc.statementId]),
      csvRow(["Borrower", doc.borrowerName]),
      csvRow(["Loan Reference", loan.reference]),
      csvRow(["Product", loan.productName]),
      csvRow(["Status", loan.status]),
      csvRow(["Generated At (UTC)", doc.generatedAt]),
      csvRow(["Principal Approved (NGN)", koboToDecimalString(loan.principalKobo)]),
      csvRow(["Origination Fee (NGN)", koboToDecimalString(loan.originationFeeKobo)]),
      csvRow(["Net Disbursed (NGN)", koboToDecimalString(loan.netDisbursedKobo)]),
      csvRow(["Total Repayable (NGN)", koboToDecimalString(loan.totalRepayableKobo)]),
      csvRow(["Total Paid To Date (NGN)", koboToDecimalString(doc.totalPaidKobo)]),
      csvRow(["Remaining Balance (NGN)", koboToDecimalString(doc.totalRemainingKobo)]),
      csvRow(["Verification SHA-256", doc.verificationHash]),
      "",
      csvRow(["REPAYMENT HISTORY"]),
      csvRow([
        "Date (UTC)",
        "Repayment ID",
        "Ledger Transaction ID",
        "Total Paid (NGN)",
        "Principal Paid (NGN)",
        "Interest Paid (NGN)"
      ])
    ];
    for (const rep of loan.repayments || []) {
      lines.push(
        csvRow([
          rep.createdAt,
          rep.id,
          rep.ledgerTransactionId,
          koboToDecimalString(rep.amountKobo),
          koboToDecimalString(rep.principalPaidKobo),
          koboToDecimalString(rep.interestPaidKobo)
        ])
      );
    }
    lines.push("");
    lines.push(csvRow(["AMORTIZATION SCHEDULE"]));
    lines.push(
      csvRow([
        "Installment #",
        "Due Date (UTC)",
        "Principal Due (NGN)",
        "Interest Due (NGN)",
        "Total Due (NGN)",
        "Principal Paid (NGN)",
        "Interest Paid (NGN)",
        "Status"
      ])
    );
    for (const inst of loan.installments || []) {
      lines.push(
        csvRow([
          inst.installmentNumber,
          inst.dueDate,
          koboToDecimalString(inst.principalDueKobo),
          koboToDecimalString(inst.interestDueKobo),
          koboToDecimalString(inst.totalDueKobo),
          koboToDecimalString(inst.principalPaidKobo),
          koboToDecimalString(inst.interestPaidKobo),
          inst.status
        ])
      );
    }
    return `${lines.join("\r\n")}\r
`;
  }
};
var statementService = new StatementService();

// server/routes/statements.ts
var statementsRouter = (0, import_express18.Router)();
statementsRouter.use(requireAuth);
function statementRateLimiter(bucket, maxProd) {
  return createDistributedRateLimiter({
    scope: `statements:${bucket}`,
    windowMs: 15 * 60 * 1e3,
    maxRequests: maxProd,
    windowMsEnvVar: "RATE_LIMIT_STATEMENT_WINDOW_MS",
    maxRequestsEnvVar: bucket === "export" ? "RATE_LIMIT_STATEMENT_EXPORT_MAX" : "RATE_LIMIT_STATEMENT_EMAIL_MAX",
    keyGenerator: buildUserOrHashedIpSubject,
    errorCode: "STATEMENT_RATE_LIMITED",
    failureMode: "fail-closed",
    message: "Too many statement export requests. Please wait a few minutes before retrying."
  });
}
function mapStatementError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof StatementDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : "Unable to generate account statement.",
    400,
    "STATEMENT_ERROR"
  );
}
statementsRouter.get(
  "/wallet",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  async (req, res, next) => {
    try {
      const month = typeof req.query.month === "string" ? req.query.month : void 0;
      const statement = await statementService.generateMonthlyWalletStatement(req.user.id, month);
      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        success: true,
        data: statement,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);
statementsRouter.get(
  "/wallet/csv",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  statementRateLimiter("export", 30),
  async (req, res, next) => {
    try {
      const month = typeof req.query.month === "string" ? req.query.month : void 0;
      const statement = await statementService.generateMonthlyWalletStatement(req.user.id, month);
      const csv = statementService.formatWalletStatementCsv(statement);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="beyond-wallet-statement-${statement.month}.csv"`
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store, private");
      return res.status(200).send(csv);
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);
statementsRouter.post(
  "/wallet/email",
  requirePermission("TRANSACTION_READ_OWN" /* TRANSACTION_READ_OWN */),
  statementRateLimiter("email", 5),
  async (req, res, next) => {
    try {
      const month = typeof req.body?.month === "string" ? req.body.month : void 0;
      const statement = await statementService.generateMonthlyWalletStatement(req.user.id, month);
      const minuteBucket = Math.floor(Date.now() / 6e4);
      const emailStatus = await notifyMonthlyStatementSummary({
        email: statement.accountHolderEmail,
        firstName: req.user.firstName,
        periodLabel: statement.periodLabel,
        accountNumber: statement.accountNumber,
        openingBalance: formatNairaFromKobo(statement.openingBalanceKobo),
        totalCredits: formatNairaFromKobo(statement.totalCreditsKobo),
        totalDebits: formatNairaFromKobo(statement.totalDebitsKobo),
        closingBalance: formatNairaFromKobo(statement.closingBalanceKobo),
        entryCount: statement.entryCount,
        verificationHash: statement.verificationHash,
        idempotencyKey: `statement-email:${req.user.id}:${statement.month}:${minuteBucket}`
      });
      return res.json({
        success: true,
        message: emailStatus === "accepted" ? `Statement summary for ${statement.periodLabel} has been queued for your registered email.` : `Statement summary generated for ${statement.periodLabel} (email delivery status: ${emailStatus}).`,
        data: {
          statementId: statement.statementId,
          month: statement.month,
          emailStatus
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);
statementsRouter.get(
  "/loans/:loanId",
  requirePermission("LOAN_READ_OWN" /* LOAN_READ_OWN */),
  async (req, res, next) => {
    try {
      const doc = await statementService.generateLoanStatement(req.user.id, req.params.loanId);
      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        success: true,
        data: doc,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);
statementsRouter.get(
  "/loans/:loanId/csv",
  requirePermission("LOAN_READ_OWN" /* LOAN_READ_OWN */),
  statementRateLimiter("export", 30),
  async (req, res, next) => {
    try {
      const doc = await statementService.generateLoanStatement(req.user.id, req.params.loanId);
      const csv = statementService.formatLoanStatementCsv(doc);
      const safeRef = doc.loan.reference.replace(/[^A-Za-z0-9_-]/g, "");
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="beyond-loan-statement-${safeRef}.csv"`
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store, private");
      return res.status(200).send(csv);
    } catch (err) {
      return next(mapStatementError(err));
    }
  }
);

// server/routes/wealth.ts
var import_express19 = require("express");

// server/types/wealth.ts
var WealthProgramCode = /* @__PURE__ */ ((WealthProgramCode3) => {
  WealthProgramCode3["GLOBAL_MARKETS"] = "GLOBAL_MARKETS";
  WealthProgramCode3["MULTI_CURRENCY_FX"] = "MULTI_CURRENCY_FX";
  WealthProgramCode3["DIGITAL_ASSETS"] = "DIGITAL_ASSETS";
  return WealthProgramCode3;
})(WealthProgramCode || {});
var WealthEnrollmentStatus = /* @__PURE__ */ ((WealthEnrollmentStatus2) => {
  WealthEnrollmentStatus2["PENDING_COMPLIANCE"] = "PENDING_COMPLIANCE";
  WealthEnrollmentStatus2["APPROVED_PRE_ACCESS"] = "APPROVED_PRE_ACCESS";
  WealthEnrollmentStatus2["RESUBMISSION_REQUIRED"] = "RESUBMISSION_REQUIRED";
  WealthEnrollmentStatus2["DECLINED"] = "DECLINED";
  return WealthEnrollmentStatus2;
})(WealthEnrollmentStatus || {});
var WealthReviewDecision = /* @__PURE__ */ ((WealthReviewDecision2) => {
  WealthReviewDecision2["APPROVE_PRE_ACCESS"] = "APPROVE_PRE_ACCESS";
  WealthReviewDecision2["REQUEST_RESUBMISSION"] = "REQUEST_RESUBMISSION";
  WealthReviewDecision2["DECLINE"] = "DECLINE";
  return WealthReviewDecision2;
})(WealthReviewDecision || {});
var RiskTolerance = /* @__PURE__ */ ((RiskTolerance3) => {
  RiskTolerance3["CONSERVATIVE"] = "CONSERVATIVE";
  RiskTolerance3["BALANCED"] = "BALANCED";
  RiskTolerance3["GROWTH"] = "GROWTH";
  return RiskTolerance3;
})(RiskTolerance || {});
var InvestmentHorizon = /* @__PURE__ */ ((InvestmentHorizon3) => {
  InvestmentHorizon3["SHORT_TERM"] = "SHORT_TERM";
  InvestmentHorizon3["MEDIUM_TERM"] = "MEDIUM_TERM";
  InvestmentHorizon3["LONG_TERM"] = "LONG_TERM";
  return InvestmentHorizon3;
})(InvestmentHorizon || {});
var ExperienceLevel = /* @__PURE__ */ ((ExperienceLevel3) => {
  ExperienceLevel3["BEGINNER"] = "BEGINNER";
  ExperienceLevel3["INTERMEDIATE"] = "INTERMEDIATE";
  ExperienceLevel3["EXPERIENCED"] = "EXPERIENCED";
  return ExperienceLevel3;
})(ExperienceLevel || {});
var INDICATIVE_FX_RATES = [
  {
    currency: "USD",
    symbol: "$",
    label: "US Dollar",
    ngnPerUnit: 1550,
    sourceLabel: "Indicative NAFEM / CBN reference reporting rate",
    asOfDate: "2026-12-17"
  },
  {
    currency: "GBP",
    symbol: "\xA3",
    label: "British Pound",
    ngnPerUnit: 1965,
    sourceLabel: "Indicative CBN cross-rate reference",
    asOfDate: "2026-12-17"
  },
  {
    currency: "EUR",
    symbol: "\u20AC",
    label: "Euro",
    ngnPerUnit: 1645,
    sourceLabel: "Indicative CBN cross-rate reference",
    asOfDate: "2026-12-17"
  }
];
var WEALTH_PROGRAMS = [
  {
    code: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    name: "Multi-Currency Treasury Accounts (USD, GBP & EUR)",
    regulatoryFramework: "CBN Authorised Dealer & Domiciliary Partner Framework",
    minKycTierToApply: "TIER_2" /* TIER_2 */,
    minKycTierForApproval: "TIER_2" /* TIER_2 */,
    custodyModel: "Segregated partner-bank multi-currency settlement accounts",
    disclosureVersion: "FX-DISC-2026.1",
    launchStage: "Compliance Pre-Onboarding",
    summary: "Hold and receive USD, GBP, and EUR treasury balances for global savings, diaspora remittances, and cross-border settlements once partner banking rails activate.",
    eligibilityChecklist: [
      "Verified Tier 2 KYC (BVN or NIN + Government ID)",
      "Completed Investor Suitability & Source-of-Wealth profile",
      "Sanctions and Politically Exposed Person (PEP) attestation"
    ],
    riskDisclosure: "Foreign-currency accounts are subject to exchange-rate volatility, CBN cross-border repatriation guidelines, and correspondent banking settlement windows. Indicative rates shown in the portal are for reporting reference only."
  },
  {
    code: "GLOBAL_MARKETS" /* GLOBAL_MARKETS */,
    name: "Global Capital Markets & Sovereign Eurobonds",
    regulatoryFramework: "SEC Nigeria Capital Markets & Regulated Broker-Dealer Custody",
    minKycTierToApply: "TIER_2" /* TIER_2 */,
    minKycTierForApproval: "TIER_2" /* TIER_2 */,
    custodyModel: "Omnibus / segregated regulated custodian account",
    disclosureVersion: "GCM-DISC-2026.1",
    launchStage: "Compliance Pre-Onboarding",
    summary: "Access Nigerian USD Sovereign Eurobonds, global treasury ETFs, and diversified international index funds with transparent custody reporting.",
    eligibilityChecklist: [
      "Verified Tier 2 KYC or higher",
      "Completed Investor Suitability & Risk Tolerance assessment",
      "Acceptance of market-price fluctuation and FX risk disclosures"
    ],
    riskDisclosure: "Capital markets instruments fluctuate in value and are not bank deposits or NDIC-insured. You may receive back less than your original investment, and foreign-denominated assets carry currency conversion risk."
  },
  {
    code: "DIGITAL_ASSETS" /* DIGITAL_ASSETS */,
    name: "Regulated Digital Assets Custody Foundation",
    regulatoryFramework: "SEC Nigeria ARIP / VASP Regulatory Sandbox Alignment",
    minKycTierToApply: "TIER_2" /* TIER_2 */,
    minKycTierForApproval: "TIER_3" /* TIER_3 */,
    custodyModel: "Qualified institutional cold-storage & travel-rule compliant custody",
    disclosureVersion: "VASP-DISC-2026.1",
    launchStage: "Enhanced Compliance Gate (Tier 3)",
    summary: "Compliance-first pre-qualification for regulated stablecoin treasury instruments and institutional digital asset custody\u2014strictly subject to SEC licensing and Tier 3 Enhanced KYC approval.",
    eligibilityChecklist: [
      "Tier 2 KYC required to apply; Tier 3 Enhanced KYC (Proof of Address) mandatory for final approval",
      "Completed Investor Suitability assessment with explicit volatility acknowledgment",
      "Enhanced AML/CFT, sanctions, and source-of-wealth compliance review"
    ],
    riskDisclosure: "Digital assets carry high price volatility, regulatory uncertainty, and technology custody risks. Beyond Financials does not currently execute live retail crypto trading; approval grants pre-qualified compliance clearance only when licensed custody launches."
  }
];
var WEALTH_PROGRAM_MAP = {
  ["MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */]: WEALTH_PROGRAMS[0],
  ["GLOBAL_MARKETS" /* GLOBAL_MARKETS */]: WEALTH_PROGRAMS[1],
  ["DIGITAL_ASSETS" /* DIGITAL_ASSETS */]: WEALTH_PROGRAMS[2]
};
var WEALTH_REFERENCE_CATALOG = [
  {
    code: "FX_USD_TREASURY",
    symbol: "USD / NGN",
    name: "US Dollar Treasury Account",
    track: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    denomination: "USD",
    indicativeReferenceLabel: "\u20A61,550.00 / $1 (Ref)",
    riskProfile: "LOW",
    requiredProgram: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    custodyNote: "Partner domiciliary settlement custody",
    summary: "USD cash holding account for international inflows, tuition, and dollar-denominated liquidity."
  },
  {
    code: "FX_GBP_TREASURY",
    symbol: "GBP / NGN",
    name: "British Pound Treasury Account",
    track: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    denomination: "GBP",
    indicativeReferenceLabel: "\u20A61,965.00 / \xA31 (Ref)",
    riskProfile: "LOW",
    requiredProgram: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    custodyNote: "UK-correspondent settlement custody",
    summary: "GBP settlement sleeve designed for UK education, diaspora inflows, and sterling obligations."
  },
  {
    code: "FX_EUR_TREASURY",
    symbol: "EUR / NGN",
    name: "Euro Treasury Account",
    track: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    denomination: "EUR",
    indicativeReferenceLabel: "\u20A61,645.00 / \u20AC1 (Ref)",
    riskProfile: "LOW",
    requiredProgram: "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */,
    custodyNote: "SEPA-correspondent settlement custody",
    summary: "EUR multi-currency liquidity account for European trade and personal reserve diversification."
  },
  {
    code: "NG_EUROBOND_2031",
    symbol: "FGN 2031 USD",
    name: "Nigeria Sovereign USD Eurobond (2031)",
    track: "GLOBAL_CAPITAL_MARKETS" /* GLOBAL_CAPITAL_MARKETS */,
    denomination: "USD",
    indicativeReferenceLabel: "Sovereign Fixed Income \xB7 USD",
    riskProfile: "MODERATE",
    requiredProgram: "GLOBAL_MARKETS" /* GLOBAL_MARKETS */,
    custodyNote: "Euroclear / SEC-regulated sub-custodian",
    summary: "USD-denominated Federal Government of Nigeria sovereign debt obligation with semi-annual coupons."
  },
  {
    code: "US_TBILL_ETF_REF",
    symbol: "US-TBILL",
    name: "Short-Duration US Treasury ETF Sleeve",
    track: "GLOBAL_CAPITAL_MARKETS" /* GLOBAL_CAPITAL_MARKETS */,
    denomination: "USD",
    indicativeReferenceLabel: "0\u20133 Month US Treasuries \xB7 USD",
    riskProfile: "LOW",
    requiredProgram: "GLOBAL_MARKETS" /* GLOBAL_MARKETS */,
    custodyNote: "Regulated US broker-dealer custody",
    summary: "Short-duration sovereign US government bill exposure for low-volatility dollar reserve management."
  },
  {
    code: "GLOBAL_EQUITY_INDEX",
    symbol: "GLB-IDX",
    name: "Global Broad Equity Index Sleeve",
    track: "GLOBAL_CAPITAL_MARKETS" /* GLOBAL_CAPITAL_MARKETS */,
    denomination: "USD",
    indicativeReferenceLabel: "Diversified Global Equities \xB7 USD",
    riskProfile: "MODERATE",
    requiredProgram: "GLOBAL_MARKETS" /* GLOBAL_MARKETS */,
    custodyNote: "Regulated international custodian",
    summary: "Long-term wealth compounding across diversified global large-cap equities for balanced/growth investors."
  },
  {
    code: "USDC_REGULATED_VAULT",
    symbol: "USDC",
    name: "Regulated USD Stablecoin Custody",
    track: "REGULATED_DIGITAL_ASSETS" /* REGULATED_DIGITAL_ASSETS */,
    denomination: "USD",
    indicativeReferenceLabel: "1:1 USD Reserve Attested \xB7 Pre-Launch",
    riskProfile: "MODERATE",
    requiredProgram: "DIGITAL_ASSETS" /* DIGITAL_ASSETS */,
    custodyNote: "SEC ARIP / VASP qualified cold custody",
    summary: "Institutional-grade compliant USDC custody with travel-rule screening, subject to SEC Nigeria approval."
  },
  {
    code: "BTC_INSTITUTIONAL_CUSTODY",
    symbol: "BTC",
    name: "Bitcoin Qualified Custody Sleeve",
    track: "REGULATED_DIGITAL_ASSETS" /* REGULATED_DIGITAL_ASSETS */,
    denomination: "USD",
    indicativeReferenceLabel: "High-Volatility Digital Asset \xB7 Pre-Launch",
    riskProfile: "ELEVATED",
    requiredProgram: "DIGITAL_ASSETS" /* DIGITAL_ASSETS */,
    custodyNote: "Segregated multi-sig institutional vault",
    summary: "Long-term institutional Bitcoin custody for Tier 3 enhanced-KYC clients after regulatory launch."
  },
  {
    code: "TOKENIZED_TBILL_PILOT",
    symbol: "T-BILL-DIG",
    name: "Tokenized Money Market Note (Pilot)",
    track: "REGULATED_DIGITAL_ASSETS" /* REGULATED_DIGITAL_ASSETS */,
    denomination: "USD",
    indicativeReferenceLabel: "On-Chain Sovereign Yield \xB7 Sandbox",
    riskProfile: "MODERATE",
    requiredProgram: "DIGITAL_ASSETS" /* DIGITAL_ASSETS */,
    custodyNote: "Permissioned whitelist custody rail",
    summary: "Permissioned tokenized treasury instrument exploring T+0 settlement under regulatory oversight."
  }
];
var WEALTH_REFERENCE_MAP = Object.fromEntries(
  WEALTH_REFERENCE_CATALOG.map((item) => [item.code, item])
);
var VALID_ANNUAL_INCOME_BANDS = [
  "UNDER_5M_NGN",
  "5M_TO_20M_NGN",
  "20M_TO_50M_NGN",
  "ABOVE_50M_NGN"
];
var VALID_VOLUME_BANDS = [
  "UNDER_1M_NGN",
  "1M_TO_5M_NGN",
  "5M_TO_25M_NGN",
  "ABOVE_25M_NGN"
];
var VALID_FUNDING_CURRENCIES = ["NGN", "USD", "GBP", "EUR"];
var VALID_ANALYTICS_RANGES = [
  "7D",
  "30D",
  "90D",
  "1Y"
];

// server/services/wealthStore.ts
var WealthDomainError = class extends Error {
  constructor(message, statusCode, code) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.name = "WealthDomainError";
  }
};
function toIso12(val) {
  return val instanceof Date ? val.toISOString() : String(val);
}
function toIsoOrNull2(val) {
  return val ? toIso12(val) : null;
}
function mapProfileRow2(row) {
  return {
    userId: row.user_id,
    riskTolerance: row.risk_tolerance,
    investmentHorizon: row.investment_horizon,
    annualIncomeBand: row.annual_income_band,
    sourceOfWealth: row.source_of_wealth,
    experienceLevel: row.experience_level,
    pepDeclaration: Boolean(row.pep_declaration),
    sanctionsAttested: Boolean(row.sanctions_attested),
    suitabilityScore: Number(row.suitability_score),
    riskProfileLabel: row.risk_profile_label,
    assessedAt: toIso12(row.assessed_at),
    updatedAt: toIso12(row.updated_at)
  };
}
function mapEnrollmentRow(row) {
  const code = row.program_code;
  const def = WEALTH_PROGRAM_MAP[code];
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    programCode: code,
    programName: def ? def.name : code,
    status: row.status,
    kycTierAtSubmission: row.kyc_tier_at_submission,
    intendedMonthlyVolumeBand: row.intended_monthly_volume_band,
    fundingCurrencyPreference: row.funding_currency_preference,
    objectives: row.objectives,
    disclosureVersion: row.disclosure_version,
    riskDisclosureAcceptedAt: toIso12(row.risk_disclosure_accepted_at),
    reviewedBy: row.reviewed_by,
    reviewedAt: toIsoOrNull2(row.reviewed_at),
    reviewNotes: row.review_notes,
    createdAt: toIso12(row.created_at),
    updatedAt: toIso12(row.updated_at)
  };
}
function mapWatchlistRow(row) {
  return {
    userId: row.user_id,
    instrumentCode: row.instrument_code,
    note: row.note,
    createdAt: toIso12(row.created_at)
  };
}
function computeSuitabilityProfile(input) {
  const riskPoints = input.riskTolerance === "GROWTH" /* GROWTH */ ? 50 : input.riskTolerance === "BALANCED" /* BALANCED */ ? 35 : 20;
  const horizonPoints = input.investmentHorizon === "LONG_TERM" /* LONG_TERM */ ? 30 : input.investmentHorizon === "MEDIUM_TERM" /* MEDIUM_TERM */ ? 20 : 10;
  const expPoints = input.experienceLevel === "EXPERIENCED" /* EXPERIENCED */ ? 20 : input.experienceLevel === "INTERMEDIATE" /* INTERMEDIATE */ ? 12 : 5;
  const score = riskPoints + horizonPoints + expPoints;
  const label = score >= 76 ? "Growth & Global Diversified" : score >= 48 ? "Balanced Multi-Asset" : "Conservative Capital Preservation";
  return { score, label };
}
function formatIndicativeForeign(kobo, ngnPerUnit, symbol) {
  const naira = kobo / 100;
  const foreign = ngnPerUnit > 0 ? naira / ngnPerUnit : 0;
  const abs = Math.abs(foreign);
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  return foreign < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}
var WealthStoreService = class {
  constructor() {
    this.memProfiles = /* @__PURE__ */ new Map();
    this.memEnrollments = /* @__PURE__ */ new Map();
    this.memWatchlist = /* @__PURE__ */ new Map();
    // key: `${userId}:${instrumentCode}`
    this.memAuditLogs = [];
  }
  async getInvestorProfile(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM wealth_investor_profiles WHERE user_id = $1 LIMIT 1",
        [userId]
      );
      return res.rows[0] ? mapProfileRow2(res.rows[0]) : null;
    }
    const existing = this.memProfiles.get(userId);
    return existing ? { ...existing } : null;
  }
  async upsertInvestorProfile(userId, input) {
    if (!Object.values(RiskTolerance).includes(input.riskTolerance)) {
      throw new WealthDomainError("Select a valid risk tolerance level.", 400, "VALIDATION_ERROR");
    }
    if (!Object.values(InvestmentHorizon).includes(input.investmentHorizon)) {
      throw new WealthDomainError("Select a valid investment time horizon.", 400, "VALIDATION_ERROR");
    }
    if (!VALID_ANNUAL_INCOME_BANDS.includes(input.annualIncomeBand)) {
      throw new WealthDomainError("Select a valid annual income band.", 400, "VALIDATION_ERROR");
    }
    if (!Object.values(ExperienceLevel).includes(input.experienceLevel)) {
      throw new WealthDomainError("Select a valid investment experience level.", 400, "VALIDATION_ERROR");
    }
    const cleanWealthSource = (input.sourceOfWealth || "").trim();
    if (cleanWealthSource.length < 4 || cleanWealthSource.length > 200) {
      throw new WealthDomainError(
        "Source of wealth must be between 4 and 200 characters.",
        400,
        "VALIDATION_ERROR"
      );
    }
    if (input.sanctionsAttested !== true) {
      throw new WealthDomainError(
        "You must confirm the AML/sanctions self-certification to save your suitability profile.",
        400,
        "SANCTIONS_ATTESTATION_REQUIRED"
      );
    }
    const { score, label } = computeSuitabilityProfile({
      riskTolerance: input.riskTolerance,
      investmentHorizon: input.investmentHorizon,
      experienceLevel: input.experienceLevel
    });
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = {
      userId,
      riskTolerance: input.riskTolerance,
      investmentHorizon: input.investmentHorizon,
      annualIncomeBand: input.annualIncomeBand,
      sourceOfWealth: cleanWealthSource,
      experienceLevel: input.experienceLevel,
      pepDeclaration: Boolean(input.pepDeclaration),
      sanctionsAttested: true,
      suitabilityScore: score,
      riskProfileLabel: label,
      assessedAt: now,
      updatedAt: now
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_investor_profiles
           (user_id, risk_tolerance, investment_horizon, annual_income_band, source_of_wealth, experience_level, pep_declaration, sanctions_attested, suitability_score, risk_profile_label, assessed_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (user_id) DO UPDATE SET
           risk_tolerance = EXCLUDED.risk_tolerance,
           investment_horizon = EXCLUDED.investment_horizon,
           annual_income_band = EXCLUDED.annual_income_band,
           source_of_wealth = EXCLUDED.source_of_wealth,
           experience_level = EXCLUDED.experience_level,
           pep_declaration = EXCLUDED.pep_declaration,
           sanctions_attested = EXCLUDED.sanctions_attested,
           suitability_score = EXCLUDED.suitability_score,
           risk_profile_label = EXCLUDED.risk_profile_label,
           assessed_at = EXCLUDED.assessed_at,
           updated_at = EXCLUDED.updated_at`,
        [
          record.userId,
          record.riskTolerance,
          record.investmentHorizon,
          record.annualIncomeBand,
          record.sourceOfWealth,
          record.experienceLevel,
          record.pepDeclaration,
          record.sanctionsAttested,
          record.suitabilityScore,
          record.riskProfileLabel,
          record.assessedAt,
          record.updatedAt
        ]
      );
      return record;
    }
    this.memProfiles.set(userId, record);
    return { ...record };
  }
  async listUserEnrollments(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM wealth_program_enrollments WHERE user_id = $1 ORDER BY updated_at DESC",
        [userId]
      );
      return res.rows.map(mapEnrollmentRow);
    }
    return Array.from(this.memEnrollments.values()).filter((item) => item.userId === userId).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).map((item) => ({ ...item }));
  }
  async findEnrollmentById(id) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM wealth_program_enrollments WHERE id = $1 LIMIT 1",
        [id]
      );
      return res.rows[0] ? mapEnrollmentRow(res.rows[0]) : null;
    }
    const found = this.memEnrollments.get(id);
    return found ? { ...found } : null;
  }
  async appendAuditLog(entry) {
    const log = {
      id: CryptoService.generateId("wal", 10),
      ...entry,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_compliance_audit_logs
           (id, enrollment_id, user_id, actor, action, previous_status, next_status, notes, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          log.id,
          log.enrollmentId,
          log.userId,
          log.actor,
          log.action,
          log.previousStatus,
          log.nextStatus,
          log.notes,
          log.createdAt
        ]
      );
      return;
    }
    this.memAuditLogs.unshift(log);
  }
  async submitProgramEnrollment(userId, input) {
    const program = WEALTH_PROGRAM_MAP[input.programCode];
    if (!program) {
      throw new WealthDomainError("Select a valid wealth or digital assets program.", 400, "INVALID_PROGRAM");
    }
    if (!VALID_VOLUME_BANDS.includes(input.intendedMonthlyVolumeBand)) {
      throw new WealthDomainError("Select a valid expected monthly volume band.", 400, "VALIDATION_ERROR");
    }
    if (!VALID_FUNDING_CURRENCIES.includes(input.fundingCurrencyPreference)) {
      throw new WealthDomainError("Select a valid funding currency preference.", 400, "VALIDATION_ERROR");
    }
    const cleanObjectives = (input.objectives || "").trim();
    if (cleanObjectives.length < 10 || cleanObjectives.length > 500) {
      throw new WealthDomainError(
        "Please describe your intended wealth or treasury objectives (10\u2013500 characters).",
        400,
        "VALIDATION_ERROR"
      );
    }
    if (input.riskDisclosureAccepted !== true) {
      throw new WealthDomainError(
        `You must review and accept the ${program.name} risk disclosure (${program.disclosureVersion}) before applying.`,
        400,
        "RISK_DISCLOSURE_REQUIRED"
      );
    }
    const [kyc, profile, existingList] = await Promise.all([
      kycStore.getOrCreateProfile(userId),
      this.getInvestorProfile(userId),
      this.listUserEnrollments(userId)
    ]);
    if (!profile) {
      throw new WealthDomainError(
        "Complete your Investor Suitability & Risk Profile before submitting a wealth onboarding request.",
        400,
        "SUITABILITY_REQUIRED"
      );
    }
    if (KYC_TIER_ORDER2[kyc.currentTier] < KYC_TIER_ORDER2[program.minKycTierToApply]) {
      throw new WealthDomainError(
        `${program.name} requires ${program.minKycTierToApply.replace("_", " ")} KYC or higher to apply. Your current tier is ${kyc.currentTier.replace("_", " ")}.`,
        403,
        "KYC_TIER_INSUFFICIENT"
      );
    }
    const existing = existingList.find((e) => e.programCode === input.programCode) || null;
    if (existing && (existing.status === "PENDING_COMPLIANCE" /* PENDING_COMPLIANCE */ || existing.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */)) {
      throw new WealthDomainError(
        existing.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */ ? `You are already compliance-cleared for ${program.name}.` : `You already have an active compliance review pending for ${program.name}.`,
        409,
        "ENROLLMENT_ALREADY_EXISTS"
      );
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const isResubmission = Boolean(existing);
    const record = {
      id: existing ? existing.id : CryptoService.generateId("wen", 10),
      reference: existing ? existing.reference : `BF-WLT-${CryptoService.generateId("", 4).replace(/^_/, "").toUpperCase()}`,
      userId,
      programCode: input.programCode,
      programName: program.name,
      status: "PENDING_COMPLIANCE" /* PENDING_COMPLIANCE */,
      kycTierAtSubmission: kyc.currentTier,
      intendedMonthlyVolumeBand: input.intendedMonthlyVolumeBand,
      fundingCurrencyPreference: input.fundingCurrencyPreference,
      objectives: cleanObjectives,
      disclosureVersion: program.disclosureVersion,
      riskDisclosureAcceptedAt: now,
      reviewedBy: null,
      reviewedAt: null,
      reviewNotes: null,
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_program_enrollments
           (id, reference, user_id, program_code, status, kyc_tier_at_submission, intended_monthly_volume_band, funding_currency_preference, objectives, disclosure_version, risk_disclosure_accepted_at, reviewed_by, reviewed_at, review_notes, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NULL, NULL, NULL, $12, $13)
         ON CONFLICT (user_id, program_code) DO UPDATE SET
           status = EXCLUDED.status,
           kyc_tier_at_submission = EXCLUDED.kyc_tier_at_submission,
           intended_monthly_volume_band = EXCLUDED.intended_monthly_volume_band,
           funding_currency_preference = EXCLUDED.funding_currency_preference,
           objectives = EXCLUDED.objectives,
           disclosure_version = EXCLUDED.disclosure_version,
           risk_disclosure_accepted_at = EXCLUDED.risk_disclosure_accepted_at,
           reviewed_by = NULL,
           reviewed_at = NULL,
           review_notes = NULL,
           updated_at = EXCLUDED.updated_at`,
        [
          record.id,
          record.reference,
          record.userId,
          record.programCode,
          record.status,
          record.kycTierAtSubmission,
          record.intendedMonthlyVolumeBand,
          record.fundingCurrencyPreference,
          record.objectives,
          record.disclosureVersion,
          record.riskDisclosureAcceptedAt,
          record.createdAt,
          record.updatedAt
        ]
      );
    } else {
      this.memEnrollments.set(record.id, record);
    }
    await this.appendAuditLog({
      enrollmentId: record.id,
      userId,
      actor: `CUSTOMER:${userId}`,
      action: isResubmission ? "RESUBMITTED" : "SUBMITTED",
      previousStatus: existing ? existing.status : null,
      nextStatus: record.status,
      notes: `Disclosure ${record.disclosureVersion} accepted at ${kyc.currentTier}`
    });
    return { enrollment: record, isResubmission };
  }
  async listWatchlist(userId) {
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM wealth_watchlist_items WHERE user_id = $1 ORDER BY created_at DESC",
        [userId]
      );
      return res.rows.map(mapWatchlistRow);
    }
    return Array.from(this.memWatchlist.values()).filter((item) => item.userId === userId).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((item) => ({ ...item }));
  }
  async addToWatchlist(userId, instrumentCode, rawNote) {
    const cleanCode = String(instrumentCode || "").trim().toUpperCase();
    if (!WEALTH_REFERENCE_MAP[cleanCode]) {
      throw new WealthDomainError("Reference instrument not found in catalog.", 404, "INSTRUMENT_NOT_FOUND");
    }
    const cleanNote = rawNote && rawNote.trim() ? rawNote.trim().slice(0, 200) : null;
    const record = {
      userId,
      instrumentCode: cleanCode,
      note: cleanNote,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO wealth_watchlist_items (user_id, instrument_code, note, created_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, instrument_code) DO UPDATE SET
           note = EXCLUDED.note`,
        [record.userId, record.instrumentCode, record.note, record.createdAt]
      );
      return record;
    }
    this.memWatchlist.set(`${userId}:${cleanCode}`, record);
    return { ...record };
  }
  async removeFromWatchlist(userId, instrumentCode) {
    const cleanCode = String(instrumentCode || "").trim().toUpperCase();
    if (isDatabaseConfigured()) {
      const res = await query(
        "DELETE FROM wealth_watchlist_items WHERE user_id = $1 AND instrument_code = $2",
        [userId, cleanCode]
      );
      return (res.rowCount || 0) > 0;
    }
    return this.memWatchlist.delete(`${userId}:${cleanCode}`);
  }
  async getCustomerOverview(userId) {
    const [kyc, wallet, vaults, positions, loans, investorProfile, enrollments, watchlist] = await Promise.all([
      kycStore.getOrCreateProfile(userId),
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      investmentStore.listUserPositions(userId),
      loanStore.listUserLoans(userId),
      this.getInvestorProfile(userId),
      this.listUserEnrollments(userId),
      this.listWatchlist(userId)
    ]);
    const walletCashKobo = wallet ? wallet.balanceKobo : 0;
    const activeVaults = vaults.filter((v) => v.status === "ACTIVE");
    const savingsVaultsKobo = activeVaults.reduce((sum, v) => sum + v.balanceKobo, 0);
    const activePositions = positions.filter((p) => p.status === "ACTIVE");
    const fixedIncomePrincipalKobo = activePositions.reduce((sum, p) => sum + p.principalKobo, 0);
    const fixedIncomeExpectedYieldKobo = activePositions.reduce(
      (sum, p) => sum + p.expectedMaturityYieldKobo,
      0
    );
    const fixedIncomeRealizedYieldKobo = positions.reduce((sum, p) => sum + p.realizedYieldKobo, 0);
    const activeLoans = loans.filter((l) => l.status === "ACTIVE");
    const activeLoanLiabilitiesKobo = activeLoans.reduce(
      (sum, l) => sum + l.totalOutstandingKobo,
      0
    );
    const totalAssetsKobo = walletCashKobo + savingsVaultsKobo + fixedIncomePrincipalKobo;
    const netWealthKobo = totalAssetsKobo - activeLoanLiabilitiesKobo;
    const pct = (part) => {
      if (totalAssetsKobo <= 0 || part <= 0) return 0;
      return Math.round(part / totalAssetsKobo * 1e3) / 10;
    };
    const approvedGlobalFx = enrollments.some(
      (e) => (e.programCode === "MULTI_CURRENCY_FX" /* MULTI_CURRENCY_FX */ || e.programCode === "GLOBAL_MARKETS" /* GLOBAL_MARKETS */) && e.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */
    );
    const approvedDigital = enrollments.some(
      (e) => e.programCode === "DIGITAL_ASSETS" /* DIGITAL_ASSETS */ && e.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */
    );
    const allocations = [
      {
        sleeve: "WALLET_CASH",
        label: "NGN Wallet Liquidity",
        status: "LIVE_NGN",
        amountKobo: walletCashKobo,
        sharePercent: pct(walletCashKobo),
        positionCount: wallet ? 1 : 0
      },
      {
        sleeve: "SAVINGS_VAULTS",
        label: "NGN Savings Vaults",
        status: "LIVE_NGN",
        amountKobo: savingsVaultsKobo,
        sharePercent: pct(savingsVaultsKobo),
        positionCount: activeVaults.length
      },
      {
        sleeve: "FIXED_INCOME",
        label: "Regulated Fixed-Income Custody",
        status: "LIVE_NGN",
        amountKobo: fixedIncomePrincipalKobo,
        sharePercent: pct(fixedIncomePrincipalKobo),
        positionCount: activePositions.length
      },
      {
        sleeve: "FUTURE_GLOBAL_FX",
        label: approvedGlobalFx ? "Global Markets & Multi-Currency (Cleared)" : "Global Markets & Multi-Currency (Gated)",
        status: "COMPLIANCE_GATED",
        amountKobo: 0,
        sharePercent: 0,
        positionCount: 0
      },
      {
        sleeve: "FUTURE_DIGITAL_ASSETS",
        label: approvedDigital ? "Regulated Digital Assets (Tier 3 Cleared)" : "Regulated Digital Assets (Tier 3 Gated)",
        status: "COMPLIANCE_GATED",
        amountKobo: 0,
        sharePercent: 0,
        positionCount: 0
      }
    ];
    const indicativeEquivalents = INDICATIVE_FX_RATES.map((rate) => ({
      currency: rate.currency,
      symbol: rate.symbol,
      totalAssetsFormatted: formatIndicativeForeign(totalAssetsKobo, rate.ngnPerUnit, rate.symbol),
      netWealthFormatted: formatIndicativeForeign(netWealthKobo, rate.ngnPerUnit, rate.symbol),
      ngnPerUnit: rate.ngnPerUnit,
      asOfDate: rate.asOfDate,
      sourceLabel: rate.sourceLabel
    }));
    return {
      kycTier: kyc.currentTier,
      hasActiveWallet: Boolean(wallet && wallet.status === "ACTIVE"),
      portfolio: {
        walletCashKobo,
        savingsVaultsKobo,
        fixedIncomePrincipalKobo,
        fixedIncomeRealizedYieldKobo,
        fixedIncomeExpectedYieldKobo,
        totalAssetsKobo,
        activeLoanLiabilitiesKobo,
        netWealthKobo,
        allocations,
        indicativeEquivalents
      },
      indicativeFxRates: INDICATIVE_FX_RATES,
      investorProfile,
      programs: WEALTH_PROGRAMS,
      enrollments,
      referenceCatalog: WEALTH_REFERENCE_CATALOG,
      watchlist
    };
  }
  async listAdminEnrollments(opts) {
    let rows;
    if (isDatabaseConfigured()) {
      const res = await query(
        "SELECT * FROM wealth_program_enrollments ORDER BY updated_at DESC LIMIT 200"
      );
      rows = res.rows.map(mapEnrollmentRow);
    } else {
      rows = Array.from(this.memEnrollments.values()).sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()).map((r) => ({ ...r }));
    }
    const enriched = await Promise.all(
      rows.map(async (item) => {
        const [user, kyc, profile] = await Promise.all([
          userStore.findById(item.userId),
          kycStore.getOrCreateProfile(item.userId),
          this.getInvestorProfile(item.userId)
        ]);
        return {
          ...item,
          customerName: user ? `${user.firstName} ${user.lastName}` : "Unknown Customer",
          customerEmail: user?.email || "",
          currentKycTier: kyc.currentTier,
          suitabilityRiskLabel: profile?.riskProfileLabel || null,
          pepDeclaration: profile?.pepDeclaration || false
        };
      })
    );
    const summary = {
      total: enriched.length,
      pendingCompliance: enriched.filter((e) => e.status === "PENDING_COMPLIANCE" /* PENDING_COMPLIANCE */).length,
      approvedPreAccess: enriched.filter((e) => e.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */).length,
      resubmissionRequired: enriched.filter(
        (e) => e.status === "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */
      ).length,
      declined: enriched.filter((e) => e.status === "DECLINED" /* DECLINED */).length,
      pepFlagged: enriched.filter((e) => e.pepDeclaration).length
    };
    const filtered = enriched.filter((item) => {
      if (opts?.status && opts.status !== "ALL" && item.status !== opts.status) return false;
      if (opts?.programCode && opts.programCode !== "ALL" && item.programCode !== opts.programCode) {
        return false;
      }
      return true;
    });
    return { summary, enrollments: filtered };
  }
  async reviewEnrollment(enrollmentId, input, actor) {
    const existing = await this.findEnrollmentById(enrollmentId);
    if (!existing) {
      throw new WealthDomainError("Wealth onboarding enrollment not found.", 404, "ENROLLMENT_NOT_FOUND");
    }
    if (existing.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */) {
      throw new WealthDomainError(
        "This enrollment is already compliance-approved for pre-access.",
        409,
        "ALREADY_APPROVED"
      );
    }
    const cleanNotes = (input.notes || "").trim().slice(0, 800);
    if ((input.decision === "REQUEST_RESUBMISSION" /* REQUEST_RESUBMISSION */ || input.decision === "DECLINE" /* DECLINE */) && cleanNotes.length < 10) {
      throw new WealthDomainError(
        "Compliance decision notes (at least 10 characters) are required when requesting resubmission or declining.",
        400,
        "NOTES_REQUIRED"
      );
    }
    const program = WEALTH_PROGRAM_MAP[existing.programCode];
    const kyc = await kycStore.getOrCreateProfile(existing.userId);
    if (input.decision === "APPROVE_PRE_ACCESS" /* APPROVE_PRE_ACCESS */ && KYC_TIER_ORDER2[kyc.currentTier] < KYC_TIER_ORDER2[program.minKycTierForApproval]) {
      throw new WealthDomainError(
        `${program.name} requires verified ${program.minKycTierForApproval.replace("_", " ")} KYC before final compliance approval. Customer is currently ${kyc.currentTier.replace("_", " ")}.`,
        409,
        "KYC_TIER_3_REQUIRED_FOR_APPROVAL"
      );
    }
    const nextStatus = input.decision === "APPROVE_PRE_ACCESS" /* APPROVE_PRE_ACCESS */ ? "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */ : input.decision === "REQUEST_RESUBMISSION" /* REQUEST_RESUBMISSION */ ? "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */ : "DECLINED" /* DECLINED */;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updated = {
      ...existing,
      status: nextStatus,
      reviewedBy: actor,
      reviewedAt: now,
      reviewNotes: cleanNotes || null,
      updatedAt: now
    };
    if (isDatabaseConfigured()) {
      await query(
        `UPDATE wealth_program_enrollments
            SET status = $2,
                reviewed_by = $3,
                reviewed_at = $4,
                review_notes = $5,
                updated_at = $6
          WHERE id = $1`,
        [
          updated.id,
          updated.status,
          updated.reviewedBy,
          updated.reviewedAt,
          updated.reviewNotes,
          updated.updatedAt
        ]
      );
    } else {
      this.memEnrollments.set(updated.id, updated);
    }
    await this.appendAuditLog({
      enrollmentId: updated.id,
      userId: updated.userId,
      actor,
      action: input.decision,
      previousStatus: existing.status,
      nextStatus: updated.status,
      notes: cleanNotes || null
    });
    return updated;
  }
  async getCustomerAnalytics(userId, range = "30D") {
    const now = /* @__PURE__ */ new Date();
    const todayUtcEnd = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0)
    );
    const buildBuckets = () => {
      const buckets2 = [];
      const dayMs = 864e5;
      const fmtShort = (d, withYear = false) => d.toLocaleDateString("en-US", {
        month: "short",
        day: withYear ? void 0 : "numeric",
        year: withYear ? "2-digit" : void 0,
        timeZone: "UTC"
      });
      if (range === "7D" || range === "30D") {
        const days = range === "7D" ? 7 : 30;
        const startMs = todayUtcEnd.getTime() - days * dayMs;
        for (let i = 0; i < days; i += 1) {
          const bStart = startMs + i * dayMs;
          const bEnd = bStart + dayMs;
          const d = new Date(bStart);
          buckets2.push({
            startMs: bStart,
            endMs: bEnd,
            label: fmtShort(d),
            dateIso: d.toISOString().slice(0, 10)
          });
        }
        return buckets2;
      }
      if (range === "90D") {
        const count = 30;
        const spanMs = 3 * dayMs;
        const startMs = todayUtcEnd.getTime() - count * spanMs;
        for (let i = 0; i < count; i += 1) {
          const bStart = startMs + i * spanMs;
          const bEnd = bStart + spanMs;
          const labelDate = new Date(bEnd - dayMs);
          buckets2.push({
            startMs: bStart,
            endMs: bEnd,
            label: fmtShort(labelDate),
            dateIso: labelDate.toISOString().slice(0, 10)
          });
        }
        return buckets2;
      }
      for (let offset = 11; offset >= 0; offset -= 1) {
        const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1));
        const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset + 1, 1));
        const endMs = offset === 0 ? todayUtcEnd.getTime() : nextMonth.getTime();
        buckets2.push({
          startMs: monthStart.getTime(),
          endMs,
          label: fmtShort(monthStart, true),
          dateIso: monthStart.toISOString().slice(0, 10)
        });
      }
      return buckets2;
    };
    const buckets = buildBuckets();
    const periodStartIso = new Date(buckets[0].startMs).toISOString();
    const periodEndIso = new Date(buckets[buckets.length - 1].endMs).toISOString();
    const [wallet, vaults, periodLedger, positions, events] = await Promise.all([
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      ledgerStore.listCustomerPeriodStatement(userId, periodStartIso, periodEndIso),
      investmentStore.listUserPositions(userId),
      investmentStore.listUserEvents(userId, 100)
    ]);
    const toNgn = (kobo) => Math.round(kobo) / 100;
    const openingWalletKobo = periodLedger ? periodLedger.openingBalanceKobo : 0;
    const ledgerEntries = periodLedger ? periodLedger.entries : [];
    let runningWalletKobo = openingWalletKobo;
    let entryCursor = 0;
    let totalPeriodInflowKobo = 0;
    let totalPeriodOutflowKobo = 0;
    let totalTransactionsInPeriod = 0;
    const walletTimeline = buckets.map((bucket, idx) => {
      let inflowKobo = 0;
      let outflowKobo = 0;
      let txCount = 0;
      while (entryCursor < ledgerEntries.length) {
        const entry = ledgerEntries[entryCursor];
        const ts = new Date(entry.postedAt).getTime();
        if (ts >= bucket.endMs) break;
        if (ts >= bucket.startMs) {
          if (entry.direction === "CREDIT" /* CREDIT */) {
            inflowKobo += entry.amountKobo;
          } else {
            outflowKobo += entry.amountKobo;
          }
          runningWalletKobo = entry.balanceAfterKobo;
          txCount += 1;
        }
        entryCursor += 1;
      }
      if (idx === buckets.length - 1 && wallet) {
        runningWalletKobo = wallet.balanceKobo;
      }
      totalPeriodInflowKobo += inflowKobo;
      totalPeriodOutflowKobo += outflowKobo;
      totalTransactionsInPeriod += txCount;
      return {
        dateIso: bucket.dateIso,
        label: bucket.label,
        walletBalanceKobo: runningWalletKobo,
        walletBalanceNgn: toNgn(runningWalletKobo),
        inflowKobo,
        inflowNgn: toNgn(inflowKobo),
        outflowKobo,
        outflowNgn: toNgn(outflowKobo),
        txCount
      };
    });
    const positionMap = new Map(positions.map((p) => [p.id, p]));
    const chronoEvents = [...events].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    let runningPrincipalKobo = 0;
    let runningYieldKobo = 0;
    let evCursor = 0;
    const applyInvestmentEvent = (ev) => {
      if (ev.eventType === "SUBSCRIPTION" /* SUBSCRIPTION */) {
        runningPrincipalKobo += ev.amountKobo;
      } else if (ev.eventType === "YIELD_DISTRIBUTION" /* YIELD_DISTRIBUTION */) {
        runningYieldKobo += ev.amountKobo;
      } else if (ev.eventType === "REDEMPTION" /* REDEMPTION */) {
        const pos = positionMap.get(ev.positionId);
        const principalReleased = pos ? pos.principalKobo : ev.amountKobo;
        runningPrincipalKobo = Math.max(0, runningPrincipalKobo - principalReleased);
      }
    };
    while (evCursor < chronoEvents.length) {
      const ts = new Date(chronoEvents[evCursor].createdAt).getTime();
      if (ts >= buckets[0].startMs) break;
      applyInvestmentEvent(chronoEvents[evCursor]);
      evCursor += 1;
    }
    const periodStartPortfolioKobo = runningPrincipalKobo + runningYieldKobo;
    const activePositions = positions.filter((p) => p.status === "ACTIVE" /* ACTIVE */);
    const liveActivePrincipalKobo = activePositions.reduce((s, p) => s + p.principalKobo, 0);
    const liveRealizedYieldKobo = positions.reduce((s, p) => s + p.realizedYieldKobo, 0);
    const liveExpectedYieldKobo = activePositions.reduce(
      (s, p) => s + p.expectedMaturityYieldKobo,
      0
    );
    const investmentTimeline = buckets.map((bucket, idx) => {
      while (evCursor < chronoEvents.length) {
        const ts = new Date(chronoEvents[evCursor].createdAt).getTime();
        if (ts >= bucket.endMs) break;
        applyInvestmentEvent(chronoEvents[evCursor]);
        evCursor += 1;
      }
      if (idx === buckets.length - 1) {
        runningPrincipalKobo = liveActivePrincipalKobo;
        runningYieldKobo = liveRealizedYieldKobo;
      }
      const totalPortfolioKobo = runningPrincipalKobo + runningYieldKobo;
      return {
        dateIso: bucket.dateIso,
        label: bucket.label,
        investedPrincipalKobo: runningPrincipalKobo,
        investedPrincipalNgn: toNgn(runningPrincipalKobo),
        cumulativeYieldKobo: runningYieldKobo,
        cumulativeYieldNgn: toNgn(runningYieldKobo),
        totalPortfolioKobo,
        totalPortfolioNgn: toNgn(totalPortfolioKobo)
      };
    });
    const classLabels = {
      ["MONEY_MARKET" /* MONEY_MARKET */]: "Money Market",
      ["TREASURY_BILL" /* TREASURY_BILL */]: "Treasury Bills",
      ["SOVEREIGN_BOND" /* SOVEREIGN_BOND */]: "Sovereign Bonds",
      ["COMMERCIAL_PAPER" /* COMMERCIAL_PAPER */]: "Commercial Paper"
    };
    const investmentBreakdown = Object.values(InvestmentAssetClass).map((assetClass) => {
      const matchingActive = activePositions.filter((p) => p.assetClass === assetClass);
      const matchingAll = positions.filter((p) => p.assetClass === assetClass);
      const principalKobo = matchingActive.reduce((s, p) => s + p.principalKobo, 0);
      const realizedYieldKobo = matchingAll.reduce((s, p) => s + p.realizedYieldKobo, 0);
      const expectedYieldKobo = matchingActive.reduce(
        (s, p) => s + p.expectedMaturityYieldKobo,
        0
      );
      return {
        assetClass,
        label: classLabels[assetClass],
        principalKobo,
        principalNgn: toNgn(principalKobo),
        realizedYieldKobo,
        expectedYieldKobo,
        positionCount: matchingActive.length
      };
    });
    const currentWalletKobo = wallet ? wallet.balanceKobo : 0;
    const savingsVaultsKobo = vaults.filter((v) => v.status === "ACTIVE").reduce((s, v) => s + v.balanceKobo, 0);
    const currentPortfolioValueKobo = liveActivePrincipalKobo + liveRealizedYieldKobo;
    return {
      range,
      generatedAt: now.toISOString(),
      hasActiveWallet: Boolean(wallet && wallet.status === "ACTIVE"),
      summary: {
        periodStartWalletKobo: openingWalletKobo,
        currentWalletKobo,
        walletNetChangeKobo: currentWalletKobo - openingWalletKobo,
        totalPeriodInflowKobo,
        totalPeriodOutflowKobo,
        savingsVaultsKobo,
        currentInvestedPrincipalKobo: liveActivePrincipalKobo,
        totalRealizedYieldKobo: liveRealizedYieldKobo,
        expectedMaturityYieldKobo: liveExpectedYieldKobo,
        currentPortfolioValueKobo,
        portfolioPeriodChangeKobo: currentPortfolioValueKobo - periodStartPortfolioKobo,
        activePositionCount: activePositions.length,
        totalTransactionsInPeriod
      },
      walletTimeline,
      investmentTimeline,
      investmentBreakdown
    };
  }
  resetForTests() {
    if (process.env.NODE_ENV === "production") return;
    this.memProfiles.clear();
    this.memEnrollments.clear();
    this.memWatchlist.clear();
    this.memAuditLogs.length = 0;
  }
};
var wealthStore = new WealthStoreService();

// server/routes/wealth.ts
var wealthRouter = (0, import_express19.Router)();
wealthRouter.use(requireAuth);
function mapWealthError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof WealthDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : "Unable to process wealth portfolio request.",
    400,
    "WEALTH_ERROR"
  );
}
wealthRouter.get(
  "/overview",
  requirePermission("WEALTH_READ_OWN" /* WEALTH_READ_OWN */),
  async (req, res, next) => {
    try {
      const overview = await wealthStore.getCustomerOverview(req.user.id);
      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        success: true,
        data: overview,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
wealthRouter.get(
  "/analytics",
  requirePermission("WEALTH_READ_OWN" /* WEALTH_READ_OWN */),
  async (req, res, next) => {
    try {
      const rawRange = typeof req.query.range === "string" ? req.query.range.trim().toUpperCase() : "30D";
      if (!VALID_ANALYTICS_RANGES.includes(rawRange)) {
        throw new AppError(
          `Invalid analytics timeframe. Allowed: ${VALID_ANALYTICS_RANGES.join(", ")}`,
          400,
          "INVALID_ANALYTICS_RANGE"
        );
      }
      const analytics = await wealthStore.getCustomerAnalytics(
        req.user.id,
        rawRange
      );
      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        success: true,
        data: analytics,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
wealthRouter.put(
  "/suitability",
  requirePermission("WEALTH_MANAGE_OWN" /* WEALTH_MANAGE_OWN */),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const profile = await wealthStore.upsertInvestorProfile(req.user.id, {
        riskTolerance: String(body.riskTolerance || "").trim().toUpperCase(),
        investmentHorizon: String(body.investmentHorizon || "").trim().toUpperCase(),
        annualIncomeBand: String(body.annualIncomeBand || "").trim().toUpperCase(),
        sourceOfWealth: String(body.sourceOfWealth || ""),
        experienceLevel: String(body.experienceLevel || "").trim().toUpperCase(),
        pepDeclaration: Boolean(body.pepDeclaration),
        sanctionsAttested: body.sanctionsAttested === true
      });
      await customerNotificationStore.dispatch({
        userId: req.user.id,
        category: "INVESTMENTS" /* INVESTMENTS */,
        severity: "INFO" /* INFO */,
        title: "Investor Suitability Profile Saved",
        message: `Your wealth suitability profile (${profile.riskProfileLabel}) has been recorded for compliance-gated onboarding.`,
        actionUrl: "/app/wealth"
      });
      return res.json({
        success: true,
        message: "Investor suitability profile saved.",
        data: { investorProfile: profile },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
wealthRouter.post(
  "/enrollments",
  requirePermission("WEALTH_MANAGE_OWN" /* WEALTH_MANAGE_OWN */),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const { enrollment, isResubmission } = await wealthStore.submitProgramEnrollment(
        req.user.id,
        {
          programCode: String(body.programCode || "").trim().toUpperCase(),
          intendedMonthlyVolumeBand: String(body.intendedMonthlyVolumeBand || "").trim().toUpperCase(),
          fundingCurrencyPreference: String(body.fundingCurrencyPreference || "NGN").trim().toUpperCase(),
          objectives: String(body.objectives || ""),
          riskDisclosureAccepted: body.riskDisclosureAccepted === true
        }
      );
      await customerNotificationStore.dispatch({
        userId: req.user.id,
        category: "INVESTMENTS" /* INVESTMENTS */,
        severity: "INFO" /* INFO */,
        title: isResubmission ? `Wealth Onboarding Resubmitted \u2014 ${enrollment.programName}` : `Wealth Compliance Application Received`,
        message: `Your compliance pre-onboarding application (${enrollment.reference}) for ${enrollment.programName} has been queued for our Compliance Desk.`,
        actionUrl: "/app/wealth",
        reference: enrollment.reference,
        email: {
          kind: "alert",
          statusLabel: "PENDING COMPLIANCE REVIEW",
          idempotencyKey: `wealth-enroll:${enrollment.id}:${enrollment.updatedAt}`
        }
      });
      return res.status(isResubmission ? 200 : 201).json({
        success: true,
        message: isResubmission ? `Compliance onboarding request for ${enrollment.programName} resubmitted for review.` : `Compliance onboarding request for ${enrollment.programName} submitted for review.`,
        data: { enrollment, isResubmission },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
wealthRouter.post(
  "/watchlist",
  requirePermission("WEALTH_MANAGE_OWN" /* WEALTH_MANAGE_OWN */),
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const item = await wealthStore.addToWatchlist(
        req.user.id,
        String(body.instrumentCode || ""),
        typeof body.note === "string" ? body.note : void 0
      );
      return res.status(201).json({
        success: true,
        message: "Instrument added to your wealth watchlist.",
        data: { item },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);
wealthRouter.delete(
  "/watchlist/:instrumentCode",
  requirePermission("WEALTH_MANAGE_OWN" /* WEALTH_MANAGE_OWN */),
  async (req, res, next) => {
    try {
      const removed = await wealthStore.removeFromWatchlist(
        req.user.id,
        req.params.instrumentCode
      );
      if (!removed) {
        throw new AppError("Watchlist item not found.", 404, "WATCHLIST_ITEM_NOT_FOUND");
      }
      return res.json({
        success: true,
        message: "Instrument removed from your wealth watchlist.",
        data: { removed: true },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError(err));
    }
  }
);

// server/routes/adminWealth.ts
var import_express20 = require("express");
var adminWealthRouter = (0, import_express20.Router)();
var VALID_DECISIONS = new Set(Object.values(WealthReviewDecision));
var VALID_STATUSES = new Set(Object.values(WealthEnrollmentStatus));
var VALID_PROGRAMS = new Set(Object.values(WealthProgramCode));
function mapWealthError2(err) {
  if (err instanceof AppError) return err;
  if (err instanceof WealthDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : "Unable to process compliance wealth action.",
    400,
    "ADMIN_WEALTH_ERROR"
  );
}
adminWealthRouter.get(
  "/enrollments",
  complianceAuthMiddleware,
  async (req, res, next) => {
    try {
      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "ALL";
      const rawProgram = typeof req.query.programCode === "string" ? req.query.programCode.trim().toUpperCase() : "ALL";
      if (rawStatus !== "ALL" && !VALID_STATUSES.has(rawStatus)) {
        throw new AppError("Invalid enrollment status filter.", 400, "INVALID_STATUS_FILTER");
      }
      if (rawProgram !== "ALL" && !VALID_PROGRAMS.has(rawProgram)) {
        throw new AppError("Invalid wealth program filter.", 400, "INVALID_PROGRAM_FILTER");
      }
      const data = await wealthStore.listAdminEnrollments({
        status: rawStatus,
        programCode: rawProgram
      });
      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        success: true,
        data,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError2(err));
    }
  }
);
adminWealthRouter.post(
  "/enrollments/:enrollmentId/review",
  complianceAuthMiddleware,
  adminWealthReviewRateLimiter,
  async (req, res, next) => {
    try {
      const body = req.body || {};
      const decision = String(body.decision || "").trim().toUpperCase();
      if (!VALID_DECISIONS.has(decision)) {
        throw new AppError(
          `Invalid review decision. Allowed: ${Array.from(VALID_DECISIONS).join(", ")}`,
          400,
          "INVALID_REVIEW_DECISION"
        );
      }
      const notes = typeof body.notes === "string" ? body.notes.trim() : void 0;
      const updated = await wealthStore.reviewEnrollment(
        req.params.enrollmentId,
        {
          decision,
          notes
        },
        req.adminActor || "COMPLIANCE"
      );
      const isApproved = updated.status === "APPROVED_PRE_ACCESS" /* APPROVED_PRE_ACCESS */;
      const isResub = updated.status === "RESUBMISSION_REQUIRED" /* RESUBMISSION_REQUIRED */;
      await customerNotificationStore.dispatch({
        userId: updated.userId,
        category: "INVESTMENTS" /* INVESTMENTS */,
        severity: isApproved ? "SUCCESS" /* SUCCESS */ : isResub ? "WARNING" /* WARNING */ : "ALERT" /* ALERT */,
        title: isApproved ? `Compliance Cleared \u2014 ${updated.programName}` : isResub ? `Action Needed \u2014 ${updated.programName}` : `Wealth Onboarding Update \u2014 ${updated.programName}`,
        message: isApproved ? `Your compliance pre-onboarding (${updated.reference}) for ${updated.programName} has been approved for priority launch access.` : updated.reviewNotes ? `Compliance Desk update (${updated.reference}): ${updated.reviewNotes}` : `Your wealth onboarding application (${updated.reference}) has been updated.`,
        actionUrl: "/app/wealth",
        reference: updated.reference,
        email: {
          kind: "alert",
          statusLabel: updated.status.replace(/_/g, " "),
          idempotencyKey: `wealth-review:${updated.id}:${updated.updatedAt}`
        }
      });
      return res.json({
        success: true,
        message: `Compliance review decision (${decision}) recorded for ${updated.reference}.`,
        data: { enrollment: updated },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapWealthError2(err));
    }
  }
);

// server/routes/adminStaff.ts
var import_express21 = require("express");
var adminStaffRouter = (0, import_express21.Router)();
var VALID_USER_STATUSES = new Set(Object.values(UserStatus));
var VALID_STAFF_ROLES = new Set(STAFF_ROLES);
var VALID_INVITATION_STATUSES = new Set(Object.values(StaffInvitationStatus));
function setNoStore2(res) {
  res.setHeader("Cache-Control", "no-store, private");
}
function mapStaffError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof StaffDomainError) {
    return new AppError(err.message, err.statusCode, err.code);
  }
  return new AppError(
    err instanceof Error ? err.message : "Unable to process staff administration request.",
    400,
    "STAFF_MANAGEMENT_ERROR"
  );
}
adminStaffRouter.get(
  "/",
  staffReadAuthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "ALL";
      const rawRole = typeof req.query.role === "string" ? req.query.role.trim().toUpperCase() : "ALL";
      const q = typeof req.query.q === "string" ? req.query.q.trim() : void 0;
      if (rawStatus !== "ALL" && !VALID_USER_STATUSES.has(rawStatus)) {
        throw new AppError("Invalid staff status filter.", 400, "INVALID_STATUS_FILTER");
      }
      if (rawRole !== "ALL" && !VALID_STAFF_ROLES.has(rawRole)) {
        throw new AppError("Invalid staff role filter.", 400, "INVALID_ROLE_FILTER");
      }
      const data = await userStore.listStaffUsers({
        status: rawStatus,
        role: rawRole,
        q
      });
      return res.json({
        success: true,
        data,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.get(
  "/roles",
  staffReadAuthMiddleware,
  (_req, res) => {
    setNoStore2(res);
    const roles = STAFF_ROLES.map((role) => ({
      role,
      assignable: RbacService.isAssignableStaffRole(role),
      permissions: [...ROLE_PERMISSIONS[role]],
      ...role === "SUPER_ADMIN" /* SUPER_ADMIN */ ? {
        restrictionNote: "SUPER_ADMIN cannot be granted through ordinary staff invitations or staff role updates."
      } : {}
    }));
    return res.json({
      success: true,
      data: {
        assignableRoles: [...ASSIGNABLE_STAFF_ROLES],
        roles
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  }
);
adminStaffRouter.get(
  "/invitations",
  staffReadAuthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      const rawStatus = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "ALL";
      if (rawStatus !== "ALL" && !VALID_INVITATION_STATUSES.has(rawStatus)) {
        throw new AppError("Invalid invitation status filter.", 400, "INVALID_STATUS_FILTER");
      }
      const invitations = await userStore.listStaffInvitations({
        status: rawStatus
      });
      return res.json({
        success: true,
        data: { invitations },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.get(
  "/:userId",
  staffReadAuthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      const detail = await userStore.getStaffUserDetail(req.params.userId);
      if (!detail) {
        throw new AppError("Staff account not found.", 404, "STAFF_NOT_FOUND");
      }
      return res.json({
        success: true,
        data: detail,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/invitations",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const body = req.body || {};
      const rawRoles = Array.isArray(body.roles) ? body.roles : Array.isArray(body.assignedRoles) ? body.assignedRoles : null;
      if (!rawRoles || rawRoles.length === 0) {
        throw new AppError(
          "At least one assignable staff role (SUPPORT, COMPLIANCE, FINANCE, ADMIN) is required.",
          400,
          "INVALID_STAFF_ROLES"
        );
      }
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const { invitation, rawToken } = await userStore.createStaffInvitation({
        actorUserId: req.user.id,
        firstName: typeof body.firstName === "string" ? body.firstName : "",
        lastName: typeof body.lastName === "string" ? body.lastName : "",
        email: typeof body.email === "string" ? body.email : "",
        phone: typeof body.phone === "string" ? body.phone : void 0,
        assignedRoles: rawRoles,
        reason: typeof body.reason === "string" ? body.reason : void 0,
        expiresInHours: body.expiresInHours !== void 0 ? Number(body.expiresInHours) : void 0,
        ipAddress: clientIp,
        userAgent
      });
      const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
      const emailDelivery = await notifyStaffInvitation({
        invitationId: invitation.id,
        email: invitation.email,
        firstName: invitation.firstName,
        inviterName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        roles: invitation.assignedRoles,
        token: rawToken,
        expiresAt: invitation.expiresAt,
        correlationId
      });
      return res.status(201).json({
        success: true,
        message: "Staff invitation created.",
        data: {
          invitation,
          emailDelivery,
          ...allowsDevTokenDisclosure() ? { devInvitationToken: rawToken } : {}
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/invitations/:invitationId/resend",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const { invitation, rawToken } = await userStore.resendStaffInvitation(
        req.params.invitationId,
        req.user.id,
        clientIp,
        userAgent
      );
      const correlationId = typeof req.headers["x-request-id"] === "string" ? req.headers["x-request-id"].slice(0, 80) : CryptoService.generateId("req", 8);
      const emailDelivery = await notifyStaffInvitation({
        invitationId: invitation.id,
        email: invitation.email,
        firstName: invitation.firstName,
        inviterName: `${req.user.firstName} ${req.user.lastName}`.trim(),
        roles: invitation.assignedRoles,
        token: rawToken,
        expiresAt: invitation.expiresAt,
        correlationId
      });
      return res.json({
        success: true,
        message: "Staff invitation token rotated and re-issued.",
        data: {
          invitation,
          emailDelivery,
          ...allowsDevTokenDisclosure() ? { devInvitationToken: rawToken } : {}
        },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/invitations/:invitationId/revoke",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : void 0;
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const invitation = await userStore.revokeStaffInvitation(
        req.params.invitationId,
        req.user.id,
        reason,
        clientIp,
        userAgent
      );
      return res.json({
        success: true,
        message: "Staff invitation revoked.",
        data: { invitation },
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.patch(
  "/:userId/roles",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const body = req.body || {};
      if (!Array.isArray(body.roles) || body.roles.length === 0) {
        throw new AppError(
          "A non-empty roles array is required.",
          400,
          "INVALID_STAFF_ROLES"
        );
      }
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const result = await userStore.updateStaffRoles({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        roles: body.roles,
        reason: typeof body.reason === "string" ? body.reason : void 0,
        ipAddress: clientIp,
        userAgent
      });
      return res.json({
        success: true,
        message: "Staff roles updated.",
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/:userId/suspend",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const result = await userStore.suspendStaffUser({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        reason,
        ipAddress: clientIp,
        userAgent
      });
      return res.json({
        success: true,
        message: "Staff account suspended and active sessions revoked.",
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/:userId/reactivate",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : void 0;
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const result = await userStore.reactivateStaffUser({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        reason,
        ipAddress: clientIp,
        userAgent
      });
      return res.json({
        success: true,
        message: "Staff account reactivated.",
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/:userId/deactivate",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const result = await userStore.deactivateStaffUser({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        reason,
        ipAddress: clientIp,
        userAgent
      });
      return res.json({
        success: true,
        message: "Staff account permanently deactivated and active sessions revoked.",
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);
adminStaffRouter.post(
  "/:userId/sessions/revoke",
  staffManageAuthMiddleware,
  adminStaffMutationRateLimiter,
  requireRecentReauthMiddleware,
  async (req, res, next) => {
    try {
      setNoStore2(res);
      if (!req.user) {
        throw new AppError("Unauthorized.", 401, "STAFF_UNAUTHORIZED");
      }
      const reason = typeof req.body?.reason === "string" ? req.body.reason : void 0;
      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : void 0;
      const result = await userStore.revokeStaffSessions({
        actorUserId: req.user.id,
        targetUserId: req.params.userId,
        excludeSessionId: req.params.userId === req.user.id ? req.session?.id : void 0,
        reason,
        ipAddress: clientIp,
        userAgent
      });
      return res.json({
        success: true,
        message: `${result.sessionsRevoked} active staff session(s) revoked.`,
        data: result,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      return next(mapStaffError(err));
    }
  }
);

// server/routes/internalMaintenance.ts
var import_crypto13 = __toESM(require("crypto"), 1);
var import_express22 = require("express");
var internalMaintenanceRouter = (0, import_express22.Router)();
var MIN_MAINTENANCE_SECRET_LENGTH = 16;
function resolveConfiguredMaintenanceSecrets() {
  const configuredCandidates = [
    process.env.CRON_SECRET?.trim(),
    process.env.RATE_LIMIT_CLEANUP_SECRET?.trim()
  ].filter((value) => Boolean(value));
  if (configuredCandidates.length === 0) {
    return { secrets: [], misconfigured: false };
  }
  if (configuredCandidates.some((candidate) => candidate.length < MIN_MAINTENANCE_SECRET_LENGTH)) {
    return { secrets: [], misconfigured: true };
  }
  return { secrets: configuredCandidates, misconfigured: false };
}
function readBearerSecret(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string") return "";
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  return match ? match[1] : "";
}
function matchesAnyConfiguredSecretConstantTime(provided, expectedSecrets) {
  const providedDigest = import_crypto13.default.createHash("sha256").update(provided, "utf8").digest();
  let matched = false;
  for (const expected of expectedSecrets) {
    const expectedDigest = import_crypto13.default.createHash("sha256").update(expected, "utf8").digest();
    if (import_crypto13.default.timingSafeEqual(providedDigest, expectedDigest)) {
      matched = true;
    }
  }
  return matched;
}
function maintenanceSecretAuthMiddleware(req, res, next) {
  res.setHeader("Cache-Control", "no-store");
  const { secrets, misconfigured } = resolveConfiguredMaintenanceSecrets();
  if (secrets.length === 0) {
    if (misconfigured) {
      console.error(
        "[RATE_LIMIT] Maintenance endpoint rejected: a configured maintenance secret does not meet minimum length requirement."
      );
    }
    return next(
      new AppError(
        "Internal maintenance endpoint is not configured.",
        503,
        "MAINTENANCE_UNCONFIGURED"
      )
    );
  }
  const provided = readBearerSecret(req);
  if (!provided || !matchesAnyConfiguredSecretConstantTime(provided, secrets)) {
    return next(
      new AppError(
        "Unauthorized internal maintenance request.",
        401,
        "MAINTENANCE_UNAUTHORIZED"
      )
    );
  }
  return next();
}
async function handleRateLimitPrune(_req, res, next) {
  try {
    const result = await rateLimitStore.pruneExpiredBucketsBatched({
      graceMs: CLEANUP_GRACE_MS,
      batchLimit: CLEANUP_BATCH_LIMIT,
      maxBatches: CLEANUP_MAX_BATCHES_PER_RUN
    });
    console.info(
      `[RATE_LIMIT] Maintenance cleanup completed (pruned=${result.prunedCount}, batches=${result.batchesExecuted}, hasMore=${result.hasMore}).`
    );
    res.status(200).json({
      success: true,
      message: "Expired rate-limit buckets pruned.",
      data: {
        prunedCount: result.prunedCount,
        batchesExecuted: result.batchesExecuted,
        hasMore: result.hasMore
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  } catch (error) {
    const errorCode = classifyDatabaseErrorCode(error);
    console.error(
      `[RATE_LIMIT] Maintenance cleanup failed (errorCode=${errorCode}).`
    );
    return next(
      new AppError(
        "Service temporarily unavailable. Please try again shortly.",
        503,
        "RATE_LIMIT_BACKEND_UNAVAILABLE"
      )
    );
  }
}
internalMaintenanceRouter.get(
  "/rate-limits/prune",
  maintenanceSecretAuthMiddleware,
  handleRateLimitPrune
);
internalMaintenanceRouter.post(
  "/rate-limits/prune",
  maintenanceSecretAuthMiddleware,
  handleRateLimitPrune
);

// server/middleware/csrfProtection.ts
var STATE_CHANGING_METHODS = /* @__PURE__ */ new Set(["POST", "PUT", "PATCH", "DELETE"]);
var PRE_AUTH_CSRF_TOKEN_EXEMPT_PATHS = /* @__PURE__ */ new Set([
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/admin-bootstrap",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/verify-email",
  "/api/auth/staff-invitations/inspect",
  "/api/auth/staff-invitations/accept",
  "/api/auth/webauthn/login/options",
  "/api/auth/webauthn/login/verify",
  "/api/waitlist",
  "/api/waitlist/unsubscribe",
  "/api/contact"
]);
function hasExplicitNonCookieAuth(req, pathname) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.trim().length > 0) {
    return true;
  }
  const sessionIdHeader = req.headers["x-session-id"];
  if (typeof sessionIdHeader === "string" && sessionIdHeader.trim().length > 0) {
    return true;
  }
  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    const adminKeyHeader = req.headers["x-admin-key"];
    if (typeof adminKeyHeader === "string" && adminKeyHeader.trim().length > 0) {
      return true;
    }
  }
  return false;
}
function getNormalizedPath(req) {
  const combined = `${req.baseUrl || ""}${req.path || ""}`;
  const raw = (combined || req.originalUrl || req.url || "").split("?")[0];
  return raw.endsWith("/") && raw.length > 1 ? raw.slice(0, -1) : raw;
}
async function csrfProtectionMiddleware(req, _res, next) {
  try {
    const method = req.method.toUpperCase();
    if (!STATE_CHANGING_METHODS.has(method)) {
      return next();
    }
    const pathname = getNormalizedPath(req);
    if (pathname.startsWith("/api/webhooks/payments")) {
      return next();
    }
    const allowedOrigins = resolveAllowedOrigins(req);
    const hasOriginHeader = req.headers.origin !== void 0;
    const rawOriginHeader = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
    const cookieToken = extractSessionCookie(req);
    const hasExplicitAuth = hasExplicitNonCookieAuth(req, pathname);
    if (hasOriginHeader) {
      const normalizedOrigin = normalizeExactOrigin(rawOriginHeader);
      if (!normalizedOrigin || !allowedOrigins.has(normalizedOrigin)) {
        return next(
          new AppError(
            "Cross-origin request rejected: untrusted request origin.",
            403,
            "CSRF_ORIGIN_REJECTED"
          )
        );
      }
    }
    if (!cookieToken || hasExplicitAuth) {
      return next();
    }
    if (!rawOriginHeader) {
      const rawReferer = typeof req.headers.referer === "string" ? req.headers.referer.trim() : "";
      if (!rawReferer) {
        return next(
          new AppError(
            "Request rejected: missing Origin header on cookie-authenticated request.",
            403,
            "CSRF_ORIGIN_REQUIRED"
          )
        );
      }
      const refererOrigin = normalizeExactOrigin(rawReferer);
      if (!refererOrigin || !allowedOrigins.has(refererOrigin)) {
        return next(
          new AppError(
            "Cross-origin request rejected: untrusted request referer.",
            403,
            "CSRF_ORIGIN_REJECTED"
          )
        );
      }
    }
    if (PRE_AUTH_CSRF_TOKEN_EXEMPT_PATHS.has(pathname)) {
      return next();
    }
    const providedCsrf = typeof req.headers[CSRF_HEADER_NAME] === "string" ? req.headers[CSRF_HEADER_NAME].trim() : "";
    if (!providedCsrf) {
      return next(
        new AppError(
          "Missing CSRF verification token. Please refresh the page and try again.",
          403,
          "CSRF_TOKEN_MISSING"
        )
      );
    }
    let validation;
    try {
      validation = await userStore.validateSession(cookieToken, "cookie");
    } catch {
      return next(
        new AppError(
          "Authentication service temporarily unavailable. Please try again shortly.",
          503,
          "AUTH_BACKEND_UNAVAILABLE"
        )
      );
    }
    if (!validation.valid) {
      return next();
    }
    if (!validation.session.csrfToken || !timingSafeTokenEqual(providedCsrf, validation.session.csrfToken)) {
      return next(
        new AppError(
          "Invalid CSRF verification token. Please refresh the page and try again.",
          403,
          "CSRF_TOKEN_INVALID"
        )
      );
    }
    return next();
  } catch (error) {
    return next(error);
  }
}

// server/middleware/securityHeaders.ts
var API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
var PERMISSIONS_POLICY_VALUE = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), publickey-credentials-get=(self), publickey-credentials-create=(self)";
var REFERRER_POLICY_VALUE = "strict-origin-when-cross-origin";
var HSTS_VALUE = "max-age=31536000";
var COOP_VALUE = "same-origin";
var SENSITIVE_CACHE_CONTROL_VALUE = "no-store, private";
var SENSITIVE_API_PREFIXES = [
  "/api/auth",
  "/api/kyc",
  "/api/wallet",
  "/api/savings",
  "/api/payments",
  "/api/loans",
  "/api/bills",
  "/api/investments",
  "/api/wealth",
  "/api/notifications",
  "/api/statements",
  "/api/admin",
  "/api/internal",
  "/api/waitlist/stats"
];
function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}
function isSensitiveApiRequest(req) {
  const pathname = (req.path || "").split("?")[0];
  if (pathname !== "/api" && !pathname.startsWith("/api/")) {
    return false;
  }
  for (const prefix of SENSITIVE_API_PREFIXES) {
    if (matchesPrefix(pathname, prefix)) {
      return true;
    }
  }
  const hasAuthHeader = typeof req.headers.authorization === "string" && req.headers.authorization.trim().length > 0;
  const hasAdminKey = typeof req.headers["x-admin-key"] === "string" && req.headers["x-admin-key"].trim().length > 0;
  const hasSessionHeader = typeof req.headers["x-session-id"] === "string" && req.headers["x-session-id"].trim().length > 0;
  if (hasAuthHeader || hasAdminKey || hasSessionHeader || Boolean(extractSessionCookie(req))) {
    return true;
  }
  return false;
}
function resolveValidatedCspReportUri(rawValue) {
  const raw = (rawValue ?? process.env.CSP_REPORT_URI ?? "").trim();
  if (!raw || raw.length > 512) return null;
  if (/[;\s'"\\<>\u0000-\u001F\u007F]/.test(raw)) {
    return null;
  }
  if (raw.startsWith("/")) {
    if (raw.startsWith("//")) return null;
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
function buildDocumentContentSecurityPolicy(options) {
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
    isProduction ? "frame-ancestors 'none'" : "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com"
  ];
  if (isProduction && isHttps) {
    directives.push("upgrade-insecure-requests");
  }
  const validatedReportUri = options.reportUri !== void 0 ? resolveValidatedCspReportUri(options.reportUri ?? "") : resolveValidatedCspReportUri();
  if (validatedReportUri) {
    directives.push(`report-uri ${validatedReportUri}`);
  }
  return directives.join("; ");
}
var PRODUCTION_DOCUMENT_CSP = buildDocumentContentSecurityPolicy({
  isProduction: true,
  isHttps: true,
  reportUri: null
});
function isProxyTrusted2(req) {
  if (Boolean(process.env.VERCEL)) {
    return true;
  }
  try {
    return Boolean(req.app?.get?.("trust proxy"));
  } catch {
    return false;
  }
}
function isConfirmedHttpsProductionRequest(req) {
  if (process.env.NODE_ENV !== "production") {
    return false;
  }
  if (req.secure) {
    return true;
  }
  if (!isProxyTrusted2(req)) {
    return false;
  }
  const forwardedProto = req.headers["x-forwarded-proto"];
  if (typeof forwardedProto === "string") {
    const firstProto = forwardedProto.split(",")[0].trim().toLowerCase();
    if (firstProto === "https") {
      return true;
    }
  }
  return false;
}
function securityHeadersMiddleware(req, res, next) {
  const isProduction = process.env.NODE_ENV === "production";
  const isHttpsProd = isConfirmedHttpsProductionRequest(req);
  const isApiRoute = req.path === "/api" || req.path.startsWith("/api/");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", REFERRER_POLICY_VALUE);
  res.setHeader("Permissions-Policy", PERMISSIONS_POLICY_VALUE);
  if (isApiRoute) {
    res.setHeader("Content-Security-Policy", API_CONTENT_SECURITY_POLICY);
    res.setHeader("X-Frame-Options", "DENY");
    if (isSensitiveApiRequest(req)) {
      res.setHeader("Cache-Control", SENSITIVE_CACHE_CONTROL_VALUE);
    }
  } else {
    const documentCsp = buildDocumentContentSecurityPolicy({
      isProduction,
      isHttps: isHttpsProd
    });
    const isReportOnly = isProduction && (process.env.CSP_REPORT_ONLY || "").trim().toLowerCase() === "true";
    if (isReportOnly) {
      res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
      res.setHeader("Content-Security-Policy-Report-Only", documentCsp);
    } else {
      res.setHeader("Content-Security-Policy", documentCsp);
    }
    if (isProduction) {
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Cross-Origin-Opener-Policy", COOP_VALUE);
    }
  }
  if (isHttpsProd) {
    res.setHeader("Strict-Transport-Security", HSTS_VALUE);
  }
  next();
}

// server/app.ts
function createApp() {
  const app = (0, import_express23.default)();
  app.set("trust proxy", resolveTrustProxySetting());
  app.disable("x-powered-by");
  app.use(securityHeadersMiddleware);
  app.use("/api/webhooks/payments", import_express23.default.raw({ type: "application/json", limit: "512kb" }));
  app.use("/api/kyc/documents", import_express23.default.json({ limit: "5mb" }));
  app.use(import_express23.default.json({ limit: "1mb" }));
  app.use(import_express23.default.urlencoded({ extended: true }));
  app.use(requestLogger);
  app.use((req, res, next) => {
    if (req.path.startsWith("/api")) {
      res.setHeader("Vary", "Origin");
      const rawOrigin = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
      if (rawOrigin) {
        const normalizedOrigin = normalizeExactOrigin(rawOrigin);
        const allowedOrigins = resolveAllowedOrigins(req);
        if (normalizedOrigin && allowedOrigins.has(normalizedOrigin)) {
          res.setHeader("Access-Control-Allow-Origin", rawOrigin);
          res.setHeader("Access-Control-Allow-Credentials", "true");
          res.setHeader(
            "Access-Control-Allow-Headers",
            "Content-Type, Authorization, X-CSRF-Token, X-Auth-Client, X-Admin-Key, X-Request-Id, Idempotency-Key"
          );
          res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
          res.setHeader("Access-Control-Max-Age", "600");
          if (req.method === "OPTIONS") {
            return res.status(204).end();
          }
        } else if (req.method === "OPTIONS") {
          return res.status(403).json({
            success: false,
            message: "Cross-origin preflight rejected: untrusted request origin.",
            error: { code: "CSRF_ORIGIN_REJECTED" },
            timestamp: (/* @__PURE__ */ new Date()).toISOString()
          });
        }
      }
    }
    next();
  });
  app.use("/api", csrfProtectionMiddleware);
  app.use("/api", healthRouter);
  app.use("/api/auth/webauthn", webauthnRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/kyc", kycRouter);
  app.use("/api/wallet", walletRouter);
  app.use("/api/savings", savingsRouter);
  app.use("/api/loans", loansRouter);
  app.use("/api/bills", billsRouter);
  app.use("/api/investments", investmentsRouter);
  app.use("/api/wealth", wealthRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/statements", statementsRouter);
  app.use("/api/payments", paymentsRouter);
  app.use("/api/webhooks/payments", paymentWebhookRouter);
  app.use("/api/waitlist", waitlistRouter);
  app.use("/api/contact", contactRouter);
  app.use("/api/admin/kyc", adminKycRouter);
  app.use("/api/admin/wealth", adminWealthRouter);
  app.use("/api/admin/ledger", adminLedgerRouter);
  app.use("/api/admin/loans", adminLoansRouter);
  app.use("/api/admin/staff", adminStaffRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/internal/maintenance", internalMaintenanceRouter);
  app.all("/api/*", (_req, res) => {
    res.status(404).json({
      success: false,
      message: "API endpoint not found on Beyond Financials gateway.",
      error: { code: "NOT_FOUND" },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.use(errorHandler);
  return app;
}

// server/vercelHandler.ts
function restoreApiPath(req) {
  const current = req.url || "/";
  let parsed;
  try {
    parsed = new URL(current, "http://localhost");
  } catch {
    return;
  }
  const forwarded = parsed.searchParams.get("bfpath");
  if (forwarded) {
    parsed.searchParams.delete("bfpath");
    const search2 = parsed.searchParams.toString();
    const path = forwarded.replace(/^\/+/, "");
    req.url = `/api/${path}${search2 ? `?${search2}` : ""}`;
    return;
  }
  if (parsed.pathname === "/api" || parsed.pathname.startsWith("/api/")) return;
  const segments = parsed.searchParams.getAll("path").flatMap((value) => value.split("/")).filter(Boolean);
  if (segments.length === 0) return;
  parsed.searchParams.delete("path");
  const search = parsed.searchParams.toString();
  req.url = `/api/${segments.join("/")}${search ? `?${search}` : ""}`;
}
function createVercelApp() {
  assertProcessMode();
  const root = (0, import_express24.default)();
  root.disable("x-powered-by");
  root.set("trust proxy", resolveTrustProxySetting());
  root.use((req, _res, next) => {
    restoreApiPath(req);
    next();
  });
  root.use(createApp());
  return root;
}
var cachedVercelApp = null;
function vercelHandler(req, res) {
  if (!cachedVercelApp) {
    cachedVercelApp = createVercelApp();
  }
  cachedVercelApp(req, res);
}
if (process.env.VERCEL || process.env.NODE_ENV === "production" || (process.env.VERCEL_ENV || "").trim().toLowerCase() === "production") {
  cachedVercelApp = createVercelApp();
}
var vercelHandler_default = vercelHandler;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createVercelApp,
  restoreApiPath
});
module.exports = module.exports.default;
