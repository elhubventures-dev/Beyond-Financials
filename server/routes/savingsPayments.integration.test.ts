import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-step4-admin-key-123456';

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
      phone: '+2348031234567',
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

test('Step 4: Savings Vaults, Payout Queue, Signed Webhooks & Double-Entry Trial Balance', async () => {
  const { server, baseUrl } = await startServer();
  const prevWebhookSecret = process.env.PAYMENT_WEBHOOK_SECRET;
  delete process.env.PAYMENT_WEBHOOK_SECRET;
  delete process.env.PAYMENT_PROVIDER_SECRET_KEY;

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.step4.${suffix}@example.com`, 'Alice', 'Nwosu');
    const bob = await registerCustomer(baseUrl, `bob.step4.${suffix}@example.com`, 'Bob', 'Ogunleye');
    const finance = await registerCustomer(baseUrl, `fin.step4.${suffix}@example.com`, 'Tunde', 'Finance');

    // Grant Finance RBAC role
    const finUser = await userStore.findById(finance.userId);
    assert.ok(finUser);
    finUser.roles.push(UserRole.FINANCE);
    finUser.permissions = RbacService.getPermissionsForRoles(finUser.roles);

    // Complete Tier 1 KYC for Alice & Bob via the real KYC route (₦300k max balance, ₦50k daily limit)
    for (const cust of [alice, bob]) {
      const kycRes = await reqJson(baseUrl, '/api/kyc/tier-1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust.token}` },
        body: {
          dateOfBirth: '1993-04-18',
          gender: 'FEMALE',
          residentialAddress: '14 Admiralty Way, Lekki Phase 1',
          city: 'Lagos',
          state: 'Lagos',
          occupation: 'Product Engineer',
          sourceOfFunds: 'Salary',
        },
      });
      assert.equal(kycRes.status, 200, `Tier 1 KYC failed: ${JSON.stringify(kycRes.json)}`);
    }

    const aliceProv = await reqJson(baseUrl, '/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceProv.status, 201);
    const aliceWalletId = aliceProv.json.data.wallet.id as string;
    const aliceAcctNum = aliceProv.json.data.wallet.accountNumber as string;

    // 1. Webhook fails closed (503) when PAYMENT_WEBHOOK_SECRET is unset
    const unconfiguredWh = await fetch(`${baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'charge.success', id: 'evt_unconf_1', data: { amount: 500000 } }),
    });
    assert.equal(unconfiguredWh.status, 503);

    // 2. Configure webhook secret and verify signature enforcement + wallet credit + replay protection
    const webhookSecret = 'whsec_test_beyond_financials_2026';
    process.env.PAYMENT_WEBHOOK_SECRET = webhookSecret;

    const whBodyStr = JSON.stringify({
      event: 'charge.success',
      id: `evt_fund_${suffix}`,
      data: {
        reference: `PSK-${suffix}`,
        amount: 10_000_000, // ₦100,000.00 in kobo
        metadata: { walletAccountNumber: aliceAcctNum },
      },
    });

    // Invalid signature -> 401
    const badSigRes = await fetch(`${baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': '0'.repeat(128),
      },
      body: whBodyStr,
    });
    assert.equal(badSigRes.status, 401);

    // Valid HMAC-SHA512 signature -> 200 & credits ₦100,000.00
    const validSig = crypto
      .createHmac('sha512', webhookSecret)
      .update(Buffer.from(whBodyStr, 'utf8'))
      .digest('hex');

    const goodWhRes = await fetch(`${baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': validSig,
      },
      body: whBodyStr,
    });
    assert.equal(goodWhRes.status, 200);
    const goodWhJson = (await goodWhRes.json()) as any;
    assert.equal(goodWhJson.data.duplicate, false);
    assert.equal(goodWhJson.data.event.status, 'PROCESSED');
    assert.ok(goodWhJson.data.creditedTransactionId);

    // Replay same webhook event -> duplicate: true, no double-credit
    const replayWhRes = await fetch(`${baseUrl}/api/webhooks/payments/paystack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': validSig,
      },
      body: whBodyStr,
    });
    assert.equal(replayWhRes.status, 200);
    const replayWhJson = (await replayWhRes.json()) as any;
    assert.equal(replayWhJson.data.duplicate, true);

    // Verify Alice's wallet balance is exactly ₦100,000.00 (10,000,000 kobo)
    const aliceWalletCheck = await reqJson(baseUrl, '/api/wallet/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceWalletCheck.json.data.availableBalanceKobo, 10_000_000);

    // 3. Create Flexible & Time-Locked Savings Vaults
    const flexCreate = await reqJson(baseUrl, '/api/savings/vaults', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        name: 'Emergency Reserve',
        category: 'Emergency Fund',
        vaultType: 'FLEXIBLE',
        targetNgn: '50000',
      },
    });
    assert.equal(flexCreate.status, 201);
    const flexVaultId = flexCreate.json.data.vault.id as string;

    const futureDate = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
    const lockCreate = await reqJson(baseUrl, '/api/savings/vaults', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        name: 'Lagos Rent Lock',
        category: 'Rent & Housing',
        vaultType: 'LOCKED',
        targetNgn: '200000',
        lockUntil: futureDate,
      },
    });
    assert.equal(lockCreate.status, 201);
    const lockVaultId = lockCreate.json.data.vault.id as string;

    // 4. Deposit ₦20,000 into Flexible vault and ₦10,000 into Locked vault
    const depFlex = await reqJson(baseUrl, `/api/savings/vaults/${flexVaultId}/deposit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `dep-flex-${suffix}`,
      },
      body: { amountNgn: '20000.00', narration: 'Initial reserve' },
    });
    assert.equal(depFlex.status, 201);
    assert.equal(depFlex.json.data.vault.balanceKobo, 2_000_000);

    // Idempotent deposit replay should return 200 without double-debiting
    const depFlexReplay = await reqJson(baseUrl, `/api/savings/vaults/${flexVaultId}/deposit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `dep-flex-${suffix}`,
      },
      body: { amountNgn: '20000.00', narration: 'Initial reserve' },
    });
    assert.equal(depFlexReplay.status, 200);
    assert.equal(depFlexReplay.json.data.idempotentReplay, true);
    assert.equal(depFlexReplay.json.data.vault.balanceKobo, 2_000_000);

    const depLock = await reqJson(baseUrl, `/api/savings/vaults/${lockVaultId}/deposit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { amountNgn: '10000.00' },
    });
    assert.equal(depLock.status, 201);
    assert.equal(depLock.json.data.vault.balanceKobo, 1_000_000);

    // Cross-user IDOR attempt by Bob on Alice's vault -> 404
    const bobIdor = await reqJson(baseUrl, `/api/savings/vaults/${flexVaultId}/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bob.token}` },
      body: { amountNgn: '1000.00' },
    });
    assert.equal(bobIdor.status, 404);

    // 5. Locked vault early withdrawal requires explicit confirmation (409 -> 201 with 2% fee)
    const earlyBlocked = await reqJson(baseUrl, `/api/savings/vaults/${lockVaultId}/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { amountNgn: '5000.00', confirmEarlyBreak: false },
    });
    assert.equal(earlyBlocked.status, 409);

    const earlyConfirmed = await reqJson(baseUrl, `/api/savings/vaults/${lockVaultId}/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { amountNgn: '5000.00', confirmEarlyBreak: true },
    });
    assert.equal(earlyConfirmed.status, 201);
    assert.equal(earlyConfirmed.json.data.penaltyKobo, 10_000); // 2% of 500,000 kobo = 10,000 kobo (₦100.00)
    assert.equal(earlyConfirmed.json.data.vault.balanceKobo, 500_000);

    // Closing non-empty vault fails; withdrawing full flexible balance & closing succeeds
    const closeFail = await reqJson(baseUrl, `/api/savings/vaults/${flexVaultId}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(closeFail.status, 400);

    const flexFullWdr = await reqJson(baseUrl, `/api/savings/vaults/${flexVaultId}/withdraw`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { amountNgn: '20000.00' },
    });
    assert.equal(flexFullWdr.status, 201);

    const closeOk = await reqJson(baseUrl, `/api/savings/vaults/${flexVaultId}/close`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(closeOk.status, 200);
    assert.equal(closeOk.json.data.vault.status, 'CLOSED');

    // 6. External Bank Payout Queue: settle one, reject & refund a second
    const payout1 = await reqJson(baseUrl, '/api/payments/payouts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `po-1-${suffix}`,
      },
      body: {
        bankCode: '058',
        destinationAccountNumber: '0123456789',
        destinationAccountName: 'Alice Nwosu GTB',
        amountNgn: '15000.00',
        narration: 'Rent deposit',
      },
    });
    assert.equal(payout1.status, 201);
    const payout1Id = payout1.json.data.payout.id as string;
    assert.equal(payout1.json.data.payout.feeKobo, 2500);

    // Idempotent payout replay -> 200
    const payout1Replay = await reqJson(baseUrl, '/api/payments/payouts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `po-1-${suffix}`,
      },
      body: {
        bankCode: '058',
        destinationAccountNumber: '0123456789',
        destinationAccountName: 'Alice Nwosu GTB',
        amountNgn: '15000.00',
      },
    });
    assert.equal(payout1Replay.status, 200);
    assert.equal(payout1Replay.json.data.idempotentReplay, true);

    const payout2 = await reqJson(baseUrl, '/api/payments/payouts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        bankCode: '044',
        destinationAccountNumber: '0987654321',
        destinationAccountName: 'Wrong Name Holder',
        amountNgn: '10000.00',
      },
    });
    assert.equal(payout2.status, 201);
    const payout2Id = payout2.json.data.payout.id as string;

    // Finance settles payout1 with NIP reference
    const settleRes = await reqJson(baseUrl, `/api/admin/ledger/payouts/${payout1Id}/settle`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${finance.token}` },
      body: { externalReference: `NIP-${suffix}` },
    });
    assert.equal(settleRes.status, 200);
    assert.equal(settleRes.json.data.payout.status, 'SETTLED');

    // Finance rejects payout2 and refunds principal + fee
    const rejectRes = await reqJson(baseUrl, `/api/admin/ledger/payouts/${payout2Id}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${finance.token}` },
      body: { reason: 'Destination bank account name mismatch' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.json.data.payout.status, 'REJECTED');

    // 7. Verify Savings Custody 1:1 Reconciliation & Global Double-Entry Trial Balance
    const adminPayouts = await reqJson(baseUrl, '/api/admin/ledger/payouts', {
      headers: { Authorization: `Bearer ${finance.token}` },
    });
    assert.equal(adminPayouts.status, 200);
    assert.equal(adminPayouts.json.data.savingsReconciliation.isReconciled, true);
    assert.equal(adminPayouts.json.data.savingsReconciliation.deltaKobo, 0);
    assert.equal(adminPayouts.json.data.savingsReconciliation.vaultSumKobo, 500_000);

    const tbRes = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${finance.token}` },
    });
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.json.data.isBalanced, true);
    assert.equal(tbRes.json.data.discrepancyKobo, 0);
    assert.equal(tbRes.json.data.accountingEquationDeltaKobo, 0);

    // Check Alice's exact final wallet balance:
    // +10,000,000 (webhook) - 1,000,000 (locked dep) + 490,000 (locked early wdr net of 10k fee)
    // - 1,502,500 (payout1 + 2.5k fee) - 1,002,500 (payout2) + 1,002,500 (payout2 refund)
    // = 7,987,500 kobo (₦79,875.00)
    const aliceFinal = await reqJson(baseUrl, '/api/wallet/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceFinal.json.data.wallet.id, aliceWalletId);
    assert.equal(aliceFinal.json.data.availableBalanceKobo, 7_987_500);
  } finally {
    if (prevWebhookSecret === undefined) {
      delete process.env.PAYMENT_WEBHOOK_SECRET;
    } else {
      process.env.PAYMENT_WEBHOOK_SECRET = prevWebhookSecret;
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
