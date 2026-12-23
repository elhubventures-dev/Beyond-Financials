import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import {
  allowsDevTokenDisclosure,
  assertProcessMode,
  getEmailLogoUrl,
  resolveEmailRuntime,
  safeAppUrl,
} from './config';
import {
  renderAccountAlertEmail,
  renderContactAcknowledgement,
  renderEmailVerification,
  renderInternalContactNotification,
  renderInternalLeadNotification,
  renderPasswordChanged,
  renderPasswordReset,
  renderTransactionReceiptEmail,
  renderWaitlistConfirmation,
} from './templates';

const templates = [
  () => renderWaitlistConfirmation({
    firstName: 'Ada',
    interests: ['BANKING', 'SAVINGS'],
    referenceId: 'LEAD-1',
    unsubscribeUrl: 'https://beyondfinancials.ng/unsubscribe?token=unsub_abc',
  }),
  () => renderContactAcknowledgement({
    firstName: 'Ada',
    referenceId: 'BF-CNT-1',
    category: 'general',
  }),
  () => renderInternalContactNotification({
    referenceId: 'BF-CNT-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    category: 'general',
    message: 'Hello team',
  }),
  () => renderInternalLeadNotification({
    referenceId: 'LEAD-1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    interest: 'BANKING',
    segment: 'individual',
  }),
  () => renderEmailVerification({
    firstName: 'Ada',
    verifyUrl: 'https://beyondfinancials.ng/verify-email?token=verify_abc',
  }),
  () => renderPasswordReset({
    firstName: 'Ada',
    resetUrl: 'https://beyondfinancials.ng/reset-password?token=reset_abc',
  }),
  () => renderPasswordChanged({
    firstName: 'Ada',
    changedAt: '2026-10-09T00:00:00.000Z',
  }),
];

const originalLogo = process.env.EMAIL_LOGO_URL;
const originalBase = process.env.APP_BASE_URL;

beforeEach(() => {
  delete process.env.EMAIL_LOGO_URL;
  process.env.APP_BASE_URL = 'https://beyondfinancials.ng';
});

afterEach(() => {
  if (originalLogo === undefined) delete process.env.EMAIL_LOGO_URL;
  else process.env.EMAIL_LOGO_URL = originalLogo;
  if (originalBase === undefined) delete process.env.APP_BASE_URL;
  else process.env.APP_BASE_URL = originalBase;
});

test('every template renders html, plain text, brand colors, and a recognizable sender name', () => {
  for (const render of templates) {
    const email = render();
    assert.ok(email.subject.length > 0);
    assert.match(email.html, /Beyond Financials/i);
    assert.match(email.html, /#001B40/i);
    assert.match(email.html, /#0046AD/);
    assert.match(email.html, /#FBBF24/);
    assert.match(email.text, /Beyond Financials/i);
    assert.doesNotMatch(email.html, /<script/i);
    assert.equal(email.html.includes('javascript:'), false);
  }
});

test('waitlist confirmation includes the interest, reference, website CTA, and unsubscribe link', () => {
  const email = renderWaitlistConfirmation({
    firstName: 'Ada',
    interests: ['BANKING'],
    referenceId: 'LEAD-42',
    unsubscribeUrl: 'https://beyondfinancials.ng/unsubscribe?token=unsub_abc',
  });

  assert.match(email.html, /Digital banking/);
  assert.match(email.html, /LEAD-42/);
  assert.match(email.html, /https:\/\/beyondfinancials\.ng\/services/);
  assert.match(email.html, /unsubscribe\?token=unsub_abc/);
  assert.match(email.text, /Digital banking/);
  assert.match(email.text, /Unsubscribe from waitlist updates/);
  assert.doesNotMatch(email.subject, /Ada/);
});

test('user-supplied html is escaped in customer and internal templates', () => {
  const hostile = '<script>alert(1)</script>';
  const waitlist = renderWaitlistConfirmation({
    firstName: hostile,
    interests: ['OTHER'],
    referenceId: 'LEAD-X',
    unsubscribeUrl: null,
  });
  assert.equal(waitlist.html.includes('<script>'), false);
  assert.match(waitlist.html, /&lt;script&gt;/);

  const internal = renderInternalContactNotification({
    referenceId: 'BF-1',
    firstName: hostile,
    lastName: 'User',
    email: 'ada@example.com',
    category: 'general',
    subject: hostile,
    message: hostile,
  });
  assert.equal(internal.html.includes('<script>'), false);
  assert.match(internal.html, /&lt;script&gt;/);
});

test('transaction receipt and account alert emails include available balance when provided', () => {
  const debitEmail = renderTransactionReceiptEmail({
    firstName: 'Ada',
    heading: 'Transfer Sent',
    summary: 'You sent ₦15,000.00 to Bob Okafor.',
    reference: 'TXN-1001',
    amountFormatted: '₦15,000.00',
    availableBalanceFormatted: '₦85,000.00',
    directionLabel: 'Wallet Debit (P2P Transfer)',
    counterparty: 'Bob Okafor (1234567890)',
    occurredAt: '2026-12-23T08:00:00.000Z',
  });
  assert.match(debitEmail.html, /<strong>Available Balance:<\/strong> ₦85,000\.00/);
  assert.match(debitEmail.text, /Available Balance: ₦85,000\.00/);

  const noBalanceReceipt = renderTransactionReceiptEmail({
    firstName: 'Ada',
    heading: 'Transfer Sent',
    summary: 'Summary text.',
    reference: 'TXN-1002',
    amountFormatted: '₦5,000.00',
    occurredAt: '2026-12-23T08:00:00.000Z',
  });
  assert.equal(noBalanceReceipt.html.includes('Available Balance:'), false);
  assert.equal(noBalanceReceipt.text.includes('Available Balance:'), false);

  const refundAlert = renderAccountAlertEmail({
    firstName: 'Ada',
    heading: 'External Bank Payout Refunded',
    summary: 'Your payout was refunded.',
    reference: 'PAY-999',
    statusLabel: 'Payout Rejected & Refunded',
    availableBalanceFormatted: '₦100,000.00',
    occurredAt: '2026-12-23T08:00:00.000Z',
  });
  assert.match(refundAlert.html, /<strong>Available Balance:<\/strong> ₦100,000\.00/);
  assert.match(refundAlert.text, /Available Balance: ₦100,000\.00/);
});

test('logo url is used only when it is public https', () => {
  process.env.EMAIL_LOGO_URL = 'https://cdn.example.com/logo.png';
  assert.equal(getEmailLogoUrl(), 'https://cdn.example.com/logo.png');
  const email = renderPasswordReset({
    firstName: 'Ada',
    resetUrl: 'https://beyondfinancials.ng/reset-password?token=reset_abc',
  });
  assert.match(email.html, /src="https:\/\/cdn\.example\.com\/logo\.png"/);

  process.env.EMAIL_LOGO_URL = '/logo.png';
  assert.equal(getEmailLogoUrl(), null);

  delete process.env.EMAIL_LOGO_URL;
  process.env.APP_BASE_URL = 'http://127.0.0.1:3000';
  assert.equal(getEmailLogoUrl(), null);
});

test('app links stay on the configured origin', () => {
  process.env.NODE_ENV = 'development';
  process.env.APP_BASE_URL = 'https://beyondfinancials.ng';
  assert.equal(safeAppUrl('/reset-password?token=abc'), 'https://beyondfinancials.ng/reset-password?token=abc');
  assert.equal(safeAppUrl('//evil.example/phish'), null);
  assert.equal(safeAppUrl('https://evil.example'), null);
  const redirected = safeAppUrl('/reset-password?token=abc&next=https://evil.example');
  assert.equal(redirected, 'https://beyondfinancials.ng/reset-password?token=abc&next=https://evil.example');
  assert.equal(new URL(redirected || 'http://invalid').origin, 'https://beyondfinancials.ng');
});

test('production email links require public HTTPS and local links stay in development', () => {
  const previousEnv = process.env.NODE_ENV;
  const previousBase = process.env.APP_BASE_URL;
  const previousApp = process.env.APP_URL;
  const previousMode = process.env.EMAIL_DELIVERY_MODE;
  const previousKey = process.env.RESEND_API_KEY;
  const previousFrom = process.env.EMAIL_FROM;
  const previousKycKey = process.env.KYC_ENCRYPTION_KEY;
  const previousIpSalt = process.env.IP_HASH_SALT;
  try {
    process.env.NODE_ENV = 'production';
    process.env.KYC_ENCRYPTION_KEY = '0123456789abcdef1032547698badcfe0f1e2d3c4b5a69788796a5b4c3d2e1f0';
    process.env.IP_HASH_SALT = 'f0e1d2c3b4a5968778695a4b3c2d1e0ffedcba9876543210fedcba9876543210';
    process.env.APP_BASE_URL = 'http://127.0.0.1:3000';
    assert.equal(safeAppUrl('/verify-email?token=abc'), null);
    assert.throws(() => assertProcessMode(), /public HTTPS/);

    process.env.APP_BASE_URL = 'http://beyondfinancials.ng';
    assert.equal(safeAppUrl('/reset-password?token=abc'), null);

    process.env.APP_BASE_URL = 'https://user:secret@beyondfinancials.ng';
    assert.equal(safeAppUrl('/unsubscribe?token=abc'), null);

    process.env.APP_BASE_URL = 'not a url';
    assert.equal(safeAppUrl('/unsubscribe?token=abc'), null);

    process.env.APP_BASE_URL = 'javascript:alert(1)';
    assert.equal(safeAppUrl('/'), null);

    delete process.env.APP_BASE_URL;
    process.env.APP_URL = 'https://beyondfinancials.ng';
    assert.equal(safeAppUrl('/verify-email?token=abc'), 'https://beyondfinancials.ng/verify-email?token=abc');
    assert.doesNotThrow(() => assertProcessMode());

    process.env.NODE_ENV = 'development';
    process.env.APP_BASE_URL = 'http://localhost:3000';
    delete process.env.APP_URL;
    assert.equal(safeAppUrl('/unsubscribe?token=abc'), 'http://localhost:3000/unsubscribe?token=abc');
    assert.equal(allowsDevTokenDisclosure(), true);

    process.env.APP_BASE_URL = 'https://beyondfinancials.ng';
    assert.equal(allowsDevTokenDisclosure(), false);

    process.env.NODE_ENV = 'production';
    assert.equal(allowsDevTokenDisclosure(), false);

    delete process.env.NODE_ENV;
    process.env.APP_BASE_URL = 'http://localhost:3000';
    assert.equal(allowsDevTokenDisclosure(), false);
    assert.equal(safeAppUrl('/reset-password?token=abc'), null);
    assert.throws(() => assertProcessMode(), /unspecified NODE_ENV/);

    process.env.NODE_ENV = 'development';
    process.env.EMAIL_DELIVERY_MODE = 'live';
    process.env.RESEND_API_KEY = 're_test_placeholder';
    process.env.EMAIL_FROM = 'notifications@beyondfinancials.ng';
    process.env.APP_BASE_URL = 'http://localhost:3000';
    assert.equal(resolveEmailRuntime().canSend, true);

    delete process.env.EMAIL_DELIVERY_MODE;
    assert.equal(resolveEmailRuntime().reason, 'dev_hold');
    assert.equal(resolveEmailRuntime().canSend, false);

    process.env.NODE_ENV = 'production';
    process.env.APP_BASE_URL = 'http://localhost:3000';
    assert.equal(resolveEmailRuntime().reason, 'invalid_origin');
    assert.equal(resolveEmailRuntime().canSend, false);
  } finally {
    if (previousEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousEnv;
    if (previousBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = previousBase;
    if (previousApp === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previousApp;
    if (previousMode === undefined) delete process.env.EMAIL_DELIVERY_MODE;
    else process.env.EMAIL_DELIVERY_MODE = previousMode;
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
    if (previousFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = previousFrom;
    if (previousKycKey === undefined) delete process.env.KYC_ENCRYPTION_KEY;
    else process.env.KYC_ENCRYPTION_KEY = previousKycKey;
    if (previousIpSalt === undefined) delete process.env.IP_HASH_SALT;
    else process.env.IP_HASH_SALT = previousIpSalt;
  }
});
