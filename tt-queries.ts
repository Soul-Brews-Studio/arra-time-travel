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

/** A file is a run of documents with one source_file (each chunk of a file is its own document): `id` is its first chunk,
 *  `ids` its chunks (the first MAX_CHUNKS), `chunks` how many there are on this day. */
export interface DayDoc { id: string; ids: string[]; chunks: number; type: string; project: string; source_file: string; title: string; created_at: number; by: 'path' | 'created' | 'undated' }
export const MAX_CHUNKS = 100;
const BATCH = 500;   // ids per IN (...): far under SQLite's variable limit

/** `day` is YYYY-MM-DD or 'undated'; null when it is neither. One page of FILES (limit and offset count files), in the index's
 *  order (project then time; undated: time); `total` counts documents, `files` the files of the day. */
export function dayPage(db: Db, index: Index, tenant: string, day: string, tz: number, limit: number, offset: number) {
  if (day !== UNDATED && parseDay(day) === null) return null;
  const list = index.lists.get(day), runs = index.files.get(day);
  const picked: number[][] = [];   // the rowids of each file on this page
  for (let g = offset; runs && list && g < Math.min(runs.sizes.length, offset + limit); g++) picked.push(Array.from(list.subarray(runs.starts[g], runs.starts[g] + Math.min(runs.sizes[g], MAX_CHUNKS))));
  const all = picked.flat(), got = new Map<number, any>();
  for (let i = 0; i < all.length; i += BATCH) for (const r of db.query(SQL.rows(Math.min(BATCH, all.length - i))).all(tenant, ...all.slice(i, i + BATCH))) got.set(r.rid, r);
  const files = picked.map((rids, g) => ({ rows: rids.map((r) => got.get(r)).filter(Boolean), chunks: runs!.sizes[offset + g] })).filter((f) => f.rows.length);
  const heads = new Map<string, string>();
  if (files.length) for (const t of db.query(SQL.titles(files.length)).all(...files.map((f) => f.rows[0].id))) heads.set(t.id, t.head);
  const docs: DayDoc[] = files.map(({ rows, chunks }) => {
    const r = rows[0];
    return {
      id: r.id, ids: rows.map((x) => x.id), chunks, type: r.type, project: r.project, source_file: r.source_file, created_at: r.created_at, title: titleOf(heads.get(r.id), r.source_file),
      by: day === UNDATED ? 'undated' : pathDay(r.source_file) !== null ? 'path' : 'created',
    };
  });
  return { day, tz, total: list?.length ?? 0, files: runs?.sizes.length ?? 0, limit, offset, order: day === UNDATED ? 'time' : 'project', docs };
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
