// The day list must never read a document's text: titles come from the first KB of oracle_fts_content (c1), for the rows
// of one page, by id. These tests read the SQL the handlers actually run (a recording wrapper on a real SQLite).
import { describe, expect, test } from 'bun:test';
import { SORT_LIMIT, SQL, TITLE_HEAD } from '../tt-queries.ts';
import { createHandlers } from '../tt-handlers.ts';
import { memoryDb, recordSql, seed } from './helpers.ts';

const CONTENT = /\bcontent\b/i;   // a word of its own: oracle_fts_content and oracle_document_content do not match (underscores)

function run(n = 3) {
  const db = memoryDb();
  seed(db, Array.from({ length: n }, (_, i) => ({ id: `d${i}`, created: Date.UTC(2026, 2, 1, 0, i) })));
  const sql = recordSql(db);
  const h = createHandlers(() => db as any);
  return { db, sql, h };
}
const req = new Request('http://x/');

describe('the day list never selects the content column', () => {
  test('GET days: no query of the rollup mentions a text column or another table', async () => {
    const { sql, h } = run();
    await h.days({ request: req });
    expect(sql.length).toBeGreaterThan(1);
    for (const s of sql) { expect(s).not.toMatch(CONTENT); expect(s).not.toMatch(/oracle_fts|oracle_document_content|SELECT\s+\*/i); expect(s).toMatch(/FROM oracle_documents/); }
  });

  test('GET day: the document queries read oracle_documents without content; the only text read is substr(c1) of this page, by c0', async () => {
    const { sql, h } = run();
    const r: any = await h.day({ request: req, query: { day: '2026-03-01' } });
    expect(r.docs.length).toBe(3);
    const docQueries = sql.filter((s) => /FROM oracle_documents/.test(s));
    expect(docQueries.length).toBe(2);   // the count and the page
    for (const s of docQueries) { expect(s).not.toMatch(CONTENT); expect(s).not.toMatch(/SELECT\s+\*|oracle_fts|oracle_document_content/i); }
    const titles = sql.filter((s) => /oracle_fts_content/.test(s));
    expect(titles.length).toBe(1);
    expect(titles[0]).toMatch(new RegExp(`substr\\(c1, 1, ${TITLE_HEAD}\\)`));
    expect(titles[0]).toMatch(/WHERE c0 IN \(\?,\?,\?\)/);   // by id, three ids for three rows
    expect(titles[0]).not.toMatch(/oracle_document_content|\bMATCH\b/);
  });

  test('a big day (time order) runs the same kind of queries', async () => {
    const { sql, h } = run(SORT_LIMIT + 1);
    sql.length = 0;
    await h.day({ request: req, query: { day: '2026-03-01', limit: '2' } });
    for (const s of sql.filter((x) => /FROM oracle_documents/.test(x))) expect(s).not.toMatch(CONTENT);
    expect(sql.find((s) => /oracle_fts_content/.test(s))).toMatch(/c0 IN \(\?,\?\)/);   // two ids for a page of two
  });

  test('the SQL constants themselves (what a later edit would change) carry no content column', () => {
    for (const k of ['range', 'rollup', 'count', 'page', 'pageByTime'] as const) expect(SQL[k]).not.toMatch(CONTENT);
    expect(SQL.when(2)).not.toMatch(CONTENT);
    expect(SQL.titles(1)).not.toMatch(CONTENT);
  });

  test('the connection is opened read-only (SQLite refuses a write on it)', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { Database } = await import('bun:sqlite');
    const { tmpdir } = await import('node:os');
    const dir = mkdtempSync(`${tmpdir()}/tt-`);
    try {
      const w = new Database(`${dir}/o.db`); w.exec('CREATE TABLE oracle_documents (id text)'); w.close();
      process.env.ORACLE_DB_PATH = `${dir}/o.db`;
      const { openDb, dbPath } = await import('../tt-db.ts');
      expect(dbPath()).toBe(`${dir}/o.db`);
      expect(() => openDb().exec("INSERT INTO oracle_documents VALUES ('x')")).toThrow(/readonly/i);
      openDb().close();
    } finally { delete process.env.ORACLE_DB_PATH; rmSync(dir, { recursive: true }); }
  });
});

describe('the database path', () => {
  test('ORACLE_DB_PATH, else $ORACLE_DATA_DIR/oracle.db, else ~/.arra-oracle-v2/oracle.db', async () => {
    const { dbPath } = await import('../tt-db.ts');
    expect(dbPath({ ORACLE_DB_PATH: '/a/b.db', ORACLE_DATA_DIR: '/c' })).toBe('/a/b.db');
    expect(dbPath({ ORACLE_DATA_DIR: '/c' })).toBe('/c/oracle.db');
    expect(dbPath({})).toMatch(/\.arra-oracle-v2\/oracle\.db$/);
  });
});
