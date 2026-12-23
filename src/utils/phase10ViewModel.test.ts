import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RouterProvider } from '../router/Router';
import {
  DEFAULT_WALLET_STATEMENT_FILTERS,
  computeFilteredActivitySummary,
  filterWalletStatementEntries,
  getAvailableTransactionTypes,
  getRecentStatementMonths,
  summarizeLoanStatement,
} from './statementsViewModel';
import {
  buildKycVerificationMatrix,
  computeKycProgress,
  getKycStatusExplanation,
  validateKycUploadFile,
  validateTier1ProfileInput,
} from './kycViewModel';
import {
  buildProfileDraftFromUser,
  buildSecurityRecommendations,
  computeProfileCompletion,
  diffProfileDraft,
  evaluatePasswordStrength,
  filterSecurityEvents,
  formatUserAgentSummary,
  validateProfileDraft,
} from './profileSecurityViewModel';
import { WalletStatementKpiGrid } from '../components/app/statements/WalletStatementSection';
import { KycOverviewKpiGrid } from '../components/app/kyc/KycTierProgressSection';
import { KycSubmittedVsVerifiedCard } from '../components/app/kyc/KycSubmittedVsVerifiedCard';
import { ProfileOverviewSidebar } from '../components/app/profile/ProfileOverviewSidebar';
import { SecurityCenterKpiGrid } from '../components/app/security/SecurityPostureOverview';
import { SecurityActivityLogCard } from '../components/app/security/SecurityActivityLogCard';
import {
  LoanStatementDocument,
  MonthlyWalletStatement,
  WalletStatementLine,
} from '../types/notificationsStatements';
import { KycDossier } from '../types/kyc';
import { Permission, SecurityEvent, UserProfile, UserRole, UserStatus } from '../types/auth';

const SAMPLE_ENTRIES: WalletStatementLine[] = [
  {
    entryId: 'e-1',
    transactionId: 'tx-1',
    postedAt: '2026-06-05T10:00:00.000Z',
    reference: 'BF-DEP-1001',
    transactionType: 'DEPOSIT',
    status: 'POSTED',
    direction: 'CREDIT',
    debitKobo: 0,
    creditKobo: 25_000_000,
    feeKobo: 0,
    balanceAfterKobo: 25_000_000,
    narration: 'Salary settlement credit',
    counterpartyLabel: 'Acme Payroll',
  },
  {
    entryId: 'e-2',
    transactionId: 'tx-2',
    postedAt: '2026-06-07T14:30:00.000Z',
    reference: 'BF-TRF-2002',
    transactionType: 'P2P_TRANSFER',
    status: 'POSTED',
    direction: 'DEBIT',
    debitKobo: 5_000_000,
    creditKobo: 0,
    feeKobo: 5_000,
    balanceAfterKobo: 19_995_000,
    narration: 'Rent contribution transfer',
    counterpartyLabel: 'Ada Obi',
  },
  {
    entryId: 'e-3',
    transactionId: 'tx-3',
    postedAt: '2026-06-12T08:15:00.000Z',
    reference: 'BF-BILL-3003',
    transactionType: 'BILL_PAYMENT',
    status: 'POSTED',
    direction: 'DEBIT',
    debitKobo: 1_500_000,
    creditKobo: 0,
    feeKobo: 10_000,
    balanceAfterKobo: 18_485_000,
    narration: 'EKEDC prepaid electricity token',
    counterpartyLabel: 'EKEDC',
  },
];

const SAMPLE_STATEMENT: MonthlyWalletStatement = {
  statementId: 'STMT-202606-01',
  month: '2026-06',
  periodLabel: 'June 2026',
  periodStart: '2026-06-01T00:00:00.000Z',
  periodEnd: '2026-06-30T23:59:59.999Z',
  generatedAt: '2026-06-30T12:00:00.000Z',
  currency: 'NGN',
  accountHolderName: 'Chidi Okafor',
  accountHolderEmail: 'chidi@example.com',
  accountNumber: '0123456789',
  accountStatus: 'ACTIVE',
  kycTier: 'TIER_2',
  openingBalanceKobo: 0,
  totalCreditsKobo: 25_000_000,
  totalDebitsKobo: 6_500_000,
  totalFeesKobo: 15_000,
  netChangeKobo: 18_485_000,
  closingBalanceKobo: 18_485_000,
  entryCount: 3,
  isReconciled: true,
  verificationHash: 'a'.repeat(64),
  entries: SAMPLE_ENTRIES,
};

const SAMPLE_KYC_DOSSIER: KycDossier = {
  profile: {
    userId: 'usr-1',
    currentTier: 'TIER_1',
    targetTier: 'TIER_2',
    status: 'PENDING_REVIEW',
    limits: {
      tier: 'TIER_1',
      label: 'Tier 1 Basic',
      singleTransactionLimitNgn: 50_000,
      dailyTransactionLimitNgn: 50_000,
      maxWalletBalanceNgn: 300_000,
      requirements: ['Personal profile'],
    },
    nextTierLimits: {
      tier: 'TIER_2',
      label: 'Tier 2 Verified',
      singleTransactionLimitNgn: 200_000,
      dailyTransactionLimitNgn: 500_000,
      maxWalletBalanceNgn: 500_000,
      requirements: ['BVN or NIN', 'Government ID', 'Portrait Selfie'],
    },
    dateOfBirth: '1992-04-15',
    gender: 'MALE',
    nationality: 'NG',
    residentialAddress: '14 Adeola Odeku Street',
    city: 'Lagos',
    state: 'Lagos',
    postalCode: '106104',
    occupation: 'Product Engineer',
    sourceOfFunds: 'Salary',
    bvnSubmitted: true,
    bvnMasked: '222•••••890',
    bvnVerifiedAt: null,
    ninSubmitted: true,
    ninMasked: '101•••••444',
    ninVerifiedAt: '2026-06-01T10:00:00.000Z',
    selfieVerifiedAt: null,
    addressVerifiedAt: null,
    rejectionReason: null,
    reviewedAt: null,
    submittedAt: '2026-06-10T09:00:00.000Z',
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-06-10T09:00:00.000Z',
  },
  verifications: [
    {
      id: 'ver-1',
      userId: 'usr-1',
      verificationType: 'BVN',
      provider: 'manual_compliance',
      providerReference: null,
      status: 'MANUAL_REVIEW',
      matchScore: null,
      maskedIdentifier: '222•••••890',
      failureReason: null,
      metadata: {},
      createdAt: '2026-06-10T08:50:00.000Z',
      updatedAt: '2026-06-10T08:50:00.000Z',
    },
    {
      id: 'ver-2',
      userId: 'usr-1',
      verificationType: 'NIN',
      provider: 'nimc_partner',
      providerReference: 'REF-991',
      status: 'VERIFIED',
      matchScore: 98,
      maskedIdentifier: '101•••••444',
      failureReason: null,
      metadata: {},
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
  ],
  documents: [
    {
      id: 'doc-1',
      userId: 'usr-1',
      documentType: 'PASSPORT',
      fileName: 'passport.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 245_000,
      sha256Checksum: 'b'.repeat(64),
      status: 'PENDING',
      rejectionReason: null,
      reviewedBy: null,
      reviewedAt: null,
      uploadedAt: '2026-06-10T08:52:00.000Z',
    },
    {
      id: 'doc-2',
      userId: 'usr-1',
      documentType: 'SELFIE',
      fileName: 'selfie.jpg',
      mimeType: 'image/jpeg',
      fileSizeBytes: 120_000,
      sha256Checksum: 'c'.repeat(64),
      status: 'REJECTED',
      rejectionReason: 'Photo was backlit; please upload a clearer front-facing portrait.',
      reviewedBy: 'comp-1',
      reviewedAt: '2026-06-11T09:00:00.000Z',
      uploadedAt: '2026-06-10T08:53:00.000Z',
    },
  ],
  checklist: {
    tier1ProfileComplete: true,
    identityNumberSubmitted: true,
    govIdUploaded: true,
    selfieUploaded: true,
    addressDocUploaded: false,
    canSubmitTier2: true,
    canSubmitTier3: false,
  },
};

const SAMPLE_USER: UserProfile = {
  id: 'usr-1234567890',
  firstName: 'Chidi',
  lastName: 'Okafor',
  email: 'chidi@example.com',
  phone: '+2348012345678',
  country: 'NG',
  countryCode: '+234',
  timezone: 'Africa/Lagos',
  locale: 'en',
  status: UserStatus.ACTIVE,
  roles: [UserRole.CUSTOMER],
  permissions: [Permission.USER_READ_OWN, Permission.USER_UPDATE_OWN],
  emailVerified: false,
  phoneVerified: false,
  lastLoginAt: '2026-06-15T10:30:00.000Z',
  createdAt: '2026-01-10T08:00:00.000Z',
};

test('statementsViewModel filters wallet entries accurately and computes non-fabricated subtotals', () => {
  const months = getRecentStatementMonths(4, new Date('2026-06-15T00:00:00Z'));
  assert.deepEqual(
    months.map((m) => m.value),
    ['2026-06', '2026-05', '2026-04', '2026-03']
  );

  assert.deepEqual(getAvailableTransactionTypes(SAMPLE_ENTRIES), [
    'BILL_PAYMENT',
    'DEPOSIT',
    'P2P_TRANSFER',
  ]);

  const debitsOnly = filterWalletStatementEntries(SAMPLE_ENTRIES, {
    ...DEFAULT_WALLET_STATEMENT_FILTERS,
    direction: 'DEBIT',
  });
  assert.equal(debitsOnly.length, 2);

  const searchMatches = filterWalletStatementEntries(SAMPLE_ENTRIES, {
    ...DEFAULT_WALLET_STATEMENT_FILTERS,
    search: 'ekedc',
  });
  assert.equal(searchMatches.length, 1);
  assert.equal(searchMatches[0].reference, 'BF-BILL-3003');

  const summary = computeFilteredActivitySummary(debitsOnly);
  assert.equal(summary.count, 2);
  assert.equal(summary.creditsKobo, 0);
  assert.equal(summary.debitsKobo, 6_500_000);
  assert.equal(summary.feesKobo, 15_000);
  assert.equal(summary.netFlowKobo, -6_500_000);
});

test('statementsViewModel summarizes loan amortization progress accurately', () => {
  const loanDoc: LoanStatementDocument = {
    statementId: 'LN-STMT-1',
    generatedAt: '2026-06-15T00:00:00.000Z',
    currency: 'NGN',
    borrowerName: 'Chidi Okafor',
    borrowerEmail: 'chidi@example.com',
    loan: {
      id: 'ln-1',
      reference: 'BF-LN-100',
      productCode: 'PERSONAL',
      productName: 'Personal Credit',
      status: 'ACTIVE',
      principalKobo: 10_000_000,
      monthlyRateBps: 250,
      originationFeeBps: 100,
      originationFeeKobo: 100_000,
      netDisbursedKobo: 9_900_000,
      tenorMonths: 2,
      totalInterestKobo: 500_000,
      totalRepayableKobo: 10_500_000,
      monthlyInstallmentKobo: 5_250_000,
      principalPaidKobo: 5_000_000,
      interestPaidKobo: 250_000,
      principalOutstandingKobo: 5_000_000,
      interestOutstandingKobo: 250_000,
      purpose: 'Equipment',
      disbursedAt: '2026-05-01T00:00:00.000Z',
      repaidAt: null,
      nextDueDate: '2026-07-01T00:00:00.000Z',
      createdAt: '2026-04-28T00:00:00.000Z',
      installments: [
        {
          id: 'i-1',
          installmentNumber: 1,
          dueDate: '2026-06-01T00:00:00.000Z',
          principalDueKobo: 5_000_000,
          interestDueKobo: 250_000,
          totalDueKobo: 5_250_000,
          principalPaidKobo: 5_000_000,
          interestPaidKobo: 250_000,
          status: 'PAID',
          paidAt: '2026-06-01T09:00:00.000Z',
        },
        {
          id: 'i-2',
          installmentNumber: 2,
          dueDate: '2026-07-01T00:00:00.000Z',
          principalDueKobo: 5_000_000,
          interestDueKobo: 250_000,
          totalDueKobo: 5_250_000,
          principalPaidKobo: 0,
          interestPaidKobo: 0,
          status: 'PENDING',
          paidAt: null,
        },
      ],
      repayments: [
        {
          id: 'r-1',
          ledgerTransactionId: 'tx-rep-1',
          amountKobo: 5_250_000,
          principalPaidKobo: 5_000_000,
          interestPaidKobo: 250_000,
          createdAt: '2026-06-01T09:00:00.000Z',
        },
      ],
    },
    totalPaidKobo: 5_250_000,
    totalRemainingKobo: 5_250_000,
    verificationHash: 'd'.repeat(64),
  };

  const summary = summarizeLoanStatement(loanDoc);
  assert.equal(summary.repaymentProgressPercent, 50);
  assert.equal(summary.paidInstallments, 1);
  assert.equal(summary.upcomingInstallments, 1);
  assert.equal(summary.nextUnpaidDueDate, '2026-07-01T00:00:00.000Z');
  assert.equal(summary.nextUnpaidAmountKobo, 5_250_000);
});

test('kycViewModel strictly distinguishes customer-submitted data from independently verified identity data', () => {
  const matrix = buildKycVerificationMatrix(SAMPLE_KYC_DOSSIER);
  const byKey = Object.fromEntries(matrix.map((m) => [m.key, m]));

  // BVN was submitted (MANUAL_REVIEW, bvnVerifiedAt = null) -> NOT independently verified!
  assert.equal(byKey.BVN.state, 'SUBMITTED_PENDING');
  assert.match(byKey.BVN.submittedSummary, /222•••••890/);
  assert.match(byKey.BVN.verificationSummary, /not yet independently verified/i);

  // NIN has ninVerifiedAt + VERIFIED check -> independently verified
  assert.equal(byKey.NIN.state, 'INDEPENDENTLY_VERIFIED');
  assert.match(byKey.NIN.verificationSummary, /Independently verified/i);

  // Gov ID is uploaded & PENDING -> submitted pending compliance
  assert.equal(byKey.GOV_ID.state, 'SUBMITTED_PENDING');

  // Selfie was REJECTED -> surfaces rejection reason
  assert.equal(byKey.SELFIE.state, 'FAILED_OR_REJECTED');
  assert.match(byKey.SELFIE.detailNote || '', /backlit/i);

  // Proof of Address not uploaded yet
  assert.equal(byKey.PROOF_OF_ADDRESS.state, 'NOT_SUBMITTED');

  const progress = computeKycProgress(SAMPLE_KYC_DOSSIER);
  assert.equal(progress.completedChecklistCount, 4);
  assert.equal(progress.totalChecklistCount, 5);
  assert.equal(progress.progressPercent, 80);

  const explanation = getKycStatusExplanation(SAMPLE_KYC_DOSSIER.profile);
  assert.equal(explanation.tone, 'warning');
  assert.match(explanation.detail, /Submission alone does not raise limits/i);
});

test('kycViewModel validates Tier 1 age/fields and upload file restrictions', () => {
  const errors = validateTier1ProfileInput(
    {
      dateOfBirth: '2012-01-01',
      gender: 'FEMALE',
      nationality: 'NGA',
      residentialAddress: '12',
      city: 'L',
      state: 'Lagos',
      postalCode: '',
      occupation: 'A',
      sourceOfFunds: '',
    },
    new Date('2026-06-15T00:00:00Z')
  );
  assert.ok(errors.dateOfBirth);
  assert.ok(errors.nationality);
  assert.ok(errors.residentialAddress);
  assert.ok(errors.city);
  assert.ok(errors.occupation);
  assert.ok(errors.sourceOfFunds);

  assert.equal(
    validateKycUploadFile({ name: 'selfie.pdf', type: 'application/pdf', size: 1024 }, 'SELFIE'),
    'Portrait selfies must be JPEG, PNG, or WEBP images.'
  );
  assert.equal(
    validateKycUploadFile(
      { name: 'huge.pdf', type: 'application/pdf', size: 4 * 1024 * 1024 },
      'GOV_ID'
    ),
    'File exceeds the 3 MB maximum size limit.'
  );
  assert.equal(
    validateKycUploadFile({ name: 'id.png', type: 'image/png', size: 500_000 }, 'GOV_ID'),
    null
  );
});

test('profileSecurityViewModel computes honest completion, diffs editable fields only, and evaluates security posture', () => {
  const completionWithoutKyc = computeProfileCompletion(SAMPLE_USER);
  assert.equal(completionWithoutKyc.completedCount, 3);
  assert.equal(completionWithoutKyc.totalCount, 4);
  assert.equal(completionWithoutKyc.percent, 75);

  const completionWithKyc = computeProfileCompletion(SAMPLE_USER, SAMPLE_KYC_DOSSIER);
  assert.equal(completionWithKyc.completedCount, 4);
  assert.equal(completionWithKyc.totalCount, 5);
  assert.equal(completionWithKyc.percent, 80);

  const draft = buildProfileDraftFromUser(SAMPLE_USER);
  assert.equal(diffProfileDraft(SAMPLE_USER, draft).length, 0);

  const updatedDraft = { ...draft, firstName: 'Chinedu', locale: 'en-NG' };
  const changes = diffProfileDraft(SAMPLE_USER, updatedDraft);
  assert.equal(changes.length, 2);
  assert.equal(changes[0].before, 'Chidi');
  assert.equal(changes[0].after, 'Chinedu');

  const invalid = validateProfileDraft({
    firstName: 'A',
    lastName: 'O',
    phone: 'abc',
    country: 'NGA',
    timezone: 'bad tz!',
    locale: 'invalid',
  });
  assert.ok(invalid.firstName);
  assert.ok(invalid.lastName);
  assert.ok(invalid.phone);
  assert.ok(invalid.country);
  assert.ok(invalid.timezone);
  assert.ok(invalid.locale);

  const strong = evaluatePasswordStrength('Secure#2026');
  assert.equal(strong.isStrong, true);
  assert.equal(strong.score, 4);

  const weak = evaluatePasswordStrength('abc');
  assert.equal(weak.isStrong, false);

  assert.equal(
    formatUserAgentSummary(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
    ),
    'Google Chrome on macOS'
  );
  assert.match(formatUserAgentSummary(undefined), /User agent unavailable/);

  const events: SecurityEvent[] = [
    { id: '1', eventType: 'LOGIN_SUCCESS', createdAt: '2026-06-15T10:00:00Z' },
    { id: '2', eventType: 'WEBAUTHN_CREDENTIAL_REGISTERED', createdAt: '2026-06-14T10:00:00Z' },
    { id: '3', eventType: 'PASSWORD_CHANGED', createdAt: '2026-06-13T10:00:00Z' },
  ];
  assert.equal(filterSecurityEvents(events, 'PASSKEYS').length, 1);
  assert.equal(filterSecurityEvents(events, 'SIGN_IN').length, 1);
  assert.equal(filterSecurityEvents(events, 'CREDENTIALS_SESSIONS').length, 1);

  const recs = buildSecurityRecommendations({
    emailVerified: false,
    passkeyCount: 0,
    activeSessionsCount: 3,
  });
  assert.equal(recs.filter((r) => r.status === 'action_needed').length, 3);
});

test('Phase 10 KPI grids and key components render cleanly via SSR with standardized tokens and honest copy', () => {
  const walletStmtKpiHtml = renderToStaticMarkup(
    React.createElement(WalletStatementKpiGrid, { statement: SAMPLE_STATEMENT })
  );
  assert.match(walletStmtKpiHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(walletStmtKpiHtml, /bg-\[#001B40\]/);
  assert.match(walletStmtKpiHtml, /Closing Balance/);
  assert.match(walletStmtKpiHtml, /Reconciled/);

  const kycKpiHtml = renderToStaticMarkup(
    React.createElement(KycOverviewKpiGrid, { dossier: SAMPLE_KYC_DOSSIER })
  );
  assert.match(kycKpiHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(kycKpiHtml, /Tier 1/);
  assert.match(kycKpiHtml, /Pending Review/);

  const matrixHtml = renderToStaticMarkup(
    React.createElement(KycSubmittedVsVerifiedCard, { dossier: SAMPLE_KYC_DOSSIER })
  );
  assert.match(matrixHtml, /Customer-Submitted vs\. Independently Verified Status/);
  assert.match(matrixHtml, /not yet independently verified/i);
  assert.match(matrixHtml, /backlit/i);

  const profileSidebarHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(ProfileOverviewSidebar, {
        user: SAMPLE_USER,
        kycDossier: SAMPLE_KYC_DOSSIER,
        isLoadingKyc: false,
      })
    )
  );
  assert.match(profileSidebarHtml, /Profile Completion/);
  assert.match(profileSidebarHtml, /Open Identity &amp; KYC/);
  assert.doesNotMatch(
    profileSidebarHtml,
    /Government identity documents will be requested only when financial services are ready/
  );

  const securityKpiHtml = renderToStaticMarkup(
    React.createElement(SecurityCenterKpiGrid, {
      emailVerified: false,
      email: SAMPLE_USER.email,
      passkeyCount: 1,
      activeSessionsCount: 2,
      isLoadingSessions: false,
      recentEventsCount: 5,
      isLoadingEvents: false,
    })
  );
  assert.match(securityKpiHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(securityKpiHtml, /WebAuthn Active/);
  assert.match(securityKpiHtml, /Multi-Session/);

  const logHtml = renderToStaticMarkup(
    React.createElement(SecurityActivityLogCard, {
      events: [
        {
          id: 'ev-1',
          eventType: 'WEBAUTHN_LOGIN_SUCCESS',
          ipAddress: '102.89.1.10',
          createdAt: '2026-06-15T10:00:00Z',
        },
      ],
      isLoading: false,
      error: null,
      onRefresh: () => {},
    })
  );
  assert.match(logHtml, /Biometric passkey sign-in succeeded/);
  assert.match(logHtml, /geographic location mapping and device risk scoring are not enabled/i);
});
