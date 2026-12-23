import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-step6-bills-key-2026';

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
      phone: '+2348035559988',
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

test('Step 6: Utility Bills, Server Pricing, Prepaid Tokens, Idempotency, IDOR, Refund & GL Trial Balance', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.step6.${suffix}@example.com`, 'Alice', 'Okafor');
    const bob = await registerCustomer(baseUrl, `bob.step6.${suffix}@example.com`, 'Bob', 'Musa');
    const treasury = await registerCustomer(baseUrl, `treasury.step6.${suffix}@example.com`, 'Sadiq', 'Treasury');

    const treasuryUser = await userStore.findById(treasury.userId);
    assert.ok(treasuryUser);
    treasuryUser.roles.push(UserRole.FINANCE);
    treasuryUser.permissions = RbacService.getPermissionsForRoles(treasuryUser.roles);

    // 1. Fail-closed unauthenticated access
    const unauthCust = await reqJson(baseUrl, '/api/bills/overview');
    assert.equal(unauthCust.status, 401);
    const unauthAdmin = await reqJson(baseUrl, '/api/admin/ledger/bills');
    assert.equal(unauthAdmin.status, 401);

    // 2. Customer without active wallet is blocked from paying bills
    const noWalletPay = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        billerCode: 'MTN_AIRTIME',
        customerIdentifier: '08031234567',
        amountNgn: 1000,
      },
    });
    assert.equal(noWalletPay.status, 403);

    // 3. Complete Tier 1 KYC & activate NGN wallets for Alice and Bob
    for (const cust of [alice, bob]) {
      const kyc = await reqJson(baseUrl, '/api/kyc/tier-1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust.token}` },
        body: {
          dateOfBirth: '1993-04-12',
          gender: 'FEMALE',
          residentialAddress: '24 Admiralty Way, Lekki Phase 1',
          city: 'Lagos',
          state: 'Lagos',
          nationality: 'NG',
          occupation: 'Product Designer',
          sourceOfFunds: 'SALARY',
        },
      });
      assert.equal(kyc.status, 200, `Tier 1 KYC failed: ${JSON.stringify(kyc.json)}`);

      const act = await reqJson(baseUrl, '/api/wallet/provision', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cust.token}` },
      });
      assert.equal(act.status, 201, `Wallet activation failed: ${JSON.stringify(act.json)}`);
    }

    // 4. Fund Alice's NGN wallet with ₦100,000 via Treasury Settlement Credit
    const fund = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${treasury.token}`,
        'Idempotency-Key': `fund-bills-${suffix}`,
      },
      body: {
        userId: alice.userId,
        amountNgn: 100000,
        narration: 'Initial funding for utility bills testing',
        externalReference: `NIP-BL-${suffix}`,
      },
    });
    assert.equal(fund.status, 201, `Funding failed: ${JSON.stringify(fund.json)}`);

    // 5. Pay MTN Airtime (₦1,000, ₦0 fee)
    const airtimeRes = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `airtime-${suffix}`,
      },
      body: {
        billerCode: 'MTN_AIRTIME',
        customerIdentifier: '+2348031234567',
        amountNgn: 1000,
      },
    });
    assert.equal(airtimeRes.status, 201, `Airtime failed: ${JSON.stringify(airtimeRes.json)}`);
    assert.equal(airtimeRes.json.data.bill.amountKobo, 100_000);
    assert.equal(airtimeRes.json.data.bill.feeKobo, 0);
    assert.equal(airtimeRes.json.data.bill.totalDebitKobo, 100_000);
    assert.equal(airtimeRes.json.data.bill.customerIdentifier, '08031234567');

    // 6. Server-authoritative pricing: Pay MTN Data bundle while attempting to tamper amountNgn=1
    const dataRes = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `data-${suffix}`,
      },
      body: {
        billerCode: 'MTN_DATA',
        planCode: 'MTN_4_5GB_30D',
        customerIdentifier: '08031234567',
        amountNgn: 1, // Tampered client price MUST be ignored
      },
    });
    assert.equal(dataRes.status, 201, `Data bundle failed: ${JSON.stringify(dataRes.json)}`);
    assert.equal(dataRes.json.data.bill.amountKobo, 250_000); // Exact ₦2,500 catalog price
    assert.equal(dataRes.json.data.bill.feeKobo, 0);
    assert.equal(dataRes.json.data.bill.planCode, 'MTN_4_5GB_30D');

    // 7. Pay EKEDC Prepaid Electricity (₦5,000 + ₦100 fee) with saved biller & idempotency key
    const ekedcKey = `ekedc-${suffix}`;
    const elecRes = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': ekedcKey,
      },
      body: {
        billerCode: 'EKEDC_PREPAID',
        customerIdentifier: '45012345678',
        amountNgn: 5000,
        saveAsNickname: 'Lekki Home Meter',
      },
    });
    assert.equal(elecRes.status, 201, `Electricity failed: ${JSON.stringify(elecRes.json)}`);
    const elecBill = elecRes.json.data.bill;
    assert.equal(elecBill.amountKobo, 500_000);
    assert.equal(elecBill.feeKobo, 10_000);
    assert.equal(elecBill.totalDebitKobo, 510_000);
    assert.match(elecBill.fulfillmentToken, /^\d{4}-\d{4}-\d{4}-\d{4}-\d{4}$/);
    assert.ok(elecBill.unitsDescription);

    // 8. Idempotent replay returns 200 with exact same bill ID and no extra wallet debit
    const elecReplay = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': ekedcKey,
      },
      body: {
        billerCode: 'EKEDC_PREPAID',
        customerIdentifier: '45012345678',
        amountNgn: 5000,
      },
    });
    assert.equal(elecReplay.status, 200);
    assert.equal(elecReplay.json.data.idempotentReplay, true);
    assert.equal(elecReplay.json.data.bill.id, elecBill.id);

    // Verify Alice's wallet balance: ₦100,000 - (₦1,000 + ₦2,500 + ₦5,100) = ₦91,400 (9,140,000 kobo)
    const overviewAlice = await reqJson(baseUrl, '/api/bills/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(overviewAlice.status, 200);
    assert.equal(overviewAlice.json.data.walletBalanceKobo, 9_140_000);
    assert.equal(overviewAlice.json.data.savedBillers.length, 1);
    const savedBillerId = overviewAlice.json.data.savedBillers[0].id as string;

    // 9. KYC Tier 1 single-transaction cap enforcement (₦50,000 max per tx -> ₦60,000 rejected)
    const overCapRes = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `overcap-${suffix}`,
      },
      body: {
        billerCode: 'IKEDC_PREPAID',
        customerIdentifier: '04123456789',
        amountNgn: 60000,
      },
    });
    assert.equal(overCapRes.status, 422);
    assert.equal(overCapRes.json.error.code, 'KYC_LIMIT_EXCEEDED');

    // 10. IDOR Protection: Bob cannot read Alice's receipt or delete Alice's saved biller
    const bobReceipt = await reqJson(baseUrl, `/api/bills/${elecBill.id}/receipt`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobReceipt.status, 404);

    const bobDeleteSaved = await reqJson(baseUrl, `/api/bills/saved/${savedBillerId}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
      method: 'DELETE',
    });
    assert.equal(bobDeleteSaved.status, 404);

    // Alice can read her own receipt and delete her saved biller
    const aliceReceipt = await reqJson(baseUrl, `/api/bills/${elecBill.id}/receipt`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceReceipt.status, 200);
    assert.equal(aliceReceipt.json.data.fulfillmentToken, elecBill.fulfillmentToken);

    const aliceDeleteSaved = await reqJson(baseUrl, `/api/bills/saved/${savedBillerId}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
      method: 'DELETE',
    });
    assert.equal(aliceDeleteSaved.status, 200);

    // 11. Treasury Utility Bills Reconciliation & Compensating Refund
    const adminBillsBefore = await reqJson(baseUrl, '/api/admin/ledger/bills', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminBillsBefore.status, 200);
    assert.equal(adminBillsBefore.json.data.isReconciled, true);
    assert.equal(adminBillsBefore.json.data.billSettlementGlKobo, adminBillsBefore.json.data.totalBillVolumeKobo);

    const refundRes = await reqJson(baseUrl, `/api/admin/ledger/bills/${elecBill.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${treasury.token}` },
      body: { reason: 'Upstream DISCO meter token vending timeout reversal' },
    });
    assert.equal(refundRes.status, 200, `Refund failed: ${JSON.stringify(refundRes.json)}`);
    assert.equal(refundRes.json.data.bill.status, 'REFUNDED');

    // Double refund is rejected with 409
    const doubleRefund = await reqJson(baseUrl, `/api/admin/ledger/bills/${elecBill.id}/refund`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${treasury.token}` },
      body: { reason: 'Duplicate refund attempt' },
    });
    assert.equal(doubleRefund.status, 409);

    // Alice's balance should now be restored by ₦5,100 -> ₦96,500 (9,650,000 kobo)
    const overviewAfterRefund = await reqJson(baseUrl, '/api/bills/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(overviewAfterRefund.status, 200);
    assert.equal(overviewAfterRefund.json.data.walletBalanceKobo, 9_650_000);

    // Reconcile Bills GL & Global Double-Entry Trial Balance
    const adminBillsAfter = await reqJson(baseUrl, '/api/admin/ledger/bills', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(adminBillsAfter.status, 200);
    assert.equal(adminBillsAfter.json.data.isReconciled, true);

    const tbRes = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${treasury.token}` },
    });
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.json.data.isBalanced, true);
    assert.equal(tbRes.json.data.discrepancyKobo, 0);
    assert.equal(tbRes.json.data.accountingEquationDeltaKobo, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
