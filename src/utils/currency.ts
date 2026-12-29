/**
 * Precision-safe INR <-> integer paise helpers.
 * 1 INR = 100 paise.
 * All internal financial sums and comparisons use integer paise.
 */

export function inrToPaise(amountInr: number): number {
  if (!Number.isFinite(amountInr) || amountInr <= 0) {
    throw new Error('Amount in INR must be a positive finite number');
  }

  // Verify at most 2 decimal places without floating-point drift
  const scaled = amountInr * 100;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-6) {
    throw new Error('Amount in INR cannot have more than 2 decimal places');
  }

  if (!Number.isSafeInteger(rounded) || rounded <= 0) {
    throw new Error('Amount in paise must be a positive safe integer');
  }

  return rounded;
}

export function paiseToInr(amountPaise: number): number {
  if (!Number.isSafeInteger(amountPaise)) {
    throw new Error('Amount in paise must be a safe integer');
  }
  return Number((amountPaise / 100).toFixed(2));
}

export function formatInr(amountPaise: number): string {
  const inr = paiseToInr(amountPaise);
  return `₹${inr.toFixed(2)}`;
}
