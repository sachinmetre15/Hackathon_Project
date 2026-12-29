import { createHash } from 'node:crypto';
import type {
  BudgetRecord,
  DetectionConfig,
  DetectionType,
  ExpenseRecord,
  LeakAlert,
  SupportingTransaction,
} from '../types/domain.js';
import { formatInr, paiseToInr } from '../utils/currency.js';
import {
  getBudgetPeriodBounds,
  getPreviousEquivalentWindow,
  getRollingWindow,
} from '../utils/dates.js';
import {
  type DetectionConfigOverrides,
  mergeDetectionConfig,
} from './config.js';

function createDeterministicAlertId(parts: string[]): string {
  const hash = createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .slice(0, 16);
  return `leak_${hash}`;
}

function toSupportingTransaction(e: ExpenseRecord): SupportingTransaction {
  const amountPaise = Number(e.amount_paise);
  return {
    id: e.id,
    amount_paise: amountPaise,
    amount_inr: paiseToInr(amountPaise),
    category: e.category,
    description: e.description,
    merchant: e.merchant,
    transaction_date: e.transaction_date,
  };
}

function sortTransactionsDeterministically(
  expenses: ExpenseRecord[]
): ExpenseRecord[] {
  return [...expenses].sort((a, b) => {
    if (a.transaction_date !== b.transaction_date) {
      return a.transaction_date < b.transaction_date ? 1 : -1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

function sumPaise(expenses: ExpenseRecord[]): number {
  return expenses.reduce((acc, item) => acc + Number(item.amount_paise), 0);
}

function inDateRange(
  transactionDate: string,
  start: string,
  end: string
): boolean {
  return transactionDate >= start && transactionDate <= end;
}

/**
 * 1. Frequent Small Purchases Detector
 * Identifies repeated low-value purchases within a configurable rolling window
 * and calculates their combined cost.
 */
export function detectFrequentSmallPurchases(
  expenses: ExpenseRecord[],
  referenceDate: string,
  config: DetectionConfig['frequentSmallPurchases']
): LeakAlert[] {
  const { start, end } = getRollingWindow(referenceDate, config.windowDays);

  const matching = sortTransactionsDeterministically(
    expenses.filter(
      (e) =>
        inDateRange(e.transaction_date, start, end) &&
        Number(e.amount_paise) <= config.maxSingleAmountPaise
    )
  );

  if (matching.length < config.minOccurrences) {
    return [];
  }

  const totalPaise = sumPaise(matching);
  if (totalPaise < config.minCombinedAmountPaise) {
    return [];
  }

  const categories = new Set(matching.map((e) => e.category.toLowerCase()));
  const singleCategory =
    categories.size === 1 ? Array.from(categories)[0] : null;

  return [
    {
      id: createDeterministicAlertId([
        'frequent_small_purchases',
        singleCategory ?? 'all',
        start,
        end,
      ]),
      detection_type: 'frequent_small_purchases',
      category: singleCategory,
      period: { start, end },
      total_amount_paise: totalPaise,
      total_amount_inr: paiseToInr(totalPaise),
      currency: 'INR',
      transaction_count: matching.length,
      supporting_transactions: matching.map(toSupportingTransaction),
      rule_used: {
        max_single_amount_inr: paiseToInr(config.maxSingleAmountPaise),
        min_occurrences: config.minOccurrences,
        min_combined_amount_inr: paiseToInr(config.minCombinedAmountPaise),
        window_days: config.windowDays,
      },
      explanation: `Recorded ${matching.length} purchases of ${formatInr(
        config.maxSingleAmountPaise
      )} or less between ${start} and ${end}, totaling ${formatInr(totalPaise)}.`,
    },
  ];
}

/**
 * 2. Category Overspending Detector
 * Compares actual category spending against the user's defined budget
 * for the same category and period ('weekly' or 'monthly').
 */
export function detectCategoryOverspending(
  expenses: ExpenseRecord[],
  budgets: BudgetRecord[],
  referenceDate: string,
  config: DetectionConfig['categoryOverspending']
): LeakAlert[] {
  const alerts: LeakAlert[] = [];

  for (const budget of budgets) {
    const budgetPaise = Number(budget.amount_paise);
    if (budgetPaise <= 0) continue;

    const { start, end } = getBudgetPeriodBounds(referenceDate, budget.period);
    const normalizedCategory = budget.category.trim().toLowerCase();

    const matching = sortTransactionsDeterministically(
      expenses.filter(
        (e) =>
          e.category.trim().toLowerCase() === normalizedCategory &&
          inDateRange(e.transaction_date, start, end)
      )
    );

    if (matching.length === 0) continue;

    const actualPaise = sumPaise(matching);
    if (actualPaise <= budgetPaise) continue;

    const excessPaise = actualPaise - budgetPaise;
    const excessPercentage = Number(
      ((excessPaise / budgetPaise) * 100).toFixed(2)
    );

    if (excessPercentage < config.minExcessPercentage) continue;

    alerts.push({
      id: createDeterministicAlertId([
        'category_overspending',
        normalizedCategory,
        budget.period,
        start,
        end,
      ]),
      detection_type: 'category_overspending',
      category: normalizedCategory,
      period: { start, end },
      total_amount_paise: actualPaise,
      total_amount_inr: paiseToInr(actualPaise),
      currency: 'INR',
      transaction_count: matching.length,
      supporting_transactions: matching.map(toSupportingTransaction),
      rule_used: {
        budget_period: budget.period,
        budget_amount_inr: paiseToInr(budgetPaise),
        actual_amount_inr: paiseToInr(actualPaise),
        excess_amount_inr: paiseToInr(excessPaise),
        excess_percentage: excessPercentage,
        min_excess_percentage: config.minExcessPercentage,
      },
      explanation: `Spending in "${normalizedCategory}" reached ${formatInr(
        actualPaise
      )} across ${matching.length} transaction(s) from ${start} to ${end}, which is ${formatInr(
        excessPaise
      )} (${excessPercentage}%) above your ${budget.period} budget of ${formatInr(
        budgetPaise
      )}.`,
    });
  }

  return alerts;
}

/**
 * 3. Unusual Spending Increase Detector
 * Compares equivalent time periods (current N days vs previous N days)
 * and handles insufficient baseline history gracefully.
 */
export function detectUnusualSpendingIncrease(
  expenses: ExpenseRecord[],
  referenceDate: string,
  config: DetectionConfig['unusualSpendingIncrease']
): LeakAlert[] {
  const currentWindow = getRollingWindow(referenceDate, config.periodDays);
  const previousWindow = getPreviousEquivalentWindow(
    currentWindow.start,
    config.periodDays
  );

  const currentAll = expenses.filter((e) =>
    inDateRange(e.transaction_date, currentWindow.start, currentWindow.end)
  );
  const previousAll = expenses.filter((e) =>
    inDateRange(e.transaction_date, previousWindow.start, previousWindow.end)
  );

  if (currentAll.length === 0 || previousAll.length === 0) {
    return [];
  }

  const alerts: LeakAlert[] = [];

  const evaluateScope = (
    scopeCategory: string | null,
    currTxns: ExpenseRecord[],
    prevTxns: ExpenseRecord[]
  ) => {
    // Insufficient history guard: avoid misleading percentage claims on tiny or empty baselines
    if (prevTxns.length < config.minBaselineTransactions) {
      return;
    }

    const prevTotalPaise = sumPaise(prevTxns);
    if (prevTotalPaise < config.minBaselineAmountPaise) {
      return;
    }

    const currTotalPaise = sumPaise(currTxns);
    const increasePaise = currTotalPaise - prevTotalPaise;
    if (increasePaise < config.minIncreaseAmountPaise) {
      return;
    }

    const ratio = currTotalPaise / prevTotalPaise;
    if (ratio < config.minIncreaseRatio) {
      return;
    }

    const increasePercentage = Number(
      (((currTotalPaise - prevTotalPaise) / prevTotalPaise) * 100).toFixed(2)
    );
    const sortedCurr = sortTransactionsDeterministically(currTxns);
    const scopeLabel = scopeCategory
      ? `category "${scopeCategory}"`
      : 'overall spending';

    alerts.push({
      id: createDeterministicAlertId([
        'unusual_spending_increase',
        scopeCategory ?? 'overall',
        currentWindow.start,
        currentWindow.end,
      ]),
      detection_type: 'unusual_spending_increase',
      category: scopeCategory,
      period: {
        start: currentWindow.start,
        end: currentWindow.end,
        comparison_start: previousWindow.start,
        comparison_end: previousWindow.end,
      },
      total_amount_paise: currTotalPaise,
      total_amount_inr: paiseToInr(currTotalPaise),
      currency: 'INR',
      transaction_count: sortedCurr.length,
      supporting_transactions: sortedCurr.map(toSupportingTransaction),
      rule_used: {
        period_days: config.periodDays,
        previous_amount_inr: paiseToInr(prevTotalPaise),
        current_amount_inr: paiseToInr(currTotalPaise),
        increase_amount_inr: paiseToInr(increasePaise),
        increase_percentage: increasePercentage,
        min_increase_ratio: config.minIncreaseRatio,
        min_increase_amount_inr: paiseToInr(config.minIncreaseAmountPaise),
        min_baseline_amount_inr: paiseToInr(config.minBaselineAmountPaise),
        min_baseline_transactions: config.minBaselineTransactions,
      },
      explanation: `${
        scopeLabel.charAt(0).toUpperCase() + scopeLabel.slice(1)
      } increased from ${formatInr(prevTotalPaise)} (${
        previousWindow.start
      } to ${previousWindow.end}) to ${formatInr(currTotalPaise)} (${
        currentWindow.start
      } to ${currentWindow.end}), an increase of ${formatInr(
        increasePaise
      )} (+${increasePercentage}%).`,
    });
  };

  // Evaluate overall spending
  evaluateScope(null, currentAll, previousAll);

  // Evaluate per-category spending
  const categories = new Set(
    currentAll.map((e) => e.category.trim().toLowerCase())
  );
  for (const category of Array.from(categories).sort()) {
    const currCat = currentAll.filter(
      (e) => e.category.trim().toLowerCase() === category
    );
    const prevCat = previousAll.filter(
      (e) => e.category.trim().toLowerCase() === category
    );
    evaluateScope(category, currCat, prevCat);
  }

  return alerts;
}

/**
 * 4. Repeated Spending Patterns Detector
 * Identifies frequent purchases within the same category or repeated item/merchant
 * inside a configurable rolling time window.
 */
export function detectRepeatedSpendingPatterns(
  expenses: ExpenseRecord[],
  referenceDate: string,
  config: DetectionConfig['repeatedSpendingPatterns']
): LeakAlert[] {
  const { start, end } = getRollingWindow(referenceDate, config.windowDays);
  const windowExpenses = expenses.filter((e) =>
    inDateRange(e.transaction_date, start, end)
  );

  if (windowExpenses.length < config.minOccurrences) {
    return [];
  }

  const alerts: LeakAlert[] = [];
  const emittedSignatures = new Set<string>();

  // Group by category
  const byCategory = new Map<string, ExpenseRecord[]>();
  for (const e of windowExpenses) {
    const cat = e.category.trim().toLowerCase();
    const list = byCategory.get(cat) ?? [];
    list.push(e);
    byCategory.set(cat, list);
  }

  for (const [category, group] of Array.from(byCategory.entries()).sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    if (group.length < config.minOccurrences) continue;

    const sorted = sortTransactionsDeterministically(group);
    const totalPaise = sumPaise(sorted);
    const signature = sorted.map((t) => t.id).join(',');
    emittedSignatures.add(signature);

    alerts.push({
      id: createDeterministicAlertId([
        'repeated_spending_patterns',
        'category',
        category,
        start,
        end,
      ]),
      detection_type: 'repeated_spending_patterns',
      category,
      period: { start, end },
      total_amount_paise: totalPaise,
      total_amount_inr: paiseToInr(totalPaise),
      currency: 'INR',
      transaction_count: sorted.length,
      supporting_transactions: sorted.map(toSupportingTransaction),
      rule_used: {
        pattern_scope: 'category',
        window_days: config.windowDays,
        min_occurrences: config.minOccurrences,
      },
      explanation: `Recorded ${sorted.length} purchases in category "${category}" between ${start} and ${end}, totaling ${formatInr(totalPaise)}.`,
    });
  }

  // Group by normalized merchant/description label when it adds distinct insight
  const byItemLabel = new Map<string, ExpenseRecord[]>();
  for (const e of windowExpenses) {
    const rawLabel = (e.merchant || e.description || '').trim().toLowerCase();
    if (!rawLabel) continue;
    const list = byItemLabel.get(rawLabel) ?? [];
    list.push(e);
    byItemLabel.set(rawLabel, list);
  }

  for (const [label, group] of Array.from(byItemLabel.entries()).sort(
    ([a], [b]) => a.localeCompare(b)
  )) {
    if (group.length < config.minOccurrences) continue;

    const sorted = sortTransactionsDeterministically(group);
    const signature = sorted.map((t) => t.id).join(',');
    if (emittedSignatures.has(signature)) continue;

    const totalPaise = sumPaise(sorted);
    const categories = new Set(sorted.map((e) => e.category.trim().toLowerCase()));
    const singleCategory =
      categories.size === 1 ? Array.from(categories)[0] : null;

    alerts.push({
      id: createDeterministicAlertId([
        'repeated_spending_patterns',
        'item',
        label,
        start,
        end,
      ]),
      detection_type: 'repeated_spending_patterns',
      category: singleCategory,
      period: { start, end },
      total_amount_paise: totalPaise,
      total_amount_inr: paiseToInr(totalPaise),
      currency: 'INR',
      transaction_count: sorted.length,
      supporting_transactions: sorted.map(toSupportingTransaction),
      rule_used: {
        pattern_scope: 'merchant_or_description',
        matched_label: label,
        window_days: config.windowDays,
        min_occurrences: config.minOccurrences,
      },
      explanation: `Recorded ${sorted.length} purchases matching "${label}" between ${start} and ${end}, totaling ${formatInr(totalPaise)}.`,
    });
  }

  return alerts;
}

export interface RunDetectionInput {
  expenses: ExpenseRecord[];
  budgets: BudgetRecord[];
  referenceDate: string;
  configOverrides?: DetectionConfigOverrides;
}

export interface DetectionResult {
  reference_date: string;
  config_used: DetectionConfig;
  summary: {
    total_alerts: number;
    by_type: Record<DetectionType, number>;
  };
  alerts: LeakAlert[];
}

/**
 * Runs all four deterministic Money Leak detectors against the provided records.
 */
export function runMoneyLeakDetection(
  input: RunDetectionInput
): DetectionResult {
  const config = mergeDetectionConfig(input.configOverrides);

  const alerts: LeakAlert[] = [
    ...detectFrequentSmallPurchases(
      input.expenses,
      input.referenceDate,
      config.frequentSmallPurchases
    ),
    ...detectCategoryOverspending(
      input.expenses,
      input.budgets,
      input.referenceDate,
      config.categoryOverspending
    ),
    ...detectUnusualSpendingIncrease(
      input.expenses,
      input.referenceDate,
      config.unusualSpendingIncrease
    ),
    ...detectRepeatedSpendingPatterns(
      input.expenses,
      input.referenceDate,
      config.repeatedSpendingPatterns
    ),
  ];

  const byType: Record<DetectionType, number> = {
    frequent_small_purchases: 0,
    category_overspending: 0,
    unusual_spending_increase: 0,
    repeated_spending_patterns: 0,
  };

  for (const alert of alerts) {
    byType[alert.detection_type] += 1;
  }

  return {
    reference_date: input.referenceDate,
    config_used: config,
    summary: {
      total_alerts: alerts.length,
      by_type: byType,
    },
    alerts,
  };
}
