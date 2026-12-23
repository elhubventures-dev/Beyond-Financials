import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildBillReceiptPayload,
  buildInvestmentReceiptPayload,
  buildLoanRepaymentReceiptPayload,
  buildPayoutReceiptPayload,
  buildVaultMoveReceiptPayload,
  buildWalletReceiptPayload,
  formatReceiptFilename,
} from './receiptImageGenerator';
import { ReceiptImageActions } from '../components/app/ReceiptImageActions';
import { CustomerStatementEntry } from '../types/ledger';
import { PayoutRequest } from '../types/savingsPayments';
import { BillPaymentRecord } from '../types/bills';

test('formatReceiptFilename produces clean, safe PNG filenames', () => {
  assert.equal(
    formatReceiptFilename('BF-P2P-20260115-001'),
    'beyond-financials-receipt-BF-P2P-20260115-001.png'
  );
  assert.equal(
    formatReceiptFilename('ref with / weird * chars!'),
    'beyond-financials-receipt-ref-with-weird-chars.png'
  );
});

test('buildWalletReceiptPayload structures institutional receipt fields and available balance accurately', () => {
  const entry: CustomerStatementEntry = {
    entryId: 'ent_1',
    transactionId: 'tx_abc123',
    reference: 'BF-P2P-20261223-901',
    direction: 'DEBIT',
    amountKobo: 2500000,
    feeKobo: 0,
    balanceAfterKobo: 7500000,
    transactionType: 'P2P_TRANSFER',
    status: 'POSTED',
    narration: 'Rent balance settlement',
    counterpartyLabel: 'Chinedu Okafor (9000998877)',
    postedAt: '2026-12-23T10:15:00.000Z',
  };

  const payload = buildWalletReceiptPayload({
    entry,
    accountNumber: '9000112233',
    accountHolderName: 'Adaeze Nwosu',
  });

  assert.equal(payload.documentLabel, 'Transaction Receipt');
  assert.equal(payload.statusTone, 'success');
  assert.equal(payload.amountText, '-₦25,000.00');
  assert.equal(payload.stampTitle, 'Verified Ledger Record');
  assert.ok(payload.rows.some((r) => r.label === 'Total Debit' && r.value === '₦25,000.00'));
  assert.ok(
    payload.rows.some((r) => r.label === 'Available Balance After' && r.value === '₦75,000.00')
  );
});

test('buildPayoutReceiptPayload preserves honest Pending Acknowledgement vs Settled Receipt distinction', () => {
  const pendingPayout: PayoutRequest = {
    id: 'po_1',
    userId: 'usr_1',
    walletAccountId: 'wal_1',
    reference: 'BF-PO-20261223-01',
    walletAccountNumber: '9000112233',
    bankCode: '058',
    bankName: 'Guaranty Trust Bank (GTBank)',
    destinationAccountNumber: '0123456789',
    destinationAccountName: 'Tunde Bakare',
    amountKobo: 5000000,
    feeKobo: 5000,
    currency: 'NGN',
    status: 'PENDING_REVIEW',
    narration: 'Vendor invoice',
    holdTransactionId: 'tx_hold_1',
    settlementTransactionId: null,
    externalReference: null,
    reviewedBy: null,
    reviewedAt: null,
    rejectionReason: null,
    createdAt: '2026-12-23T10:00:00.000Z',
    updatedAt: '2026-12-23T10:00:00.000Z',
  };

  const pendingPayload = buildPayoutReceiptPayload({
    payout: pendingPayout,
    accountHolderName: 'Adaeze Nwosu',
  });
  assert.equal(pendingPayload.statusTone, 'warning');
  assert.equal(pendingPayload.stampTitle, 'Request Acknowledgement');
  assert.ok(pendingPayload.callout?.title.includes('Not a Settlement Receipt'));

  const settledPayload = buildPayoutReceiptPayload({
    payout: {
      ...pendingPayout,
      status: 'SETTLED',
      externalReference: 'NIP-99887766',
      settlementTransactionId: 'tx_settle_1',
      reviewedAt: '2026-12-23T10:20:00.000Z',
    },
    accountHolderName: 'Adaeze Nwosu',
  });
  assert.equal(settledPayload.statusTone, 'success');
  assert.equal(settledPayload.stampTitle, 'Verified Settlement');
  assert.ok(settledPayload.rows.some((r) => r.value === 'NIP-99887766'));
});

test('buildBillReceiptPayload masks customer identifiers by default and preserves token disclosure', () => {
  const bill: BillPaymentRecord = {
    id: 'bill_1',
    userId: 'usr_1',
    walletAccountId: 'wal_1',
    reference: 'BF-BL-20261223-01',
    category: 'ELECTRICITY',
    billerCode: 'EKEDC',
    billerName: 'Eko Electricity (EKEDC)',
    planCode: null,
    planName: null,
    customerIdentifier: '45012345678',
    customerLabel: null,
    amountKobo: 1500000,
    feeKobo: 10000,
    totalDebitKobo: 1510000,
    currency: 'NGN',
    status: 'COMPLETED',
    fulfillmentToken: '1234-5678-9012-3456-7890',
    unitsDescription: '185.4 kWh (indicative)',
    ledgerTransactionId: 'tx_bill_1',
    refundTransactionId: null,
    refundReason: null,
    refundedBy: null,
    refundedAt: null,
    createdAt: '2026-12-23T10:00:00.000Z',
    updatedAt: '2026-12-23T10:00:00.000Z',
  };

  const masked = buildBillReceiptPayload({ bill, showFullIdentifier: false });
  assert.equal(
    masked.rows.some((r) => r.value === '45012345678'),
    false
  );
  assert.ok(masked.rows.some((r) => r.value === '450••••5678'));
  assert.equal(masked.callout?.code, '1234-5678-9012-3456-7890');
});

test('vault, loan repayment, and investment payload builders & ReceiptImageActions SSR cleanly', () => {
  const vaultPayload = buildVaultMoveReceiptPayload({
    mode: 'deposit',
    vaultName: 'Rent Reserve',
    amountKobo: 1000000,
    penaltyKobo: 0,
    newVaultBalanceKobo: 3000000,
    reference: 'BF-SAV-01',
  });
  assert.equal(vaultPayload.documentLabel, 'Savings Ledger Receipt');

  const loanPayload = buildLoanRepaymentReceiptPayload({
    loanReference: 'BF-LN-01',
    productName: 'Salary Advance',
    amountKobo: 500000,
    interestPaidKobo: 50000,
    principalPaidKobo: 450000,
    remainingBalanceKobo: 1500000,
    ledgerTransactionId: 'tx_ln_1',
    loanStatusLabel: 'Active',
  });
  assert.equal(loanPayload.documentLabel, 'Loan Repayment Receipt');

  const invPayload = buildInvestmentReceiptPayload({
    mode: 'subscription',
    instrumentName: '91-Day Nigerian Treasury Bill',
    positionReference: 'BF-INV-01',
    amountKobo: 10000000,
    ledgerTransactionId: 'tx_inv_1',
  });
  assert.equal(invPayload.documentLabel, 'Investment Subscription Receipt');

  const html = renderToStaticMarkup(
    React.createElement(ReceiptImageActions, {
      payload: vaultPayload,
      layout: 'grid',
      shareLabel: 'Share Receipt Image',
      downloadLabel: 'Download Image',
    })
  );
  assert.ok(html.includes('Share Receipt Image'));
  assert.ok(html.includes('Download Image'));
});
