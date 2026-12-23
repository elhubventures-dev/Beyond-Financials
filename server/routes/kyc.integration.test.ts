import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, describe, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { CryptoService } from '../services/cryptoService';
import { verifyMagicBytes } from '../services/kycStore';
import { userStore } from '../services/userStore';
import { RbacService } from '../services/rbacService';
import { UserRole } from '../types/auth';
import { setEmailTransportForTests, resetEmailStateForTests } from '../services/emailService';
import { resetAuthRateLimitsForTests } from '../middleware/authRateLimit';

process.env.NODE_ENV = 'test';
process.env.APP_BASE_URL = 'http://127.0.0.1:3000';
process.env.ADMIN_API_KEY = 'kyc-test-admin-key-9921';
process.env.KYC_ENCRYPTION_KEY = '0123456789abcdef1032547698badcfe0f1e2d3c4b5a69788796a5b4c3d2e1f0';

// Minimal valid binary signatures for magic-byte verification tests
const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString('base64');

const VALID_JPEG_BASE64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
]).toString('base64');

const VALID_PDF_BASE64 = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'utf8').toString('base64');

const DISGUISED_HTML_BASE64 = Buffer.from('<html><script>alert(1)</script></html>', 'utf8').toString('base64');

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

async function registerAndLogin(email: string, firstName: string, lastName: string) {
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

describe('KYC & Tiered Onboarding (Step 2) Security & Integration Suite', () => {
  before(async () => {
    resetAuthRateLimitsForTests();
    resetEmailStateForTests();
    setEmailTransportForTests({
      async send() {
        return { ok: true, id: 'kyc_test_email' };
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

  test('CryptoService encrypts with AES-256-GCM (unique IVs + tamper check) and blind-indexes BVN/NIN distinctly', () => {
    const sampleBvn = '22194857321';
    const enc1 = CryptoService.encryptField(sampleBvn);
    const enc2 = CryptoService.encryptField(sampleBvn);

    assert.notEqual(enc1, enc2, 'Distinct random IVs must produce distinct ciphertexts');
    assert.ok(!enc1.includes(sampleBvn), 'Ciphertext must never contain plaintext');
    assert.equal(CryptoService.decryptField(enc1), sampleBvn);
    assert.equal(CryptoService.decryptField(enc2), sampleBvn);

    // Tampering with ciphertext must fail GCM authentication
    const parts = enc1.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    assert.throws(() => CryptoService.decryptField(parts.join(':')));

    // Keyed blind index must be deterministic per type and domain-separated across BVN vs NIN
    const bvnHash1 = CryptoService.hashIdentityNumber('BVN', sampleBvn);
    const bvnHash2 = CryptoService.hashIdentityNumber('BVN', sampleBvn);
    const ninHash = CryptoService.hashIdentityNumber('NIN', sampleBvn);
    assert.equal(bvnHash1, bvnHash2);
    assert.notEqual(bvnHash1, ninHash);
    assert.equal(CryptoService.maskIdentityNumber(sampleBvn), '*******7321');
  });

  test('verifyMagicBytes accepts genuine PNG/JPEG/PDF and rejects disguised HTML/SVG files', () => {
    assert.equal(verifyMagicBytes(Buffer.from(VALID_PNG_BASE64, 'base64'), 'image/png'), true);
    assert.equal(verifyMagicBytes(Buffer.from(VALID_JPEG_BASE64, 'base64'), 'image/jpeg'), true);
    assert.equal(verifyMagicBytes(Buffer.from(VALID_PDF_BASE64, 'base64'), 'application/pdf'), true);

    const htmlBuf = Buffer.from(DISGUISED_HTML_BASE64, 'base64');
    assert.equal(verifyMagicBytes(htmlBuf, 'image/png'), false);
    assert.equal(verifyMagicBytes(htmlBuf, 'application/pdf'), false);
    assert.equal(verifyMagicBytes(Buffer.from('<svg></svg>'), 'image/webp'), false);
  });

  test('unauthenticated requests to customer KYC and compliance endpoints fail closed', async () => {
    const custRes = await apiJson('/api/kyc/status');
    assert.equal(custRes.status, 401);

    const adminRes = await apiJson('/api/admin/kyc/queue');
    assert.equal(adminRes.status, 401);
  });

  test('end-to-end Tier 0 -> Tier 1 -> Tier 2 -> Tier 3 onboarding, duplicate BVN blocking, encrypted download isolation, and RBAC compliance review', async () => {
    const alice = await registerAndLogin('alice.kyc@beyondfinancials.test', 'Alice', 'Okafor');
    const bob = await registerAndLogin('bob.kyc@beyondfinancials.test', 'Bob', 'Adewale');

    // 1. Initial Tier 0 status
    const initial = await apiJson('/api/kyc/status', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(initial.status, 200);
    assert.equal(initial.json.data.profile.currentTier, 'TIER_0');
    assert.equal(initial.json.data.profile.status, 'NOT_STARTED');

    // 2. Underage applicant (< 18) is rejected
    const underage = await apiJson('/api/kyc/tier-1', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        dateOfBirth: '2015-05-10',
        gender: 'FEMALE',
        nationality: 'NG',
        residentialAddress: '14 Adeola Odeku Street',
        city: 'Lagos',
        state: 'Lagos',
        occupation: 'Student',
        sourceOfFunds: 'Allowance',
      },
    });
    assert.equal(underage.status, 400);
    assert.equal(underage.json.error.code, 'UNDERAGE_APPLICANT');

    // 3. Valid Tier 1 profile activates Tier 1 immediately
    const tier1 = await apiJson('/api/kyc/tier-1', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        dateOfBirth: '1994-06-15',
        gender: 'FEMALE',
        nationality: 'NG',
        residentialAddress: '14 Adeola Odeku Street, Victoria Island',
        city: 'Lagos',
        state: 'Lagos',
        occupation: 'Product Manager',
        sourceOfFunds: 'Monthly Salary',
      },
    });
    assert.equal(tier1.status, 200);
    assert.equal(tier1.json.data.profile.currentTier, 'TIER_1');
    assert.equal(tier1.json.data.profile.limits.dailyTransactionLimitNgn, 50_000);
    assert.equal(tier1.json.data.checklist.tier1ProfileComplete, true);

    // 4. BVN validation: missing consent & repeated digits rejected
    const noConsent = await apiJson('/api/kyc/identity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { type: 'BVN', identityNumber: '22184736291', consentAccepted: false },
    });
    assert.equal(noConsent.status, 400);

    const repeatedBvn = await apiJson('/api/kyc/identity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { type: 'BVN', identityNumber: '22222222222', consentAccepted: true },
    });
    assert.equal(repeatedBvn.status, 422);

    // 5. Valid BVN submission masks identifier and never leaks plaintext or ciphertext
    const validBvn = '22184736291';
    const bvnRes = await apiJson('/api/kyc/identity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { type: 'BVN', identityNumber: validBvn, consentAccepted: true },
    });
    assert.equal(bvnRes.status, 200);
    assert.equal(bvnRes.json.data.dossier.profile.bvnSubmitted, true);
    assert.equal(bvnRes.json.data.dossier.profile.bvnMasked, '*******6291');
    const serialized = JSON.stringify(bvnRes.json);
    assert.ok(!serialized.includes(validBvn), 'Plaintext BVN must never appear in API responses');
    assert.ok(!serialized.includes('bvnEncrypted'), 'Encrypted ciphertext must never be exposed');
    assert.ok(!serialized.includes('bvnHash'), 'Blind hash must never be exposed');

    // 6. Duplicate BVN across another user (Bob) is rejected with 409 Conflict
    const dupBvnRes = await apiJson('/api/kyc/identity', {
      method: 'POST',
      headers: { Authorization: `Bearer ${bob.token}` },
      body: { type: 'BVN', identityNumber: validBvn, consentAccepted: true },
    });
    assert.equal(dupBvnRes.status, 409);
    assert.equal(dupBvnRes.json.error.code, 'IDENTITY_ALREADY_IN_USE');

    // 7. Submitting Tier 2 without Gov ID & Selfie fails
    const prematureSubmit = await apiJson('/api/kyc/submit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { targetTier: 'TIER_2' },
    });
    assert.equal(prematureSubmit.status, 400);

    // 8. Disguised HTML claiming image/png is blocked by magic-byte inspection
    const badDoc = await apiJson('/api/kyc/documents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        documentType: 'NATIONAL_ID',
        fileName: 'fake-id.png',
        mimeType: 'image/png',
        base64Data: DISGUISED_HTML_BASE64,
      },
    });
    assert.equal(badDoc.status, 400);

    // 9. Upload valid encrypted Gov ID (PNG) and Selfie (JPEG)
    const idUpload = await apiJson('/api/kyc/documents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        documentType: 'NATIONAL_ID',
        fileName: '../nin-slip.png',
        mimeType: 'image/png',
        base64Data: VALID_PNG_BASE64,
      },
    });
    assert.equal(idUpload.status, 201);
    const govDocId = idUpload.json.data.document.id as string;
    assert.equal(idUpload.json.data.document.fileName, 'nin-slip.png');

    const selfieUpload = await apiJson('/api/kyc/documents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        documentType: 'SELFIE',
        fileName: 'portrait.jpg',
        mimeType: 'image/jpeg',
        base64Data: VALID_JPEG_BASE64,
      },
    });
    assert.equal(selfieUpload.status, 201);
    assert.equal(selfieUpload.json.data.dossier.checklist.canSubmitTier2, true);

    // 10. Encrypted document download: owner succeeds, other customer (Bob) gets 404
    const ownerDownload = await fetch(`${baseUrl}/api/kyc/documents/${govDocId}`, {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(ownerDownload.status, 200);
    assert.equal(ownerDownload.headers.get('x-content-type-options'), 'nosniff');
    const downloadedBytes = Buffer.from(await ownerDownload.arrayBuffer());
    assert.equal(downloadedBytes.toString('base64'), VALID_PNG_BASE64);

    const bobDownload = await fetch(`${baseUrl}/api/kyc/documents/${govDocId}`, {
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobDownload.status, 404);

    // 11. Submit for Tier 2 compliance review
    const submitTier2 = await apiJson('/api/kyc/submit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { targetTier: 'TIER_2' },
    });
    assert.equal(submitTier2.status, 200);
    assert.equal(submitTier2.json.data.profile.status, 'PENDING_REVIEW');
    assert.equal(submitTier2.json.data.profile.targetTier, 'TIER_2');

    // 12. Regular customer denied on compliance desk (authenticated but lacks KYC_REVIEW -> 403)
    const custDenied = await apiJson('/api/admin/kyc/queue', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(custDenied.status, 403);

    // 13. Compliance officer (RBAC COMPLIANCE role) accesses queue & downloads document
    const complianceOfficer = await registerAndLogin(
      'compliance.officer@beyondfinancials.test',
      'Tunde',
      'Bakare'
    );
    const officerUser = await userStore.findById(complianceOfficer.userId);
    assert.ok(officerUser);
    officerUser.roles.push(UserRole.COMPLIANCE);
    officerUser.permissions = RbacService.getPermissionsForRoles(officerUser.roles);

    const queueRes = await apiJson('/api/admin/kyc/queue?status=PENDING_REVIEW', {
      headers: { Authorization: `Bearer ${complianceOfficer.token}` },
    });
    assert.equal(queueRes.status, 200);
    assert.ok(queueRes.json.data.items.some((item: any) => item.userId === alice.userId));

    const compDownload = await fetch(
      `${baseUrl}/api/admin/kyc/${alice.userId}/documents/${govDocId}`,
      { headers: { Authorization: `Bearer ${complianceOfficer.token}` } }
    );
    assert.equal(compDownload.status, 200);
    assert.equal(Buffer.from(await compDownload.arrayBuffer()).toString('base64'), VALID_PNG_BASE64);

    // 14. Request resubmission requires a compliance reason
    const badResub = await apiJson(`/api/admin/kyc/${alice.userId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${complianceOfficer.token}` },
      body: { decision: 'REQUEST_RESUBMISSION' },
    });
    assert.equal(badResub.status, 400);

    const validResub = await apiJson(`/api/admin/kyc/${alice.userId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${complianceOfficer.token}` },
      body: {
        decision: 'REQUEST_RESUBMISSION',
        reason: 'Please re-upload a clearer photo of the ID corners.',
      },
    });
    assert.equal(validResub.status, 200);
    assert.equal(validResub.json.data.profile.status, 'RESUBMISSION_REQUIRED');

    // 15. Approve Tier 2 via Compliance officer -> promotes tier & verifies documents
    const approveTier2 = await apiJson(`/api/admin/kyc/${alice.userId}/review`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${complianceOfficer.token}` },
      body: {
        decision: 'APPROVE_TIER_2',
        notes: 'BVN, NIN slip, and selfie match.',
      },
    });
    assert.equal(approveTier2.status, 200);
    assert.equal(approveTier2.json.data.profile.currentTier, 'TIER_2');
    assert.equal(approveTier2.json.data.profile.status, 'APPROVED');
    assert.equal(approveTier2.json.data.profile.limits.dailyTransactionLimitNgn, 500_000);
    assert.ok(approveTier2.json.data.auditTrail.some((a: any) => a.action === 'KYC_DOCUMENT_ACCESSED'));

    // 16. Upload PDF Proof of Address -> submit & approve Tier 3 via ADMIN_API_KEY
    const poaUpload = await apiJson('/api/kyc/documents', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        documentType: 'UTILITY_BILL',
        fileName: 'ekedc-bill.pdf',
        mimeType: 'application/pdf',
        base64Data: VALID_PDF_BASE64,
      },
    });
    assert.equal(poaUpload.status, 201);
    assert.equal(poaUpload.json.data.dossier.checklist.canSubmitTier3, true);

    const submitTier3 = await apiJson('/api/kyc/submit', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { targetTier: 'TIER_3' },
    });
    assert.equal(submitTier3.status, 200);

    const prevBreakGlass = process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
    process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = 'true';
    try {
      const approveTier3 = await apiJson(`/api/admin/kyc/${alice.userId}/review`, {
        method: 'POST',
        headers: { 'x-admin-key': process.env.ADMIN_API_KEY! },
        body: { decision: 'APPROVE_TIER_3', notes: 'Utility bill verified.' },
      });
      assert.equal(approveTier3.status, 200);
      assert.equal(approveTier3.json.data.profile.currentTier, 'TIER_3');
      assert.equal(approveTier3.json.data.profile.limits.maxWalletBalanceNgn, null);
      assert.equal(approveTier3.json.data.profile.limits.dailyTransactionLimitNgn, 10_000_000);
    } finally {
      if (prevBreakGlass === undefined) delete process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS;
      else process.env.ENABLE_ADMIN_API_KEY_BREAK_GLASS = prevBreakGlass;
    }
  });
});
