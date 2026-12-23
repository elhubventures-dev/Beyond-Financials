import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  WEALTH_CAPABILITY_MATRIX,
  WEALTH_CONCEPT_DISTINCTIONS,
  WEALTH_RISK_DISCLOSURES,
  WEALTH_WORKSPACE_COPY,
  buildProgramEligibilityList,
  buildWealthActivityFeed,
  buildWealthProfileSummary,
  createInitialSuitabilityDraft,
  filterAndEnrichWatchlistAssets,
  filterWealthActivityFeed,
  getWealthReadinessProgress,
  hasSuitabilityDraftChanges,
  summarizeWealthOverviewKpis,
  validateEnrollmentDraft,
  validateSuitabilityDraft,
} from './wealthViewModel';
import { UnifiedWealthOverview } from '../types/wealth';
import {
  WealthOverviewKpiGrid,
  WealthOverviewSection,
} from '../components/app/wealth/WealthOverviewSection';
import { WealthProfileSection } from '../components/app/wealth/WealthProfileSection';
import { WealthSuitabilitySection } from '../components/app/wealth/WealthSuitabilitySection';
import { DigitalAssetWatchlistSection } from '../components/app/wealth/DigitalAssetWatchlistSection';
import { WealthRiskAndCapabilitiesSection } from '../components/app/wealth/WealthRiskAndCapabilitiesSection';
import { WealthActivitySection } from '../components/app/wealth/WealthActivitySection';
import { WealthFoundationPage } from '../pages/app/WealthFoundationPage';
import { formatKoboToNgn } from '../types/ledger';
import { RouterProvider } from '../router/Router';
import { AuthProvider } from '../providers/AuthProvider';
import { ThemeProvider } from '../providers/ThemeProvider';

function makeBaseOverview(
  overrides: Partial<UnifiedWealthOverview> = {}
): UnifiedWealthOverview {
  return {
    kycTier: 'TIER_2',
    hasActiveWallet: true,
    portfolio: {
      walletCashKobo: 12_500_000,
      savingsVaultsKobo: 25_000_000,
      fixedIncomePrincipalKobo: 50_000_000,
      fixedIncomeRealizedYieldKobo: 2_250_000,
      fixedIncomeExpectedYieldKobo: 4_500_000,
      totalAssetsKobo: 87_500_000,
      activeLoanLiabilitiesKobo: 0,
      netWealthKobo: 87_500_000,
      allocations: [],
      indicativeEquivalents: [],
    },
    indicativeFxRates: [],
    investorProfile: null,
    programs: [
      {
        code: 'MULTI_CURRENCY_FX',
        name: 'Multi-Currency FX Treasury',
        regulatoryFramework: 'CBN FX Guidelines',
        minKycTierToApply: 'TIER_2',
        minKycTierForApproval: 'TIER_2',
        custodyModel: 'Partner bank nostro settlement (future)',
        disclosureVersion: 'FX-2026-V1',
        launchStage: 'PRE_ONBOARDING',
        summary: 'Compliance pre-onboarding for future USD/GBP/EUR treasury rails.',
        eligibilityChecklist: ['Tier 2 KYC', 'Completed suitability profile'],
        riskDisclosure: 'Live FX conversion is not currently connected.',
      },
      {
        code: 'GLOBAL_MARKETS',
        name: 'Global Capital Markets',
        regulatoryFramework: 'SEC Nigeria Cross-Border Rules',
        minKycTierToApply: 'TIER_2',
        minKycTierForApproval: 'TIER_2',
        custodyModel: 'Licensed global broker-dealer custody (future)',
        disclosureVersion: 'GM-2026-V1',
        launchStage: 'PRE_ONBOARDING',
        summary: 'Pre-access waitlist for regulated global ETF and equity rails.',
        eligibilityChecklist: ['Tier 2 KYC', 'Completed suitability profile'],
        riskDisclosure: 'External brokerage execution is not active.',
      },
      {
        code: 'DIGITAL_ASSETS',
        name: 'Regulated Digital Assets',
        regulatoryFramework: 'SEC Nigeria VASP Framework',
        minKycTierToApply: 'TIER_2',
        minKycTierForApproval: 'TIER_3',
        custodyModel: 'Qualified institutional custodian (future)',
        disclosureVersion: 'DA-2026-V1',
        launchStage: 'COMPLIANCE_GATED',
        summary: 'Compliance readiness for regulated digital asset custody.',
        eligibilityChecklist: ['Tier 2 to apply', 'Tier 3 required for approval'],
        riskDisclosure: 'Digital assets carry high volatility; trading is disabled.',
      },
    ],
    enrollments: [],
    referenceCatalog: [
      {
        code: 'BTC_INSTITUTIONAL_CUSTODY',
        symbol: 'BTC',
        name: 'Bitcoin Institutional Custody Reference',
        track: 'REGULATED_DIGITAL_ASSETS',
        denomination: 'USD',
        indicativeReferenceLabel: 'Reference taxonomy — no live quote',
        riskProfile: 'ELEVATED',
        requiredProgram: 'DIGITAL_ASSETS',
        custodyNote: 'Requires licensed VASP custody integration & Tier 3 KYC.',
        summary: 'Reference entry for institutional Bitcoin custody tracking.',
      },
      {
        code: 'USDC_REGULATED_VAULT',
        symbol: 'USDC',
        name: 'Regulated USD Stablecoin Reference',
        track: 'REGULATED_DIGITAL_ASSETS',
        denomination: 'USD',
        indicativeReferenceLabel: 'Reference taxonomy — no live quote',
        riskProfile: 'MODERATE',
        requiredProgram: 'DIGITAL_ASSETS',
        custodyNote: 'Subject to regulatory approval and Tier 3 KYC.',
        summary: 'Reference entry for dollar-denominated stablecoin tracking.',
      },
      {
        code: 'USD_FX_TREASURY',
        symbol: 'USD/NGN',
        name: 'US Dollar Treasury Reference',
        track: 'MULTI_CURRENCY_FX',
        denomination: 'USD',
        indicativeReferenceLabel: 'Indicative reporting only',
        riskProfile: 'LOW',
        requiredProgram: 'MULTI_CURRENCY_FX',
        custodyNote: 'Live FX conversion is not currently enabled.',
        summary: 'Reference entry for multi-currency USD liquidity planning.',
      },
      {
        code: 'GLOBAL_EQUITY_INDEX',
        symbol: 'VWRA',
        name: 'Global All-Cap Equity ETF Reference',
        track: 'GLOBAL_CAPITAL_MARKETS',
        denomination: 'USD',
        indicativeReferenceLabel: 'Reference taxonomy — no live quote',
        riskProfile: 'MODERATE',
        requiredProgram: 'GLOBAL_MARKETS',
        custodyNote: 'External global brokerage integration required.',
        summary: 'Reference entry for diversified global equities.',
      },
    ],
    watchlist: [],
    ...overrides,
  };
}

test('summarizeWealthOverviewKpis handles null and unassessed states safely without fabricating scores', () => {
  const nullKpis = summarizeWealthOverviewKpis(null);
  assert.equal(nullKpis.suitabilityCompleted, false);
  assert.equal(nullKpis.riskProfileLabel, 'Not Assessed');
  assert.equal(nullKpis.riskProfileScore, null);
  assert.equal(nullKpis.watchlistCount, 0);

  const emptyOverview = makeBaseOverview();
  const emptyKpis = summarizeWealthOverviewKpis(emptyOverview);
  assert.equal(emptyKpis.suitabilityCompleted, false);
  assert.equal(emptyKpis.suitabilityStatusLabel, 'Not Completed');
  assert.equal(emptyKpis.riskProfileLabel, 'Not Assessed');
  assert.equal(emptyKpis.enrollmentHeadline, 'Not Started');
  assert.equal(emptyKpis.watchlistCount, 0);
  assert.equal(emptyKpis.catalogCount, 4);
});

test('summarizeWealthOverviewKpis passes through authoritative server risk profile and distinguishes pending vs approved enrollments', () => {
  const pendingOverview = makeBaseOverview({
    investorProfile: {
      userId: 'usr-1',
      riskTolerance: 'GROWTH',
      investmentHorizon: 'LONG_TERM',
      annualIncomeBand: '20M_TO_50M_NGN',
      sourceOfWealth: 'Software engineering & business income',
      experienceLevel: 'EXPERIENCED',
      pepDeclaration: false,
      sanctionsAttested: true,
      suitabilityScore: 84,
      riskProfileLabel: 'Growth & Global Diversified',
      assessedAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-15T12:00:00.000Z',
    },
    enrollments: [
      {
        id: 'enr-1',
        reference: 'WLT-2026-001',
        userId: 'usr-1',
        programCode: 'DIGITAL_ASSETS',
        programName: 'Regulated Digital Assets',
        status: 'PENDING_COMPLIANCE',
        kycTierAtSubmission: 'TIER_2',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'NGN',
        objectives: 'Long-term institutional digital asset custody readiness.',
        disclosureVersion: 'DA-2026-V1',
        riskDisclosureAcceptedAt: '2026-12-15T12:30:00.000Z',
        reviewedBy: null,
        reviewedAt: null,
        reviewNotes: null,
        createdAt: '2026-12-15T12:30:00.000Z',
        updatedAt: '2026-12-15T12:30:00.000Z',
      },
    ],
    watchlist: [
      {
        userId: 'usr-1',
        instrumentCode: 'BTC_INSTITUTIONAL_CUSTODY',
        note: 'Monitoring SEC Nigeria VASP rollout',
        createdAt: '2026-12-16T09:00:00.000Z',
      },
    ],
  });

  const pendingKpis = summarizeWealthOverviewKpis(pendingOverview);
  assert.equal(pendingKpis.suitabilityCompleted, true);
  assert.equal(pendingKpis.riskProfileLabel, 'Growth & Global Diversified');
  assert.equal(pendingKpis.riskProfileScore, 84);
  assert.equal(pendingKpis.enrollmentHeadline, 'Pending Review');
  assert.equal(pendingKpis.pendingProgramCount, 1);
  assert.equal(pendingKpis.approvedProgramCount, 0);
  assert.equal(pendingKpis.watchlistCount, 1);
  assert.equal(pendingKpis.digitalAssetWatchlistCount, 1);

  const approvedOverview = makeBaseOverview({
    ...pendingOverview,
    kycTier: 'TIER_3',
    enrollments: [
      {
        ...pendingOverview.enrollments[0],
        status: 'APPROVED_PRE_ACCESS',
        reviewedBy: 'compliance-admin',
        reviewedAt: '2026-12-17T14:00:00.000Z',
        reviewNotes: 'Tier 3 KYC verified; pre-access approved.',
      },
    ],
  });

  const approvedKpis = summarizeWealthOverviewKpis(approvedOverview);
  assert.equal(approvedKpis.enrollmentHeadline, '1 of 3 Cleared');
  assert.equal(approvedKpis.approvedProgramCount, 1);
  assert.equal(approvedKpis.pendingProgramCount, 0);
});

test('buildProgramEligibilityList enforces suitability prerequisite, Tier 2 apply gate, and Digital Assets Tier 3 approval notice', () => {
  // Tier 1 user without suitability
  const tier1Overview = makeBaseOverview({ kycTier: 'TIER_1', investorProfile: null });
  const tier1Programs = buildProgramEligibilityList(tier1Overview);
  for (const prog of tier1Programs) {
    assert.equal(prog.canSubmit, false);
    assert.match(prog.blockingReason || '', /Suitability Assessment/i);
  }

  // Tier 1 user WITH suitability still blocked by Tier 2 KYC gate
  const tier1WithProfile = makeBaseOverview({
    kycTier: 'TIER_1',
    investorProfile: {
      userId: 'usr-1',
      riskTolerance: 'BALANCED',
      investmentHorizon: 'MEDIUM_TERM',
      annualIncomeBand: '5M_TO_20M_NGN',
      sourceOfWealth: 'Employed salary',
      experienceLevel: 'INTERMEDIATE',
      pepDeclaration: false,
      sanctionsAttested: true,
      suitabilityScore: 62,
      riskProfileLabel: 'Balanced Multi-Asset',
      assessedAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
    },
  });
  const tier1Blocked = buildProgramEligibilityList(tier1WithProfile);
  for (const prog of tier1Blocked) {
    assert.equal(prog.canSubmit, false);
    assert.equal(prog.requiresKycUpgrade, true);
    assert.equal(prog.nextRequiredTier, 'TIER_2');
  }

  // Tier 2 user with pending Digital Assets enrollment gets Tier 3 approval guidance
  const tier2PendingDigital = makeBaseOverview({
    ...tier1WithProfile,
    kycTier: 'TIER_2',
    enrollments: [
      {
        id: 'enr-da',
        reference: 'WLT-DA-01',
        userId: 'usr-1',
        programCode: 'DIGITAL_ASSETS',
        programName: 'Regulated Digital Assets',
        status: 'PENDING_COMPLIANCE',
        kycTierAtSubmission: 'TIER_2',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'NGN',
        objectives: 'Tracking regulated digital asset custody access.',
        disclosureVersion: 'DA-2026-V1',
        riskDisclosureAcceptedAt: '2026-12-15T12:00:00.000Z',
        reviewedBy: null,
        reviewedAt: null,
        reviewNotes: null,
        createdAt: '2026-12-15T12:00:00.000Z',
        updatedAt: '2026-12-15T12:00:00.000Z',
      },
    ],
  });
  const tier2List = buildProgramEligibilityList(tier2PendingDigital);
  const digital = tier2List.find((p) => p.program.code === 'DIGITAL_ASSETS');
  const fx = tier2List.find((p) => p.program.code === 'MULTI_CURRENCY_FX');

  assert.ok(digital);
  assert.equal(digital.isPending, true);
  assert.equal(digital.canSubmit, false);
  assert.equal(digital.requiresKycUpgrade, true);
  assert.equal(digital.nextRequiredTier, 'TIER_3');
  assert.match(digital.blockingReason || '', /Tier 3/i);

  assert.ok(fx);
  assert.equal(fx.canSubmit, true);
  assert.equal(fx.statusLabel, 'Not Requested');
});

test('suitability and enrollment draft validators enforce exact backend constraints and dirty-state tracking', () => {
  const initialDraft = createInitialSuitabilityDraft(null);
  const initialValidation = validateSuitabilityDraft(initialDraft);
  assert.equal(initialValidation.isValid, false);
  assert.ok(initialValidation.errors.sourceOfWealth);
  assert.ok(initialValidation.errors.sanctionsAttested);
  assert.equal(hasSuitabilityDraftChanges(initialDraft, null), false);

  const validDraft = {
    ...initialDraft,
    sourceOfWealth: 'Corporate treasury salary',
    sanctionsAttested: true,
  };
  const validResult = validateSuitabilityDraft(validDraft);
  assert.equal(validResult.isValid, true);
  assert.equal(validResult.completionPercent, 100);
  assert.equal(hasSuitabilityDraftChanges(validDraft, null), true);

  const invalidEnrollment = validateEnrollmentDraft({
    intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
    fundingCurrencyPreference: 'NGN',
    objectives: 'Short',
    riskDisclosureAccepted: false,
  });
  assert.equal(invalidEnrollment.isValid, false);
  assert.ok(invalidEnrollment.errors.objectives);
  assert.ok(invalidEnrollment.errors.riskDisclosureAccepted);

  const validEnrollment = validateEnrollmentDraft({
    intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
    fundingCurrencyPreference: 'NGN',
    objectives: 'Long-term cross-border treasury diversification.',
    riskDisclosureAccepted: true,
  });
  assert.equal(validEnrollment.isValid, true);
});

test('filterAndEnrichWatchlistAssets supports search, category, watchlist-only filtering, and never attaches live prices', () => {
  const overview = makeBaseOverview({
    watchlist: [
      {
        userId: 'usr-1',
        instrumentCode: 'USDC_REGULATED_VAULT',
        note: 'Stablecoin custody check',
        createdAt: '2026-12-16T08:00:00.000Z',
      },
    ],
  });

  const allAssets = filterAndEnrichWatchlistAssets(overview);
  assert.equal(allAssets.length, 4);
  // Watchlisted asset surfaces first
  assert.equal(allAssets[0].instrument.code, 'USDC_REGULATED_VAULT');
  assert.equal(allAssets[0].isWatchlisted, true);
  assert.equal(allAssets[0].watchlistItem?.note, 'Stablecoin custody check');
  for (const item of allAssets) {
    assert.equal(item.pricingStatusLabel, 'Reference only — no live feed');
  }

  const digitalOnly = filterAndEnrichWatchlistAssets(overview, {
    category: 'REGULATED_DIGITAL_ASSETS',
  });
  assert.equal(digitalOnly.length, 2);

  const watchlistOnly = filterAndEnrichWatchlistAssets(overview, {
    watchlistOnly: true,
  });
  assert.equal(watchlistOnly.length, 1);
  assert.equal(watchlistOnly[0].instrument.symbol, 'USDC');

  const searchByNote = filterAndEnrichWatchlistAssets(overview, {
    searchQuery: 'Stablecoin custody',
  });
  assert.equal(searchByNote.length, 1);
  assert.equal(searchByNote[0].instrument.code, 'USDC_REGULATED_VAULT');
});

test('buildWealthActivityFeed derives chronological server-recorded events only and filters cleanly', () => {
  assert.deepEqual(buildWealthActivityFeed(null), []);
  assert.deepEqual(buildWealthActivityFeed(makeBaseOverview()), []);

  const overview = makeBaseOverview({
    investorProfile: {
      userId: 'usr-1',
      riskTolerance: 'BALANCED',
      investmentHorizon: 'MEDIUM_TERM',
      annualIncomeBand: '5M_TO_20M_NGN',
      sourceOfWealth: 'Consulting income',
      experienceLevel: 'INTERMEDIATE',
      pepDeclaration: false,
      sanctionsAttested: true,
      suitabilityScore: 64,
      riskProfileLabel: 'Balanced Multi-Asset',
      assessedAt: '2026-12-14T10:00:00.000Z',
      updatedAt: '2026-12-14T10:00:00.000Z',
    },
    enrollments: [
      {
        id: 'enr-fx',
        reference: 'WLT-FX-77',
        userId: 'usr-1',
        programCode: 'MULTI_CURRENCY_FX',
        programName: 'Multi-Currency FX Treasury',
        status: 'APPROVED_PRE_ACCESS',
        kycTierAtSubmission: 'TIER_2',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'Future USD treasury readiness.',
        disclosureVersion: 'FX-2026-V1',
        riskDisclosureAcceptedAt: '2026-12-15T10:00:00.000Z',
        reviewedBy: 'admin-1',
        reviewedAt: '2026-12-16T15:00:00.000Z',
        reviewNotes: 'KYC Tier 2 confirmed.',
        createdAt: '2026-12-15T10:00:00.000Z',
        updatedAt: '2026-12-16T15:00:00.000Z',
      },
    ],
    watchlist: [
      {
        userId: 'usr-1',
        instrumentCode: 'BTC_INSTITUTIONAL_CUSTODY',
        note: null,
        createdAt: '2026-12-17T09:00:00.000Z',
      },
    ],
  });

  const events = buildWealthActivityFeed(overview);
  assert.equal(events.length, 4);
  // Newest first: watchlist (Dec 17) -> review (Dec 16) -> submit (Dec 15) -> suitability (Dec 14)
  assert.equal(events[0].category, 'WATCHLIST');
  assert.equal(events[1].category, 'ENROLLMENT');
  assert.equal(events[1].reference, 'WLT-FX-77');
  assert.equal(events[3].category, 'SUITABILITY');

  const filteredByRef = filterWealthActivityFeed(events, { searchQuery: 'WLT-FX-77' });
  assert.equal(filteredByRef.length, 2);

  const watchlistEvents = filterWealthActivityFeed(events, { category: 'WATCHLIST' });
  assert.equal(watchlistEvents.length, 1);
});

test('readiness progress and transparency matrices expose explicit non-connected capabilities', () => {
  const readiness = getWealthReadinessProgress(makeBaseOverview());
  assert.equal(readiness.totalSteps, 4);
  assert.equal(readiness.completedSteps, 1); // Tier 2 KYC met
  assert.equal(readiness.percent, 25);

  assert.ok(WEALTH_CONCEPT_DISTINCTIONS.length >= 5);
  assert.ok(WEALTH_RISK_DISCLOSURES.length >= 5);
  assert.ok(
    WEALTH_CAPABILITY_MATRIX.some(
      (item) => item.status === 'NOT_CONNECTED' && /pricing/i.test(item.title)
    )
  );
  assert.ok(
    WEALTH_CAPABILITY_MATRIX.some(
      (item) => item.status === 'NOT_CONNECTED' && /buy\/sell|custody/i.test(item.title)
    )
  );
});

test('Wealth workspace components render honest copy, 4 overview KPIs, and live pricing unavailability disclosure', () => {
  const overview = makeBaseOverview();
  const kpiSummary = summarizeWealthOverviewKpis(overview);

  const kpiHtml = renderToStaticMarkup(
    React.createElement(WealthOverviewKpiGrid, {
      summary: kpiSummary,
      kycTier: overview.kycTier,
    })
  );
  assert.match(kpiHtml, /Suitability Status/);
  assert.match(kpiHtml, /Risk Profile/);
  assert.match(kpiHtml, /Wealth Enrollment Status/);
  assert.match(kpiHtml, /Watchlisted Assets/);

  const overviewHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(WealthOverviewSection, {
        overview,
        formatNgnKobo: formatKoboToNgn,
        onNavigateTab: () => undefined,
      })
    )
  );
  assert.match(overviewHtml, /Live digital asset market pricing is not currently connected\./);
  assert.match(overviewHtml, /Not Active \(₦0\.00\)/);

  const watchlistHtml = renderToStaticMarkup(
    React.createElement(DigitalAssetWatchlistSection, {
      overview,
      pendingInstrumentCode: null,
      onAddWatchlist: async () => true,
      onRemoveWatchlist: async () => true,
    })
  );
  assert.match(watchlistHtml, new RegExp(WEALTH_WORKSPACE_COPY.livePricingNotice.replace('.', '\\.')));
  assert.match(watchlistHtml, /No Live Price Feed/);
  assert.match(watchlistHtml, /Bitcoin Institutional Custody Reference/);

  const suitabilityHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(WealthSuitabilitySection, {
        overview,
        isSavingSuitability: false,
        isSubmittingEnrollment: false,
        onSaveSuitability: async () => true,
        onSubmitEnrollment: async () => true,
      })
    )
  );
  assert.match(suitabilityHtml, /Investor Suitability Not Yet Completed/);
  assert.match(suitabilityHtml, /AML &amp; Sanctions Attestation/);

  const riskHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(WealthRiskAndCapabilitiesSection, {
        kycTier: overview.kycTier,
        suitabilityCompleted: false,
      })
    )
  );
  assert.match(riskHtml, /Available Capabilities vs\. Future Integrations/);
  assert.match(riskHtml, /Digital Asset &amp; Cross-Border Risk Disclosures/);

  const emptyActivityHtml = renderToStaticMarkup(
    React.createElement(WealthActivitySection, {
      overview,
      onStartSuitability: () => undefined,
    })
  );
  assert.match(emptyActivityHtml, /No Wealth Activity Recorded Yet/);

  const pageHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          RouterProvider,
          null,
          React.createElement(WealthFoundationPage)
        )
      )
    )
  );
  // AppShell renders its authenticated portal loading gate during initial SSR hydration
  assert.match(pageHtml, /Loading Beyond Financials Portal/);
  assert.equal(WEALTH_WORKSPACE_COPY.pageTitle, 'Wealth & Digital Assets');
  assert.equal(
    WEALTH_WORKSPACE_COPY.pageSubtitle,
    'A transparent overview of your wealth profile, suitability status, and digital asset interests.'
  );
});

test('buildWealthProfileSummary and WealthProfileSection clearly present suitability status, server risk classification, and enrollment requirements with design tokens', () => {
  const unassessedTier1 = makeBaseOverview({ kycTier: 'TIER_1', investorProfile: null });
  const unassessedSummary = buildWealthProfileSummary(unassessedTier1);

  assert.equal(unassessedSummary.suitability.isCompleted, false);
  assert.equal(unassessedSummary.suitability.statusLabel, 'Assessment Required');
  assert.equal(unassessedSummary.riskClassification.isAssessed, false);
  assert.equal(unassessedSummary.riskClassification.score, null);
  assert.equal(unassessedSummary.riskClassification.profileLabel, 'Not Yet Classified');
  assert.equal(unassessedSummary.enrollmentRequirements.metCount, 0);
  assert.equal(unassessedSummary.enrollmentRequirements.totalCount, 3);
  assert.equal(unassessedSummary.enrollmentRequirements.readinessLabel, 'Action Required');
  assert.equal(unassessedSummary.enrollmentRequirements.programs.length, 3);

  const assessedTier2 = makeBaseOverview({
    kycTier: 'TIER_2',
    investorProfile: {
      userId: 'usr-9',
      riskTolerance: 'GROWTH',
      investmentHorizon: 'LONG_TERM',
      annualIncomeBand: '20M_TO_50M_NGN',
      sourceOfWealth: 'Audited operating income',
      experienceLevel: 'EXPERIENCED',
      pepDeclaration: false,
      sanctionsAttested: true,
      suitabilityScore: 86,
      riskProfileLabel: 'Growth & Global Diversified',
      assessedAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-18T11:30:00.000Z',
    },
  });
  const assessedSummary = buildWealthProfileSummary(assessedTier2);

  assert.equal(assessedSummary.suitability.isCompleted, true);
  assert.equal(assessedSummary.suitability.statusLabel, 'Completed');
  assert.equal(assessedSummary.suitability.sanctionsAttested, true);
  assert.equal(assessedSummary.riskClassification.profileLabel, 'Growth & Global Diversified');
  assert.equal(assessedSummary.riskClassification.score, 86);
  assert.equal(assessedSummary.riskClassification.scoreDisplay, '86 / 100');
  assert.equal(assessedSummary.riskClassification.riskToleranceLabel, 'Growth');
  assert.equal(assessedSummary.riskClassification.experienceLevelLabel, 'Experienced');
  assert.equal(assessedSummary.enrollmentRequirements.metCount, 2);
  assert.equal(assessedSummary.enrollmentRequirements.readinessLabel, 'Eligible to Apply');

  const tier3Summary = buildWealthProfileSummary({ ...assessedTier2, kycTier: 'TIER_3' });
  assert.equal(tier3Summary.enrollmentRequirements.metCount, 3);
  assert.equal(tier3Summary.enrollmentRequirements.readinessLabel, 'All Requirements Met');

  const assessedHtml = renderToStaticMarkup(
    React.createElement(
      RouterProvider,
      null,
      React.createElement(WealthProfileSection, {
        overview: assessedTier2,
        onEditSuitability: () => undefined,
        showProgramMatrix: true,
      })
    )
  );

  assert.match(assessedHtml, /Suitability Status/);
  assert.match(assessedHtml, /Risk Classification/);
  assert.match(assessedHtml, /Enrollment Requirements/);
  assert.match(assessedHtml, /Growth &amp; Global Diversified/);
  assert.match(assessedHtml, /86 \/ 100/);
  assert.match(assessedHtml, /Audited operating income/);
  assert.match(assessedHtml, /Program Eligibility &amp; KYC Gate Matrix/);
  assert.match(assessedHtml, /Tier 3 required for approval/);
  assert.match(assessedHtml, /--bf-surface-card/);
  assert.match(assessedHtml, /--bf-space-card/);
  assert.match(assessedHtml, /role="meter"/);
});
