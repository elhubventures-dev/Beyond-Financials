/**
 * Beyond Financials - Cryptography, Password Hashing & Security Utilities
 * 
 * Standards:
 * - Scrypt key derivation with random 16-byte cryptographically secure salt.
 * - Constant-time comparison (crypto.timingSafeEqual) against timing attacks.
 * - Zero plaintext password storage.
 * - Robust password complexity validation.
 */

import crypto from 'crypto';

export interface PasswordValidationResult {
  isValid: boolean;
  score: number; // 0 to 4
  errors: string[];
}

export class CryptoService {
  private static readonly SCRYPT_KEY_LENGTH = 64;
  private static readonly SALT_LENGTH = 16;

  /**
   * Hashes a plaintext password using scrypt with a unique random salt.
   * Stored format: "scrypt:salt_hex:derived_key_hex"
   */
  public static hashPassword(password: string): string {
    if (!password || typeof password !== 'string') {
      throw new Error('Password must be a non-empty string');
    }
    const salt = crypto.randomBytes(this.SALT_LENGTH).toString('hex');
    const derivedKey = crypto.scryptSync(password, salt, this.SCRYPT_KEY_LENGTH);
    return `scrypt:${salt}:${derivedKey.toString('hex')}`;
  }

  /**
   * Constant-time verification of a plaintext password against a stored scrypt hash.
   */
  public static verifyPassword(password: string, storedHash: string): boolean {
    if (!password || !storedHash) return false;

    try {
      const parts = storedHash.split(':');
      if (parts.length !== 3 || parts[0] !== 'scrypt') {
        return false;
      }

      const salt = parts[1];
      const originalKeyHex = parts[2];
      const originalKey = Buffer.from(originalKeyHex, 'hex');

      const derivedKey = crypto.scryptSync(password, salt, this.SCRYPT_KEY_LENGTH);

      if (originalKey.length !== derivedKey.length) {
        return false;
      }

      return crypto.timingSafeEqual(originalKey, derivedKey);
    } catch {
      return false;
    }
  }

  /**
   * Validates password strength according to Beyond Financials Security Policy:
   * - Minimum 8 characters (12+ recommended)
   * - At least 1 uppercase letter
   * - At least 1 lowercase letter
   * - At least 1 number
   * - At least 1 special character
   */
  public static validatePasswordStrength(password: string): PasswordValidationResult {
    const errors: string[] = [];
    let score = 0;

    if (!password || typeof password !== 'string') {
      return { isValid: false, score: 0, errors: ['Password is required'] };
    }

    if (password.length < 8) {
      errors.push('Password must be at least 8 characters long');
    } else {
      score += 1;
      if (password.length >= 12) score += 1;
    }

    if (!/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter (A-Z)');
    }

    if (!/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter (a-z)');
    }

    if (!/[0-9]/.test(password)) {
      errors.push('Password must contain at least one numerical digit (0-9)');
    } else {
      score += 1;
    }

    if (!/[!@#$%^&*()_+\-=[\]{}|;:,.<>?]/.test(password)) {
      errors.push('Password must contain at least one special character (!@#$%^&*...)');
    } else {
      score += 1;
    }

    return {
      isValid: errors.length === 0,
      score: Math.min(score, 4),
      errors,
    };
  }

  /**
   * Validates that a customer passcode is strictly 6 numeric digits (0-9).
   */
  public static isValidPasscode(passcode: unknown): passcode is string {
    return typeof passcode === 'string' && /^\d{6}$/.test(passcode);
  }

  /**
   * Generates a cryptographically secure random identifier.
   */
  public static generateId(prefix: string = 'id', byteLength: number = 16): string {
    const randomHex = crypto.randomBytes(byteLength).toString('hex');
    return `${prefix}_${randomHex}`;
  }

  /**
   * Generates a secure random session token.
   */
  public static generateSessionToken(): string {
    return this.generateId('sess', 24);
  }

  /**
   * Generates a secure random password reset or verification token.
   */
  public static generateToken(prefix: string = 'tok'): string {
    return this.generateId(prefix, 32);
  }

  /**
   * SHA-256 hex digest for reset, verification, and unsubscribe tokens.
   * Only the raw token is emailed. Stores and logs keep this hash.
   */
  public static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Normalizes email address (lowercase, trim).
   */
  public static normalizeEmail(email: string): string {
    if (!email || typeof email !== 'string') return '';
    return email.trim().toLowerCase();
  }

  /**
   * Validates email format.
   */
  public static isValidEmail(email: string): boolean {
    if (!email || typeof email !== 'string') return false;
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return emailRegex.test(email.trim());
  }

  /**
   * Normalizes international phone number.
   * Ensures standard prefix format without punctuation.
   */
  public static normalizePhone(phone: string, defaultCountryCode: string = '+234'): string {
    if (!phone || typeof phone !== 'string') return '';
    // Strip whitespace, hyphens, brackets, dots
    let cleaned = phone.replace(/[\s\-().]/g, '');

    // If starts with 0 and Nigerian default, convert to +234
    if (cleaned.startsWith('0') && defaultCountryCode === '+234') {
      cleaned = '+234' + cleaned.substring(1);
    } else if (!cleaned.startsWith('+')) {
      cleaned = defaultCountryCode + cleaned;
    }

    return cleaned;
  }

  /**
   * Validates international phone format.
   */
  public static isValidPhone(phone: string): boolean {
    if (!phone || typeof phone !== 'string') return false;
    const cleaned = phone.replace(/[\s\-().]/g, '');
    const phoneRegex = /^\+?[1-9]\d{7,14}$/;
    return phoneRegex.test(cleaned);
  }

  /**
   * Anonymizes IP address for privacy-safe security event recording.
   */
  public static anonymizeIp(ip: string | undefined): string {
    if (!ip) return '0.0.0.0';
    if (ip.includes(':')) {
      // IPv6 - keep first 3 segments
      const parts = ip.split(':');
      return parts.slice(0, 3).join(':') + '::xxxx';
    }
    // IPv4 - keep first 3 octets
    const parts = ip.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
    }
    return 'xxx.xxx.xxx.xxx';
  }

  private static readonly AES_256_KEY_BYTES = 32;
  private static readonly AES_256_GCM_IV_BYTES = 12;
  private static readonly AES_256_GCM_AUTH_TAG_BYTES = 16;
  private static readonly MIN_IP_SALT_BYTES = 32;
  private static readonly MIN_UNIQUE_SECRET_BYTES = 12;

  // Lazily initialized ONLY in explicit local development/test runtimes.
  // Never allocated or used in production or unspecified environments.
  private static devFallbackIpSalt: Buffer | null = null;
  private static devFallbackKycKey: Buffer | null = null;

  private static isDevOrTestRuntime(): boolean {
    if ((process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production') {
      return false;
    }
    const env = (process.env.NODE_ENV || '').trim();
    return env === 'development' || env === 'test';
  }

  private static getDevFallbackIpSalt(): Buffer {
    if (!this.isDevOrTestRuntime()) {
      throw new Error('Development IP_HASH_SALT fallback is forbidden outside development/test.');
    }
    if (!this.devFallbackIpSalt) {
      this.devFallbackIpSalt = crypto.randomBytes(this.MIN_IP_SALT_BYTES);
    }
    return this.devFallbackIpSalt;
  }

  private static getDevFallbackKycKey(): Buffer {
    if (!this.isDevOrTestRuntime()) {
      throw new Error('Development KYC_ENCRYPTION_KEY fallback is forbidden outside development/test.');
    }
    if (!this.devFallbackKycKey) {
      this.devFallbackKycKey = crypto.randomBytes(this.AES_256_KEY_BYTES);
    }
    return this.devFallbackKycKey;
  }

  private static hasSufficientKeyEntropy(buf: Buffer): boolean {
    if (buf.every((byte) => byte === 0)) {
      return false;
    }
    return new Set(buf).size >= this.MIN_UNIQUE_SECRET_BYTES;
  }

  /**
   * Decodes and validates a strict 32-byte (256-bit) AES-256-GCM key from an
   * environment variable. Accepts:
   * - 64 hexadecimal characters (exact 32 bytes)
   * - 44-character canonical standard Base64 ending in '=' (exact 32 bytes)
   * - 43-character canonical unpadded Base64URL (exact 32 bytes)
   *
   * Never silently truncates, pads, derives via hashing, or echoes secret values.
   */
  public static parseKycEncryptionKey(raw: string): Buffer {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    let decoded: Buffer | null = null;

    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      decoded = Buffer.from(trimmed, 'hex');
    } else if (/^[A-Za-z0-9+/]{43}=$/.test(trimmed)) {
      const candidate = Buffer.from(trimmed, 'base64');
      if (candidate.length === this.AES_256_KEY_BYTES && candidate.toString('base64') === trimmed) {
        decoded = candidate;
      }
    } else if (/^[A-Za-z0-9_-]{43}$/.test(trimmed)) {
      const candidate = Buffer.from(trimmed, 'base64url');
      if (
        candidate.length === this.AES_256_KEY_BYTES &&
        candidate.toString('base64url') === trimmed
      ) {
        decoded = candidate;
      }
    }

    if (!decoded || decoded.length !== this.AES_256_KEY_BYTES) {
      throw new Error(
        'Invalid cryptographic configuration: KYC_ENCRYPTION_KEY must decode to exactly 32 bytes (256 bits) for AES-256-GCM using 64 hexadecimal characters, canonical 44-character Base64, or canonical 43-character Base64URL.'
      );
    }

    if (!this.hasSufficientKeyEntropy(decoded)) {
      throw new Error(
        'Invalid cryptographic configuration: KYC_ENCRYPTION_KEY failed key strength validation (all-zero or low-entropy key material is not permitted). Provide a cryptographically random 32-byte key.'
      );
    }

    return decoded;
  }

  /**
   * Decodes and validates IP_HASH_SALT for HMAC-SHA256 IP hashing.
   * Requires at least 32 decoded bytes (256 bits) encoded as:
   * - Even-length hexadecimal (64+ hex characters)
   * - Canonical standard Base64 (decodes to >= 32 bytes)
   * - Canonical unpadded Base64URL (decodes to >= 32 bytes)
   */
  public static parseIpHashSalt(raw: string): Buffer {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    let decoded: Buffer | null = null;

    // Pure hexadecimal strings (even-length or malformed odd-length) are always parsed
    // strictly as hex so short or odd-length hex values never fall through to Base64URL.
    if (/^[0-9a-fA-F]+$/.test(trimmed)) {
      if (trimmed.length % 2 === 0) {
        const candidate = Buffer.from(trimmed, 'hex');
        if (candidate.length >= this.MIN_IP_SALT_BYTES) {
          decoded = candidate;
        }
      }
    } else if (/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed) && trimmed.length % 4 === 0) {
      const candidate = Buffer.from(trimmed, 'base64');
      if (candidate.length >= this.MIN_IP_SALT_BYTES && candidate.toString('base64') === trimmed) {
        decoded = candidate;
      }
    } else if (/^[A-Za-z0-9_-]+$/.test(trimmed)) {
      const candidate = Buffer.from(trimmed, 'base64url');
      if (
        candidate.length >= this.MIN_IP_SALT_BYTES &&
        candidate.toString('base64url') === trimmed
      ) {
        decoded = candidate;
      }
    }

    if (!decoded || decoded.length < this.MIN_IP_SALT_BYTES) {
      throw new Error(
        'Invalid cryptographic configuration: IP_HASH_SALT must decode to at least 32 bytes (256 bits) using hexadecimal (64+ even hex characters), canonical Base64, or canonical Base64URL.'
      );
    }

    if (!this.hasSufficientKeyEntropy(decoded)) {
      throw new Error(
        'Invalid cryptographic configuration: IP_HASH_SALT failed strength validation (all-zero or low-entropy salt material is not permitted). Provide a cryptographically random 32-byte salt.'
      );
    }

    return decoded;
  }

  private static areSecretBuffersEqual(a: Buffer, b: Buffer): boolean {
    if (a.length !== b.length) {
      return false;
    }
    return crypto.timingSafeEqual(a, b);
  }

  private static assertDistinctProductionSecrets(kycKey: Buffer, ipHashSalt: Buffer): void {
    if (this.isDevOrTestRuntime()) {
      return;
    }
    if (this.areSecretBuffersEqual(kycKey, ipHashSalt)) {
      throw new Error(
        'Invalid cryptographic configuration: KYC_ENCRYPTION_KEY and IP_HASH_SALT must be independently generated and must not decode to identical secret material in production.'
      );
    }
  }

  /**
   * Resolves the HMAC-SHA256 IP hashing salt.
   * Fails closed outside development/test when unset, and always validates format when set.
   */
  private static resolveIpHashSalt(checkPeerDistinctness: boolean = true): Buffer {
    const raw = process.env.IP_HASH_SALT?.trim();
    if (!raw) {
      if (this.isDevOrTestRuntime()) {
        return this.getDevFallbackIpSalt();
      }
      throw new Error(
        'Refusing to run without IP_HASH_SALT in production. Configure a stable >= 32-byte (256-bit) salt encoded as 64+ hex characters, canonical Base64, or canonical Base64URL.'
      );
    }
    const salt = this.parseIpHashSalt(raw);
    if (checkPeerDistinctness && !this.isDevOrTestRuntime()) {
      const rawKycKey = process.env.KYC_ENCRYPTION_KEY?.trim();
      if (rawKycKey) {
        let parsedKycKey: Buffer | null = null;
        try {
          parsedKycKey = this.parseKycEncryptionKey(rawKycKey);
        } catch {
          parsedKycKey = null;
        }
        if (parsedKycKey) {
          this.assertDistinctProductionSecrets(parsedKycKey, salt);
        }
      }
    }
    return salt;
  }

  /**
   * Resolves the exact 32-byte AES-256-GCM key from KYC_ENCRYPTION_KEY.
   * Fails closed outside development/test when unset, and always validates format when set.
   */
  private static resolveKycKey(checkPeerDistinctness: boolean = true): Buffer {
    const raw = process.env.KYC_ENCRYPTION_KEY?.trim();
    if (!raw) {
      if (this.isDevOrTestRuntime()) {
        return this.getDevFallbackKycKey();
      }
      throw new Error(
        'Refusing to run without KYC_ENCRYPTION_KEY in production. Configure a stable 32-byte (256-bit) AES-256-GCM key encoded as 64 hex characters, canonical 44-character Base64, or canonical 43-character Base64URL.'
      );
    }
    const key = this.parseKycEncryptionKey(raw);
    if (checkPeerDistinctness && !this.isDevOrTestRuntime()) {
      const rawSalt = process.env.IP_HASH_SALT?.trim();
      if (rawSalt) {
        let parsedSalt: Buffer | null = null;
        try {
          parsedSalt = this.parseIpHashSalt(rawSalt);
        } catch {
          parsedSalt = null;
        }
        if (parsedSalt) {
          this.assertDistinctProductionSecrets(key, parsedSalt);
        }
      }
    }
    return key;
  }

  /**
   * Startup safeguard executed by both the Node server and Vercel serverless handler.
   * - In production (or any non-dev/test mode): requires valid, distinct KYC_ENCRYPTION_KEY and IP_HASH_SALT.
   * - In development/test: allows unset secrets (process-local fallback), but rejects malformed configured values.
   */
  public static assertCryptoConfiguration(): void {
    const kycKey = this.resolveKycKey(false);
    const ipHashSalt = this.resolveIpHashSalt(false);
    this.assertDistinctProductionSecrets(kycKey, ipHashSalt);
  }

  /**
   * Produces a privacy-preserving, non-reversible keyed HMAC-SHA256 digest of a client IP.
   */
  public static hashIp(ip: string | undefined): string | undefined {
    if (!ip || typeof ip !== 'string') return undefined;
    const trimmed = ip.trim();
    if (!trimmed) return undefined;
    const salt = this.resolveIpHashSalt();
    return crypto.createHmac('sha256', salt).update(trimmed).digest('hex').slice(0, 16);
  }

  /**
   * Produces a domain-separated, non-reversible keyed HMAC-SHA256 digest for rate-limit
   * identifiers (e.g., `email`, `ip`, or future subject types) using `IP_HASH_SALT`.
   *
   * Defaults to 32 hex characters (128 bits) for new subject domains; callers preserving
   * existing active bucket keys may pass an explicit compatible length (clamped to 16..64).
   */
  public static hashRateLimitSubject(
    domain: string,
    value: string | undefined,
    hexLength: number = 32
  ): string | undefined {
    if (!domain || typeof domain !== 'string') return undefined;
    if (!value || typeof value !== 'string') return undefined;
    const normalizedDomain = domain.trim().toLowerCase();
    const trimmedValue = value.trim();
    if (!normalizedDomain || !trimmedValue) return undefined;

    const clampedLength = Math.max(16, Math.min(64, Math.floor(hexLength)));
    const salt = this.resolveIpHashSalt();
    return crypto
      .createHmac('sha256', salt)
      .update(`${normalizedDomain}:${trimmedValue}`)
      .digest('hex')
      .slice(0, clampedLength);
  }

  /**
   * Encrypts sensitive KYC fields or document payloads using AES-256-GCM.
   * Format: "enc:v1:<iv_hex>:<authTag_hex>:<ciphertext_hex>"
   */
  public static encryptField(plaintext: string): string {
    const key = this.resolveKycKey();
    const iv = crypto.randomBytes(this.AES_256_GCM_IV_BYTES);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, {
      authTagLength: this.AES_256_GCM_AUTH_TAG_BYTES,
    });
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  /**
   * Decrypts an AES-256-GCM field produced by encryptField.
   * Strictly enforces 12-byte IV, 16-byte authentication tag, and authTagLength: 16.
   */
  public static decryptField(payload: string): string {
    if (typeof payload !== 'string') {
      throw new Error('Malformed encrypted payload.');
    }
    const parts = payload.split(':');
    if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') {
      throw new Error('Malformed encrypted payload.');
    }

    const ivHex = parts[2];
    const authTagHex = parts[3];
    const ciphertextHex = parts[4];

    if (
      !/^[0-9a-fA-F]{24}$/.test(ivHex) ||
      !/^[0-9a-fA-F]{32}$/.test(authTagHex) ||
      (ciphertextHex.length > 0 && !/^(?:[0-9a-fA-F]{2})+$/.test(ciphertextHex))
    ) {
      throw new Error('Malformed encrypted payload.');
    }

    const key = this.resolveKycKey();
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const ciphertext = Buffer.from(ciphertextHex, 'hex');

    if (
      iv.length !== this.AES_256_GCM_IV_BYTES ||
      authTag.length !== this.AES_256_GCM_AUTH_TAG_BYTES
    ) {
      throw new Error('Malformed encrypted payload.');
    }

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
      authTagLength: this.AES_256_GCM_AUTH_TAG_BYTES,
    });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  }

  /**
   * Keyed HMAC-SHA256 blind index for BVN/NIN deduplication without storing plaintext.
   */
  public static hashIdentityNumber(kind: 'BVN' | 'NIN', value: string): string {
    const normalized = value.replace(/\D/g, '');
    const key = this.resolveKycKey();
    return crypto.createHmac('sha256', key).update(`${kind}:${normalized}`).digest('hex');
  }

  /**
   * Masks a sensitive identifier leaving only the last 4 digits.
   */
  public static maskIdentityNumber(value: string): string {
    const digits = value.replace(/\D/g, '');
    if (digits.length <= 4) return '****';
    return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
  }

  /**
   * Computes a SHA-256 hex checksum of raw binary data (e.g., uploaded KYC documents).
   */
  public static sha256Buffer(data: Buffer): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }
}
