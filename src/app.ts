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
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  const allowedOrigins = Array.from(
    new Set([
      ...options.corsOrigin
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4000',
      'http://127.0.0.1:4000',
    ])
  );

  app.use(
    helmet({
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
