import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExpenseDto, ExpenseRecord } from '../types/domain.js';
import { inrToPaise, paiseToInr } from '../utils/currency.js';
import { NotFoundError } from '../utils/errors.js';

export interface CreateExpenseInput {
  amount_inr: number;
  category: string;
  description?: string | null;
  merchant?: string | null;
  transaction_date: string;
}

export interface UpdateExpenseInput {
  amount_inr?: number;
  category?: string;
  description?: string | null;
  merchant?: string | null;
  transaction_date?: string;
}

export interface ListExpensesFilter {
  category?: string;
  start_date?: string;
  end_date?: string;
  limit: number;
  offset: number;
}

export function toExpenseDto(record: ExpenseRecord): ExpenseDto {
  return {
    id: record.id,
    user_id: record.user_id,
    amount_paise: Number(record.amount_paise),
    amount_inr: paiseToInr(Number(record.amount_paise)),
    currency: 'INR',
    category: record.category,
    description: record.description,
    merchant: record.merchant,
    transaction_date: record.transaction_date,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

export async function createExpense(
  supabase: SupabaseClient,
  userId: string,
  input: CreateExpenseInput
): Promise<ExpenseDto> {
  const payload = {
    user_id: userId,
    amount_paise: inrToPaise(input.amount_inr),
    category: input.category,
    description: input.description ?? null,
    merchant: input.merchant ?? null,
    transaction_date: input.transaction_date,
  };

  const { data, error } = await supabase
    .from('expenses')
    .insert(payload)
    .select('*')
    .single();

  if (error || !data) {
    throw error ?? new Error('Failed to create expense');
  }

  return toExpenseDto(data as ExpenseRecord);
}

export async function listExpenses(
  supabase: SupabaseClient,
  userId: string,
  filter: ListExpensesFilter
): Promise<{ expenses: ExpenseDto[]; count: number }> {
  let query = supabase
    .from('expenses')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (filter.category) {
    query = query.eq('category', filter.category);
  }
  if (filter.start_date) {
    query = query.gte('transaction_date', filter.start_date);
  }
  if (filter.end_date) {
    query = query.lte('transaction_date', filter.end_date);
  }

  query = query.range(filter.offset, filter.offset + filter.limit - 1);

  const { data, error, count } = await query;
  if (error) {
    throw error;
  }

  const rows = (data ?? []) as ExpenseRecord[];
  return {
    expenses: rows.map(toExpenseDto),
    count: count ?? rows.length,
  };
}

export async function getExpenseById(
  supabase: SupabaseClient,
  userId: string,
  expenseId: string
): Promise<ExpenseDto> {
  const { data, error } = await supabase
    .from('expenses')
    .select('*')
    .eq('id', expenseId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw new NotFoundError('Expense not found');
  }

  return toExpenseDto(data as ExpenseRecord);
}

export async function updateExpense(
  supabase: SupabaseClient,
  userId: string,
  expenseId: string,
  input: UpdateExpenseInput
): Promise<ExpenseDto> {
  const updates: Record<string, unknown> = {};

  if (input.amount_inr !== undefined) {
    updates.amount_paise = inrToPaise(input.amount_inr);
  }
  if (input.category !== undefined) {
    updates.category = input.category;
  }
  if (input.description !== undefined) {
    updates.description = input.description;
  }
  if (input.merchant !== undefined) {
    updates.merchant = input.merchant;
  }
  if (input.transaction_date !== undefined) {
    updates.transaction_date = input.transaction_date;
  }

  const { data, error } = await supabase
    .from('expenses')
    .update(updates)
    .eq('id', expenseId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw new NotFoundError('Expense not found');
  }

  return toExpenseDto(data as ExpenseRecord);
}

export async function deleteExpense(
  supabase: SupabaseClient,
  userId: string,
  expenseId: string
): Promise<{ id: string }> {
  const { data, error } = await supabase
    .from('expenses')
    .delete()
    .eq('id', expenseId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw new NotFoundError('Expense not found');
  }

  return { id: (data as { id: string }).id };
}
