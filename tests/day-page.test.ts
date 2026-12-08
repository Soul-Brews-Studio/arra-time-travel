import { describe, expect, test } from 'bun:test';
import { SORT_LIMIT, dayBounds, dayPage, whenOf } from '../tt-queries.ts';
import { at, memoryDb, seed } from './helpers.ts';

const mk = (n: number, day = '2026-03-01') => Array.from({ length: n }, (_, i) => ({ id: `${day}-${String(i).padStart(5, '0')}`, created: at(`${day}T00:00:00Z`) + i * 1000 }));

describe('dayBounds', () => {
  test('a day is [start, start + 24 h) in the zone; a bad date is null', () => {
    expect(dayBounds('2026-03-01', 0)).toEqual([at('2026-03-01T00:00:00Z'), at('2026-03-02T00:00:00Z')]);
    expect(dayBounds('2026-03-01', 420)).toEqual([at('2026-02-28T17:00:00Z'), at('2026-03-01T17:00:00Z')]);
    for (const bad of ['', '2026-02-30', '2026-13-01', '26-03-01', '2026-3-1', 'x']) expect(dayBounds(bad, 0)).toBeNull();
  });
});

describe('dayPage', () => {
  test('returns the day\'s documents only, with total, and the edge instants land on the right side', () => {
    const db = memoryDb();
    seed(db, [{ id: 'before', created: '2026-02-28T23:59:59.999Z' }, { id: 'first', created: '2026-03-01T00:00:00.000Z' }, { id: 'last', created: '2026-03-01T23:59:59.999Z' }, { id: 'after', created: '2026-03-02T00:00:00.000Z' }]);
    const p = dayPage(db, 'default', '2026-03-01', 0, 50, 0)!;
    expect(p.total).toBe(2);
    expect(p.docs.map((d) => d.id).sort()).toEqual(['first', 'last']);
    expect(Object.keys(p.docs[0]).sort()).toEqual(['created_at', 'id', 'project', 'source_file', 'title', 'type']);
  });

  test('pages with limit and offset; the pages tile the day with no gap or repeat', () => {
    const db = memoryDb();
    seed(db, mk(120));
    const ids = [0, 50, 100].flatMap((o) => dayPage(db, 'default', '2026-03-01', 0, 50, o)!.docs.map((d) => d.id));
    expect(ids.length).toBe(120);
    expect(new Set(ids).size).toBe(120);
    expect(dayPage(db, 'default', '2026-03-01', 0, 50, 150)!.docs).toEqual([]);
  });

  test('a small day is ordered by project, then time, so a project\'s rows stay together across pages', () => {
    const db = memoryDb();
    seed(db, [
      { id: 'z1', project: 'github.com/o/zeta', created: '2026-03-01T01:00:00Z' }, { id: 'a2', project: 'github.com/o/alpha', created: '2026-03-01T03:00:00Z' },
      { id: 'a1', project: 'github.com/o/alpha', created: '2026-03-01T02:00:00Z' }, { id: 'n1', project: null, created: '2026-03-01T00:30:00Z' },
    ]);
    const p = dayPage(db, 'default', '2026-03-01', 0, 50, 0)!;
    expect(p.order).toBe('project');
    expect(p.docs.map((d) => d.id)).toEqual(['n1', 'a1', 'a2', 'z1']);   // '' (no project) sorts first
  });

  test(`a day over ${SORT_LIMIT} rows is paged in time order (and says so)`, () => {
    const db = memoryDb();
    seed(db, mk(SORT_LIMIT + 1));
    const p = dayPage(db, 'default', '2026-03-01', 0, 3, 0)!;
    expect([p.order, p.total]).toEqual(['time', SORT_LIMIT + 1]);
    expect(p.docs.map((d) => d.id)).toEqual(['2026-03-01-00000', '2026-03-01-00001', '2026-03-01-00002']);
  });

  test('the title is the first markdown heading of the text, else the file name, read for this page\'s ids only', () => {
    const db = memoryDb();
    seed(db, [
      { id: 'h', created: '2026-03-01T01:00:00Z', text: 'preamble\n\n## The real title ##\n\nbody' },
      { id: 'f', created: '2026-03-01T02:00:00Z', text: 'no heading here', file: 'ψ/memory/learnings/2026-03-01_plain-note.md' },
      { id: 'other', created: '2026-03-02T01:00:00Z', text: '# Other day' },
    ]);
    const p = dayPage(db, 'default', '2026-03-01', 0, 50, 0)!;
    expect(Object.fromEntries(p.docs.map((d) => [d.id, d.title]))).toEqual({ h: 'The real title', f: '2026-03-01_plain-note.md' });
  });

  test('only the head of a long text is read for a title', () => {
    const db = memoryDb();
    seed(db, [{ id: 'long', created: '2026-03-01T01:00:00Z', text: `${'x'.repeat(5000)}\n# Too far down`, file: 'a/b/c.md' }]);
    expect(dayPage(db, 'default', '2026-03-01', 0, 50, 0)!.docs[0].title).toBe('c.md');
  });

  test('another tenant\'s rows are not in the page; an invalid day is null; an empty day is empty', () => {
    const db = memoryDb();
    seed(db, [{ id: 'mine', created: '2026-03-01T01:00:00Z' }, { id: 'theirs', created: '2026-03-01T02:00:00Z', tenant: 'acme' }]);
    expect(dayPage(db, 'default', '2026-03-01', 0, 50, 0)!.docs.map((d) => d.id)).toEqual(['mine']);
    expect(dayPage(db, 'acme', '2026-03-01', 0, 50, 0)!.docs.map((d) => d.id)).toEqual(['theirs']);
    expect(dayPage(db, 'default', 'nope', 0, 50, 0)).toBeNull();
    expect(dayPage(db, 'default', '2026-04-01', 0, 50, 0)).toMatchObject({ total: 0, docs: [] });
  });
});

describe('whenOf', () => {
  test('created_at by id, for this tenant, capped at 100 ids', () => {
    const db = memoryDb();
    seed(db, [...mk(150), { id: 'x', created: 5_000_000_000_000 - 1, tenant: 'acme' }]);
    const ids = mk(150).map((d) => d.id);
    expect(Object.keys(whenOf(db, 'default', ids)).length).toBe(100);
    expect(whenOf(db, 'default', [ids[0], 'missing', ids[0]])).toEqual({ [ids[0]]: mk(1)[0].created });
    expect(whenOf(db, 'default', ['x'])).toEqual({});
    expect(whenOf(db, 'default', [])).toEqual({});
  });
});
