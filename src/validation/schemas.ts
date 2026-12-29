import { z } from 'zod';
import { isValidIsoDate } from '../utils/dates.js';

const amountInrSchema = z
  .number({ message: 'amount_inr must be a number' })
  .finite('amount_inr must be finite')
  .positive('amount_inr must be greater than 0')
  .max(10_000_000, 'amount_inr exceeds maximum allowed value')
  .refine(
    (val) => Math.abs(val * 100 - Math.round(val * 100)) <= 1e-6,
    'amount_inr cannot have more than 2 decimal places'
  );

const categorySchema = z
  .string()
  .trim()
  .min(1, 'category is required')
  .max(60, 'category must be at most 60 characters')
  .transform((val) => val.toLowerCase());

const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, 'Date must be a valid YYYY-MM-DD calendar date');

export const uuidParamSchema = z.object({
  id: z.string().uuid('id must be a valid UUID'),
});

export const createExpenseSchema = z.object({
  amount_inr: amountInrSchema,
  category: categorySchema,
  description: z.string().trim().max(255).nullable().optional(),
  merchant: z.string().trim().max(120).nullable().optional(),
  transaction_date: isoDateSchema,
});

export const updateExpenseSchema = z
  .object({
    amount_inr: amountInrSchema.optional(),
    category: categorySchema.optional(),
    description: z.string().trim().max(255).nullable().optional(),
    merchant: z.string().trim().max(120).nullable().optional(),
    transaction_date: isoDateSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listExpensesQuerySchema = z
  .object({
    category: categorySchema.optional(),
    start_date: isoDateSchema.optional(),
    end_date: isoDateSchema.optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .refine(
    (q) => !q.start_date || !q.end_date || q.start_date <= q.end_date,
    { message: 'start_date must be on or before end_date', path: ['start_date'] }
  );

export const budgetPeriodSchema = z.enum(['weekly', 'monthly']);

export const createBudgetSchema = z.object({
  category: categorySchema,
  amount_inr: amountInrSchema,
  period: budgetPeriodSchema,
});

export const updateBudgetSchema = z
  .object({
    category: categorySchema.optional(),
    amount_inr: amountInrSchema.optional(),
    period: budgetPeriodSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export const listBudgetsQuerySchema = z.object({
  category: categorySchema.optional(),
  period: budgetPeriodSchema.optional(),
});

export const detectionConfigOverrideSchema = z.object({
  frequentSmallPurchases: z
    .object({
      maxSingleAmountPaise: z.number().int().positive().optional(),
      minOccurrences: z.number().int().min(2).optional(),
      minCombinedAmountPaise: z.number().int().positive().optional(),
      windowDays: z.number().int().min(1).max(90).optional(),
    })
    .optional(),
  categoryOverspending: z
    .object({
      minExcessPercentage: z.number().min(0).max(500).optional(),
    })
    .optional(),
  unusualSpendingIncrease: z
    .object({
      periodDays: z.number().int().min(1).max(90).optional(),
      minIncreaseRatio: z.number().min(1.05).max(20).optional(),
      minIncreaseAmountPaise: z.number().int().positive().optional(),
      minBaselineAmountPaise: z.number().int().min(0).optional(),
      minBaselineTransactions: z.number().int().min(1).optional(),
    })
    .optional(),
  repeatedSpendingPatterns: z
    .object({
      windowDays: z.number().int().min(1).max(90).optional(),
      minOccurrences: z.number().int().min(2).optional(),
    })
    .optional(),
});

export const leakAnalysisQuerySchema = z.object({
  reference_date: isoDateSchema.optional(),
  window_days: z.coerce.number().int().min(1).max(90).optional(),
});

export const leakAnalysisBodySchema = z.object({
  reference_date: isoDateSchema.optional(),
  config: detectionConfigOverrideSchema.optional(),
});

export const parseReceiptBodySchema = z
  .object({
    image_data_url: z.string().min(1).max(7_500_000).optional(),
    ocr_text: z.string().min(1).max(50_000).optional(),
  })
  .refine((data) => Boolean(data.image_data_url || data.ocr_text), {
    message: 'Either image_data_url or ocr_text is required',
  });
