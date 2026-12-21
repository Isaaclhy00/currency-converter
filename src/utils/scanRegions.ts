import type { Frame, OcrLine } from './priceDetection';

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Rectangle spanned by two corner points, in either drag direction. */
export function rectFromPoints(a: Point, b: Point): Frame {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/** True when the middle of `frame` lies inside one of the highlighted regions. */
export function isInsideRegions(frame: Frame, regions: Frame[]): boolean {
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  return regions.some(
    (r) => cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height,
  );
}

/** Where an image shown with resizeMode "contain" ends up inside its container. */
export function containRect(container: Size, image: Size): Frame {
  if (container.width <= 0 || container.height <= 0 || image.width <= 0 || image.height <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const scale = Math.min(container.width / image.width, container.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: (container.width - width) / 2,
    y: (container.height - height) / 2,
    width,
    height,
  };
}

function mapFrame(frame: Frame, target: Frame): Frame {
  return {
    x: target.x + frame.x * target.width,
    y: target.y + frame.y * target.height,
    width: frame.width * target.width,
    height: frame.height * target.height,
  };
}

/** Converts OCR lines with 0...1 frames into the coordinates of `target`. */
export function mapNormalizedLines(lines: OcrLine[], target: Frame): OcrLine[] {
  return lines.map((line) => ({
    ...line,
    frame: mapFrame(line.frame, target),
    tokens: line.tokens?.map((token) => ({ ...token, frame: mapFrame(token.frame, target) })),
  }));
}
