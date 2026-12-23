import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { ledgerStore } from '../services/ledgerStore';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';
import { EntryDirection, LedgerTransactionType, SYSTEM_ACCOUNT_CODES } from '../types/ledger';
import { setEmailTransportForTests, resetEmailStateForTests } from '../services/emailService';
import { resetAuthRateLimitsForTests } from '../middleware/authRateLimit';

process.env.NODE_ENV = 'test';
process.env.APP_BASE_URL = 'http://127.0.0.1:3000';
process.env.ADMIN_API_KEY = 'ledger-test-admin-key-8842';

let server: http.Server;
let baseUrl = '';

async function apiJson(
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: init.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, headers: res.headers, json };
}

async function registerUser(email: string, firstName: string, lastName: string) {
  const reg = await apiJson('/api/auth/register', {
    method: 'POST',
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348091234567',
      password: 'StrongPassword123!',
      confirmPassword: 'StrongPassword123!',
      termsAccepted: true,
    },
  });
  assert.equal(reg.status, 201, `Registration failed: ${JSON.stringify(reg.json)}`);
  return {
    token: reg.json.data.session.sessionId as string,
    userId: reg.json.data.user.id as string,
  };
}

async function completeTier1Kyc(token: string) {
  const res = await apiJson('/api/kyc/tier-1', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: {
      dateOfBirth: '1993-04-12',
      gender: 'MALE',
      nationality: 'NG',
      residentialAddress: '22 Bourdillon Road, Ikoyi',
      city: 'Lagos',
      state: 'Lagos',
      occupation: 'Financial Analyst',
      sourceOfFunds: 'Salary',
    },
  });
  assert.equal(res.status, 200, `Tier 1 KYC failed: ${JSON.stringify(res.json)}`);
}

describe('Financial Core & Double-Entry Ledger (Step 3) Integrity & Security Suite', () => {
  before(async () => {
    resetAuthRateLimitsForTests();
    resetEmailStateForTests();
    ledgerStore.resetForTests();
    setEmailTransportForTests({
      async send() {
        return { ok: true, id: 'ledger_test_email' };
      },
    });
    const app = createApp();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  test('core ledger engine rejects unbalanced journals, fractional kobo, and single-leg postings', async () => {
    const pool = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.SETTLEMENT_POOL_NGN);
    const fee = await ledgerStore.getSystemAccountByCode(SYSTEM_ACCOUNT_CODES.FEE_INCOME_NGN);

    // Unbalanced DEBIT !== CREDIT
    await assert.rejects(
      () =>
        ledgerStore.postBalancedJournal({
          transactionType: LedgerTransactionType.FEE_CHARGE,
          amountKobo: 1000,
          narration: 'Unbalanced test',
          initiatedBy: 'test',
          lines: [
            { accountId: pool.id, direction: EntryDirection.DEBIT, amountKobo: 1000 },
            { accountId: fee.id, direction: EntryDirection.CREDIT, amountKobo: 900 },
          ],
        }),
      /Double-entry balance violation/
    );

    // Fractional kobo rejected
    await assert.rejects(
      () =>
        ledgerStore.postBalancedJournal({
          transactionType: LedgerTransactionType.FEE_CHARGE,
          amountKobo: 100.5,
          narration: 'Float test',
          initiatedBy: 'test',
          lines: [
            { accountId: pool.id, direction: EntryDirection.DEBIT, amountKobo: 100.5 },
            { accountId: fee.id, direction: EntryDirection.CREDIT, amountKobo: 100.5 },
          ],
        }),
      /whole kobo integer/
    );

    // Single leg rejected
    await assert.rejects(
      () =>
        ledgerStore.postBalancedJournal({
          transactionType: LedgerTransactionType.FEE_CHARGE,
          amountKobo: 500,
          narration: 'Single leg test',
          initiatedBy: 'test',
          lines: [{ accountId: pool.id, direction: EntryDirection.DEBIT, amountKobo: 500 }],
        }),
      /at least 2 entry lines/
    );
  });

  test('unauthenticated requests to customer wallet and treasury ledger endpoints fail closed', async () => {
    const walletRes = await apiJson('/api/wallet/overview');
    assert.equal(walletRes.status, 401);

    const tbRes = await apiJson('/api/admin/ledger/trial-balance');
    assert.equal(tbRes.status, 401);
  });

  test('end-to-end KYC wallet gating, idempotent settlements, P2P transfers, KYC limits, fee postings, freeze, reversal, and balanced Trial Balance', async () => {
    const ada = await registerUser('ada.ledger@beyondfinancials.test', 'Ada', 'Nwachukwu');
    const chidi = await registerUser('chidi.ledger@beyondfinancials.test', 'Chidi', 'Eze');
    const financeOfficer = await registerUser('treasury@beyondfinancials.test', 'Seyi', 'Balogun');

    const finUser = await userStore.findById(financeOfficer.userId);
    assert.ok(finUser);
    finUser.roles.push(UserRole.FINANCE);
    finUser.permissions = RbacService.getPermissionsForRoles(finUser.roles);

    // 1. Tier 0 customer cannot provision wallet
    const tier0Provision = await apiJson('/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ada.token}` },
      body: {},
    });
    assert.equal(tier0Provision.status, 403);
    assert.equal(tier0Provision.json.error.code, 'KYC_TIER_REQUIRED');

    // 2. Complete Tier 1 KYC for Ada and Chidi, then provision both NGN wallets
    await completeTier1Kyc(ada.token);
    await completeTier1Kyc(chidi.token);

    const adaProv = await apiJson('/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ada.token}` },
      body: {},
    });
    assert.equal(adaProv.status, 201);
    const adaWallet = adaProv.json.data.wallet;
    assert.match(adaWallet.accountNumber, /^90\d{8}$/);
    assert.equal(adaWallet.balanceKobo, 0);

    const chidiProv = await apiJson('/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chidi.token}` },
      body: {},
    });
    assert.equal(chidiProv.status, 201);
    const chidiWallet = chidiProv.json.data.wallet;
    assert.notEqual(adaWallet.accountNumber, chidiWallet.accountNumber);

    // 3. Regular customer denied on treasury endpoints (authenticated but lacks TRANSACTION_REVIEW -> 403)
    const custDenied = await apiJson('/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${ada.token}` },
    });
    assert.equal(custDenied.status, 403);

    // 4. Tier 1 balance cap (₦300,000) enforced on settlement credit
    const overCapCredit = await apiJson('/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: {
        accountId: adaWallet.id,
        amountNgn: '350000.00',
        narration: 'Over Tier 1 cap test',
      },
    });
    assert.equal(overCapCredit.status, 422);
    assert.equal(overCapCredit.json.error.code, 'KYC_LIMIT_EXCEEDED');

    // 5. Verified settlement credit (₦100,000.00 = 10,000,000 kobo) with idempotency check
    const creditKey = 'settle-ada-initial-001';
    const credit1 = await apiJson('/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${financeOfficer.token}`,
        'Idempotency-Key': creditKey,
      },
      body: {
        accountId: adaWallet.id,
        amountNgn: '100000.00',
        narration: 'Initial Verified Bank Inflow',
      },
    });
    assert.equal(credit1.status, 201);
    assert.equal(credit1.json.data.idempotentReplay, false);

    // Replay same Idempotency-Key -> must NOT double-credit
    const creditReplay = await apiJson('/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${financeOfficer.token}`,
        'Idempotency-Key': creditKey,
      },
      body: {
        accountId: adaWallet.id,
        amountNgn: '100000.00',
        narration: 'Initial Verified Bank Inflow',
      },
    });
    assert.equal(creditReplay.status, 200);
    assert.equal(creditReplay.json.data.idempotentReplay, true);
    assert.equal(creditReplay.json.data.transaction.id, credit1.json.data.transaction.id);

    // 6. Recipient lookup returns safe display name only (no email/phone/balance)
    const lookupRes = await apiJson(`/api/wallet/lookup/${chidiWallet.accountNumber}`, {
      headers: { Authorization: `Bearer ${ada.token}` },
    });
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.json.data.accountName, 'Chidi Eze');
    assert.equal(lookupRes.json.data.email, undefined);
    assert.equal(lookupRes.json.data.balanceKobo, undefined);

    // Self-lookup rejected
    const selfLookup = await apiJson(`/api/wallet/lookup/${adaWallet.accountNumber}`, {
      headers: { Authorization: `Bearer ${ada.token}` },
    });
    assert.equal(selfLookup.status, 400);

    // 7. P2P transfer exceeding Tier 1 single-tx limit (₦50,000) is blocked
    const overSingleTx = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ada.token}` },
      body: {
        recipientAccountNumber: chidiWallet.accountNumber,
        amountNgn: '60000.00',
        narration: 'Too large for Tier 1',
      },
    });
    assert.equal(overSingleTx.status, 422);
    assert.equal(overSingleTx.json.error.code, 'KYC_LIMIT_EXCEEDED');

    // 8. Valid P2P transfer of ₦25,000.50 (2,500,050 kobo) with idempotency + save beneficiary
    const p2pKey = 'ada-to-chidi-001';
    const p2p1 = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ada.token}`,
        'Idempotency-Key': p2pKey,
      },
      body: {
        recipientAccountNumber: chidiWallet.accountNumber,
        amountNgn: '25000.50',
        narration: 'Project milestone payout',
        saveBeneficiary: true,
      },
    });
    assert.equal(p2p1.status, 201);
    assert.equal(p2p1.json.data.overview.availableBalanceKobo, 7_499_950);
    assert.equal(p2p1.json.data.overview.beneficiaries.length, 1);

    // Idempotent replay of P2P transfer does not debit twice
    const p2pReplay = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ada.token}`,
        'Idempotency-Key': p2pKey,
      },
      body: {
        recipientAccountNumber: chidiWallet.accountNumber,
        amountNgn: '25000.50',
        narration: 'Project milestone payout',
      },
    });
    assert.equal(p2pReplay.status, 200);
    assert.equal(p2pReplay.json.data.idempotentReplay, true);
    assert.equal(p2pReplay.json.data.overview.availableBalanceKobo, 7_499_950);

    // 9. Second P2P transfer exceeding cumulative Tier 1 daily limit (25,000.50 + 30,000 > 50,000) is blocked
    const overDaily = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ada.token}` },
      body: {
        recipientAccountNumber: chidiWallet.accountNumber,
        amountNgn: '30000.00',
        narration: 'Exceeds daily cap',
      },
    });
    assert.equal(overDaily.status, 422);
    assert.equal(overDaily.json.error.code, 'KYC_LIMIT_EXCEEDED');

    // 10. Chidi checks his balance (exact 2,500,050 kobo) and attempts overdraft (blocked)
    const chidiOver = await apiJson('/api/wallet/overview', {
      headers: { Authorization: `Bearer ${chidi.token}` },
    });
    assert.equal(chidiOver.status, 200);
    assert.equal(chidiOver.json.data.availableBalanceKobo, 2_500_050);

    const overdraft = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chidi.token}` },
      body: {
        recipientAccountNumber: adaWallet.accountNumber,
        amountNgn: '40000.00',
        narration: 'Overdraft attempt',
      },
    });
    assert.equal(overdraft.status, 422);
    assert.equal(overdraft.json.error.code, 'INSUFFICIENT_FUNDS');

    // 11. Treasury posts 3-leg settlement debit with ₦50.00 fee on Ada's wallet
    const debitWithFee = await apiJson('/api/admin/ledger/settlement/debit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: {
        accountId: adaWallet.id,
        amountNgn: '10000.00',
        feeNgn: '50.00',
        narration: 'Verified Outbound Settlement Payout',
      },
    });
    assert.equal(debitWithFee.status, 201);
    assert.equal(debitWithFee.json.data.entries.length, 3);

    // 12. Freeze Ada's wallet -> blocks outgoing P2P transfer -> unfreeze restores
    const freezeRes = await apiJson(`/api/admin/ledger/accounts/${adaWallet.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: { status: 'FROZEN', reason: 'Temporary fraud investigation' },
    });
    assert.equal(freezeRes.status, 200);

    const frozenTransfer = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${ada.token}` },
      body: {
        recipientAccountNumber: chidiWallet.accountNumber,
        amountNgn: '1000.00',
        narration: 'Should fail while frozen',
      },
    });
    assert.equal(frozenTransfer.status, 403);
    assert.equal(frozenTransfer.json.error.code, 'ACCOUNT_RESTRICTED');

    const unfreezeRes = await apiJson(`/api/admin/ledger/accounts/${adaWallet.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: { status: 'ACTIVE', reason: 'Investigation cleared' },
    });
    assert.equal(unfreezeRes.status, 200);

    // 13. Reverse the P2P transfer -> restores exact kobo balances and blocks double-reversal
    const p2pTxId = p2p1.json.data.transaction.id as string;
    const rev1 = await apiJson(`/api/admin/ledger/transactions/${p2pTxId}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: { reason: 'Customer-confirmed mistaken recipient reversal' },
    });
    assert.equal(rev1.status, 201);

    const revAgain = await apiJson(`/api/admin/ledger/transactions/${p2pTxId}/reverse`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${financeOfficer.token}` },
      body: { reason: 'Duplicate reversal attempt' },
    });
    assert.equal(revAgain.status, 409);
    assert.equal(revAgain.json.error.code, 'ALREADY_REVERSED');

    // Chidi's balance is back to exact 0 kobo; Ada's is 10,000,000 - 1,005,000 = 8,995,000 kobo
    const [adaFinal, chidiFinal] = await Promise.all([
      apiJson('/api/wallet/overview', { headers: { Authorization: `Bearer ${ada.token}` } }),
      apiJson('/api/wallet/overview', { headers: { Authorization: `Bearer ${chidi.token}` } }),
    ]);
    assert.equal(adaFinal.json.data.availableBalanceKobo, 8_995_000);
    assert.equal(chidiFinal.json.data.availableBalanceKobo, 0);

    // 14. Trial Balance verification: Assets(9,000,000) = Liabilities(8,995,000) + Revenue(5,000)
    const prevBreakGlass = process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
    process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = 'true';
    try {
      const tb = await apiJson('/api/admin/ledger/trial-balance', {
        headers: { 'x-admin-key': process.env.ADMIN_API_KEY! },
      });
      assert.equal(tb.status, 200);
      assert.equal(tb.json.data.isBalanced, true);
      assert.equal(tb.json.data.discrepancyKobo, 0);
      assert.equal(tb.json.data.accountingEquationDeltaKobo, 0);
      assert.equal(tb.json.data.totalDebitsKobo, tb.json.data.totalCreditsKobo);
      assert.equal(tb.json.data.totalsByTypeKobo.ASSET, 9_000_000);
      assert.equal(tb.json.data.totalsByTypeKobo.LIABILITY, 8_995_000);
      assert.equal(tb.json.data.totalsByTypeKobo.REVENUE, 5_000);
    } finally {
      if (prevBreakGlass === undefined) delete process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
      else process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = prevBreakGlass;
    }
  });
});
