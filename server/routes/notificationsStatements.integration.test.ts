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
import {
  customerNotificationStore,
  sanitizeActionUrl,
} from '../services/customerNotificationStore';
import { sanitizeCsvCell } from '../services/statementService';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-step7-notif-statements-key-2026';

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

async function reqText(
  baseUrl: string,
  path: string,
  options?: { method?: string; headers?: Record<string, string> }
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method || 'GET',
    headers: options?.headers || {},
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}

async function registerCustomer(baseUrl: string, email: string, firstName: string, lastName: string) {
  const reg = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348035558899',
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

test('Unit: CSV formula injection neutralization & safe internal actionUrl allowlist', () => {
  assert.equal(sanitizeCsvCell(`=CMD|' /C calc'!A0`), `'=CMD|' /C calc'!A0`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A5)'), `'+SUM(A1:A5)`);
  assert.equal(sanitizeCsvCell('-2+3'), `'-2+3`);
  assert.equal(sanitizeCsvCell('@HYPERLINK("https://evil.test")'), `"'@HYPERLINK(""https://evil.test"")"`);
  assert.equal(sanitizeCsvCell('   =1+1'), `'   =1+1`);
  assert.equal(sanitizeCsvCell('Normal narration, with comma'), '"Normal narration, with comma"');

  assert.equal(sanitizeActionUrl('/app/statements'), '/app/statements');
  assert.equal(sanitizeActionUrl('/app/statements?tab=notifications'), '/app/statements?tab=notifications');
  assert.equal(sanitizeActionUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeActionUrl('https://evil.example/phish'), null);
  assert.equal(sanitizeActionUrl('//evil.example/phish'), null);
});

test('Step 7: Live Notifications, Email Receipts, Preferences, Reconciled Wallet & Loan Statements, CSV Hardening & IDOR Checks', async () => {
  resetEmailStateForTests();
  customerNotificationStore.resetForTests();

  const sentEmails: EmailTransportPayload[] = [];
  setEmailTransportForTests({
    async send(payload) {
      sentEmails.push(payload);
      return { ok: true, id: `msg_${sentEmails.length}` };
    },
  });

  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.notif.${suffix}@example.com`, 'Alice', 'Bello');
    const bob = await registerCustomer(baseUrl, `bob.notif.${suffix}@example.com`, 'Bob', 'Okafor');
    const admin = await registerCustomer(baseUrl, `admin.notif.${suffix}@example.com`, 'Tunde', 'Finance');

    const adminUser = await userStore.findById(admin.userId);
    assert.ok(adminUser);
    adminUser.roles.push(UserRole.FINANCE, UserRole.COMPLIANCE);
    adminUser.permissions = RbacService.getPermissionsForRoles(adminUser.roles);

    // 1. Operational health endpoint exposes non-sensitive flags
    const health = await reqJson(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.operational.notificationsEnabled, true);
    assert.equal(health.json.data.operational.statementsEnabled, true);
    assert.equal('apiKey' in health.json.data.operational, false);

    // 2. Unauthenticated requests fail closed
    assert.equal((await reqJson(baseUrl, '/api/notifications')).status, 401);
    assert.equal((await reqJson(baseUrl, '/api/statements/wallet')).status, 401);
    assert.equal((await reqText(baseUrl, '/api/statements/wallet/csv')).status, 401);

    // 3. Complete Tier 1 KYC & activate NGN wallets for Alice and Bob
    const wallets: Record<string, string> = {};
    for (const cust of [alice, bob]) {
      const kyc = await reqJson(baseUrl, '/api/kyc/tier-1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust.token}` },
        body: {
          dateOfBirth: '1992-05-14',
          gender: 'FEMALE',
          residentialAddress: '18 Adeola Odeku, Victoria Island',
          city: 'Lagos',
          state: 'Lagos',
          nationality: 'NG',
          occupation: 'Software Architect',
          sourceOfFunds: 'SALARY',
        },
      });
      assert.equal(kyc.status, 200);

      const prov = await reqJson(baseUrl, '/api/wallet/provision', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cust.token}` },
      });
      assert.equal(prov.status, 201);
      wallets[cust.userId] = prov.json.data.wallet.accountNumber;
    }

    // 4. Fund Alice's wallet with ₦100,000 using a formula-like narration to verify CSV hardening
    const formulaNarration = `=SUM(A1:A5) Treasury settlement ${suffix}`;
    const fund = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${admin.token}`,
        'Idempotency-Key': `fund-stm-${suffix}`,
      },
      body: {
        userId: alice.userId,
        amountNgn: 100000,
        narration: formulaNarration,
        externalReference: `NIP-STM-${suffix}`,
      },
    });
    assert.equal(fund.status, 201, `Funding failed: ${JSON.stringify(fund.json)}`);

    // 5. Alice sends ₦15,000 P2P transfer to Bob — both Alice & Bob receive live alerts + email receipts
    const p2p = await reqJson(baseUrl, '/api/wallet/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `p2p-stm-${suffix}`,
      },
      body: {
        recipientAccountNumber: wallets[bob.userId],
        amountNgn: 15000,
        narration: 'Invoice settlement for advisory',
      },
    });
    assert.equal(p2p.status, 201, `P2P failed: ${JSON.stringify(p2p.json)}`);

    // 6. Alice pays EKEDC Prepaid Electricity (₦5,000 + ₦100 fee) — receipt email contains prepaid token
    const elec = await reqJson(baseUrl, '/api/bills/pay', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `elec-stm-${suffix}`,
      },
      body: {
        billerCode: 'EKEDC_PREPAID',
        customerIdentifier: '45098765432',
        amountNgn: 5000,
      },
    });
    assert.equal(elec.status, 201, `Electricity failed: ${JSON.stringify(elec.json)}`);
    const elecToken = elec.json.data.bill.fulfillmentToken as string;
    assert.ok(elecToken);

    const elecEmail = sentEmails.find(
      (e) => e.to === alice.email && e.text.includes(elecToken)
    );
    assert.ok(elecEmail, 'Expected transactional electricity receipt email containing meter token');

    // 7. Alice applies for a loan, Finance approves & disburses, Alice makes a repayment
    const apply = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `loan-apply-${suffix}`,
      },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 250000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Working capital bridge',
      },
    });
    assert.equal(apply.status, 201, `Loan apply failed: ${JSON.stringify(apply.json)}`);
    const loanId = apply.json.data.loan.id as string;

    const approve = await reqJson(baseUrl, `/api/admin/loans/${loanId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${admin.token}` },
      body: { decisionNotes: 'Approved for statement verification.' },
    });
    assert.equal(approve.status, 200, `Loan approve failed: ${JSON.stringify(approve.json)}`);

    const repay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `loan-repay-${suffix}`,
      },
      body: { amountNgn: 10000 },
    });
    assert.equal(repay.status, 201, `Loan repay failed: ${JSON.stringify(repay.json)}`);

    // 8. Verify live notifications for Alice and Bob
    const aliceNotifs = await reqJson(baseUrl, '/api/notifications', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceNotifs.status, 200);
    assert.equal(aliceNotifs.headers.get('cache-control'), 'no-store, private');
    assert.ok(
      aliceNotifs.json.data.notifications.length >= 6,
      `Expected >= 6 notifications for Alice, got ${aliceNotifs.json.data.notifications.length}`
    );
    assert.equal(aliceNotifs.json.data.unreadCount, aliceNotifs.json.data.notifications.length);

    const bobNotifs = await reqJson(baseUrl, '/api/notifications', {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobNotifs.status, 200);
    assert.ok(
      bobNotifs.json.data.notifications.some((n: any) => String(n.title).includes('Transfer Received')),
      'Expected Bob to receive live P2P credit notification'
    );
    const bobCreditEmail = sentEmails.find(
      (e) => e.to === bob.email && e.subject.includes('Transfer Received')
    );
    assert.ok(bobCreditEmail, 'Expected Bob to receive transactional credit receipt email');
    assert.match(
      bobCreditEmail.text,
      /Available Balance: ₦15,000\.00/,
      'Expected Bob credit email to include post-transaction available balance'
    );
    assert.match(
      bobCreditEmail.html,
      /<strong>Available Balance:<\/strong> ₦15,000\.00/
    );

    const aliceFundEmail = sentEmails.find(
      (e) => e.to === alice.email && e.subject.includes('Wallet Settlement Credit Posted')
    );
    assert.ok(aliceFundEmail, 'Expected Alice settlement credit email');
    assert.match(aliceFundEmail.text, /Available Balance: ₦100,000\.00/);

    const aliceDebitEmail = sentEmails.find(
      (e) => e.to === alice.email && e.subject.includes('Transfer Sent')
    );
    assert.ok(aliceDebitEmail, 'Expected Alice P2P debit email');
    assert.match(aliceDebitEmail.text, /Available Balance: ₦85,000\.00/);
    assert.match(aliceDebitEmail.html, /<strong>Available Balance:<\/strong> ₦85,000\.00/);

    assert.match(
      elecEmail.text,
      /Available Balance: ₦79,900\.00/,
      'Expected Alice electricity debit email to include post-transaction available balance'
    );

    const aliceLoanCreditEmail = sentEmails.find(
      (e) => e.to === alice.email && e.subject.includes('Loan Approved & Disbursed')
    );
    assert.ok(aliceLoanCreditEmail, 'Expected Alice loan disbursement credit email');
    assert.match(aliceLoanCreditEmail.text, /Available Balance: ₦/);

    const aliceLoanRepayEmail = sentEmails.find(
      (e) => e.to === alice.email && e.subject.includes('Loan Repayment Posted')
    );
    assert.ok(aliceLoanRepayEmail, 'Expected Alice loan repayment debit email');
    assert.match(aliceLoanRepayEmail.text, /Available Balance: ₦/);

    // 9. IDOR protection: Bob cannot mark Alice's notification as read
    const firstAliceNotifId = aliceNotifs.json.data.notifications[0].id as string;
    const idorRead = await reqJson(baseUrl, `/api/notifications/${firstAliceNotifId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(idorRead.status, 404);

    // Alice marks one notification read, then marks all remaining read
    const markOne = await reqJson(baseUrl, `/api/notifications/${firstAliceNotifId}/read`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(markOne.status, 200);
    assert.equal(markOne.json.data.notification.isRead, true);

    const markAll = await reqJson(baseUrl, '/api/notifications/read-all', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(markAll.status, 200);
    assert.ok(markAll.json.data.markedCount >= 5);

    const afterReadAll = await reqJson(baseUrl, '/api/notifications?unreadOnly=true', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(afterReadAll.status, 200);
    assert.equal(afterReadAll.json.data.unreadCount, 0);
    assert.equal(afterReadAll.json.data.notifications.length, 0);

    // 10. Preference enforcement: Alice opts out of wallet email alerts; subsequent P2P still creates in-app alert without sending Alice an email
    const badPref = await reqJson(baseUrl, '/api/notifications/preferences', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { emailWalletAlerts: 'nope' },
    });
    assert.equal(badPref.status, 400);

    const optOut = await reqJson(baseUrl, '/api/notifications/preferences', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { emailWalletAlerts: false },
    });
    assert.equal(optOut.status, 200);
    assert.equal(optOut.json.data.preferences.emailWalletAlerts, false);

    const aliceEmailsBefore = sentEmails.filter((e) => e.to === alice.email).length;
    const p2p2 = await reqJson(baseUrl, '/api/wallet/transfer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `p2p-optout-${suffix}`,
      },
      body: {
        recipientAccountNumber: wallets[bob.userId],
        amountNgn: 1000,
        narration: 'Opt-out verification transfer',
      },
    });
    assert.equal(p2p2.status, 201);
    const aliceEmailsAfter = sentEmails.filter((e) => e.to === alice.email).length;
    assert.equal(aliceEmailsAfter, aliceEmailsBefore, 'Opted-out wallet email should not be sent');

    const aliceUnreadAfterOptOut = await reqJson(baseUrl, '/api/notifications?unreadOnly=true', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceUnreadAfterOptOut.json.data.unreadCount, 1);

    // 11. Monthly Wallet Statement JSON: exact kobo reconciliation + SHA-256 checksum
    const now = new Date();
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    const invalidMonth = await reqJson(baseUrl, '/api/statements/wallet?month=2026-13', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(invalidMonth.status, 400);

    const walletStm = await reqJson(baseUrl, `/api/statements/wallet?month=${currentMonth}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(walletStm.status, 200);
    assert.equal(walletStm.headers.get('cache-control'), 'no-store, private');
    const stm = walletStm.json.data;
    assert.equal(stm.month, currentMonth);
    assert.equal(stm.openingBalanceKobo, 0);
    // Credits: ₦100,000 settlement + ₦49,500 net loan disbursement = ₦149,500 (14,950,000 kobo)
    assert.equal(stm.totalCreditsKobo, 14_950_000);
    // Debits: ₦15,000 P2P + ₦5,100 EKEDC (5,000 + 100 fee) + ₦10,000 loan repay + ₦1,000 P2P = ₦31,100 (3,110,000 kobo)
    assert.equal(stm.totalDebitsKobo, 3_110_000);
    assert.equal(stm.closingBalanceKobo, 11_840_000);
    assert.equal(stm.isReconciled, true);
    assert.match(stm.verificationHash, /^[A-F0-9]{64}$/);
    assert.ok(stm.entries.length >= 5);

    // 12. Monthly Wallet Statement CSV: headers + formula injection neutralization
    const walletCsv = await reqText(baseUrl, `/api/statements/wallet/csv?month=${currentMonth}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(walletCsv.status, 200);
    assert.match(walletCsv.headers.get('content-type') || '', /text\/csv/);
    assert.equal(walletCsv.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(walletCsv.headers.get('cache-control'), 'no-store, private');
    assert.match(
      walletCsv.headers.get('content-disposition') || '',
      new RegExp(`beyond-wallet-statement-${currentMonth}\\.csv`)
    );
    assert.ok(walletCsv.text.includes(stm.verificationHash));
    assert.ok(
      walletCsv.text.includes(`'=SUM(A1:A5) Treasury settlement ${suffix}`),
      'Formula narration must be neutralized with leading single quote in CSV'
    );

    // 13. Email Monthly Statement Summary
    const emailStm = await reqJson(baseUrl, '/api/statements/wallet/email', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { month: currentMonth },
    });
    assert.equal(emailStm.status, 200);
    assert.equal(emailStm.json.data.emailStatus, 'accepted');
    assert.ok(
      sentEmails.some(
        (e) =>
          e.to === alice.email &&
          e.subject.includes('Statement Summary') &&
          e.text.includes(stm.verificationHash.slice(0, 24))
      ),
      'Expected monthly statement summary email with verification checksum'
    );

    // 14. Loan Facility Statement JSON & CSV + IDOR protection
    const loanStm = await reqJson(baseUrl, `/api/statements/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(loanStm.status, 200);
    assert.equal(loanStm.json.data.loan.id, loanId);
    assert.equal(loanStm.json.data.totalPaidKobo, 1_000_000);
    assert.match(loanStm.json.data.verificationHash, /^[A-F0-9]{64}$/);

    const loanCsv = await reqText(baseUrl, `/api/statements/loans/${loanId}/csv`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(loanCsv.status, 200);
    assert.match(loanCsv.headers.get('content-type') || '', /text\/csv/);
    assert.equal(loanCsv.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(loanCsv.text.includes('AMORTIZATION SCHEDULE'));
    assert.ok(loanCsv.text.includes('REPAYMENT HISTORY'));

    // IDOR: Bob cannot read Alice's loan statement JSON or CSV
    const bobLoanJson = await reqJson(baseUrl, `/api/statements/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobLoanJson.status, 404);
    const bobLoanCsv = await reqText(baseUrl, `/api/statements/loans/${loanId}/csv`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobLoanCsv.status, 404);
  } finally {
    resetEmailStateForTests();
    customerNotificationStore.resetForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
