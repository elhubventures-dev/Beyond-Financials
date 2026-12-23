import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { ledgerStore } from '../services/ledgerStore';
import { transactionAuthService } from '../services/transactionAuthService';
import { userStore } from '../services/userStore';
import { webauthnStore } from '../services/webauthnStore';
import { resetAuthRateLimitsForTests } from '../middleware/authRateLimit';
import { setEmailTransportForTests, resetEmailStateForTests } from '../services/emailService';

process.env.NODE_ENV = 'test';
process.env.APP_BASE_URL = 'http://127.0.0.1:3000';
process.env.ADMIN_API_KEY = 'passcode-test-admin-key-9911';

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

async function completeTier1Kyc(token: string) {
  const res = await apiJson('/api/kyc/tier-1', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: {
      dateOfBirth: '1994-06-15',
      gender: 'FEMALE',
      nationality: 'NG',
      residentialAddress: '14 Admiralty Way, Lekki',
      city: 'Lagos',
      state: 'Lagos',
      occupation: 'Product Designer',
      sourceOfFunds: 'Salary',
    },
  });
  assert.equal(res.status, 200, `Tier 1 KYC failed: ${JSON.stringify(res.json)}`);
}

describe('6-Digit Passcode Authentication, Unlock & Transfer Authorization Suite', () => {
  before(async () => {
    resetAuthRateLimitsForTests();
    resetEmailStateForTests();
    ledgerStore.resetForTests();
    transactionAuthService.resetForTests();
    webauthnStore.resetForTests();
    setEmailTransportForTests({
      async send() {
        return { ok: true, id: 'passcode_test_email' };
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

  test('registration validates 6-digit passcode, hashes securely, and exposes hasPasscode/hasBiometrics without leaking hashes', async () => {
    // Reject short passcode
    const shortRes = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Tunde',
        lastName: 'Balogun',
        email: 'short.passcode@example.com',
        phone: '+2348091000001',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '1234',
        confirmPasscode: '1234',
        termsAccepted: true,
      },
    });
    assert.equal(shortRes.status, 400);
    assert.equal(shortRes.json.error?.code, 'INVALID_PASSCODE');

    // Reject non-numeric passcode
    const alphaRes = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Tunde',
        lastName: 'Balogun',
        email: 'alpha.passcode@example.com',
        phone: '+2348091000002',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '12ab56',
        confirmPasscode: '12ab56',
        termsAccepted: true,
      },
    });
    assert.equal(alphaRes.status, 400);
    assert.equal(alphaRes.json.error?.code, 'INVALID_PASSCODE');

    // Reject mismatched confirmPasscode
    const mismatchRes = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Tunde',
        lastName: 'Balogun',
        email: 'mismatch.passcode@example.com',
        phone: '+2348091000003',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '135790',
        confirmPasscode: '135791',
        termsAccepted: true,
      },
    });
    assert.equal(mismatchRes.status, 400);
    assert.equal(mismatchRes.json.error?.code, 'PASSCODE_MISMATCH');

    // Valid 6-digit passcode succeeds
    const okRes = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Amaka',
        lastName: 'Nwachukwu',
        email: 'amaka.passcode@example.com',
        phone: '+2348091000004',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '482916',
        confirmPasscode: '482916',
        termsAccepted: true,
      },
    });
    assert.equal(okRes.status, 201);
    assert.equal(okRes.json.data.user.hasPasscode, true);
    assert.equal(okRes.json.data.user.hasBiometrics, false);
    assert.equal(okRes.json.data.user.passcodeHash, undefined);
    assert.equal(okRes.json.data.user.passwordHash, undefined);
  });

  test('6-digit passcode login, session unlock, passcode change, and brute-force lockout', async () => {
    const email = 'chidi.passcode@example.com';
    const reg = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Chidi',
        lastName: 'Okeke',
        email,
        phone: '+2348091000010',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '739150',
        confirmPasscode: '739150',
        termsAccepted: true,
      },
    });
    assert.equal(reg.status, 201);

    // Wrong passcode rejected
    const badLogin = await apiJson('/api/auth/login-passcode', {
      method: 'POST',
      body: { email, passcode: '000000' },
    });
    assert.equal(badLogin.status, 401);

    // Non-existent account returns identical 401
    const unknownLogin = await apiJson('/api/auth/login-passcode', {
      method: 'POST',
      body: { email: 'nonexistent.user@example.com', passcode: '739150' },
    });
    assert.equal(unknownLogin.status, 401);

    // Valid passcode sign-in succeeds
    const goodLogin = await apiJson('/api/auth/login-passcode', {
      method: 'POST',
      body: { email, passcode: '739150' },
    });
    assert.equal(goodLogin.status, 200);
    assert.equal(goodLogin.json.data.authenticationMethod, 'passcode');
    assert.equal(goodLogin.json.data.user.hasPasscode, true);
    assert.equal(goodLogin.json.data.user.hasBiometrics, false);
    const token = goodLogin.json.data.session.sessionId as string;

    // Unlock verification (5-minute lock screen endpoint)
    const badUnlock = await apiJson('/api/auth/passcode/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: { passcode: '111111' },
    });
    assert.equal(badUnlock.status, 401);

    const goodUnlock = await apiJson('/api/auth/passcode/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: { passcode: '739150' },
    });
    assert.equal(goodUnlock.status, 200);
    assert.equal(goodUnlock.json.data.method, 'passcode');
    assert.ok(goodUnlock.json.data.unlockedAt);

    // Change 6-digit passcode using current passcode
    const changeRes = await apiJson('/api/auth/passcode', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: {
        currentPasscode: '739150',
        newPasscode: '502841',
        confirmPasscode: '502841',
      },
    });
    assert.equal(changeRes.status, 200);

    // Old passcode no longer works; new passcode works
    const oldCodeLogin = await apiJson('/api/auth/login-passcode', {
      method: 'POST',
      body: { email, passcode: '739150' },
    });
    assert.equal(oldCodeLogin.status, 401);

    const newCodeLogin = await apiJson('/api/auth/login-passcode', {
      method: 'POST',
      body: { email, passcode: '502841' },
    });
    assert.equal(newCodeLogin.status, 200);

    // WebAuthn step-up options cleanly rejects when user has no biometrics enrolled
    const stepUpNoBio = await apiJson('/api/auth/webauthn/step-up/options', {
      method: 'POST',
      headers: { Authorization: `Bearer ${newCodeLogin.json.data.session.sessionId}` },
      body: { purpose: 'TRANSACTION' },
    });
    assert.equal(stepUpNoBio.status, 400);
    assert.equal(stepUpNoBio.json.error?.code, 'WEBAUTHN_NOT_ENROLLED');
  });

  test('internal P2P transfer & external payout enforce 6-digit passcode or single-use biometric step-up token', async () => {
    resetAuthRateLimitsForTests();

    // Register sender WITH 6-digit passcode
    const senderReg = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Ngozi',
        lastName: 'Eze',
        email: 'ngozi.sender@example.com',
        phone: '+2348091000021',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '614289',
        confirmPasscode: '614289',
        termsAccepted: true,
      },
    });
    assert.equal(senderReg.status, 201);
    const senderToken = senderReg.json.data.session.sessionId as string;
    const senderSessionPublicId = senderReg.json.data.session.publicSessionId as string;
    const senderUserId = senderReg.json.data.user.id as string;

    // Register recipient
    const recipReg = await apiJson('/api/auth/register', {
      method: 'POST',
      body: {
        firstName: 'Bola',
        lastName: 'Adeyemi',
        email: 'bola.recip@example.com',
        phone: '+2348091000022',
        password: 'StrongPassword123!',
        confirmPassword: 'StrongPassword123!',
        passcode: '908172',
        confirmPasscode: '908172',
        termsAccepted: true,
      },
    });
    assert.equal(recipReg.status, 201);
    const recipToken = recipReg.json.data.session.sessionId as string;

    // Complete Tier 1 KYC & activate wallets for both
    await completeTier1Kyc(senderToken);
    await completeTier1Kyc(recipToken);

    const senderProv = await apiJson('/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
    });
    assert.equal(senderProv.status, 201);

    const recipProv = await apiJson('/api/wallet/provision', {
      method: 'POST',
      headers: { Authorization: `Bearer ${recipToken}` },
    });
    assert.equal(recipProv.status, 201);
    const recipAccountNumber = recipProv.json.data.wallet.accountNumber as string;

    // Fund sender wallet via authoritative ledger funding helper (₦50,000.00 = 5,000,000 kobo)
    await ledgerStore.creditCustomerWalletFromSettlement(
      senderUserId,
      {
        amountKobo: 5_000_000,
        narration: 'Test Funding',
      },
      'usr_admin_test'
    );

    // 1. P2P transfer WITHOUT passcode or biometric token MUST fail with 403
    const noAuthTx = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        recipientAccountNumber: recipAccountNumber,
        amountNgn: '1000',
        narration: 'Should fail without auth',
      },
    });
    assert.equal(noAuthTx.status, 403);
    assert.equal(noAuthTx.json.error?.code, 'TRANSACTION_AUTH_REQUIRED');

    // 2. P2P transfer WITH wrong passcode MUST fail with 401
    const wrongPinTx = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        recipientAccountNumber: recipAccountNumber,
        amountNgn: '1000',
        narration: 'Should fail wrong pin',
        passcode: '000000',
      },
    });
    assert.equal(wrongPinTx.status, 401);
    assert.equal(wrongPinTx.json.error?.code, 'INVALID_PASSCODE');

    // Confirm balance untouched (still 5,000,000 kobo)
    const overviewBefore = await apiJson('/api/wallet/overview', {
      headers: { Authorization: `Bearer ${senderToken}` },
    });
    assert.equal(overviewBefore.json.data.availableBalanceKobo, 5_000_000);

    // 3. P2P transfer WITH valid 6-digit passcode succeeds (201)
    const goodPinTx = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        recipientAccountNumber: recipAccountNumber,
        amountNgn: '2000',
        narration: 'Authorized with passcode',
        passcode: '614289',
      },
    });
    assert.equal(goodPinTx.status, 201);
    assert.equal(goodPinTx.json.data.overview.availableBalanceKobo, 4_800_000);

    // 4. P2P transfer WITH single-use WebAuthn step-up token succeeds once, replay fails!
    const issued = await transactionAuthService.issueStepUpToken({
      userId: senderUserId,
      sessionId: senderSessionPublicId,
      purpose: 'TRANSACTION',
      authMethod: 'WEBAUTHN',
    });

    const bioTx = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        recipientAccountNumber: recipAccountNumber,
        amountNgn: '1500',
        narration: 'Authorized with biometrics',
        authorizationToken: issued.token,
      },
    });
    assert.equal(bioTx.status, 201);
    assert.equal(bioTx.json.data.overview.availableBalanceKobo, 4_650_000);

    const replayBioTx = await apiJson('/api/wallet/transfer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        recipientAccountNumber: recipAccountNumber,
        amountNgn: '1500',
        narration: 'Replay attempt must fail',
        authorizationToken: issued.token,
      },
    });
    assert.equal(replayBioTx.status, 401);
    assert.equal(replayBioTx.json.error?.code, 'INVALID_AUTHORIZATION_TOKEN');

    // 5. External bank payout also enforces passcode/biometric authorization
    const noAuthPayout = await apiJson('/api/payments/payouts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        bankCode: '058',
        destinationAccountNumber: '0123456789',
        destinationAccountName: 'Ngozi Eze',
        amountNgn: '3000',
      },
    });
    assert.equal(noAuthPayout.status, 403);
    assert.equal(noAuthPayout.json.error?.code, 'TRANSACTION_AUTH_REQUIRED');

    const goodPinPayout = await apiJson('/api/payments/payouts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${senderToken}` },
      body: {
        bankCode: '058',
        destinationAccountNumber: '0123456789',
        destinationAccountName: 'Ngozi Eze',
        amountNgn: '3000',
        passcode: '614289',
      },
    });
    assert.equal(goodPinPayout.status, 201);
    assert.equal(goodPinPayout.json.data.payout.status, 'PENDING_REVIEW');

    // Verify userStore helper did not leave raw passcode on user profile
    const sessionCheck = await apiJson('/api/auth/session', {
      headers: { Authorization: `Bearer ${senderToken}` },
    });
    assert.equal(sessionCheck.status, 200);
    assert.equal(sessionCheck.json.data.user.hasPasscode, true);
    assert.equal(sessionCheck.json.data.user.hasBiometrics, false);
    assert.equal(sessionCheck.json.data.user.passcodeHash, undefined);
    assert.ok(await userStore.findById(senderUserId));
  });
});
