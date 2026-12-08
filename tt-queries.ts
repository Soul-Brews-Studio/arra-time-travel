// tt-queries.ts: the SQL of time-travel. Every query is read-only and takes a bun:sqlite Database (or anything with
// .query(sql).all(...params)). The day list never touches a text column: titles come from oracle_fts_content (c0 =
// document id, c1 = text) for the rows of ONE page, by id, and only the first TITLE_HEAD characters of each.
import { titleOf } from './tt-title.mjs';

export interface Db { query(sql: string): { all(...p: unknown[]): any[] } }
export const TITLE_HEAD = 1000;
export const MAX_IDS = 100;
export const SORT_LIMIT = 5000;     // a day with more rows than this is paged in time order: sorting 500k rows per page costs ~1 s
const DAY_MS = 86_400_000;
const CHUNK_DAYS = 14;               // rollup window: the event loop is released between windows
const SANE_MIN = Date.UTC(2000, 0, 1), SANE_MAX = Date.UTC(2100, 0, 1);   // a created_at outside is a bad row, not a day

export const SQL = {
  range: `SELECT MIN(created_at) AS lo, MAX(created_at) AS hi FROM oracle_documents WHERE tenant_id = ? AND created_at >= ? AND created_at < ?`,
  rollup: `SELECT strftime('%Y-%m-%d', created_at / 1000 + ?, 'unixepoch') AS day, type, COALESCE(project, '') AS project, COUNT(*) AS n
    FROM oracle_documents WHERE tenant_id = ? AND created_at >= ? AND created_at < ? GROUP BY day, type, project`,
  count: `SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = ? AND created_at >= ? AND created_at < ?`,
  page: `SELECT id, type, COALESCE(project, '') AS project, source_file, created_at FROM oracle_documents
    WHERE tenant_id = ? AND created_at >= ? AND created_at < ? ORDER BY project, created_at, id LIMIT ? OFFSET ?`,
  pageByTime: `SELECT id, type, COALESCE(project, '') AS project, source_file, created_at FROM oracle_documents
    WHERE tenant_id = ? AND created_at >= ? AND created_at < ? ORDER BY created_at, id LIMIT ? OFFSET ?`,
  titles: (n: number) => `SELECT c0 AS id, substr(c1, 1, ${TITLE_HEAD}) AS head FROM oracle_fts_content WHERE c0 IN (${Array(n).fill('?').join(',')})`,
  when: (n: number) => `SELECT id, created_at FROM oracle_documents WHERE tenant_id = ? AND id IN (${Array(n).fill('?').join(',')})`,
};

/** [start, end) in epoch ms of local day `YYYY-MM-DD` in a zone `offsetMin` minutes east of UTC; null if not a real date. */
export function dayBounds(day: string, offsetMin: number): [number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  if (new Date(utc).toISOString().slice(0, 10) !== day) return null;
  const start = utc - offsetMin * 60_000;
  return [start, start + DAY_MS];
}

export interface DayRow { day: string; total: number; types: Record<string, number>; projects: Array<[number, number]> }
export interface Rollup { total: number; first: string | null; last: string | null; projects: string[]; days: DayRow[] }

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** One row per day with documents: total, per type, per project (indexes into `projects`). Walks the index window by
 *  window and yields between windows, so a 500k-row GROUP BY never holds the server's single thread for its whole run. */
export async function rollupDays(db: Db, tenant: string, offsetMin: number): Promise<Rollup> {
  const r = db.query(SQL.range).all(tenant, SANE_MIN, SANE_MAX)[0];
  const days = new Map<string, DayRow>(), pIndex = new Map<string, number>(), projects: string[] = [];
  if (r?.lo != null) {
    for (let at = r.lo - ((r.lo + offsetMin * 60_000) % DAY_MS + DAY_MS) % DAY_MS; at <= r.hi; at += CHUNK_DAYS * DAY_MS) {
      for (const row of db.query(SQL.rollup).all(offsetMin * 60, tenant, Math.max(at, SANE_MIN), Math.min(at + CHUNK_DAYS * DAY_MS, SANE_MAX))) {
        let d = days.get(row.day);
        if (!d) days.set(row.day, d = { day: row.day, total: 0, types: {}, projects: [] });
        d.total += row.n; d.types[row.type] = (d.types[row.type] ?? 0) + row.n;
        let p = pIndex.get(row.project);
        if (p === undefined) { p = projects.length; pIndex.set(row.project, p); projects.push(row.project); }
        const hit = d.projects.find((x) => x[0] === p);
        if (hit) hit[1] += row.n; else d.projects.push([p, row.n]);
      }
      await tick();
    }
  }
  const list = [...days.values()].sort((a, b) => (a.day < b.day ? -1 : 1));
  return { total: list.reduce((s, d) => s + d.total, 0), first: list[0]?.day ?? null, last: list.at(-1)?.day ?? null, projects, days: list };
}

export interface DayDoc { id: string; type: string; project: string; source_file: string; title: string; created_at: number }

/** One page of a day: the rows come from oracle_documents alone (index range on tenant_id, created_at); titles are read
 *  for these rows only. Ordered by project then time, so a project's rows stay together across pages; a day bigger than
 *  SORT_LIMIT is walked in index (time) order instead, and says so in `order`. */
export function dayPage(db: Db, tenant: string, day: string, offsetMin: number, limit: number, offset: number) {
  const b = dayBounds(day, offsetMin);
  if (!b) return null;
  const total = db.query(SQL.count).all(tenant, b[0], b[1])[0]?.n ?? 0;
  const order = total > SORT_LIMIT ? 'time' : 'project';
  const rows = total ? db.query(order === 'time' ? SQL.pageByTime : SQL.page).all(tenant, b[0], b[1], limit, offset) : [];
  const heads = new Map<string, string>();
  if (rows.length) for (const t of db.query(SQL.titles(rows.length)).all(...rows.map((r) => r.id))) heads.set(t.id, t.head);
  const docs: DayDoc[] = rows.map((r) => ({ id: r.id, type: r.type, project: r.project, source_file: r.source_file, created_at: r.created_at, title: titleOf(heads.get(r.id), r.source_file) }));
  return { day, tz: offsetMin, total, limit, offset, order, docs };
}

/** created_at of up to MAX_IDS documents, by id (primary key): the dates of a search's hits. */
export function whenOf(db: Db, tenant: string, ids: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  const list = [...new Set(ids)].slice(0, MAX_IDS);
  if (list.length) for (const r of db.query(SQL.when(list.length)).all(tenant, ...list)) out[r.id] = r.created_at;
  return out;
}
