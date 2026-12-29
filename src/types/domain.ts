export type BudgetPeriod = 'weekly' | 'monthly';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export interface ExpenseRecord {
  id: string;
  user_id: string;
  amount_paise: number;
  category: string;
  description: string | null;
  merchant: string | null;
  transaction_date: string; // YYYY-MM-DD
  created_at: string;
  updated_at: string;
}

export interface ExpenseDto {
  id: string;
  user_id: string;
  amount_paise: number;
  amount_inr: number;
  currency: 'INR';
  category: string;
  description: string | null;
  merchant: string | null;
  transaction_date: string;
  created_at: string;
  updated_at: string;
}

export interface BudgetRecord {
  id: string;
  user_id: string;
  category: string;
  amount_paise: number;
  period: BudgetPeriod;
  created_at: string;
  updated_at: string;
}

export interface BudgetDto {
  id: string;
  user_id: string;
  category: string;
  amount_paise: number;
  amount_inr: number;
  currency: 'INR';
  period: BudgetPeriod;
  created_at: string;
  updated_at: string;
}

export type DetectionType =
  | 'frequent_small_purchases'
  | 'category_overspending'
  | 'unusual_spending_increase'
  | 'repeated_spending_patterns';

export interface SupportingTransaction {
  id: string;
  amount_paise: number;
  amount_inr: number;
  category: string;
  description: string | null;
  merchant: string | null;
  transaction_date: string;
}

export interface LeakAlert {
  id: string;
  detection_type: DetectionType;
  category: string | null;
  period: {
    start: string;
    end: string;
    comparison_start?: string;
    comparison_end?: string;
  };
  total_amount_paise: number;
  total_amount_inr: number;
  currency: 'INR';
  transaction_count: number;
  supporting_transactions: SupportingTransaction[];
  rule_used: Record<string, string | number | boolean>;
  explanation: string;
}

export interface FrequentSmallPurchasesConfig {
  /** Maximum single transaction amount in paise to qualify as "small" (default: 10000 = ₹100.00) */
  maxSingleAmountPaise: number;
  /** Minimum number of small transactions in the window (default: 3) */
  minOccurrences: number;
  /** Minimum combined total in paise to trigger an alert (default: 15000 = ₹150.00) */
  minCombinedAmountPaise: number;
  /** Rolling lookback window in days inclusive of referenceDate (default: 7) */
  windowDays: number;
}

export interface CategoryOverspendingConfig {
  /** Minimum percentage over budget before alerting, 0 means any amount > 100% of budget (default: 0) */
  minExcessPercentage: number;
}

export interface UnusualSpendingIncreaseConfig {
  /** Length of each compared period in days (default: 7) */
  periodDays: number;
  /** Minimum ratio of current / previous spending, e.g. 1.5 = +50% (default: 1.5) */
  minIncreaseRatio: number;
  /** Minimum absolute increase in paise, e.g. 20000 = ₹200.00 (default: 20000) */
  minIncreaseAmountPaise: number;
  /** Minimum baseline spending in paise required to avoid noisy percentage claims (default: 10000 = ₹100.00) */
  minBaselineAmountPaise: number;
  /** Minimum number of transactions in the baseline period (default: 2) */
  minBaselineTransactions: number;
}

export interface RepeatedSpendingPatternsConfig {
  /** Rolling lookback window in days inclusive of referenceDate (default: 7) */
  windowDays: number;
  /** Minimum repeated purchases within the same category or item label (default: 3) */
  minOccurrences: number;
}

export interface DetectionConfig {
  frequentSmallPurchases: FrequentSmallPurchasesConfig;
  categoryOverspending: CategoryOverspendingConfig;
  unusualSpendingIncrease: UnusualSpendingIncreaseConfig;
  repeatedSpendingPatterns: RepeatedSpendingPatternsConfig;
}
