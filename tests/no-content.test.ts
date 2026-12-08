// The day list must never read a document's text: titles come from the first KB of oracle_fts_content (c1), for the rows
// of one page, by id. These tests read the SQL the handlers actually run (a recording wrapper on a real SQLite).
import { describe, expect, test } from 'bun:test';
import { SQL as INDEX_SQL } from '../tt-index.ts';
import { SQL, TITLE_HEAD } from '../tt-queries.ts';
import { createHandlers } from '../tt-handlers.ts';
import { memoryDb, recordSql, seed } from './helpers.ts';

const CONTENT = /\bcontent\b/i;   // a word of its own: oracle_fts_content and oracle_document_content do not match (underscores)

function run(n = 3) {
  const db = memoryDb();
  seed(db, Array.from({ length: n }, (_, i) => ({ id: `d${i}`, created: Date.UTC(2026, 2, 1, 0, i), file: `ψ/2026-03-01_${i}.md` })));
  const sql = recordSql(db);
  const h = createHandlers(() => db as any);
  return { db, sql, h };
}
const req = new Request('http://x/');

describe('the day list never selects the content column', () => {
  test('GET days: the scan reads rowid, source_file, created_at, type and project of oracle_documents and nothing else', async () => {
    const { sql, h } = run();
    await h.days({ request: req });
    expect(sql.length).toBeGreaterThan(1);
    for (const s of sql) { expect(s).not.toMatch(CONTENT); expect(s).not.toMatch(/oracle_fts|oracle_document_content|SELECT\s+\*/i); expect(s).toMatch(/FROM oracle_documents/); }
    const scan = sql.find((s) => /NOT INDEXED/.test(s))!;
    expect(scan).toMatch(/SELECT rowid AS rid, source_file, created_at, type, COALESCE\(project, ''\) AS project FROM/);
  });

  test('GET day: the rows are read by rowid without content; the only text read is substr(c1) of this page, by c0', async () => {
    const { sql, h } = run();
    const r: any = await h.day({ request: req, query: { day: '2026-03-01' } });
    expect(r.docs.length).toBe(3);
    sql.length = 0;
    await h.day({ request: req, query: { day: '2026-03-01' } });   // the index is held: nothing but this page's queries
    const rows = sql.filter((s) => /rowid IN/.test(s));
    expect(rows.length).toBe(1);
    expect(rows[0]).not.toMatch(CONTENT);
    expect(rows[0]).not.toMatch(/SELECT\s+\*|oracle_fts|oracle_document_content/i);
    const titles = sql.filter((s) => /oracle_fts_content/.test(s));
    expect(titles.length).toBe(1);
    expect(titles[0]).toMatch(new RegExp(`substr\\(c1, 1, ${TITLE_HEAD}\\)`));
    expect(titles[0]).toMatch(/WHERE c0 IN \(\?,\?,\?\)/);   // by id, three ids for three rows
    expect(titles[0]).not.toMatch(/oracle_document_content|\bMATCH\b/);
  });

  test('GET when reads source_file and created_at by id, nothing else', async () => {
    const { sql, h } = run();
    await h.day({ request: req, query: { day: '2026-03-01' } });
    sql.length = 0;
    await h.when({ request: req, query: { ids: 'd0,d1' } });
    expect(sql.length).toBe(1);
    expect(sql[0]).toMatch(/SELECT id, source_file, created_at FROM oracle_documents/);
    expect(sql[0]).not.toMatch(CONTENT);
  });

  test('the SQL constants themselves (what a later edit would change) carry no content column', () => {
    for (const k of ['key', 'scan'] as const) expect(INDEX_SQL[k]).not.toMatch(CONTENT);
    expect(SQL.rows(2)).not.toMatch(CONTENT);
    expect(SQL.when(2)).not.toMatch(CONTENT);
    expect(SQL.titles(1)).not.toMatch(CONTENT);
  });

  test('the scan walks the table by rowid, not an index: the planner never sorts the tenant again per chunk', () => {
    const { db } = run();
    const plan = (db.query(`EXPLAIN QUERY PLAN ${INDEX_SQL.scan}`).all('default', 0, 10) as any[]).map((r) => r.detail).join(' | ');
    expect(plan).toBe('SEARCH oracle_documents USING INTEGER PRIMARY KEY (rowid>?)');   // a range of the table itself: no index, no sort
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
