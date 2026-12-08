import { describe, expect, test } from 'bun:test';
import { rollupDays } from '../tt-queries.ts';
import { DAY, at, memoryDb, seed } from './helpers.ts';

describe('rollupDays: one row per day, per type and per project', () => {
  test('counts documents per day, type and project', async () => {
    const db = memoryDb();
    seed(db, [
      { id: 'a', type: 'learning', project: 'github.com/o/alpha', created: '2026-03-01T10:00:00Z' },
      { id: 'b', type: 'learning', project: 'github.com/o/alpha', created: '2026-03-01T23:59:59Z' },
      { id: 'c', type: 'retro', project: 'github.com/o/beta', created: '2026-03-01T00:00:00Z' },
      { id: 'd', type: 'principle', project: 'github.com/o/alpha', created: '2026-03-03T12:00:00Z' },
    ]);
    const r = await rollupDays(db, 'default', 0);
    expect(r.total).toBe(4);
    expect([r.first, r.last]).toEqual(['2026-03-01', '2026-03-03']);
    expect(r.days.map((d) => [d.day, d.total])).toEqual([['2026-03-01', 3], ['2026-03-03', 1]]);   // 03-02 has none: no row
    expect(r.days[0].types).toEqual({ learning: 2, retro: 1 });
    const names = (d: number) => Object.fromEntries(r.days[d].projects.map(([p, n]) => [r.projects[p], n]));
    expect(names(0)).toEqual({ 'github.com/o/alpha': 2, 'github.com/o/beta': 1 });
    expect(names(1)).toEqual({ 'github.com/o/alpha': 1 });
  });

  test('a day is a UTC day by default and a local day with an offset (Bangkok = +420)', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'late', created: '2026-03-01T18:30:00Z' }, { id: 'early', created: '2026-03-01T01:00:00Z' }]);
    expect((await rollupDays(db, 'default', 0)).days.map((d) => [d.day, d.total])).toEqual([['2026-03-01', 2]]);
    expect((await rollupDays(db, 'default', 420)).days.map((d) => [d.day, d.total])).toEqual([['2026-03-01', 1], ['2026-03-02', 1]]);
    expect((await rollupDays(db, 'default', -300)).days.map((d) => [d.day, d.total])).toEqual([['2026-02-28', 1], ['2026-03-01', 1]]);
  });

  test('only the asked tenant is counted', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'a', created: '2026-03-01T10:00:00Z' }, { id: 'b', created: '2026-03-01T11:00:00Z', tenant: 'acme' }, { id: 'c', created: '2026-03-02T11:00:00Z', tenant: 'acme' }]);
    expect((await rollupDays(db, 'default', 0)).total).toBe(1);
    const acme = await rollupDays(db, 'acme', 0);
    expect([acme.total, acme.days.length]).toEqual([2, 2]);
  });

  test('a span longer than one window (14 days) is merged, and a day is never split or doubled', async () => {
    const db = memoryDb();
    const start = at('2025-08-26T00:00:00Z');
    seed(db, Array.from({ length: 60 }, (_, i) => ({ id: `d${i}`, created: start + i * 7 * DAY + 3_600_000 })));
    seed(db, [{ id: 'edge', created: start + 14 * DAY }, { id: 'edge2', created: start + 14 * DAY - 1 }]);   // either side of a window edge
    const r = await rollupDays(db, 'default', 0);
    expect(r.total).toBe(62);
    expect(new Set(r.days.map((d) => d.day)).size).toBe(r.days.length);
    expect(r.days.find((d) => d.day === '2025-09-09')?.total).toBe(2);   // start + 14 d: the doc at 01:00 and 'edge' at 00:00
    expect(r.days.find((d) => d.day === '2025-09-08')?.total).toBe(1);   // 'edge2', 1 ms before the window edge
  });

  test('a missing project is the empty name, and rows with an impossible created_at are not a day', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'a', created: '2026-03-01T10:00:00Z', project: null }, { id: 'zero', created: 0 }, { id: 'far', created: Date.UTC(2200, 0, 1) }]);
    const r = await rollupDays(db, 'default', 0);
    expect(r.total).toBe(1);
    expect(r.projects).toEqual(['']);
  });

  test('an empty database is an empty rollup, not an error', async () => {
    expect(await rollupDays(memoryDb(), 'default', 0)).toEqual({ total: 0, first: null, last: null, projects: [], days: [] });
  });
});
