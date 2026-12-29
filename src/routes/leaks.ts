import { Router, type Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { analyzeUserMoneyLeaks } from '../services/leakService.js';
import { todayIsoDate } from '../utils/dates.js';
import {
  leakAnalysisBodySchema,
  leakAnalysisQuerySchema,
} from '../validation/schemas.js';

export function createLeaksRouter(): Router {
  const router = Router();

  router.get('/', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const query = leakAnalysisQuerySchema.parse(req.query);
      const referenceDate = query.reference_date ?? todayIsoDate();
      const configOverrides = query.window_days
        ? {
            frequentSmallPurchases: { windowDays: query.window_days },
            unusualSpendingIncrease: { periodDays: query.window_days },
            repeatedSpendingPatterns: { windowDays: query.window_days },
          }
        : undefined;

      const result = await analyzeUserMoneyLeaks(
        req.supabase!,
        req.user!.id,
        referenceDate,
        configOverrides
      );

      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/analyze',
    async (req: AuthenticatedRequest, res: Response, next) => {
      try {
        const body = leakAnalysisBodySchema.parse(req.body ?? {});
        const referenceDate = body.reference_date ?? todayIsoDate();

        const result = await analyzeUserMoneyLeaks(
          req.supabase!,
          req.user!.id,
          referenceDate,
          body.config
        );

        res.status(200).json({ data: result });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
