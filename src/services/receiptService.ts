import os from 'node:os';
import { createWorker, PSM } from 'tesseract.js';
import { BadRequestError } from '../utils/errors.js';
import {
  type ParsedReceiptData,
  parsePaymentReceiptText,
} from '../utils/receiptParser.js';

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export type ReceiptTextExtractor = (imageBuffer: Buffer, mimeType: string) => Promise<string>;

async function defaultTesseractExtractor(imageBuffer: Buffer): Promise<string> {
  // Use OS temp directory (/tmp on Vercel) so traineddata caching works on read-only filesystems
  const worker = await createWorker('eng', 1, {
    cachePath: os.tmpdir(),
  });
  try {
    // SPARSE_TEXT (PSM 11) captures isolated large-font hero amounts on UPI screens
    // that Tesseract's default SINGLE_BLOCK (PSM 6) frequently skips.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    const sparse = await worker.recognize(imageBuffer);
    const sparseText = sparse.data.text || '';

    const quickParsed = parsePaymentReceiptText(sparseText, 'ocr');
    if (quickParsed.amount_inr !== null) {
      return sparseText;
    }

    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
    const auto = await worker.recognize(imageBuffer);
    return `${sparseText}\n${auto.data.text || ''}`.trim();
  } finally {
    await worker.terminate();
  }
}

export interface ReceiptParserDeps {
  extractTextFromImage?: ReceiptTextExtractor;
  geminiApiKey?: string;
}

export async function parseReceiptInput(
  input: { image_data_url?: string; ocr_text?: string },
  deps: ReceiptParserDeps = {}
): Promise<ParsedReceiptData> {
  if (input.ocr_text && input.ocr_text.trim().length > 0) {
    return parsePaymentReceiptText(input.ocr_text, 'ocr');
  }

  if (!input.image_data_url) {
    throw new BadRequestError('Provide either image_data_url or ocr_text');
  }

  const match = input.image_data_url.trim().match(DATA_URL_RE);
  if (!match) {
    throw new BadRequestError(
      'image_data_url must be a valid base64 PNG, JPEG, or WebP data URL'
    );
  }

  const mimeType = match[1].toLowerCase();
  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');

  if (buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
    throw new BadRequestError('Screenshot image must be between 1 byte and 5 MB');
  }

  // Optional Gemini Vision enhancement when GEMINI_API_KEY is configured
  if (deps.geminiApiKey) {
    try {
      const geminiResult = await tryGeminiVisionParse(
        base64Data,
        mimeType,
        deps.geminiApiKey
      );
      if (geminiResult) {
        return geminiResult;
      }
    } catch {
      // Fall back to deterministic local OCR gracefully
    }
  }

  const extractor = deps.extractTextFromImage ?? defaultTesseractExtractor;
  const rawText = await extractor(buffer, mimeType);
  return parsePaymentReceiptText(rawText, 'ocr');
}

async function tryGeminiVisionParse(
  base64Data: string,
  mimeType: string,
  apiKey: string
): Promise<ParsedReceiptData | null> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = [
    'Extract payment details from this Indian UPI/card payment screenshot.',
    'Return strictly valid JSON with keys:',
    'amount_inr (number or null), transaction_date (YYYY-MM-DD or null),',
    'merchant (string or null), payment_app (string or null, e.g. GPay, PhonePe, Paytm),',
    'mode ("UPI" or "Card" or null), raw_text (short transcription).',
    'Never guess values that are not clearly visible.',
  ].join(' ');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType, data: base64Data } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) return null;
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const jsonText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!jsonText) return null;

  const parsed = JSON.parse(jsonText) as Partial<ParsedReceiptData>;
  const fallback = parsePaymentReceiptText(parsed.raw_text || '', 'gemini');

  return {
    amount_inr:
      typeof parsed.amount_inr === 'number' && parsed.amount_inr > 0
        ? Math.round(parsed.amount_inr * 100) / 100
        : fallback.amount_inr,
    transaction_date:
      typeof parsed.transaction_date === 'string'
        ? parsed.transaction_date
        : fallback.transaction_date,
    merchant:
      typeof parsed.merchant === 'string' && parsed.merchant.trim()
        ? parsed.merchant.trim().slice(0, 60)
        : fallback.merchant,
    payment_app:
      typeof parsed.payment_app === 'string' && parsed.payment_app.trim()
        ? parsed.payment_app.trim()
        : fallback.payment_app,
    mode:
      parsed.mode === 'UPI' || parsed.mode === 'Card'
        ? parsed.mode
        : fallback.mode,
    suggested_category: fallback.suggested_category,
    raw_text: typeof parsed.raw_text === 'string' ? parsed.raw_text : '',
    source: 'gemini',
  };
}
