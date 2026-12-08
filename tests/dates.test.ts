import { describe, expect, test } from 'bun:test';
import { UNDATED, addDays, clock, dayAt, dayTitle, dayNum, dayOfMs, dayStr, daysBetween, monthTicks, plural, readUrl, short, weekday, writeUrl } from '../tt-core.mjs';

describe('dates', () => {
  test('dayNum accepts real dates only, and round-trips with dayStr', () => {
    expect(dayNum('1970-01-01')).toBe(0);
    expect(dayStr(dayNum('2026-08-20')!)).toBe('2026-08-20');
    for (const bad of ['2026-02-30', '2026-13-01', '2026-1-1', '', null, undefined, '2026-08-20T00:00']) expect(dayNum(bad as any)).toBeNull();
    expect(dayNum('2024-02-29')).not.toBeNull();   // a leap day
    expect(dayNum('2025-02-29')).toBeNull();
  });
  test('addDays crosses month, year and leap boundaries', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2025-12-31', 1)).toBe('2026-01-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2026-03-01', -7)).toBe('2026-02-22');
    expect(addDays('bad', 1)).toBeNull();
    expect(daysBetween('2025-08-26', '2026-08-20')).toBe(359);
  });
  test('weekday (2026-08-20 was a Thursday, 1970-01-01 a Thursday)', () => {
    expect(weekday('2026-08-20')).toBe('Thu');
    expect(weekday('1970-01-01')).toBe('Thu');
    expect(weekday('2026-03-01')).toBe('Sun');
    expect(weekday('1969-12-31')).toBe('Wed');
  });
  test('clock and dayOfMs use the zone the server counted days in', () => {
    const ms = Date.UTC(2026, 2, 1, 18, 30);
    expect(clock(ms, 0)).toBe('18:30');
    expect(clock(ms, 420)).toBe('01:30');
    expect(clock(ms, -300)).toBe('13:30');
    expect(dayOfMs(ms, 0)).toBe('2026-03-01');
    expect(dayOfMs(ms, 420)).toBe('2026-03-02');
    expect(dayOfMs(Date.UTC(2026, 2, 1, 0, 0), -1)).toBe('2026-02-28');
  });
  test('short project names and plurals', () => {
    expect(short('github.com/Soul-Brews-Studio/arra-oracle-v3')).toBe('arra-oracle-v3');
    expect(short('ψ/vault/')).toBe('vault');
    expect(short('')).toBe('unknown');
    expect(short(null)).toBe('unknown');
    expect(plural(1, 'document')).toBe('1 document');
    expect(plural(514602, 'document')).toBe('514,602 documents');
  });
});

describe('timeline axis', () => {
  test('monthTicks: the first day and every month start, with the year on the first and on January', () => {
    const t = monthTicks('2025-08-26', '2026-02-10');
    expect(t.map((x) => x.label)).toEqual(['Sep 2025', 'Oct', 'Nov', 'Dec', 'Jan 2026', 'Feb']);   // 26 Aug is 6 days before Sep: no crowded first label
    expect(monthTicks('2025-08-02', '2026-02-10').slice(0, 2).map((x) => [x.label, x.x])).toEqual([['Aug 2025', 0], ['Sep', expect.any(Number)]]);
    expect(t.every((x, i) => i === 0 || x.x > t[i - 1].x)).toBe(true);
    expect(t.at(-1)!.x).toBeLessThan(1);
    expect(monthTicks('2026-03-01', '2026-03-01').map((x) => x.label)).toEqual(['Mar 2026']);
    expect(monthTicks('2026-03-25', '2026-03-30').map((x) => x.label)).toEqual(['Mar 2026']);
    expect(monthTicks('2026-03-02', '2026-03-01')).toEqual([]);
  });
  test('dayAt maps a pointer fraction to a day and never leaves the span', () => {
    expect(dayAt('2026-03-01', '2026-03-10', 0)).toBe('2026-03-01');
    expect(dayAt('2026-03-01', '2026-03-10', 0.5)).toBe('2026-03-06');
    expect(dayAt('2026-03-01', '2026-03-10', 0.999)).toBe('2026-03-10');
    expect(dayAt('2026-03-01', '2026-03-10', 1)).toBe('2026-03-10');
    expect(dayAt('2026-03-01', '2026-03-10', -3)).toBe('2026-03-01');
  });
});

describe('the URL carries the query and the day', () => {
  test('readUrl keeps a valid day and drops an invalid one', () => {
    expect(readUrl('?view=time&q=rain&day=2026-03-01')).toEqual({ q: 'rain', day: '2026-03-01' });
    expect(readUrl('?view=time&day=2026-02-30')).toEqual({ q: '', day: null });
    expect(readUrl('')).toEqual({ q: '', day: null });
    expect(readUrl('?q=%20%20spaced%20').q).toBe('spaced');
  });
  test('"undated" is a day name in the URL, and the heading says so', () => {
    expect(UNDATED).toBe('undated');
    expect(readUrl('?view=time&day=undated')).toEqual({ q: '', day: 'undated' });
    expect(readUrl('?day=Undated').day).toBeNull();
    expect(writeUrl('?view=time', { q: '', day: 'undated' })).toBe('?view=time&day=undated');
    expect(dayTitle('undated')).toBe('Undated');
    expect(dayTitle('2026-08-20')).toBe('Thu 2026-08-20');
  });
  test('writeUrl sets and clears q and day, and keeps the other parameters (view, host)', () => {
    expect(writeUrl('?view=time&host=x', { q: 'a b&c', day: '2026-03-01' })).toBe('?view=time&host=x&q=a+b%26c&day=2026-03-01');
    expect(writeUrl('?view=time&q=old&day=2026-03-01', { q: '', day: null })).toBe('?view=time');
    expect(writeUrl('', { q: '', day: null })).toBe('');
    expect(readUrl(writeUrl('?view=time', { q: 'ψ rain "x"', day: '2026-03-01' }))).toEqual({ q: 'ψ rain "x"', day: '2026-03-01' });
  });
});
