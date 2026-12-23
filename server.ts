/**
 * Beyond Financials - Core Full-Stack Application Server
 *
 * Architecture:
 * - Express API Backend with PostgreSQL persistence & centralized error handling
 * - Dynamic Vite Middleware loading in development only (production stays lean)
 * - Port: 3000, Host: 0.0.0.0
 */

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { assertProcessMode } from './server/email/config';
import { createApp } from './server/app';
import { ensureSchemaReady, isDatabaseConfigured } from './server/db/pool';

export async function startServer() {
  assertProcessMode();

  if (isDatabaseConfigured()) {
    await ensureSchemaReady();
  }

  const app = createApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith(`${path.sep}index.html`) || filePath.endsWith('/index.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[BEYOND FINANCIALS] Server initialized on http://0.0.0.0:${PORT}`);
    console.log(`[BEYOND FINANCIALS] Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(
      `[BEYOND FINANCIALS] Persistence Mode: ${isDatabaseConfigured() ? 'POSTGRESQL' : 'IN_MEMORY_FALLBACK'}`
    );
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('[FATAL] Failed to start Beyond Financials server:', err);
    process.exit(1);
  });
}
