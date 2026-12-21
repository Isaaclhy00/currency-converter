import {
  containRect,
  isInsideRegions,
  mapNormalizedLines,
  rectFromPoints,
} from '../src/utils/scanRegions';

describe('scanRegions', () => {
  it('builds a rectangle from a drag in any direction', () => {
    expect(rectFromPoints({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual({
      x: 10,
      y: 20,
      width: 40,
      height: 60,
    });
  });

  it('keeps only prices whose middle is inside a highlighted area', () => {
    const regions = [{ x: 0, y: 0, width: 100, height: 100 }];
    expect(isInsideRegions({ x: 80, y: 80, width: 30, height: 10 }, regions)).toBe(true);
    expect(isInsideRegions({ x: 95, y: 95, width: 30, height: 30 }, regions)).toBe(false);
    expect(isInsideRegions({ x: 0, y: 0, width: 10, height: 10 }, [])).toBe(false);
  });

  it('letterboxes a portrait photo in a wide view', () => {
    expect(containRect({ width: 400, height: 200 }, { width: 1000, height: 2000 })).toEqual({
      x: 150,
      y: 0,
      width: 100,
      height: 200,
    });
  });

  it('maps normalized OCR frames onto the shown photo', () => {
    const [line] = mapNormalizedLines(
      [
        {
          text: 'Tea 3.50',
          frame: { x: 0.5, y: 0.5, width: 0.25, height: 0.1 },
          tokens: [
            { text: '3.50', start: 4, end: 8, frame: { x: 0.6, y: 0.5, width: 0.15, height: 0.1 } },
          ],
        },
      ],
      { x: 150, y: 0, width: 100, height: 200 },
    );
    expect(line.frame).toEqual({ x: 200, y: 100, width: 25, height: 20 });
    expect(line.tokens?.[0].frame).toEqual({ x: 210, y: 100, width: 15, height: 20 });
  });
});
