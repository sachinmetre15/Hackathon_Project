import { Router, type Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  createExpense,
  deleteExpense,
  getExpenseById,
  listExpenses,
  updateExpense,
} from '../services/expenseService.js';
import {
  createExpenseSchema,
  listExpensesQuerySchema,
  updateExpenseSchema,
  uuidParamSchema,
} from '../validation/schemas.js';

export function createExpensesRouter(): Router {
  const router = Router();

  router.post('/', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const body = createExpenseSchema.parse(req.body);
      const expense = await createExpense(req.supabase!, req.user!.id, body);
      res.status(201).json({ data: expense });
    } catch (err) {
      next(err);
    }
  });

  router.get('/', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const query = listExpensesQuerySchema.parse(req.query);
      const result = await listExpenses(req.supabase!, req.user!.id, query);
      res.status(200).json({
        data: result.expenses,
        meta: {
          total: result.count,
          limit: query.limit,
          offset: query.offset,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const { id } = uuidParamSchema.parse(req.params);
      const expense = await getExpenseById(req.supabase!, req.user!.id, id);
      res.status(200).json({ data: expense });
    } catch (err) {
      next(err);
    }
  });

  router.patch(
    '/:id',
    async (req: AuthenticatedRequest, res: Response, next) => {
      try {
        const { id } = uuidParamSchema.parse(req.params);
        const body = updateExpenseSchema.parse(req.body);
        const expense = await updateExpense(
          req.supabase!,
          req.user!.id,
          id,
          body
        );
        res.status(200).json({ data: expense });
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
        const deleted = await deleteExpense(req.supabase!, req.user!.id, id);
        res.status(200).json({ data: deleted });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
