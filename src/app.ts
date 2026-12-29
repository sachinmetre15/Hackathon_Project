import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { SupabaseClients } from './lib/supabase.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createBudgetsRouter } from './routes/budgets.js';
import { createExpensesRouter } from './routes/expenses.js';
import { createLeaksRouter } from './routes/leaks.js';
import { errorHandler, notFoundHandler } from './utils/errors.js';

export interface CreateAppOptions {
  corsOrigin: string;
  supabaseClients: SupabaseClients;
}

export function createApp(options: CreateAppOptions): Express {
  const app = express();

  const allowedOrigins = options.corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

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

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
