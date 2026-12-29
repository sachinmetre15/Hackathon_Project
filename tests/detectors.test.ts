import { describe, expect, it } from 'vitest';
import { DEFAULT_DETECTION_CONFIG } from '../src/engine/config.js';
import {
  detectCategoryOverspending,
  detectFrequentSmallPurchases,
  detectRepeatedSpendingPatterns,
  detectUnusualSpendingIncrease,
  runMoneyLeakDetection,
} from '../src/engine/detectors.js';
import type { BudgetRecord, ExpenseRecord } from '../src/types/domain.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function makeExpense(
  id: string,
  amountPaise: number,
  category: string,
  date: string,
  description: string | null = null,
  merchant: string | null = null
): ExpenseRecord {
  return {
    id,
    user_id: USER_ID,
    amount_paise: amountPaise,
    category,
    description,
    merchant,
    transaction_date: date,
    created_at: `${date}T10:00:00.000Z`,
    updated_at: `${date}T10:00:00.000Z`,
  };
}

function makeBudget(
  id: string,
  category: string,
  amountPaise: number,
  period: 'weekly' | 'monthly'
): BudgetRecord {
  return {
    id,
    user_id: USER_ID,
    category,
    amount_paise: amountPaise,
    period,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };
}

describe('Money Leak Detection Engine', () => {
  const referenceDate = '2026-12-29';

  // Exact example transactions from specification
  const exampleExpenses: ExpenseRecord[] = [
    makeExpense('tx-1', 4000, 'snacks_and_drinks', '2026-12-25', 'Coffee', 'Campus Cafe'),
    makeExpense('tx-2', 6000, 'snacks_and_drinks', '2026-12-26', 'Snacks', 'Hostel Canteen'),
    makeExpense('tx-3', 3500, 'snacks_and_drinks', '2026-12-27', 'Cold drink', 'Tuck Shop'),
    makeExpense('tx-4', 5000, 'snacks_and_drinks', '2026-12-28', 'Snacks', 'Hostel Canteen'),
    makeExpense('tx-5', 4500, 'snacks_and_drinks', '2026-12-29', 'Coffee', 'Campus Cafe'),
  ];

  describe('1. Frequent small purchases', () => {
    it('detects the exact example transactions and sums them to ₹230.00 (23000 paise)', () => {
      const alerts = detectFrequentSmallPurchases(
        exampleExpenses,
        referenceDate,
        DEFAULT_DETECTION_CONFIG.frequentSmallPurchases
      );

      expect(alerts).toHaveLength(1);
      const alert = alerts[0];
      expect(alert.detection_type).toBe('frequent_small_purchases');
      expect(alert.total_amount_paise).toBe(23000);
      expect(alert.total_amount_inr).toBe(230);
      expect(alert.currency).toBe('INR');
      expect(alert.transaction_count).toBe(5);
      expect(alert.supporting_transactions.map((t) => t.id)).toEqual([
        'tx-5',
        'tx-4',
        'tx-3',
        'tx-2',
        'tx-1',
      ]);
      expect(alert.explanation).not.toMatch(/wasteful|unnecessary/i);
    });

    it('does not flag isolated 1 or 2 small purchases', () => {
      const twoSmall = exampleExpenses.slice(0, 2);
      const alerts = detectFrequentSmallPurchases(
        twoSmall,
        referenceDate,
        DEFAULT_DETECTION_CONFIG.frequentSmallPurchases
      );
      expect(alerts).toHaveLength(0);
    });

    it('respects configurable thresholds', () => {
      const alerts = detectFrequentSmallPurchases(exampleExpenses, referenceDate, {
        maxSingleAmountPaise: 4000, // only ₹40 (tx-1) and ₹35 (tx-3) qualify -> count 2 < 3
        minOccurrences: 3,
        minCombinedAmountPaise: 5000,
        windowDays: 7,
      });
      expect(alerts).toHaveLength(0);
    });
  });

  describe('2. Category overspending', () => {
    it('detects overspending against a weekly budget with exact evidence', () => {
      // 2026-12-29 is Tuesday; weekly bounds are 2026-12-28 (Mon) .. 2027-01-03 (Sun)
      const budgets = [makeBudget('b-1', 'snacks_and_drinks', 8000, 'weekly')]; // ₹80 weekly budget
      const alerts = detectCategoryOverspending(
        exampleExpenses,
        budgets,
        referenceDate,
        DEFAULT_DETECTION_CONFIG.categoryOverspending
      );

      // Only tx-4 (₹50 on 2026-12-28) and tx-5 (₹45 on 2026-12-29) fall in this Mon-Sun week = ₹95
      expect(alerts).toHaveLength(1);
      const alert = alerts[0];
      expect(alert.detection_type).toBe('category_overspending');
      expect(alert.category).toBe('snacks_and_drinks');
      expect(alert.total_amount_paise).toBe(9500);
      expect(alert.total_amount_inr).toBe(95);
      expect(alert.transaction_count).toBe(2);
      expect(alert.rule_used.budget_amount_inr).toBe(80);
      expect(alert.rule_used.excess_amount_inr).toBe(15);
    });

    it('does not alert when spending is within budget', () => {
      const budgets = [makeBudget('b-2', 'snacks_and_drinks', 50000, 'monthly')];
      const alerts = detectCategoryOverspending(
        exampleExpenses,
        budgets,
        referenceDate,
        DEFAULT_DETECTION_CONFIG.categoryOverspending
      );
      expect(alerts).toHaveLength(0);
    });
  });

  describe('3. Unusual spending increase', () => {
    it('detects significant increase across equivalent 7-day periods', () => {
      const prevWeekExpenses: ExpenseRecord[] = [
        makeExpense('p-1', 10000, 'food', '2026-12-17', 'Lunch'),
        makeExpense('p-2', 10000, 'food', '2026-12-19', 'Dinner'),
      ]; // ₹200 total in 2026-12-16..2026-12-22

      const currWeekExpenses: ExpenseRecord[] = [
        makeExpense('c-1', 25000, 'food', '2026-12-25', 'Group dinner'),
        makeExpense('c-2', 20000, 'food', '2026-12-28', 'Mess extras'),
      ]; // ₹450 total in 2026-12-23..2026-12-29 (+125%, +₹250)

      const alerts = detectUnusualSpendingIncrease(
        [...prevWeekExpenses, ...currWeekExpenses],
        referenceDate,
        DEFAULT_DETECTION_CONFIG.unusualSpendingIncrease
      );

      expect(alerts.length).toBeGreaterThanOrEqual(1);
      const overall = alerts.find((a) => a.category === null);
      expect(overall).toBeDefined();
      expect(overall!.total_amount_paise).toBe(45000);
      expect(overall!.period.comparison_start).toBe('2026-12-16');
      expect(overall!.period.comparison_end).toBe('2026-12-22');
      expect(overall!.rule_used.previous_amount_inr).toBe(200);
      expect(overall!.rule_used.increase_amount_inr).toBe(250);
    });

    it('handles missing or insufficient baseline history gracefully without misleading alerts', () => {
      const alerts = detectUnusualSpendingIncrease(
        exampleExpenses, // no previous week history
        referenceDate,
        DEFAULT_DETECTION_CONFIG.unusualSpendingIncrease
      );
      expect(alerts).toHaveLength(0);
    });
  });

  describe('4. Repeated spending patterns', () => {
    it('identifies repeated purchases within a category in the rolling window', () => {
      const alerts = detectRepeatedSpendingPatterns(
        exampleExpenses,
        referenceDate,
        DEFAULT_DETECTION_CONFIG.repeatedSpendingPatterns
      );

      expect(alerts).toHaveLength(1);
      expect(alerts[0].detection_type).toBe('repeated_spending_patterns');
      expect(alerts[0].category).toBe('snacks_and_drinks');
      expect(alerts[0].total_amount_paise).toBe(23000);
      expect(alerts[0].transaction_count).toBe(5);
    });

    it('identifies repeated merchant/description patterns across different categories', () => {
      const crossCategoryExpenses: ExpenseRecord[] = [
        makeExpense('m-1', 4000, 'beverages', '2026-12-26', 'Iced Tea', 'Campus Cafe'),
        makeExpense('m-2', 6000, 'snacks', '2026-12-27', 'Sandwich', 'Campus Cafe'),
        makeExpense('m-3', 4500, 'breakfast', '2026-12-29', 'Poha', 'Campus Cafe'),
      ];

      const alerts = detectRepeatedSpendingPatterns(
        crossCategoryExpenses,
        referenceDate,
        DEFAULT_DETECTION_CONFIG.repeatedSpendingPatterns
      );

      expect(alerts).toHaveLength(1);
      expect(alerts[0].detection_type).toBe('repeated_spending_patterns');
      expect(alerts[0].rule_used.pattern_scope).toBe('merchant_or_description');
      expect(alerts[0].rule_used.matched_label).toBe('campus cafe');
      expect(alerts[0].total_amount_paise).toBe(14500);
      expect(alerts[0].transaction_count).toBe(3);
    });
  });

  describe('Full orchestrator', () => {
    it('returns empty alerts cleanly when user has no expenses or budgets', () => {
      const result = runMoneyLeakDetection({
        expenses: [],
        budgets: [],
        referenceDate,
      });
      expect(result.summary.total_alerts).toBe(0);
      expect(result.alerts).toEqual([]);
    });
  });
});
