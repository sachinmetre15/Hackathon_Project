import type { SupabaseClient } from '@supabase/supabase-js';
import type { BudgetDto, BudgetPeriod, BudgetRecord } from '../types/domain.js';
import { inrToPaise, paiseToInr } from '../utils/currency.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export interface CreateBudgetInput {
  category: string;
  amount_inr: number;
  period: BudgetPeriod;
}

export interface UpdateBudgetInput {
  category?: string;
  amount_inr?: number;
  period?: BudgetPeriod;
}

export interface ListBudgetsFilter {
  category?: string;
  period?: BudgetPeriod;
}

export function toBudgetDto(record: BudgetRecord): BudgetDto {
  return {
    id: record.id,
    user_id: record.user_id,
    category: record.category,
    amount_paise: Number(record.amount_paise),
    amount_inr: paiseToInr(Number(record.amount_paise)),
    currency: 'INR',
    period: record.period,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === '23505';
}

export async function createBudget(
  supabase: SupabaseClient,
  userId: string,
  input: CreateBudgetInput
): Promise<BudgetDto> {
  const payload = {
    user_id: userId,
    category: input.category,
    amount_paise: inrToPaise(input.amount_inr),
    period: input.period,
  };

  const { data, error } = await supabase
    .from('budgets')
    .insert(payload)
    .select('*')
    .single();

  if (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError(
        `A ${input.period} budget already exists for category "${input.category}"`
      );
    }
    throw error;
  }

  if (!data) {
    throw new Error('Failed to create budget');
  }

  return toBudgetDto(data as BudgetRecord);
}

export async function listBudgets(
  supabase: SupabaseClient,
  userId: string,
  filter: ListBudgetsFilter
): Promise<BudgetDto[]> {
  let query = supabase
    .from('budgets')
    .select('*')
    .eq('user_id', userId)
    .order('category', { ascending: true })
    .order('period', { ascending: true });

  if (filter.category) {
    query = query.eq('category', filter.category);
  }
  if (filter.period) {
    query = query.eq('period', filter.period);
  }

  const { data, error } = await query;
  if (error) {
    throw error;
  }

  return ((data ?? []) as BudgetRecord[]).map(toBudgetDto);
}

export async function getBudgetById(
  supabase: SupabaseClient,
  userId: string,
  budgetId: string
): Promise<BudgetDto> {
  const { data, error } = await supabase
    .from('budgets')
    .select('*')
    .eq('id', budgetId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw new NotFoundError('Budget not found');
  }

  return toBudgetDto(data as BudgetRecord);
}

export async function updateBudget(
  supabase: SupabaseClient,
  userId: string,
  budgetId: string,
  input: UpdateBudgetInput
): Promise<BudgetDto> {
  const updates: Record<string, unknown> = {};

  if (input.category !== undefined) {
    updates.category = input.category;
  }
  if (input.amount_inr !== undefined) {
    updates.amount_paise = inrToPaise(input.amount_inr);
  }
  if (input.period !== undefined) {
    updates.period = input.period;
  }

  const { data, error } = await supabase
    .from('budgets')
    .update(updates)
    .eq('id', budgetId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError(
        'A budget for this category and period already exists'
      );
    }
    throw error;
  }
  if (!data) {
    throw new NotFoundError('Budget not found');
  }

  return toBudgetDto(data as BudgetRecord);
}

export async function deleteBudget(
  supabase: SupabaseClient,
  userId: string,
  budgetId: string
): Promise<{ id: string }> {
  const { data, error } = await supabase
    .from('budgets')
    .delete()
    .eq('id', budgetId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw new NotFoundError('Budget not found');
  }

  return { id: (data as { id: string }).id };
}
