import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Permission, UserRole } from '../types/auth';
import {
  AdminOverviewInput,
  buildAdminOverviewSummary,
  getVisibleAdminNavGroups,
  resolveAdminAccess,
} from './adminViewModel';
import { RouterProvider } from '../router/Router';
import { ThemeProvider } from '../providers/ThemeProvider';
import { AuthProvider } from '../providers/AuthProvider';
import { AdminShell } from '../components/admin/AdminShell';
import { LeadAnalyticsDashboard } from '../components/admin/LeadAnalyticsDashboard';
import { AdminAuditView } from '../components/admin/AdminAuditView';
import { AdminContactsPanel } from '../components/admin/AdminContactsPanel';
import { SecurityAuditConsole } from '../components/admin/SecurityAuditConsole';

function createEmptyOverviewInput(
  access: ReturnType<typeof resolveAdminAccess>,
  status: 'idle' | 'forbidden' = 'forbidden'
): AdminOverviewInput {
  return {
    access,
    leads: { status, data: null },
    contacts: { status, data: null },
    kyc: { status, data: null },
    wealth: { status, data: null },
    trialBalance: { status, data: null },
    payouts: { status, data: null },
    bills: { status, data: null },
    investments: { status, data: null },
    loans: { status, data: null },
    securityDenials: { status, count: null },
  };
}

const ZERO_INTERESTS = {
  BANKING: 0,
  LOANS: 0,
  SAVINGS: 0,
  PAYMENTS: 0,
  INVESTMENTS: 0,
  CRYPTO: 0,
  MERCHANTS: 0,
  AGENTS: 0,
  OTHER: 0,
};

test('resolveAdminAccess & getVisibleAdminNavGroups enforce role-scoped navigation visibility', () => {
  // 1. Compliance Officer sees Command (Overview) + Compliance (KYC, Wealth) only
  const complianceAccess = resolveAdminAccess(
    { roles: [UserRole.COMPLIANCE], permissions: [Permission.KYC_REVIEW] },
    false
  );
  assert.equal(complianceAccess.hasAnyAdminAccess, true);
  assert.equal(complianceAccess.canAccessKyc, true);
  assert.equal(complianceAccess.canAccessWealth, true);
  assert.equal(complianceAccess.canAccessLedger, false);
  assert.equal(complianceAccess.canAccessLoans, false);
  assert.equal(complianceAccess.canAccessLeads, false);
  assert.equal(complianceAccess.canAccessSecurityAudit, false);
  assert.equal(complianceAccess.primaryRoleLabel, 'Compliance Officer');

  const complianceGroups = getVisibleAdminNavGroups(complianceAccess);
  const complianceIds = complianceGroups.flatMap((g) => g.items.map((i) => i.id));
  assert.deepEqual(complianceIds, ['overview', 'kyc', 'wealth']);

  // 2. Finance Officer sees Overview + Ledger + Loans only
  const financeAccess = resolveAdminAccess(
    {
      roles: [UserRole.FINANCE],
      permissions: [Permission.TRANSACTION_REVIEW, Permission.LOAN_REVIEW],
    },
    false
  );
  const financeIds = getVisibleAdminNavGroups(financeAccess).flatMap((g) =>
    g.items.map((i) => i.id)
  );
  assert.deepEqual(financeIds, ['overview', 'ledger', 'loans']);

  // 3. Super Admin sees all 9 desks across all 4 groups (including Staff & Access)
  const superAdminAccess = resolveAdminAccess(
    {
      roles: [UserRole.SUPER_ADMIN],
      permissions: [Permission.SECURITY_AUDIT_VIEW, Permission.ADMIN_MANAGE],
    },
    false
  );
  const superAdminGroups = getVisibleAdminNavGroups(superAdminAccess);
  assert.equal(superAdminGroups.length, 4);
  assert.deepEqual(
    superAdminGroups.flatMap((g) => g.items.map((i) => i.id)),
    ['overview', 'kyc', 'wealth', 'ledger', 'loans', 'leads', 'contacts', 'security', 'staff']
  );
  assert.equal(superAdminAccess.canAccessStaff, true);
  assert.equal(superAdminAccess.canManageStaff, true);

  // 4. Standard customer has zero admin desks
  const customerAccess = resolveAdminAccess(
    { roles: [UserRole.CUSTOMER], permissions: [] },
    false
  );
  assert.equal(customerAccess.hasAnyAdminAccess, false);
  assert.equal(customerAccess.accessibleDeskCount, 0);
  assert.equal(customerAccess.canAccessStaff, false);

  // 5. Access key session grants operational visibility in key mode but NEVER Staff & Access
  const keyAccess = resolveAdminAccess(null, true);
  assert.equal(keyAccess.hasAnyAdminAccess, true);
  assert.equal(keyAccess.isAdminKeyMode, true);
  assert.equal(keyAccess.primaryRoleLabel, 'Access Key Session');
  assert.equal(keyAccess.canAccessStaff, false);
  assert.equal(keyAccess.canManageStaff, false);
});

test('buildAdminOverviewSummary returns null totals (never fabricated zeros) when endpoints are forbidden or unloaded', () => {
  const access = resolveAdminAccess({ roles: [UserRole.CUSTOMER], permissions: [] }, false);
  const summary = buildAdminOverviewSummary(createEmptyOverviewInput(access, 'forbidden'));

  assert.equal(summary.totalPendingActions, null);
  assert.equal(summary.pendingActionDesksCounted, 0);
  assert.equal(summary.reconciliationHealth.allCheckedReconciled, null);
  assert.equal(summary.reconciliationHealth.checksTotal, 0);
  assert.equal(summary.alerts.length, 0);
});

test('buildAdminOverviewSummary aggregates real cross-desk pending queues, reconciliation checks, and operational alerts', () => {
  const access = resolveAdminAccess(
    { roles: [UserRole.SUPER_ADMIN], permissions: [Permission.SECURITY_AUDIT_VIEW] },
    false
  );

  const summary = buildAdminOverviewSummary({
    access,
    leads: {
      status: 'loaded',
      data: {
        totalLeads: 120,
        newLeads: 35,
        contactedLeads: 25,
        qualifiedLeads: 30,
        convertedLeads: 20,
        unsubscribedLeads: 10,
        byInterest: { ...ZERO_INTERESTS, BANKING: 60 },
        bySource: { HOMEPAGE: 80 },
        bySegment: { individual: 100, sme: 20 },
        recentDailyTrend: [],
        lastUpdated: '2026-06-03T12:00:00.000Z',
      },
    },
    contacts: {
      status: 'loaded',
      data: [
        {
          id: 'BF-CNT-1',
          firstName: 'Ada',
          lastName: 'Okafor',
          email: 'ada@example.com',
          category: 'PARTNERSHIPS',
          subject: 'Treasury API',
          message: 'Looking to integrate.',
          status: 'PENDING_REVIEW',
          submittedAt: '2026-06-01T10:00:00.000Z',
        },
        {
          id: 'BF-CNT-2',
          firstName: 'Chidi',
          lastName: 'Bello',
          email: 'chidi@example.com',
          category: 'SUPPORT',
          subject: 'Statement help',
          message: 'Follow up needed.',
          status: 'ROUTED',
          submittedAt: '2026-06-02T10:00:00.000Z',
        },
        {
          id: 'BF-CNT-3',
          firstName: 'Tola',
          lastName: 'Ade',
          email: 'tola@example.com',
          category: 'GENERAL',
          message: 'Resolved issue.',
          status: 'RESOLVED',
          submittedAt: '2026-06-03T10:00:00.000Z',
        },
      ],
    },
    kyc: {
      status: 'loaded',
      data: {
        total: 20,
        notStarted: 2,
        inProgress: 2,
        pendingReview: 4,
        approved: 10,
        resubmissionRequired: 1,
        rejected: 1,
        byTier: { TIER_0: 2, TIER_1: 6, TIER_2: 8, TIER_3: 4 },
      },
    },
    wealth: {
      status: 'loaded',
      data: {
        total: 10,
        pendingReview: 2,
        approved: 6,
        resubmissionRequired: 1,
        declined: 1,
      },
    },
    trialBalance: {
      status: 'loaded',
      data: {
        currency: 'NGN',
        generatedAt: '2026-06-03T12:00:00.000Z',
        isBalanced: true,
        totalDebitsKobo: 500_000_000,
        totalCreditsKobo: 500_000_000,
        discrepancyKobo: 0,
        totalsByTypeKobo: {
          ASSET: 250_000_000,
          LIABILITY: 245_000_000,
          REVENUE: 5_000_000,
          EXPENSE: 0,
        },
        accountingEquationDeltaKobo: 0,
        totalPostedTransactions: 42,
        totalCustomerWallets: 15,
        totalCustomerLiabilityKobo: 240_000_000,
        systemAccounts: [],
      },
    },
    payouts: {
      status: 'loaded',
      data: {
        payouts: [
          {
            id: 'po-1',
            reference: 'BF-PO-001',
            userId: 'u-1',
            walletAccountId: 'w-1',
            walletAccountNumber: '0123456789',
            bankCode: '058',
            bankName: 'GTBank',
            destinationAccountNumber: '0123456789',
            destinationAccountName: 'Ada Okafor',
            currency: 'NGN',
            amountKobo: 500_000,
            feeKobo: 5_000,
            narration: 'External withdrawal',
            status: 'PENDING_REVIEW',
            holdTransactionId: 'tx-hold-1',
            settlementTransactionId: null,
            externalReference: null,
            reviewedBy: null,
            reviewedAt: null,
            rejectionReason: null,
            createdAt: '2026-06-03T10:00:00.000Z',
            updatedAt: '2026-06-03T10:00:00.000Z',
          },
        ],
        savingsReconciliation: {
          vaultSumKobo: 10_000_000,
          custodyGlKobo: 10_000_000,
          deltaKobo: 0,
          isReconciled: true,
        },
      },
    },
    bills: {
      status: 'loaded',
      data: {
        totalCompletedCount: 5,
        totalRefundedCount: 0,
        totalBillVolumeKobo: 2_500_000,
        totalFeesEarnedKobo: 25_000,
        billSettlementGlKobo: 2_500_000,
        isReconciled: true,
        bills: [],
      },
    },
    investments: {
      status: 'loaded',
      data: {
        activePositionCount: 2,
        redeemedPositionCount: 1,
        totalActivePrincipalKobo: 20_000_000,
        totalRealizedYieldKobo: 1_000_000,
        custodyGlKobo: 19_000_000, // Deliberate variance to verify critical alert
        yieldExpenseGlKobo: 1_000_000,
        isReconciled: false,
        positions: [],
      },
    },
    loans: {
      status: 'loaded',
      data: {
        generatedAt: '2026-06-03T12:00:00.000Z',
        counts: {
          total: 6,
          pendingReview: 3,
          active: 2,
          repaid: 1,
          rejected: 0,
        },
        totals: {
          totalDisbursedPrincipalKobo: 15_000_000,
          totalPrincipalOutstandingKobo: 10_000_000,
          totalInterestOutstandingKobo: 800_000,
          totalInterestCollectedKobo: 500_000,
          totalOriginationFeesKobo: 150_000,
        },
        reconciliation: {
          loansReceivableGlKobo: 10_000_000,
          activeLoansPrincipalSumKobo: 10_000_000,
          discrepancyKobo: 0,
          isReconciled: true,
          interestIncomeGlKobo: 500_000,
        },
        loans: [],
      },
    },
    securityDenials: { status: 'loaded', count: 2 },
  });

  // Pending breakdown: KYC (4) + Wealth (2) + Payouts (1) + Loans (3) + Open Contacts (2) = 12
  assert.equal(summary.totalPendingActions, 12);
  assert.equal(summary.pendingActionDesksCounted, 5);
  assert.deepEqual(summary.pendingBreakdown, {
    kyc: 4,
    wealth: 2,
    payouts: 1,
    loans: 3,
    contacts: 2,
  });

  // Reconciliation: 4 of 5 passed, Investments variance flagged
  assert.equal(summary.reconciliationHealth.checksTotal, 5);
  assert.equal(summary.reconciliationHealth.checksPassed, 4);
  assert.equal(summary.reconciliationHealth.allCheckedReconciled, false);
  assert.equal(summary.reconciliationHealth.issues.length, 1);

  // Critical alerts surface first
  const alertIds = summary.alerts.map((a) => a.id);
  assert.ok(alertIds.includes('gl-reconciliation-alert'));
  assert.ok(alertIds.includes('security-denials-alert'));
  assert.ok(alertIds.includes('kyc-queue-alert'));
  assert.ok(alertIds.includes('payout-queue-alert'));
  assert.ok(alertIds.includes('loans-queue-alert'));
  assert.ok(alertIds.includes('wealth-queue-alert'));
  assert.ok(alertIds.includes('contacts-queue-alert'));
  assert.equal(summary.alerts[0].severity, 'critical');
});

test('Phase 11 AdminShell and redesigned admin workspace components render cleanly in SSR with standardized KpiGrid markup', () => {
  const shellHtml = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        RouterProvider,
        null,
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            AdminShell,
            {
              activeDesk: 'overview',
              title: 'Admin Overview',
              subtitle: 'Live cross-desk operations',
              hasAdminKey: true,
              badgeCounts: { pendingKyc: 3, pendingPayouts: 2 },
            },
            React.createElement('div', null, 'Overview Body')
          )
        )
      )
    )
  );
  assert.match(shellHtml, /Admin Overview/);
  assert.match(shellHtml, /Overview Body/);
  assert.match(shellHtml, /Access Key Session/);

  const leadsAnalyticsHtml = renderToStaticMarkup(
    React.createElement(LeadAnalyticsDashboard, {
      summary: {
        totalLeads: 48,
        newLeads: 16,
        contactedLeads: 12,
        qualifiedLeads: 10,
        convertedLeads: 8,
        unsubscribedLeads: 2,
        byInterest: { ...ZERO_INTERESTS, BANKING: 20, SAVINGS: 18 },
        bySource: { HOMEPAGE: 30, REFERRAL: 18 },
        bySegment: { individual: 48 },
        recentDailyTrend: [],
        lastUpdated: '2026-06-03T12:00:00.000Z',
      },
      isLoading: false,
    })
  );
  assert.match(leadsAnalyticsHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(leadsAnalyticsHtml, /Total Waitlist Leads/);
  assert.match(leadsAnalyticsHtml, /bg-\[#001B40\]/);

  const contactsHtml = renderToStaticMarkup(
    React.createElement(AdminContactsPanel, {
      getAuthHeaders: () => ({}),
      hasAdminCredential: true,
      onRequireAuth: () => {},
    })
  );
  assert.match(contactsHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(contactsHtml, /Total Enquiries/);

  const securityHtml = renderToStaticMarkup(
    React.createElement(SecurityAuditConsole, {
      getAuthHeaders: () => ({}),
      hasAdminCredential: true,
      onRequireAuth: () => {},
    })
  );
  assert.match(securityHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/);
  assert.match(securityHtml, /Loaded Security Events/);

  const auditHtml = renderToStaticMarkup(
    React.createElement(AdminAuditView, {
      logs: [
        {
          id: 'aud-1',
          timestamp: '2026-06-03T10:00:00.000Z',
          action: 'LEAD_STATUS_UPDATED',
          actor: 'ADMIN_USER',
          targetId: 'BF-LEAD-1',
          level: 'INFO',
        },
      ],
      isLoading: false,
    })
  );
  assert.match(auditHtml, /LEAD_STATUS_UPDATED/);
  assert.match(auditHtml, /ADMIN_USER/);
});
