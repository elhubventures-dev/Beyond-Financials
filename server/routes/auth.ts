/**
 * Beyond Financials - Authentication & Identity API Routes
 *
 * Endpoints:
 * - POST   /api/auth/register           - User account registration with password policy
 * - POST   /api/auth/login              - Timing-safe login with brute force locking
 * - POST   /api/auth/logout             - Session invalidation
 * - GET    /api/auth/session            - Active session & user profile validation
 * - GET    /api/auth/profile            - User profile retrieval
 * - PATCH  /api/auth/profile            - Validated user profile update
 * - POST   /api/auth/change-password    - Secure password rotation
 * - POST   /api/auth/forgot-password    - Account enumeration-safe recovery
 * - POST   /api/auth/reset-password     - Token-based password reset
 * - POST   /api/auth/verify-email       - Single-use email verification token redemption
 * - POST   /api/auth/resend-verification- Re-issue verification token
 * - GET    /api/auth/sessions           - Active session list for user
 * - DELETE /api/auth/sessions/:id       - Revoke specific session
 * - DELETE /api/auth/sessions           - Revoke all other sessions
 * - GET    /api/auth/security-events    - User's recent security activity log
 */

import { Router, Request, Response } from 'express';
import { StaffDomainError, userStore } from '../services/userStore';
import { CryptoService } from '../services/cryptoService';
import { requireAuth } from '../middleware/auth';
import {
  loginRateLimiter,
  registerRateLimiter,
  passwordRecoveryRateLimiter,
  resendVerificationRateLimiter,
  passwordChangeRateLimiter,
  sessionEndpointRateLimiter,
  reauthRateLimiter,
  staffInviteAcceptRateLimiter,
} from '../middleware/authRateLimit';
import { allowsDevTokenDisclosure } from '../email/config';
import { AppError } from '../middleware/errorHandler';
import { AuthTransport, UserSession, UserStatus } from '../types/auth';
import {
  notifyEmailVerification,
  notifyPasswordChanged,
  notifyPasswordReset,
  PublicEmailStatus,
} from '../services/notificationService';
import { adminAccessState, getAdminApiKey } from '../middleware/adminAuth';
import {
  clearSessionCookie,
  extractSessionCookie,
  isBrowserAuthRequest,
  setSessionCookie,
} from '../services/sessionCookie';

export const authRouter = Router();

function setNoStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, private');
}

function buildIssuedSessionPayload(
  req: Request,
  res: Response,
  session: UserSession,
  rawToken: string,
  isBrowser: boolean
) {
  setNoStore(res);
  if (isBrowser) {
    setSessionCookie(req, res, rawToken, session.expiresAt);
    return {
      session: {
        sessionId: session.id,
        expiresAt: session.expiresAt,
        absoluteExpiresAt: session.absoluteExpiresAt,
        createdAt: session.createdAt,
        authTransport: 'cookie' as const,
      },
      csrfToken: session.csrfToken,
    };
  }

  return {
    session: {
      sessionId: rawToken,
      publicSessionId: session.id,
      expiresAt: session.expiresAt,
      absoluteExpiresAt: session.absoluteExpiresAt,
      createdAt: session.createdAt,
      authTransport: 'bearer' as const,
    },
  };
}

const COUNTRY_ISO_REGEX = /^[A-Za-z]{2}$/;
const COUNTRY_CODE_REGEX = /^\+\d{1,4}$/;
const TIMEZONE_REGEX = /^[A-Za-z0-9_+\-/]{2,64}$/;
const LOCALE_REGEX = /^[a-zA-Z]{2}(?:-[a-zA-Z]{2})?$/;

// ==========================================
// 1. REGISTRATION
// ==========================================
authRouter.post('/register', registerRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const { firstName, lastName, email, phone, password, confirmPassword, termsAccepted, country, countryCode } = req.body;

    if (!firstName || typeof firstName !== 'string' || firstName.trim().length < 2 || firstName.trim().length > 80) {
      throw new AppError('First name is required (2 to 80 characters).', 400, 'INVALID_FIRST_NAME');
    }

    if (!lastName || typeof lastName !== 'string' || lastName.trim().length < 2 || lastName.trim().length > 80) {
      throw new AppError('Last name is required (2 to 80 characters).', 400, 'INVALID_LAST_NAME');
    }

    if (!email || !CryptoService.isValidEmail(email)) {
      throw new AppError('A valid email address is required.', 400, 'INVALID_EMAIL');
    }

    if (!phone || !CryptoService.isValidPhone(phone)) {
      throw new AppError('A valid international phone number is required.', 400, 'INVALID_PHONE');
    }

    if (!password || typeof password !== 'string') {
      throw new AppError('Password is required.', 400, 'PASSWORD_REQUIRED');
    }

    if (password !== confirmPassword) {
      throw new AppError('Passwords do not match.', 400, 'PASSWORDS_MISMATCH');
    }

    if (!termsAccepted) {
      throw new AppError('You must acknowledge and accept the Terms of Service to register.', 400, 'TERMS_REQUIRED');
    }

    if (country !== undefined && (typeof country !== 'string' || !COUNTRY_ISO_REGEX.test(country.trim()))) {
      throw new AppError('Country must be a valid 2-letter ISO code (e.g. NG).', 400, 'INVALID_COUNTRY');
    }

    if (countryCode !== undefined && (typeof countryCode !== 'string' || !COUNTRY_CODE_REGEX.test(countryCode.trim()))) {
      throw new AppError('Country dialing code must be in +NNN format (e.g. +234).', 400, 'INVALID_COUNTRY_CODE');
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const isBrowser = isBrowserAuthRequest(req);
    const authTransport: AuthTransport = isBrowser ? 'cookie' : 'bearer';
    const previousCookieToken = extractSessionCookie(req);

    try {
      const result = await userStore.createUser({
        firstName,
        lastName,
        email,
        phone,
        password,
        country: country ? country.trim().toUpperCase() : 'NG',
        countryCode: countryCode ? countryCode.trim() : '+234',
        termsAccepted: Boolean(termsAccepted),
        ipAddress: clientIp,
        userAgent,
        authTransport,
        revokePreviousRawToken: previousCookieToken,
      });

      const correlationId = typeof req.headers['x-request-id'] === 'string'
        ? req.headers['x-request-id'].slice(0, 80)
        : CryptoService.generateId('req', 8);

      const verification = await userStore.createEmailVerificationToken(result.user.id, clientIp, userAgent);
      let emailVerification: PublicEmailStatus = 'skipped';
      if (verification) {
        emailVerification = await notifyEmailVerification({
          userId: result.user.id,
          email: verification.email,
          firstName: verification.firstName,
          token: verification.token,
          correlationId,
        });
      }

      const issuedPayload = buildIssuedSessionPayload(
        req,
        res,
        result.session,
        result.rawToken,
        isBrowser
      );

      res.status(201).json({
        success: true,
        message: 'Account successfully created. Welcome to Beyond Financials.',
        data: {
          user: result.user,
          ...issuedPayload,
          emailVerification,
          ...(allowsDevTokenDisclosure() && verification
            ? { devVerificationToken: verification.token }
            : {}),
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Registration failed';
      throw new AppError(errorMessage, 400, 'REGISTRATION_FAILED');
    }
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 2. LOGIN
// ==========================================
authRouter.post('/login', loginRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      throw new AppError('Email and password are required.', 400, 'MISSING_CREDENTIALS');
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const normalizedEmail = CryptoService.normalizeEmail(email);

    const user = await userStore.findByEmail(normalizedEmail);

    // Timing-safe response: execute dummy scrypt verification when user does not exist
    if (!user) {
      CryptoService.verifyPassword(
        password,
        'scrypt:00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'
      );
      await userStore.recordSecurityEvent('LOGIN_FAILURE', null, null, clientIp, userAgent, {
        reason: 'Account not found (enumerated safely)',
      });
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw new AppError(
        'Your account has been suspended. Please contact Beyond Financials compliance support.',
        403,
        'ACCOUNT_SUSPENDED'
      );
    }

    if (user.status === UserStatus.DEACTIVATED) {
      throw new AppError(
        'This account has been deactivated.',
        403,
        'ACCOUNT_DEACTIVATED'
      );
    }

    if (user.status === UserStatus.PENDING_VERIFICATION) {
      throw new AppError(
        'Please verify your account before signing in.',
        403,
        'ACCOUNT_PENDING_VERIFICATION'
      );
    }

    const lockStatus = await userStore.isAccountLocked(user);
    if (lockStatus.isLocked) {
      throw new AppError(
        `Account temporarily locked due to multiple failed login attempts. Please try again in ${lockStatus.remainingMinutes || 15} minutes.`,
        423,
        'ACCOUNT_LOCKED'
      );
    }

    const isPasswordValid = CryptoService.verifyPassword(password, user.passwordHash);

    if (!isPasswordValid) {
      await userStore.recordFailedLogin(user, clientIp, userAgent);
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    await userStore.recordSuccessfulLogin(user, clientIp, userAgent);
    const isBrowser = isBrowserAuthRequest(req);
    const authTransport: AuthTransport = isBrowser ? 'cookie' : 'bearer';
    const previousCookieToken = extractSessionCookie(req);

    const { session, rawToken } = await userStore.createSession(user.id, clientIp, userAgent, {
      authTransport,
      revokePreviousRawToken: previousCookieToken,
    });
    const publicProfile = userStore.toPublicProfile(user);
    const issuedPayload = buildIssuedSessionPayload(req, res, session, rawToken, isBrowser);

    res.json({
      success: true,
      message: 'Login successful.',
      data: {
        user: publicProfile,
        ...issuedPayload,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 3. LOGOUT
// ==========================================
authRouter.post('/logout', sessionEndpointRateLimiter, requireAuth, async (req: Request, res: Response, next) => {
  try {
    setNoStore(res);
    if (req.session) {
      const clientIp = req.ip || req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];
      await userStore.revokeSession(req.session.id, req.user?.id, clientIp, userAgent);
    }

    if (req.authTransport === 'cookie' || extractSessionCookie(req)) {
      clearSessionCookie(req, res);
    }

    res.json({
      success: true,
      message: 'Logged out successfully.',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 4. SESSION VALIDATION & CSRF TOKEN RETRIEVAL
// ==========================================
authRouter.get('/session', sessionEndpointRateLimiter, requireAuth, (req: Request, res: Response) => {
  setNoStore(res);
  res.json({
    success: true,
    data: {
      user: req.userProfile,
      session: {
        sessionId: req.session?.id,
        expiresAt: req.session?.expiresAt,
        absoluteExpiresAt: req.session?.absoluteExpiresAt,
        createdAt: req.session?.createdAt,
        lastActiveAt: req.session?.lastActiveAt,
        lastReauthAt: req.session?.lastReauthAt ?? null,
        authTransport: req.session?.authTransport,
      },
      ...(req.authTransport === 'cookie' && req.session?.csrfToken
        ? { csrfToken: req.session.csrfToken }
        : {}),
    },
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// 4b. STEP-UP PASSWORD RE-AUTHENTICATION (P0-F2)
// ==========================================
authRouter.post(
  '/reauthenticate',
  requireAuth,
  reauthRateLimiter,
  async (req: Request, res: Response, next) => {
    try {
      setNoStore(res);
      if (!req.user || !req.session) {
        throw new AppError('Unauthorized.', 401, 'UNAUTHORIZED');
      }

      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password) {
        throw new AppError('Current password is required to confirm your identity.', 400, 'PASSWORD_REQUIRED');
      }

      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;

      const isPasswordValid = CryptoService.verifyPassword(password, req.user.passwordHash);
      if (!isPasswordValid) {
        await userStore.recordSecurityEvent(
          'REAUTH_FAILURE',
          req.user.id,
          req.user.id,
          clientIp,
          userAgent,
          { sessionId: req.session.id }
        );
        await userStore.recordFailedLogin(req.user, clientIp, userAgent);
        throw new AppError('Invalid password. Please confirm your current password.', 401, 'INVALID_CREDENTIALS');
      }

      const reauth = await userStore.recordSessionReauth(
        req.session.id,
        req.user.id,
        clientIp,
        userAgent
      );

      res.json({
        success: true,
        message: 'Identity re-authenticated for sensitive administrative actions.',
        data: reauth,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      if (error instanceof StaffDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);

authRouter.get('/csrf', sessionEndpointRateLimiter, requireAuth, (req: Request, res: Response) => {
  setNoStore(res);
  res.json({
    success: true,
    data: {
      csrfToken: req.session?.csrfToken || null,
    },
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// 5. PROFILE GET & VALIDATED UPDATE
// ==========================================
authRouter.get('/profile', requireAuth, (req: Request, res: Response) => {
  res.json({
    success: true,
    data: req.userProfile,
    timestamp: new Date().toISOString(),
  });
});

authRouter.patch('/profile', requireAuth, async (req: Request, res: Response, next) => {
  try {
    if (!req.user) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const { firstName, lastName, phone, country, timezone, locale } = req.body;
    const sanitized: {
      firstName?: string;
      lastName?: string;
      phone?: string;
      country?: string;
      timezone?: string;
      locale?: string;
    } = {};

    if (firstName !== undefined) {
      if (typeof firstName !== 'string' || firstName.trim().length < 2 || firstName.trim().length > 80) {
        throw new AppError('First name must be between 2 and 80 characters.', 400, 'INVALID_FIRST_NAME');
      }
      sanitized.firstName = firstName.trim();
    }

    if (lastName !== undefined) {
      if (typeof lastName !== 'string' || lastName.trim().length < 2 || lastName.trim().length > 80) {
        throw new AppError('Last name must be between 2 and 80 characters.', 400, 'INVALID_LAST_NAME');
      }
      sanitized.lastName = lastName.trim();
    }

    if (phone !== undefined) {
      if (typeof phone !== 'string' || !CryptoService.isValidPhone(phone)) {
        throw new AppError('Please provide a valid international phone number.', 400, 'INVALID_PHONE');
      }
      sanitized.phone = phone.trim();
    }

    if (country !== undefined) {
      if (typeof country !== 'string' || !COUNTRY_ISO_REGEX.test(country.trim())) {
        throw new AppError('Country must be a valid 2-letter ISO code (e.g. NG).', 400, 'INVALID_COUNTRY');
      }
      sanitized.country = country.trim().toUpperCase();
    }

    if (timezone !== undefined) {
      if (typeof timezone !== 'string' || !TIMEZONE_REGEX.test(timezone.trim())) {
        throw new AppError('Please provide a valid timezone identifier (e.g. Africa/Lagos).', 400, 'INVALID_TIMEZONE');
      }
      sanitized.timezone = timezone.trim();
    }

    if (locale !== undefined) {
      if (typeof locale !== 'string' || !LOCALE_REGEX.test(locale.trim())) {
        throw new AppError('Please provide a valid locale code (e.g. en or en-NG).', 400, 'INVALID_LOCALE');
      }
      sanitized.locale = locale.trim();
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const updatedProfile = await userStore.updateProfile(
      req.user.id,
      sanitized,
      clientIp,
      userAgent
    );

    res.json({
      success: true,
      message: 'Profile updated successfully.',
      data: updatedProfile,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 6. CHANGE PASSWORD
// ==========================================
authRouter.post('/change-password', requireAuth, passwordChangeRateLimiter, async (req: Request, res: Response, next) => {
  try {
    if (!req.user || !req.session) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      throw new AppError('Current password and new password are required.', 400, 'MISSING_FIELDS');
    }

    if (newPassword !== confirmPassword) {
      throw new AppError('New passwords do not match.', 400, 'PASSWORDS_MISMATCH');
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    try {
      await userStore.changePassword(
        req.user.id,
        currentPassword,
        newPassword,
        req.session.id,
        clientIp,
        userAgent
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to change password.';
      throw new AppError(message, 400, 'PASSWORD_CHANGE_FAILED');
    }

    const changedAt = new Date().toISOString();
    const correlationId = typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id'].slice(0, 80)
      : CryptoService.generateId('req', 8);
    const securityNotice = await notifyPasswordChanged({
      userId: req.user.id,
      email: req.user.email,
      firstName: req.user.firstName,
      changedAt,
      correlationId,
    });

    // Rotate active browser cookie session & CSRF token immediately after password change
    let rotatedPayload: ReturnType<typeof buildIssuedSessionPayload> | undefined;
    if (req.authTransport === 'cookie') {
      const rotated = await userStore.rotateSession(
        req.session.id,
        req.user.id,
        'cookie',
        clientIp,
        userAgent
      );
      rotatedPayload = buildIssuedSessionPayload(
        req,
        res,
        rotated.session,
        rotated.rawToken,
        true
      );
    } else {
      setNoStore(res);
    }

    res.json({
      success: true,
      message: 'Password changed successfully. Other active sessions have been signed out for security.',
      data: {
        securityNotice,
        ...(rotatedPayload || {}),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 7. FORGOT PASSWORD (Safe Response)
// ==========================================
authRouter.post('/forgot-password', passwordRecoveryRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const { email } = req.body;

    if (!email || !CryptoService.isValidEmail(email)) {
      throw new AppError('A valid email address is required.', 400, 'INVALID_EMAIL');
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const recovery = await userStore.createPasswordResetToken(email, clientIp, userAgent);

    if (recovery.emailExists && recovery.token && recovery.userId) {
      const correlationId = typeof req.headers['x-request-id'] === 'string'
        ? req.headers['x-request-id'].slice(0, 80)
        : CryptoService.generateId('req', 8);
      await notifyPasswordReset({
        userId: recovery.userId,
        email: CryptoService.normalizeEmail(email),
        firstName: recovery.firstName || 'there',
        token: recovery.token,
        correlationId,
      });
    }

    res.json({
      success: true,
      message: 'If an account exists for this email address, a password reset request has been recorded.',
      data: {
        ...(allowsDevTokenDisclosure() && recovery.emailExists
          ? { devResetToken: recovery.token }
          : {}),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 8. RESET PASSWORD WITH TOKEN
// ==========================================
authRouter.post('/reset-password', passwordRecoveryRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const { token, newPassword, confirmPassword } = req.body;

    if (!token || typeof token !== 'string') {
      throw new AppError('Reset token is required.', 400, 'TOKEN_REQUIRED');
    }

    if (!newPassword || typeof newPassword !== 'string') {
      throw new AppError('New password is required.', 400, 'PASSWORD_REQUIRED');
    }

    if (newPassword !== confirmPassword) {
      throw new AppError('Passwords do not match.', 400, 'PASSWORDS_MISMATCH');
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await userStore.resetPasswordWithToken(token, newPassword, clientIp, userAgent);

    if (!result.success) {
      throw new AppError(result.message, 400, 'RESET_FAILED');
    }

    let securityNotice: PublicEmailStatus = 'skipped';
    if (result.userId && result.email) {
      const correlationId = typeof req.headers['x-request-id'] === 'string'
        ? req.headers['x-request-id'].slice(0, 80)
        : CryptoService.generateId('req', 8);
      securityNotice = await notifyPasswordChanged({
        userId: result.userId,
        email: result.email,
        firstName: result.firstName || 'there',
        changedAt: new Date().toISOString(),
        correlationId,
      });
    }

    if (extractSessionCookie(req)) {
      clearSessionCookie(req, res);
    }
    setNoStore(res);

    res.json({
      success: true,
      message: result.message,
      data: { securityNotice },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 8b. EMAIL VERIFICATION
// ==========================================
authRouter.post('/verify-email', passwordRecoveryRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const result = await userStore.consumeEmailVerificationToken(token, clientIp, userAgent);

    if (!result.success) {
      throw new AppError(result.message, 400, 'VERIFICATION_FAILED');
    }

    res.json({
      success: true,
      message: result.message,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/resend-verification', requireAuth, resendVerificationRateLimiter, async (req: Request, res: Response, next) => {
  try {
    if (!req.user) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    if (req.user.emailVerifiedAt) {
      res.json({
        success: true,
        message: 'This email address is already verified.',
        data: { emailVerification: 'skipped' satisfies PublicEmailStatus },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const verification = await userStore.createEmailVerificationToken(req.user.id, clientIp, userAgent);

    if (!verification) {
      res.json({
        success: true,
        message: 'This email address is already verified.',
        data: { emailVerification: 'skipped' satisfies PublicEmailStatus },
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const correlationId = typeof req.headers['x-request-id'] === 'string'
      ? req.headers['x-request-id'].slice(0, 80)
      : CryptoService.generateId('req', 8);

    const emailVerification = await notifyEmailVerification({
      userId: req.user.id,
      email: verification.email,
      firstName: verification.firstName,
      token: verification.token,
      correlationId,
    });

    const accepted = emailVerification === 'accepted';
    res.json({
      success: true,
      message: accepted
        ? 'A verification email was submitted to your email provider. This does not confirm it has reached your inbox.'
        : 'We could not send a verification email just now. Your account is unchanged.',
      data: {
        emailVerification,
        ...(allowsDevTokenDisclosure() ? { devVerificationToken: verification.token } : {}),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 9. ACTIVE SESSIONS MANAGEMENT
// ==========================================
authRouter.get('/sessions', sessionEndpointRateLimiter, requireAuth, async (req: Request, res: Response, next) => {
  try {
    setNoStore(res);
    if (!req.user || !req.session) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const sessions = await userStore.getUserSessions(req.user.id, req.session.id);

    res.json({
      success: true,
      data: sessions,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

authRouter.delete('/sessions/:sessionId', sessionEndpointRateLimiter, requireAuth, async (req: Request, res: Response, next) => {
  try {
    setNoStore(res);
    if (!req.user) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const { sessionId } = req.params;
    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const revoked = await userStore.revokeSession(sessionId, req.user.id, clientIp, userAgent);
    if (!revoked) {
      throw new AppError('Session not found.', 404, 'SESSION_NOT_FOUND');
    }

    if (
      req.authTransport === 'cookie' &&
      req.session &&
      (sessionId === req.session.id ||
        CryptoService.hashToken(sessionId) === req.session.tokenHash)
    ) {
      clearSessionCookie(req, res);
    }

    res.json({
      success: true,
      message: 'Session revoked successfully.',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

authRouter.delete('/sessions', sessionEndpointRateLimiter, requireAuth, async (req: Request, res: Response, next) => {
  try {
    setNoStore(res);
    if (!req.user || !req.session) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const revokedCount = await userStore.revokeAllUserSessions(req.user.id, req.session.id);

    res.json({
      success: true,
      message: `${revokedCount} other active session(s) revoked successfully.`,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 10. SECURITY EVENTS / AUDIT LOG
// ==========================================
authRouter.get('/security-events', requireAuth, async (req: Request, res: Response, next) => {
  try {
    if (!req.user) {
      throw new AppError('Unauthorized', 401, 'UNAUTHORIZED');
    }

    const limit = Math.min(parseInt(req.query.limit as string, 10) || 20, 50);
    const events = await userStore.getSecurityEventsForUser(req.user.id, limit);

    res.json({
      success: true,
      data: events,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 11. ONE-TIME FIRST-RUN SUPER ADMIN BOOTSTRAP
// ==========================================
function isProductionBootstrapContext(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.VERCEL) ||
    (process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production'
  );
}

authRouter.get('/admin-bootstrap/status', async (_req: Request, res: Response, next) => {
  try {
    setNoStore(res);
    const hasAdmin = await userStore.hasAnyAdminUser();
    const configuredKey = getAdminApiKey();
    const productionMode = isProductionBootstrapContext();
    res.json({
      success: true,
      data: {
        available: !hasAdmin && (!productionMode || Boolean(configuredKey)),
        requiresAdminKey: productionMode || Boolean(configuredKey),
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    next(error);
  }
});

authRouter.post('/admin-bootstrap', registerRateLimiter, async (req: Request, res: Response, next) => {
  try {
    setNoStore(res);
    const configuredKey = getAdminApiKey();
    if (!configuredKey && isProductionBootstrapContext()) {
      throw new AppError(
        'Super Admin setup requires server ADMIN_API_KEY to be configured in production.',
        503,
        'ADMIN_UNCONFIGURED'
      );
    }
    if (configuredKey) {
      const providedKey =
        typeof req.body?.adminKey === 'string' && req.body.adminKey.trim()
          ? req.body.adminKey.trim()
          : typeof req.headers['x-admin-key'] === 'string'
            ? req.headers['x-admin-key'].trim()
            : '';

      if (adminAccessState(providedKey) !== 'ok') {
        throw new AppError(
          'Valid server ADMIN_API_KEY is required to authorize Super Admin setup.',
          401,
          'INVALID_ADMIN_KEY'
        );
      }
    }

    const { firstName, lastName, email, phone, password, confirmPassword } = req.body || {};

    if (!firstName || typeof firstName !== 'string' || firstName.trim().length < 2 || firstName.trim().length > 80) {
      throw new AppError('First name is required (2 to 80 characters).', 400, 'INVALID_FIRST_NAME');
    }
    if (!lastName || typeof lastName !== 'string' || lastName.trim().length < 2 || lastName.trim().length > 80) {
      throw new AppError('Last name is required (2 to 80 characters).', 400, 'INVALID_LAST_NAME');
    }
    if (!email || typeof email !== 'string' || !CryptoService.isValidEmail(email)) {
      throw new AppError('A valid email address is required.', 400, 'INVALID_EMAIL');
    }
    if (!phone || typeof phone !== 'string' || !CryptoService.isValidPhone(phone)) {
      throw new AppError('A valid international phone number is required (e.g. +2348012345678).', 400, 'INVALID_PHONE');
    }
    if (!password || typeof password !== 'string') {
      throw new AppError('Password is required.', 400, 'PASSWORD_REQUIRED');
    }
    if (password !== confirmPassword) {
      throw new AppError('Passwords do not match.', 400, 'PASSWORDS_MISMATCH');
    }

    const clientIp = req.ip || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];
    const isBrowser = isBrowserAuthRequest(req);
    const authTransport: AuthTransport = isBrowser ? 'cookie' : 'bearer';
    const previousCookieToken = extractSessionCookie(req);

    try {
      const result = await userStore.bootstrapFirstAdmin({
        firstName,
        lastName,
        email,
        phone,
        password,
        ipAddress: clientIp,
        userAgent,
        authTransport,
        revokePreviousRawToken: previousCookieToken,
      });

      const issuedPayload = buildIssuedSessionPayload(
        req,
        res,
        result.session,
        result.rawToken,
        isBrowser
      );

      return res.status(201).json({
        success: true,
        message: result.promotedExisting
          ? 'Existing account promoted to Super Admin. One-time setup is now locked.'
          : 'Super Admin account created and signed in. One-time setup is now locked.',
        data: {
          user: result.user,
          ...issuedPayload,
          promotedExisting: result.promotedExisting,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Super Admin setup.';
      if (msg === 'ADMIN_ALREADY_CLAIMED') {
        throw new AppError(
          'A Super Admin account has already been configured. One-time bootstrap is permanently locked.',
          409,
          'ADMIN_ALREADY_CLAIMED'
        );
      }
      if (msg === 'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN') {
        throw new AppError(
          'Cannot promote an existing customer account into a staff Super Admin account. Please use a dedicated staff email address.',
          409,
          'CUSTOMER_ACCOUNT_PROMOTION_FORBIDDEN'
        );
      }
      throw new AppError(msg, 400, 'ADMIN_BOOTSTRAP_FAILED');
    }
  } catch (error) {
    next(error);
  }
});

// ==========================================
// 12. PUBLIC PRE-AUTH STAFF INVITATION INSPECTION & ACCEPTANCE (P0-F2)
// ==========================================

/**
 * POST /api/auth/staff-invitations/inspect
 * Validates a single-use staff invitation token via POST body (keeping secrets out of URLs)
 * and returns a minimal masked preview for the onboarding form.
 */
authRouter.post(
  '/staff-invitations/inspect',
  staffInviteAcceptRateLimiter,
  async (req: Request, res: Response, next) => {
    try {
      setNoStore(res);
      const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
      if (!token) {
        throw new AppError('Invitation token is required.', 400, 'TOKEN_REQUIRED');
      }

      const inspection = await userStore.inspectStaffInvitationToken(token);
      if (!inspection.valid) {
        throw new AppError(
          'This staff invitation link is invalid, expired, or has already been used.',
          400,
          'INVALID_OR_EXPIRED_INVITATION'
        );
      }

      return res.json({
        success: true,
        data: {
          invitation: inspection.invitation,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      if (error instanceof StaffDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);

/**
 * POST /api/auth/staff-invitations/accept
 * Redeems a single-use staff invitation token, creates the STAFF account with role-derived
 * permissions, and establishes a fresh authenticated session.
 */
authRouter.post(
  '/staff-invitations/accept',
  staffInviteAcceptRateLimiter,
  async (req: Request, res: Response, next) => {
    try {
      setNoStore(res);
      const { token, password, confirmPassword, firstName, lastName, phone } = req.body || {};

      if (!token || typeof token !== 'string' || !token.trim()) {
        throw new AppError('Invitation token is required.', 400, 'TOKEN_REQUIRED');
      }
      if (!password || typeof password !== 'string') {
        throw new AppError('Password is required.', 400, 'PASSWORD_REQUIRED');
      }
      if (password !== confirmPassword) {
        throw new AppError('Passwords do not match.', 400, 'PASSWORDS_MISMATCH');
      }

      const clientIp = req.ip || req.socket?.remoteAddress;
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
      const isBrowser = isBrowserAuthRequest(req);
      const authTransport: AuthTransport = isBrowser ? 'cookie' : 'bearer';
      const previousCookieToken = extractSessionCookie(req);

      const result = await userStore.acceptStaffInvitation({
        token: token.trim(),
        password,
        firstName: typeof firstName === 'string' ? firstName : undefined,
        lastName: typeof lastName === 'string' ? lastName : undefined,
        phone: typeof phone === 'string' ? phone : undefined,
        ipAddress: clientIp,
        userAgent,
        authTransport,
        revokePreviousRawToken: previousCookieToken,
      });

      const issuedPayload = buildIssuedSessionPayload(
        req,
        res,
        result.session,
        result.rawToken,
        isBrowser
      );

      return res.status(201).json({
        success: true,
        message: 'Staff account activated successfully.',
        data: {
          user: result.user,
          invitation: result.invitation,
          ...issuedPayload,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      if (error instanceof StaffDomainError) {
        return next(new AppError(error.message, error.statusCode, error.code));
      }
      next(error);
    }
  }
);
