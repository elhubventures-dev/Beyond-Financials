/**
 * Beyond Financials - Versioned PostgreSQL Schema Migrations
 *
 * Forward-only SQL migrations executed inside transactions with an advisory lock.
 * Compatible with Neon PostgreSQL (uses DATABASE_URL_UNPOOLED when available for DDL).
 */

import { Pool, PoolClient } from 'pg';

export interface Migration {
  version: string;
  name: string;
  sql: string;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: '0001',
    name: 'initial_persistence_core',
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
    `,
  },
  {
    version: '0002',
    name: 'kyc_onboarding',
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
    `,
  },
  {
    version: '0003',
    name: 'financial_core_ledger',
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
    `,
  },
  {
    version: '0004',
    name: 'savings_and_payment_rails',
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
    `,
  },
  {
    version: '0005',
    name: 'credit_and_lending',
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
    `,
  },
  {
    version: '0006',
    name: 'utility_bills_and_payments',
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
    `,
  },
  {
    version: '0007',
    name: 'capital_markets_investments',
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
    `,
  },
  {
    version: '0008',
    name: 'notifications_and_statements',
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
    `,
  },
  {
    version: '0009',
    name: 'wealth_multicurrency_foundation',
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
    `,
  },
  {
    version: '0010',
    name: 'webauthn_biometrics',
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
    `,
  },
  {
    version: '0011',
    name: 'distributed_rate_limits',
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
    `,
  },
  {
    version: '0012',
    name: 'hashed_cookie_sessions',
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
    `,
  },
  {
    version: '0013',
    name: 'staff_access_management',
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
    `,
  },
  {
    version: '0014',
    name: 'passcode_and_transaction_auth',
    sql: `
      -- 42. Customer 6-Digit Passcode Hash (scrypt salted hash; never plaintext)
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS passcode_hash TEXT,
        ADD COLUMN IF NOT EXISTS passcode_updated_at TIMESTAMPTZ;

      -- 43. Single-Use Biometric / Step-Up Transaction Authorization Tokens
      CREATE TABLE IF NOT EXISTS transaction_auth_tokens (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        session_id TEXT NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('TRANSACTION', 'UNLOCK')),
        auth_method TEXT NOT NULL CHECK (auth_method IN ('WEBAUTHN', 'PASSCODE')),
        expires_at TIMESTAMPTZ NOT NULL,
        consumed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_tx_auth_tokens_user_expires
        ON transaction_auth_tokens (user_id, expires_at ASC)
        WHERE consumed_at IS NULL;

      -- 44. Extend webauthn_challenges purpose check to allow STEP_UP verification
      ALTER TABLE webauthn_challenges
        DROP CONSTRAINT IF EXISTS webauthn_challenges_purpose_check;
      ALTER TABLE webauthn_challenges
        ADD CONSTRAINT webauthn_challenges_purpose_check
        CHECK (purpose IN ('REGISTRATION', 'AUTHENTICATION', 'STEP_UP'));
    `,
  },
  {
    version: '0015',
    name: 'user_profile_avatar',
    sql: `
      -- 45. Customer / Staff Profile Avatar (validated raster binary stored in PostgreSQL)
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS avatar_data BYTEA,
        ADD COLUMN IF NOT EXISTS avatar_mime_type TEXT,
        ADD COLUMN IF NOT EXISTS avatar_updated_at TIMESTAMPTZ;
    `,
  },
];

// Advisory lock key reserved for Beyond Financials schema migrations
const MIGRATION_ADVISORY_LOCK_ID = 88240101;

export interface MigrationRunResult {
  applied: string[];
  alreadyApplied: string[];
}

export async function runMigrationsWithClient(client: PoolClient): Promise<MigrationRunResult> {
  const applied: string[] = [];
  const alreadyApplied: string[] = [];

  await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_ADVISORY_LOCK_ID]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const existingRows = await client.query<{ version: string }>(
      'SELECT version FROM schema_migrations ORDER BY version ASC'
    );
    const appliedSet = new Set(existingRows.rows.map((r) => r.version));

    for (const migration of MIGRATIONS) {
      if (appliedSet.has(migration.version)) {
        alreadyApplied.push(`${migration.version}_${migration.name}`);
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
          [migration.version, migration.name]
        );
        await client.query('COMMIT');
        applied.push(`${migration.version}_${migration.name}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return { applied, alreadyApplied };
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_ADVISORY_LOCK_ID]).catch(() => {
      // Lock is released automatically when connection closes.
    });
  }
}

export function buildSslConfig(connectionString: string): boolean | { rejectUnauthorized: boolean } | undefined {
  try {
    const parsed = new URL(connectionString);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslMode === 'disable') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    const isLocal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    if (!isLocal || sslMode === 'require' || sslMode === 'verify-full' || sslMode === 'verify-ca') {
      return { rejectUnauthorized: true };
    }
    return undefined;
  } catch {
    return { rejectUnauthorized: true };
  }
}

export async function runMigrations(): Promise<MigrationRunResult> {
  const connectionString = (
    process.env.DATABASE_URL_UNPOOLED ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ''
  ).trim();

  if (!connectionString) {
    throw new Error('DATABASE_URL_UNPOOLED or DATABASE_URL must be configured to run migrations.');
  }

  const migrationPool = new Pool({
    connectionString,
    ssl: buildSslConfig(connectionString),
    max: 1,
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 5_000,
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
