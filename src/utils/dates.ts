import type { BudgetPeriod } from '../types/domain.js';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Parses a validated YYYY-MM-DD string into a UTC midnight Date.
 */
export function parseIsoDateUtc(isoDate: string): Date {
  if (!isValidIsoDate(isoDate)) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a UTC Date back to YYYY-MM-DD.
 */
export function formatIsoDateUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds (or subtracts) whole days in UTC without DST drift.
 */
export function addDays(isoDate: string, deltaDays: number): string {
  const date = parseIsoDateUtc(isoDate);
  date.setUTCDate(date.getUTCDate() + deltaDays);
  return formatIsoDateUtc(date);
}

/**
 * Returns today's date in YYYY-MM-DD (UTC).
 */
export function todayIsoDate(): string {
  return formatIsoDateUtc(new Date());
}

/**
 * Returns an inclusive [start, end] window ending on referenceDate with length windowDays.
 * Example: referenceDate = 2026-12-29, windowDays = 7 -> 2026-12-23 .. 2026-12-29 (7 days).
 */
export function getRollingWindow(
  referenceDate: string,
  windowDays: number
): { start: string; end: string } {
  if (!Number.isInteger(windowDays) || windowDays < 1) {
    throw new Error('windowDays must be a positive integer');
  }
  return {
    start: addDays(referenceDate, -(windowDays - 1)),
    end: referenceDate,
  };
}

/**
 * Returns the immediately preceding non-overlapping window of the exact same length.
 */
export function getPreviousEquivalentWindow(
  currentStart: string,
  periodDays: number
): { start: string; end: string } {
  const end = addDays(currentStart, -1);
  const start = addDays(end, -(periodDays - 1));
  return { start, end };
}

/**
 * Returns calendar bounds for a budget period ('weekly' = Monday..Sunday, 'monthly' = 1st..last day).
 */
export function getBudgetPeriodBounds(
  referenceDate: string,
  period: BudgetPeriod
): { start: string; end: string } {
  const date = parseIsoDateUtc(referenceDate);

  if (period === 'weekly') {
    const dayOfWeek = date.getUTCDay(); // 0 (Sun) .. 6 (Sat)
    const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const start = addDays(referenceDate, offsetToMonday);
    const end = addDays(start, 6);
    return { start, end };
  }

  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const start = formatIsoDateUtc(new Date(Date.UTC(year, month, 1)));
  const end = formatIsoDateUtc(new Date(Date.UTC(year, month + 1, 0)));
  return { start, end };
}
