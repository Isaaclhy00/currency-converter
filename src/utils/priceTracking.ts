import type { DetectedPrice, Frame } from './priceDetection';
import { getDecimalPlaces } from './convert';

export interface TrackedPrice extends DetectedPrice {
  id: string;
  lastSeen: number;
}

/** How long a price stays on screen after OCR stops seeing it. */
export const PRICE_TTL_MS = 700;

function center(frame: Frame) {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

function lerpFrame(from: Frame, to: Frame, amount: number): Frame {
  return {
    x: from.x + (to.x - from.x) * amount,
    y: from.y + (to.y - from.y) * amount,
    width: from.width + (to.width - from.width) * amount,
    height: from.height + (to.height - from.height) * amount,
  };
}

function overlaps(a: Frame, b: Frame): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

let idCounter = 0;
function defaultNextId() {
  idCounter += 1;
  return `price-${idCounter}`;
}

/**
 * Keeps price overlays steady between OCR frames: a price seen again near the
 * same spot keeps its id and eases toward its new position, and a price that
 * drops out of one frame stays for a short time instead of flickering.
 */
export function mergeTrackedPrices(
  previous: TrackedPrice[],
  detections: DetectedPrice[],
  now: number,
  nextId: () => string = defaultNextId,
): TrackedPrice[] {
  const used = new Set<string>();
  const merged: TrackedPrice[] = [];

  const sorted = [...detections].sort((a, b) => b.score - a.score);
  for (const detection of sorted) {
    const detectionCenter = center(detection.frame);
    const maxDistance = Math.max(40, detection.frame.height * 2.5);
    let best: TrackedPrice | null = null;
    let bestDistance = Infinity;

    for (const candidate of previous) {
      if (used.has(candidate.id) || candidate.value !== detection.value) continue;
      const candidateCenter = center(candidate.frame);
      const distance = Math.hypot(
        candidateCenter.x - detectionCenter.x,
        candidateCenter.y - detectionCenter.y,
      );
      if (distance < maxDistance && distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
      }
    }

    const tracked: TrackedPrice = best
      ? {
          ...detection,
          id: best.id,
          frame: lerpFrame(best.frame, detection.frame, 0.6),
          lastSeen: now,
        }
      : { ...detection, id: nextId(), lastSeen: now };

    if (merged.some((other) => overlaps(other.frame, tracked.frame))) {
      continue;
    }
    if (best) used.add(best.id);
    merged.push(tracked);
  }

  for (const stale of previous) {
    if (
      !used.has(stale.id) &&
      now - stale.lastSeen < PRICE_TTL_MS &&
      !merged.some((other) => overlaps(other.frame, stale.frame))
    ) {
      merged.push(stale);
    }
  }

  return merged;
}

export function formatPrice(amount: number, currency: string): string {
  const digits = getDecimalPlaces(currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(digits)}`;
  }
}
