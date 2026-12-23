import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-step7-investments-key-2026';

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
  return { status: res.status, json };
}

async function registerCustomer(baseUrl: string, email: string, firstName: string, lastName: string) {
  const reg = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348035557711',
      password: 'StrongPassword#2026',
      confirmPassword: 'StrongPassword#2026',
      termsAccepted: true,
    },
  });
  assert.equal(reg.status, 201, `Register failed: ${JSON.stringify(reg.json)}`);
  return {
    userId: reg.json.data.user.id as string,
    token: reg.json.data.session.sessionId as string,
  };
}

test('Phase 7A: Subscriptions and self-service redemptions are disabled by default with zero wallet/ledger side effects and verified catalog provenance', async () => {
  const previousFlag = process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
  delete process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.p7a.${suffix}@example.com`, 'Alice', 'Safeguard');
    const bob = await registerCustomer(baseUrl, `bob.p7a.${suffix}@example.com`, 'Bob', 'Observer');
    const treasury = await registerCustomer(baseUrl, `treasury.p7a.${suffix}@example.com`, 'Tunde', 'Treasury');

    const treasuryUser = await userStore.findById(treasury.userId);
    assert.ok(treasuryUser);
    treasuryUser.roles.push(UserRole.FINANCE);
    treasuryUser.permissions = RbacService.getPermissionsForRoles(treasuryUser.roles);

    // Complete Tier 1 KYC & provision wallets
    for (const cust of [alice, bob]) {
      const kyc = await reqJson(baseUrl, '/api/kyc/tier-1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust.token}` },
        body: {
          dateOfBirth: '1992-05-14',
          gender: 'FEMALE',
          residentialAddress: '14 Admiralty Way, Lekki',
          city: 'Lagos',
          state: 'Lagos',
          nationality: 'NG',
          occupation: 'Product Counsel',
          sourceOfFunds: 'SALARY',
        },
      });
      assert.equal(kyc.status, 200);

      const prov = await reqJson(baseUrl, '/api/wallet/provision', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cust.token}` },
      });
      assert.equal(prov.status, 201);
    }

    // Fund Alice with ₦75,000
    const fund = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${treasury.token}`,
        'Idempotency-Key': `fund-p7a-${suffix}`,
      },
      body: {
        userId: alice.userId,
        amountNgn: 75000,
        narration: 'Phase 7A safeguard test funding',
        externalReference: `NIP-P7A-${suffix}`,
      },
    });
    assert.equal(fund.status, 201);

    // 1. Default overview reports execution disabled and honest product provenance
    const overviewBefore = await reqJson(baseUrl, '/api/investments/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(overviewBefore.status, 200);
    const execStatus = overviewBefore.json.data.executionStatus;
    assert.equal(execStatus.liveExecutionEnabled, false);
    assert.equal(execStatus.subscriptionsEnabled, false);
    assert.equal(execStatus.redemptionsEnabled, false);
    assert.equal(execStatus.externalBrokerConnected, false);
    assert.equal(execStatus.ngxFmdqConnected, false);
    assert.equal(execStatus.secCscsCustodyConnected, false);
    assert.equal(execStatus.dmoAuctionConnected, false);
    assert.equal(execStatus.externalSettlementConnected, false);
    assert.equal(overviewBefore.json.data.walletBalanceKobo, 7_500_000);
    assert.equal(overviewBefore.json.data.positions.length, 0);

    // Verify catalog integrity: no "Investment-Grade" label, no fabricated rate sources/dates/ratings
    const catalog = overviewBefore.json.data.catalog as any[];
    assert.equal(catalog.length, 5);
    const cp = catalog.find((item) => item.code === 'CORP_CP_180D');
    assert.ok(cp);
    assert.equal(cp.name, 'Corporate Commercial Paper (180D)');
    assert.doesNotMatch(JSON.stringify(cp), /investment-grade/i);
    assert.doesNotMatch(JSON.stringify(catalog), /SEC-Regulated Nigerian Asset Manager/i);
    assert.doesNotMatch(JSON.stringify(catalog), /FMDQ-Quoted Tier-1/i);
    for (const item of catalog) {
      assert.equal(item.verificationStatus, 'UNVERIFIED_ILLUSTRATIVE');
      assert.equal(item.issuerStatus, 'UNVERIFIED');
      assert.equal(item.rateBasis, 'ILLUSTRATIVE_REFERENCE');
      assert.equal(item.rateSource, null);
      assert.equal(item.rateEffectiveDate, null);
      assert.equal(item.creditRating, null);
    }

    const walletBefore = await reqJson(baseUrl, '/api/wallet/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(walletBefore.status, 200);
    const entriesCountBefore = walletBefore.json.data.recentEntries.length;
    const adminBefore = await reqJson(baseUrl, '/api/admin/ledger/investments', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminBefore.status, 200);
    const custodyBeforeKobo = adminBefore.json.data.custodyGlKobo;

    // 2. Direct POST /api/investments/subscribe is rejected with 503 INVESTMENT_EXECUTION_UNAVAILABLE
    const blockedKey = `blocked-sub-${suffix}`;
    const blockedSub1 = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': blockedKey,
      },
      body: {
        instrumentCode: 'MMF_NGN_LIQUID',
        amountNgn: 20000,
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(blockedSub1.status, 503);
    assert.equal(blockedSub1.json.success, false);
    assert.equal(blockedSub1.json.error.code, 'INVESTMENT_EXECUTION_UNAVAILABLE');

    // Repeating with the same Idempotency-Key stays cleanly rejected (never creates or replays a position)
    const blockedSub2 = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': blockedKey,
      },
      body: {
        instrumentCode: 'MMF_NGN_LIQUID',
        amountNgn: 20000,
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(blockedSub2.status, 503);
    assert.equal(blockedSub2.json.error.code, 'INVESTMENT_EXECUTION_UNAVAILABLE');

    // 3. Blocked subscription did NOT debit wallet, create a position, or post ledger entries
    const walletAfter = await reqJson(baseUrl, '/api/wallet/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(walletAfter.status, 200);
    assert.equal(walletAfter.json.data.availableBalanceKobo, 7_500_000);
    assert.equal(walletAfter.json.data.recentEntries.length, entriesCountBefore);

    const overviewAfter = await reqJson(baseUrl, '/api/investments/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(overviewAfter.status, 200);
    assert.equal(overviewAfter.json.data.positions.length, 0);
    assert.equal(overviewAfter.json.data.recentEvents.length, 0);

    const adminAfter = await reqJson(baseUrl, '/api/admin/ledger/investments', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminAfter.status, 200);
    assert.equal(adminAfter.json.data.custodyGlKobo, custodyBeforeKobo);

    // 4. Historical internal-ledger position remains readable when disabled, while self-service redeem is blocked with 503
    let historicalPositionId: string;
    process.env.CAPITAL_MARKETS_EXECUTION_ENABLED = 'true';
    try {
      const seededSub = await reqJson(baseUrl, '/api/investments/subscribe', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${alice.token}`,
          'Idempotency-Key': `seed-hist-${suffix}`,
        },
        body: {
          instrumentCode: 'MMF_NGN_LIQUID',
          amountNgn: 15000,
          riskDisclosureAccepted: true,
        },
      });
      assert.equal(seededSub.status, 201);
      historicalPositionId = seededSub.json.data.position.id as string;
    } finally {
      delete process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
    }

    // Read-only position detail & overview work cleanly while execution is disabled
    const readDetail = await reqJson(baseUrl, `/api/investments/positions/${historicalPositionId}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(readDetail.status, 200);
    assert.equal(readDetail.json.data.position.status, 'ACTIVE');
    assert.equal(readDetail.json.data.position.principalKobo, 1_500_000);

    // Non-owner still receives 404 (IDOR privacy preserved)
    const bobRedeemBlocked = await reqJson(
      baseUrl,
      `/api/investments/positions/${historicalPositionId}/redeem`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${bob.token}` },
        body: {},
      }
    );
    assert.equal(bobRedeemBlocked.status, 404);

    // Owner self-service redemption is rejected with 503 INVESTMENT_REDEMPTION_UNAVAILABLE
    const aliceRedeemBlocked = await reqJson(
      baseUrl,
      `/api/investments/positions/${historicalPositionId}/redeem`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${alice.token}`,
          'Idempotency-Key': `blocked-red-${suffix}`,
        },
        body: {},
      }
    );
    assert.equal(aliceRedeemBlocked.status, 503);
    assert.equal(aliceRedeemBlocked.json.error.code, 'INVESTMENT_REDEMPTION_UNAVAILABLE');

    // Position remains ACTIVE and wallet balance remains ₦60,000 (unchanged)
    const overviewAfterBlockedRedeem = await reqJson(baseUrl, '/api/investments/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(overviewAfterBlockedRedeem.status, 200);
    assert.equal(overviewAfterBlockedRedeem.json.data.walletBalanceKobo, 6_000_000);
    assert.equal(overviewAfterBlockedRedeem.json.data.positions[0].status, 'ACTIVE');

    // Admin reconciliation remains accessible while customer execution is disabled
    const adminReconcile = await reqJson(baseUrl, '/api/admin/ledger/investments', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminReconcile.status, 200);
    assert.equal(adminReconcile.json.data.isReconciled, true);
  } finally {
    if (previousFlag === undefined) {
      delete process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
    } else {
      process.env.CAPITAL_MARKETS_EXECUTION_ENABLED = previousFlag;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Step 7 (Explicit Internal-Ledger Mode): Custody, Risk Disclosures, KYC Gates, Yield Payout, Early Exit & GL Trial Balance', async () => {
  const previousFlag = process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
  process.env.CAPITAL_MARKETS_EXECUTION_ENABLED = 'true';
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.step7.${suffix}@example.com`, 'Alice', 'Adeyemi');
    const bob = await registerCustomer(baseUrl, `bob.step7.${suffix}@example.com`, 'Bob', 'Chukwu');
    const treasury = await registerCustomer(baseUrl, `treasury.step7.${suffix}@example.com`, 'Ngozi', 'Treasury');

    const treasuryUser = await userStore.findById(treasury.userId);
    assert.ok(treasuryUser);
    treasuryUser.roles.push(UserRole.FINANCE);
    treasuryUser.permissions = RbacService.getPermissionsForRoles(treasuryUser.roles);

    // 1. Fail-closed unauthenticated access
    const unauthCust = await reqJson(baseUrl, '/api/investments/overview');
    assert.equal(unauthCust.status, 401);
    const unauthAdmin = await reqJson(baseUrl, '/api/admin/ledger/investments');
    assert.equal(unauthAdmin.status, 401);

    // 2. Complete Tier 1 KYC & provision NGN wallets for Alice and Bob
    for (const cust of [alice, bob]) {
      const kyc = await reqJson(baseUrl, '/api/kyc/tier-1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust.token}` },
        body: {
          dateOfBirth: '1991-08-22',
          gender: 'FEMALE',
          residentialAddress: '10 Bourdillon Road, Ikoyi',
          city: 'Lagos',
          state: 'Lagos',
          nationality: 'NG',
          occupation: 'Financial Analyst',
          sourceOfFunds: 'SALARY',
        },
      });
      assert.equal(kyc.status, 200);

      const prov = await reqJson(baseUrl, '/api/wallet/provision', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cust.token}` },
      });
      assert.equal(prov.status, 201);
    }

    // 3. Fund Alice's wallet with ₦100,000
    const fund = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${treasury.token}`,
        'Idempotency-Key': `fund-inv-${suffix}`,
      },
      body: {
        userId: alice.userId,
        amountNgn: 100000,
        narration: 'Capital markets test funding',
        externalReference: `NIP-INV-${suffix}`,
      },
    });
    assert.equal(fund.status, 201);

    // 4. Risk disclosure acceptance is mandatory
    const noDisclosure = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        instrumentCode: 'MMF_NGN_LIQUID',
        amountNgn: 20000,
        riskDisclosureAccepted: false,
      },
    });
    assert.equal(noDisclosure.status, 400);
    assert.equal(noDisclosure.json.error.code, 'RISK_DISCLOSURE_REQUIRED');

    // 5. Tier 1 investor is blocked from Tier 2 instrument (FGN Savings Bond)
    const tierBlocked = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        instrumentCode: 'FGN_SAVINGS_BOND_2Y',
        amountNgn: 50000,
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(tierBlocked.status, 403);
    assert.equal(tierBlocked.json.error.code, 'KYC_TIER_INSUFFICIENT');

    // 6. Subscribe to Liquid Money Market Fund (₦20,000) with idempotency
    const mmfKey = `mmf-${suffix}`;
    const mmfSub = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': mmfKey,
      },
      body: {
        instrumentCode: 'MMF_NGN_LIQUID',
        amountNgn: 20000,
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(mmfSub.status, 201, `MMF subscribe failed: ${JSON.stringify(mmfSub.json)}`);
    const mmfPos = mmfSub.json.data.position;
    assert.equal(mmfPos.principalKobo, 2_000_000);
    assert.equal(mmfPos.maturityDate, null);

    // Replay returns 200 with exact same position ID
    const mmfReplay = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': mmfKey,
      },
      body: {
        instrumentCode: 'MMF_NGN_LIQUID',
        amountNgn: 20000,
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(mmfReplay.status, 200);
    assert.equal(mmfReplay.json.data.idempotentReplay, true);
    assert.equal(mmfReplay.json.data.position.id, mmfPos.id);

    // 7. Subscribe to Locked 91-Day FGN Treasury Bill (₦30,000)
    const tbillSub = await reqJson(baseUrl, '/api/investments/subscribe', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `tbill-${suffix}`,
      },
      body: {
        instrumentCode: 'FGN_TBILL_91D',
        amountNgn: 30000,
        riskDisclosureAccepted: true,
      },
    });
    assert.equal(tbillSub.status, 201, `T-Bill subscribe failed: ${JSON.stringify(tbillSub.json)}`);
    const tbillPos = tbillSub.json.data.position;
    assert.equal(tbillPos.principalKobo, 3_000_000);
    assert.ok(tbillPos.maturityDate);

    // 8. IDOR Protection: Bob cannot view or redeem Alice's position
    const bobView = await reqJson(baseUrl, `/api/investments/positions/${tbillPos.id}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobView.status, 404);

    const bobRedeem = await reqJson(baseUrl, `/api/investments/positions/${tbillPos.id}/redeem`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bob.token}` },
      body: { confirmEarlyExit: true },
    });
    assert.equal(bobRedeem.status, 404);

    // 9. Treasury checks 1:1 Custody GL Reconciliation & distributes ₦1,500 yield coupon
    const adminBefore = await reqJson(baseUrl, '/api/admin/ledger/investments', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminBefore.status, 200);
    assert.equal(adminBefore.json.data.isReconciled, true);
    assert.equal(adminBefore.json.data.custodyGlKobo, adminBefore.json.data.totalActivePrincipalKobo);

    const yieldRes = await reqJson(
      baseUrl,
      `/api/admin/ledger/investments/${tbillPos.id}/distribute-yield`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${treasury.token}` },
        body: {
          amountNgn: 1500,
          notes: 'Interim 91-day T-Bill yield distribution',
        },
      }
    );
    assert.equal(yieldRes.status, 200, `Yield distribution failed: ${JSON.stringify(yieldRes.json)}`);
    assert.equal(yieldRes.json.data.position.realizedYieldKobo, 150_000);

    // 10. Liquid MMF redeems penalty-free
    const mmfRedeem = await reqJson(baseUrl, `/api/investments/positions/${mmfPos.id}/redeem`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `red-mmf-${suffix}`,
      },
      body: {},
    });
    assert.equal(mmfRedeem.status, 201, `MMF redeem failed: ${JSON.stringify(mmfRedeem.json)}`);
    assert.equal(mmfRedeem.json.data.position.earlyExitFeeKobo, 0);
    assert.equal(mmfRedeem.json.data.position.netPayoutKobo, 2_000_000);

    // 11. Locked T-Bill requires explicit early-exit confirmation (409 -> 201 with 1.50% fee)
    const tbillEarlyNoConfirm = await reqJson(
      baseUrl,
      `/api/investments/positions/${tbillPos.id}/redeem`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: { confirmEarlyExit: false },
      }
    );
    assert.equal(tbillEarlyNoConfirm.status, 409);
    assert.equal(tbillEarlyNoConfirm.json.error.code, 'EARLY_EXIT_CONFIRMATION_REQUIRED');

    const tbillEarlyConfirm = await reqJson(
      baseUrl,
      `/api/investments/positions/${tbillPos.id}/redeem`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${alice.token}`,
          'Idempotency-Key': `red-tbill-${suffix}`,
        },
        body: { confirmEarlyExit: true },
      }
    );
    assert.equal(tbillEarlyConfirm.status, 201);
    // 1.50% of ₦30,000 = ₦450 (45,000 kobo); net payout = ₦29,550 (2,955,000 kobo)
    assert.equal(tbillEarlyConfirm.json.data.position.earlyExitFeeKobo, 45_000);
    assert.equal(tbillEarlyConfirm.json.data.position.netPayoutKobo, 2_955_000);

    // Second redemption attempt fails with 409
    const doubleRedeem = await reqJson(
      baseUrl,
      `/api/investments/positions/${tbillPos.id}/redeem`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}` },
        body: { confirmEarlyExit: true },
      }
    );
    assert.equal(doubleRedeem.status, 409);

    // Alice's final balance: ₦100,000 + ₦1,500 yield - ₦450 early exit fee = ₦101,050 (10,105,000 kobo)
    const aliceOverviewAfter = await reqJson(baseUrl, '/api/investments/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceOverviewAfter.status, 200);
    assert.equal(aliceOverviewAfter.json.data.walletBalanceKobo, 10_105_000);

    // 12. Custody GL reconciliation & Global Double-Entry Trial Balance (Assets + Expenses === Liabilities + Revenue)
    const adminAfter = await reqJson(baseUrl, '/api/admin/ledger/investments', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminAfter.status, 200);
    assert.equal(adminAfter.json.data.isReconciled, true);

    const tbRes = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.json.data.isBalanced, true);
    assert.equal(tbRes.json.data.discrepancyKobo, 0);
    assert.equal(tbRes.json.data.accountingEquationDeltaKobo, 0);
  } finally {
    if (previousFlag === undefined) {
      delete process.env.CAPITAL_MARKETS_EXECUTION_ENABLED;
    } else {
      process.env.CAPITAL_MARKETS_EXECUTION_ENABLED = previousFlag;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
