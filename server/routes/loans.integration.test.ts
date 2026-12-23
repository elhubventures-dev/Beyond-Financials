import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';
process.env.ADMIN_API_KEY = 'test-step5-loans-key-2026';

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
      phone: '+2348035551234',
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

test('Step 5: Transparent Credit, Underwriting Disbursement, Wallet Repayment, IDOR & GL Trial Balance', async () => {
  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(baseUrl, `alice.step5.${suffix}@example.com`, 'Alice', 'Bello');
    const bob = await registerCustomer(baseUrl, `bob.step5.${suffix}@example.com`, 'Bob', 'Danjuma');
    const underwriter = await registerCustomer(baseUrl, `uw.step5.${suffix}@example.com`, 'Chidi', 'Credit');

    // Grant FINANCE role to underwriter
    const uwUser = await userStore.findById(underwriter.userId);
    assert.ok(uwUser);
    uwUser.roles.push(UserRole.FINANCE);
    uwUser.permissions = RbacService.getPermissionsForRoles(uwUser.roles);

    // 1. Fail-closed unauthenticated access
    const unauthCust = await reqJson(baseUrl, '/api/loans/overview');
    assert.equal(unauthCust.status, 401);
    const unauthAdmin = await reqJson(baseUrl, '/api/admin/loans/portfolio');
    assert.equal(unauthAdmin.status, 401);

    // 2. Tier 0 borrower is blocked from applying
    const tier0Apply = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 200000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Equipment upgrade for work',
      },
    });
    assert.equal(tier0Apply.status, 403);
    assert.equal(tier0Apply.json.error.code, 'KYC_TIER_INSUFFICIENT');

    // 3. Complete Tier 1 KYC & activate NGN wallet for Alice and Bob
    for (const cust of [alice, bob]) {
      const kyc = await reqJson(baseUrl, '/api/kyc/tier-1', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${cust.token}` },
        body: {
          dateOfBirth: '1993-06-15',
          gender: 'FEMALE',
          residentialAddress: '24 Marina Road, Lagos Island',
          city: 'Lagos',
          state: 'Lagos',
          nationality: 'NG',
          occupation: 'Operations Analyst',
          sourceOfFunds: 'Salary',
        },
      });
      assert.equal(kyc.status, 200);

      const prov = await reqJson(baseUrl, '/api/wallet/provision', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cust.token}` },
      });
      assert.equal(prov.status, 201);
    }

    // 4. Exact kobo quote calculation (₦50,000, 3 months, 3.5%/mo, 1% origination)
    const quoteRes = await reqJson(baseUrl, '/api/loans/quote', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
      },
    });
    assert.equal(quoteRes.status, 200);
    assert.equal(quoteRes.json.data.principalKobo, 5_000_000);
    assert.equal(quoteRes.json.data.originationFeeKobo, 50_000);
    assert.equal(quoteRes.json.data.netDisbursedKobo, 4_950_000);
    assert.equal(quoteRes.json.data.totalInterestKobo, 525_000);
    assert.equal(quoteRes.json.data.totalRepayableKobo, 5_525_000);
    assert.equal(quoteRes.json.data.schedulePreview.length, 3);

    // 5. Tier 1 borrower blocked from Tier 2 product
    const tier2Blocked = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        productCode: 'SALARY_ADVANCE',
        principalNgn: 100000,
        tenorMonths: 6,
        monthlyIncomeNgn: 300000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Annual rent balance',
      },
    });
    assert.equal(tier2Blocked.status, 403);
    assert.equal(tier2Blocked.json.error.code, 'KYC_TIER_INSUFFICIENT');

    // 6. Affordability cap (60% DTI) blocks unaffordable application
    const dtiBlocked = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 1,
        monthlyIncomeNgn: 50000, // ₦51,750 installment > 60% of ₦50,000
        employmentStatus: 'EMPLOYED',
        purpose: 'Short bridge expense',
      },
    });
    assert.equal(dtiBlocked.status, 422);
    assert.equal(dtiBlocked.json.error.code, 'AFFORDABILITY_CAP_EXCEEDED');

    // 7. Submit valid application with idempotency replay
    const applyKey = `idem-apply-${suffix}`;
    const apply1 = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': applyKey,
      },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 200000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Laptop replacement for freelance work',
      },
    });
    assert.equal(apply1.status, 201, `Apply failed: ${JSON.stringify(apply1.json)}`);
    const loanId = apply1.json.data.loan.id as string;
    assert.equal(apply1.json.data.loan.status, 'PENDING_REVIEW');

    const applyReplay = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': applyKey,
      },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 50000,
        tenorMonths: 3,
        monthlyIncomeNgn: 200000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Laptop replacement for freelance work',
      },
    });
    assert.equal(applyReplay.status, 200);
    assert.equal(applyReplay.json.data.idempotentReplay, true);
    assert.equal(applyReplay.json.data.loan.id, loanId);

    // Second concurrent open loan blocked
    const secondLoan = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 20000,
        tenorMonths: 2,
        monthlyIncomeNgn: 200000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Second concurrent loan attempt',
      },
    });
    assert.equal(secondLoan.status, 409);
    assert.equal(secondLoan.json.error.code, 'OPEN_LOAN_EXISTS');

    // 8. IDOR check: Bob cannot inspect or repay Alice's loan
    const idorRead = await reqJson(baseUrl, `/api/loans/${loanId}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(idorRead.status, 404);
    const idorRepay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${bob.token}` },
      body: { amountNgn: 1000 },
    });
    assert.equal(idorRepay.status, 404);

    // 9. Finance underwriter approves & disburses loan
    const approveRes = await reqJson(baseUrl, `/api/admin/loans/${loanId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${underwriter.token}` },
      body: { decisionNotes: 'Verified KYC Tier 1 and affordability ratio.' },
    });
    assert.equal(approveRes.status, 200, `Approve failed: ${JSON.stringify(approveRes.json)}`);
    assert.equal(approveRes.json.data.loan.status, 'ACTIVE');
    assert.equal(approveRes.json.data.loan.principalOutstandingKobo, 5_000_000);
    assert.equal(approveRes.json.data.loan.interestOutstandingKobo, 525_000);
    assert.equal(approveRes.json.data.loan.installments.length, 3);

    // Double-approval rejected
    const doubleApprove = await reqJson(baseUrl, `/api/admin/loans/${loanId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${underwriter.token}` },
      body: {},
    });
    assert.equal(doubleApprove.status, 409);

    // Verify Alice's wallet received exact net proceeds (₦49,500.00)
    const aliceWalletAfterDisb = await reqJson(baseUrl, '/api/wallet/overview', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(aliceWalletAfterDisb.status, 200);
    assert.equal(aliceWalletAfterDisb.json.data.availableBalanceKobo, 4_950_000);
    const aliceWalletAccountNumber = aliceWalletAfterDisb.json.data.wallet.accountNumber as string;

    // 10. Overpayment blocked
    const overpay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { amountNgn: 60000 },
    });
    assert.equal(overpay.status, 422);
    assert.equal(overpay.json.error.code, 'REPAYMENT_EXCEEDS_BALANCE');

    // 11. Partial repayment (₦20,000) + idempotent replay
    const repayKey1 = `idem-repay1-${suffix}`;
    const repay1 = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': repayKey1,
      },
      body: { amountNgn: 20000 },
    });
    assert.equal(repay1.status, 201, `Repay 1 failed: ${JSON.stringify(repay1.json)}`);
    assert.equal(repay1.json.data.repayment.interestPaidKobo, 525_000);
    assert.equal(repay1.json.data.repayment.principalPaidKobo, 1_475_000);
    assert.equal(repay1.json.data.loan.principalOutstandingKobo, 3_525_000);
    assert.equal(repay1.json.data.loan.interestOutstandingKobo, 0);

    const repay1Replay = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': repayKey1,
      },
      body: { amountNgn: 20000 },
    });
    assert.equal(repay1Replay.status, 200);
    assert.equal(repay1Replay.json.data.idempotentReplay, true);

    // Portfolio GL reconciliation while loan is ACTIVE
    const portfolioMid = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${underwriter.token}` },
    });
    assert.equal(portfolioMid.status, 200);
    assert.equal(portfolioMid.json.data.reconciliation.isReconciled, true);
    assert.equal(portfolioMid.json.data.reconciliation.loansReceivableGlKobo, 3_525_000);
    assert.equal(portfolioMid.json.data.reconciliation.interestIncomeGlKobo, 525_000);

    // 12. Top up Alice's wallet via Treasury settlement credit so she can finish full payoff (₦35,250)
    const settleTopup = await reqJson(baseUrl, '/api/admin/ledger/settlement/credit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${underwriter.token}` },
      body: {
        userId: alice.userId,
        amountNgn: 10000,
        narration: 'Salary inflow settlement credit',
        idempotencyKey: `topup-${suffix}`,
      },
    });
    assert.equal(settleTopup.status, 201);

    const payoff = await reqJson(baseUrl, `/api/loans/${loanId}/repay`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${alice.token}`,
        'Idempotency-Key': `idem-payoff-${suffix}`,
      },
      body: { amountNgn: 35250 },
    });
    assert.equal(payoff.status, 201, `Payoff failed: ${JSON.stringify(payoff.json)}`);
    assert.equal(payoff.json.data.loan.status, 'REPAID');
    assert.equal(payoff.json.data.loan.principalOutstandingKobo, 0);
    assert.equal(payoff.json.data.loan.interestOutstandingKobo, 0);
    assert.ok(
      payoff.json.data.loan.installments.every((i: any) => i.status === 'PAID'),
      'All installments must be marked PAID after full payoff'
    );

    // 13. Alice can now apply again; underwriter declines with zero ledger impact
    const secondApp = await reqJson(baseUrl, '/api/loans/apply', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        productCode: 'PERSONAL_FLEX',
        principalNgn: 30000,
        tenorMonths: 2,
        monthlyIncomeNgn: 200000,
        employmentStatus: 'EMPLOYED',
        purpose: 'Seasonal inventory purchase',
      },
    });
    assert.equal(secondApp.status, 201);
    const secondLoanId = secondApp.json.data.loan.id as string;

    const rejectRes = await reqJson(baseUrl, `/api/admin/loans/${secondLoanId}/reject`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${underwriter.token}` },
      body: { reason: 'Awaiting updated payslip confirmation.' },
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.json.data.loan.status, 'REJECTED');

    // 14. Final Portfolio Reconciliation & Global Double-Entry Trial Balance
    const portfolioFinal = await reqJson(baseUrl, '/api/admin/loans/portfolio', {
      headers: { Authorization: `Bearer ${underwriter.token}` },
    });
    assert.equal(portfolioFinal.status, 200);
    assert.equal(portfolioFinal.json.data.reconciliation.isReconciled, true);
    assert.equal(portfolioFinal.json.data.reconciliation.loansReceivableGlKobo, 0);
    assert.equal(portfolioFinal.json.data.reconciliation.interestIncomeGlKobo, 525_000);

    const tbRes = await reqJson(baseUrl, '/api/admin/ledger/trial-balance', {
      headers: { Authorization: `Bearer ${underwriter.token}` },
    });
    assert.equal(tbRes.status, 200);
    assert.equal(tbRes.json.data.isBalanced, true);
    assert.equal(tbRes.json.data.discrepancyKobo, 0);
    assert.equal(tbRes.json.data.accountingEquationDeltaKobo, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
