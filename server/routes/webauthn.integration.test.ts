/**
 * Beyond Financials - WebAuthn Biometric Authentication End-to-End Cryptographic Integration Tests
 *
 * Exercises real ECDSA P-256 (ES256) WebAuthn registration & authentication ceremonies
 * against /api/auth/webauthn/*, verifying:
 * - Single-use challenge consumption & replay rejection
 * - Strict Origin & User Verification (UV) enforcement
 * - Signature counter replay detection
 * - Enumeration-safe login options
 * - Per-user credential isolation (rename/delete)
 * - Live session issuance & security audit trail
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../app';
import { closePool } from '../db/pool';
import { webauthnStore } from '../services/webauthnStore';
import { customerNotificationStore } from '../services/customerNotificationStore';

process.env.NODE_ENV = 'test';
process.env.EMAIL_DELIVERY_MODE = 'console';

async function startServer() {
  const app = createApp();
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const { port } = server.address() as AddressInfo;
  return { server, port, baseUrl: `http://127.0.0.1:${port}` };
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

async function registerCustomer(
  baseUrl: string,
  email: string,
  firstName: string,
  lastName: string
) {
  const reg = await reqJson(baseUrl, '/api/auth/register', {
    method: 'POST',
    body: {
      firstName,
      lastName,
      email,
      phone: '+2348035558811',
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

/**
 * Minimal deterministic CBOR encoder sufficient for COSE EC2 (ES256) public key
 * and "none" attestationObject { fmt: "none", attStmt: {}, authData: <bytes> }.
 */
function cborUint(majorType: number, value: number): Buffer {
  const prefix = majorType << 5;
  if (value < 24) return Buffer.from([prefix | value]);
  if (value < 0x100) return Buffer.from([prefix | 24, value]);
  if (value < 0x10000) {
    const b = Buffer.alloc(3);
    b[0] = prefix | 25;
    b.writeUInt16BE(value, 1);
    return b;
  }
  const b = Buffer.alloc(5);
  b[0] = prefix | 26;
  b.writeUInt32BE(value, 1);
  return b;
}

function cborInt(n: number): Buffer {
  if (n >= 0) return cborUint(0, n);
  return cborUint(1, -1 - n);
}

function cborBytes(buf: Buffer): Buffer {
  return Buffer.concat([cborUint(2, buf.length), buf]);
}

function cborText(str: string): Buffer {
  const bytes = Buffer.from(str, 'utf8');
  return Buffer.concat([cborUint(3, bytes.length), bytes]);
}

function cborMap(entries: Array<[Buffer, Buffer]>): Buffer {
  return Buffer.concat([
    cborUint(5, entries.length),
    ...entries.flatMap(([k, v]) => [k, v]),
  ]);
}

/**
 * Virtual software FIDO2 authenticator backed by real ECDSA P-256 keys (node:crypto).
 */
function createVirtualAuthenticator(rpId: string, origin: string) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const jwk = publicKey.export({ format: 'jwk' }) as { x: string; y: string };
  const xBytes = Buffer.from(jwk.x, 'base64url');
  const yBytes = Buffer.from(jwk.y, 'base64url');
  const credentialIdBytes = crypto.randomBytes(32);
  const credentialId = credentialIdBytes.toString('base64url');

  // COSE_Key map for EC2 / ES256 / P-256:
  // 1 (kty): 2 (EC2), 3 (alg): -7 (ES256), -1 (crv): 1 (P-256), -2 (x), -3 (y)
  const cosePublicKey = cborMap([
    [cborInt(1), cborInt(2)],
    [cborInt(3), cborInt(-7)],
    [cborInt(-1), cborInt(1)],
    [cborInt(-2), cborBytes(xBytes)],
    [cborInt(-3), cborBytes(yBytes)],
  ]);

  const rpIdHash = crypto.createHash('sha256').update(rpId).digest();

  function buildRegistrationResponse(challenge: string, opts?: { userVerified?: boolean; originOverride?: string }) {
    const uv = opts?.userVerified ?? true;
    const flags = 0x01 | (uv ? 0x04 : 0x00) | 0x40; // UP | UV | AT
    const signCount = Buffer.alloc(4);
    signCount.writeUInt32BE(0, 0);

    const aaguid = Buffer.alloc(16, 0);
    const credIdLen = Buffer.alloc(2);
    credIdLen.writeUInt16BE(credentialIdBytes.length, 0);

    const authData = Buffer.concat([
      rpIdHash,
      Buffer.from([flags]),
      signCount,
      aaguid,
      credIdLen,
      credentialIdBytes,
      cosePublicKey,
    ]);

    const attestationObject = cborMap([
      [cborText('fmt'), cborText('none')],
      [cborText('attStmt'), cborMap([])],
      [cborText('authData'), cborBytes(authData)],
    ]);

    const clientDataJSON = Buffer.from(
      JSON.stringify({
        type: 'webauthn.create',
        challenge,
        origin: opts?.originOverride || origin,
        crossOrigin: false,
      }),
      'utf8'
    );

    return {
      id: credentialId,
      rawId: credentialId,
      type: 'public-key' as const,
      authenticatorAttachment: 'platform' as const,
      clientExtensionResults: {},
      response: {
        clientDataJSON: clientDataJSON.toString('base64url'),
        attestationObject: attestationObject.toString('base64url'),
        transports: ['internal' as const],
      },
    };
  }

  function buildAuthenticationResponse(
    challenge: string,
    counter: number,
    opts?: { userVerified?: boolean; originOverride?: string }
  ) {
    const uv = opts?.userVerified ?? true;
    const flags = 0x01 | (uv ? 0x04 : 0x00); // UP | UV
    const signCount = Buffer.alloc(4);
    signCount.writeUInt32BE(counter, 0);

    const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([flags]), signCount]);

    const clientDataJSON = Buffer.from(
      JSON.stringify({
        type: 'webauthn.get',
        challenge,
        origin: opts?.originOverride || origin,
        crossOrigin: false,
      }),
      'utf8'
    );

    const clientDataHash = crypto.createHash('sha256').update(clientDataJSON).digest();
    const signatureBase = Buffer.concat([authenticatorData, clientDataHash]);
    const signature = crypto.sign('sha256', signatureBase, privateKey);

    return {
      id: credentialId,
      rawId: credentialId,
      type: 'public-key' as const,
      authenticatorAttachment: 'platform' as const,
      clientExtensionResults: {},
      response: {
        authenticatorData: authenticatorData.toString('base64url'),
        clientDataJSON: clientDataJSON.toString('base64url'),
        signature: signature.toString('base64url'),
      },
    };
  }

  return {
    credentialId,
    buildRegistrationResponse,
    buildAuthenticationResponse,
  };
}

test('WebAuthn Biometric Authentication: Registration, Login, Replay Protection, UV & Isolation', async () => {
  webauthnStore.resetForTests();
  customerNotificationStore.resetForTests();

  const { server, baseUrl } = await startServer();

  try {
    const suffix = Date.now();
    const alice = await registerCustomer(
      baseUrl,
      `alice.bio.${suffix}@example.com`,
      'Alice',
      'Okafor'
    );
    const bob = await registerCustomer(
      baseUrl,
      `bob.bio.${suffix}@example.com`,
      'Bob',
      'Musa'
    );

    // 1. Health reports webauthnBiometricsEnabled
    const health = await reqJson(baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.operational.webauthnBiometricsEnabled, true);

    // 2. Fail-closed auth on protected WebAuthn endpoints
    assert.equal((await reqJson(baseUrl, '/api/auth/webauthn/credentials')).status, 401);
    assert.equal(
      (await reqJson(baseUrl, '/api/auth/webauthn/register/options', { method: 'POST', body: {} }))
        .status,
      401
    );

    // 3. Generate registration options for Alice
    const regOptRes = await reqJson(baseUrl, '/api/auth/webauthn/register/options', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { attachment: 'platform' },
    });
    assert.equal(regOptRes.status, 200);
    assert.equal(regOptRes.headers.get('cache-control'), 'no-store, private');
    const { challengeId: regChallengeId, options: regOptions } = regOptRes.json.data;
    assert.ok(regChallengeId);
    assert.equal(regOptions.rp.id, '127.0.0.1');
    assert.equal(regOptions.authenticatorSelection.userVerification, 'required');

    // 4. Complete real cryptographic ES256 registration
    const authenticator = createVirtualAuthenticator('127.0.0.1', baseUrl);
    const attestationPayload = authenticator.buildRegistrationResponse(regOptions.challenge);

    const regVerifyRes = await reqJson(baseUrl, '/api/auth/webauthn/register/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        challengeId: regChallengeId,
        deviceName: 'Alice MacBook Touch ID',
        response: attestationPayload,
      },
    });
    assert.equal(regVerifyRes.status, 201, `Verify failed: ${JSON.stringify(regVerifyRes.json)}`);
    const savedCred = regVerifyRes.json.data.credential;
    assert.equal(savedCred.deviceName, 'Alice MacBook Touch ID');
    assert.equal('publicKey' in savedCred, false);
    assert.equal('publicKeyBase64Url' in savedCred, false);

    // 5. Challenge replay MUST fail
    const regReplay = await reqJson(baseUrl, '/api/auth/webauthn/register/verify', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: {
        challengeId: regChallengeId,
        response: attestationPayload,
      },
    });
    assert.equal(regReplay.status, 400);
    assert.equal(regReplay.json.error.code, 'WEBAUTHN_CHALLENGE_EXPIRED');

    // 6. Credentials list & strict cross-user ownership isolation
    const listAlice = await reqJson(baseUrl, '/api/auth/webauthn/credentials', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    assert.equal(listAlice.status, 200);
    assert.equal(listAlice.json.data.credentials.length, 1);

    const bobRename = await reqJson(baseUrl, `/api/auth/webauthn/credentials/${savedCred.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${bob.token}` },
      body: { deviceName: 'Hijacked Key' },
    });
    assert.equal(bobRename.status, 404);

    const bobDelete = await reqJson(baseUrl, `/api/auth/webauthn/credentials/${savedCred.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bob.token}` },
    });
    assert.equal(bobDelete.status, 404);

    const aliceRename = await reqJson(baseUrl, `/api/auth/webauthn/credentials/${savedCred.id}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${alice.token}` },
      body: { deviceName: 'Alice Work Mac Touch ID' },
    });
    assert.equal(aliceRename.status, 200);
    assert.equal(aliceRename.json.data.credential.deviceName, 'Alice Work Mac Touch ID');

    // 7. Enumeration-safe login options
    const unknownOpt = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      body: { email: 'does-not-exist@example.com' },
    });
    assert.equal(unknownOpt.status, 200);
    assert.ok(unknownOpt.json.data.options.challenge);
    assert.equal(unknownOpt.json.data.options.allowCredentials, undefined);

    // 8. Real biometric login ceremony (counter = 1, UV = true)
    const loginOpt1 = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      body: { email: alice.email },
    });
    assert.equal(loginOpt1.status, 200);
    assert.equal(loginOpt1.json.data.options.allowCredentials.length, 1);

    const assertion1 = authenticator.buildAuthenticationResponse(
      loginOpt1.json.data.options.challenge,
      1,
      { userVerified: true }
    );
    const loginVerify1 = await reqJson(baseUrl, '/api/auth/webauthn/login/verify', {
      method: 'POST',
      body: {
        challengeId: loginOpt1.json.data.challengeId,
        response: assertion1,
      },
    });
    assert.equal(loginVerify1.status, 200, `Login verify failed: ${JSON.stringify(loginVerify1.json)}`);
    assert.equal(loginVerify1.headers.get('cache-control'), 'no-store, private');
    assert.equal(loginVerify1.json.data.authenticationMethod, 'webauthn');
    assert.equal(loginVerify1.json.data.user.email, alice.email);
    const bioSessionToken = loginVerify1.json.data.session.sessionId as string;
    assert.ok(bioSessionToken);

    // Verify issued session actually authenticates protected API routes
    const sessCheck = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Authorization: `Bearer ${bioSessionToken}` },
    });
    assert.equal(sessCheck.status, 200);
    assert.equal(sessCheck.json.data.user.id, alice.userId);

    // 9. Counter replay attack (counter = 1 again when stored counter is 1) MUST FAIL
    const loginOptReplay = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      body: {},
    });
    const replayAssertion = authenticator.buildAuthenticationResponse(
      loginOptReplay.json.data.options.challenge,
      1,
      { userVerified: true }
    );
    const replayRes = await reqJson(baseUrl, '/api/auth/webauthn/login/verify', {
      method: 'POST',
      body: {
        challengeId: loginOptReplay.json.data.challengeId,
        response: replayAssertion,
      },
    });
    assert.equal(replayRes.status, 401);
    assert.equal(replayRes.json.error.code, 'WEBAUTHN_AUTH_FAILED');

    // 10. Missing User Verification (UV = false) MUST FAIL
    const loginOptNoUv = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      body: {},
    });
    const noUvAssertion = authenticator.buildAuthenticationResponse(
      loginOptNoUv.json.data.options.challenge,
      2,
      { userVerified: false }
    );
    const noUvRes = await reqJson(baseUrl, '/api/auth/webauthn/login/verify', {
      method: 'POST',
      body: {
        challengeId: loginOptNoUv.json.data.challengeId,
        response: noUvAssertion,
      },
    });
    assert.equal(noUvRes.status, 401);

    // 11. Tampered origin MUST FAIL
    const loginOptBadOrigin = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      body: {},
    });
    const badOriginAssertion = authenticator.buildAuthenticationResponse(
      loginOptBadOrigin.json.data.options.challenge,
      2,
      { userVerified: true, originOverride: 'https://phishing.example.com' }
    );
    const badOriginRes = await reqJson(baseUrl, '/api/auth/webauthn/login/verify', {
      method: 'POST',
      body: {
        challengeId: loginOptBadOrigin.json.data.challengeId,
        response: badOriginAssertion,
      },
    });
    assert.equal(badOriginRes.status, 401);

    // 12. Revoking passkey blocks subsequent biometric logins
    const delRes = await reqJson(baseUrl, `/api/auth/webauthn/credentials/${savedCred.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bioSessionToken}` },
    });
    assert.equal(delRes.status, 200);

    const loginOptAfterDel = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      body: {},
    });
    const afterDelAssertion = authenticator.buildAuthenticationResponse(
      loginOptAfterDel.json.data.options.challenge,
      3,
      { userVerified: true }
    );
    const afterDelRes = await reqJson(baseUrl, '/api/auth/webauthn/login/verify', {
      method: 'POST',
      body: {
        challengeId: loginOptAfterDel.json.data.challengeId,
        response: afterDelAssertion,
      },
    });
    assert.equal(afterDelRes.status, 401);
    assert.equal(afterDelRes.json.error.code, 'WEBAUTHN_CREDENTIAL_UNKNOWN');
  } finally {
    webauthnStore.resetForTests();
    customerNotificationStore.resetForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('WebAuthn database store uses schema-aware query() helper and triggers schema initialization on cold start', async () => {
  // 1. Source invariant: webauthnStore must route all SQL through query(), never direct getPool().query()
  const storeSource = fs.readFileSync(
    path.resolve(process.cwd(), 'server/services/webauthnStore.ts'),
    'utf8'
  );
  assert.equal(/\bgetPool\b/.test(storeSource), false, 'webauthnStore must not reference getPool()');
  assert.match(storeSource, /import\s*\{[^}]*\bquery\b[^}]*\}\s*from\s*'\.\.\/db\/pool'/);

  // 2. Cold-start behavioral check: when a fresh serverless process calls webauthnStore before any
  //    other endpoint, query() must invoke ensureSchemaReady() (connecting to DATABASE_URL_UNPOOLED
  //    for migration checks) BEFORE touching the runtime pool (DATABASE_URL).
  let migrationEndpointTouched = false;
  let runtimePoolTouched = false;

  const migrationProbe = net.createServer((socket) => {
    migrationEndpointTouched = true;
    socket.destroy();
  });
  const runtimeProbe = net.createServer((socket) => {
    runtimePoolTouched = true;
    socket.destroy();
  });

  await new Promise<void>((resolve) => migrationProbe.listen(0, '127.0.0.1', () => resolve()));
  await new Promise<void>((resolve) => runtimeProbe.listen(0, '127.0.0.1', () => resolve()));

  const migrationPort = (migrationProbe.address() as AddressInfo).port;
  const runtimePort = (runtimeProbe.address() as AddressInfo).port;

  const prevUseDb = process.env.TEST_USE_DATABASE;
  const prevDbUrl = process.env.DATABASE_URL;
  const prevUnpooledUrl = process.env.DATABASE_URL_UNPOOLED;

  try {
    await closePool();
    process.env.TEST_USE_DATABASE = 'true';
    process.env.DATABASE_URL = `postgresql://user:pass@127.0.0.1:${runtimePort}/runtime_db?sslmode=disable`;
    process.env.DATABASE_URL_UNPOOLED = `postgresql://user:pass@127.0.0.1:${migrationPort}/migration_db?sslmode=disable`;

    const coldStartCalls: Array<{ name: string; run: () => Promise<unknown> }> = [
      {
        name: 'listUserCredentials',
        run: () => webauthnStore.listUserCredentials('usr_cold_start_check'),
      },
      {
        name: 'findByCredentialId',
        run: () => webauthnStore.findByCredentialId('cred_cold_start_check'),
      },
      {
        name: 'saveCredential',
        run: () =>
          webauthnStore.saveCredential({
            userId: 'usr_cold_start_check',
            credentialId: 'cred_cold_start_check',
            publicKey: new Uint8Array(32),
            counter: 0,
            deviceName: 'Cold Start Passkey',
            authenticatorAttachment: 'platform',
            credentialDeviceType: 'singleDevice',
            credentialBackedUp: false,
            transports: ['internal'],
          }),
      },
      {
        name: 'recordCredentialUsage',
        run: () => webauthnStore.recordCredentialUsage('wcred_cold_start_check', 1, true),
      },
      {
        name: 'renameCredential',
        run: () =>
          webauthnStore.renameCredential(
            'usr_cold_start_check',
            'wcred_cold_start_check',
            'Renamed Cold Start Passkey'
          ),
      },
      {
        name: 'deleteCredential',
        run: () =>
          webauthnStore.deleteCredential('usr_cold_start_check', 'wcred_cold_start_check'),
      },
      {
        name: 'createChallenge',
        run: () =>
          webauthnStore.createChallenge({
            userId: null,
            purpose: 'AUTHENTICATION',
            challenge: 'cold-start-challenge',
            rpId: 'beyondfinancials.ng',
            expectedOrigin: 'https://beyondfinancials.ng',
          }),
      },
      {
        name: 'consumeChallenge',
        run: () => webauthnStore.consumeChallenge('wchal_cold_start_check', 'AUTHENTICATION'),
      },
    ];

    for (const op of coldStartCalls) {
      migrationEndpointTouched = false;
      runtimePoolTouched = false;
      await closePool();

      await assert.rejects(op.run);
      assert.equal(
        migrationEndpointTouched,
        true,
        `Cold-start WebAuthn ${op.name} must invoke ensureSchemaReady() before executing SQL`
      );
      assert.equal(
        runtimePoolTouched,
        false,
        `Runtime pool must not be queried before ensureSchemaReady() succeeds during ${op.name}`
      );
    }
  } finally {
    if (prevUseDb === undefined) delete process.env.TEST_USE_DATABASE;
    else process.env.TEST_USE_DATABASE = prevUseDb;
    if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDbUrl;
    if (prevUnpooledUrl === undefined) delete process.env.DATABASE_URL_UNPOOLED;
    else process.env.DATABASE_URL_UNPOOLED = prevUnpooledUrl;

    await closePool();
    await new Promise<void>((resolve) => migrationProbe.close(() => resolve()));
    await new Promise<void>((resolve) => runtimeProbe.close(() => resolve()));
  }
});

test('WebAuthn Biometric Authentication: Cookie-Session Registration (CSRF-Protected) & Browser HttpOnly Cookie Login', async () => {
  webauthnStore.resetForTests();
  customerNotificationStore.resetForTests();

  const { server, baseUrl } = await startServer();

  const extractSessionCookie = (headers: Headers): { raw: string; value: string } | null => {
    const anyHeaders = headers as unknown as { getSetCookie?: () => string[] };
    const list =
      typeof anyHeaders.getSetCookie === 'function'
        ? anyHeaders.getSetCookie()
        : headers.get('set-cookie')
          ? [headers.get('set-cookie') as string]
          : [];
    for (const entry of list) {
      const first = entry.split(';')[0]?.trim() || '';
      const eq = first.indexOf('=');
      if (eq > 0 && first.slice(0, eq) === 'bf_session') {
        return { raw: entry, value: decodeURIComponent(first.slice(eq + 1)) };
      }
    }
    return null;
  };

  try {
    const email = `cookie.bio.${Date.now()}@example.com`;

    // 1. Register as a browser client -> receives HttpOnly cookie + csrfToken
    const regRes = await reqJson(baseUrl, '/api/auth/register', {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        'X-Auth-Client': 'browser',
      },
      body: {
        firstName: 'Ngozi',
        lastName: 'Adeyemi',
        email,
        phone: '+2348035559922',
        password: 'StrongPassword#2026',
        confirmPassword: 'StrongPassword#2026',
        termsAccepted: true,
      },
    });
    assert.equal(regRes.status, 201);
    const initialCookie = extractSessionCookie(regRes.headers);
    assert.ok(initialCookie && initialCookie.value.startsWith('sess_'));
    const initialCsrf = regRes.json.data.csrfToken as string;
    assert.ok(initialCsrf.startsWith('csrf_'));

    // 2. Cookie-authenticated WebAuthn registration WITHOUT X-CSRF-Token -> rejected 403
    const blockedOpt = await reqJson(baseUrl, '/api/auth/webauthn/register/options', {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Cookie: `bf_session=${initialCookie.value}`,
      },
      body: { attachment: 'platform' },
    });
    assert.equal(blockedOpt.status, 403);
    assert.equal(blockedOpt.json.error.code, 'CSRF_TOKEN_MISSING');

    // 3. Cookie-authenticated WebAuthn registration WITH Origin + X-CSRF-Token -> succeeds
    const regOpt = await reqJson(baseUrl, '/api/auth/webauthn/register/options', {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Cookie: `bf_session=${initialCookie.value}`,
        'X-CSRF-Token': initialCsrf,
      },
      body: { attachment: 'platform' },
    });
    assert.equal(regOpt.status, 200);

    const authenticator = createVirtualAuthenticator('127.0.0.1', baseUrl);
    const attestation = authenticator.buildRegistrationResponse(regOpt.json.data.options.challenge);

    const regVerify = await reqJson(baseUrl, '/api/auth/webauthn/register/verify', {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Cookie: `bf_session=${initialCookie.value}`,
        'X-CSRF-Token': initialCsrf,
      },
      body: {
        challengeId: regOpt.json.data.challengeId,
        deviceName: 'Ngozi iPhone Face ID',
        response: attestation,
      },
    });
    assert.equal(regVerify.status, 201);

    // 4. Logout cleanly
    const logoutRes = await reqJson(baseUrl, '/api/auth/logout', {
      method: 'POST',
      headers: {
        Origin: baseUrl,
        Cookie: `bf_session=${initialCookie.value}`,
        'X-CSRF-Token': initialCsrf,
      },
    });
    assert.equal(logoutRes.status, 200);

    // 5. Browser biometric login -> sets HttpOnly bf_session cookie, returns csrfToken, never leaks raw token in JSON
    const loginOpt = await reqJson(baseUrl, '/api/auth/webauthn/login/options', {
      method: 'POST',
      headers: { Origin: baseUrl, 'X-Auth-Client': 'browser' },
      body: { email },
    });
    assert.equal(loginOpt.status, 200);

    const assertion = authenticator.buildAuthenticationResponse(
      loginOpt.json.data.options.challenge,
      1,
      { userVerified: true }
    );
    const loginVerify = await reqJson(baseUrl, '/api/auth/webauthn/login/verify', {
      method: 'POST',
      headers: { Origin: baseUrl, 'X-Auth-Client': 'browser' },
      body: {
        challengeId: loginOpt.json.data.challengeId,
        response: assertion,
      },
    });
    assert.equal(loginVerify.status, 200);
    const bioCookie = extractSessionCookie(loginVerify.headers);
    assert.ok(bioCookie && bioCookie.value.startsWith('sess_'));
    assert.match(bioCookie.raw, /HttpOnly/i);
    assert.match(bioCookie.raw, /Path=\/api\b/);
    assert.match(bioCookie.raw, /SameSite=Lax/i);
    assert.equal(JSON.stringify(loginVerify.json).includes(bioCookie.value), false);
    assert.ok(typeof loginVerify.json.data.csrfToken === 'string' && loginVerify.json.data.csrfToken.startsWith('csrf_'));

    // 6. Reload session check restores biometric cookie session cleanly
    const reload = await reqJson(baseUrl, '/api/auth/session', {
      headers: { Cookie: `bf_session=${bioCookie.value}` },
    });
    assert.equal(reload.status, 200);
    assert.equal(reload.json.data.user.email, email);
    assert.equal(reload.json.data.session.authTransport, 'cookie');
    assert.equal(reload.json.data.csrfToken, loginVerify.json.data.csrfToken);
  } finally {
    webauthnStore.resetForTests();
    customerNotificationStore.resetForTests();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
