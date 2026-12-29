import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { SupabaseClients } from './lib/supabase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createBudgetsRouter } from './routes/budgets.js';
import { createExpensesRouter } from './routes/expenses.js';
import { createLeaksRouter } from './routes/leaks.js';
import { createReceiptsRouter } from './routes/receipts.js';
import type { ReceiptParserDeps } from './services/receiptService.js';
import { errorHandler, notFoundHandler } from './utils/errors.js';

export interface CreateAppOptions {
  corsOrigin: string;
  supabaseClients: SupabaseClients;
  receiptParserDeps?: ReceiptParserDeps;
  publicConfig?: {
    supabaseUrl: string;
    supabaseAnonKey: string;
  };
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  const vercelOrigins = [
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
  ].filter(Boolean);

  const allowedOrigins = Array.from(
    new Set([
      ...options.corsOrigin
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
      ...vercelOrigins,
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4000',
      'http://127.0.0.1:4000',
    ])
  );

  const helmetMiddleware = (
    typeof helmet === 'function'
      ? helmet
      : (helmet as unknown as {
          default: (opts?: { contentSecurityPolicy?: boolean }) => express.RequestHandler;
        }).default
  ) as (opts?: { contentSecurityPolicy?: boolean }) => express.RequestHandler;

  app.use(
    helmetMiddleware({
      // Allow frontend/index.html inline scripts and CDN scripts (Supabase, Tailwind)
      contentSecurityPolicy: false,
    })
  );
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '8mb' }));

  const frontendDir = path.resolve(process.cwd(), 'frontend');
  app.use(express.static(frontendDir));

  // Fallback dynamic browser config for hosted environments (e.g. Vercel) where
  // gitignored frontend/config.js is not present. Only exposes public Supabase URL & anon/publishable key.
  app.get('/config.js', (_req, res) => {
    const publicCfg = options.publicConfig ?? {
      supabaseUrl: process.env.SUPABASE_URL ?? '',
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
    };
    res.type('application/javascript');
    res.send(
      `window.SPENDSENSE_CONFIG = ${JSON.stringify({
        supabaseUrl: publicCfg.supabaseUrl,
        supabaseAnonKey: publicCfg.supabaseAnonKey,
        apiBaseUrl: '',
      })};`
    );
  });

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'spendsense-backend',
      timestamp: new Date().toISOString(),
    });
  });

  const requireAuth = createAuthMiddleware(options.supabaseClients);

  app.use('/api/expenses', requireAuth, createExpensesRouter());
  app.use('/api/budgets', requireAuth, createBudgetsRouter());
  app.use('/api/leaks', requireAuth, createLeaksRouter());
  app.use(
    '/api/receipts',
    requireAuth,
    createReceiptsRouter(options.receiptParserDeps)
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
