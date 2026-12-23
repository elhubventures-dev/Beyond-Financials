import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';
import {
  EmailTransportPayload,
  resetEmailStateForTests,
  setEmailTransportForTests,
} from '../services/emailService';
import { customerNotificationStore } from '../services/customerNotificationStore';
import { wealthStore } from '../services/wealthStore';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-step8-wealth-key-2026';

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString('base64');
const VALID_JPEG_BASE64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
]).toString('base64');
const VALID_PDF_BASE64 = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'utf8').toString('base64');

async function startServer() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function reqJson(
  baseUrl: string,
  path: string,
  options?: { method?: string; body?: unknown; headers?: Record<string, string> }
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as any;
  return { status: res.status, headers: res.headers, json };
}

async function registerCustomer(baseUrl: string, email: string, firstName: string, lastName: string) {
  const reg = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348035559922',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
      termsAccepted: true,
    },
  });
  assert.equal(reg.status, 201, `Register failed: ${JSON.stringify(reg.json)}`);
  return {
    userId: reg.json.data.user.id as string,
    token: reg.json.data.session.sessionId as string,
    email,
  };
}

test('Step 8: Unified Wealth Portfolio, Multi-Currency Reference Reporting, Compliance-Gated Onboarding & Tier 3 Digital Assets Gate', async () => {
  resetEmailStateForTests();
  customerNotificationStore.resetForTests();
  wealthStore.resetForTests();

  const sentEmails: EmailTransportPayload[] = [];
  setEmailTransportForTests({
    async send(payload) {
      sentEmails.push(payload);
      return { ok: true, id: `wmsg_${sentEmails.length}` };
    },
  });

  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.wealth.${suffix}@example.com`, 'Alice', 'Danladi');
    const bob = await registerCustomer(baseUrl, `bob.wealth.${suffix}@example.com`, 'Bob', 'Eze');
    const officer = await registerCustomer(baseUrl, `officer.wealth.${suffix}@example.com`, 'Ada', 'Compliance');

    const officerUser = await userStore.findById(officer.userId);
    assert.ok(officerUser);
    officerUser.roles.push(UserRole.COMPLIANCE, UserRole.FINANCE);
    officerUser.permissions = RbacService.getPermissionsForRoles(officerUser.roles);

    // 1. Health endpoint exposes wealthFoundationEnabled
    const health = await reqJson(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.operational.wealthFoundationEnabled, true);

    // 2. Fail-closed auth & RBAC checks
    assert.equal((await reqJson(baseUrl, '/api/wealth/overview')).status, 401);
    assert.equal((await reqJson(baseUrl, '/api/admin/wealth/enrollments')).status, 401);
    const nonComplianceAdmin = await reqJson(baseUrl, '/api/admin/wealth/enrollments', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(nonComplianceAdmin.status, 403);

    // 3. Complete Tier 1 KYC & activate NGN wallet for Alice
    const tier1 = await reqJson(baseUrl, '/api/kyc/tier-1', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        dateOfBirth: '1990-03-11',
        gender: 'FEMALE',
        residentialAddress: '14 Glover Road, Ikoyi',
        city: 'Lagos',
        state: 'Lagos',
        nationality: 'NG',
        occupation: 'Managing Partner',
        sourceOfFunds: 'SALARY',
      },
    });
    assert.equal(tier1.status, 200);

    const prov = await reqJson(baseUrl, '/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(prov.status, 201);

    // 4. Fund Alice with ₦150,000, allocate ₦40,000 to Savings Vault, ₦50,000 to Money Market Fund
    const fund = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${officer.token}`,
        'Idempotency-Key': `fund-wealth-${suffix}`,
      },
      body: {
        userId: alice.userId,
        amountNgn: 150000,
        narration: 'Wealth foundation funding',
        externalReference: `NIP-WLT-${suffix}`,
      },
    });
    assert.equal(fund.status, 201);

    const vaultRes = await reqJson(baseUrl, '/api/savings/vaults', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        name: 'Emergency Reserve',
        vaultType: 'FLEXIBLE',
        targetAmountNgn: 100000,
      },
    });
    assert.equal(vaultRes.status, 201);
    const vaultId = vaultRes.json.data.vault.id as string;

    const depRes = await reqJson(baseUrl, `/api/savings/vaults/${vaultId}/deposit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `dep-wealth-${suffix}`,
      },
      body: { amountNgn: 40000 },
    });
    assert.equal(depRes.status, 201);

    const prevCapitalMarketsFlag = process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
    process.env.CAPITAL_MARKETS_EXECUTION_ENABLED = 'true';
    let invRes;
    try {
      invRes = await reqJson(baseUrl, '/api/investments/subscribe', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${alice.token}`,
          'Idempotency-Key': `inv-wealth-${suffix}`,
        },
        body: {
          instrumentCode: 'MMF_NGN_LIQUID',
          amountNgn: 50000,
          riskDisclosureAccepted: true,
        },
      });
    } finally {
      if (prevCapitalMarketsFlag === undefined) {
        delete process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
      } else {
        process.env.CAPITAL_MARKETS_EXECUTION_ENABLED = prevCapitalMarketsFlag;
      }
    }
    assert.equal(invRes.status, 201);

    // 5. Verify unified portfolio aggregation & indicative FX equivalents
    const overview1 = await reqJson(baseUrl, '/api/wealth/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(overview1.status, 200);
    assert.equal(overview1.headers.get('cache-control'), 'no-store, private');
    const p = overview1.json.data.portfolio;
    assert.equal(p.walletCashKobo, 6_000_000);
    assert.equal(p.savingsVaultsKobo, 4_000_000);
    assert.equal(p.fixedIncomePrincipalKobo, 5_000_000);
    assert.equal(p.totalAssetsKobo, 15_000_000);
    assert.equal(p.netWealthKobo, 15_000_000);
    assert.equal(p.indicativeEquivalents.length, 3);
    assert.equal(p.allocations.find((a: any) => a.sleeve === 'WALLET_CASH').sharePercent, 40);
    assert.equal(p.allocations.find((a: any) => a.sleeve === 'FIXED_INCOME').sharePercent, 33.3);

    // 6. Enrollment blocked before suitability profile is saved
    const noSuit = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'NGN',
        objectives: 'Holding USD reserves for overseas tuition and savings.',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(noSuit.status, 400);
    assert.equal(noSuit.json.error.code, 'SUITABILITY_REQUIRED');

    // 7. Suitability requires sanctions attestation
    const noSanctions = await reqJson(baseUrl, '/api/wealth/suitability', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        riskTolerance: 'GROWTH',
        investmentHorizon: 'LONG_TERM',
        annualIncomeBand: '20M_TO_50M_NGN',
        sourceOfWealth: 'Executive salary and regulated equity dividends',
        experienceLevel: 'EXPERIENCED',
        pepDeclaration: false,
        sanctionsAttested: false,
      },
    });
    assert.equal(noSanctions.status, 400);
    assert.equal(noSanctions.json.error.code, 'SANCTIONS_ATTESTATION_REQUIRED');

    const saveSuit = await reqJson(baseUrl, '/api/wealth/suitability', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        riskTolerance: 'GROWTH',
        investmentHorizon: 'LONG_TERM',
        annualIncomeBand: '20M_TO_50M_NGN',
        sourceOfWealth: 'Executive salary and regulated equity dividends',
        experienceLevel: 'EXPERIENCED',
        pepDeclaration: false,
        sanctionsAttested: true,
      },
    });
    assert.equal(saveSuit.status, 200);
    assert.equal(saveSuit.json.data.investorProfile.suitabilityScore, 100);
    assert.equal(saveSuit.json.data.investorProfile.riskProfileLabel, 'Growth & Global Diversified');

    // 8. Tier 1 customer blocked from Tier 2 program
    const tier1Blocked = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'Holding USD reserves for overseas tuition and savings.',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(tier1Blocked.status, 403);
    assert.equal(tier1Blocked.json.error.code, 'KYC_TIER_INSUFFICIENT');

    // 9. Alice completes Tier 2 KYC requirements (BVN + Gov ID + Selfie) & Compliance approves Tier 2
    assert.equal(
      (
        await reqJson(baseUrl, '/api/kyc/identity', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: { type: 'BVN', identityNumber: '22918473621', consentAccepted: true },
        })
      ).status,
      200
    );
    assert.equal(
      (
        await reqJson(baseUrl, '/api/kyc/documents', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: {
            documentType: 'NATIONAL_ID',
            fileName: 'national-id.png',
            mimeType: 'image/png',
            base64Data: VALID_PNG_BASE64,
          },
        })
      ).status,
      201
    );
    assert.equal(
      (
        await reqJson(baseUrl, '/api/kyc/documents', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: {
            documentType: 'SELFIE',
            fileName: 'selfie.jpg',
            mimeType: 'image/jpeg',
            base64Data: VALID_JPEG_BASE64,
          },
        })
      ).status,
      201
    );
    assert.equal(
      (
        await reqJson(baseUrl, '/api/kyc/submit', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: { targetTier: 'TIER_2' },
        })
      ).status,
      200
    );

    const upTier2 = await reqJson(baseUrl, `/api/admin/kyc/${alice.userId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: { decision: 'APPROVE_TIER_2', notes: 'Verified BVN and government ID.' },
    });
    assert.equal(upTier2.status, 200);

    // Risk disclosure acceptance is mandatory
    const noDisc = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '5M_TO_25M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'Diversifying treasury cash into USD and GBP accounts.',
        riskDisclosureAccepted: false,
      },
    });
    assert.equal(noDisc.status, 400);
    assert.equal(noDisc.json.error.code, 'RISK_DISCLOSURE_REQUIRED');

    // Submit MULTI_CURRENCY_FX & DIGITAL_ASSETS applications
    const fxEnroll = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '5M_TO_25M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'Diversifying treasury cash into USD and GBP accounts.',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(fxEnroll.status, 201);
    const fxId = fxEnroll.json.data.enrollment.id as string;

    // Duplicate enrollment blocked
    const fxDup = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '5M_TO_25M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'Duplicate application attempt.',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(fxDup.status, 409);

    const digEnroll = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'DIGITAL_ASSETS',
        intendedMonthlyVolumeBand: '1M_TO_5M_NGN',
        fundingCurrencyPreference: 'NGN',
        objectives: 'Pre-qualifying for SEC-regulated institutional USDC custody.',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(digEnroll.status, 201);
    const digId = digEnroll.json.data.enrollment.id as string;

    // 10. Compliance Officer inspects queue, requests resubmission on FX, then approves resubmission
    const queue = await reqJson(baseUrl, '/api/admin/wealth/enrollments', {
      headers: { Authorization: `Bearer ${officer.token}` },
    });
    assert.equal(queue.status, 200);
    assert.equal(queue.json.data.summary.pendingCompliance, 2);

    const resubNoNotes = await reqJson(baseUrl, `/api/admin/wealth/enrollments/${fxId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: { decision: 'REQUEST_RESUBMISSION', notes: 'Short' },
    });
    assert.equal(resubNoNotes.status, 400);

    const resubOk = await reqJson(baseUrl, `/api/admin/wealth/enrollments/${fxId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: {
        decision: 'REQUEST_RESUBMISSION',
        notes: 'Please clarify expected cross-border remittance corridors.',
      },
    });
    assert.equal(resubOk.status, 200);
    assert.equal(resubOk.json.data.enrollment.status, 'RESUBMISSION_REQUIRED');

    const fxResubmit = await reqJson(baseUrl, '/api/wealth/enrollments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        programCode: 'MULTI_CURRENCY_FX',
        intendedMonthlyVolumeBand: '5M_TO_25M_NGN',
        fundingCurrencyPreference: 'USD',
        objectives: 'UK/US tuition corridors and USD sovereign bond settlements.',
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(fxResubmit.status, 200);
    assert.equal(fxResubmit.json.data.isResubmission, true);

    const fxApprove = await reqJson(baseUrl, `/api/admin/wealth/enrollments/${fxId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: { decision: 'APPROVE_PRE_ACCESS', notes: 'Cleared under Tier 2 FX policy.' },
    });
    assert.equal(fxApprove.status, 200);
    assert.equal(fxApprove.json.data.enrollment.status, 'APPROVED_PRE_ACCESS');

    // 11. Tier 3 Hard Gate: Digital Assets approval MUST fail while Alice is Tier 2
    const digFailTier2 = await reqJson(baseUrl, `/api/admin/wealth/enrollments/${digId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: { decision: 'APPROVE_PRE_ACCESS', notes: 'Attempting approval before Tier 3.' },
    });
    assert.equal(digFailTier2.status, 409);
    assert.equal(digFailTier2.json.error.code, 'KYC_TIER_3_REQUIRED_FOR_APPROVAL');

    // Alice uploads Proof of Address & Compliance upgrades Alice to Tier 3 -> Digital Assets approval succeeds
    assert.equal(
      (
        await reqJson(baseUrl, '/api/kyc/documents', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: {
            documentType: 'UTILITY_BILL',
            fileName: 'ekedc-bill.pdf',
            mimeType: 'application/pdf',
            base64Data: VALID_PDF_BASE64,
          },
        })
      ).status,
      201
    );
    assert.equal(
      (
        await reqJson(baseUrl, '/api/kyc/submit', {
          method: 'POST',
          headers: { Authorization: `Bearer ${alice.token}` },
          body: { targetTier: 'TIER_3' },
        })
      ).status,
      200
    );

    const upTier3 = await reqJson(baseUrl, `/api/admin/kyc/${alice.userId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: { decision: 'APPROVE_TIER_3', notes: 'Proof of address verified.' },
    });
    assert.equal(upTier3.status, 200);

    const digApprove = await reqJson(baseUrl, `/api/admin/wealth/enrollments/${digId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${officer.token}` },
      body: { decision: 'APPROVE_PRE_ACCESS', notes: 'Tier 3 enhanced compliance verified.' },
    });
    assert.equal(digApprove.status, 200);
    assert.equal(digApprove.json.data.enrollment.status, 'APPROVED_PRE_ACCESS');

    assert.ok(
      sentEmails.some(
        (e) => e.to === alice.email && e.subject.includes('Compliance Cleared')
      ),
      'Expected compliance clearance email notification for Alice'
    );

    // 12. Personal Watchlist & strict per-user isolation
    const badWatch = await reqJson(baseUrl, '/api/wealth/watchlist', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { instrumentCode: 'DOES_NOT_EXIST' },
    });
    assert.equal(badWatch.status, 404);

    const addWatch = await reqJson(baseUrl, '/api/wealth/watchlist', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { instrumentCode: 'USDC_REGULATED_VAULT', note: 'Treasury reserve candidate' },
    });
    assert.equal(addWatch.status, 201);

    const bobOverview = await reqJson(baseUrl, '/api/wealth/overview', {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobOverview.status, 200);
    assert.equal(bobOverview.json.data.enrollments.length, 0);
    assert.equal(bobOverview.json.data.watchlist.length, 0);
    assert.equal(bobOverview.json.data.portfolio.totalAssetsKobo, 0);

    // 13. Real-time Dashboard Analytics (GET /api/wealth/analytics)
    assert.equal((await reqJson(baseUrl, '/api/wealth/analytics')).status, 401);

    const invalidRange = await reqJson(baseUrl, '/api/wealth/analytics?range=5Y', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(invalidRange.status, 400);
    assert.equal(invalidRange.json.error.code, 'INVALID_ANALYTICS_RANGE');

    const analytics30d = await reqJson(baseUrl, '/api/wealth/analytics?range=30D', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(analytics30d.status, 200);
    assert.equal(analytics30d.headers.get('cache-control'), 'no-store, private');
    const a30 = analytics30d.json.data;
    assert.equal(a30.range, '30D');
    assert.equal(a30.hasActiveWallet, true);
    assert.equal(a30.walletTimeline.length, 30);
    assert.equal(a30.investmentTimeline.length, 30);
    assert.equal(a30.summary.currentWalletKobo, 6_000_000);
    assert.equal(a30.summary.savingsVaultsKobo, 4_000_000);
    assert.equal(a30.summary.totalPeriodInflowKobo, 15_000_000);
    assert.equal(a30.summary.totalPeriodOutflowKobo, 9_000_000);
    assert.equal(a30.summary.currentInvestedPrincipalKobo, 5_000_000);
    assert.equal(a30.summary.currentPortfolioValueKobo, 5_000_000);
    assert.equal(a30.summary.activePositionCount, 1);
    assert.equal(
      a30.walletTimeline[a30.walletTimeline.length - 1].walletBalanceKobo,
      6_000_000
    );
    assert.equal(
      a30.investmentTimeline[a30.investmentTimeline.length - 1].totalPortfolioKobo,
      5_000_000
    );
    const mmfSlice = a30.investmentBreakdown.find((b: any) => b.assetClass === 'MONEY_MARKET');
    assert.ok(mmfSlice);
    assert.equal(mmfSlice.principalKobo, 5_000_000);
    assert.equal(mmfSlice.positionCount, 1);

    const analytics7d = await reqJson(baseUrl, '/api/wealth/analytics?range=7D', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(analytics7d.status, 200);
    assert.equal(analytics7d.json.data.walletTimeline.length, 7);

    const analytics1y = await reqJson(baseUrl, '/api/wealth/analytics?range=1Y', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(analytics1y.status, 200);
    assert.equal(analytics1y.json.data.walletTimeline.length, 12);
    assert.equal(analytics1y.json.data.investmentTimeline.length, 12);

    const bobAnalytics = await reqJson(baseUrl, '/api/wealth/analytics?range=30D', {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobAnalytics.status, 200);
    assert.equal(bobAnalytics.json.data.hasActiveWallet, false);
    assert.equal(bobAnalytics.json.data.summary.currentWalletKobo, 0);
    assert.equal(bobAnalytics.json.data.summary.currentPortfolioValueKobo, 0);
    assert.equal(bobAnalytics.json.data.summary.totalTransactionsInPeriod, 0);

    const delWatch = await reqJson(baseUrl, '/api/wealth/watchlist/USDC_REGULATED_VAULT', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(delWatch.status, 200);
    const delAgain = await reqJson(baseUrl, '/api/wealth/watchlist/USDC_REGULATED_VAULT', {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(delAgain.status, 404);
  } finally {
    resetEmailStateForTests();
    customerNotificationStore.resetForTests();
    wealthStore.resetForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
