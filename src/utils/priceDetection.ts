import { CURRENCY_OPTIONS } from '../constants/currencies';

/**
 * Heuristics for picking prices out of OCR text from menus, price tags and
 * signboards, while skipping item numbers, quantities, sizes, times, dates,
 * phone numbers, percentages and similar numbers.
 *
 * Each number gets a score from the text around it. Strong "not a price"
 * signals reject it outright; otherwise it needs a score of at least
 * PRICE_SCORE_THRESHOLD to be shown as a price.
 */

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrToken {
  text: string;
  start: number;
  end: number;
  frame: Frame;
}

export interface OcrLine {
  text: string;
  confidence?: number;
  frame: Frame;
  tokens?: OcrToken[];
}

export interface LinePriceMatch {
  /** Range of the whole price, including any currency marker, in the line text. */
  start: number;
  end: number;
  /** Range of the digits only. */
  numberStart: number;
  numberEnd: number;
  value: number;
  raw: string;
  decimals: number;
  hasCurrencyMarker: boolean;
  isInteger: boolean;
  score: number;
}

export interface DetectedPrice {
  value: number;
  raw: string;
  frame: Frame;
  score: number;
  lineText: string;
}

export const PRICE_SCORE_THRESHOLD = 1.5;
const MIN_LINE_CONFIDENCE = 0.3;
const MAX_PRICE_VALUE = 100_000_000;

const SYMBOL_MARKERS = [
  '$', '€', '£', '¥', '￥', '＄', '₩', '₹', '₽', '₺', '₫', '₱', '฿', '₪', '₦',
  '₴', '₸', '₭', '₮', '₲', '₵', '₡', '₼', '₾', '₨', '৳', '﷼', '円', '元', '원',
];

// ISO codes that are also everyday words on signs ("TOP 10", "ALL 3").
const AMBIGUOUS_ISO_CODES = new Set([
  'ALL', 'TOP', 'CUP', 'PEN', 'MOP', 'GEL', 'SOS', 'BAM', 'MAD', 'CAD', 'TRY',
  'BOB', 'DOP', 'GIP', 'SHP', 'LAK', 'NIO', 'HUF',
]);
const ISO_CODES = new Set(
  CURRENCY_OPTIONS.map(({ code }) => code).filter(
    (code) => !AMBIGUOUS_ISO_CODES.has(code),
  ),
);
// Safe to accept these ambiguous ones when stuck to the number ("CAD12").
const ATTACHED_ONLY_ISO_CODES = new Set(['CAD', 'HUF', 'TRY', 'MAD']);

const WORD_MARKERS = new Set([
  'rm', 'rp', 'rs', 'rs.', 'kr', 'kr.', 'zł', 'zl', 'kč', 'kc', 'ft', 'lei',
  'chf', 'fr', 'fr.', 'sfr', 'dh', 'dhs', 'aed', 'sar', 'qr', 'tl', 'yen',
  'yuan', 'rmb', 'baht', 'won', 'dong', 'vnd', 'peso', 'pesos', 'euro',
  'euros', 'eur', 'usd', 'sgd', 'dollar', 'dollars', 'lek', 'din', 'den',
  'ksh', 'tsh', 'ush', 'fcfa', 'cfa', 'lkr', 'php', 'tk', 'mxn', 'ars',
]);

// Words right before a number that mean it is not a price.
const NEGATIVE_WORDS_BEFORE = new Set([
  'no', 'nr', 'num', 'number', 'item', 'items', 'art', 'ref', 'code', 'sku',
  'id', 'tel', 'ph', 'phone', 'call', 'fax', 'hp', 'mobile', 'whatsapp',
  'table', 'tbl', 'room', 'rm.', 'page', 'pg', 'step', 'level', 'lvl',
  'floor', 'fl', 'unit', 'blk', 'block', 'st', 'street', 'rd', 'road', 'ave',
  'apt', 'gate', 'platform', 'bus', 'route', 'line', 'exit', 'vol', 'part',
  'ch', 'ep', 'qty', 'quantity', 'serves', 'serving', 'servings', 'size',
  'buy', 'get', 'pack', 'of', 'age', 'ages', 'aged', 'since', 'est',
  'established', 'open', 'opens', 'closed', 'until', 'till', 'from', 'to',
  'top', 'x', '×', 'version', 'v', 'model', 'calories', 'cal', 'kcal',
  'spicy', 'year', 'years', 'day', 'days', 'week', 'weeks', 'min', 'max',
  'pax', 'person', 'persons', 'people', 'ext', 'zone',
  'terminal', 'counter', 'stall', 'booth', 'lot', 'seat', 'row', 'order',
]);

// Words right before a number that suggest it is a price.
const POSITIVE_WORDS_BEFORE = new Set([
  'price', 'prices', 'only', 'now', 'just', 'sale', 'special', 'each', 'ea',
  'cost', 'costs', 'fee', 'total', 'subtotal', 'per', 'rate', 'deal',
]);

// Units right after a number that mean it is a quantity or measurement.
const UNIT_WORDS_AFTER = new Set([
  'x', '×', 'pc', 'pcs', 'piece', 'pieces', 'pax', 'ppl', 'pers', 'person',
  'persons', 'people', 'kg', 'g', 'gr', 'gm', 'gram', 'grams', 'mg', 'lb',
  'lbs', 'oz', 'ml', 'cl', 'dl', 'l', 'lt', 'ltr', 'litre', 'liter', 'litres',
  'liters', 'cm', 'mm', 'm', 'km', 'in', 'inch', 'inches', 'ft', 'min', 'mins',
  'minute', 'minutes', 'hr', 'hrs', 'hour', 'hours', 'h', 'sec', 's', 'cal',
  'kcal', 'kj', 'st', 'nd', 'rd', 'th', 'yr', 'yrs', 'year', 'years', 'day',
  'days', 'am', 'pm', 'ct', 'cup', 'cups', 'slice', 'slices', 'tbsp', 'tsp',
  'serving', 'servings', 'seats', 'floor', 'for', 'oz.', 'pcs.', 'pc.', 'mb',
  'gb', 'tb', 'mp', 'w', 'kw', 'v', 'mah', 'hz', 'ghz', 'fps', 'p', 'd',
  'nos', 'units', 'unit', 'pack', 'packs', 'bottles', 'bottle', 'cans', 'can',
  'sticks', 'stick', 'skewers', 'skewer', 'wings', 'ea.', 'times', 'stars',
  'star', 'people', 'guests', 'off',
]);

const LETTER_PATTERN = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
const ASCII_LETTER = /[A-Za-z]/;

interface ParsedNumber {
  value: number;
  decimals: number;
}

/**
 * Parses "1,234.56", "1.234,56", "12,50", "1'200", "12.5" and similar.
 * Returns null for things that are not a single well-formed number, like
 * dates ("12.05.2024") or version numbers ("1.2.3").
 */
export function parseLocalizedNumber(run: string): ParsedNumber | null {
  if (!/^\d[\d.,']*\d$|^\d$/.test(run)) {
    return null;
  }

  const separators = run.match(/[.,']/g) ?? [];
  if (separators.length === 0) {
    return { value: Number(run), decimals: 0 };
  }

  const lastSepIndex = Math.max(
    run.lastIndexOf('.'),
    run.lastIndexOf(','),
    run.lastIndexOf("'"),
  );
  const lastSep = run[lastSepIndex];
  const fraction = run.slice(lastSepIndex + 1);
  const head = run.slice(0, lastSepIndex);

  const isDecimal =
    lastSep !== "'" &&
    fraction.length <= 2 &&
    !head.includes(lastSep);

  const integerPart = isDecimal ? head : run;
  const groups = integerPart.split(/[.,']/);
  if (groups.length > 1) {
    const groupSeparators = integerPart.match(/[.,']/g) ?? [];
    const sameSeparator = groupSeparators.every((sep) => sep === groupSeparators[0]);
    if (
      !sameSeparator ||
      (isDecimal && groupSeparators[0] === lastSep) ||
      groups[0].length === 0 ||
      groups[0].length > 3 ||
      groups.slice(1).some((group) => group.length !== 3)
    ) {
      return null;
    }
  }

  const integerDigits = groups.join('');
  const value = Number(isDecimal ? `${integerDigits}.${fraction}` : integerDigits);
  if (!Number.isFinite(value)) {
    return null;
  }

  return { value, decimals: isDecimal ? fraction.length : 0 };
}

function isSymbolMarker(chunk: string): boolean {
  return SYMBOL_MARKERS.some((symbol) => chunk.endsWith(symbol) || chunk.startsWith(symbol));
}

function isWordMarker(chunk: string, attached: boolean): boolean {
  if (!chunk) {
    return false;
  }
  if (isSymbolMarker(chunk)) {
    return true;
  }
  const bare = chunk.replace(/[.:]+$/, '');
  if (ISO_CODES.has(bare) || (attached && ATTACHED_ONLY_ISO_CODES.has(bare))) {
    return true;
  }
  // "R45" (rand) only when stuck to the number.
  if (attached && bare === 'R') {
    return true;
  }
  const lower = chunk.toLowerCase();
  return WORD_MARKERS.has(lower) || WORD_MARKERS.has(bare.toLowerCase());
}

interface MarkerResult {
  found: boolean;
  /** Characters covered by the marker and the space between, from the number edge. */
  length: number;
}

function findMarkerBefore(before: string): MarkerResult {
  const trimmed = before.replace(/\s$/, '');
  const gap = before.length - trimmed.length;
  const match = trimmed.match(/([^\s\d]+)$/);
  if (!match) {
    return { found: false, length: 0 };
  }
  // Drop leading punctuation such as "(" or ":" in "(RM" / "Price:$".
  const chunk = match[1].replace(/^[([{:@=~*-]+/, '');
  if (isWordMarker(chunk, gap === 0)) {
    return { found: true, length: gap + chunk.length };
  }
  return { found: false, length: 0 };
}

function findMarkerAfter(after: string): MarkerResult {
  const gap = after.length - after.replace(/^\s/, '').length;
  const rest = after.slice(gap);
  const match = rest.match(/^([^\s\d]+)/);
  if (!match) {
    return { found: false, length: 0 };
  }
  const raw = match[1];
  const chunk = raw.replace(/[)\]}.,;:!*]+$/, '');
  for (const candidate of [raw, chunk]) {
    if (candidate && isWordMarker(candidate, gap === 0)) {
      return { found: true, length: gap + candidate.length };
    }
  }
  return { found: false, length: 0 };
}

function previousWord(before: string): string | null {
  const match = before.match(/([A-Za-z]+\.?|[#№×x@])[\s:.#-]*$/);
  return match ? match[1].toLowerCase() : null;
}

function nextWord(after: string): string | null {
  const match = after.match(/^\s?([A-Za-z%°×]+\.?)/);
  return match ? match[1].toLowerCase() : null;
}

/** Finds the numbers in one OCR line that look like prices. */
export function findPricesInLine(text: string): LinePriceMatch[] {
  const results: LinePriceMatch[] = [];
  const numberRun = /\d[\d.,']*/g;
  const allRuns = Array.from(text.matchAll(numberRun));
  const lineHasLetters = LETTER_PATTERN.test(text.replace(/\d/g, ''));

  for (const runMatch of allRuns) {
    const runStart = runMatch.index ?? 0;
    const run = runMatch[0].replace(/[.,']+$/, '');
    const numberStart = runStart;
    const numberEnd = runStart + run.length;

    const parsed = parseLocalizedNumber(run);
    if (!parsed || parsed.value <= 0 || parsed.value >= MAX_PRICE_VALUE) {
      continue;
    }

    const before = text.slice(0, numberStart);
    const after = text.slice(numberEnd);
    const charBefore = before.slice(-1);
    const charAfter = after.slice(0, 1);
    const secondCharAfter = after.slice(1, 2);

    // --- Hard rejects -----------------------------------------------------
    // Times (12:30), dates/fractions (12/05, 1/2), ranges and phone numbers (555-1234).
    if (charBefore === ':' || charAfter === ':') continue;
    if (charAfter === '/' && /\d/.test(secondCharAfter)) continue;
    if (charBefore === '/' && /\d/.test(before.slice(-2, -1))) continue;
    if (charAfter === '-' && /\d/.test(secondCharAfter)) continue;
    if (charBefore === '-' && /\d/.test(before.slice(-2, -1))) continue;
    // Percentages and degrees.
    if (/^\s?[%°]/.test(after)) continue;
    // Item numbering such as "#12" or "No.12".
    if (/[#№]\s*$/.test(before)) continue;
    // Long digit strings are phone numbers, barcodes or IDs.
    if (parsed.decimals === 0 && run.replace(/\D/g, '').length > 7 && !/[.,']/.test(run)) continue;
    // Digit groups split by spaces are phone numbers or IDs: "6123 4567".
    if (
      parsed.decimals === 0 &&
      run.length >= 3 &&
      (/\d{3,}\s$/.test(before) || /^\s\d{3,}/.test(after))
    ) continue;
    // Codes with leading zeros: "007", "01".
    if (/^0\d/.test(run)) continue;

    const markerBefore = findMarkerBefore(before);
    const markerAfter = findMarkerAfter(after);
    const hasCurrencyMarker = markerBefore.found || markerAfter.found;

    // Letters stuck to the number that are not a currency ("A12", "12B", "4G").
    const thousandsSuffix =
      parsed.decimals === 0 && /^\s?[kK](?![A-Za-z])/.test(after) && !markerAfter.found;
    if (!markerBefore.found && ASCII_LETTER.test(charBefore)) continue;
    // Glued letters after the number are units ("12x", "500g") or codes ("12B").
    if (!markerAfter.found && !thousandsSuffix && ASCII_LETTER.test(charAfter)) continue;

    // Quantities and measurements: "2 pcs", "500 g", "2x", "3 for".
    const wordAfter = nextWord(after);
    if (!markerAfter.found && !thousandsSuffix && wordAfter) {
      const bareWordAfter = wordAfter.replace(/\.$/, '');
      if (UNIT_WORDS_AFTER.has(wordAfter) || UNIT_WORDS_AFTER.has(bareWordAfter)) {
        continue;
      }
    }
    // "x2", "× 3", "Qty 2", "Table 12", "Buy 1".
    const wordBefore = previousWord(before);
    if (!hasCurrencyMarker && wordBefore && NEGATIVE_WORDS_BEFORE.has(wordBefore)) {
      continue;
    }

    const isInteger = parsed.decimals === 0;
    const atLineStart = before.trim() === '';
    // "12.-", "12,-" (Europe) and "100/-" (South Asia) mark prices.
    const trailingDash = /^[.,/]-/.test(after);

    const start = numberStart - markerBefore.length;
    let end = numberEnd + markerAfter.length;
    if (thousandsSuffix) {
      end = numberEnd + (after.match(/^\s?[kK]/)?.[0].length ?? 0);
    }
    if (trailingDash) {
      const dash = text.slice(end).match(/^[.,/]-/);
      if (dash) end += dash[0].length;
    }
    // Only filler such as "++" (plus tax), "*" or ")" left after the price.
    const atLineEnd = /^[\s.+*)\]…·_-]*$/.test(text.slice(end));

    // Item numbering at the start of a line: "12. Fried rice", "3) Soup", "7 Noodles 8.50".
    if (atLineStart && isInteger && !hasCurrencyMarker && !thousandsSuffix) {
      if (/^\s*[.)\]:]/.test(after) || LETTER_PATTERN.test(after)) {
        continue;
      }
    }
    // Years on signs: "Since 1998", "2024 menu".
    if (isInteger && !hasCurrencyMarker && parsed.value >= 1900 && parsed.value <= 2099 && run.length === 4) {
      continue;
    }

    // --- Scoring ----------------------------------------------------------
    let score = 0;
    if (hasCurrencyMarker) score += 3;
    if (parsed.decimals === 2) score += 2;
    else if (parsed.decimals === 1) score += 0.75;
    if (trailingDash) score += 2;
    if (thousandsSuffix) score += 1.5;
    if (wordBefore && POSITIVE_WORDS_BEFORE.has(wordBefore)) score += 1.5;
    if (/@\s*$/.test(before)) score += 1.5;
    if (atLineEnd && lineHasLetters && LETTER_PATTERN.test(before)) score += 1.5;
    if (atLineStart && atLineEnd) score += 1;
    // Several bare integers on one line with no other clue (e.g. "2 4 6") are rarely prices.
    if (isInteger && !hasCurrencyMarker && !atLineEnd && !thousandsSuffix) score -= 0.5;


    results.push({
      start,
      end,
      numberStart,
      numberEnd,
      value: thousandsSuffix ? parsed.value * 1000 : parsed.value,
      raw: text.slice(start, end).trim(),
      decimals: parsed.decimals,
      hasCurrencyMarker,
      isInteger,
      score,
    });
  }

  return results;
}

function unionFrames(frames: Frame[]): Frame | null {
  if (frames.length === 0) {
    return null;
  }
  const minX = Math.min(...frames.map((f) => f.x));
  const minY = Math.min(...frames.map((f) => f.y));
  const maxX = Math.max(...frames.map((f) => f.x + f.width));
  const maxY = Math.max(...frames.map((f) => f.y + f.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function sliceFrame(frame: Frame, length: number, start: number, end: number): Frame {
  if (length <= 0) {
    return frame;
  }
  const from = Math.max(0, Math.min(1, start / length));
  const to = Math.max(from, Math.min(1, end / length));
  return {
    x: frame.x + frame.width * from,
    y: frame.y,
    width: frame.width * (to - from),
    height: frame.height,
  };
}

/** Screen frame for a character range of a line, using word boxes when available. */
export function frameForRange(line: OcrLine, start: number, end: number): Frame {
  const parts: Frame[] = [];
  for (const token of line.tokens ?? []) {
    const overlapStart = Math.max(start, token.start);
    const overlapEnd = Math.min(end, token.end);
    if (overlapStart >= overlapEnd) continue;
    parts.push(
      sliceFrame(
        token.frame,
        token.end - token.start,
        overlapStart - token.start,
        overlapEnd - token.start,
      ),
    );
  }
  return unionFrames(parts) ?? sliceFrame(line.frame, line.text.length, start, end);
}

function isConsecutiveSequence(values: number[]): boolean {
  if (values.length < 3) return false;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.every((value, index) => index === 0 || value - sorted[index - 1] === 1);
}

/**
 * Finds prices across all OCR lines in a frame. Adds a layout signal on top
 * of the per-line text signals: menus usually list prices in a column, so
 * bare numbers whose right edges line up get a boost, unless the column
 * counts 1, 2, 3... which means it is item numbering.
 */
export function detectPrices(lines: OcrLine[]): DetectedPrice[] {
  interface Candidate {
    match: LinePriceMatch;
    line: OcrLine;
    frame: Frame;
    score: number;
  }

  const candidates: Candidate[] = [];
  for (const line of lines) {
    if ((line.confidence ?? 1) < MIN_LINE_CONFIDENCE) continue;
    for (const match of findPricesInLine(line.text)) {
      candidates.push({
        match,
        line,
        frame: frameForRange(line, match.start, match.end),
        score: match.score,
      });
    }
  }

  // Column alignment for bare numbers.
  const bare = candidates.filter((c) => !c.match.hasCurrencyMarker && c.score > -1);
  for (const candidate of bare) {
    const right = candidate.frame.x + candidate.frame.width;
    const tolerance = Math.max(10, candidate.frame.height * 0.8);
    const column = bare.filter((other) => {
      const otherRight = other.frame.x + other.frame.width;
      return (
        Math.abs(otherRight - right) <= tolerance &&
        Math.abs(other.frame.height - candidate.frame.height) <= candidate.frame.height * 0.6
      );
    });
    if (column.length >= 3) {
      if (isConsecutiveSequence(column.map((c) => c.match.value))) {
        candidate.score = -Infinity;
      } else {
        candidate.score += 1;
      }
    }
  }

  // If the frame clearly uses a currency marker on most prices, bare numbers
  // without one are less likely to be prices.
  const marked = candidates.filter((c) => c.match.hasCurrencyMarker).length;
  if (marked >= 3 && marked >= candidates.length / 2) {
    for (const candidate of candidates) {
      if (!candidate.match.hasCurrencyMarker && candidate.match.decimals !== 2) {
        candidate.score -= 1;
      }
    }
  }

  return candidates
    .filter((c) => c.score >= PRICE_SCORE_THRESHOLD)
    .map((c) => ({
      value: c.match.value,
      raw: c.match.raw,
      frame: c.frame,
      score: c.score,
      lineText: c.line.text,
    }));
}
