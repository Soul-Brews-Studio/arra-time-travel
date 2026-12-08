// tt-queries.ts: the reads behind /day and /when. They read the day index (tt-index.ts) for which rows, then fetch those rows
// by rowid. Never the text: titles come from oracle_fts_content (c0 = document id, c1 = text), the first TITLE_HEAD characters,
// for the rows of ONE page, by id.
import { UNDATED, createdDay, dayStr, parseDay, pathDay, placeDay } from './tt-dates.ts';
import type { Db, Index } from './tt-index.ts';
import { titleOf } from './tt-title.mjs';

export const TITLE_HEAD = 1000, MAX_IDS = 100;
const marks = (n: number) => Array(n).fill('?').join(',');

export const SQL = {
  rows: (n: number) => `SELECT rowid AS rid, id, type, COALESCE(project, '') AS project, source_file, created_at FROM oracle_documents WHERE tenant_id = ? AND rowid IN (${marks(n)})`,
  titles: (n: number) => `SELECT c0 AS id, substr(c1, 1, ${TITLE_HEAD}) AS head FROM oracle_fts_content WHERE c0 IN (${marks(n)})`,
  when: (n: number) => `SELECT id, source_file, created_at FROM oracle_documents WHERE tenant_id = ? AND id IN (${marks(n)})`,
};

export interface DayDoc { id: string; type: string; project: string; source_file: string; title: string; created_at: number; by: 'path' | 'created' | 'undated' }

/** `day` is YYYY-MM-DD or 'undated'; null when it is neither. One page, in the index's order (project then time; undated: time). */
export function dayPage(db: Db, index: Index, tenant: string, day: string, tz: number, limit: number, offset: number) {
  if (day !== UNDATED && parseDay(day) === null) return null;
  const list = index.lists.get(day);
  const rids = list ? Array.from(list.subarray(offset, offset + limit)) : [];
  const got = rids.length ? new Map(db.query(SQL.rows(rids.length)).all(tenant, ...rids).map((r) => [r.rid, r])) : new Map();
  const rows = rids.map((r) => got.get(r)).filter(Boolean);
  const heads = new Map<string, string>();
  if (rows.length) for (const t of db.query(SQL.titles(rows.length)).all(...rows.map((r) => r.id))) heads.set(t.id, t.head);
  const docs: DayDoc[] = rows.map((r) => ({
    id: r.id, type: r.type, project: r.project, source_file: r.source_file, created_at: r.created_at, title: titleOf(heads.get(r.id), r.source_file),
    by: day === UNDATED ? 'undated' : pathDay(r.source_file) !== null ? 'path' : 'created',
  }));
  return { day, tz, total: list?.length ?? 0, limit, offset, order: day === UNDATED ? 'time' : 'project', docs };
}

/** The day each of up to MAX_IDS documents is placed on ('YYYY-MM-DD' or 'undated'), by the same rule as the index. */
export function whenOf(db: Db, index: Index, tenant: string, tz: number, ids: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  const list = [...new Set(ids)].slice(0, MAX_IDS);
  if (list.length) for (const r of db.query(SQL.when(list.length)).all(tenant, ...list)) {
    const d = placeDay(pathDay(r.source_file), createdDay(r.created_at, tz), index.bulk);
    out[r.id] = d === null ? UNDATED : dayStr(d);
  }
  return out;
}
