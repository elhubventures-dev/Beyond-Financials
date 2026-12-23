import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { describe, test } from 'node:test';
import { CryptoService } from './cryptoService';
import { assertProcessMode } from '../email/config';
import { createVercelApp } from '../vercelHandler';

function withEnv<T>(overrides: Record<string, string | undefined>, fn: () => T): T {
  const keys = Object.keys(overrides);
  const previous = new Map<string, string | undefined>();
  for (const key of keys) {
    previous.set(key, process.env[key]);
    const next = overrides[key];
    if (next === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = next;
    }
  }
  try {
    return fn();
  } finally {
    for (const [key, val] of previous.entries()) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

const VALID_HEX_KEY = crypto.randomBytes(32).toString('hex');
const VALID_BASE64_KEY = crypto.randomBytes(32).toString('base64');
const VALID_BASE64URL_KEY = crypto.randomBytes(32).toString('base64url');
const VALID_HEX_SALT = crypto.randomBytes(32).toString('hex');
const VALID_BASE64_SALT = crypto.randomBytes(32).toString('base64');
const VALID_BASE64URL_SALT = crypto.randomBytes(32).toString('base64url');

describe('Production Cryptography Safeguards (P0-A)', () => {
  test('production startup fails closed when KYC_ENCRYPTION_KEY is missing (Node & Vercel)', () => {
    withEnv(
      {
        NODE_ENV: 'production',
        APP_BASE_URL: 'https://beyondfinancials.ng',
        KYC_ENCRYPTION_KEY: undefined,
        IP_HASH_SALT: VALID_HEX_SALT,
      },
      () => {
        assert.throws(() => assertProcessMode(), /Refusing to run without KYC_ENCRYPTION_KEY in production/);
        assert.throws(() => createVercelApp(), /Refusing to run without KYC_ENCRYPTION_KEY in production/);
        assert.throws(() => CryptoService.encryptField('22194857321'), /KYC_ENCRYPTION_KEY/);
      }
    );
  });

  test('production startup fails closed when IP_HASH_SALT is missing (Node & Vercel)', () => {
    withEnv(
      {
        NODE_ENV: 'production',
        APP_BASE_URL: 'https://beyondfinancials.ng',
        KYC_ENCRYPTION_KEY: VALID_HEX_KEY,
        IP_HASH_SALT: undefined,
      },
      () => {
        assert.throws(() => assertProcessMode(), /Refusing to run without IP_HASH_SALT in production/);
        assert.throws(() => createVercelApp(), /Refusing to run without IP_HASH_SALT in production/);
        assert.throws(() => CryptoService.hashIp('197.210.55.10'), /IP_HASH_SALT/);
      }
    );
  });

  test('malformed, incorrectly sized, non-canonical, or low-entropy KYC_ENCRYPTION_KEY values are rejected without leaking values', () => {
    // Non-canonical 44-char base64 where trailing unused bits are non-zero (last char 'B' instead of valid mask)
    const canonicalB64 = VALID_BASE64_KEY;
    const nonCanonicalChar = canonicalB64[42] === 'A' ? 'B' : 'F';
    const nonCanonicalB64 = `${canonicalB64.slice(0, 42)}${nonCanonicalChar}=`;

    const invalidKeys = [
      'short-key',
      'beyond-financials-kyc-test-key-32bytes!!', // UTF-8 passphrase, not hex/base64 32-byte key
      crypto.randomBytes(16).toString('hex'), // 16 bytes (AES-128, too short)
      crypto.randomBytes(31).toString('hex'), // 31 bytes (too short)
      crypto.randomBytes(33).toString('hex'), // 33 bytes (too long)
      crypto.randomBytes(48).toString('base64'), // 48 bytes (too long)
      crypto.randomBytes(16).toString('base64'), // 16 bytes (too short)
      '00'.repeat(32), // all-zero 32 bytes
      'ab'.repeat(32), // repeated single byte
      '01020304'.repeat(8), // low-entropy 4-byte pattern
      Buffer.alloc(32, 0).toString('base64'), // all-zero base64
      nonCanonicalB64, // non-canonical base64 trailing bits
      `${VALID_HEX_KEY.slice(0, 62)}zz`, // invalid hex chars
    ];

    for (const badKey of invalidKeys) {
      withEnv(
        {
          NODE_ENV: 'production',
          APP_BASE_URL: 'https://beyondfinancials.ng',
          KYC_ENCRYPTION_KEY: badKey,
          IP_HASH_SALT: VALID_HEX_SALT,
        },
        () => {
          assert.throws(
            () => assertProcessMode(),
            (err: unknown) => {
              assert.ok(err instanceof Error);
              assert.match(err.message, /KYC_ENCRYPTION_KEY/);
              assert.equal(
                err.message.includes(badKey),
                false,
                'Error message must never expose the configured secret value'
              );
              return true;
            },
            `Expected invalid key to be rejected`
          );
        }
      );
    }
  });

  test('malformed, too-short, or low-entropy IP_HASH_SALT values are rejected without leaking values', () => {
    const invalidSalts = [
      'too-short',
      'plain-text-passphrase-not-valid-encoded-salt!!',
      crypto.randomBytes(16).toString('hex'), // 16 bytes (32 hex chars) — below 32-byte minimum
      crypto.randomBytes(30).toString('hex'), // 30 bytes (60 hex chars) — must NOT be misread as 45-byte base64url
      crypto.randomBytes(24).toString('base64'), // 24 bytes — below 32-byte minimum
      '00'.repeat(32), // all-zero
      'ff'.repeat(32), // single repeated byte
      'deadbeef'.repeat(8), // low entropy (4 unique bytes)
    ];

    for (const badSalt of invalidSalts) {
      withEnv(
        {
          NODE_ENV: 'production',
          APP_BASE_URL: 'https://beyondfinancials.ng',
          KYC_ENCRYPTION_KEY: VALID_HEX_KEY,
          IP_HASH_SALT: badSalt,
        },
        () => {
          assert.throws(
            () => assertProcessMode(),
            (err: unknown) => {
              assert.ok(err instanceof Error);
              assert.match(err.message, /IP_HASH_SALT/);
              assert.equal(
                err.message.includes(badSalt),
                false,
                'Error message must never expose the configured salt value'
              );
              return true;
            }
          );
        }
      );
    }
  });

  test('valid 32-byte keys (hex, canonical Base64, Base64URL) allow production Node and Vercel startup', () => {
    const validPairs: Array<[string, string]> = [
      [VALID_HEX_KEY, VALID_HEX_SALT],
      [VALID_BASE64_KEY, VALID_BASE64_SALT],
      [VALID_BASE64URL_KEY, VALID_BASE64URL_SALT],
      [VALID_HEX_KEY, crypto.randomBytes(48).toString('hex')],
    ];

    for (const [key, salt] of validPairs) {
      withEnv(
        {
          NODE_ENV: 'production',
          APP_BASE_URL: 'https://beyondfinancials.ng',
          KYC_ENCRYPTION_KEY: key,
          IP_HASH_SALT: salt,
        },
        () => {
          assert.doesNotThrow(() => assertProcessMode());
          assert.doesNotThrow(() => createVercelApp());
        }
      );
    }
  });

  test('development and test environments remain functional without production secrets', () => {
    for (const mode of ['development', 'test']) {
      withEnv(
        {
          NODE_ENV: mode,
          APP_BASE_URL: 'http://127.0.0.1:3000',
          KYC_ENCRYPTION_KEY: undefined,
          IP_HASH_SALT: undefined,
        },
        () => {
          assert.doesNotThrow(() => assertProcessMode());
          const encrypted = CryptoService.encryptField('22194857321');
          assert.equal(CryptoService.decryptField(encrypted), '22194857321');
          const ipDigest = CryptoService.hashIp('197.210.55.10');
          assert.ok(ipDigest && /^[a-f0-9]{16}$/.test(ipDigest));
        }
      );
    }
  });

  test('AES-256-GCM uses exact decoded 32-byte key material without silent hashing or truncation', () => {
    const rawKeyBytes = crypto.randomBytes(32);
    const hexKey = rawKeyBytes.toString('hex');
    const b64Key = rawKeyBytes.toString('base64');
    const b64UrlKey = rawKeyBytes.toString('base64url');
    const plaintext = '22194857321';

    let ciphertext = '';
    withEnv(
      {
        NODE_ENV: 'production',
        KYC_ENCRYPTION_KEY: hexKey,
        IP_HASH_SALT: VALID_HEX_SALT,
      },
      () => {
        ciphertext = CryptoService.encryptField(plaintext);
      }
    );

    // Verify independent Node AES-256-GCM decryption with the exact raw 32-byte key
    const parts = ciphertext.split(':');
    assert.equal(parts.length, 5);
    assert.equal(parts[0], 'enc');
    assert.equal(parts[1], 'v1');
    const iv = Buffer.from(parts[2], 'hex');
    const authTag = Buffer.from(parts[3], 'hex');
    const encryptedData = Buffer.from(parts[4], 'hex');
    assert.equal(iv.length, 12);
    assert.equal(authTag.length, 16);

    const decipher = crypto.createDecipheriv('aes-256-gcm', rawKeyBytes, iv);
    decipher.setAuthTag(authTag);
    const nativePlaintext = Buffer.concat([
      decipher.update(encryptedData),
      decipher.final(),
    ]).toString('utf8');
    assert.equal(nativePlaintext, plaintext);

    // Same 32-byte key in Base64 or Base64URL must decrypt identically
    withEnv({ NODE_ENV: 'production', KYC_ENCRYPTION_KEY: b64Key, IP_HASH_SALT: VALID_HEX_SALT }, () => {
      assert.equal(CryptoService.decryptField(ciphertext), plaintext);
    });
    withEnv(
      { NODE_ENV: 'production', KYC_ENCRYPTION_KEY: b64UrlKey, IP_HASH_SALT: VALID_HEX_SALT },
      () => {
        assert.equal(CryptoService.decryptField(ciphertext), plaintext);
      }
    );
  });

  test('VERCEL_ENV=production cannot fall back to development secrets even if NODE_ENV=development', () => {
    withEnv(
      {
        NODE_ENV: 'development',
        VERCEL_ENV: 'production',
        APP_BASE_URL: 'https://beyondfinancials.ng',
        KYC_ENCRYPTION_KEY: undefined,
        IP_HASH_SALT: undefined,
      },
      () => {
        assert.throws(() => assertProcessMode(), /Vercel production/);
        assert.throws(() => createVercelApp(), /Vercel production/);
        assert.throws(() => CryptoService.assertCryptoConfiguration(), /KYC_ENCRYPTION_KEY/);
        assert.throws(() => CryptoService.hashIp('197.210.55.10'), /IP_HASH_SALT/);
      }
    );
  });

  test('unspecified or unknown NODE_ENV fails closed without generating fallback secrets', () => {
    for (const mode of [undefined, '', 'staging']) {
      withEnv(
        {
          NODE_ENV: mode,
          KYC_ENCRYPTION_KEY: undefined,
          IP_HASH_SALT: undefined,
        },
        () => {
          assert.throws(() => CryptoService.assertCryptoConfiguration(), /KYC_ENCRYPTION_KEY/);
          assert.throws(() => CryptoService.encryptField('22194857321'), /KYC_ENCRYPTION_KEY/);
          assert.throws(() => CryptoService.hashIp('197.210.55.10'), /IP_HASH_SALT/);
        }
      );
    }
  });

  test('malformed configured secrets fail fast even in development and test modes', () => {
    for (const mode of ['development', 'test']) {
      withEnv(
        {
          NODE_ENV: mode,
          APP_BASE_URL: 'http://127.0.0.1:3000',
          KYC_ENCRYPTION_KEY: 'invalid-short-key',
          IP_HASH_SALT: undefined,
        },
        () => {
          assert.throws(() => assertProcessMode(), /KYC_ENCRYPTION_KEY/);
        }
      );

      withEnv(
        {
          NODE_ENV: mode,
          APP_BASE_URL: 'http://127.0.0.1:3000',
          KYC_ENCRYPTION_KEY: undefined,
          IP_HASH_SALT: '00'.repeat(32),
        },
        () => {
          assert.throws(() => assertProcessMode(), /IP_HASH_SALT/);
        }
      );
    }
  });

  test('IP_HASH_SALT produces deterministic keyed HMAC digests across invocations and changes when salt changes', () => {
    const saltA = crypto.randomBytes(32).toString('hex');
    const saltB = crypto.randomBytes(32).toString('hex');
    const ip = '197.210.55.10';

    let digestA1: string | undefined;
    let digestA2: string | undefined;
    let digestB: string | undefined;

    withEnv(
      { NODE_ENV: 'production', KYC_ENCRYPTION_KEY: VALID_HEX_KEY, IP_HASH_SALT: saltA },
      () => {
        digestA1 = CryptoService.hashIp(ip);
        digestA2 = CryptoService.hashIp(ip);
      }
    );

    withEnv(
      { NODE_ENV: 'production', KYC_ENCRYPTION_KEY: VALID_HEX_KEY, IP_HASH_SALT: saltB },
      () => {
        digestB = CryptoService.hashIp(ip);
      }
    );

    assert.ok(digestA1 && /^[a-f0-9]{16}$/.test(digestA1));
    assert.equal(digestA1, digestA2);
    assert.notEqual(digestA1, digestB);
  });

  test('P0-A1: decryptField accepts valid 12-byte IV & 16-byte authTag enc:v1 payloads and preserves compatibility', () => {
    const rawKey = crypto.randomBytes(32);
    const hexKey = rawKey.toString('hex');

    withEnv(
      { NODE_ENV: 'production', KYC_ENCRYPTION_KEY: hexKey, IP_HASH_SALT: VALID_HEX_SALT },
      () => {
        // Legacy-style native AES-256-GCM enc:v1 payload (standard 12-byte IV, 16-byte tag)
        const iv = crypto.randomBytes(12);
        const cipher = crypto.createCipheriv('aes-256-gcm', rawKey, iv);
        const enc = Buffer.concat([cipher.update('22194857321', 'utf8'), cipher.final()]);
        const tag = cipher.getAuthTag();
        const existingPayload = `enc:v1:${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;

        assert.equal(CryptoService.decryptField(existingPayload), '22194857321');

        // Empty plaintext round-trip still works cleanly
        const emptyEnc = CryptoService.encryptField('');
        assert.equal(CryptoService.decryptField(emptyEnc), '');
      }
    );
  });

  test('P0-A1: decryptField rejects malformed IV or authentication-tag lengths without exposing sensitive values', () => {
    const rawKey = crypto.randomBytes(32);
    const hexKey = rawKey.toString('hex');

    withEnv(
      { NODE_ENV: 'production', KYC_ENCRYPTION_KEY: hexKey, IP_HASH_SALT: VALID_HEX_SALT },
      () => {
        const validPayload = CryptoService.encryptField('22194857321');
        const [, , validIvHex, validTagHex, validCipherHex] = validPayload.split(':');

        // Construct a genuine 12-byte (96-bit) shortened-tag GCM ciphertext that OpenSSL would
        // accept if authTagLength: 16 were NOT pinned.
        const shortTagIv = crypto.randomBytes(12);
        const shortTagCipher = crypto.createCipheriv('aes-256-gcm', rawKey, shortTagIv, {
          authTagLength: 12,
        });
        const shortTagEnc = Buffer.concat([
          shortTagCipher.update('22194857321', 'utf8'),
          shortTagCipher.final(),
        ]);
        const shortTag = shortTagCipher.getAuthTag();

        // Construct a non-standard 16-byte IV ciphertext
        const longIv = crypto.randomBytes(16);
        const longIvCipher = crypto.createCipheriv('aes-256-gcm', rawKey, longIv);
        const longIvEnc = Buffer.concat([
          longIvCipher.update('22194857321', 'utf8'),
          longIvCipher.final(),
        ]);
        const longIvTag = longIvCipher.getAuthTag();

        const malformedPayloads = [
          `enc:v1:${shortTagIv.toString('hex')}:${shortTag.toString('hex')}:${shortTagEnc.toString('hex')}`, // 12-byte tag
          `enc:v1:${longIv.toString('hex')}:${longIvTag.toString('hex')}:${longIvEnc.toString('hex')}`, // 16-byte IV
          `enc:v1:${validIvHex.slice(0, 16)}:${validTagHex}:${validCipherHex}`, // 8-byte IV
          `enc:v1:${validIvHex.slice(0, 22)}:${validTagHex}:${validCipherHex}`, // 11-byte IV
          `enc:v1:${validIvHex}:${validTagHex.slice(0, 30)}:${validCipherHex}`, // 15-byte tag
          `enc:v1:${validIvHex}:${validTagHex}aa:${validCipherHex}`, // 17-byte tag
          `enc:v1:${validIvHex.slice(0, 22)}zz:${validTagHex}:${validCipherHex}`, // non-hex IV
          `enc:v1:${validIvHex}:${validTagHex.slice(0, 30)}zz:${validCipherHex}`, // non-hex tag
          `enc:v1:${validIvHex}:${validTagHex}:abc`, // odd-length ciphertext hex
        ];

        for (const badPayload of malformedPayloads) {
          assert.throws(
            () => CryptoService.decryptField(badPayload),
            (err: unknown) => {
              assert.ok(err instanceof Error);
              assert.equal(err.message, 'Malformed encrypted payload.');
              assert.equal(err.message.includes(hexKey), false);
              assert.equal(err.message.includes(validCipherHex), false);
              return true;
            }
          );
        }
      }
    );
  });

  test('P0-A1: production rejects identical decoded KYC_ENCRYPTION_KEY and IP_HASH_SALT across startup and crypto operations', () => {
    const sharedBytes = crypto.randomBytes(32);
    const sharedHex = sharedBytes.toString('hex');
    const sharedB64 = sharedBytes.toString('base64');
    const sharedB64Url = sharedBytes.toString('base64url');

    // Encrypt a valid payload under a distinct salt first so we can also test decryptField rejection
    let sampleCiphertext = '';
    withEnv(
      { NODE_ENV: 'production', KYC_ENCRYPTION_KEY: sharedHex, IP_HASH_SALT: VALID_HEX_SALT },
      () => {
        sampleCiphertext = CryptoService.encryptField('22194857321');
      }
    );

    const identicalPairs: Array<[string, string]> = [
      [sharedHex, sharedHex],
      [sharedHex, sharedB64],
      [sharedB64, sharedB64Url],
      [sharedB64Url, sharedHex.toUpperCase()],
    ];

    for (const [keyVal, saltVal] of identicalPairs) {
      withEnv(
        {
          NODE_ENV: 'production',
          APP_BASE_URL: 'https://beyondfinancials.ng',
          KYC_ENCRYPTION_KEY: keyVal,
          IP_HASH_SALT: saltVal,
        },
        () => {
          const checkSafeError = (err: unknown) => {
            assert.ok(err instanceof Error);
            assert.match(err.message, /KYC_ENCRYPTION_KEY and IP_HASH_SALT/);
            assert.equal(err.message.includes(keyVal), false, 'Must not leak KYC_ENCRYPTION_KEY');
            assert.equal(err.message.includes(saltVal), false, 'Must not leak IP_HASH_SALT');
            return true;
          };

          assert.throws(() => assertProcessMode(), checkSafeError);
          assert.throws(() => createVercelApp(), checkSafeError);
          assert.throws(() => CryptoService.assertCryptoConfiguration(), checkSafeError);
          assert.throws(() => CryptoService.encryptField('22194857321'), checkSafeError);
          assert.throws(() => CryptoService.decryptField(sampleCiphertext), checkSafeError);
          assert.throws(() => CryptoService.hashIdentityNumber('BVN', '22194857321'), checkSafeError);
          assert.throws(() => CryptoService.hashIp('197.210.55.10'), checkSafeError);
        }
      );
    }

    // Distinct valid production secrets remain accepted
    withEnv(
      {
        NODE_ENV: 'production',
        APP_BASE_URL: 'https://beyondfinancials.ng',
        KYC_ENCRYPTION_KEY: sharedHex,
        IP_HASH_SALT: VALID_BASE64URL_SALT,
      },
      () => {
        assert.doesNotThrow(() => assertProcessMode());
        assert.doesNotThrow(() => createVercelApp());
        assert.equal(CryptoService.decryptField(sampleCiphertext), '22194857321');
        assert.ok(CryptoService.hashIp('197.210.55.10'));
      }
    );
  });

  test('P0-A1: parseIpHashSalt rejects odd-length hexadecimal strings and preserves valid canonical Base64URL salts', () => {
    // Craft odd-length pure hex strings, including a 43-char hex string whose trailing char 'A'
    // has zeroed trailing Base64URL bits (previously would have fallen through and passed Base64URL).
    const oddHex43 = `${crypto.randomBytes(21).toString('hex')}A`;
    const oddHex63 = `${crypto.randomBytes(31).toString('hex')}a`;
    const oddHex65 = `${crypto.randomBytes(32).toString('hex')}f`;
    const oddHex67 = `${crypto.randomBytes(33).toString('hex')}0`;

    for (const badOddHex of [oddHex43, oddHex63, oddHex65, oddHex67]) {
      assert.equal(/^[0-9a-fA-F]+$/.test(badOddHex) && badOddHex.length % 2 === 1, true);
      assert.throws(
        () => CryptoService.parseIpHashSalt(badOddHex),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.match(err.message, /IP_HASH_SALT/);
          assert.equal(err.message.includes(badOddHex), false);
          return true;
        }
      );
    }

    // Valid canonical Base64URL salts (32, 40, and 48 bytes) remain accepted
    for (const byteLen of [32, 40, 48]) {
      const raw = crypto.randomBytes(byteLen);
      const b64Url = raw.toString('base64url');
      const parsed = CryptoService.parseIpHashSalt(b64Url);
      assert.equal(Buffer.compare(parsed, raw), 0);
    }
  });
});
