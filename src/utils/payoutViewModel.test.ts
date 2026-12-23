import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildPayoutIdempotencyKey,
  filterPayoutHistory,
  getPayoutStatusMeta,
  maskNubanAccountNumber,
  normalizePayoutSubmissionOutcome,
  summarizePayoutQueue,
  validateExternalPayoutAmount,
  validateExternalPayoutDestination,
} from './payoutViewModel';
import { ExternalPayoutFlow } from '../components/app/payouts/ExternalPayoutFlow';
import { PayoutDetailModal } from '../components/app/payouts/PayoutDetailModal';
import { WalletOverview } from '../types/ledger';
import { PaymentRailStatus, PayoutRequest } from '../types/savingsPayments';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';

const SUPPORTED_BANKS = [
  { code: '058', name: 'Guaranty Trust Bank (GTBank)' },
  { code: '044', name: 'Access Bank' },
];

const SAMPLE_RAIL_STATUS: PaymentRailStatus = {
  provider: 'disabled',
  webhookConfigured: false,
  externalFundingEnabled: false,
  externalPayoutFeeKobo: 2500, // ₦25.00
  supportedBanks: SUPPORTED_BANKS,
  notice: 'Treasury-managed pre-launch queue.',
};

const SAMPLE_OVERVIEW: WalletOverview = {
  eligibleForWallet: true,
  kycTier: 'TIER_2',
  kycLimits: {
    tier: 'TIER_2',
    label: 'Tier 2 — Standard Verified',
    singleTransactionLimitNgn: 200000,
    dailyTransactionLimitNgn: 500000,
    maxWalletBalanceNgn: 1000000,
    requirements: ['BVN verified'],
  },
  wallet: {
    id: 'acct-1',
    accountNumber: '9000112233',
    code: null,
    userId: 'u-1',
    accountType: 'LIABILITY',
    normalBalance: 'CREDIT',
    currency: 'NGN',
    status: 'ACTIVE',
    balanceKobo: 25000000, // ₦250,000.00
    holdKobo: 0,
    isSystem: false,
    label: 'Customer NGN Wallet',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  availableBalanceKobo: 25000000,
  dailyOutgoingUsedKobo: 5000000,
  dailyOutgoingRemainingKobo: 45000000,
  recentEntries: [],
  beneficiaries: [],
};

const PENDING_PAYOUT: PayoutRequest = {
  id: 'po-1',
  reference: 'BF-OUT-20260115-ABCD1234',
  userId: 'u-1',
  walletAccountId: 'acct-1',
  walletAccountNumber: '9000112233',
  bankCode: '058',
  bankName: 'Guaranty Trust Bank (GTBank)',
  destinationAccountNumber: '0123456789',
  destinationAccountName: 'Adaeze Okafor',
  currency: 'NGN',
  amountKobo: 1500000, // ₦15,000.00
  feeKobo: 2500, // ₦25.00
  narration: 'Supplier invoice settlement',
  status: 'PENDING_REVIEW',
  holdTransactionId: 'tx-hold-1',
  settlementTransactionId: null,
  externalReference: null,
  reviewedBy: null,
  reviewedAt: null,
  rejectionReason: null,
  createdAt: '2026-01-15T10:00:00.000Z',
  updatedAt: '2026-01-15T10:00:00.000Z',
};

const SETTLED_PAYOUT: PayoutRequest = {
  ...PENDING_PAYOUT,
  id: 'po-2',
  reference: 'BF-OUT-20260114-EFGH5678',
  status: 'SETTLED',
  settlementTransactionId: 'tx-settle-2',
  externalReference: 'NIP-20260114-998877',
  reviewedBy: 'treasury@beyondfinancials.ng',
  reviewedAt: '2026-01-14T15:30:00.000Z',
};

const REJECTED_PAYOUT: PayoutRequest = {
  ...PENDING_PAYOUT,
  id: 'po-3',
  reference: 'BF-OUT-20260113-IJKL9012',
  status: 'REJECTED',
  settlementTransactionId: 'tx-refund-3',
  rejectionReason: 'Destination account name mismatch with bank beneficiary record.',
  reviewedBy: 'treasury@beyondfinancials.ng',
  reviewedAt: '2026-01-13T12:15:00.000Z',
};

test('validateExternalPayoutDestination enforces supported bank directory, 10-digit NUBAN, and min name length', () => {
  const unavailableDir = validateExternalPayoutDestination({
    bankCode: '058',
    supportedBanks: [],
    accountNumber: '0123456789',
    accountName: 'Adaeze Okafor',
  });
  assert.equal(unavailableDir.isValid, false);
  assert.ok(unavailableDir.bankError?.includes('unavailable'));

  const unsupportedBank = validateExternalPayoutDestination({
    bankCode: '999',
    supportedBanks: SUPPORTED_BANKS,
    accountNumber: '0123456789',
    accountName: 'Adaeze Okafor',
  });
  assert.equal(unsupportedBank.isValid, false);
  assert.ok(unsupportedBank.bankError);

  const shortNuban = validateExternalPayoutDestination({
    bankCode: '058',
    supportedBanks: SUPPORTED_BANKS,
    accountNumber: '01234',
    accountName: 'Adaeze Okafor',
  });
  assert.equal(shortNuban.isValid, false);
  assert.ok(shortNuban.accountNumberError);

  const shortName = validateExternalPayoutDestination({
    bankCode: '058',
    supportedBanks: SUPPORTED_BANKS,
    accountNumber: '0123456789',
    accountName: 'Ab',
  });
  assert.equal(shortName.isValid, false);
  assert.ok(shortName.accountNameError);

  const valid = validateExternalPayoutDestination({
    bankCode: '058',
    supportedBanks: SUPPORTED_BANKS,
    accountNumber: '0123-456-789',
    accountName: '  Adaeze Okafor  ',
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.cleanAccountNumber, '0123456789');
  assert.equal(valid.cleanAccountName, 'Adaeze Okafor');
  assert.equal(valid.selectedBank?.code, '058');
});

test('validateExternalPayoutAmount enforces authoritative fee, balance, single-tx, and fee-inclusive daily limits', () => {
  // Missing authoritative fee
  assert.equal(
    validateExternalPayoutAmount({
      rawAmount: '10000',
      feeKobo: null,
      availableBalanceKobo: 5000000,
      singleTransactionLimitKobo: 20000000,
      dailyOutgoingRemainingKobo: 50000000,
      walletStatus: 'ACTIVE',
      eligibleForWallet: true,
    }).errorCode,
    'FEE_UNAVAILABLE'
  );

  // Fee pushes total debit over available balance (₦10,000 balance, ₦10,000 principal + ₦25 fee)
  const feeOverBalance = validateExternalPayoutAmount({
    rawAmount: '10000',
    feeKobo: 2500,
    availableBalanceKobo: 1000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 50000000,
    walletStatus: 'ACTIVE',
    eligibleForWallet: true,
  });
  assert.equal(feeOverBalance.isValid, false);
  assert.equal(feeOverBalance.errorCode, 'INSUFFICIENT_BALANCE');

  // Fee pushes total debit over daily remaining limit
  const feeOverDaily = validateExternalPayoutAmount({
    rawAmount: '10000',
    feeKobo: 2500,
    availableBalanceKobo: 50000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 1000000, // ₦10,000 remaining
    walletStatus: 'ACTIVE',
    eligibleForWallet: true,
  });
  assert.equal(feeOverDaily.isValid, false);
  assert.equal(feeOverDaily.errorCode, 'EXCEEDS_DAILY_LIMIT');

  // Exceeds single transaction limit
  const singleExceeded = validateExternalPayoutAmount({
    rawAmount: '250000',
    feeKobo: 2500,
    availableBalanceKobo: 50000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 50000000,
    walletStatus: 'ACTIVE',
    eligibleForWallet: true,
  });
  assert.equal(singleExceeded.isValid, false);
  assert.equal(singleExceeded.errorCode, 'EXCEEDS_SINGLE_LIMIT');

  // Valid payout
  const valid = validateExternalPayoutAmount({
    rawAmount: '15000.50',
    feeKobo: 2500,
    availableBalanceKobo: 25000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 45000000,
    walletStatus: 'ACTIVE',
    eligibleForWallet: true,
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.amountKobo, 1500050);
  assert.equal(valid.feeKobo, 2500);
  assert.equal(valid.totalDebitKobo, 1502550);
});

test('normalizePayoutSubmissionOutcome never treats pending creation or network errors as settled', () => {
  // Network/timeout error MUST be UNCERTAIN
  assert.equal(
    normalizePayoutSubmissionOutcome({
      networkError: true,
      httpOk: true,
      payloadSuccess: true,
      payoutStatus: 'SETTLED',
    }),
    'UNCERTAIN'
  );

  // HTTP 201 with PENDING_REVIEW MUST be QUEUED (not SETTLED)
  assert.equal(
    normalizePayoutSubmissionOutcome({
      networkError: false,
      httpOk: true,
      payloadSuccess: true,
      payoutStatus: 'PENDING_REVIEW',
    }),
    'QUEUED'
  );

  // Only authoritative SETTLED maps to SETTLED
  assert.equal(
    normalizePayoutSubmissionOutcome({
      networkError: false,
      httpOk: true,
      payloadSuccess: true,
      payoutStatus: 'SETTLED',
    }),
    'SETTLED'
  );

  // HTTP failure maps to DECLINED
  assert.equal(
    normalizePayoutSubmissionOutcome({
      networkError: false,
      httpOk: false,
      payloadSuccess: false,
      payoutStatus: null,
    }),
    'DECLINED'
  );
});

test('getPayoutStatusMeta, masking, history filtering, and queue summary behave deterministically', () => {
  assert.equal(getPayoutStatusMeta('PENDING_REVIEW').isSettledReceipt, false);
  assert.equal(getPayoutStatusMeta('SETTLED').isSettledReceipt, true);
  assert.equal(getPayoutStatusMeta('REJECTED').isSettledReceipt, false);

  assert.equal(maskNubanAccountNumber('0123456789'), '012••••789');
  assert.notEqual(buildPayoutIdempotencyKey(), buildPayoutIdempotencyKey());

  const all = [PENDING_PAYOUT, SETTLED_PAYOUT, REJECTED_PAYOUT];
  const summary = summarizePayoutQueue(all);
  assert.equal(summary.totalCount, 3);
  assert.equal(summary.pendingCount, 1);
  assert.equal(summary.settledCount, 1);
  assert.equal(summary.rejectedCount, 1);
  assert.equal(summary.pendingHoldKobo, 1500000);

  assert.equal(filterPayoutHistory(all, 'SETTLED', '').length, 1);
  assert.equal(filterPayoutHistory(all, 'ALL', 'NIP-20260114').length, 1);
  assert.equal(filterPayoutHistory(all, 'REJECTED', 'mismatch').length, 1);
  assert.equal(filterPayoutHistory(all, 'PENDING_REVIEW', 'nope').length, 0);
});

test('Phase 3B components render honest enquiry, acknowledgement, settlement receipt, and refund states via SSR', () => {
  const flowHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(ExternalPayoutFlow, {
        overview: SAMPLE_OVERVIEW,
        railStatus: SAMPLE_RAIL_STATUS,
        accountHolderName: 'Adaeze Nwosu',
        onRetryRailStatus: () => undefined,
        onPayoutQueued: () => undefined,
        onOpenPayoutDetail: () => undefined,
        onViewHistory: () => undefined,
      })
    )
  );
  assert.ok(flowHtml.includes('Destination Bank &amp; Account'));
  assert.ok(flowHtml.includes('Live Bank Account Enquiry Unavailable'));
  assert.ok(flowHtml.includes('Manual Entry Required'));
  assert.ok(flowHtml.includes('Guaranty Trust Bank (GTBank)'));

  const unavailableBanksHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(ExternalPayoutFlow, {
        overview: SAMPLE_OVERVIEW,
        railStatus: { ...SAMPLE_RAIL_STATUS, supportedBanks: [] },
        accountHolderName: 'Adaeze Nwosu',
        onRetryRailStatus: () => undefined,
        onPayoutQueued: () => undefined,
        onOpenPayoutDetail: () => undefined,
        onViewHistory: () => undefined,
      })
    )
  );
  assert.ok(unavailableBanksHtml.includes('Supported Bank Directory Unavailable'));
  assert.ok(unavailableBanksHtml.includes('Retry Loading Bank Directory'));

  // Pending payout modal MUST show Request Acknowledgement and NOT Settlement Receipt print button
  const pendingModalHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(PayoutDetailModal, {
        payout: PENDING_PAYOUT,
        accountHolderName: 'Adaeze Nwosu',
        isOpen: true,
        onClose: () => undefined,
      })
    )
  );
  assert.ok(pendingModalHtml.includes('Request Acknowledgement — Not a Settlement Receipt'));
  assert.ok(!pendingModalHtml.includes('Print Settlement Receipt'));

  // Settled payout modal MUST show Settlement Receipt, Bank Ref, and Print button
  const settledModalHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(PayoutDetailModal, {
        payout: SETTLED_PAYOUT,
        accountHolderName: 'Adaeze Nwosu',
        isOpen: true,
        onClose: () => undefined,
      })
    )
  );
  assert.ok(settledModalHtml.includes('External Bank Settlement Receipt'));
  assert.ok(settledModalHtml.includes('NIP-20260114-998877'));
  assert.ok(settledModalHtml.includes('Print Settlement Receipt'));

  // Rejected payout modal MUST show Rejection Reason and Refund Total
  const rejectedModalHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(PayoutDetailModal, {
        payout: REJECTED_PAYOUT,
        accountHolderName: 'Adaeze Nwosu',
        isOpen: true,
        onClose: () => undefined,
      })
    )
  );
  assert.ok(rejectedModalHtml.includes('Payout Rejection &amp; Refund Notice'));
  assert.ok(rejectedModalHtml.includes('Treasury Rejection Reason'));
  assert.ok(rejectedModalHtml.includes('Total Refunded to Wallet'));
});
