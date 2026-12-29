import { describe, expect, it } from 'vitest';
import { formatInr, inrToPaise, paiseToInr } from '../src/utils/currency.js';

describe('currency utilities (INR <-> paise)', () => {
  it('converts exact INR values to integer paise without floating-point drift', () => {
    expect(inrToPaise(40)).toBe(4000);
    expect(inrToPaise(60)).toBe(6000);
    expect(inrToPaise(35)).toBe(3500);
    expect(inrToPaise(50)).toBe(5000);
    expect(inrToPaise(45)).toBe(4500);
    expect(inrToPaise(19.99)).toBe(1999);
    expect(inrToPaise(0.01)).toBe(1);
  });

  it('converts paise back to INR and formats cleanly', () => {
    expect(paiseToInr(23000)).toBe(230);
    expect(paiseToInr(1999)).toBe(19.99);
    expect(formatInr(23000)).toBe('₹230.00');
  });

  it('rejects non-positive or >2 decimal place amounts', () => {
    expect(() => inrToPaise(0)).toThrow();
    expect(() => inrToPaise(-10)).toThrow();
    expect(() => inrToPaise(10.123)).toThrow();
    expect(() => inrToPaise(Number.NaN)).toThrow();
  });
});
