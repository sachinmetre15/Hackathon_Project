import { Router, type Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  parseReceiptInput,
  type ReceiptParserDeps,
} from '../services/receiptService.js';
import { parseReceiptBodySchema } from '../validation/schemas.js';

export function createReceiptsRouter(deps: ReceiptParserDeps = {}): Router {
  const router = Router();

  router.post(
    '/parse',
    async (req: AuthenticatedRequest, res: Response, next) => {
      try {
        const body = parseReceiptBodySchema.parse(req.body ?? {});
        const parsed = await parseReceiptInput(body, deps);
        res.status(200).json({ data: parsed });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
