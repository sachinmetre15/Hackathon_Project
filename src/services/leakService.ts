import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type DetectionConfigOverrides,
  mergeDetectionConfig,
} from '../engine/config.js';
import {
  type DetectionResult,
  runMoneyLeakDetection,
} from '../engine/detectors.js';
import type { BudgetRecord, ExpenseRecord } from '../types/domain.js';
import { addDays, getBudgetPeriodBounds } from '../utils/dates.js';

export async function analyzeUserMoneyLeaks(
  supabase: SupabaseClient,
  userId: string,
  referenceDate: string,
  configOverrides?: DetectionConfigOverrides
): Promise<DetectionResult> {
  const config = mergeDetectionConfig(configOverrides);

  // Determine the earliest date needed across all detectors & budget periods
  const rollingDaysNeeded = Math.max(
    config.frequentSmallPurchases.windowDays,
    config.unusualSpendingIncrease.periodDays * 2,
    config.repeatedSpendingPatterns.windowDays
  );
  const rollingEarliest = addDays(referenceDate, -(rollingDaysNeeded - 1));
  const weeklyBounds = getBudgetPeriodBounds(referenceDate, 'weekly');
  const monthlyBounds = getBudgetPeriodBounds(referenceDate, 'monthly');

  const earliestDate = [rollingEarliest, weeklyBounds.start, monthlyBounds.start]
    .sort()[0];
  const latestDate = [referenceDate, weeklyBounds.end, monthlyBounds.end]
    .sort()
    .at(-1)!;

  const [expensesRes, budgetsRes] = await Promise.all([
    supabase
      .from('expenses')
      .select('*')
      .eq('user_id', userId)
      .gte('transaction_date', earliestDate)
      .lte('transaction_date', latestDate)
      .order('transaction_date', { ascending: false }),
    supabase.from('budgets').select('*').eq('user_id', userId),
  ]);

  if (expensesRes.error) {
    throw expensesRes.error;
  }
  if (budgetsRes.error) {
    throw budgetsRes.error;
  }

  return runMoneyLeakDetection({
    expenses: (expensesRes.data ?? []) as ExpenseRecord[],
    budgets: (budgetsRes.data ?? []) as BudgetRecord[],
    referenceDate,
    configOverrides,
  });
}
