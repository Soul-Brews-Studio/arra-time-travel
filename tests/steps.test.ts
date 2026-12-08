import { describe, expect, test } from 'bun:test';
import { asOf, barHeight, keyAction, stack, stepDay } from '../tt-core.mjs';

const list = ['2026-03-01', '2026-03-02', '2026-03-05', '2026-03-12', '2026-03-13', '2026-04-20'];

describe('stepDay: one day with documents, or a week', () => {
  test('one step goes to the neighbouring day that has documents, and stays put at the ends', () => {
    expect(stepDay(list, '2026-03-02', 1)).toBe('2026-03-05');
    expect(stepDay(list, '2026-03-05', -1)).toBe('2026-03-02');
    expect(stepDay(list, '2026-04-20', 1)).toBe('2026-04-20');
    expect(stepDay(list, '2026-03-01', -1)).toBe('2026-03-01');
  });
  test('a week is the first day with documents at or after +7 calendar days (or the last at or before -7)', () => {
    expect(stepDay(list, '2026-03-05', 1, true)).toBe('2026-03-12');   // +7 = 03-12 exactly
    expect(stepDay(list, '2026-03-02', 1, true)).toBe('2026-03-12');   // +7 = 03-09: no docs, next is 03-12
    expect(stepDay(list, '2026-03-13', -1, true)).toBe('2026-03-05');  // -7 = 03-06: the last at or before is 03-05
    expect(stepDay(list, '2026-03-12', -1, true)).toBe('2026-03-05');
    expect(stepDay(list, '2026-03-13', 1, true)).toBe('2026-04-20');
  });
  test('a week past either end clamps to the end', () => {
    expect(stepDay(list, '2026-04-20', 1, true)).toBe('2026-04-20');
    expect(stepDay(list, '2026-03-02', -1, true)).toBe('2026-03-01');
    expect(stepDay(list, '2026-03-01', -1, true)).toBe('2026-03-01');
  });
  test('from a day without documents (a linked URL), a step finds the nearest neighbour', () => {
    expect(stepDay(list, '2026-03-08', 1)).toBe('2026-03-12');
    expect(stepDay(list, '2026-03-08', -1)).toBe('2026-03-05');
    expect(stepDay(list, '2027-01-01', 1)).toBe('2026-04-20');
    expect(stepDay(list, '2020-01-01', -1)).toBe('2026-03-01');
  });
  test('with no current day: forward is the first, back is the last; no days is null', () => {
    expect(stepDay(list, null, 1)).toBe('2026-03-01');
    expect(stepDay(list, null, -1)).toBe('2026-04-20');
    expect(stepDay([], '2026-03-01', 1)).toBeNull();
  });
  test('from the undated view (no day on the timeline) forward is the first day and back is the last', () => {
    expect(stepDay(list, null, 1, true)).toBe('2026-03-01');
    expect(stepDay(list, null, -1, true)).toBe('2026-04-20');
  });
  test('Play (repeated +1) visits every day once and stops where a step no longer moves', () => {
    const seen = [list[0]];
    for (let d = list[0], n = stepDay(list, d, 1); n !== d; d = n, n = stepDay(list, d, 1)) seen.push(n);
    expect(seen).toEqual(list);
  });
});

describe('keyAction', () => {
  const k = (key: string, extra: object = {}) => ({ key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...extra });
  test('arrows step a day, Shift+arrows a week', () => {
    expect(keyAction(k('ArrowLeft'), false)).toBe('day-back');
    expect(keyAction(k('ArrowRight'), false)).toBe('day-forward');
    expect(keyAction(k('ArrowLeft', { shiftKey: true }), false)).toBe('week-back');
    expect(keyAction(k('ArrowRight', { shiftKey: true }), false)).toBe('week-forward');
  });
  test('/ focuses the search, p plays, Esc closes', () => {
    expect(keyAction(k('/'), false)).toBe('focus-search');
    expect(keyAction(k('p'), false)).toBe('play');
    expect(keyAction(k('Escape'), false)).toBe('escape');
  });
  test('while typing only Esc is taken: the arrows move the caret, / and p are letters', () => {
    expect(keyAction(k('ArrowLeft'), true)).toBeNull();
    expect(keyAction(k('/'), true)).toBeNull();
    expect(keyAction(k('p'), true)).toBeNull();
    expect(keyAction(k('Escape'), true)).toBe('escape');
  });
  test('browser and OS shortcuts are left alone', () => {
    expect(keyAction(k('ArrowLeft', { metaKey: true }), false)).toBeNull();
    expect(keyAction(k('ArrowRight', { altKey: true }), false)).toBeNull();
    expect(keyAction(k('/', { ctrlKey: true }), false)).toBeNull();
    expect(keyAction(k('x'), false)).toBeNull();
  });
});

describe('asOf: what existed by the end of a day', () => {
  const projects = ['github.com/o/alpha', 'github.com/p/alpha', 'github.com/o/beta', '', 'a', 'b', 'c'];
  const days = [
    { day: '2026-03-01', total: 10, projects: [[0, 6], [2, 4]] },
    { day: '2026-03-02', total: 5, projects: [[1, 3], [3, 2]] },
    { day: '2026-03-09', total: 3, projects: [[4, 1], [5, 1], [6, 1]] },
  ];
  test('total through the day, inclusive; before the first day it is zero', () => {
    expect(asOf(days, projects, '2026-03-01').total).toBe(10);
    expect(asOf(days, projects, '2026-03-05').total).toBe(15);
    expect(asOf(days, projects, '2026-12-31').total).toBe(18);
    expect(asOf(days, projects, '2025-01-01')).toEqual({ total: 0, top: [] });
  });
  test('projects are named by their short name (same short name adds up) and the top 5 are kept, most first', () => {
    const a = asOf(days, projects, '2026-03-09');
    expect(a.top.length).toBe(5);
    expect(a.top[0]).toEqual({ name: 'alpha', n: 9 });   // 6 + 3 across two full names
    expect(a.top[1]).toEqual({ name: 'beta', n: 4 });
    expect(a.top.map((t) => t.name)).toEqual(['alpha', 'beta', 'unknown', 'a', 'b']);   // ties by name; '' is "unknown"
  });
  test('the project counts at an earlier day are the counts then, not now', () => {
    expect(asOf(days, projects, '2026-03-01').top).toEqual([{ name: 'alpha', n: 6 }, { name: 'beta', n: 4 }]);
  });
});

describe('bar geometry', () => {
  test('linear is proportional, log compresses, both reach 1 at the max and 0 at none', () => {
    expect(barHeight(50, 100, 'linear')).toBe(0.5);
    expect(barHeight(100, 100, 'log')).toBe(1);
    expect(barHeight(0, 100, 'log')).toBe(0);
    expect(barHeight(1, 514602, 'linear')).toBeLessThan(0.00001);
    expect(barHeight(1, 514602, 'log')).toBeGreaterThan(0.05);   // a one-document day is still visible next to a 514,602 day
  });
  test('a stack is ordered learning, retro, principle, pattern, then others; heights add up to the bar', () => {
    const s = stack({ total: 10, types: { pattern: 1, learning: 5, zeta: 1, retro: 3 } }, 10, 'linear');
    expect(s.map((x) => x.type)).toEqual(['learning', 'retro', 'pattern', 'zeta']);
    expect(s[0].y).toBe(0);
    expect(s.every((x, i) => i === 0 || Math.abs(x.y - (s[i - 1].y + s[i - 1].h)) < 1e-9)).toBe(true);
    expect(s.reduce((a, x) => a + x.h, 0)).toBeCloseTo(1, 9);
    expect(stack({ total: 10, types: { learning: 10 } }, 100, 'log')[0].h).toBeCloseTo(barHeight(10, 100, 'log'), 9);
  });
});
