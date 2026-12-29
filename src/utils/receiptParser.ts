import { isValidIsoDate } from './dates.js';

export interface ParsedReceiptData {
  amount_inr: number | null;
  transaction_date: string | null;
  merchant: string | null;
  payment_app: string | null;
  mode: 'UPI' | 'Card' | null;
  suggested_category: string | null;
  raw_text: string;
  source: 'ocr' | 'gemini';
}

const MONTHS: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

const CATEGORY_KEYWORDS: Array<{ category: string; pattern: RegExp }> = [
  { category: 'meals', pattern: /\b(swiggy|zomato|canteen|mess|dhaba|biryani|thali|restaurant|kitchen|pizza|burger|dominos|kfc|mcdonald)\b/i },
  { category: 'drinks', pattern: /\b(chai|coffee|tea|cafe|starbucks|chaayos|beverage|juice|shake|lassi|cold drink)\b/i },
  { category: 'snacks', pattern: /\b(snack|chips|bakery|sweets|namkeen|chocolate|biscuit|samosa|momos|pastry|ice cream)\b/i },
  { category: 'travel', pattern: /\b(uber|ola|rapido|metro|irctc|auto|cab|rickshaw|bus|petrol|fuel|rail|redbus)\b/i },
  { category: 'study', pattern: /\b(xerox|print|stationery|book|notebook|pen|udemy|coursera|library|exam|tuition)\b/i },
  { category: 'subs', pattern: /\b(jio|airtel|vi\b|vodafone|netflix|spotify|prime|youtube|hotstar|recharge|broadband|wifi)\b/i },
  { category: 'fun', pattern: /\b(bookmyshow|pvr|inox|cinema|movie|game|gaming|steam|bowling|concert|ticket)\b/i },
  { category: 'shopping', pattern: /\b(amazon|flipkart|myntra|ajio|meesho|zudio|trends|westside|max|clothing|mall|store|mart|decathlon)\b/i },
  { category: 'essentials', pattern: /\b(pharmacy|medical|chemist|apollo|medplus|laundry|grocer|blinkit|zepto|instamart|dmart|supermarket)\b/i },
];

function parseAmountString(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const val = Number(cleaned);
  if (!Number.isFinite(val) || val <= 0 || val > 500_000) return null;
  return Math.round(val * 100) / 100;
}

export function extractAmountInr(rawText: string): number | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const candidates: Array<{ amount: number; score: number }> = [];
  const ignoreLineRe = /\b(utr|upi\s*ref|ref\s*(?:no|id)|transaction\s*id|txn\s*id|order\s*id|a\/c|account|balance|avl\s*bal|debited\s*from|credited\s*to)\b/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (ignoreLineRe.test(line)) continue;

    // 1. Explicit currency symbol (including common Tesseract misreads of ₹ like ¥, €, £)
    const currencyMatches = line.matchAll(
      /(?:[₹¥€£]|Rs\.?|INR|Re\.?)\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{1,6}(?:\.[0-9]{1,2})?)/gi
    );
    for (const m of currencyMatches) {
      const val = parseAmountString(m[1]);
      if (val !== null) {
        let score = 6;
        if (/\b(paid|completed|successful|success|total|amount|sent|payment)\b/i.test(line)) {
          score += 4;
        }
        if (i < 8) score += 1;
        candidates.push({ amount: val, score });
      }
    }

    // 2. Keyword-labeled amounts (even if OCR dropped the ₹ glyph or turned it into a symbol)
    const keywordMatches = line.matchAll(
      /\b(?:paid|you\s+paid|amount|total|debited|sent|payment(?:\s+of)?)\s*[:\-]?\s*(?:[₹¥€£?FRZ]|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{1,6}(?:\.[0-9]{1,2})?)\b/gi
    );
    for (const m of keywordMatches) {
      const val = parseAmountString(m[1]);
      if (val !== null) {
        candidates.push({ amount: val, score: 5 });
      }
    }

    // 3. Standalone prominent numeric line (e.g., "₹ 500 ✓", "? 250", "F 120.00", "200")
    const standalone = line.match(
      /^(?:[₹¥€£?FRZT=%]\s*)?([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{1,5}(?:\.[0-9]{1,2})?)(?:\s*[✓✔>»|]*)?$/
    );
    if (standalone) {
      const val = parseAmountString(standalone[1]);
      const looksLikeYear =
        val !== null &&
        Number.isInteger(val) &&
        val >= 2020 &&
        val <= 2035 &&
        !standalone[1].includes(',') &&
        !standalone[1].includes('.');
      if (val !== null && !looksLikeYear) {
        const prevLine = lines[i - 1] || '';
        const nextLine = lines[i + 1] || '';
        const hasContext = /\b(paid|completed|successful|to|payment|debited|pay|gpay|phonepe|paytm)\b/i.test(
          `${prevLine} ${nextLine}`
        );
        candidates.push({ amount: val, score: hasContext ? 5 : 2 });
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || b.amount - a.amount);
  return candidates[0].amount;
}

export function extractTransactionDate(rawText: string): string | null {
  // 1. YYYY-MM-DD
  const isoMatch = rawText.match(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const candidate = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    if (isValidIsoDate(candidate)) return candidate;
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = rawText.match(
    /\b(0?[1-9]|[12]\d|3[01])[\/\-](0?[1-9]|1[0-2])[\/\-](20\d{2})\b/
  );
  if (dmyMatch) {
    const candidate = `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
    if (isValidIsoDate(candidate)) return candidate;
  }

  // 3. DD Mon YYYY (e.g., 29 Dec 2026, 29 Dec, 2026)
  const dMonY = rawText.match(
    /\b(0?[1-9]|[12]\d|3[01])\s+([A-Za-z]{3,9}),?\s+(20\d{2})\b/
  );
  if (dMonY) {
    const month = MONTHS[dMonY[2].toLowerCase()];
    if (month) {
      const candidate = `${dMonY[3]}-${month}-${dMonY[1].padStart(2, '0')}`;
      if (isValidIsoDate(candidate)) return candidate;
    }
  }

  // 4. Mon DD, YYYY (e.g., Dec 29, 2026)
  const monDY = rawText.match(
    /\b([A-Za-z]{3,9})\s+(0?[1-9]|[12]\d|3[01]),?\s+(20\d{2})\b/
  );
  if (monDY) {
    const month = MONTHS[monDY[1].toLowerCase()];
    if (month) {
      const candidate = `${monDY[3]}-${month}-${monDY[2].padStart(2, '0')}`;
      if (isValidIsoDate(candidate)) return candidate;
    }
  }

  return null;
}

export function extractPaymentAppAndMode(rawText: string): {
  payment_app: string | null;
  mode: 'UPI' | 'Card' | null;
} {
  if (/\b(google\s*pay|gpay)\b/i.test(rawText)) {
    return { payment_app: 'GPay', mode: 'UPI' };
  }
  if (/\bphonepe\b/i.test(rawText)) {
    return { payment_app: 'PhonePe', mode: 'UPI' };
  }
  if (/\bpaytm\b/i.test(rawText)) {
    return { payment_app: 'Paytm', mode: 'UPI' };
  }
  if (/\bamazon\s*pay\b/i.test(rawText)) {
    return { payment_app: 'Amazon Pay', mode: 'UPI' };
  }
  if (/\bcred\b/i.test(rawText)) {
    return { payment_app: 'CRED', mode: 'UPI' };
  }
  if (/\bbhim\b/i.test(rawText)) {
    return { payment_app: 'BHIM', mode: 'UPI' };
  }
  if (/\b(credit\s*card|debit\s*card|visa|mastercard|rupay)\b/i.test(rawText)) {
    return { payment_app: 'Card', mode: 'Card' };
  }
  if (/\bupi\b|@[a-z]{2,}/i.test(rawText)) {
    return { payment_app: 'UPI', mode: 'UPI' };
  }
  return { payment_app: null, mode: null };
}

export function extractMerchant(rawText: string): string | null {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Match "Paid to X", "Sent to X", "To: X", "Merchant: X"
    const m = line.match(
      /^(?:paid\s+to|sent\s+to|to|merchant|payee)\s*[:\-]?\s+([A-Za-z0-9&.'\-\s]{2,50})$/i
    );
    if (m) {
      const cleaned = m[1].replace(/\s{2,}/g, ' ').trim();
      if (cleaned && !/^(completed|successful|upi|bank)$/i.test(cleaned)) {
        return cleaned.slice(0, 60);
      }
    }

    // Match standalone "Paid to" / "To" followed by merchant on next line
    if (/^(?:paid\s+to|sent\s+to|to)$/i.test(line) && lines[i + 1]) {
      const next = lines[i + 1].replace(/\s{2,}/g, ' ').trim();
      if (next.length >= 2 && !/^\d+$/.test(next) && !next.includes('@')) {
        return next.slice(0, 60);
      }
    }
  }

  return null;
}

export function suggestCategoryFromText(
  merchant: string | null,
  rawText: string
): string | null {
  const combined = `${merchant ?? ''} ${rawText}`;
  for (const rule of CATEGORY_KEYWORDS) {
    if (rule.pattern.test(combined)) {
      return rule.category;
    }
  }
  return null;
}

export function parsePaymentReceiptText(
  rawText: string,
  source: 'ocr' | 'gemini' = 'ocr'
): ParsedReceiptData {
  const normalizedText = rawText.trim();
  const amount_inr = extractAmountInr(normalizedText);
  const transaction_date = extractTransactionDate(normalizedText);
  const { payment_app, mode } = extractPaymentAppAndMode(normalizedText);
  const merchant = extractMerchant(normalizedText);
  const suggested_category = suggestCategoryFromText(merchant, normalizedText);

  return {
    amount_inr,
    transaction_date,
    merchant,
    payment_app,
    mode,
    suggested_category,
    raw_text: normalizedText,
    source,
  };
}
