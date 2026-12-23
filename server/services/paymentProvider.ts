/**
 * Beyond Financials - Pluggable External Payment Provider Adapter
 *
 * Security & Honest Pre-Launch Boundaries:
 * - Defaults to `disabled` when PAYMENT_PROVIDER / PAYMENT_PROVIDER_SECRET_KEY are unset.
 * - Never fabricates live virtual accounts or live interbank payouts when disconnected.
 * - Uses strict allowlisted HTTPS endpoint for Paystack (zero SSRF surface).
 * - Verifies incoming webhook payloads with timing-safe HMAC-SHA512 against PAYMENT_WEBHOOK_SECRET.
 */

import crypto from 'crypto';
import {
  EXTERNAL_PAYOUT_FEE_KOBO,
  NIGERIAN_BANKS,
  PaymentRailStatusResponse,
} from '../types/savingsPayments';

const PAYSTACK_API_ORIGIN = 'https://api.paystack.co';

export type SupportedPaymentProvider = 'disabled' | 'paystack';

export function getConfiguredPaymentProvider(): SupportedPaymentProvider {
  const raw = (process.env.PAYMENT_PROVIDER || '').trim().toLowerCase();
  const hasSecret = Boolean((process.env.PAYMENT_PROVIDER_SECRET_KEY || '').trim());
  if (raw === 'paystack' && hasSecret) {
    return 'paystack';
  }
  return 'disabled';
}

export function isWebhookSecretConfigured(): boolean {
  return Boolean(
    (process.env.PAYMENT_WEBHOOK_SECRET || process.env.PAYMENT_PROVIDER_SECRET_KEY || '').trim()
  );
}

export function getPaymentRailStatus(): PaymentRailStatusResponse {
  const provider = getConfiguredPaymentProvider();
  const webhookConfigured = isWebhookSecretConfigured();

  return {
    provider,
    webhookConfigured,
    externalFundingEnabled: provider === 'paystack',
    externalPayoutFeeKobo: EXTERNAL_PAYOUT_FEE_KOBO,
    supportedBanks: [...NIGERIAN_BANKS],
    notice:
      provider === 'paystack'
        ? 'External NGN payment rail connected via Paystack. Incoming settlements post automatically upon signed webhook verification; outgoing bank payouts are settled through Treasury oversight.'
        : 'External bank settlement partner is not yet connected. You can queue verified external bank payout requests for Treasury settlement review, while internal NGN transfers and Savings Vaults operate live on the double-entry ledger.',
  };
}

/**
 * Verifies raw webhook request payload using constant-time HMAC-SHA512 comparison.
 * Supports Paystack (`x-paystack-signature`) and Beyond Financials (`x-beyond-signature`).
 */
export function verifyWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined
): { valid: boolean; reason?: string } {
  const secret = (
    process.env.PAYMENT_WEBHOOK_SECRET ||
    process.env.PAYMENT_PROVIDER_SECRET_KEY ||
    ''
  ).trim();

  if (!secret) {
    return { valid: false, reason: 'WEBHOOK_SECRET_UNCONFIGURED' };
  }

  if (!signatureHeader || !signatureHeader.trim()) {
    return { valid: false, reason: 'MISSING_SIGNATURE' };
  }

  const provided = signatureHeader.trim().toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(provided)) {
    return { valid: false, reason: 'MALFORMED_SIGNATURE' };
  }

  const expected = crypto
    .createHmac('sha512', secret)
    .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'hex');
  const providedBuf = Buffer.from(provided, 'hex');
  if (expectedBuf.length !== providedBuf.length) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  const match = crypto.timingSafeEqual(expectedBuf, providedBuf);
  return match ? { valid: true } : { valid: false, reason: 'INVALID_SIGNATURE' };
}

/**
 * Initializes a real Paystack NGN checkout session when PAYMENT_PROVIDER=paystack is configured.
 * Strictly communicates with the hardcoded PAYSTACK_API_ORIGIN (no user-controlled URL).
 */
export async function initializeExternalFundingCheckout(input: {
  email: string;
  amountKobo: number;
  reference: string;
  userId: string;
  walletAccountNumber: string;
}): Promise<{ authorizationUrl: string; accessCode: string; reference: string }> {
  const provider = getConfiguredPaymentProvider();
  if (provider !== 'paystack') {
    throw new Error(
      'External card/bank checkout is not enabled yet. Configure PAYMENT_PROVIDER=paystack and PAYMENT_PROVIDER_SECRET_KEY on the server to enable live checkout funding.'
    );
  }

  const secretKey = (process.env.PAYMENT_PROVIDER_SECRET_KEY || '').trim();
  const appBase = (process.env.APP_BASE_URL || 'https://beyondfinancials.ng').replace(/\/$/, '');

  const response = await fetch(`${PAYSTACK_API_ORIGIN}/transaction/initialize`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      currency: 'NGN',
      reference: input.reference,
      callback_url: `${appBase}/app/wallet`,
      metadata: {
        userId: input.userId,
        walletAccountNumber: input.walletAccountNumber,
        source: 'beyond_financials_wallet_funding',
      },
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    status?: boolean;
    message?: string;
    data?: { authorization_url?: string; access_code?: string; reference?: string };
  };

  if (!response.ok || !payload.status || !payload.data?.authorization_url) {
    throw new Error(payload.message || 'Payment provider could not initialize checkout session.');
  }

  return {
    authorizationUrl: payload.data.authorization_url,
    accessCode: payload.data.access_code || '',
    reference: payload.data.reference || input.reference,
  };
}
