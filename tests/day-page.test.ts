import { describe, expect, test } from 'bun:test';
import { MAX_IDS, dayPage, whenOf } from '../tt-queries.ts';
import { buildIndex, toIndex } from '../tt-index.ts';
import { at, memoryDb, seed } from './helpers.ts';

const ix = async (db: any, tz = 0) => toIndex(await buildIndex(db, 'default', tz));
const mk = (n: number, day = '2026-03-01') => Array.from({ length: n }, (_, i) => ({ id: `${day}-${String(i).padStart(5, '0')}`, created: at(`${day}T00:00:00Z`) + i * 1000, file: `ψ/${day}_${i}.md` }));

describe('dayPage: a day from the index, its rows fetched by rowid', () => {
  test('the day\'s documents only, with the total and the fields the page needs', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'a', created: '2026-03-01T00:00:00Z', file: 'ψ/2026-03-01_a.md' }, { id: 'b', created: '2026-03-09T09:00:00Z', file: 'ψ/memory/retrospectives/2026-03/01/b.md' }, { id: 'c', created: '2026-03-02T00:00:00Z', file: 'ψ/2026-03-02_c.md' }, { id: 'd', created: '2026-03-03T00:00:00Z', file: 'plain-d.md' }]);
    const p = dayPage(db, await ix(db), 'default', '2026-03-01', 0, 50, 0)!;
    expect(p.total).toBe(2);
    expect(p.docs.map((d) => d.id).sort()).toEqual(['a', 'b']);
    expect(Object.keys(p.docs[0]).sort()).toEqual(['by', 'created_at', 'id', 'project', 'source_file', 'title', 'type']);
    expect(p.docs.map((d) => d.by)).toEqual(['path', 'path']);
    expect(dayPage(db, await ix(db), 'default', '2026-03-03', 0, 50, 0)!.docs[0].by).toBe('created');
  });
  test('pages tile the day with no gap or repeat; a page past the end is empty', async () => {
    const db = memoryDb(); seed(db, mk(120));
    const index = await ix(db);
    const ids = [0, 50, 100].flatMap((o) => dayPage(db, index, 'default', '2026-03-01', 0, 50, o)!.docs.map((d) => d.id));
    expect(ids.length).toBe(120);
    expect(new Set(ids).size).toBe(120);
    expect(dayPage(db, index, 'default', '2026-03-01', 0, 50, 150)!.docs).toEqual([]);
  });
  test('the order of the index is kept: project then time on a day, time on the undated list', async () => {
    const db = memoryDb();
    seed(db, [
      { id: 'z1', project: 'github.com/o/zeta', created: '2026-03-01T01:00:00Z', file: 'ψ/2026-03-01_z.md' }, { id: 'a2', project: 'github.com/o/alpha', created: '2026-03-01T03:00:00Z', file: 'ψ/2026-03-01_a2.md' },
      { id: 'a1', project: 'github.com/o/alpha', created: '2026-03-01T02:00:00Z', file: 'ψ/2026-03-01_a1.md' },
      ...Array.from({ length: 4 }, (_, i) => ({ id: `u${i}`, created: Date.UTC(2026, 7, 20, 9, 30 - i), file: 'plain.md' })),
    ]);
    const index = await ix(db);
    expect(dayPage(db, index, 'default', '2026-03-01', 0, 50, 0)).toMatchObject({ order: 'project', docs: [{ id: 'a1' }, { id: 'a2' }, { id: 'z1' }] });
    expect(dayPage(db, index, 'default', 'undated', 0, 2, 0)).toMatchObject({ day: 'undated', order: 'time', total: 4, docs: [{ id: 'u3', by: 'undated' }, { id: 'u2' }] });
    expect(dayPage(db, index, 'default', 'undated', 0, 2, 2)!.docs.map((d) => d.id)).toEqual(['u1', 'u0']);
  });
  test('the title is the first markdown heading of the text, else the file name, read for this page\'s ids only', async () => {
    const db = memoryDb();
    seed(db, [
      { id: 'h', created: '2026-03-01T01:00:00Z', file: 'ψ/2026-03-01_h.md', text: 'preamble\n\n## The real title ##\n\nbody' },
      { id: 'f', created: '2026-03-01T02:00:00Z', file: 'ψ/memory/learnings/2026-03-01_plain-note.md', text: 'no heading here' },
      { id: 'other', created: '2026-03-02T01:00:00Z', file: 'ψ/2026-03-02_o.md', text: '# Other day' },
    ]);
    const p = dayPage(db, await ix(db), 'default', '2026-03-01', 0, 50, 0)!;
    expect(Object.fromEntries(p.docs.map((d) => [d.id, d.title]))).toEqual({ h: 'The real title', f: '2026-03-01_plain-note.md' });
  });
  test('only the head of a long text is read for a title', async () => {
    const db = memoryDb();
    seed(db, [{ id: 'long', created: '2026-03-01T01:00:00Z', text: `${'x'.repeat(5000)}\n# Too far down`, file: 'a/2026-03-01/c.md' }]);
    expect(dayPage(db, await ix(db), 'default', '2026-03-01', 0, 50, 0)!.docs[0].title).toBe('c.md');
  });
  test('an invalid day is null; a valid day with nothing on it is empty; "undated" with none is empty', async () => {
    const db = memoryDb(); seed(db, mk(2));
    const index = await ix(db);
    for (const bad of ['nope', '', '2026-02-30', 'Undated']) expect(dayPage(db, index, 'default', bad, 0, 50, 0)).toBeNull();
    expect(dayPage(db, index, 'default', '2026-04-01', 0, 50, 0)).toMatchObject({ total: 0, docs: [] });
    expect(dayPage(db, index, 'default', 'undated', 0, 50, 0)).toMatchObject({ total: 0, docs: [] });
  });
  test('a row deleted since the index was built is skipped, not an error', async () => {
    const db = memoryDb(); seed(db, mk(3));
    const index = await ix(db);
    db.exec("DELETE FROM oracle_documents WHERE id = '2026-03-01-00001'");
    expect(dayPage(db, index, 'default', '2026-03-01', 0, 50, 0)!.docs.length).toBe(2);
  });
});

describe('whenOf: the day of a search hit, by the same rule as the index', () => {
  test('path date first, else created_at, else undated; the bulk day comes from the index', async () => {
    const db = memoryDb();
    seed(db, [
      { id: 'path', created: '2026-08-20T10:00:00Z', file: 'ψ/memory/retrospectives/2026-03/04/x.md' }, { id: 'made', created: '2026-03-06T10:00:00Z', file: 'plain-1.md' },
      { id: 'bulk', created: '2026-08-20T10:00:00Z', file: 'plain-2.md' },
      ...Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, created: `2026-08-20T10:0${i}:00Z`, file: 'plain-b.md' })),
      ...['07', '08', '09', '10', '11', '12', '13'].map((d) => ({ id: `s${d}`, created: `2026-03-${d}T10:00:00Z`, file: `plain-${d}.md` })),
    ]);
    const index = await ix(db);
    expect(whenOf(db, index, 'default', 0, ['path', 'made', 'bulk', 'missing'])).toEqual({ path: '2026-03-04', made: '2026-03-06', bulk: 'undated' });
  });
  test('every document is told the day the index put it on', async () => {
    const db = memoryDb();
    seed(db, [...mk(5), ...Array.from({ length: 9 }, (_, i) => ({ id: `u${i}`, created: Date.UTC(2026, 7, 20, 1, i), file: 'plain.md' })), { id: 'x', created: '2026-01-05T00:00:00Z', file: 'plain-x.md' }]);
    const index = await ix(db);
    const told = whenOf(db, index, 'default', 0, [...mk(5).map((d) => d.id), 'u0', 'u8', 'x']);
    for (const [id, day] of Object.entries(told)) {
      const rowid = db.query('SELECT rowid AS r FROM oracle_documents WHERE id = ?').get(id) as any;
      expect(index.lists.get(day)!.includes(rowid.r)).toBe(true);
    }
  });
  test('capped at 100 ids, this tenant only, nothing for no ids', async () => {
    const db = memoryDb();
    seed(db, [...mk(150), { id: 'x', created: '2026-03-01T00:00:00Z', file: 'ψ/2026-03-01_x.md', tenant: 'acme' }]);
    const index = await ix(db);
    expect(Object.keys(whenOf(db, index, 'default', 0, mk(150).map((d) => d.id))).length).toBe(MAX_IDS);
    expect(whenOf(db, index, 'default', 0, ['x'])).toEqual({});
    expect(whenOf(db, index, 'default', 0, [])).toEqual({});
  });
});
