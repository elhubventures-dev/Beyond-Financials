/**
 * Beyond Financials - Customer Live Notifications & Alert Preferences Routes
 * Route Prefix: /api/notifications
 *
 * Security Controls:
 * - Authenticated customers only (`requireAuth`)
 * - Strict resource ownership (`notification.userId === req.user.id`) on read updates
 * - Boolean schema validation on preference updates
 */

import { Router, Request, Response, NextFunction } from 'express';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { NotificationCategory } from '../types/notificationsStatements';
import { customerNotificationStore } from '../services/customerNotificationStore';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

const VALID_CATEGORIES = new Set<string>(Object.values(NotificationCategory));

/**
 * GET /api/notifications
 * Lists the authenticated customer's live notifications, unread count, and alert preferences.
 */
notificationsRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
    const unreadOnly = req.query.unreadOnly === 'true' || req.query.unreadOnly === '1';
    const rawCat = typeof req.query.category === 'string' ? req.query.category.trim().toUpperCase() : '';
    const category = VALID_CATEGORIES.has(rawCat) ? (rawCat as NotificationCategory) : undefined;

    const data = await customerNotificationStore.listForUser(req.user!.id, {
      limit,
      unreadOnly,
      category,
    });

    res.setHeader('Cache-Control', 'no-store, private');
    return res.json({
      success: true,
      data,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * PATCH /api/notifications/:id/read
 * Marks a single notification owned by the authenticated customer as read.
 */
notificationsRouter.patch('/:id/read', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const updated = await customerNotificationStore.markRead(req.user!.id, req.params.id);
    if (!updated) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }
    return res.json({
      success: true,
      data: { notification: updated },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/notifications/read-all
 * Marks all unread notifications for the authenticated customer as read.
 */
notificationsRouter.post('/read-all', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const markedCount = await customerNotificationStore.markAllRead(req.user!.id);
    return res.json({
      success: true,
      message:
        markedCount > 0
          ? `Marked ${markedCount} notification${markedCount === 1 ? '' : 's'} as read.`
          : 'All notifications are already read.',
      data: { markedCount },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
});

/**
 * PUT /api/notifications/preferences
 * Updates the authenticated customer's transactional email & in-app alert preferences.
 */
notificationsRouter.put('/preferences', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = req.body || {};
    const fields = [
      'emailWalletAlerts',
      'emailLoanAlerts',
      'emailBillReceipts',
      'emailInvestmentAlerts',
      'emailKycSecurityAlerts',
      'inAppEnabled',
    ] as const;

    const patch: Record<string, boolean> = {};
    for (const key of fields) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== 'boolean') {
          throw new AppError(`${key} must be a boolean value.`, 400, 'VALIDATION_ERROR');
        }
        patch[key] = body[key];
      }
    }

    const preferences = await customerNotificationStore.updatePreferences(req.user!.id, patch);
    return res.json({
      success: true,
      message: 'Notification preferences saved.',
      data: { preferences },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
});
