import { describe, expect, it } from 'vitest';
import { parsePaymentReceiptText } from '../src/utils/receiptParser.js';

describe('payment receipt parser', () => {
  it('parses a Google Pay UPI screenshot text accurately', () => {
    const sample = `
      Google Pay
      Paid to Campus Cafe
      ₹245.50
      Completed
      29 Dec 2026, 2:15 PM
      UPI transaction ID: 634912345678
    `;

    const parsed = parsePaymentReceiptText(sample);
    expect(parsed.amount_inr).toBe(245.5);
    expect(parsed.merchant).toBe('Campus Cafe');
    expect(parsed.payment_app).toBe('GPay');
    expect(parsed.mode).toBe('UPI');
    expect(parsed.transaction_date).toBe('2026-12-29');
    expect(parsed.suggested_category).toBe('drinks');
  });

  it('parses a PhonePe screenshot even when currency symbol is Rs. and ignores UTR numbers', () => {
    const sample = `
      PhonePe
      Transaction Successful
      Paid to Zudio Fashion Store
      Rs. 1,499
      UTR: 432198765432
      28/12/2026
    `;

    const parsed = parsePaymentReceiptText(sample);
    expect(parsed.amount_inr).toBe(1499);
    expect(parsed.merchant).toBe('Zudio Fashion Store');
    expect(parsed.payment_app).toBe('PhonePe');
    expect(parsed.mode).toBe('UPI');
    expect(parsed.transaction_date).toBe('2026-12-28');
    expect(parsed.suggested_category).toBe('shopping');
  });

  it('handles OCR ₹ symbol misreads (¥, ?, F) and trailing checkmarks', () => {
    const sample = `
      Google Pay
      Paid to Rahul Kirana
      ¥ 350 ✓
      Completed
    `;

    const parsed = parsePaymentReceiptText(sample);
    expect(parsed.amount_inr).toBe(350);
    expect(parsed.merchant).toBe('Rahul Kirana');
    expect(parsed.payment_app).toBe('GPay');
  });

  it('handles blank or unreadable text gracefully without fabricating values', () => {
    const parsed = parsePaymentReceiptText('blurry image noise');
    expect(parsed.amount_inr).toBeNull();
    expect(parsed.transaction_date).toBeNull();
    expect(parsed.merchant).toBeNull();
  });
});
