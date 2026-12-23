import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  CAPITAL_MARKETS_DISCLOSURES,
  DEFAULT_DISABLED_EXECUTION_STATUS,
  buildCapitalMarketsIdempotencyKey,
  computeIndicativeSimpleYieldKobo,
  computeRedemptionBreakdown,
  filterInstruments,
  filterInvestmentEvents,
  filterPositions,
  formatCreditRatingLabel,
  formatRateEffectiveDateLabel,
  formatRateSourceLabel,
  formatVerificationBadgeLabel,
  getPositionMaturityProgressPercent,
  isInstrumentKycEligible,
  normalizeCapitalMarketsOutcome,
  summarizeCapitalMarketsPortfolio,
  validateInvestmentSubscriptionInput,
} from './capitalMarketsViewModel';
import {
  CustomerInvestmentsOverview,
  InvestmentEventRecord,
  InvestmentInstrument,
  InvestmentPosition,
} from '../types/investments';
import { InvestmentPositionDetailModal } from '../components/app/capital-markets/InvestmentPositionDetailModal';
import { InvestmentRedemptionModal } from '../components/app/capital-markets/InvestmentRedemptionModal';
import { InvestmentSubscriptionModal } from '../components/app/capital-markets/InvestmentSubscriptionModal';
import {
  CapitalMarketsCatalogCard,
  CapitalMarketsKpiGrid,
  InvestmentsPortalPage,
} from '../pages/app/InvestmentsPortalPage';
import { AuthProvider } from '../providers/AuthProvider';
import { ThemeProvider } from '../providers/ThemeProvider';
import { RouterProvider } from '../router/Router';

const MMF_LIQUID: InvestmentInstrument = {
  code: 'MMF_NGN_LIQUID',
  name: 'NGN Money Market Fund',
  issuer: 'Not verified — no external fund manager connected',
  issuerStatus: 'UNVERIFIED',
  verificationStatus: 'UNVERIFIED_ILLUSTRATIVE',
  creditRating: null,
  assetClass: 'MONEY_MARKET',
  riskRating: 'LOW',
  indicativeApyBps: 1500,
  rateBasis: 'ILLUSTRATIVE_REFERENCE',
  rateSource: null,
  rateEffectiveDate: null,
  tenorDays: 0,
  subscriptionFeeBps: 0,
  earlyExitFeeBps: 0,
  minInvestmentKobo: 500_000,
  maxInvestmentKobo: 10_000_000_000,
  minKycTier: 'TIER_1',
  summary: 'Illustrative reference specification for an open-ended NGN money market product.',
  riskDisclosure: 'Illustrative reference assumption only—not a live market quote or guaranteed return.',
};

const TBILL_91D: InvestmentInstrument = {
  code: 'FGN_TBILL_91D',
  name: 'FGN 91-Day Treasury Bill',
  issuer: 'Not verified — sovereign reference category (no DMO/CBN dealer connection)',
  issuerStatus: 'UNVERIFIED',
  verificationStatus: 'UNVERIFIED_ILLUSTRATIVE',
  creditRating: null,
  assetClass: 'TREASURY_BILL',
  riskRating: 'LOW',
  indicativeApyBps: 1650,
  rateBasis: 'ILLUSTRATIVE_REFERENCE',
  rateSource: null,
  rateEffectiveDate: null,
  tenorDays: 91,
  subscriptionFeeBps: 0,
  earlyExitFeeBps: 150,
  minInvestmentKobo: 1_000_000,
  maxInvestmentKobo: 5_000_000_000,
  minKycTier: 'TIER_1',
  summary: 'Illustrative reference specification for a 91-day sovereign treasury bill category.',
  riskDisclosure: 'Illustrative reference rate only; fixed 91-day tenor with 1.50% early-exit fee.',
};

const FGN_BOND_2Y: InvestmentInstrument = {
  code: 'FGN_SAVINGS_BOND_2Y',
  name: 'FGN Retail Savings Bond (2-Year)',
  issuer: 'Not verified — sovereign reference category (no DMO/CSCS distribution connection)',
  issuerStatus: 'UNVERIFIED',
  verificationStatus: 'UNVERIFIED_ILLUSTRATIVE',
  creditRating: null,
  assetClass: 'SOVEREIGN_BOND',
  riskRating: 'LOW_MODERATE',
  indicativeApyBps: 1950,
  rateBasis: 'ILLUSTRATIVE_REFERENCE',
  rateSource: null,
  rateEffectiveDate: null,
  tenorDays: 365,
  subscriptionFeeBps: 0,
  earlyExitFeeBps: 250,
  minInvestmentKobo: 5_000_000,
  maxInvestmentKobo: 10_000_000_000,
  minKycTier: 'TIER_2',
  summary: 'Illustrative reference specification for a sovereign retail savings bond category.',
  riskDisclosure: 'Illustrative reference rate only; early exit before 365-day lock incurs a 2.50% fee.',
};

const CORP_CP_180D: InvestmentInstrument = {
  code: 'CORP_CP_180D',
  name: 'Corporate Commercial Paper (180D)',
  issuer: 'Not verified — no corporate issuer, FMDQ dealer, or rating agency connected',
  issuerStatus: 'UNVERIFIED',
  verificationStatus: 'UNVERIFIED_ILLUSTRATIVE',
  creditRating: null,
  assetClass: 'COMMERCIAL_PAPER',
  riskRating: 'MODERATE',
  indicativeApyBps: 2100,
  rateBasis: 'ILLUSTRATIVE_REFERENCE',
  rateSource: null,
  rateEffectiveDate: null,
  tenorDays: 180,
  subscriptionFeeBps: 0,
  earlyExitFeeBps: 300,
  minInvestmentKobo: 10_000_000,
  maxInvestmentKobo: 10_000_000_000,
  minKycTier: 'TIER_2',
  summary: 'Illustrative reference specification for a 180-day corporate commercial paper category.',
  riskDisclosure: 'Unrated and unverified; carries corporate default and liquidity risk.',
};

const CATALOG: InvestmentInstrument[] = [MMF_LIQUID, TBILL_91D, FGN_BOND_2Y, CORP_CP_180D];

const ACTIVE_TBILL_POSITION: InvestmentPosition = {
  id: 'pos-tbill-1',
  reference: 'BF-INV-20260601-AAA111',
  userId: 'user-1',
  walletAccountId: 'acct-1',
  instrumentCode: 'FGN_TBILL_91D',
  instrumentName: 'FGN 91-Day Treasury Bill',
  assetClass: 'TREASURY_BILL',
  riskRating: 'LOW',
  status: 'ACTIVE',
  currency: 'NGN',
  principalKobo: 3_000_000, // ₦30,000
  indicativeApyBps: 1650,
  tenorDays: 91,
  earlyExitFeeBps: 150, // 1.50%
  expectedMaturityYieldKobo: 123_410,
  realizedYieldKobo: 50_000,
  earlyExitFeeKobo: 0,
  netPayoutKobo: null,
  riskDisclosureAcceptedAt: '2026-06-01T10:00:00.000Z',
  subscriptionTransactionId: 'tx-sub-001',
  redemptionTransactionId: null,
  maturityDate: '2026-08-31T10:00:00.000Z',
  redeemedAt: null,
  createdAt: '2026-06-01T10:00:00.000Z',
  updatedAt: '2026-06-15T10:00:00.000Z',
};

const REDEEMED_MMF_POSITION: InvestmentPosition = {
  id: 'pos-mmf-2',
  reference: 'BF-INV-20260501-BBB222',
  userId: 'user-1',
  walletAccountId: 'acct-1',
  instrumentCode: 'MMF_NGN_LIQUID',
  instrumentName: 'NGN Money Market Fund',
  assetClass: 'MONEY_MARKET',
  riskRating: 'LOW',
  status: 'REDEEMED',
  currency: 'NGN',
  principalKobo: 2_000_000,
  indicativeApyBps: 1500,
  tenorDays: 0,
  earlyExitFeeBps: 0,
  expectedMaturityYieldKobo: 24_657,
  realizedYieldKobo: 20_000,
  earlyExitFeeKobo: 0,
  netPayoutKobo: 2_000_000,
  riskDisclosureAcceptedAt: '2026-05-01T09:00:00.000Z',
  subscriptionTransactionId: 'tx-sub-002',
  redemptionTransactionId: 'tx-red-002',
  maturityDate: null,
  redeemedAt: '2026-05-20T09:00:00.000Z',
  createdAt: '2026-05-01T09:00:00.000Z',
  updatedAt: '2026-05-20T09:00:00.000Z',
};

const SAMPLE_EVENTS: InvestmentEventRecord[] = [
  {
    id: 'ev-1',
    positionId: 'pos-tbill-1',
    userId: 'user-1',
    eventType: 'YIELD_DISTRIBUTION',
    ledgerTransactionId: 'tx-yld-001',
    amountKobo: 50_000,
    feeKobo: 0,
    notes: 'Interim Treasury yield distribution',
    createdBy: 'treasury-1',
    createdAt: '2026-06-15T10:00:00.000Z',
  },
  {
    id: 'ev-2',
    positionId: 'pos-tbill-1',
    userId: 'user-1',
    eventType: 'SUBSCRIPTION',
    ledgerTransactionId: 'tx-sub-001',
    amountKobo: 3_000_000,
    feeKobo: 0,
    notes: 'Subscribed to FGN 91-Day Treasury Bill',
    createdBy: 'user-1',
    createdAt: '2026-06-01T10:00:00.000Z',
  },
];

const SAMPLE_OVERVIEW: CustomerInvestmentsOverview = {
  hasActiveWallet: true,
  kycTier: 'TIER_1',
  walletBalanceKobo: 15_000_000,
  dailyOutgoingRemainingKobo: 5_000_000,
  totalActivePrincipalKobo: 3_000_000,
  totalRealizedYieldKobo: 70_000,
  totalExpectedMaturityYieldKobo: 123_410,
  allocationByAssetClassKobo: {
    MONEY_MARKET: 0,
    TREASURY_BILL: 3_000_000,
    SOVEREIGN_BOND: 0,
    COMMERCIAL_PAPER: 0,
  },
  catalog: CATALOG,
  positions: [ACTIVE_TBILL_POSITION, REDEEMED_MMF_POSITION],
  recentEvents: SAMPLE_EVENTS,
};

test('summarizeCapitalMarketsPortfolio computes exact integer-kobo aggregates and asset allocation', () => {
  const summary = summarizeCapitalMarketsPortfolio(SAMPLE_OVERVIEW);
  assert.equal(summary.totalActivePrincipalKobo, 3_000_000);
  assert.equal(summary.totalRealizedYieldKobo, 70_000);
  assert.equal(summary.totalExpectedMaturityYieldKobo, 123_410);
  assert.equal(summary.activePositionsCount, 1);
  assert.equal(summary.redeemedPositionsCount, 1);
  assert.equal(summary.eligibleProductsCount, 2); // Tier 1 unlocks MMF + T-Bill, not Tier 2 FGN Bond
  assert.equal(summary.allocationBreakdown.length, 1);
  assert.equal(summary.allocationBreakdown[0].assetClass, 'TREASURY_BILL');
  assert.equal(summary.allocationBreakdown[0].sharePercent, 100);
});

test('computeIndicativeSimpleYieldKobo mirrors integer backend 365-day formula', () => {
  // ₦30,000 (3,000,000 kobo) @ 16.50% (1650 bps) for 91 days
  const tbill = computeIndicativeSimpleYieldKobo(3_000_000, 1650, 91);
  assert.equal(tbill.effectiveDays, 91);
  assert.equal(tbill.indicativeYieldKobo, Math.floor((3_000_000 * 1650 * 91) / (10_000 * 365)));

  // Open-ended MMF (tenorDays = 0) defaults to 30-day indicative projection
  const mmf = computeIndicativeSimpleYieldKobo(2_000_000, 1500, 0);
  assert.equal(mmf.effectiveDays, 30);
  assert.equal(mmf.indicativeYieldKobo, Math.floor((2_000_000 * 1500 * 30) / (10_000 * 365)));
});

test('validateInvestmentSubscriptionInput enforces KYC, wallet, min/max, balance, and daily limit in integer kobo', () => {
  assert.equal(isInstrumentKycEligible('TIER_1', 'TIER_2'), false);
  assert.equal(isInstrumentKycEligible('TIER_2', 'TIER_2'), true);

  // Valid subscription
  const valid = validateInvestmentSubscriptionInput({
    instrument: TBILL_91D,
    rawAmountNgn: '25000.50',
    hasActiveWallet: true,
    kycTier: 'TIER_1',
    walletBalanceKobo: 10_000_000,
    dailyOutgoingRemainingKobo: 5_000_000,
  });
  assert.equal(valid.isValid, true);
  assert.equal(valid.principalKobo, 2_500_050);
  assert.equal(valid.subscriptionFeeKobo, 0);
  assert.equal(valid.totalDebitKobo, 2_500_050);
  assert.equal(valid.projectedWalletBalanceAfterKobo, 7_499_950);

  // Blocked by KYC tier
  const kycBlocked = validateInvestmentSubscriptionInput({
    instrument: FGN_BOND_2Y,
    rawAmountNgn: '50000',
    hasActiveWallet: true,
    kycTier: 'TIER_1',
    walletBalanceKobo: 20_000_000,
    dailyOutgoingRemainingKobo: 20_000_000,
  });
  assert.equal(kycBlocked.isValid, false);
  assert.equal(kycBlocked.errorCode, 'KYC_TIER_INSUFFICIENT');

  // Blocked by minimum investment
  const belowMin = validateInvestmentSubscriptionInput({
    instrument: TBILL_91D,
    rawAmountNgn: '5000',
    hasActiveWallet: true,
    kycTier: 'TIER_1',
    walletBalanceKobo: 10_000_000,
    dailyOutgoingRemainingKobo: 5_000_000,
  });
  assert.equal(belowMin.isValid, false);
  assert.equal(belowMin.errorCode, 'BELOW_MINIMUM');

  // Blocked by insufficient wallet balance
  const lowWallet = validateInvestmentSubscriptionInput({
    instrument: TBILL_91D,
    rawAmountNgn: '25000',
    hasActiveWallet: true,
    kycTier: 'TIER_1',
    walletBalanceKobo: 1_500_000,
    dailyOutgoingRemainingKobo: 5_000_000,
  });
  assert.equal(lowWallet.isValid, false);
  assert.equal(lowWallet.errorCode, 'INSUFFICIENT_WALLET_BALANCE');

  // Blocked by daily KYC limit
  const dailyCap = validateInvestmentSubscriptionInput({
    instrument: TBILL_91D,
    rawAmountNgn: '60000',
    hasActiveWallet: true,
    kycTier: 'TIER_1',
    walletBalanceKobo: 20_000_000,
    dailyOutgoingRemainingKobo: 5_000_000,
  });
  assert.equal(dailyCap.isValid, false);
  assert.equal(dailyCap.errorCode, 'EXCEEDS_DAILY_LIMIT');
});

test('computeRedemptionBreakdown mirrors backend early-exit fee and maturity yield math', () => {
  // Before maturity (June 15 < Aug 31): 1.50% of ₦30,000 = ₦450 (45,000 kobo)
  const earlyNow = new Date('2026-06-15T10:00:00.000Z').getTime();
  const early = computeRedemptionBreakdown(ACTIVE_TBILL_POSITION, earlyNow);
  assert.equal(early.isUnmaturedLocked, true);
  assert.equal(early.isMatured, false);
  assert.equal(early.earlyExitFeeKobo, 45_000);
  assert.equal(early.remainingMaturityYieldKobo, 0);
  assert.equal(early.netPayoutKobo, 2_955_000);

  // At/after maturity (Sep 1 > Aug 31): 0 fee, credits remaining yield (123,410 - 50,000 = 73,410 kobo)
  const maturedNow = new Date('2026-09-01T10:00:00.000Z').getTime();
  const matured = computeRedemptionBreakdown(ACTIVE_TBILL_POSITION, maturedNow);
  assert.equal(matured.isUnmaturedLocked, false);
  assert.equal(matured.isMatured, true);
  assert.equal(matured.earlyExitFeeKobo, 0);
  assert.equal(matured.remainingMaturityYieldKobo, 73_410);
  assert.equal(matured.netPayoutKobo, 3_073_410);

  // Open-ended liquid MMF: penalty-free
  const mmf = computeRedemptionBreakdown(REDEEMED_MMF_POSITION, earlyNow);
  assert.equal(mmf.isOpenEnded, true);
  assert.equal(mmf.earlyExitFeeKobo, 0);
  assert.equal(getPositionMaturityProgressPercent(REDEEMED_MMF_POSITION), null);
  assert.equal(getPositionMaturityProgressPercent(ACTIVE_TBILL_POSITION, earlyNow), 15);
});

test('filters, outcome normalization, idempotency keys, and honest disclosures behave deterministically', () => {
  assert.equal(filterInstruments(CATALOG, 'TREASURY_BILL', '').length, 1);
  assert.equal(filterInstruments(CATALOG, 'ALL', 'DMO').length, 2);

  assert.equal(filterPositions([ACTIVE_TBILL_POSITION, REDEEMED_MMF_POSITION], 'ACTIVE', '').length, 1);
  assert.equal(filterPositions([ACTIVE_TBILL_POSITION, REDEEMED_MMF_POSITION], 'ALL', 'BBB222').length, 1);

  const posMap = new Map([[ACTIVE_TBILL_POSITION.id, ACTIVE_TBILL_POSITION]]);
  assert.equal(filterInvestmentEvents(SAMPLE_EVENTS, 'YIELD_DISTRIBUTION', '', posMap).length, 1);
  assert.equal(filterInvestmentEvents(SAMPLE_EVENTS, 'ALL', 'tx-sub-001', posMap).length, 1);

  assert.equal(normalizeCapitalMarketsOutcome({ networkError: true }), 'UNCERTAIN');
  assert.equal(
    normalizeCapitalMarketsOutcome({ networkError: true, httpOk: true, payloadSuccess: true }),
    'UNCERTAIN'
  );
  assert.equal(
    normalizeCapitalMarketsOutcome({ httpOk: true, payloadSuccess: true }),
    'SUCCESS'
  );
  assert.equal(
    normalizeCapitalMarketsOutcome({ httpOk: false, payloadSuccess: false }),
    'FAILED'
  );

  const k1 = buildCapitalMarketsIdempotencyKey('inv_sub');
  const k2 = buildCapitalMarketsIdempotencyKey('inv_sub');
  assert.ok(k1.startsWith('inv_sub_'));
  assert.notEqual(k1, k2);

  assert.match(CAPITAL_MARKETS_DISCLOSURES.executionModelNotice, /not connected/i);
  assert.match(CAPITAL_MARKETS_DISCLOSURES.executionModelNotice, /not proof of external securities ownership/i);
  assert.match(CAPITAL_MARKETS_DISCLOSURES.indicativeYieldNotice, /not guaranteed/i);
  assert.match(CAPITAL_MARKETS_DISCLOSURES.redemptionPolicyNotice, /partial redemptions/i);
  assert.match(CAPITAL_MARKETS_DISCLOSURES.regulatoryAvailabilityNotice, /regulatory/i);

  assert.equal(formatVerificationBadgeLabel(CORP_CP_180D.verificationStatus), 'Illustrative · Unverified');
  assert.equal(formatRateSourceLabel(CORP_CP_180D), 'Not verified');
  assert.equal(formatRateEffectiveDateLabel(CORP_CP_180D), 'Not verified');
  assert.equal(formatCreditRatingLabel(CORP_CP_180D), 'Not verified');
});

test('Phase 7 / 7A Capital Markets components enforce disabled subscriptions, honest provenance, and read-only historical records by default', () => {
  const summary = summarizeCapitalMarketsPortfolio(SAMPLE_OVERVIEW);
  assert.equal(summary.executionStatus.liveExecutionEnabled, false);
  assert.equal(summary.executionStatus.subscriptionsEnabled, false);
  assert.equal(summary.executionStatus.redemptionsEnabled, false);

  const kpiHtml = renderToStaticMarkup(
    React.createElement(CapitalMarketsKpiGrid, { summary })
  );
  assert.match(kpiHtml, /Recorded Principal \(Internal\)/);
  assert.match(kpiHtml, /Realized Yield Paid/);
  assert.match(kpiHtml, /Illustrative Yield Est\./);
  assert.match(kpiHtml, /Available NGN Wallet/);

  // Product card when subscriptions are disabled (default): shows Not Available Yet, Illustrative, Not verified, NO active Subscribe button, NO Investment-Grade label
  const cpCardHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(CapitalMarketsCatalogCard, {
        instrument: CORP_CP_180D,
        kycTier: 'TIER_2',
        hasActiveWallet: true,
        subscriptionsEnabled: false,
        onInspectOrSubscribe: () => {},
      })
    )
  );
  assert.match(cpCardHtml, /Corporate Commercial Paper \(180D\)/);
  assert.doesNotMatch(cpCardHtml, /Investment-Grade/i);
  assert.match(cpCardHtml, /Illustrative · Unverified/);
  assert.match(cpCardHtml, /Not verified/);
  assert.match(cpCardHtml, /Not live quote/);
  assert.match(cpCardHtml, /Not Available Yet/);
  assert.match(cpCardHtml, /Inspect Terms/);
  assert.doesNotMatch(cpCardHtml, />Subscribe</);

  // Subscription modal defaults to read-only product specification when subscriptionsEnabled is false
  const subDisabledHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(InvestmentSubscriptionModal, {
        isOpen: true,
        subscriptionsEnabled: false,
        executionStatusNotice: DEFAULT_DISABLED_EXECUTION_STATUS.statusNotice,
        catalog: CATALOG,
        initialInstrument: TBILL_91D,
        hasActiveWallet: true,
        kycTier: 'TIER_1',
        walletBalanceKobo: 15_000_000,
        dailyOutgoingRemainingKobo: 5_000_000,
        onClose: () => {},
        onSubscribed: () => {},
        onInspectPosition: () => {},
        onRefreshPortfolio: () => {},
      })
    )
  );
  assert.match(subDisabledHtml, /Product Specification/);
  assert.match(subDisabledHtml, /Subscriptions Not Available Yet/);
  assert.match(subDisabledHtml, /Not Available Yet/);
  assert.doesNotMatch(subDisabledHtml, /Enter Investment Amount/);

  // Subscription modal when explicitly enabled still renders guided flow
  const subEnabledHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(InvestmentSubscriptionModal, {
        isOpen: true,
        subscriptionsEnabled: true,
        catalog: CATALOG,
        initialInstrument: TBILL_91D,
        hasActiveWallet: true,
        kycTier: 'TIER_1',
        walletBalanceKobo: 15_000_000,
        dailyOutgoingRemainingKobo: 5_000_000,
        onClose: () => {},
        onSubscribed: () => {},
        onInspectPosition: () => {},
        onRefreshPortfolio: () => {},
      })
    )
  );
  assert.match(subEnabledHtml, /FGN 91-Day Treasury Bill/);
  assert.match(subEnabledHtml, /Enter Investment Amount/);

  // Position detail modal preserves historical records read-only & disables self-service redemption by default
  const detailHtml = renderToStaticMarkup(
    React.createElement(InvestmentPositionDetailModal, {
      position: ACTIVE_TBILL_POSITION,
      events: SAMPLE_EVENTS,
      isOpen: true,
      redemptionsEnabled: false,
      onClose: () => {},
      onStartRedemption: () => {},
    })
  );
  assert.match(detailHtml, /BF-INV-20260601-AAA111/);
  assert.match(detailHtml, /Internal Ledger Record/);
  assert.match(detailHtml, /Self-Service Redemption Unavailable/);
  assert.match(detailHtml, /Redemption Unavailable/);
  assert.match(detailHtml, /Position Ledger Events/);

  // Redemption modal defaults to unavailable guard
  const redeemDisabledHtml = renderToStaticMarkup(
    React.createElement(InvestmentRedemptionModal, {
      position: ACTIVE_TBILL_POSITION,
      isOpen: true,
      redemptionsEnabled: false,
      onClose: () => {},
      onRedeemed: () => {},
      onRefreshPortfolio: () => {},
    })
  );
  assert.match(redeemDisabledHtml, /Self-Service Redemption Unavailable/);
  assert.doesNotMatch(redeemDisabledHtml, /Confirm Redemption/);

  // Redemption modal when explicitly enabled renders net payout review
  const redeemEnabledHtml = renderToStaticMarkup(
    React.createElement(InvestmentRedemptionModal, {
      position: ACTIVE_TBILL_POSITION,
      isOpen: true,
      redemptionsEnabled: true,
      onClose: () => {},
      onRedeemed: () => {},
      onRefreshPortfolio: () => {},
    })
  );
  assert.match(redeemEnabledHtml, /Redeem Investment Position/);
  assert.match(redeemEnabledHtml, /Net Credit to NGN Wallet/);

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
          React.createElement(InvestmentsPortalPage)
        )
      )
    )
  );
  assert.ok(pageHtml.length > 0);
  assert.match(pageHtml, /Beyond Financials/);
});
