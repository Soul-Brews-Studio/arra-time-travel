import { describe, expect, test } from 'bun:test';
import { bulkDays, calendarDay, createdDay, dayStr, parseDay, pathDay, placeDay } from '../tt-dates.ts';

const day = (s: string) => parseDay(s)!;
const p = (f: unknown) => { const n = pathDay(f); return n === null ? null : dayStr(n); };

describe('pathDay: the date a source_file path names', () => {
  test('the vault layout YYYY-MM/DD/ (retrospectives)', () => {
    expect(p('ψ/memory/retrospectives/2026-08/14/12.03_slug.md')).toBe('2026-08-14');
    expect(p('/Users/n/vault/ψ/memory/retrospectives/2025-07/11/x/y.md')).toBe('2025-07-11');
  });
  test('YYYY-MM-DD anywhere in the path (learnings, daily files)', () => {
    expect(p('ψ/memory/learnings/2026-06-14_uart-bridge.md')).toBe('2026-06-14');
    expect(p('ψ/inbox/2026-03-01/notes.md')).toBe('2026-03-01');
    expect(p('daily/oracle_2026-07-23_fast.md')).toBe('2026-07-23');
    expect(p('2026-03-01')).toBe('2026-03-01');
  });
  test('the nested layout wins over a flat date that comes first in the path', () => {
    expect(p('a/2024-01-02_old/retrospectives/2026-08/14/x.md')).toBe('2026-08-14');
    expect(p('2026-08/14/2025-01-01.md')).toBe('2026-08-14');
  });
  test('the first valid date of a kind is taken; an invalid one is skipped, not fatal', () => {
    expect(p('a/2026-02-30_x/2026-03-01_y.md')).toBe('2026-03-01');
    expect(p('a/2026-13/40/2026-08/14/z.md')).toBe('2026-08-14');
    expect(p('a/2026-06-01_x/2026-06-02_y.md')).toBe('2026-06-01');
  });
  test('invalid dates name no day: month 00 or 13, day 00 or 32, 30 February, 29 February in a common year', () => {
    for (const bad of ['a/2026-00-10.md', 'a/2026-13-10.md', 'a/2026-08-00.md', 'a/2026-08-32.md', 'a/2026-02-30.md', 'a/2025-02-29.md', 'a/2026-04-31.md', 'a/2026-08/32/x.md', 'a/2026-02/30/x.md']) expect(p(bad)).toBeNull();
    expect(p('a/2024-02-29.md')).toBe('2024-02-29');   // a leap day is real
  });
  test('only the years 2000 to 2099', () => {
    expect(p('a/1999-12-31.md')).toBeNull();
    expect(p('a/2100-01-01.md')).toBeNull();
    expect(p('a/1850-01-01_x.md')).toBeNull();
    expect(p('a/2000-01-01.md')).toBe('2000-01-01');
    expect(p('a/2099-12-31.md')).toBe('2099-12-31');
  });
  test('a date stuck to other digits is not a date', () => {
    expect(p('a/12026-08-14.md')).toBeNull();
    expect(p('a/2026-08-145.md')).toBeNull();
    expect(p('a/2026-08/14_x.md')).toBeNull();   // YYYY-MM/DD needs the closing slash
    expect(p('a/20260814.md')).toBeNull();
  });
  test('no date, empty and non-string input', () => {
    for (const none of ['ψ/memory/learnings/plain-note.md', '', null, undefined, 42]) expect(p(none)).toBeNull();
  });
  test('calendarDay and parseDay', () => {
    expect(calendarDay(1970, 1, 1)).toBe(0);
    expect(calendarDay(2026, 2, 30)).toBeNull();
    expect(parseDay('2026-08-20')).toBe(calendarDay(2026, 8, 20));
    for (const bad of ['2026-8-20', '', null, 'undated', '2026-02-30']) expect(parseDay(bad)).toBeNull();
  });
});

describe('placeDay: path date, else created_at, else undated', () => {
  const bulk = new Set([day('2026-08-20')]);
  test('the path date wins, even over a created_at that differs', () => {
    expect(placeDay(day('2026-03-01'), day('2026-08-20'), bulk)).toBe(day('2026-03-01'));
    expect(placeDay(day('2026-03-01'), day('2026-03-09'), bulk)).toBe(day('2026-03-01'));
  });
  test('no path date: created_at\'s day, unless it is a bulk day, which makes the document undated', () => {
    expect(placeDay(null, day('2026-03-09'), bulk)).toBe(day('2026-03-09'));
    expect(placeDay(null, day('2026-08-20'), bulk)).toBeNull();
    expect(placeDay(null, null, bulk)).toBeNull();   // a created_at that is not a sane date
  });
  test('createdDay: sane instants only, in the zone asked', () => {
    const ms = Date.UTC(2026, 2, 1, 18, 30);
    expect(dayStr(createdDay(ms, 0)!)).toBe('2026-03-01');
    expect(dayStr(createdDay(ms, 420)!)).toBe('2026-03-02');
    for (const bad of [0, -1, Date.UTC(1999, 11, 31), Date.UTC(2100, 0, 1), NaN, null, '2026']) expect(createdDay(bad, 0)).toBeNull();
  });
});

describe('bulkDays: a day holding more than a quarter of all documents, whichever day that is', () => {
  const counts = (o: Record<string, number>) => new Map(Object.entries(o).map(([d, n]) => [day(d), n]));
  test('strictly more than the fraction: exactly 25% is not bulk', () => {
    expect([...bulkDays(counts({ '2026-01-01': 25, '2026-01-02': 75 }), 100, 0.25).keys()].map(dayStr)).toEqual(['2026-01-02']);
    expect([...bulkDays(counts({ '2026-01-01': 25, '2026-01-02': 25, '2026-01-03': 25, '2026-01-04': 25 }), 100, 0.25).keys()]).toEqual([]);
    expect([...bulkDays(counts({ '2026-01-01': 26, '2026-01-02': 74 }), 100, 0.25).keys()].map(dayStr)).toEqual(['2026-01-01', '2026-01-02']);
  });
  test('it is the data that decides: another day, another fraction, several bulk days, none', () => {
    expect([...bulkDays(counts({ '2025-11-11': 900, '2026-01-01': 100 }), 1000, 0.25).keys()].map(dayStr)).toEqual(['2025-11-11']);
    expect([...bulkDays(counts({ '2025-11-11': 300, '2026-01-01': 700 }), 1000, 0.5).keys()].map(dayStr)).toEqual(['2026-01-01']);
    expect(bulkDays(new Map(), 0, 0.25).size).toBe(0);
  });
});
