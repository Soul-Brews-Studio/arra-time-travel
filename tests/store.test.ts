// The persisted index: a restart reuses it when count(*) and max(rowid) still match, and rescans when they do not.
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandlers } from '../tt-handlers.ts';
import { cachePath, fileStore } from '../tt-store.ts';
import { memoryDb, recordSql, seed } from './helpers.ts';

const dir = mkdtempSync(join(tmpdir(), 'tt-store-'));
afterAll(() => rmSync(dir, { recursive: true }));
const req = new Request('http://x/');
const scans = (sql: string[]) => sql.filter((s) => /NOT INDEXED/.test(s)).length;
const docs = Array.from({ length: 8 }, (_, i) => ({ id: `d${i}`, created: `2026-03-0${i + 1}T10:00:00Z`, file: `ψ/2026-03-0${i + 1}_x.md` }));

function boot(db: any, file: string, o: object = {}) {   // a "server start": new handlers, same database, same file
  return createHandlers(() => db, { store: fileStore(file), ...o });
}

describe('the persisted index', () => {
  test('the first start scans and writes the file; a restart reads it and does not scan', async () => {
    const db = memoryDb(); seed(db, docs);
    const sql = recordSql(db), file = join(dir, 'a.json');
    const first: any = await boot(db, file).days({ request: req });
    expect(scans(sql)).toBeGreaterThan(0);
    expect(existsSync(file)).toBe(true);
    const before = scans(sql);
    const second: any = await boot(db, file).days({ request: req });   // restart
    expect(scans(sql)).toBe(before);
    expect(second.days).toEqual(first.days);
    expect(second.undated).toEqual(first.undated);
  });
  test('a document added (count and max rowid change) makes the next start rescan, and the file is replaced', async () => {
    const db = memoryDb(); seed(db, docs);
    const sql = recordSql(db), file = join(dir, 'b.json');
    await boot(db, file).days({ request: req });
    seed(db, [{ id: 'new', created: '2026-04-01T10:00:00Z', file: 'ψ/2026-04-01_new.md' }]);
    const before = scans(sql);
    const r: any = await boot(db, file).days({ request: req });
    expect(scans(sql)).toBeGreaterThan(before);
    expect(r.total).toBe(9);
    const again = scans(sql);
    expect(((await boot(db, file).days({ request: req })) as any).total).toBe(9);
    expect(scans(sql)).toBe(again);   // and the new file is reused
  });
  test('a delete changes the count, a delete plus an insert changes max(rowid): both rescan', async () => {
    const db = memoryDb(); seed(db, docs);
    const sql = recordSql(db), file = join(dir, 'c.json');
    await boot(db, file).days({ request: req });
    db.exec("DELETE FROM oracle_documents WHERE id = 'd0'");
    let n = scans(sql);
    expect(((await boot(db, file).days({ request: req })) as any).total).toBe(7);
    expect(scans(sql)).toBeGreaterThan(n);
    seed(db, [{ id: 'swap', created: '2026-05-01T10:00:00Z', file: 'ψ/2026-05-01_s.md' }]);   // 7 -> 8 documents, max rowid up
    db.exec("DELETE FROM oracle_documents WHERE id = 'd1'");                                    // 8 -> 7: same count as the file, new max rowid
    n = scans(sql);
    expect(((await boot(db, file).days({ request: req })) as any).days.some((d: any) => d.day === '2026-05-01')).toBe(true);
    expect(scans(sql)).toBeGreaterThan(n);
  });
  test('the file is keyed by tenant, zone and rule too: another zone or tenant does not reuse it', async () => {
    const db = memoryDb(); seed(db, [...docs, { id: 'ac', created: '2026-03-01T10:00:00Z', file: 'ψ/2026-03-01_a.md', tenant: 'acme' }]);
    const sql = recordSql(db), file = join(dir, 'd.json');
    await boot(db, file).days({ request: req });
    let n = scans(sql);
    await boot(db, file).days({ request: req, config: { tzOffsetMinutes: 420 } });
    expect(scans(sql)).toBeGreaterThan(n);
    n = scans(sql);
    await boot(db, file).days({ request: new Request('http://x/', { headers: { 'x-oracle-tenant': 'acme' } }) });
    expect(scans(sql)).toBeGreaterThan(n);
    n = scans(sql);
    await boot(db, file).days({ request: req });                                     // the first entry is still there
    await boot(db, file).days({ request: req, config: { tzOffsetMinutes: 420 } });   // and the second
    expect(scans(sql)).toBe(n);
    await boot(db, file, { fraction: 0.5 }).days({ request: req });                  // another bulk fraction is another rule
    expect(scans(sql)).toBeGreaterThan(n);
  });
  test('a corrupt, empty or foreign file is ignored and rebuilt; a folder that cannot be written costs only the rescan', async () => {
    const db = memoryDb(); seed(db, docs);
    for (const [name, body] of [['e1.json', '{not json'], ['e2.json', ''], ['e3.json', JSON.stringify({ v: 99, entries: {} })], ['e4.json', JSON.stringify({ v: 1, entries: { 'default|0': { key: { count: 8 } } } })]]) {
      const file = join(dir, name); writeFileSync(file, body);
      expect(((await boot(db, file).days({ request: req })) as any).total).toBe(8);
    }
    expect(((await boot(db, join(dir, 'no', 'such', 'f.json')).days({ request: req })) as any).total).toBe(8);   // the folder is created
    const blocked = join(dir, 'blocked'); writeFileSync(blocked, 'a file where a folder should be');
    expect(((await boot(db, join(blocked, 'f.json')).days({ request: req })) as any).total).toBe(8);   // cannot be written: not an error
  });
  test('the file is JSON with the key, the rollup, the rowid lists and the file runs, and no document text', async () => {
    const db = memoryDb(); seed(db, docs.map((d, i) => ({ ...d, text: `SECRET-BODY-${i}` })));
    const file = join(dir, 'f.json');
    await boot(db, file).days({ request: req });
    const raw = readFileSync(file, 'utf8'), f = JSON.parse(raw);
    expect(f.v).toBe(1);
    expect(Object.keys(f.entries)).toEqual(['default|0']);
    expect(Object.keys(f.entries['default|0']).sort()).toEqual(['key', 'lists', 'rollup', 'sizes']);
    expect(f.entries['default|0'].key).toMatchObject({ tenant: 'default', tz: 0, count: 8 });
    expect(raw).not.toContain('SECRET-BODY');
  });
  test('the index file lives beside the database (or ORACLE_DATA_DIR), unless TIME_TRAVEL_CACHE says otherwise', () => {
    expect(cachePath('/data/arra/oracle.db', {})).toBe('/data/arra/time-travel-index.json');
    expect(cachePath('/data/arra/oracle.db', { ORACLE_DATA_DIR: '/other' })).toBe('/other/time-travel-index.json');
    expect(cachePath('/data/arra/oracle.db', { ORACLE_DATA_DIR: '/other', TIME_TRAVEL_CACHE: '/x/y.json' })).toBe('/x/y.json');
  });
});
