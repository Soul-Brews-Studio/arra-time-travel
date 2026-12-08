import { describe, expect, test } from 'bun:test';
import { buildIndex, toIndex } from '../tt-index.ts';
import { memoryDb, seed } from './helpers.ts';

const rid = (db: any, id: string) => db.query('SELECT rowid AS r FROM oracle_documents WHERE id = ?').get(id).r;
const built = async (db: any, tz = 0, o = {}) => { const p = await buildIndex(db, 'default', tz, o); return { p, ix: toIndex(p), r: p.rollup }; };

/** A realistic mix: 6 documents with a path date, 2 on created_at, and 12 stamped on one re-index day (60%: a bulk day). */
function mixed() {
  const db = memoryDb();
  seed(db, [
    { id: 'p1', type: 'retro', file: 'ψ/memory/retrospectives/2026-03/01/a.md', created: '2026-08-20T10:00:00Z', project: 'github.com/o/alpha' },
    { id: 'p2', type: 'learning', file: 'ψ/memory/learnings/2026-03-01_b.md', created: '2026-08-20T11:00:00Z', project: 'github.com/o/beta' },
    { id: 'p3', type: 'learning', file: 'ψ/memory/learnings/2026-03-05_c.md', created: '2026-03-05T09:00:00Z', project: 'github.com/o/alpha' },
    { id: 'p4', type: 'principle', file: 'ψ/memory/2026-03-05/d.md', created: '2026-08-20T12:00:00Z', project: 'github.com/p/alpha' },
    { id: 'c1', type: 'learning', file: 'ψ/memory/plain-1.md', created: '2026-04-10T09:00:00Z', project: 'github.com/o/alpha' },
    { id: 'c2', type: 'pattern', file: 'ψ/memory/plain-2.md', created: '2026-04-11T09:00:00Z', project: null },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `u${i}`, type: i % 4 ? 'learning' : 'principle', file: `ψ/memory/plain-u${i}.md`, created: Date.UTC(2026, 7, 20, 17, 52, 59 - i), project: i < 8 ? 'github.com/o/alpha' : 'github.com/o/beta' })),
  ]);
  return db;
}

describe('buildIndex: the rollup', () => {
  test('places documents by path date, else created_at; bulk-day documents without a path date are undated', async () => {
    const { r } = await built(mixed());
    expect([r.total, r.dated, r.undated.total]).toEqual([18, 6, 12]);
    expect(r.days.map((d) => [d.day, d.total])).toEqual([['2026-03-01', 2], ['2026-03-05', 2], ['2026-04-10', 1], ['2026-04-11', 1]]);
    expect([r.first, r.last]).toEqual(['2026-03-01', '2026-04-11']);
    expect(r.undated.bulk).toEqual([{ day: '2026-08-20', n: 15 }]);   // 15 documents carry that created_at day; only the 12 without a path date are undated
  });
  test('path-dated documents on the bulk day keep their path date', async () => {
    const { r } = await built(mixed());
    expect(r.days.find((d) => d.day === '2026-03-01')!.types).toEqual({ retro: 1, learning: 1 });
    expect(r.days.some((d) => d.day === '2026-08-20')).toBe(false);
  });
  test('per type and per project counts, for days and for the undated block', async () => {
    const { r } = await built(mixed());
    const names = (rows: Array<[number, number]>) => Object.fromEntries(rows.map(([p, n]) => [r.projects[p], n]));
    expect(names(r.days.find((d) => d.day === '2026-03-05')!.projects)).toEqual({ 'github.com/o/alpha': 1, 'github.com/p/alpha': 1 });
    expect(names(r.days.find((d) => d.day === '2026-04-11')!.projects)).toEqual({ '': 1 });   // no project: the empty name
    expect(r.undated.types).toEqual({ principle: 3, learning: 9 });
    expect(names(r.undated.projects)).toEqual({ 'github.com/o/alpha': 8, 'github.com/o/beta': 4 });
  });
  test('the bulk day is whatever day holds more than a quarter: not a fixed date', async () => {
    const db = memoryDb();
    seed(db, [
      ...Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, created: Date.UTC(2025, 10, 11, 8, i), file: `plain-${i}.md` })),   // 10 of 14 on 2025-11-11
      { id: 'a', created: '2026-01-01T00:00:00Z', file: 'plain-a.md' }, { id: 'b', created: '2026-01-02T00:00:00Z', file: 'plain-b.md' },
      { id: 'c', created: '2026-01-03T00:00:00Z', file: 'plain-c.md' }, { id: 'd', created: '2026-01-04T00:00:00Z', file: 'plain-d.md' },
    ]);
    const { r } = await built(db);
    expect(r.undated.bulk.map((b) => b.day)).toEqual(['2025-11-11']);
    expect([r.dated, r.undated.total, r.days.map((d) => d.day)]).toEqual([4, 10, ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04']]);
  });
  test('with no bulk day every created_at day is a day', async () => {
    const db = memoryDb();
    seed(db, ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05'].map((d, i) => ({ id: `x${i}`, created: `${d}T05:00:00Z`, file: 'plain.md' })));
    const { r } = await built(db);
    expect([r.dated, r.undated.total, r.undated.bulk]).toEqual([5, 0, []]);
  });
  test('the zone moves a created_at day, not a path date', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'a', created: '2026-03-01T18:30:00Z', file: 'plain-a.md' }, { id: 'b', created: '2026-03-01T18:30:00Z', file: 'ψ/2026-03-01_b.md' }, ...['09', '12', '14', '16', '18', '20', '22', '24'].map((d) => ({ id: `f${d}`, created: `2026-03-${d}T00:00:00Z`, file: `plain-${d}.md` }))]);   // no day holds a quarter: no bulk day
    expect((await built(db, 0)).r.days.find((d) => d.day === '2026-03-01')!.total).toBe(2);
    const bkk = (await built(db, 420)).r;
    expect(bkk.days.find((d) => d.day === '2026-03-01')!.total).toBe(1);   // b, by its path
    expect(bkk.days.find((d) => d.day === '2026-03-02')!.total).toBe(1);   // a, 18:30 UTC is 01:30 next day
  });
  test('a created_at that is not a sane date (0, the year 2200) with no path date is undated', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'zero', created: 0, file: 'plain.md' }, { id: 'far', created: Date.UTC(2200, 0, 1), file: 'plain2.md' }, { id: 'ok', created: '2026-03-01T00:00:00Z', file: 'plain3.md' }, { id: 'ok2', created: '2026-03-02T00:00:00Z', file: 'plain4.md' }]);
    const { r } = await built(db);
    expect([r.dated, r.undated.total, r.undated.bulk]).toEqual([2, 2, []]);
  });
  test('only the tenant asked; an empty database is an empty index', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'a', created: '2026-03-01T10:00:00Z', file: 'plain.md' }, { id: 'b', created: '2026-03-01T11:00:00Z', tenant: 'acme', file: 'plain.md' }, { id: 'c', created: '2026-03-02T11:00:00Z', tenant: 'acme', file: 'plain.md' }]);
    expect((await built(db)).r.total).toBe(1);
    expect((await buildIndex(db, 'acme', 0)).rollup.total).toBe(2);
    const empty = (await built(memoryDb())).r;
    expect([empty.total, empty.days, empty.first, empty.undated.total]).toEqual([0, [], null, 0]);
  });
  test('scanning in small chunks gives the very same index as one big chunk', async () => {
    const db = memoryDb();
    seed(db, Array.from({ length: 53 }, (_, i) => ({ id: `r${String(i).padStart(2, '0')}`, created: Date.UTC(2026, 0, 1 + (i % 9), i), file: i % 3 ? `ψ/${2026}-02-${String(1 + (i % 5)).padStart(2, '0')}_x.md` : 'plain.md', type: ['learning', 'retro'][i % 2] })));
    const a = await buildIndex(db, 'default', 0, { chunk: 100_000 }), b = await buildIndex(db, 'default', 0, { chunk: 4 }), c = await buildIndex(db, 'default', 0, { chunk: 53 });
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });
});

describe('buildIndex: files (the chunks of one source_file)', () => {
  const chunk = (id: string, file: string, at: number, extra: object = {}) => ({ id, file, created: at, ...extra });
  test('runs: the chunk count of each file, in list order, and files counted per day, per project and for the undated block', async () => {
    const db = memoryDb();
    const d = (h: number, m = 0) => Date.UTC(2026, 2, 1, h, m);
    seed(db, [
      chunk('a0', 'ψ/2026-03-01_a.md', d(8), { project: 'github.com/o/alpha' }), chunk('a1', 'ψ/2026-03-01_a.md', d(8, 1), { project: 'github.com/o/alpha' }), chunk('a2', 'ψ/2026-03-01_a.md', d(8, 2), { project: 'github.com/o/alpha' }),
      chunk('b0', 'ψ/2026-03-01_b.md', d(9), { project: 'github.com/o/alpha' }), chunk('z0', 'ψ/2026-03-01_z.md', d(7), { project: 'github.com/o/zeta' }), chunk('z1', 'ψ/2026-03-01_z.md', d(7, 5), { project: 'github.com/o/zeta' }),
      ...Array.from({ length: 10 }, (_, i) => chunk(`u${i}`, `plain-${i % 2}.md`, Date.UTC(2026, 7, 20, 9, i))),
      ...['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14'].map((n) => chunk(`s${n}`, `plain-s${n}.md`, Date.UTC(2026, 0, +n))),
    ]);
    const { p, r } = await built(db);
    expect(p.sizes['2026-03-01']).toEqual([3, 1, 2]);   // alpha: a (3 chunks), b; then zeta: z (2)
    expect(p.sizes.undated).toEqual([5, 5]);
    const day = r.days.find((x) => x.day === '2026-03-01')!;
    expect([day.total, day.files]).toEqual([6, 3]);
    expect(day.projects.map(([pi, n, f]) => [r.projects[pi], n, f])).toEqual([['github.com/o/alpha', 4, 2], ['github.com/o/zeta', 2, 1]]);
    expect([r.undated.total, r.undated.files]).toEqual([10, 2]);
    expect(r.undated.projects.map(([, n, f]) => [n, f])).toEqual([[10, 2]]);
    expect(r.files).toBe(r.days.reduce((a, x) => a + x.files, 0) + 2);
  });
  test('a file stays together when another file\'s chunks fall between its own in time', async () => {
    const db = memoryDb();
    seed(db, [chunk('a0', 'ψ/2026-03-01_a.md', 1000 + Date.UTC(2026, 2, 1)), chunk('b0', 'ψ/2026-03-01_b.md', 2000 + Date.UTC(2026, 2, 1)), chunk('a1', 'ψ/2026-03-01_a.md', 3000 + Date.UTC(2026, 2, 1)), chunk('b1', 'ψ/2026-03-01_b.md', 4000 + Date.UTC(2026, 2, 1))]);
    const { p } = await built(db);
    expect(p.sizes['2026-03-01']).toEqual([2, 2]);
    expect(p.lists['2026-03-01'].map((r) => (db.query('SELECT id FROM oracle_documents WHERE rowid = ?').get(r) as any).id)).toEqual(['a0', 'a1', 'b0', 'b1']);
  });
  test('the same file under two projects is two runs; the runs always add up to the day\'s documents', async () => {
    const db = memoryDb();
    seed(db, [chunk('x0', 'ψ/2026-03-01_x.md', Date.UTC(2026, 2, 1, 1), { project: 'github.com/o/a' }), chunk('x1', 'ψ/2026-03-01_x.md', Date.UTC(2026, 2, 1, 2), { project: 'github.com/o/b' }), chunk('x2', 'ψ/2026-03-01_x.md', Date.UTC(2026, 2, 1, 3), { project: 'github.com/o/a' })]);
    const { p, r } = await built(db);
    expect(p.sizes['2026-03-01']).toEqual([2, 1]);
    for (const [d, sizes] of Object.entries(p.sizes)) expect(sizes.reduce((a, b) => a + b, 0)).toBe(p.lists[d].length);
    expect(r.days[0].files).toBe(2);
  });
});

describe('buildIndex: the lists, in display order', () => {
  test('a day is ordered by short project name, then time; the undated list by time', async () => {
    const db = memoryDb();
    seed(db, [
      { id: 'z1', project: 'github.com/o/zeta', created: '2026-03-01T01:00:00Z', file: 'ψ/2026-03-01_z1.md' }, { id: 'a2', project: 'github.com/o/alpha', created: '2026-03-01T03:00:00Z', file: 'ψ/2026-03-01_a2.md' },
      { id: 'a1', project: 'github.com/o/alpha', created: '2026-03-01T02:00:00Z', file: 'ψ/2026-03-01_a1.md' }, { id: 'n1', project: null, created: '2026-03-01T00:30:00Z', file: 'ψ/2026-03-01_n1.md' },
      { id: 'b1', project: 'github.com/p/alpha', created: '2026-03-01T00:10:00Z', file: 'ψ/2026-03-01_b1.md' },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `u${i}`, created: Date.UTC(2026, 7, 20, 9, 30 - i * 5), file: 'plain.md' })),
    ]);
    const { ix } = await built(db);
    const ids = (d: string) => [...ix.lists.get(d)!].map((r) => db.query('SELECT id FROM oracle_documents WHERE rowid = ?').get(r).id);
    expect(ids('2026-03-01')).toEqual(['n1', 'a1', 'a2', 'b1', 'z1']);   // '' first; then the short name alpha, where o/alpha comes before p/alpha (the full name breaks the tie); then zeta
    expect(ids('undated')).toEqual(['u5', 'u4', 'u3', 'u2', 'u1', 'u0']);
  });
  test('every document is in exactly one list, and the lists add up to the counts', async () => {
    const db = mixed();
    const { ix, r } = await built(db);
    const all = [...ix.lists.values()].flatMap((l) => [...l]);
    expect(all.length).toBe(18);
    expect(new Set(all).size).toBe(18);
    for (const d of r.days) expect(ix.lists.get(d.day)!.length).toBe(d.total);
    expect(ix.lists.get('undated')!.length).toBe(12);
    expect(ix.lists.get('2026-04-10')![0]).toBe(rid(db, 'c1'));
  });
});
