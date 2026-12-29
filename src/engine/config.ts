import type { DetectionConfig } from '../types/domain.js';

/**
 * Default detection thresholds with documented rationale.
 * All monetary thresholds are stored in integer paise (1 INR = 100 paise).
 */
export const DEFAULT_DETECTION_CONFIG: DetectionConfig = {
  frequentSmallPurchases: {
    // ₹100.00: Typical college student micro-transactions (coffee, tea, snacks, cold drinks).
    maxSingleAmountPaise: 10_000,
    // 3+ occurrences: Distinguishes a recurring habit from 1-2 incidental purchases.
    minOccurrences: 3,
    // ₹150.00: Ensures the combined total is meaningful before surfacing an alert.
    minCombinedAmountPaise: 15_000,
    // 7 days: Aligns with a weekly student allowance/spending cycle.
    windowDays: 7,
  },
  categoryOverspending: {
    // 0%: Alert as soon as actual category spending exceeds 100% of the student's budget.
    minExcessPercentage: 0,
  },
  unusualSpendingIncrease: {
    // 7 days: Compares two equivalent 7-day periods (current week vs previous week).
    periodDays: 7,
    // 1.5x (+50%): Filters out normal 20-30% week-to-week spending fluctuations.
    minIncreaseRatio: 1.5,
    // ₹200.00: Prevents noisy percentage alerts on very small rupee amounts.
    minIncreaseAmountPaise: 20_000,
    // ₹100.00: Minimum baseline spending required to avoid misleading percentage claims.
    minBaselineAmountPaise: 10_000,
    // 2 transactions: Ensures the comparison period has enough history to form a baseline.
    minBaselineTransactions: 2,
  },
  repeatedSpendingPatterns: {
    // 7 days: Weekly rolling window for repeated campus routines.
    windowDays: 7,
    // 3+ occurrences: Minimum frequency within a category or item label to qualify as repeated.
    minOccurrences: 3,
  },
};

export interface DetectionConfigOverrides {
  frequentSmallPurchases?: Partial<DetectionConfig['frequentSmallPurchases']>;
  categoryOverspending?: Partial<DetectionConfig['categoryOverspending']>;
  unusualSpendingIncrease?: Partial<DetectionConfig['unusualSpendingIncrease']>;
  repeatedSpendingPatterns?: Partial<DetectionConfig['repeatedSpendingPatterns']>;
}

/**
 * Merges optional caller overrides onto DEFAULT_DETECTION_CONFIG without mutating defaults.
 */
export function mergeDetectionConfig(
  overrides?: DetectionConfigOverrides
): DetectionConfig {
  return {
    frequentSmallPurchases: {
      ...DEFAULT_DETECTION_CONFIG.frequentSmallPurchases,
      ...overrides?.frequentSmallPurchases,
    },
    categoryOverspending: {
      ...DEFAULT_DETECTION_CONFIG.categoryOverspending,
      ...overrides?.categoryOverspending,
    },
    unusualSpendingIncrease: {
      ...DEFAULT_DETECTION_CONFIG.unusualSpendingIncrease,
      ...overrides?.unusualSpendingIncrease,
    },
    repeatedSpendingPatterns: {
      ...DEFAULT_DETECTION_CONFIG.repeatedSpendingPatterns,
      ...overrides?.repeatedSpendingPatterns,
    },
  };
}
