/**
 * Beyond Financials - Health & System Status Route
 */

import { Router, Request, Response } from 'express';
import { checkDatabaseHealth } from '../db/pool';
import { resolveEmailRuntime } from '../email/config';

export const healthRouter = Router();

healthRouter.get('/health', async (_req: Request, res: Response) => {
  const db = await checkDatabaseHealth();
  const emailRuntime = resolveEmailRuntime();
  const statusCode = db.configured && !db.connected ? 503 : 200;

  res.status(statusCode).json({
    success: statusCode === 200,
    message: 'Beyond Financials is preparing for launch.',
    data: {
      service: 'beyond-financials',
      status: 'PRE_LAUNCH',
      realTransactionsEnabled: false,
      persistence: {
        mode: db.mode,
        connected: db.connected,
      },
      operational: {
        notificationsEnabled: true,
        statementsEnabled: true,
        wealthFoundationEnabled: true,
        webauthnBiometricsEnabled: true,
        emailDelivery: emailRuntime.canSend ? 'configured' : emailRuntime.reason,
      },
      timestamp: new Date().toISOString(),
    },
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/system/status', (_req: Request, res: Response) => {
  res.json({
    success: true,
    message: 'Beyond Financials services are not yet available to the public.',
    data: {
      status: 'PRE_LAUNCH',
      realTransactionsEnabled: false,
    },
    timestamp: new Date().toISOString(),
  });
});
