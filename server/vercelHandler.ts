/**
 * Express app used by the Vercel function.
 * The marketing site is static. This file is bundled to api/index.js during the production build.
 */

import express from 'express';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from './app';
import { assertProcessMode } from './email/config';
import { resolveTrustProxySetting } from './services/rateLimitStore';

export function restoreApiPath(req: IncomingMessage): void {
  const current = req.url || '/';
  let parsed: URL;
  try {
    parsed = new URL(current, 'http://localhost');
  } catch {
    return;
  }

  const forwarded = parsed.searchParams.get('bfpath');
  if (forwarded) {
    parsed.searchParams.delete('bfpath');
    const search = parsed.searchParams.toString();
    const path = forwarded.replace(/^\/+/, '');
    req.url = `/api/${path}${search ? `?${search}` : ''}`;
    return;
  }

  if (parsed.pathname === '/api' || parsed.pathname.startsWith('/api/')) return;

  const segments = parsed.searchParams
    .getAll('path')
    .flatMap((value) => value.split('/'))
    .filter(Boolean);
  if (segments.length === 0) return;

  parsed.searchParams.delete('path');
  const search = parsed.searchParams.toString();
  req.url = `/api/${segments.join('/')}${search ? `?${search}` : ''}`;
}

export function createVercelApp() {
  assertProcessMode();
  const root = express();
  root.disable('x-powered-by');
  root.set('trust proxy', resolveTrustProxySetting());
  root.use((req, _res, next) => {
    restoreApiPath(req);
    next();
  });
  root.use(createApp());
  return root;
}

let cachedVercelApp: ReturnType<typeof createVercelApp> | null = null;

function vercelHandler(req: IncomingMessage, res: ServerResponse): void {
  if (!cachedVercelApp) {
    cachedVercelApp = createVercelApp();
  }
  cachedVercelApp(req, res);
}

// Fail closed immediately on Vercel serverless cold start or production module load.
if (
  process.env.VERCEL ||
  process.env.NODE_ENV === 'production' ||
  (process.env.VERCEL_ENV || '').trim().toLowerCase() === 'production'
) {
  cachedVercelApp = createVercelApp();
}

export default vercelHandler;
