import { Router, type Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  createBudget,
  deleteBudget,
  getBudgetById,
  listBudgets,
  updateBudget,
} from '../services/budgetService.js';
import {
  createBudgetSchema,
  listBudgetsQuerySchema,
  updateBudgetSchema,
  uuidParamSchema,
} from '../validation/schemas.js';

export function createBudgetsRouter(): Router {
  const router = Router();

  router.post('/', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const body = createBudgetSchema.parse(req.body);
      const budget = await createBudget(req.supabase!, req.user!.id, body);
      res.status(201).json({ data: budget });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const query = listBudgetsQuerySchema.parse(req.query);
      const budgets = await listBudgets(req.supabase!, req.user!.id, query);
      res.status(200).json({ data: budgets });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { id } = uuidParamSchema.parse(req.params);
      const budget = await getBudgetById(req.supabase!, req.user!.id, id);
      res.status(200).json({ data: budget });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    async (req: AuthenticatedRequest, res: Response, next) => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const body = updateBudgetSchema.parse(req.body);
        const budget = await updateBudget(req.supabase!, req.user!.id, id, body);
        res.status(200).json({ data: budget });
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/:id',
    async (req: AuthenticatedRequest, res: Response, next) => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const deleted = await deleteBudget(req.supabase!, req.user!.id, id);
        res.status(200).json({ data: deleted });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
