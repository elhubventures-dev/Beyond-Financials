/**
 * Beyond Financials - Vendor-Agnostic Identity Verification Provider Adapter
 *
 * Isolates external CBN/NIMC identity verification providers (Dojah, Smile ID, Youverify)
 * behind a clean server-side interface.
 *
 * When no external provider API key is configured, runs honestly in `manual_compliance`
 * mode — validating strict 11-digit structure and routing to compliance review without
 * ever fabricating live government verification.
 */

import { CryptoService } from './cryptoService';
import { KycVerificationStatus } from '../types/kyc';

export interface IdentityCheckRequest {
  userId: string;
  type: 'BVN' | 'NIN';
  identityNumber: string;
  firstName: string;
  lastName: string;
  dateOfBirth?: string | null;
}

export interface IdentityCheckResponse {
  provider: string;
  providerReference: string;
  status: KycVerificationStatus;
  matchScore: number | null;
  failureReason?: string;
  metadata?: Record<string, unknown>;
}

export interface KycVerificationProvider {
  readonly name: string;
  verifyIdentityNumber(req: IdentityCheckRequest): Promise<IdentityCheckResponse>;
}

const REPEATED_DIGITS_REGEX = /^(\d)\1{10}$/;
const ELEVEN_DIGITS_REGEX = /^\d{11}$/;

/**
 * Default manual compliance adapter when external KYC APIs are not provisioned.
 */
class ManualComplianceKycProvider implements KycVerificationProvider {
  public readonly name = 'manual_compliance';

  public async verifyIdentityNumber(req: IdentityCheckRequest): Promise<IdentityCheckResponse> {
    const cleaned = req.identityNumber.replace(/\D/g, '');
    const providerReference = CryptoService.generateId('kycref', 8);

    if (!ELEVEN_DIGITS_REGEX.test(cleaned) || REPEATED_DIGITS_REGEX.test(cleaned)) {
      return {
        provider: this.name,
        providerReference,
        status: 'FAILED',
        matchScore: 0,
        failureReason: `${req.type} failed structural validation. Please provide a valid 11-digit ${req.type}.`,
      };
    }

    return {
      provider: this.name,
      providerReference,
      status: 'MANUAL_REVIEW',
      matchScore: null,
      metadata: {
        mode: 'manual_compliance_queue',
        liveGovernmentLookup: false,
      },
    };
  }
}

const defaultProvider: KycVerificationProvider = new ManualComplianceKycProvider();
let testProviderOverride: KycVerificationProvider | null = null;

export function setKycProviderForTests(provider: KycVerificationProvider | null): void {
  if (process.env.NODE_ENV === 'production') return;
  testProviderOverride = provider;
}

export function getKycProvider(): KycVerificationProvider {
  if (process.env.NODE_ENV !== 'production' && testProviderOverride) {
    return testProviderOverride;
  }

  // Future live providers (dojah / smileid / youverify) plug in here once KYC_PROVIDER_API_KEY is provisioned.
  return defaultProvider;
}
