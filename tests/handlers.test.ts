import { describe, expect, test } from 'bun:test';
import { createHandlers } from '../tt-handlers.ts';
import { memoryDb, recordSql, seed } from './helpers.ts';

const fresh = (docs = [{ id: 'a', created: '2026-03-01T10:00:00Z' }, { id: 'b', created: '2026-03-02T10:00:00Z', type: 'retro' }] as any[]) => {
  const db = memoryDb(); seed(db, docs);
  const sql = recordSql(db);
  let t = 1_000_000;
  const h = createHandlers(() => db as any, () => t);
  return { db, sql, h, tick: (ms: number) => { t += ms; } };
};
const req = (headers: Record<string, string> = {}) => new Request('http://x/', { headers });
const rollups = (sql: string[]) => sql.filter((s) => /GROUP BY/.test(s)).length;

describe('GET days', () => {
  test('answers the rollup with the zone and the totals', async () => {
    const { h } = fresh();
    const r: any = await h.days({ request: req(), config: {} });
    expect([r.tenant, r.tz, r.total, r.first, r.last]).toEqual(['default', 0, 2, '2026-03-01', '2026-03-02']);
    expect(r.days.map((d: any) => d.types)).toEqual([{ learning: 1 }, { retro: 1 }]);
  });
  test('is cached for 5 minutes, then computed again', async () => {
    const { h, sql, tick } = fresh();
    await h.days({ request: req() });
    const first = rollups(sql);
    expect(first).toBeGreaterThan(0);
    tick(4 * 60_000 + 59_000); await h.days({ request: req() });
    expect(rollups(sql)).toBe(first);
    tick(2_000); await h.days({ request: req() });
    expect(rollups(sql)).toBeGreaterThan(first);
  });
  test('concurrent first calls share one computation', async () => {
    const { h, sql } = fresh();
    const [a, b, c]: any[] = await Promise.all([h.days({ request: req() }), h.days({ request: req() }), h.days({ request: req() })]);
    expect(b).toBe(a); expect(c).toBe(a);
    const one = rollups(sql);
    await h.days({ request: req() });
    expect(rollups(sql)).toBe(one);
  });
  test('the cache is per tenant and per zone', async () => {
    const { h, sql } = fresh([{ id: 'a', created: '2026-03-01T10:00:00Z' }, { id: 'b', created: '2026-03-01T20:00:00Z', tenant: 'acme' }]);
    const d: any = await h.days({ request: req() });
    const acme: any = await h.days({ request: req({ 'x-oracle-tenant': 'acme' }) });
    const bkk: any = await h.days({ request: req(), config: { tzOffsetMinutes: 420 } });
    expect([d.total, acme.total, acme.tenant, bkk.tz]).toEqual([1, 1, 'acme', 420]);
    expect(bkk.days[0].day).toBe('2026-03-01');
    expect(rollups(sql)).toBeGreaterThanOrEqual(3);
  });
  test('a failure is an error, is not cached, and the next call retries', async () => {
    let fail = true;
    const db = memoryDb(); seed(db, [{ id: 'a', created: '2026-03-01T10:00:00Z' }]);
    const h = createHandlers(() => { if (fail) throw new Error('db gone'); return db as any; });
    await expect(h.days({ request: req() })).rejects.toThrow('db gone');
    fail = false;
    expect(((await h.days({ request: req() })) as any).total).toBe(1);
  });
  test('a bad tenant header is a 400, and the tenant is never put into SQL text', async () => {
    const { h, sql } = fresh();
    for (const t of ["x'; DROP TABLE oracle_documents; --", 'a b', 'é', 'x'.repeat(65)]) expect(await h.days({ request: req({ 'x-oracle-tenant': t }) })).toMatchObject({ ok: false, status: 400 });
    expect(sql.length).toBe(0);
  });
  test('the zone comes from config, else TIME_TRAVEL_TZ_OFFSET_MINUTES, and an absurd value is UTC', async () => {
    const { h } = fresh([{ id: 'a', created: '2026-03-01T20:00:00Z' }]);
    expect(((await h.days({ request: req(), config: { tzOffsetMinutes: 'x' } })) as any).tz).toBe(0);
    expect(((await h.days({ request: req(), config: { tzOffsetMinutes: 99999 } })) as any).tz).toBe(0);
    process.env.TIME_TRAVEL_TZ_OFFSET_MINUTES = '420';
    try { expect(((await h.days({ request: req(), config: {} })) as any).days[0].day).toBe('2026-03-02'); } finally { delete process.env.TIME_TRAVEL_TZ_OFFSET_MINUTES; }
  });
});

describe('GET day', () => {
  test('limit defaults to 50 and is clamped to 200; offset is not negative', async () => {
    const docs = Array.from({ length: 260 }, (_, i) => ({ id: `d${String(i).padStart(3, '0')}`, created: Date.UTC(2026, 2, 1, 0, 0, i) }));
    const { h } = fresh(docs);
    const q = (query: object) => h.day({ request: req(), query }) as any;
    expect(q({ day: '2026-03-01' }).docs.length).toBe(50);
    expect(q({ day: '2026-03-01', limit: '9999' }).docs.length).toBe(200);
    expect(q({ day: '2026-03-01', limit: '0' }).limit).toBe(1);
    expect(q({ day: '2026-03-01', limit: 'abc' }).limit).toBe(50);
    expect(q({ day: '2026-03-01', offset: '-5' }).offset).toBe(0);
    expect(q({ day: '2026-03-01', offset: '250', limit: '50' }).docs.length).toBe(10);
  });
  test('a missing or bad day is a 400', async () => {
    const { h } = fresh();
    for (const day of [undefined, '', 'tomorrow', '2026-02-30']) expect(await h.day({ request: req(), query: { day } })).toMatchObject({ ok: false, status: 400 });
  });
  test('no key of an answer is one the loader reads for itself (ok, body, output)', async () => {
    const { h } = fresh();
    for (const r of [await h.days({ request: req() }), h.day({ request: req(), query: { day: '2026-03-01' } }), h.when({ request: req(), query: { ids: 'a' } })] as any[])
      for (const k of ['ok', 'body', 'output']) expect(k in r).toBe(false);
  });
});

describe('GET when', () => {
  test('dates of the ids asked, nothing for unknown ids or other tenants', async () => {
    const { h } = fresh([{ id: 'a', created: 1000 + 1_700_000_000_000 }, { id: 'x', created: 5 + 1_700_000_000_000, tenant: 'acme' }]);
    expect(h.when({ request: req(), query: { ids: 'a, missing,,x' } })).toEqual({ when: { a: 1_700_000_001_000 } });
    expect(h.when({ request: req(), query: {} })).toEqual({ when: {} });
  });
});
