import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  INTERNAL_P2P_FEE_KOBO,
  buildTransferIdempotencyKey,
  classifyBeneficiaryChannel,
  filterBeneficiaries,
  formatWalletAccountDisplay,
  getReceiptPartyDetails,
  getRecipientInitials,
  normalizeTransferResultStatus,
  parseNairaInputToKobo,
  sanitizeNairaInput,
  validateInternalTransferAmount,
} from './walletTransferViewModel';
import { InternalTransferFlow } from '../components/app/wallet/InternalTransferFlow';
import { BeneficiaryDirectory } from '../components/app/wallet/BeneficiaryDirectory';
import { WalletTransactionReceiptModal } from '../components/app/WalletTransactionReceiptModal';
import { Beneficiary, CustomerStatementEntry, WalletOverview } from '../types/ledger';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { UserAvatar } from '../components/ui/UserAvatar';

const SAMPLE_BENEFICIARIES: Beneficiary[] = [
  {
    id: 'ben-1',
    userId: 'u-1',
    nickname: 'Chinedu',
    accountNumber: '9012345678',
    accountName: 'Chinedu Okafor',
    bankName: 'Beyond Financials',
    targetAccountId: 'acct-2',
    createdAt: '2026-01-10T10:00:00.000Z',
  },
  {
    id: 'ben-2',
    userId: 'u-1',
    nickname: 'Studio Rent',
    accountNumber: '9098765432',
    accountName: 'Amina Bello',
    bankName: 'Beyond Financials',
    targetAccountId: 'acct-3',
    createdAt: '2026-01-12T10:00:00.000Z',
  },
];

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
  availableBalanceKobo: 25000000, // ₦250,000.00
  dailyOutgoingUsedKobo: 5000000, // ₦50,000.00
  dailyOutgoingRemainingKobo: 45000000, // ₦450,000.00
  recentEntries: [],
  beneficiaries: SAMPLE_BENEFICIARIES,
};

const SAMPLE_P2P_DEBIT_ENTRY: CustomerStatementEntry = {
  entryId: 'ent-1',
  transactionId: 'tx-1001',
  reference: 'BF-P2P-20260115-001',
  transactionType: 'P2P_TRANSFER',
  status: 'POSTED',
  direction: 'DEBIT',
  amountKobo: 1500000, // ₦15,000.00
  feeKobo: 0,
  balanceAfterKobo: 23500000,
  narration: 'Project design milestone',
  counterpartyLabel: 'Chinedu Okafor (9012345678)',
  postedAt: '2026-01-15T14:30:00.000Z',
};

test('parseNairaInputToKobo parses exact integer kobo without float drift', () => {
  assert.equal(parseNairaInputToKobo('5000'), 500000);
  assert.equal(parseNairaInputToKobo('19.99'), 1999);
  assert.equal(parseNairaInputToKobo('0.1'), 10);
  assert.equal(parseNairaInputToKobo('1,250.50'), 125050);
  assert.equal(parseNairaInputToKobo(''), null);
  assert.equal(parseNairaInputToKobo('-500'), null);
  assert.equal(parseNairaInputToKobo('12.345'), null);
  assert.equal(parseNairaInputToKobo('abc'), null);
});

test('sanitizeNairaInput strips invalid characters and limits to 2 decimals', () => {
  assert.equal(sanitizeNairaInput('₦5,000.567'), '5000.56');
  assert.equal(sanitizeNairaInput('12.3.4'), '12.34');
  assert.equal(sanitizeNairaInput('abc'), '');
});

test('validateInternalTransferAmount enforces wallet status, balance, and KYC limits', () => {
  // Restricted wallet
  const frozen = validateInternalTransferAmount({
    rawAmount: '1000',
    availableBalanceKobo: 1000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 50000000,
    walletStatus: 'FROZEN',
  });
  assert.equal(frozen.isValid, false);
  assert.equal(frozen.errorCode, 'WALLET_RESTRICTED');

  // Empty & zero
  assert.equal(
    validateInternalTransferAmount({
      rawAmount: '',
      availableBalanceKobo: 1000000,
      singleTransactionLimitKobo: 20000000,
      dailyOutgoingRemainingKobo: 50000000,
      walletStatus: 'ACTIVE',
    }).errorCode,
    'EMPTY'
  );

  assert.equal(
    validateInternalTransferAmount({
      rawAmount: '0.00',
      availableBalanceKobo: 1000000,
      singleTransactionLimitKobo: 20000000,
      dailyOutgoingRemainingKobo: 50000000,
      walletStatus: 'ACTIVE',
    }).errorCode,
    'NON_POSITIVE'
  );

  // Exceeds available balance
  const insufficient = validateInternalTransferAmount({
    rawAmount: '20000',
    availableBalanceKobo: 1000000, // ₦10,000
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 50000000,
    walletStatus: 'ACTIVE',
  });
  assert.equal(insufficient.isValid, false);
  assert.equal(insufficient.errorCode, 'INSUFFICIENT_BALANCE');

  // Exceeds single transaction limit
  const singleExceeded = validateInternalTransferAmount({
    rawAmount: '250000',
    availableBalanceKobo: 50000000,
    singleTransactionLimitKobo: 20000000, // ₦200,000
    dailyOutgoingRemainingKobo: 50000000,
    walletStatus: 'ACTIVE',
  });
  assert.equal(singleExceeded.isValid, false);
  assert.equal(singleExceeded.errorCode, 'EXCEEDS_SINGLE_LIMIT');

  // Exceeds daily remaining limit
  const dailyExceeded = validateInternalTransferAmount({
    rawAmount: '150000',
    availableBalanceKobo: 50000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 10000000, // ₦100,000 remaining
    walletStatus: 'ACTIVE',
  });
  assert.equal(dailyExceeded.isValid, false);
  assert.equal(dailyExceeded.errorCode, 'EXCEEDS_DAILY_LIMIT');

  // Valid transfer
  const valid = validateInternalTransferAmount({
    rawAmount: '15000.25',
    availableBalanceKobo: 25000000,
    singleTransactionLimitKobo: 20000000,
    dailyOutgoingRemainingKobo: 45000000,
    walletStatus: 'ACTIVE',
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.amountKobo, 1500025);
  assert.equal(valid.feeKobo, INTERNAL_P2P_FEE_KOBO);
  assert.equal(valid.totalDebitKobo, 1500025);
});

test('filterBeneficiaries and classifyBeneficiaryChannel distinguish internal vs external recipients', () => {
  const externalBen: Beneficiary = {
    id: 'ben-ext',
    userId: 'u-1',
    nickname: 'GTB Vendor',
    accountNumber: '0123456789',
    accountName: 'Vendor Ltd',
    bankName: 'Guaranty Trust Bank',
    targetAccountId: '',
    createdAt: '2026-01-14T10:00:00.000Z',
  };
  const combined = [...SAMPLE_BENEFICIARIES, externalBen];

  assert.equal(classifyBeneficiaryChannel(SAMPLE_BENEFICIARIES[0]), 'INTERNAL');
  assert.equal(classifyBeneficiaryChannel(externalBen), 'EXTERNAL');

  assert.equal(filterBeneficiaries(combined, '', 'INTERNAL').length, 2);
  assert.equal(filterBeneficiaries(combined, '', 'EXTERNAL').length, 1);
  assert.equal(filterBeneficiaries(combined, 'studio', 'ALL').length, 1);
  assert.equal(filterBeneficiaries(combined, '9012345678', 'INTERNAL').length, 1);
  assert.equal(filterBeneficiaries(combined, 'does-not-exist', 'ALL').length, 0);
});

test('normalizeTransferResultStatus never converts network/timeout errors to SUCCESS', () => {
  assert.equal(
    normalizeTransferResultStatus({ networkError: true, httpOk: true, payloadSuccess: true }),
    'UNCERTAIN'
  );
  assert.equal(
    normalizeTransferResultStatus({ networkError: false, httpOk: true, payloadSuccess: true }),
    'SUCCESS'
  );
  assert.equal(
    normalizeTransferResultStatus({ networkError: false, httpOk: true, payloadSuccess: false }),
    'FAILED'
  );
  assert.equal(
    normalizeTransferResultStatus({ networkError: false, httpOk: false, payloadSuccess: true }),
    'FAILED'
  );
});

test('helper formatters produce expected initials, account display, idempotency keys, and receipt framing', () => {
  assert.equal(getRecipientInitials('Chinedu Okafor'), 'CO');
  assert.equal(getRecipientInitials('Amina'), 'AM');
  assert.equal(formatWalletAccountDisplay('9012345678'), '9012 345 678');

  const keyA = buildTransferIdempotencyKey();
  const keyB = buildTransferIdempotencyKey();
  assert.ok(keyA.length >= 16);
  assert.notEqual(keyA, keyB);

  const debitParty = getReceiptPartyDetails({
    entry: SAMPLE_P2P_DEBIT_ENTRY,
    accountHolderName: 'Adaeze Nwosu',
    accountNumber: '9000112233',
  });
  assert.equal(debitParty.primaryLabel, 'Sender (You)');
  assert.equal(debitParty.secondaryLabel, 'Recipient');
  assert.equal(debitParty.totalDebitKobo, 1500000);

  const creditParty = getReceiptPartyDetails({
    entry: { ...SAMPLE_P2P_DEBIT_ENTRY, direction: 'CREDIT' },
    accountHolderName: 'Adaeze Nwosu',
    accountNumber: '9000112233',
  });
  assert.equal(creditParty.primaryLabel, 'Recipient (You)');
  assert.equal(creditParty.secondaryLabel, 'Sender');
  assert.equal(creditParty.totalDebitKobo, null);
});

test('Phase 3A components render cleanly via SSR without runtime errors', () => {
  const transferHtml = renderToStaticMarkup(
    React.createElement(InternalTransferFlow, {
      overview: SAMPLE_OVERVIEW,
      accountHolderName: 'Adaeze Nwosu',
      onTransferComplete: () => undefined,
      onRefreshWallet: () => undefined,
      onOpenReceipt: () => undefined,
      onViewStatement: () => undefined,
      onManageBeneficiaries: () => undefined,
    })
  );
  assert.ok(transferHtml.includes('Select Recipient'));
  assert.ok(transferHtml.includes('Chinedu'));
  assert.ok(transferHtml.includes('₦0.00 Fee'));
  assert.ok(transferHtml.includes('Source NGN Wallet'));

  const directoryHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(BeneficiaryDirectory, {
        beneficiaries: SAMPLE_BENEFICIARIES,
        ownAccountNumber: '9000112233',
        walletActive: true,
        onSendToBeneficiary: () => undefined,
        onStartSaveViaTransfer: () => undefined,
        onBeneficiaryDeleted: () => undefined,
      })
    )
  );
  assert.ok(directoryHtml.includes('Beneficiary Directory'));
  assert.ok(directoryHtml.includes('Internal Wallet'));
  assert.ok(directoryHtml.includes('External Bank'));
  assert.ok(directoryHtml.includes('Send Money'));

  const receiptHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(WalletTransactionReceiptModal, {
        entry: SAMPLE_P2P_DEBIT_ENTRY,
        accountNumber: '9000112233',
        accountHolderName: 'Adaeze Nwosu',
        isOpen: true,
        onClose: () => undefined,
      })
    )
  );
  assert.ok(receiptHtml.includes('Sender (You)'));
  assert.ok(receiptHtml.includes('Recipient'));
  assert.ok(receiptHtml.includes('Total Debit'));
  assert.ok(receiptHtml.includes('BF-P2P-20260115-001'));
  assert.ok(receiptHtml.includes('Print / Save PDF'));
});

test('UserAvatar and InternalTransferFlow render safe recipient avatars and reject unsafe URLs', () => {
  const validRecipientUrl =
    '/api/wallet/recipient-avatar/9082778560?v=2026-12-23T00%3A00%3A00.000Z';

  const validHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, {
      avatarUrl: validRecipientUrl,
      initials: 'EN',
      alt: 'Elvis Nkwenti Ndikum',
    })
  );
  assert.ok(validHtml.includes('<img'));
  assert.ok(validHtml.includes(validRecipientUrl));

  for (const unsafeUrl of [
    'javascript:alert(1)',
    'https://evil.example/avatar.png',
    '/api/wallet/recipient-avatar/../auth/session',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  ]) {
    const blockedHtml = renderToStaticMarkup(
      React.createElement(UserAvatar, {
        avatarUrl: unsafeUrl,
        initials: 'EN',
        alt: 'Elvis Nkwenti Ndikum',
      })
    );
    assert.equal(blockedHtml.includes('<img'), false);
    assert.ok(blockedHtml.includes('>EN<'));
  }

  const transferWithAvatarHtml = renderToStaticMarkup(
    React.createElement(InternalTransferFlow, {
      overview: {
        ...SAMPLE_OVERVIEW,
        beneficiaries: [
          {
            ...SAMPLE_BENEFICIARIES[0],
            accountNumber: '9082778560',
            accountName: 'Elvis Nkwenti Ndikum',
            nickname: 'Elvis',
            avatarUrl: validRecipientUrl,
          },
        ],
      },
      accountHolderName: 'Adaeze Nwosu',
      initialRecipient: {
        accountNumber: '9082778560',
        accountName: 'Elvis Nkwenti Ndikum',
        bankName: 'Beyond Financials',
        source: 'lookup',
        avatarUrl: validRecipientUrl,
      },
      onTransferComplete: () => undefined,
      onRefreshWallet: () => undefined,
      onOpenReceipt: () => undefined,
      onViewStatement: () => undefined,
      onManageBeneficiaries: () => undefined,
    })
  );
  assert.ok(transferWithAvatarHtml.includes(validRecipientUrl));
  assert.ok(transferWithAvatarHtml.includes('Elvis Nkwenti Ndikum'));
});
