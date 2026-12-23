/**
 * Beyond Financials - Transparent Credit & Structured Lending Engine (Step 5)
 *
 * Accounting & Risk Guarantees:
 * - Strictly integer kobo arithmetic across quotes, schedules, disbursements, and repayments.
 * - 100% double-entry ledger backed:
 *     - Disbursement: DEBIT SYS_LOANS_RECEIVABLE_NGN (principal) /
 *                     CREDIT Customer Wallet (net disbursed) + CREDIT SYS_FEE_INCOME_NGN (origination fee)
 *     - Repayment:    DEBIT Customer Wallet (total repayment) /
 *                     CREDIT SYS_LOANS_RECEIVABLE_NGN (principal portion) +
 *                     CREDIT SYS_INTEREST_INCOME_NGN (interest portion)
 * - Invariant: SUM(loans.principal_outstanding_kobo WHERE status = 'ACTIVE') === SYS_LOANS_RECEIVABLE_NGN.balance_kobo
 * - Responsible lending controls: KYC tier gating, active wallet requirement, max 1 open facility,
 *   60% Debt-to-Income affordability hard cap, and strict borrower ownership checks.
 */

import crypto from 'crypto';
import { isDatabaseConfigured, query, withTransaction } from '../db/pool';
import { CryptoService } from './cryptoService';
import { ledgerStore, assertPositiveIntegerKobo, PostJournalResult } from './ledgerStore';
import { kycStore } from './kycStore';
import { savingsStore } from './savingsStore';
import { userStore } from './userStore';
import { leadStore } from './leadStore';
import { KYC_TIER_LIMITS, KycTier } from '../types/kyc';
import {
  EntryDirection,
  JournalLineInput,
  LedgerAccountStatus,
  LedgerTransactionType,
  SYSTEM_ACCOUNT_CODES,
} from '../types/ledger';
import {
  AdminLoanPortfolioReport,
  CustomerLoansOverviewResponse,
  KYC_TIER_ORDER,
  LOAN_PRODUCTS,
  LOAN_PRODUCT_MAP,
  LoanEligibilitySummary,
  LoanEntity,
  LoanInstallmentEntity,
  LoanInstallmentPreview,
  LoanInstallmentStatus,
  LoanProductCode,
  LoanQuoteResponse,
  LoanRepaymentEventEntity,
  LoanStatus,
} from '../types/loans';

export const ALLOWED_EMPLOYMENT_STATUSES = [
  'EMPLOYED',
  'SELF_EMPLOYED',
  'BUSINESS_OWNER',
  'CONTRACTOR',
] as const;

export type EmploymentStatus = (typeof ALLOWED_EMPLOYMENT_STATUSES)[number];

const MAX_DEBT_TO_INCOME_BPS = 6000; // 60.00% hard affordability ceiling

interface LoanRow {
  id: string;
  reference: string;
  user_id: string;
  wallet_account_id: string;
  product_code: string;
  status: string;
  currency: string;
  principal_kobo: string | number;
  monthly_rate_bps: number;
  origination_fee_bps: number;
  origination_fee_kobo: string | number;
  net_disbursed_kobo: string | number;
  tenor_months: number;
  total_interest_kobo: string | number;
  total_repayable_kobo: string | number;
  monthly_installment_kobo: string | number;
  principal_paid_kobo: string | number;
  interest_paid_kobo: string | number;
  principal_outstanding_kobo: string | number;
  interest_outstanding_kobo: string | number;
  purpose: string;
  monthly_income_kobo: string | number;
  employment_status: string;
  kyc_tier_at_application: string;
  savings_balance_at_application_kobo: string | number;
  disbursement_transaction_id: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | string | null;
  decision_notes: string | null;
  disbursed_at: Date | string | null;
  repaid_at: Date | string | null;
  next_due_date: Date | string | null;
  idempotency_key: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  borrower_first_name?: string;
  borrower_last_name?: string;
  borrower_email?: string;
}

interface LoanInstallmentRow {
  id: string;
  loan_id: string;
  installment_number: number;
  due_date: Date | string;
  principal_due_kobo: string | number;
  interest_due_kobo: string | number;
  total_due_kobo: string | number;
  principal_paid_kobo: string | number;
  interest_paid_kobo: string | number;
  status: string;
  paid_at: Date | string | null;
}

interface LoanRepaymentEventRow {
  id: string;
  loan_id: string;
  user_id: string;
  ledger_transaction_id: string;
  amount_kobo: string | number;
  principal_paid_kobo: string | number;
  interest_paid_kobo: string | number;
  created_at: Date | string;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function addMonthsUtc(baseDate: Date, months: number): string {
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

function generateLoanReference(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BF-LN-${stamp}-${rand}`;
}

function mapInstallmentRow(row: LoanInstallmentRow): LoanInstallmentEntity {
  return {
    id: row.id,
    loanId: row.loan_id,
    installmentNumber: Number(row.installment_number),
    dueDate: toIso(row.due_date)!,
    principalDueKobo: Number(row.principal_due_kobo),
    interestDueKobo: Number(row.interest_due_kobo),
    totalDueKobo: Number(row.total_due_kobo),
    principalPaidKobo: Number(row.principal_paid_kobo),
    interestPaidKobo: Number(row.interest_paid_kobo),
    status: row.status as LoanInstallmentStatus,
    paidAt: toIso(row.paid_at),
  };
}

function mapRepaymentEventRow(row: LoanRepaymentEventRow): LoanRepaymentEventEntity {
  return {
    id: row.id,
    loanId: row.loan_id,
    userId: row.user_id,
    ledgerTransactionId: row.ledger_transaction_id,
    amountKobo: Number(row.amount_kobo),
    principalPaidKobo: Number(row.principal_paid_kobo),
    interestPaidKobo: Number(row.interest_paid_kobo),
    createdAt: toIso(row.created_at)!,
  };
}

function mapLoanRow(row: LoanRow): LoanEntity {
  const productCode = row.product_code as LoanProductCode;
  const product = LOAN_PRODUCT_MAP[productCode];
  const monthlyIncomeKobo = Number(row.monthly_income_kobo);
  const monthlyInstallmentKobo = Number(row.monthly_installment_kobo);
  const principalOutstandingKobo = Number(row.principal_outstanding_kobo);
  const interestOutstandingKobo = Number(row.interest_outstanding_kobo);

  const borrowerName =
    row.borrower_first_name && row.borrower_last_name
      ? `${row.borrower_first_name} ${row.borrower_last_name}`.trim()
      : undefined;

  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    borrowerName,
    borrowerEmail: row.borrower_email,
    walletAccountId: row.wallet_account_id,
    productCode,
    productName: product ? product.name : productCode,
    status: row.status as LoanStatus,
    currency: 'NGN',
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
    debtToIncomeBps:
      monthlyIncomeKobo > 0
        ? Math.round((monthlyInstallmentKobo * 10_000) / monthlyIncomeKobo)
        : 0,
    employmentStatus: row.employment_status,
    kycTierAtApplication: row.kyc_tier_at_application as KycTier,
    savingsBalanceAtApplicationKobo: Number(row.savings_balance_at_application_kobo),
    disbursementTransactionId: row.disbursement_transaction_id,
    reviewedBy: row.reviewed_by,
    reviewedAt: toIso(row.reviewed_at),
    decisionNotes: row.decision_notes,
    disbursedAt: toIso(row.disbursed_at),
    repaidAt: toIso(row.repaid_at),
    nextDueDate: toIso(row.next_due_date),
    createdAt: toIso(row.created_at)!,
    updatedAt: toIso(row.updated_at)!,
  };
}

export class LoanDomainError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

class LoanStoreService {
  private memLoans = new Map<string, LoanEntity>();
  private memInstallments = new Map<string, LoanInstallmentEntity[]>();
  private memRepayments = new Map<string, LoanRepaymentEventEntity[]>();
  private memLoanIdempotency = new Map<string, string>();
  private memRepayIdempotency = new Map<string, LoanRepaymentEventEntity>();

  /**
   * Pure deterministic loan calculator in exact integer kobo.
   */
  public calculateQuote(
    productCode: LoanProductCode,
    principalKoboInput: number,
    tenorMonthsInput: number,
    baseDate = new Date()
  ): LoanQuoteResponse {
    const product = LOAN_PRODUCT_MAP[productCode];
    if (!product) {
      throw new LoanDomainError('Selected loan product is invalid.', 400, 'INVALID_LOAN_PRODUCT');
    }

    const principalKobo = assertPositiveIntegerKobo(principalKoboInput, 'Principal amount');
    if (principalKobo < product.minPrincipalKobo || principalKobo > product.maxPrincipalKobo) {
      throw new LoanDomainError(
        `Principal for ${product.name} must be between ₦${(product.minPrincipalKobo / 100).toLocaleString()} and ₦${(product.maxPrincipalKobo / 100).toLocaleString()}.`,
        400,
        'PRINCIPAL_OUT_OF_RANGE'
      );
    }

    if (
      typeof tenorMonthsInput !== 'number' ||
      !Number.isSafeInteger(tenorMonthsInput) ||
      tenorMonthsInput < product.minTenorMonths ||
      tenorMonthsInput > product.maxTenorMonths
    ) {
      throw new LoanDomainError(
        `Tenor for ${product.name} must be between ${product.minTenorMonths} and ${product.maxTenorMonths} months.`,
        400,
        'TENOR_OUT_OF_RANGE'
      );
    }

    const originationFeeKobo = Math.round((principalKobo * product.originationFeeBps) / 10_000);
    const netDisbursedKobo = principalKobo - originationFeeKobo;
    const totalInterestKobo = Math.round(
      (principalKobo * product.monthlyRateBps * tenorMonthsInput) / 10_000
    );
    const totalRepayableKobo = principalKobo + totalInterestKobo;

    const basePrincipal = Math.floor(principalKobo / tenorMonthsInput);
    const baseInterest = Math.floor(totalInterestKobo / tenorMonthsInput);

    const schedulePreview: LoanInstallmentPreview[] = [];
    for (let i = 1; i <= tenorMonthsInput; i++) {
      const isLast = i === tenorMonthsInput;
      const principalDueKobo = isLast
        ? principalKobo - basePrincipal * (tenorMonthsInput - 1)
        : basePrincipal;
      const interestDueKobo = isLast
        ? totalInterestKobo - baseInterest * (tenorMonthsInput - 1)
        : baseInterest;
      schedulePreview.push({
        installmentNumber: i,
        dueDate: addMonthsUtc(baseDate, i),
        principalDueKobo,
        interestDueKobo,
        totalDueKobo: principalDueKobo + interestDueKobo,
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
      schedulePreview,
    };
  }

  public async getInstallments(loanId: string): Promise<LoanInstallmentEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<LoanInstallmentRow>(
        `SELECT * FROM loan_installments
          WHERE loan_id = $1
          ORDER BY installment_number ASC`,
        [loanId]
      );
      return res.rows.map(mapInstallmentRow);
    }
    return (this.memInstallments.get(loanId) || []).map((i) => ({ ...i }));
  }

  public async getRepayments(loanId: string): Promise<LoanRepaymentEventEntity[]> {
    if (isDatabaseConfigured()) {
      const res = await query<LoanRepaymentEventRow>(
        `SELECT * FROM loan_repayment_events
          WHERE loan_id = $1
          ORDER BY created_at DESC`,
        [loanId]
      );
      return res.rows.map(mapRepaymentEventRow);
    }
    return (this.memRepayments.get(loanId) || []).map((r) => ({ ...r }));
  }

  public async findLoanById(
    loanId: string,
    includeDetails = false
  ): Promise<LoanEntity | null> {
    let loan: LoanEntity | null = null;
    if (isDatabaseConfigured()) {
      const res = await query<LoanRow>(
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
          borrowerEmail: user ? user.email : found.borrowerEmail,
        };
      }
    }

    if (!loan) return null;
    if (includeDetails) {
      const [installments, repayments] = await Promise.all([
        this.getInstallments(loan.id),
        this.getRepayments(loan.id),
      ]);
      loan.installments = installments;
      loan.repayments = repayments;
    }
    return loan;
  }

  public async listUserLoans(userId: string): Promise<LoanEntity[]> {
    let loans: LoanEntity[] = [];
    if (isDatabaseConfigured()) {
      const res = await query<LoanRow>(
        `SELECT * FROM loans
          WHERE user_id = $1
          ORDER BY created_at DESC`,
        [userId]
      );
      loans = res.rows.map(mapLoanRow);
    } else {
      loans = Array.from(this.memLoans.values())
        .filter((l) => l.userId === userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((l) => ({ ...l }));
    }

    // Hydrate schedule & repayments for each customer loan
    for (const loan of loans) {
      loan.installments = await this.getInstallments(loan.id);
      loan.repayments = await this.getRepayments(loan.id);
    }
    return loans;
  }

  public async getEligibilitySummary(userId: string): Promise<LoanEligibilitySummary> {
    const [dossier, wallet, vaults, loans] = await Promise.all([
      kycStore.getCustomerDossier(userId),
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      this.listUserLoans(userId),
    ]);

    const kycTier = dossier.profile.currentTier;
    const hasActiveWallet = Boolean(wallet && wallet.status === LedgerAccountStatus.ACTIVE);
    const savingsBalanceKobo = vaults.reduce((sum, v) => sum + v.balanceKobo, 0);
    const hasOpenLoan = loans.some(
      (l) => l.status === LoanStatus.PENDING_REVIEW || l.status === LoanStatus.ACTIVE
    );

    const eligibleProducts = LOAN_PRODUCTS.filter(
      (p) => KYC_TIER_ORDER[kycTier] >= KYC_TIER_ORDER[p.minKycTier]
    );
    const eligibleProductCodes = eligibleProducts.map((p) => p.code);
    const maxEligiblePrincipalKobo = eligibleProducts.reduce(
      (max, p) => Math.max(max, p.maxPrincipalKobo),
      0
    );

    const blockers: string[] = [];
    if (KYC_TIER_ORDER[kycTier] < KYC_TIER_ORDER[KycTier.TIER_1]) {
      blockers.push('Complete at least Tier 1 KYC verification to unlock credit eligibility.');
    }
    if (!hasActiveWallet) {
      blockers.push('Activate your NGN Wallet so approved credit can be disbursed and repaid.');
    }
    if (hasOpenLoan) {
      blockers.push(
        'You currently have an active or pending credit facility. Settle or await review before applying again.'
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
      blockers,
    };
  }

  public async getCustomerOverview(userId: string): Promise<CustomerLoansOverviewResponse> {
    const [eligibility, loans] = await Promise.all([
      this.getEligibilitySummary(userId),
      this.listUserLoans(userId),
    ]);
    return {
      eligibility,
      products: [...LOAN_PRODUCTS],
      loans,
    };
  }

  /**
   * Submits a responsible-lending credit application into PENDING_REVIEW underwriting queue.
   */
  public async applyForLoan(
    userId: string,
    input: {
      productCode: LoanProductCode;
      principalKobo: number;
      tenorMonths: number;
      monthlyIncomeKobo: number;
      employmentStatus: string;
      purpose: string;
      idempotencyKey?: string;
    }
  ): Promise<{ loan: LoanEntity; idempotentReplay: boolean }> {
    const scopedKey = input.idempotencyKey?.trim()
      ? `loan_apply:${userId}:${input.idempotencyKey.trim()}`
      : null;

    if (scopedKey) {
      if (isDatabaseConfigured()) {
        const existing = await query<LoanRow>(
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
    const monthlyIncomeKobo = assertPositiveIntegerKobo(input.monthlyIncomeKobo, 'Monthly income');

    const cleanEmployment = String(input.employmentStatus || '').trim().toUpperCase();
    if (!ALLOWED_EMPLOYMENT_STATUSES.includes(cleanEmployment as EmploymentStatus)) {
      throw new LoanDomainError(
        `Employment status must be one of: ${ALLOWED_EMPLOYMENT_STATUSES.join(', ')}.`,
        400,
        'INVALID_EMPLOYMENT_STATUS'
      );
    }

    const cleanPurpose = String(input.purpose || '').trim();
    if (cleanPurpose.length < 5 || cleanPurpose.length > 240) {
      throw new LoanDomainError(
        'Please describe the loan purpose (5 to 240 characters).',
        400,
        'INVALID_PURPOSE'
      );
    }

    const [dossier, wallet, vaults, existingLoans] = await Promise.all([
      kycStore.getCustomerDossier(userId),
      ledgerStore.findCustomerWallet(userId),
      savingsStore.listUserVaults(userId),
      this.listUserLoans(userId),
    ]);

    if (KYC_TIER_ORDER[dossier.profile.currentTier] < KYC_TIER_ORDER[quote.product.minKycTier]) {
      throw new LoanDomainError(
        `${quote.product.name} requires ${quote.product.minKycTier.replace('_', ' ')} KYC verification.`,
        403,
        'KYC_TIER_INSUFFICIENT'
      );
    }

    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new LoanDomainError(
        'An active NGN wallet is required before submitting a credit application.',
        403,
        'WALLET_REQUIRED'
      );
    }

    const hasOpen = existingLoans.some(
      (l) => l.status === LoanStatus.PENDING_REVIEW || l.status === LoanStatus.ACTIVE
    );
    if (hasOpen) {
      throw new LoanDomainError(
        'You already have a pending or active credit facility. Repay or wait for underwriting review first.',
        409,
        'OPEN_LOAN_EXISTS'
      );
    }

    // Responsible lending affordability ceiling (60% of declared monthly income)
    const dtiBps = Math.round((quote.monthlyInstallmentKobo * 10_000) / monthlyIncomeKobo);
    if (dtiBps > MAX_DEBT_TO_INCOME_BPS) {
      throw new LoanDomainError(
        `Estimated monthly installment (₦${(quote.monthlyInstallmentKobo / 100).toLocaleString()}) exceeds our 60% responsible affordability cap for your declared monthly income. Reduce the amount or select a longer tenor.`,
        422,
        'AFFORDABILITY_CAP_EXCEEDED'
      );
    }

    const savingsBalanceKobo = vaults.reduce((sum, v) => sum + v.balanceKobo, 0);
    const id = CryptoService.generateId('ln', 10);
    const reference = generateLoanReference();
    const now = new Date().toISOString();

    if (isDatabaseConfigured()) {
      const res = await query<LoanRow>(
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
          now,
        ]
      );

      await leadStore.recordAudit({
        action: 'LOAN_APPLICATION_SUBMITTED',
        actor: userId,
        targetId: id,
        details: {
          reference,
          productCode: quote.product.code,
          principalKobo: quote.principalKobo,
          tenorMonths: quote.tenorMonths,
          debtToIncomeBps: dtiBps,
        },
        level: 'INFO',
      });

      return { loan: mapLoanRow(res.rows[0]), idempotentReplay: false };
    }

    const loan: LoanEntity = {
      id,
      reference,
      userId,
      walletAccountId: wallet.id,
      productCode: quote.product.code,
      productName: quote.product.name,
      status: LoanStatus.PENDING_REVIEW,
      currency: 'NGN',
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
      repayments: [],
    };
    this.memLoans.set(id, loan);
    if (scopedKey) {
      this.memLoanIdempotency.set(scopedKey, id);
    }

    await leadStore.recordAudit({
      action: 'LOAN_APPLICATION_SUBMITTED',
      actor: userId,
      targetId: id,
      details: {
        reference,
        productCode: quote.product.code,
        principalKobo: quote.principalKobo,
        tenorMonths: quote.tenorMonths,
        debtToIncomeBps: dtiBps,
      },
      level: 'INFO',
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
  public async approveAndDisburseLoan(
    loanId: string,
    actor: string,
    decisionNotes?: string
  ): Promise<{ loan: LoanEntity; journal: PostJournalResult }> {
    const existing = await this.findLoanById(loanId);
    if (!existing) {
      throw new LoanDomainError('Loan application not found.', 404, 'LOAN_NOT_FOUND');
    }
    if (existing.status !== LoanStatus.PENDING_REVIEW) {
      throw new LoanDomainError(
        `Loan ${existing.reference} is already ${existing.status} and cannot be approved again.`,
        409,
        'LOAN_NOT_PENDING'
      );
    }

    const wallet = await ledgerStore.findCustomerWallet(existing.userId);
    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new LoanDomainError(
        'Borrower NGN wallet is not active; disbursement blocked.',
        422,
        'BORROWER_WALLET_INACTIVE'
      );
    }

    const dossier = await kycStore.getCustomerDossier(existing.userId);
    const tierLimits = KYC_TIER_LIMITS[dossier.profile.currentTier];

    const [loansReceivable, feeIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN),
    ]);

    const lines: JournalLineInput[] = [
      {
        accountId: loansReceivable.id,
        direction: EntryDirection.DEBIT,
        amountKobo: existing.principalKobo,
        narration: `Loan principal receivable (${existing.reference})`,
      },
      {
        accountId: wallet.id,
        direction: EntryDirection.CREDIT,
        amountKobo: existing.netDisbursedKobo,
        narration: `Loan disbursement net proceeds (${existing.reference})`,
      },
    ];

    if (existing.originationFeeKobo > 0) {
      lines.push({
        accountId: feeIncome.id,
        direction: EntryDirection.CREDIT,
        amountKobo: existing.originationFeeKobo,
        narration: `Loan origination fee (${existing.reference})`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.LOAN_DISBURSEMENT,
      amountKobo: existing.principalKobo,
      feeKobo: existing.originationFeeKobo,
      narration: `Loan disbursement — ${existing.productName} (${existing.reference})`,
      initiatedBy: actor,
      idempotencyKey: `loan_disb:${existing.id}`,
      metadata: {
        loanId: existing.id,
        loanReference: existing.reference,
        borrowerUserId: existing.userId,
        productCode: existing.productCode,
        originationFeeKobo: existing.originationFeeKobo,
        netDisbursedKobo: existing.netDisbursedKobo,
      },
      lines,
      maxBalanceByAccountKobo: {
        [wallet.id]:
          tierLimits.maxWalletBalanceNgn !== null ? tierLimits.maxWalletBalanceNgn * 100 : null,
      },
    });

    const disbursedAtDate = new Date();
    const disbursedAtIso = disbursedAtDate.toISOString();
    const quote = this.calculateQuote(
      existing.productCode,
      existing.principalKobo,
      existing.tenorMonths,
      disbursedAtDate
    );
    const cleanNotes = (decisionNotes?.trim() || 'Approved and disbursed by Credit Underwriting.').slice(0, 300);
    const nextDueDate = quote.schedulePreview[0]?.dueDate || null;

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        const locked = await client.query<{ status: string }>(
          `SELECT status FROM loans WHERE id = $1 FOR UPDATE`,
          [existing.id]
        );
        if (!locked.rows[0] || locked.rows[0].status !== LoanStatus.PENDING_REVIEW) {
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
          const instId = CryptoService.generateId('li', 10);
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
              item.totalDueKobo,
            ]
          );
        }
      });
    } else {
      const mem = this.memLoans.get(existing.id);
      if (mem && mem.status === LoanStatus.PENDING_REVIEW) {
        mem.status = LoanStatus.ACTIVE;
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

        const installments: LoanInstallmentEntity[] = quote.schedulePreview.map((item) => ({
          id: CryptoService.generateId('li', 10),
          loanId: existing.id,
          installmentNumber: item.installmentNumber,
          dueDate: item.dueDate,
          principalDueKobo: item.principalDueKobo,
          interestDueKobo: item.interestDueKobo,
          totalDueKobo: item.totalDueKobo,
          principalPaidKobo: 0,
          interestPaidKobo: 0,
          status: LoanInstallmentStatus.UPCOMING,
          paidAt: null,
        }));
        this.memInstallments.set(existing.id, installments);
      }
    }

    await leadStore.recordAudit({
      action: 'LOAN_APPROVED_DISBURSED',
      actor,
      targetId: existing.id,
      details: {
        reference: existing.reference,
        principalKobo: existing.principalKobo,
        netDisbursedKobo: existing.netDisbursedKobo,
        originationFeeKobo: existing.originationFeeKobo,
        ledgerTransactionId: journal.transaction.id,
      },
      level: 'SECURITY',
    });

    const updated = (await this.findLoanById(existing.id, true))!;
    return { loan: updated, journal };
  }

  /**
   * Rejects a PENDING_REVIEW credit application without posting any ledger movements.
   */
  public async rejectLoan(
    loanId: string,
    actor: string,
    reason: string
  ): Promise<LoanEntity> {
    const cleanReason = String(reason || '').trim();
    if (cleanReason.length < 5 || cleanReason.length > 300) {
      throw new LoanDomainError(
        'Please provide a clear rejection reason (5 to 300 characters).',
        400,
        'REJECTION_REASON_REQUIRED'
      );
    }

    const existing = await this.findLoanById(loanId);
    if (!existing) {
      throw new LoanDomainError('Loan application not found.', 404, 'LOAN_NOT_FOUND');
    }
    if (existing.status !== LoanStatus.PENDING_REVIEW) {
      throw new LoanDomainError(
        `Loan ${existing.reference} is already ${existing.status} and cannot be rejected.`,
        409,
        'LOAN_NOT_PENDING'
      );
    }

    const now = new Date().toISOString();
    if (isDatabaseConfigured()) {
      const res = await query<LoanRow>(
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
        throw new LoanDomainError('Loan is no longer pending review.', 409, 'LOAN_NOT_PENDING');
      }
    } else {
      const mem = this.memLoans.get(loanId)!;
      mem.status = LoanStatus.REJECTED;
      mem.reviewedBy = actor;
      mem.reviewedAt = now;
      mem.decisionNotes = cleanReason;
      mem.updatedAt = now;
    }

    await leadStore.recordAudit({
      action: 'LOAN_APPLICATION_REJECTED',
      actor,
      targetId: loanId,
      details: { reference: existing.reference, reason: cleanReason },
      level: 'INFO',
    });

    return (await this.findLoanById(loanId, true))!;
  }

  /**
   * Posts a borrower loan repayment from their NGN Wallet.
   * Allocation: Interest Outstanding first, then Principal Outstanding.
   * Double-Entry:
   *   DEBIT  Customer Wallet          (amountKobo)
   *   CREDIT SYS_INTEREST_INCOME_NGN  (interestPaidKobo, if > 0)
   *   CREDIT SYS_LOANS_RECEIVABLE_NGN (principalPaidKobo, if > 0)
   */
  public async repayLoan(
    userId: string,
    loanId: string,
    input: { amountKobo: number; idempotencyKey?: string }
  ): Promise<{
    loan: LoanEntity;
    repayment: LoanRepaymentEventEntity;
    ledgerTransactionId: string;
    idempotentReplay: boolean;
  }> {
    const amountKobo = assertPositiveIntegerKobo(input.amountKobo, 'Repayment amount');

    const loan = await this.findLoanById(loanId, true);
    if (!loan || loan.userId !== userId) {
      throw new LoanDomainError('Loan facility not found.', 404, 'LOAN_NOT_FOUND');
    }

    const scopedKey = input.idempotencyKey?.trim()
      ? `loan_repay:${userId}:${loanId}:${input.idempotencyKey.trim()}`
      : undefined;

    if (scopedKey) {
      if (isDatabaseConfigured()) {
        const existingRep = await query<LoanRepaymentEventRow>(
          `SELECT * FROM loan_repayment_events WHERE idempotency_key = $1`,
          [scopedKey]
        );
        if (existingRep.rows[0]) {
          const rep = mapRepaymentEventRow(existingRep.rows[0]);
          return {
            loan,
            repayment: rep,
            ledgerTransactionId: rep.ledgerTransactionId,
            idempotentReplay: true,
          };
        }
      } else {
        const existingRep = this.memRepayIdempotency.get(scopedKey);
        if (existingRep) {
          return {
            loan,
            repayment: { ...existingRep },
            ledgerTransactionId: existingRep.ledgerTransactionId,
            idempotentReplay: true,
          };
        }
      }
    }

    if (loan.status !== LoanStatus.ACTIVE) {
      throw new LoanDomainError(
        `Loan ${loan.reference} is ${loan.status} and cannot accept repayments.`,
        409,
        'LOAN_NOT_ACTIVE'
      );
    }

    const totalOutstandingKobo = loan.principalOutstandingKobo + loan.interestOutstandingKobo;
    if (amountKobo > totalOutstandingKobo) {
      throw new LoanDomainError(
        `Repayment amount exceeds your remaining loan balance of ₦${(totalOutstandingKobo / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}.`,
        422,
        'REPAYMENT_EXCEEDS_BALANCE'
      );
    }

    const wallet = await ledgerStore.findCustomerWallet(userId);
    if (!wallet || wallet.status !== LedgerAccountStatus.ACTIVE) {
      throw new LoanDomainError(
        'Your NGN wallet must be active to make a loan repayment.',
        403,
        'WALLET_INACTIVE'
      );
    }

    const interestPaidKobo = Math.min(amountKobo, loan.interestOutstandingKobo);
    const principalPaidKobo = amountKobo - interestPaidKobo;

    const [loansReceivable, interestIncome] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INTEREST_INCOME_NGN),
    ]);

    const lines: JournalLineInput[] = [
      {
        accountId: wallet.id,
        direction: EntryDirection.DEBIT,
        amountKobo,
        narration: `Loan repayment (${loan.reference})`,
      },
    ];
    if (principalPaidKobo > 0) {
      lines.push({
        accountId: loansReceivable.id,
        direction: EntryDirection.CREDIT,
        amountKobo: principalPaidKobo,
        narration: `Loan principal repayment (${loan.reference})`,
      });
    }
    if (interestPaidKobo > 0) {
      lines.push({
        accountId: interestIncome.id,
        direction: EntryDirection.CREDIT,
        amountKobo: interestPaidKobo,
        narration: `Loan interest income (${loan.reference})`,
      });
    }

    const journal = await ledgerStore.postBalancedJournal({
      transactionType: LedgerTransactionType.LOAN_REPAYMENT,
      amountKobo,
      feeKobo: 0,
      narration: `Loan repayment — ${loan.reference}`,
      initiatedBy: userId,
      idempotencyKey: scopedKey,
      metadata: {
        loanId: loan.id,
        loanReference: loan.reference,
        principalPaidKobo,
        interestPaidKobo,
      },
      lines,
    });

    const repaymentId = CryptoService.generateId('lr', 10);
    const now = new Date().toISOString();

    const newPrincipalPaid = loan.principalPaidKobo + principalPaidKobo;
    const newInterestPaid = loan.interestPaidKobo + interestPaidKobo;
    const newPrincipalOutstanding = loan.principalOutstandingKobo - principalPaidKobo;
    const newInterestOutstanding = loan.interestOutstandingKobo - interestPaidKobo;
    const isFullyRepaid = newPrincipalOutstanding === 0 && newInterestOutstanding === 0;
    const newStatus = isFullyRepaid ? LoanStatus.REPAID : LoanStatus.ACTIVE;

    // Distribute payment across installments in order
    const installments = (loan.installments || []).map((inst) => ({ ...inst }));
    let remainingInterest = interestPaidKobo;
    let remainingPrincipal = principalPaidKobo;

    for (const inst of installments) {
      if (inst.status === LoanInstallmentStatus.PAID) continue;
      const instInterestGap = Math.max(0, inst.interestDueKobo - inst.interestPaidKobo);
      const instPrincipalGap = Math.max(0, inst.principalDueKobo - inst.principalPaidKobo);

      const addInt = Math.min(remainingInterest, instInterestGap);
      const addPrin = Math.min(remainingPrincipal, instPrincipalGap);

      if (addInt > 0 || addPrin > 0) {
        inst.interestPaidKobo += addInt;
        inst.principalPaidKobo += addPrin;
        remainingInterest -= addInt;
        remainingPrincipal -= addPrin;

        if (
          inst.interestPaidKobo >= inst.interestDueKobo &&
          inst.principalPaidKobo >= inst.principalDueKobo
        ) {
          inst.status = LoanInstallmentStatus.PAID;
          inst.paidAt = now;
        } else {
          inst.status = LoanInstallmentStatus.PARTIAL;
        }
      }
      if (remainingInterest === 0 && remainingPrincipal === 0) break;
    }

    const nextOpenInstallment = installments.find((i) => i.status !== LoanInstallmentStatus.PAID);
    const nextDueDate = isFullyRepaid ? null : nextOpenInstallment?.dueDate || null;

    const repaymentEvent: LoanRepaymentEventEntity = {
      id: repaymentId,
      loanId: loan.id,
      userId,
      ledgerTransactionId: journal.transaction.id,
      amountKobo,
      principalPaidKobo,
      interestPaidKobo,
      createdAt: now,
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
            now,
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
            now,
          ]
        );
      });
    } else {
      const mem = this.memLoans.get(loan.id)!;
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
      action: isFullyRepaid ? 'LOAN_FULLY_REPAID' : 'LOAN_REPAYMENT_POSTED',
      actor: userId,
      targetId: loan.id,
      details: {
        reference: loan.reference,
        amountKobo,
        principalPaidKobo,
        interestPaidKobo,
        remainingOutstandingKobo: newPrincipalOutstanding + newInterestOutstanding,
        ledgerTransactionId: journal.transaction.id,
      },
      level: 'INFO',
    });

    const updatedLoan = (await this.findLoanById(loan.id, true))!;
    return {
      loan: updatedLoan,
      repayment: repaymentEvent,
      ledgerTransactionId: journal.transaction.id,
      idempotentReplay: false,
    };
  }

  /**
   * Admin Credit Portfolio & 1:1 General Ledger Reconciliation Report.
   */
  public async getAdminPortfolioReport(filter?: {
    status?: LoanStatus;
    q?: string;
  }): Promise<AdminLoanPortfolioReport> {
    let allLoans: LoanEntity[] = [];

    if (isDatabaseConfigured()) {
      const res = await query<LoanRow>(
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
        const rank = (s: LoanStatus) =>
          s === LoanStatus.PENDING_REVIEW ? 0 : s === LoanStatus.ACTIVE ? 1 : 2;
        if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      for (const l of raw) {
        const user = await userStore.findById(l.userId);
        allLoans.push({
          ...l,
          borrowerName: user ? `${user.firstName} ${user.lastName}`.trim() : undefined,
          borrowerEmail: user ? user.email : undefined,
        });
      }
    }

    const counts = {
      pendingReview: 0,
      active: 0,
      repaid: 0,
      rejected: 0,
      total: allLoans.length,
    };

    let totalDisbursedPrincipalKobo = 0;
    let totalPrincipalOutstandingKobo = 0;
    let totalInterestOutstandingKobo = 0;
    let totalInterestCollectedKobo = 0;
    let totalOriginationFeesKobo = 0;

    for (const loan of allLoans) {
      if (loan.status === LoanStatus.PENDING_REVIEW) counts.pendingReview++;
      else if (loan.status === LoanStatus.ACTIVE) counts.active++;
      else if (loan.status === LoanStatus.REPAID) counts.repaid++;
      else if (loan.status === LoanStatus.REJECTED) counts.rejected++;

      if (loan.status === LoanStatus.ACTIVE || loan.status === LoanStatus.REPAID) {
        totalDisbursedPrincipalKobo += loan.principalKobo;
        totalOriginationFeesKobo += loan.originationFeeKobo;
      }
      if (loan.status === LoanStatus.ACTIVE) {
        totalPrincipalOutstandingKobo += loan.principalOutstandingKobo;
        totalInterestOutstandingKobo += loan.interestOutstandingKobo;
      }
      totalInterestCollectedKobo += loan.interestPaidKobo;
    }

    const [loansReceivableGl, interestIncomeGl] = await Promise.all([
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.LOANS_RECEIVABLE_NGN),
      ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.INTEREST_INCOME_NGN),
    ]);

    const discrepancyKobo = loansReceivableGl.balanceKobo - totalPrincipalOutstandingKobo;

    let filtered = allLoans;
    if (filter?.status) {
      filtered = filtered.filter((l) => l.status === filter.status);
    }
    if (filter?.q && filter.q.trim()) {
      const needle = filter.q.trim().toLowerCase();
      filtered = filtered.filter(
        (l) =>
          l.reference.toLowerCase().includes(needle) ||
          l.productName.toLowerCase().includes(needle) ||
          (l.borrowerName || '').toLowerCase().includes(needle) ||
          (l.borrowerEmail || '').toLowerCase().includes(needle)
      );
    }

    return {
      generatedAt: new Date().toISOString(),
      counts,
      totals: {
        totalDisbursedPrincipalKobo,
        totalPrincipalOutstandingKobo,
        totalInterestOutstandingKobo,
        totalInterestCollectedKobo,
        totalOriginationFeesKobo,
      },
      reconciliation: {
        loansReceivableGlKobo: loansReceivableGl.balanceKobo,
        activeLoansPrincipalSumKobo: totalPrincipalOutstandingKobo,
        discrepancyKobo,
        isReconciled: discrepancyKobo === 0,
        interestIncomeGlKobo: interestIncomeGl.balanceKobo,
      },
      loans: filtered,
    };
  }
}

export const loanStore = new LoanStoreService();
