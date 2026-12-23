/**
 * Beyond Financials - Transaction Authorization & Single-Use Step-Up Token Service
 *
 * Security Invariants:
 * - Single-use, 2-minute TTL authorization tokens issued ONLY after server-verified
 *   WebAuthn biometric assertion (`userVerification: 'required'`).
 * - Stored strictly as SHA-256 token hashes bound to both `userId` and `sessionId`.
 * - Atomically consumed on verification (`UPDATE ... WHERE consumed_at IS NULL RETURNING`).
 * - Passcode authorization uses constant-time scrypt verification with account lockout enforcement.
 * - Dual-mode persistence (PostgreSQL when configured; in-memory fallback for unit/integration tests).
 */

import type { Request } from 'express';
import { isDatabaseConfigured, query } from '../db/pool';
import { CryptoService } from './cryptoService';
import { userStore } from './userStore';
import { AppError } from '../middleware/errorHandler';

export type TransactionAuthPurpose = 'TRANSACTION' | 'UNLOCK';
export type TransactionAuthMethod = 'WEBAUTHN' | 'PASSCODE';

export const TRANSACTION_AUTH_TOKEN_TTL_MS = 2 * 60 * 1000; // 2 minutes

interface TokenRecord {
  id: string;
  tokenHash: string;
  userId: string;
  sessionId: string;
  purpose: TransactionAuthPurpose;
  authMethod: TransactionAuthMethod;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

class TransactionAuthService {
  private memTokens = new Map<string, TokenRecord>(); // keyed by tokenHash

  public resetForTests(): void {
    this.memTokens.clear();
  }

  /**
   * Issues a single-use, session-bound step-up authorization token after biometric verification.
   */
  public async issueStepUpToken(input: {
    userId: string;
    sessionId: string;
    purpose: TransactionAuthPurpose;
    authMethod: TransactionAuthMethod;
  }): Promise<{ token: string; expiresAt: string; method: TransactionAuthMethod }> {
    const id = CryptoService.generateId('txauth', 12);
    const rawToken = CryptoService.generateToken('txa');
    const tokenHash = CryptoService.hashToken(rawToken);
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + TRANSACTION_AUTH_TOKEN_TTL_MS).toISOString();

    if (isDatabaseConfigured()) {
      await query(
        `DELETE FROM transaction_auth_tokens
          WHERE expires_at < NOW() OR (consumed_at IS NOT NULL AND consumed_at < NOW() - INTERVAL '1 hour')`
      );
      await query(
        `INSERT INTO transaction_auth_tokens
           (id, token_hash, user_id, session_id, purpose, auth_method, expires_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, tokenHash, input.userId, input.sessionId, input.purpose, input.authMethod, expiresAt, createdAt]
      );
    } else {
      const nowMs = now.getTime();
      for (const [hash, rec] of this.memTokens.entries()) {
        if (new Date(rec.expiresAt).getTime() <= nowMs) {
          this.memTokens.delete(hash);
        }
      }
      this.memTokens.set(tokenHash, {
        id,
        tokenHash,
        userId: input.userId,
        sessionId: input.sessionId,
        purpose: input.purpose,
        authMethod: input.authMethod,
        expiresAt,
        consumedAt: null,
        createdAt,
      });
    }

    return {
      token: rawToken,
      expiresAt,
      method: input.authMethod,
    };
  }

  /**
   * Atomically verifies and consumes a single-use step-up authorization token.
   */
  public async consumeStepUpToken(input: {
    rawToken: string;
    userId: string;
    sessionId: string;
    purpose: TransactionAuthPurpose;
  }): Promise<{ valid: true; authMethod: TransactionAuthMethod } | { valid: false }> {
    if (!input.rawToken || typeof input.rawToken !== 'string') {
      return { valid: false };
    }

    const tokenHash = CryptoService.hashToken(input.rawToken.trim());

    if (isDatabaseConfigured()) {
      const res = await query<{ auth_method: string }>(
        `UPDATE transaction_auth_tokens
            SET consumed_at = NOW()
          WHERE token_hash = $1
            AND user_id = $2
            AND session_id = $3
            AND purpose = $4
            AND consumed_at IS NULL
            AND expires_at > NOW()
         RETURNING auth_method`,
        [tokenHash, input.userId, input.sessionId, input.purpose]
      );

      if (!res.rows[0]) {
        return { valid: false };
      }

      const method: TransactionAuthMethod =
        res.rows[0].auth_method === 'WEBAUTHN' ? 'WEBAUTHN' : 'PASSCODE';
      return { valid: true, authMethod: method };
    }

    const rec = this.memTokens.get(tokenHash);
    if (!rec) {
      return { valid: false };
    }
    if (
      rec.consumedAt !== null ||
      rec.userId !== input.userId ||
      rec.sessionId !== input.sessionId ||
      rec.purpose !== input.purpose ||
      new Date(rec.expiresAt).getTime() <= Date.now()
    ) {
      return { valid: false };
    }

    rec.consumedAt = new Date().toISOString();
    return { valid: true, authMethod: rec.authMethod };
  }

  /**
   * Enforces server-side transaction authorization (Biometric step-up token OR 6-digit passcode)
   * on outgoing funds transfers when the user has a passcode configured.
   */
  public async enforceTransferAuthorization(
    req: Request,
    context: { action: 'INTERNAL_TRANSFER' | 'EXTERNAL_PAYOUT' }
  ): Promise<{ method: 'WEBAUTHN' | 'PASSCODE' | 'LEGACY_EXEMPT' }> {
    const user = req.user;
    const session = req.session;
    if (!user || !session) {
      throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawAuthToken =
      typeof body.authorizationToken === 'string' ? body.authorizationToken.trim() : '';
    const rawPasscode = typeof body.passcode === 'string' ? body.passcode.trim() : '';

    const clientIp = req.ip || req.socket?.remoteAddress;
    const userAgent =
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

    // 1. Biometric step-up token takes priority when supplied
    if (rawAuthToken) {
      const consumed = await this.consumeStepUpToken({
        rawToken: rawAuthToken,
        userId: user.id,
        sessionId: session.id,
        purpose: 'TRANSACTION',
      });

      if (!consumed.valid) {
        await userStore.recordSecurityEvent(
          'TRANSACTION_AUTH_FAILURE',
          user.id,
          user.id,
          clientIp,
          userAgent,
          { action: context.action, method: 'WEBAUTHN', reason: 'Invalid or expired authorization token' }
        );
        throw new AppError(
          'Biometric transaction authorization expired or is invalid. Please authorize again.',
          401,
          'INVALID_AUTHORIZATION_TOKEN'
        );
      }

      await userStore.recordSecurityEvent(
        'TRANSACTION_AUTH_SUCCESS',
        user.id,
        user.id,
        clientIp,
        userAgent,
        { action: context.action, method: consumed.authMethod }
      );
      return { method: consumed.authMethod };
    }

    // 2. If user has not yet configured a passcode (legacy pre-feature account or headless test),
    // skip enforcement only when no passcode was provided.
    if (!user.passcodeHash) {
      if (rawPasscode) {
        throw new AppError(
          'No 6-digit passcode is configured on your account yet. Set up your passcode in Security settings first.',
          400,
          'PASSCODE_NOT_CONFIGURED'
        );
      }
      return { method: 'LEGACY_EXEMPT' };
    }

    // 3. Enforce account lockout before verifying passcode
    const lockStatus = await userStore.isAccountLocked(user);
    if (lockStatus.isLocked) {
      throw new AppError(
        `Account temporarily locked due to multiple failed verification attempts. Please try again in ${lockStatus.remainingMinutes || 15} minutes.`,
        423,
        'ACCOUNT_LOCKED'
      );
    }

    if (!rawPasscode) {
      throw new AppError(
        'Please authorize this transaction with your biometrics or 6-digit passcode.',
        403,
        'TRANSACTION_AUTH_REQUIRED'
      );
    }

    if (!CryptoService.isValidPasscode(rawPasscode)) {
      throw new AppError(
        'Transaction passcode must be exactly 6 numeric digits.',
        400,
        'INVALID_PASSCODE_FORMAT'
      );
    }

    const isValid = CryptoService.verifyPassword(rawPasscode, user.passcodeHash);
    if (!isValid) {
      await userStore.recordFailedLogin(user, clientIp, userAgent);
      await userStore.recordSecurityEvent(
        'TRANSACTION_AUTH_FAILURE',
        user.id,
        user.id,
        clientIp,
        userAgent,
        { action: context.action, method: 'PASSCODE', reason: 'Incorrect 6-digit passcode' }
      );
      throw new AppError(
        'Incorrect 6-digit passcode. Please check your passcode and try again.',
        401,
        'INVALID_PASSCODE'
      );
    }

    await userStore.recordSuccessfulLogin(user, clientIp, userAgent);
    await userStore.recordSecurityEvent(
      'TRANSACTION_AUTH_SUCCESS',
      user.id,
      user.id,
      clientIp,
      userAgent,
      { action: context.action, method: 'PASSCODE' }
    );
    return { method: 'PASSCODE' };
  }
}

export const transactionAuthService = new TransactionAuthService();
