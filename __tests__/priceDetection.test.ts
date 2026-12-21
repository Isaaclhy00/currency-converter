import {
  detectPrices,
  findPricesInLine,
  OcrLine,
  parseLocalizedNumber,
  PRICE_SCORE_THRESHOLD,
} from '../src/utils/priceDetection';
import { mergeTrackedPrices } from '../src/utils/priceTracking';

function prices(text: string): number[] {
  return findPricesInLine(text)
    .filter((match) => match.score >= PRICE_SCORE_THRESHOLD)
    .map((match) => match.value);
}

function line(text: string, x: number, y: number, width = 200, height = 20): OcrLine {
  return { text, confidence: 1, frame: { x, y, width, height } };
}

describe('parseLocalizedNumber', () => {
  it.each([
    ['12', 12, 0],
    ['12.50', 12.5, 2],
    ['12,50', 12.5, 2],
    ['1,234.56', 1234.56, 2],
    ['1.234,56', 1234.56, 2],
    ['1,200', 1200, 0],
    ['1.200', 1200, 0],
    ["1'200.50", 1200.5, 2],
    ['12.5', 12.5, 1],
  ])('parses %s', (run, value, decimals) => {
    expect(parseLocalizedNumber(run)).toEqual({ value, decimals });
  });

  it.each(['12.05.2024', '1.2.3', '1,23,4'])('rejects %s', (run) => {
    expect(parseLocalizedNumber(run)).toBeNull();
  });
});

describe('findPricesInLine', () => {
  it.each([
    ['Cheeseburger $12.50', [12.5]],
    ['Cheeseburger 12.50', [12.5]],
    ['Pad Thai ........ 180', [180]],
    ['Ramen ¥880', [880]],
    ['ラーメン 880円', [880]],
    ['Nasi Lemak RM12', [12]],
    ['Chicken rice S$5.50', [5.5]],
    ['Schnitzel 14,90 €', [14.9]],
    ['Bratwurst 9.-', [9]],
    ['Thali Rs. 250/-', [250]],
    ['Pho bo 45k', [45000]],
    ['Lunch Set 12.90++', [12.9]],
    ['Small 4.50  Large 6.50', [4.5, 6.5]],
    ['Price: 25', [25]],
    ['€3', [3]],
    ['12.50', [12.5]],
  ])('finds the price in "%s"', (text, expected) => {
    expect(prices(text)).toEqual(expected);
  });

  it.each([
    ['12. Fried Rice 8.50', [8.5]],
    ['7 Spring Rolls 5.90', [5.9]],
    ['#23 Beef Noodles 11.00', [11]],
    ['No. 14 Green Curry 9.50', [9.5]],
    ['Chicken Wings 6 pcs 8.90', [8.9]],
    ['Steak 300g 24.00', [24]],
    ['Beer 500 ml 6.50', [6.5]],
    ['2 x Coffee 4.00', [4]],
    ['Coffee x2 4.00', [4]],
    ['Qty 3 Burger 15.00', [15]],
  ])('skips item numbers and quantities in "%s"', (text, expected) => {
    expect(prices(text)).toEqual(expected);
  });

  it.each([
    'Open 11:30 - 22:00',
    'Tel 6123 4567',
    'Call 555-1234',
    'SALE 50% OFF',
    'Since 1998',
    'Table 12',
    'Serves 4',
    'Buy 1 Get 1 Free',
    'Valid until 31/12',
    'Gate A12',
    'Item 0042',
    '4G LTE',
    '250 g',
    '2 pcs',
    'Spicy level 3',
    'Room 204',
  ])('finds no price in "%s"', (text) => {
    expect(prices(text)).toEqual([]);
  });
});

describe('detectPrices', () => {
  it('maps a price to the part of the line it covers', () => {
    const [price] = detectPrices([
      {
        text: 'Burger 12.50',
        confidence: 1,
        frame: { x: 0, y: 0, width: 120, height: 20 },
        tokens: [
          { text: 'Burger', start: 0, end: 6, frame: { x: 0, y: 0, width: 60, height: 20 } },
          { text: '12.50', start: 7, end: 12, frame: { x: 70, y: 0, width: 50, height: 20 } },
        ],
      },
    ]);
    expect(price.value).toBe(12.5);
    expect(price.frame).toEqual({ x: 70, y: 0, width: 50, height: 20 });
  });

  it('treats a right-aligned column of bare numbers as prices', () => {
    const result = detectPrices([
      line('12', 300, 0, 20),
      line('15', 300, 40, 20),
      line('9', 310, 80, 10),
    ]);
    expect(result.map((p) => p.value)).toEqual([12, 15, 9]);
  });

  it('treats a 1, 2, 3 column as item numbering', () => {
    const result = detectPrices([
      line('1', 10, 0, 10),
      line('2', 10, 40, 10),
      line('3', 10, 80, 10),
    ]);
    expect(result).toEqual([]);
  });

  it('ignores low-confidence lines', () => {
    expect(detectPrices([{ ...line('Burger 12.50', 0, 0), confidence: 0.1 }])).toEqual([]);
  });
});

describe('mergeTrackedPrices', () => {
  const base = { raw: '12.50', score: 3, lineText: 'Burger 12.50' };
  let id = 0;
  const nextId = () => `id-${++id}`;

  it('keeps the same id for a price seen again nearby', () => {
    const first = mergeTrackedPrices(
      [],
      [{ ...base, value: 12.5, frame: { x: 0, y: 0, width: 50, height: 20 } }],
      0,
      nextId,
    );
    const second = mergeTrackedPrices(
      first,
      [{ ...base, value: 12.5, frame: { x: 5, y: 3, width: 50, height: 20 } }],
      250,
      nextId,
    );
    expect(second).toHaveLength(1);
    expect(second[0].id).toBe(first[0].id);
  });

  it('holds a missed price briefly, then drops it', () => {
    const first = mergeTrackedPrices(
      [],
      [{ ...base, value: 12.5, frame: { x: 0, y: 0, width: 50, height: 20 } }],
      0,
      nextId,
    );
    expect(mergeTrackedPrices(first, [], 300, nextId)).toHaveLength(1);
    expect(mergeTrackedPrices(first, [], 1000, nextId)).toHaveLength(0);
  });
});
