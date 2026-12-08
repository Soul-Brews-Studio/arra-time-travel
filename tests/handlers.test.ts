import { describe, expect, test } from 'bun:test';
import { createHandlers } from '../tt-handlers.ts';
import { memoryDb, recordSql, seed } from './helpers.ts';

const base = [{ id: 'a', created: '2026-03-01T10:00:00Z', file: 'ψ/2026-03-01_a.md' }, { id: 'b', created: '2026-03-02T10:00:00Z', type: 'retro', file: 'ψ/2026-03-02_b.md' }] as any[];
const fresh = (docs = base) => {
  const db = memoryDb(); seed(db, docs);
  const sql = recordSql(db);
  let t = 1_000_000;
  const h = createHandlers(() => db as any, { now: () => t });
  return { db, sql, h, tick: (ms: number) => { t += ms; } };
};
const req = (headers: Record<string, string> = {}) => new Request('http://x/', { headers });
const scans = (sql: string[]) => sql.filter((s) => /NOT INDEXED/.test(s)).length;

describe('GET days', () => {
  test('answers the rollup with the zone, the totals and the undated block', async () => {
    const { h } = fresh();
    const r: any = await h.days({ request: req(), config: {} });
    expect([r.tenant, r.tz, r.total, r.dated, r.first, r.last]).toEqual(['default', 0, 2, 2, '2026-03-01', '2026-03-02']);
    expect(r.days.map((d: any) => d.types)).toEqual([{ learning: 1 }, { retro: 1 }]);
    expect(r.undated).toMatchObject({ total: 0, types: {}, projects: [] });   // both documents have a path date: none is undated
  });
  test('is held 5 minutes; after that only the key (count, max rowid) is checked, and a change rescans', async () => {
    const { h, db, sql, tick } = fresh();
    await h.days({ request: req() });
    const first = scans(sql);
    expect(first).toBeGreaterThan(0);
    tick(4 * 60_000 + 59_000); await h.days({ request: req() });
    expect(sql.filter((s) => /COUNT\(\*\)/.test(s)).length).toBe(2);   // the build's size check and the first key: no new check yet
    tick(2_000); await h.days({ request: req() });
    expect(sql.filter((s) => /COUNT\(\*\)/.test(s)).length).toBe(3);   // expired: one key check ...
    expect(scans(sql)).toBe(first);                                    // ... and nothing changed, so no scan
    seed(db, [{ id: 'c', created: '2026-03-03T10:00:00Z', file: 'ψ/2026-03-03_c.md' }]);
    tick(6 * 60_000);
    expect(((await h.days({ request: req() })) as any).total).toBe(3);
    expect(scans(sql)).toBeGreaterThan(first);
  });
  test('concurrent first calls share one build', async () => {
    const { h, sql } = fresh();
    const [a, b, c]: any[] = await Promise.all([h.days({ request: req() }), h.days({ request: req() }), h.days({ request: req() })]);
    expect(b.days).toEqual(a.days); expect(c.total).toBe(2);
    const one = scans(sql);
    await h.days({ request: req() });
    expect(scans(sql)).toBe(one);
  });
  test('the index is per tenant and per zone', async () => {
    const { h } = fresh([{ id: 'a', created: '2026-03-01T10:00:00Z', file: 'plain-a.md' }, { id: 'b', created: '2026-03-01T20:00:00Z', file: 'plain-b.md', tenant: 'acme' }, ...['02', '03', '04', '05'].map((d) => ({ id: `f${d}`, created: `2026-03-${d}T10:00:00Z`, file: `plain-${d}.md` }))]);
    const d: any = await h.days({ request: req() });
    const acme: any = await h.days({ request: req({ 'x-oracle-tenant': 'acme' }) });
    const bkk: any = await h.days({ request: req(), config: { tzOffsetMinutes: 420 } });
    expect([d.total, acme.total, acme.tenant, bkk.tz]).toEqual([5, 1, 'acme', 420]);
    expect(d.days[0].day).toBe('2026-03-01');
  });
  test('a failure is an error, is not kept, and the next call retries', async () => {
    let fail = true;
    const db = memoryDb(); seed(db, base);
    const h = createHandlers(() => { if (fail) throw new Error('db gone'); return db as any; });
    await expect(h.days({ request: req() })).rejects.toThrow('db gone');
    fail = false;
    expect(((await h.days({ request: req() })) as any).total).toBe(2);
  });
  test('a bad tenant header is a 400, and the tenant is never put into SQL text', async () => {
    const { h, sql } = fresh();
    for (const t of ["x'; DROP TABLE oracle_documents; --", 'a b', 'é', 'x'.repeat(65)]) expect(await h.days({ request: req({ 'x-oracle-tenant': t }) })).toMatchObject({ ok: false, status: 400 });
    expect(sql.length).toBe(0);
  });
  test('the zone comes from config, else TIME_TRAVEL_TZ_OFFSET_MINUTES, and an absurd value is UTC', async () => {
    const { h } = fresh([{ id: 'a', created: '2026-03-01T20:00:00Z', file: 'plain-a.md' }, ...['03', '04', '05', '06', '07', '08', '09'].map((d) => ({ id: `f${d}`, created: `2026-03-${d}T10:00:00Z`, file: `plain-${d}.md` }))]);
    expect(((await h.days({ request: req(), config: { tzOffsetMinutes: 'x' } })) as any).tz).toBe(0);
    expect(((await h.days({ request: req(), config: { tzOffsetMinutes: 99999 } })) as any).tz).toBe(0);
    process.env.TIME_TRAVEL_TZ_OFFSET_MINUTES = '420';
    try { expect(((await h.days({ request: req(), config: {} })) as any).days.map((d: any) => d.day)).toContain('2026-03-02'); } finally { delete process.env.TIME_TRAVEL_TZ_OFFSET_MINUTES; }
  });
});

describe('GET day', () => {
  const many = Array.from({ length: 260 }, (_, i) => ({ id: `d${String(i).padStart(3, '0')}`, created: Date.UTC(2026, 2, 1, 0, 0, i), file: `ψ/2026-03-01_${i}.md` }));
  test('limit defaults to 50 and is clamped to 200; offset is not negative', async () => {
    const { h } = fresh(many);
    const q = async (query: object) => (await h.day({ request: req(), query })) as any;
    expect((await q({ day: '2026-03-01' })).docs.length).toBe(50);
    expect((await q({ day: '2026-03-01', limit: '9999' })).docs.length).toBe(200);
    expect((await q({ day: '2026-03-01', limit: '0' })).limit).toBe(1);
    expect((await q({ day: '2026-03-01', limit: 'abc' })).limit).toBe(50);
    expect((await q({ day: '2026-03-01', offset: '-5' })).offset).toBe(0);
    expect((await q({ day: '2026-03-01', offset: '250', limit: '50' })).docs.length).toBe(10);
  });
  test('"undated" is a day you can ask for', async () => {
    const { h } = fresh([...Array.from({ length: 6 }, (_, i) => ({ id: `u${i}`, created: Date.UTC(2026, 7, 20, 5, i), file: 'plain.md' })), ...base]);
    expect(await h.day({ request: req(), query: { day: 'undated', limit: '4' } })).toMatchObject({ day: 'undated', total: 6, order: 'time' });
  });
  test('a missing or bad day is a 400', async () => {
    const { h } = fresh();
    for (const day of [undefined, '', 'tomorrow', '2026-02-30', 'UNDATED']) expect(await h.day({ request: req(), query: { day } })).toMatchObject({ ok: false, status: 400 });
  });
  test('no key of an answer is one the loader reads for itself (ok, body, output)', async () => {
    const { h } = fresh();
    for (const r of [await h.days({ request: req() }), await h.day({ request: req(), query: { day: '2026-03-01' } }), await h.when({ request: req(), query: { ids: 'a' } })] as any[])
      for (const k of ['ok', 'body', 'output']) expect(k in r).toBe(false);
  });
});

describe('GET when', () => {
  test('the day of the ids asked, nothing for unknown ids or other tenants', async () => {
    const { h } = fresh([{ id: 'a', created: '2026-03-04T10:00:00Z', file: 'plain-a.md' }, { id: 'x', created: '2026-03-05T10:00:00Z', file: 'plain-x.md', tenant: 'acme' }, ...['06', '07', '08', '09'].map((d) => ({ id: `f${d}`, created: `2026-03-${d}T10:00:00Z`, file: `plain-${d}.md` }))]);
    expect(await h.when({ request: req(), query: { ids: 'a, missing,,x' } })).toEqual({ when: { a: '2026-03-04' } });
    expect(await h.when({ request: req(), query: {} })).toEqual({ when: {} });
  });
});
