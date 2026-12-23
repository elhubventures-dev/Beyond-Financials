import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  LOAN_LENDING_DISCLOSURES,
  MAX_DEBT_TO_INCOME_BPS,
  buildLoanIdempotencyKey,
  collectLoanRepaymentHistory,
  computeDebtToIncomeBps,
  filterLoanFacilities,
  getLoanRepaymentProgressPercent,
  getNextInstallmentDueKobo,
  koboToCleanNairaString,
  normalizeLoanMutationOutcome,
  summarizeLoansPortfolio,
  validateLoanApplicationInput,
  validateLoanRepaymentInput,
} from './loansViewModel';
import {
  CustomerLoansOverview,
  LoanEligibilitySummary,
  LoanFacility,
  LoanProductDefinition,
  LoanQuote,
} from '../types/loans';
import { LoanApplicationFlow } from '../components/app/loans/LoanApplicationFlow';
import { LoanFacilityDetailModal } from '../components/app/loans/LoanFacilityDetailModal';
import { LoanRepaymentModal } from '../components/app/loans/LoanRepaymentModal';
import { LoansPortfolioKpiGrid, LoansPortalPage } from '../pages/app/LoansPortalPage';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { AuthProvider } from '../providers/AuthProvider';

const PERSONAL_FLEX: LoanProductDefinition = {
  code: 'PERSONAL_FLEX',
  name: 'Personal Flex Credit',
  targetAudience: 'Verified individual earners',
  description: 'Short-term NGN facility with fixed flat monthly interest.',
  minKycTier: 'TIER_1',
  minPrincipalKobo: 1_000_000,
  maxPrincipalKobo: 25_000_000,
  minTenorMonths: 1,
  maxTenorMonths: 6,
  monthlyRateBps: 350,
  originationFeeBps: 100,
};

const SALARY_ADVANCE: LoanProductDefinition = {
  code: 'SALARY_ADVANCE',
  name: 'Salary & Income Advance',
  targetAudience: 'Salaried employees & contractors',
  description: 'Structured 1–12 month facility with lower flat monthly interest.',
  minKycTier: 'TIER_2',
  minPrincipalKobo: 2_500_000,
  maxPrincipalKobo: 100_000_000,
  minTenorMonths: 1,
  maxTenorMonths: 12,
  monthlyRateBps: 250,
  originationFeeBps: 100,
};

const SME_WORKING_CAPITAL: LoanProductDefinition = {
  code: 'SME_WORKING_CAPITAL',
  name: 'SME Working Capital',
  targetAudience: 'Tier 3 verified business owners',
  description: 'Inventory and working-capital growth facility.',
  minKycTier: 'TIER_3',
  minPrincipalKobo: 10_000_000,
  maxPrincipalKobo: 500_000_000,
  minTenorMonths: 3,
  maxTenorMonths: 18,
  monthlyRateBps: 225,
  originationFeeBps: 150,
};

const ALL_PRODUCTS: LoanProductDefinition[] = [
  PERSONAL_FLEX,
  SALARY_ADVANCE,
  SME_WORKING_CAPITAL,
];

const ELIGIBLE_TIER_2: LoanEligibilitySummary = {
  kycTier: 'TIER_2',
  hasActiveWallet: true,
  walletAccountNumber: '2001000012',
  walletBalanceKobo: 30_000_000,
  savingsBalanceKobo: 12_500_000,
  hasOpenLoan: false,
  eligibleProductCodes: ['PERSONAL_FLEX', 'SALARY_ADVANCE'],
  maxEligiblePrincipalKobo: 100_000_000,
  blockers: [],
};

const SAMPLE_QUOTE: LoanQuote = {
  product: PERSONAL_FLEX,
  principalKobo: 10_000_000, // ₦100,000.00
  tenorMonths: 4,
  monthlyRateBps: 350,
  annualizedRateBps: 4200,
  originationFeeBps: 100,
  originationFeeKobo: 100_000,
  netDisbursedKobo: 9_900_000,
  totalInterestKobo: 1_400_000,
  totalRepayableKobo: 11_400_000,
  monthlyInstallmentKobo: 2_850_000, // ₦28,500.00
  schedulePreview: [
    {
      installmentNumber: 1,
      dueDate: '2026-07-20T00:00:00.000Z',
      principalDueKobo: 2_500_000,
      interestDueKobo: 350_000,
      totalDueKobo: 2_850_000,
    },
  ],
};

const ACTIVE_LOAN: LoanFacility = {
  id: 'loan-active-1',
  reference: 'BF-LN-20260615-001',
  userId: 'user-1',
  walletAccountId: 'acct-1',
  productCode: 'PERSONAL_FLEX',
  productName: 'Personal Flex Credit',
  status: 'ACTIVE',
  currency: 'NGN',
  principalKobo: 10_000_000,
  monthlyRateBps: 350,
  originationFeeBps: 100,
  originationFeeKobo: 100_000,
  netDisbursedKobo: 9_900_000,
  tenorMonths: 4,
  totalInterestKobo: 1_400_000,
  totalRepayableKobo: 11_400_000,
  monthlyInstallmentKobo: 2_850_000,
  principalPaidKobo: 2_500_000,
  interestPaidKobo: 350_000,
  principalOutstandingKobo: 7_500_000,
  interestOutstandingKobo: 1_050_000,
  totalOutstandingKobo: 8_550_000,
  purpose: 'Inventory restocking for Q3 store operations',
  monthlyIncomeKobo: 20_000_000,
  debtToIncomeBps: 1425,
  employmentStatus: 'BUSINESS_OWNER',
  kycTierAtApplication: 'TIER_2',
  savingsBalanceAtApplicationKobo: 12_500_000,
  disbursementTransactionId: 'tx-disb-001',
  reviewedBy: 'admin-1',
  reviewedAt: '2026-06-15T10:00:00.000Z',
  decisionNotes: 'Verified income and savings cushion.',
  disbursedAt: '2026-06-15T10:05:00.000Z',
  repaidAt: null,
  nextDueDate: '2026-07-15T00:00:00.000Z',
  createdAt: '2026-06-14T09:00:00.000Z',
  updatedAt: '2026-06-20T09:00:00.000Z',
  installments: [
    {
      id: 'inst-1',
      loanId: 'loan-active-1',
      installmentNumber: 1,
      dueDate: '2026-06-15T00:00:00.000Z',
      principalDueKobo: 2_500_000,
      interestDueKobo: 350_000,
      totalDueKobo: 2_850_000,
      principalPaidKobo: 2_500_000,
      interestPaidKobo: 350_000,
      status: 'PAID',
      paidAt: '2026-06-15T12:00:00.000Z',
    },
    {
      id: 'inst-2',
      loanId: 'loan-active-1',
      installmentNumber: 2,
      dueDate: '2026-07-15T00:00:00.000Z',
      principalDueKobo: 2_500_000,
      interestDueKobo: 350_000,
      totalDueKobo: 2_850_000,
      principalPaidKobo: 0,
      interestPaidKobo: 0,
      status: 'UPCOMING',
      paidAt: null,
    },
  ],
  repayments: [
    {
      id: 'rep-1',
      loanId: 'loan-active-1',
      userId: 'user-1',
      ledgerTransactionId: 'tx-rep-001',
      amountKobo: 2_850_000,
      principalPaidKobo: 2_500_000,
      interestPaidKobo: 350_000,
      createdAt: '2026-06-15T12:00:00.000Z',
    },
  ],
};

const REPAID_LOAN: LoanFacility = {
  ...ACTIVE_LOAN,
  id: 'loan-repaid-2',
  reference: 'BF-LN-20260301-002',
  status: 'REPAID',
  principalPaidKobo: 10_000_000,
  interestPaidKobo: 1_400_000,
  principalOutstandingKobo: 0,
  interestOutstandingKobo: 0,
  totalOutstandingKobo: 0,
  nextDueDate: null,
  repaidAt: '2026-05-01T14:00:00.000Z',
  createdAt: '2026-03-01T09:00:00.000Z',
  repayments: [
    {
      id: 'rep-2',
      loanId: 'loan-repaid-2',
      userId: 'user-1',
      ledgerTransactionId: 'tx-rep-002',
      amountKobo: 11_400_000,
      principalPaidKobo: 10_000_000,
      interestPaidKobo: 1_400_000,
      createdAt: '2026-05-01T14:00:00.000Z',
    },
  ],
};

test('summarizeLoansPortfolio computes exact integer-kobo aggregates', () => {
  const overview: CustomerLoansOverview = {
    eligibility: { ...ELIGIBLE_TIER_2, hasOpenLoan: true },
    products: ALL_PRODUCTS,
    loans: [ACTIVE_LOAN, REPAID_LOAN],
  };

  const summary = summarizeLoansPortfolio(overview);
  assert.equal(summary.totalOutstandingKobo, 8_550_000);
  assert.equal(summary.totalPrincipalOutstandingKobo, 7_500_000);
  assert.equal(summary.totalInterestOutstandingKobo, 1_050_000);
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.repaidCount, 1);
  assert.equal(summary.pendingCount, 0);
  assert.equal(summary.totalRepaidKobo, 2_850_000 + 11_400_000);
  assert.equal(summary.totalRepaymentsCount, 2);
  assert.equal(summary.activeLoan?.id, ACTIVE_LOAN.id);
});

test('computeDebtToIncomeBps mirrors integer basis-point server cap math', () => {
  // ₦28,500 installment / ₦50,000 income = 57.00% = 5700 bps (within 6000 cap)
  assert.equal(computeDebtToIncomeBps(2_850_000, 5_000_000), 5700);
  // ₦28,500 installment / ₦40,000 income = 71.25% = 7125 bps (exceeds 6000 cap)
  assert.equal(computeDebtToIncomeBps(2_850_000, 4_000_000), 7125);
  assert.equal(computeDebtToIncomeBps(2_850_000, 0), null);
});

test('validateLoanApplicationInput enforces KYC, wallet, open-loan, range, quote, and 60% DTI guards', () => {
  // Valid case
  const valid = validateLoanApplicationInput({
    product: PERSONAL_FLEX,
    principalRaw: '100000',
    tenorMonths: 4,
    monthlyIncomeRaw: '200000',
    employmentStatus: 'EMPLOYED',
    purpose: 'School fees balance',
    eligibility: ELIGIBLE_TIER_2,
    quote: SAMPLE_QUOTE,
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.principalKobo, 10_000_000);
  assert.equal(valid.monthlyIncomeKobo, 20_000_000);
  assert.ok(valid.debtToIncomeBps !== null && valid.debtToIncomeBps <= MAX_DEBT_TO_INCOME_BPS);

  // Blocked by open loan
  const openLoanErr = validateLoanApplicationInput({
    product: PERSONAL_FLEX,
    principalRaw: '100000',
    tenorMonths: 4,
    monthlyIncomeRaw: '200000',
    employmentStatus: 'EMPLOYED',
    purpose: 'School fees balance',
    eligibility: { ...ELIGIBLE_TIER_2, hasOpenLoan: true },
    quote: SAMPLE_QUOTE,
  });
  assert.equal(openLoanErr.isValid, false);
  assert.equal(openLoanErr.errorCode, 'OPEN_LOAN_EXISTS');

  // Blocked by KYC tier (SME requires TIER_3)
  const kycErr = validateLoanApplicationInput({
    product: SME_WORKING_CAPITAL,
    principalRaw: '200000',
    tenorMonths: 6,
    monthlyIncomeRaw: '500000',
    employmentStatus: 'BUSINESS_OWNER',
    purpose: 'Warehouse expansion',
    eligibility: ELIGIBLE_TIER_2,
    quote: SAMPLE_QUOTE,
  });
  assert.equal(kycErr.isValid, false);
  assert.equal(kycErr.errorCode, 'KYC_TIER_INSUFFICIENT');

  // Blocked by 60% DTI cap
  const dtiErr = validateLoanApplicationInput({
    product: PERSONAL_FLEX,
    principalRaw: '100000',
    tenorMonths: 4,
    monthlyIncomeRaw: '40000', // ₦28,500 / ₦40,000 = 71.25% > 60%
    employmentStatus: 'EMPLOYED',
    purpose: 'Medical bill payment',
    eligibility: ELIGIBLE_TIER_2,
    quote: SAMPLE_QUOTE,
  });
  assert.equal(dtiErr.isValid, false);
  assert.equal(dtiErr.errorCode, 'AFFORDABILITY_CAP_EXCEEDED');

  // Blocked by short purpose
  const purposeErr = validateLoanApplicationInput({
    product: PERSONAL_FLEX,
    principalRaw: '100000',
    tenorMonths: 4,
    monthlyIncomeRaw: '200000',
    employmentStatus: 'EMPLOYED',
    purpose: 'Hi',
    eligibility: ELIGIBLE_TIER_2,
    quote: SAMPLE_QUOTE,
  });
  assert.equal(purposeErr.isValid, false);
  assert.equal(purposeErr.errorCode, 'INVALID_PURPOSE');
});

test('validateLoanRepaymentInput applies interest-first allocation and guards overpayment & wallet balance', () => {
  // Partial repayment (₦20,000 -> ₦10,500 interest first, ₦9,500 principal)
  const partial = validateLoanRepaymentInput({
    loan: ACTIVE_LOAN,
    rawAmountNgn: '20000',
    hasActiveWallet: true,
    walletBalanceKobo: 30_000_000,
  });
  assert.equal(partial.isValid, true);
  assert.equal(partial.amountKobo, 2_000_000);
  assert.equal(partial.previewInterestPaidKobo, 1_050_000);
  assert.equal(partial.previewPrincipalPaidKobo, 950_000);
  assert.equal(partial.projectedLoanRemainingKobo, 6_550_000);
  assert.equal(partial.willSettleInFull, false);

  // Full payoff detection
  const full = validateLoanRepaymentInput({
    loan: ACTIVE_LOAN,
    rawAmountNgn: '85500',
    hasActiveWallet: true,
    walletBalanceKobo: 30_000_000,
  });
  assert.equal(full.isValid, true);
  assert.equal(full.willSettleInFull, true);
  assert.equal(full.projectedLoanRemainingKobo, 0);

  // Overpayment guard
  const overpay = validateLoanRepaymentInput({
    loan: ACTIVE_LOAN,
    rawAmountNgn: '90000',
    hasActiveWallet: true,
    walletBalanceKobo: 30_000_000,
  });
  assert.equal(overpay.isValid, false);
  assert.equal(overpay.errorCode, 'REPAYMENT_EXCEEDS_BALANCE');

  // Insufficient wallet balance guard
  const lowWallet = validateLoanRepaymentInput({
    loan: ACTIVE_LOAN,
    rawAmountNgn: '28500',
    hasActiveWallet: true,
    walletBalanceKobo: 1_000_000,
  });
  assert.equal(lowWallet.isValid, false);
  assert.equal(lowWallet.errorCode, 'INSUFFICIENT_WALLET_BALANCE');
});

test('installment helper, progress, clean kobo formatting, filtering, and history sorting work accurately', () => {
  assert.equal(getNextInstallmentDueKobo(ACTIVE_LOAN), 2_850_000);
  assert.equal(getNextInstallmentDueKobo(REPAID_LOAN), 0);
  assert.equal(getLoanRepaymentProgressPercent(ACTIVE_LOAN), 25);
  assert.equal(getLoanRepaymentProgressPercent(REPAID_LOAN), 100);
  assert.equal(koboToCleanNairaString(2_850_000), '28500');
  assert.equal(koboToCleanNairaString(2_850_050), '28500.50');

  const activeOnly = filterLoanFacilities([ACTIVE_LOAN, REPAID_LOAN], 'ACTIVE', '');
  assert.equal(activeOnly.length, 1);
  assert.equal(activeOnly[0].id, ACTIVE_LOAN.id);

  const byRef = filterLoanFacilities([ACTIVE_LOAN, REPAID_LOAN], 'ALL', '20260301');
  assert.equal(byRef.length, 1);
  assert.equal(byRef[0].id, REPAID_LOAN.id);

  const history = collectLoanRepaymentHistory([REPAID_LOAN, ACTIVE_LOAN]);
  assert.equal(history.length, 2);
  assert.equal(history[0].id, 'rep-1'); // newest first (June > May)
  assert.equal(history[1].id, 'rep-2');
});

test('normalizeLoanMutationOutcome never maps network ambiguity to SUCCESS and idempotency keys are unique', () => {
  assert.equal(normalizeLoanMutationOutcome({ networkError: true }), 'UNCERTAIN');
  assert.equal(
    normalizeLoanMutationOutcome({ networkError: true, httpOk: true, payloadSuccess: true }),
    'UNCERTAIN'
  );
  assert.equal(
    normalizeLoanMutationOutcome({ httpOk: true, payloadSuccess: true }),
    'SUCCESS'
  );
  assert.equal(
    normalizeLoanMutationOutcome({ httpOk: false, payloadSuccess: false }),
    'FAILED'
  );

  const k1 = buildLoanIdempotencyKey('loan_apply');
  const k2 = buildLoanIdempotencyKey('loan_apply');
  assert.ok(k1.startsWith('loan_apply_'));
  assert.notEqual(k1, k2);
});

test('LOAN_LENDING_DISCLOSURES honestly disclose unsupported automated capabilities', () => {
  assert.match(LOAN_LENDING_DISCLOSURES.underwritingNotice, /not automatic or guaranteed/i);
  assert.match(LOAN_LENDING_DISCLOSURES.repaymentPolicyNotice, /direct-debit/i);
  assert.match(LOAN_LENDING_DISCLOSURES.cancellationPolicyNotice, /cannot be self-cancelled/i);
  assert.match(LOAN_LENDING_DISCLOSURES.eligibilityNotice, /credit bureau scoring is not active/i);
});

test('Phase 6 Credit & Loans components render cleanly on SSR without throwing', () => {
  const overview: CustomerLoansOverview = {
    eligibility: ELIGIBLE_TIER_2,
    products: ALL_PRODUCTS,
    loans: [ACTIVE_LOAN, REPAID_LOAN],
  };
  const summary = summarizeLoansPortfolio(overview);

  const kpiHtml = renderToStaticMarkup(
    React.createElement(LoansPortfolioKpiGrid, { summary })
  );
  assert.match(kpiHtml, /Outstanding Balance/);
  assert.match(kpiHtml, /Max Eligible Principal/);
  assert.match(kpiHtml, /Available NGN Wallet/);
  assert.match(kpiHtml, /Savings Cushion/);

  const applyHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(LoanApplicationFlow, {
        eligibility: ELIGIBLE_TIER_2,
        products: ALL_PRODUCTS,
        onApplicationSubmitted: () => {},
        onInspectLoan: () => {},
        onRefreshPortfolio: () => {},
      })
    )
  );
  assert.match(applyHtml, /Apply for a Credit Facility/);
  assert.match(applyHtml, /Personal Flex Credit/);
  assert.match(applyHtml, /Salary &amp; Income Advance/);
  assert.match(applyHtml, /SME Working Capital/);

  const detailHtml = renderToStaticMarkup(
    React.createElement(LoanFacilityDetailModal, {
      loan: ACTIVE_LOAN,
      isOpen: true,
      onClose: () => {},
      onStartRepayment: () => {},
    })
  );
  assert.match(detailHtml, /BF-LN-20260615-001/);
  assert.match(detailHtml, /Repayment Schedule/);

  const repayHtml = renderToStaticMarkup(
    React.createElement(LoanRepaymentModal, {
      loan: ACTIVE_LOAN,
      isOpen: true,
      hasActiveWallet: true,
      walletBalanceKobo: 30_000_000,
      walletAccountNumber: '2001000012',
      onClose: () => {},
      onRepaymentPosted: () => {},
      onRefreshPortfolio: () => {},
    })
  );
  assert.match(repayHtml, /Repay BF-LN-20260615-001/);
  assert.match(repayHtml, /Next Installment/);
  assert.match(repayHtml, /Full Payoff/);

  const pageHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(
          AuthProvider,
          null,
          React.createElement(LoansPortalPage)
        )
      )
    )
  );
  assert.ok(pageHtml.length > 0);
  assert.match(pageHtml, /Beyond Financials/);
});
