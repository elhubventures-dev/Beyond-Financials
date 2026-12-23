import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BILL_FULFILLMENT_DISCLOSURE,
  SUPPORTED_BILL_CATEGORIES,
  UNAVAILABLE_BILL_CATEGORIES,
  buildBillIdempotencyKey,
  filterBillHistory,
  filterCatalogBillers,
  filterSavedBillers,
  maskCustomerIdentifier,
  normalizeBillPaymentOutcome,
  summarizeBillsOverview,
  validateBillPaymentAmount,
  validateCustomerIdentifier,
  validateSavedBillerNickname,
} from './billsViewModel';
import { BillPaymentFlow } from '../components/app/bills/BillPaymentFlow';
import { BillReceiptModal } from '../components/app/bills/BillReceiptModal';
import { SavedBillersPanel } from '../components/app/bills/SavedBillersPanel';
import { BillsWorkspaceKpiGrid, UtilityBillsPage } from '../pages/app/UtilityBillsPage';
import {
  BillPaymentRecord,
  BillerDefinition,
  CustomerBillsOverview,
  SavedBillerRecord,
} from '../types/bills';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { AuthProvider } from '../providers/AuthProvider';

const MTN_AIRTIME: BillerDefinition = {
  code: 'MTN_AIRTIME',
  name: 'MTN Nigeria Airtime',
  category: 'AIRTIME',
  identifierLabel: 'Phone Number',
  identifierPlaceholder: '08031234567',
  feeKobo: 0,
  minAmountKobo: 10_000,
  maxAmountKobo: 5_000_000,
  hasFixedPlans: false,
};

const MTN_DATA: BillerDefinition = {
  code: 'MTN_DATA',
  name: 'MTN Data Bundles',
  category: 'DATA',
  identifierLabel: 'Phone Number',
  identifierPlaceholder: '08031234567',
  feeKobo: 0,
  minAmountKobo: 120_000,
  maxAmountKobo: 1_500_000,
  hasFixedPlans: true,
  plans: [
    {
      code: 'MTN_4_5GB_30D',
      name: '4.5GB Monthly',
      description: '4.5GB valid for 30 days',
      amountKobo: 250_000,
    },
  ],
};

const EKEDC_PREPAID: BillerDefinition = {
  code: 'EKEDC_PREPAID',
  name: 'Eko Electricity (EKEDC Prepaid)',
  category: 'ELECTRICITY',
  identifierLabel: 'Prepaid Meter Number',
  identifierPlaceholder: '45012345678',
  feeKobo: 10_000,
  minAmountKobo: 100_000,
  maxAmountKobo: 25_000_000,
  hasFixedPlans: false,
};

const DSTV_BILLER: BillerDefinition = {
  code: 'DSTV',
  name: 'DStv Nigeria',
  category: 'CABLE_TV',
  identifierLabel: 'Smartcard / IUC Number',
  identifierPlaceholder: '7012345678',
  feeKobo: 10_000,
  minAmountKobo: 790_000,
  maxAmountKobo: 3_700_000,
  hasFixedPlans: true,
  plans: [
    {
      code: 'DSTV_COMPACT',
      name: 'DStv Compact',
      description: 'Monthly bouquet renewal',
      amountKobo: 1_570_000,
    },
  ],
};

const SAMPLE_ELECTRICITY_BILL: BillPaymentRecord = {
  id: 'bl-elec-1',
  reference: 'BF-BL-20260615-ABC123',
  userId: 'user-1',
  walletAccountId: 'acct-1',
  category: 'ELECTRICITY',
  billerCode: 'EKEDC_PREPAID',
  billerName: 'Eko Electricity (EKEDC Prepaid)',
  planCode: null,
  planName: null,
  customerIdentifier: '45012345678',
  customerLabel: 'Home Prepaid Meter',
  currency: 'NGN',
  amountKobo: 500_000, // ₦5,000
  feeKobo: 10_000, // ₦100
  totalDebitKobo: 510_000, // ₦5,100
  status: 'COMPLETED',
  fulfillmentToken: '1234-5678-9012-3456-7890',
  unitsDescription: '23.9 kWh (est. prepaid units)',
  ledgerTransactionId: 'tx-ledger-elec-1',
  refundTransactionId: null,
  refundReason: null,
  refundedBy: null,
  refundedAt: null,
  createdAt: '2026-06-15T10:00:00.000Z',
  updatedAt: '2026-06-15T10:00:00.000Z',
};

const SAMPLE_REFUNDED_BILL: BillPaymentRecord = {
  id: 'bl-cable-2',
  reference: 'BF-BL-20260614-DEF456',
  userId: 'user-1',
  walletAccountId: 'acct-1',
  category: 'CABLE_TV',
  billerCode: 'DSTV',
  billerName: 'DStv Nigeria',
  planCode: 'DSTV_COMPACT',
  planName: 'DStv Compact',
  customerIdentifier: '7012345678',
  customerLabel: 'Living Room DStv',
  currency: 'NGN',
  amountKobo: 1_570_000,
  feeKobo: 10_000,
  totalDebitKobo: 1_580_000,
  status: 'REFUNDED',
  fulfillmentToken: null,
  unitsDescription: 'Monthly bouquet renewal',
  ledgerTransactionId: 'tx-ledger-cable-2',
  refundTransactionId: 'tx-refund-cable-2',
  refundReason: 'Customer requested reversal during simulation review',
  refundedBy: 'admin-treasury',
  refundedAt: '2026-06-14T15:30:00.000Z',
  createdAt: '2026-06-14T14:00:00.000Z',
  updatedAt: '2026-06-14T15:30:00.000Z',
};

const SAMPLE_SAVED_BILLERS: SavedBillerRecord[] = [
  {
    id: 'sb-1',
    userId: 'user-1',
    category: 'ELECTRICITY',
    billerCode: 'EKEDC_PREPAID',
    billerName: 'Eko Electricity (EKEDC Prepaid)',
    customerIdentifier: '45012345678',
    nickname: 'Home Prepaid Meter',
    createdAt: '2026-06-01T08:00:00.000Z',
  },
  {
    id: 'sb-2',
    userId: 'user-1',
    category: 'AIRTIME',
    billerCode: 'MTN_AIRTIME',
    billerName: 'MTN Nigeria Airtime',
    customerIdentifier: '08031234567',
    nickname: 'Primary MTN Line',
    createdAt: '2026-06-05T08:00:00.000Z',
  },
];

const SAMPLE_OVERVIEW: CustomerBillsOverview = {
  hasActiveWallet: true,
  walletBalanceKobo: 15_000_000, // ₦150,000.00
  dailyOutgoingRemainingKobo: 5_000_000, // ₦50,000.00
  catalog: [MTN_AIRTIME, MTN_DATA, EKEDC_PREPAID, DSTV_BILLER],
  savedBillers: SAMPLE_SAVED_BILLERS,
  recentBills: [SAMPLE_ELECTRICITY_BILL, SAMPLE_REFUNDED_BILL],
};

test('validateCustomerIdentifier enforces Nigerian phone, electricity meter, and smartcard rules', () => {
  const localPhone = validateCustomerIdentifier(MTN_AIRTIME, '0803 123 4567');
  assert.equal(localPhone.isValid, true);
  assert.equal(localPhone.normalized, '08031234567');

  const intlPhone = validateCustomerIdentifier(MTN_DATA, '+2348031234567');
  assert.equal(intlPhone.isValid, true);
  assert.equal(intlPhone.normalized, '08031234567');

  const badPhone = validateCustomerIdentifier(MTN_AIRTIME, '05012345678');
  assert.equal(badPhone.isValid, false);

  const validMeter = validateCustomerIdentifier(EKEDC_PREPAID, '45012345678');
  assert.equal(validMeter.isValid, true);
  assert.equal(validateCustomerIdentifier(EKEDC_PREPAID, '12345').isValid, false);

  const validSmartcard = validateCustomerIdentifier(DSTV_BILLER, '7012345678');
  assert.equal(validSmartcard.isValid, true);
  assert.equal(validateCustomerIdentifier(DSTV_BILLER, '701234567').isValid, false);
});

test('maskCustomerIdentifier protects phone, meter, and smartcard numbers while preserving last 4 digits', () => {
  const maskedPhone = maskCustomerIdentifier('08031234567', 'AIRTIME');
  assert.equal(maskedPhone, '0803•••4567');
  assert.equal(maskedPhone.includes('08031234567'), false);

  const maskedMeter = maskCustomerIdentifier('45012345678', 'ELECTRICITY');
  assert.equal(maskedMeter, '450••••5678');
  assert.equal(maskedMeter.includes('45012345678'), false);

  const maskedCard = maskCustomerIdentifier('7012345678', 'CABLE_TV');
  assert.equal(maskedCard, '701•••5678');
});

test('validateBillPaymentAmount computes exact integer kobo totals without float drift and enforces limits', () => {
  // Exact decimal input ₦1,250.55 + ₦100 fee = ₦1,350.55 (135_055 kobo)
  const elec = validateBillPaymentAmount({
    biller: EKEDC_PREPAID,
    selectedPlan: null,
    rawAmountNgn: '1250.55',
    hasActiveWallet: true,
    walletBalanceKobo: 500_000,
    dailyOutgoingRemainingKobo: 500_000,
  });
  assert.equal(elec.isValid, true);
  assert.equal(elec.amountKobo, 125_055);
  assert.equal(elec.feeKobo, 10_000);
  assert.equal(elec.totalDebitKobo, 135_055);
  assert.equal(elec.balanceAfterDebitKobo, 364_945);
  assert.ok(elec.estimatedKwh?.includes('kWh'));

  // Fixed-plan Cable TV bouquet includes ₦100 convenience fee
  const cable = validateBillPaymentAmount({
    biller: DSTV_BILLER,
    selectedPlan: DSTV_BILLER.plans![0],
    rawAmountNgn: '',
    hasActiveWallet: true,
    walletBalanceKobo: 2_000_000,
    dailyOutgoingRemainingKobo: 2_000_000,
  });
  assert.equal(cable.isValid, true);
  assert.equal(cable.amountKobo, 1_570_000);
  assert.equal(cable.feeKobo, 10_000);
  assert.equal(cable.totalDebitKobo, 1_580_000);

  // Below minimum electricity amount (₦500 < ₦1,000 min)
  const belowMin = validateBillPaymentAmount({
    biller: EKEDC_PREPAID,
    selectedPlan: null,
    rawAmountNgn: '500',
    hasActiveWallet: true,
    walletBalanceKobo: 500_000,
    dailyOutgoingRemainingKobo: 500_000,
  });
  assert.equal(belowMin.isValid, false);
  assert.equal(belowMin.errorCode, 'AMOUNT_OUT_OF_RANGE');

  // Insufficient balance when principal + fee exceeds wallet balance
  const lowBal = validateBillPaymentAmount({
    biller: EKEDC_PREPAID,
    selectedPlan: null,
    rawAmountNgn: '2000',
    hasActiveWallet: true,
    walletBalanceKobo: 205_000, // ₦2,050 < ₦2,100 total debit
    dailyOutgoingRemainingKobo: 5_000_000,
  });
  assert.equal(lowBal.isValid, false);
  assert.equal(lowBal.errorCode, 'INSUFFICIENT_BALANCE');

  // Exceeds remaining daily outgoing cap
  const overDaily = validateBillPaymentAmount({
    biller: MTN_AIRTIME,
    selectedPlan: null,
    rawAmountNgn: '10000',
    hasActiveWallet: true,
    walletBalanceKobo: 10_000_000,
    dailyOutgoingRemainingKobo: 500_000,
  });
  assert.equal(overDaily.isValid, false);
  assert.equal(overDaily.errorCode, 'EXCEEDS_DAILY_LIMIT');

  // Inactive wallet gate
  const inactive = validateBillPaymentAmount({
    biller: MTN_AIRTIME,
    selectedPlan: null,
    rawAmountNgn: '1000',
    hasActiveWallet: false,
    walletBalanceKobo: 0,
    dailyOutgoingRemainingKobo: 0,
  });
  assert.equal(inactive.isValid, false);
  assert.equal(inactive.errorCode, 'WALLET_INACTIVE');
});

test('summarizeBillsOverview aggregates completed volume and refunded counts cleanly', () => {
  const summary = summarizeBillsOverview(SAMPLE_OVERVIEW);
  assert.equal(summary.walletBalanceKobo, 15_000_000);
  assert.equal(summary.dailyOutgoingRemainingKobo, 5_000_000);
  assert.equal(summary.totalRecentPaymentsCount, 2);
  assert.equal(summary.completedPaymentsCount, 1);
  assert.equal(summary.refundedPaymentsCount, 1);
  assert.equal(summary.completedVolumeKobo, 510_000);
  assert.equal(summary.completedFeesKobo, 10_000);
  assert.equal(summary.savedBillersCount, 2);
});

test('filterCatalogBillers, filterBillHistory, filterSavedBillers, and nickname validation work accurately', () => {
  assert.equal(filterCatalogBillers(SAMPLE_OVERVIEW.catalog, 'ELECTRICITY', 'eko').length, 1);
  assert.equal(filterCatalogBillers(SAMPLE_OVERVIEW.catalog, 'ELECTRICITY', 'ikeja').length, 0);

  assert.equal(filterBillHistory(SAMPLE_OVERVIEW.recentBills, 'ALL', 'REFUNDED', '').length, 1);
  assert.equal(
    filterBillHistory(SAMPLE_OVERVIEW.recentBills, 'ELECTRICITY', 'COMPLETED', 'ABC123').length,
    1
  );
  assert.equal(filterSavedBillers(SAMPLE_SAVED_BILLERS, 'AIRTIME', 'MTN').length, 1);

  assert.equal(validateSavedBillerNickname('A').isValid, false);
  assert.equal(validateSavedBillerNickname('Home Meter').isValid, true);
});

test('normalizeBillPaymentOutcome never converts network errors into SUCCESS and idempotency keys are unique', () => {
  assert.equal(normalizeBillPaymentOutcome({ networkError: true, httpOk: true, payloadSuccess: true }), 'UNCERTAIN');
  assert.equal(normalizeBillPaymentOutcome({ httpOk: true, payloadSuccess: true }), 'SUCCESS');
  assert.equal(normalizeBillPaymentOutcome({ httpOk: false, payloadSuccess: false }), 'FAILED');
  assert.equal(normalizeBillPaymentOutcome({ httpOk: true, payloadSuccess: false }), 'FAILED');

  const key1 = buildBillIdempotencyKey();
  const key2 = buildBillIdempotencyKey();
  assert.notEqual(key1, key2);
  assert.ok(key1.length >= 16);
});

test('catalog metadata and fulfillment disclosures remain honest about simulated mode and unavailable categories', () => {
  assert.deepEqual(
    SUPPORTED_BILL_CATEGORIES.map((c) => c.id),
    ['AIRTIME', 'DATA', 'ELECTRICITY', 'CABLE_TV']
  );
  assert.ok(UNAVAILABLE_BILL_CATEGORIES.length >= 2);
  assert.equal(BILL_FULFILLMENT_DISCLOSURE.mode, 'INTERNAL_LEDGER_SIMULATION');
  assert.match(BILL_FULFILLMENT_DISCLOSURE.electricityTokenLabel, /Simulated/i);
  assert.match(BILL_FULFILLMENT_DISCLOSURE.reviewNotice, /not live-verified/i);
});

test('SSR smoke test: BillReceiptModal masks identifiers by default and labels simulated meter token honestly', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(BillReceiptModal, {
        bill: SAMPLE_ELECTRICITY_BILL,
        isOpen: true,
        onClose: () => {},
      })
    )
  );

  assert.match(html, /BF-BL-20260615-ABC123/);
  assert.match(html, /Simulated Internal Meter Token/);
  assert.match(html, /1234-5678-9012-3456-7890/);
  assert.match(html, /450••••5678/);
  // Raw unmasked meter number should not leak when showFullIdentifier is false
  assert.equal(html.includes('45012345678'), false);
  assert.match(html, /Print \/ Save PDF/);

  // Refunded receipt renders refund reason clearly
  const refundedHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(BillReceiptModal, {
        bill: SAMPLE_REFUNDED_BILL,
        isOpen: true,
        onClose: () => {},
      })
    )
  );
  assert.match(refundedHtml, /Refunded to Wallet/);
  assert.match(refundedHtml, /Customer requested reversal during simulation review/);
});

test('SSR smoke test: BillPaymentFlow, SavedBillersPanel, and BillsWorkspaceKpiGrid render cleanly', () => {
  const flowHtml = renderToStaticMarkup(
    React.createElement(BillPaymentFlow, {
      overview: SAMPLE_OVERVIEW,
      prefillRequest: null,
      onPaymentCompleted: () => {},
      onOpenReceipt: () => {},
      onRefreshOverview: () => {},
    })
  );
  assert.match(flowHtml, /Pay a Utility Bill/);
  assert.match(flowHtml, /Step 1 of 4/);
  assert.match(flowHtml, /MTN Nigeria Airtime/);
  assert.match(flowHtml, /Idempotency-Key/);

  const savedHtml = renderToStaticMarkup(
    React.createElement(SavedBillersPanel, {
      savedBillers: SAMPLE_SAVED_BILLERS,
      catalog: SAMPLE_OVERVIEW.catalog,
      onSelectSavedBiller: () => {},
      onRefreshOverview: () => {},
      onNotify: () => {},
    })
  );
  assert.match(savedHtml, /Saved Billers/);
  assert.match(savedHtml, /Home Prepaid Meter/);
  assert.match(savedHtml, /450••••5678/);
  assert.equal(savedHtml.includes('45012345678'), false);

  const kpiHtml = renderToStaticMarkup(
    React.createElement(BillsWorkspaceKpiGrid, {
      summary: summarizeBillsOverview(SAMPLE_OVERVIEW),
    })
  );
  assert.match(kpiHtml, /Available NGN Wallet/);
  assert.match(kpiHtml, /Daily Limit Remaining/);
  assert.match(kpiHtml, /Recent Bill Volume/);
  assert.match(kpiHtml, /Fee Schedule/);
});

test('SSR regression: UtilityBillsPage renders inside AppShell rather than bare full-bleed markup', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(
          AuthProvider,
          null,
          React.createElement(UtilityBillsPage, null)
        )
      )
    )
  );

  // While AuthProvider initializes on first SSR render, AppShell renders its portal loading shell
  assert.match(html, /Loading Beyond Financials Portal/);
});

test('SSR regression: Select component renders cleanly with options prop or option children without undefined.map crash', async () => {
  const { Select } = await import('../components/ui/Select');
  const optionsHtml = renderToStaticMarkup(
    React.createElement(Select, {
      id: 'test-select-options',
      'aria-label': 'Filter status',
      value: 'ALL',
      onChange: () => {},
      options: [
        { value: 'ALL', label: 'All Statuses' },
        { value: 'COMPLETED', label: 'Completed' },
      ],
    })
  );
  assert.match(optionsHtml, /All Statuses/);
  assert.match(optionsHtml, /Completed/);

  const childrenHtml = renderToStaticMarkup(
    React.createElement(
      Select,
      { 'aria-label': 'Fallback children select', value: 'A', onChange: () => {} },
      React.createElement('option', { value: 'A' }, 'Option A')
    )
  );
  assert.match(childrenHtml, /Option A/);
});
