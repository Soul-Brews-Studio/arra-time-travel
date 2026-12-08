import { describe, expect, test } from 'bun:test';
import { monthTicks, placeLabels, searchPlacement } from '../tt-core.mjs';

const at = (xs: number[]) => xs.map((x) => ({ x }));

describe('placeLabels: every axis label stays fully inside the box', () => {
  test('the first label is moved in from the left edge by the pad, never drawn at 0 (where the rounded corner clips it)', () => {
    expect(placeLabels(at([0]), 1000, [52])[0]).toEqual({ left: 8, hidden: false });
  });
  test('the last label is moved in from the right edge: left + width <= box - pad', () => {
    const [p] = placeLabels(at([0.99]), 1000, [60]);
    expect(p.left).toBe(1000 - 60 - 8);
    expect(p.left + 60).toBeLessThanOrEqual(992);
  });
  test('a label in the middle stays where its day is', () => {
    expect(placeLabels(at([0.5]), 1000, [40])[0]).toEqual({ left: 500, hidden: false });
  });
  test('a label that would touch the previous visible one is hidden, and does not hide the next that fits', () => {
    const p = placeLabels(at([0, 0.01, 0.2, 0.21, 0.4]), 1000, [52, 30, 30, 30, 30]);
    expect(p.map((x) => x.hidden)).toEqual([false, true, false, true, false]);
    expect(p[2].left).toBe(200);
  });
  test('a clamped last label that lands on its neighbour is hidden, not drawn over it', () => {
    const p = placeLabels(at([0.9, 0.995]), 1000, [60, 60]);
    expect(p.map((x) => x.hidden)).toEqual([false, true]);
  });
  test('every visible label is inside the box and no two visible labels overlap, for a real span and many widths', () => {
    for (const box of [342, 720, 1272]) {
      const ticks = monthTicks('2025-07-11', '2026-08-20');
      const widths = ticks.map((t, i) => (i === 0 ? 62 : 28));
      const p = placeLabels(ticks, box, widths);
      let edge = -Infinity;
      p.forEach((q, i) => {
        if (q.hidden) return;
        expect(q.left).toBeGreaterThanOrEqual(8);
        expect(q.left + widths[i]).toBeLessThanOrEqual(box - 8);
        expect(q.left).toBeGreaterThanOrEqual(edge + 8);
        edge = q.left + widths[i];
      });
      expect(p[0].hidden).toBe(false);   // the first label is always shown
    }
  });
  test('a box too narrow for a label hides it; no labels, no placements', () => {
    expect(placeLabels(at([0]), 60, [52])[0].hidden).toBe(true);
    expect(placeLabels([], 500, [])).toEqual([]);
  });
});

describe('searchPlacement: the box gets its own row on a narrow page', () => {
  test('under 600 px: a row; 600 and over: the title row\'s slot', () => {
    expect(searchPlacement(390)).toBe('row');
    expect(searchPlacement(599)).toBe('row');
    expect(searchPlacement(600)).toBe('slot');
    expect(searchPlacement(1440)).toBe('slot');
  });
});
