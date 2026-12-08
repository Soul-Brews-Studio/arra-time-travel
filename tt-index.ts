// tt-index.ts: the day index. One pass over `rowid, source_file, created_at, type, project` of every document (never the
// text), in chunks of 20,000 rows with the event loop released between them, places each document on a day (tt-dates.ts) and
// keeps, per day, the counts and the rowids in display order. /days, /day and /when answer from it; tt-store.ts persists it.
import { UNDATED, bulkDays, createdDay, dayStr, parseDay, pathDay, placeDay } from './tt-dates.ts';

export interface Db { query(sql: string): { all(...p: unknown[]): any[] } }
export const VERSION = 2, BULK_FRACTION = 0.25, CHUNK = 20_000;

export const SQL = {
  key: `SELECT COUNT(*) AS n, MAX(rowid) AS m FROM oracle_documents WHERE tenant_id = ?`,
  // NOT INDEXED: a plain walk of the table by rowid. With an index the planner sorts the whole tenant again for every chunk.
  scan: `SELECT rowid AS rid, source_file, created_at, type, COALESCE(project, '') AS project FROM oracle_documents NOT INDEXED
    WHERE tenant_id = ? AND rowid > ? ORDER BY rowid LIMIT ?`,
};

export interface Key { v: number; tenant: string; tz: number; fraction: number; count: number; maxRowid: number | null }
/** `projects`: [project index, documents, files]. A file is a run of documents with one source_file: each chunk of a file is its own document. */
export type ProjectCount = [number, number, number];
export interface DayRow { day: string; total: number; files: number; types: Record<string, number>; projects: ProjectCount[] }
export interface Rollup {
  total: number; dated: number; files: number; first: string | null; last: string | null; projects: string[]; days: DayRow[];
  undated: { total: number; files: number; types: Record<string, number>; projects: ProjectCount[]; bulk: Array<{ day: string; n: number }> };
}
/** lists[day]: rowids in display order; sizes[day]: the chunk count of each file run in that list, in order. */
export interface Persisted { key: Key; rollup: Rollup; lists: Record<string, number[]>; sizes: Record<string, number[]> }
export interface Files { sizes: Int32Array; starts: Int32Array }
export interface Index { key: Key; rollup: Rollup; lists: Map<string, Int32Array>; files: Map<string, Files>; bulk: Set<number> }

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const short = (p: string) => p.split('/').filter(Boolean).pop() ?? p;

export function currentKey(db: Db, tenant: string, tz: number, fraction = BULK_FRACTION): Key {
  const r = db.query(SQL.key).all(tenant)[0];
  return { v: VERSION, tenant, tz, fraction, count: r?.n ?? 0, maxRowid: r?.m ?? null };
}
export const sameKey = (a: Key | undefined, b: Key) => !!a && (Object.keys(b) as Array<keyof Key>).every((k) => a[k] === b[k]);

export function toIndex(p: Persisted): Index {
  const files = new Map<string, Files>();
  for (const [d, sizes] of Object.entries(p.sizes)) {
    const starts = new Int32Array(sizes.length);
    for (let i = 1; i < sizes.length; i++) starts[i] = starts[i - 1] + sizes[i - 1];
    files.set(d, { sizes: Int32Array.from(sizes), starts });
  }
  return { key: p.key, rollup: p.rollup, lists: new Map(Object.entries(p.lists).map(([d, ids]) => [d, Int32Array.from(ids)])), files, bulk: new Set(p.rollup.undated.bulk.map((b) => parseDay(b.day)!)) };
}

const tally = (rows: number[], arr: Int32Array) => {
  const m = new Map<number, number>();
  for (const i of rows) m.set(arr[i], (m.get(arr[i]) ?? 0) + 1);
  return m;
};

export async function buildIndex(db: Db, tenant: string, tz: number, o: { fraction?: number; chunk?: number } = {}): Promise<Persisted> {
  const fraction = o.fraction ?? BULK_FRACTION, chunk = o.chunk ?? CHUNK;
  const cap = (db.query(SQL.key).all(tenant)[0]?.n ?? 0) + 10_000;   // rows added during the scan are left for the next key check
  const rid = new Float64Array(cap), made = new Float64Array(cap), pday = new Int32Array(cap), cday = new Int32Array(cap), tix = new Int32Array(cap), pix = new Int32Array(cap), fix = new Int32Array(cap);
  const typeNames = new Map<string, number>(), projNames = new Map<string, number>(), fileNames = new Map<string, number>();
  const idx = (m: Map<string, number>, s: string) => { let i = m.get(s); if (i === undefined) m.set(s, (i = m.size)); return i; };
  let n = 0, last = -Infinity;
  for (;;) {
    const rows = db.query(SQL.scan).all(tenant, last, chunk);
    for (const r of rows) {
      if (n >= cap) break;
      rid[n] = r.rid; made[n] = r.created_at; pday[n] = pathDay(r.source_file) ?? 0; cday[n] = createdDay(r.created_at, tz) ?? 0;
      tix[n] = idx(typeNames, r.type); pix[n] = idx(projNames, r.project); fix[n] = idx(fileNames, String(r.source_file)); n++;
    }
    if (rows.length < chunk || n >= cap) break;
    last = rows[rows.length - 1].rid;
    await tick();
  }
  const maxRowid = n ? rid[n - 1] : null;

  // bulk days: a created_at day holding more than a quarter of everything
  const created = new Map<number, number>();
  for (let i = 0; i < n; i++) if (cday[i]) created.set(cday[i], (created.get(cday[i]) ?? 0) + 1);
  const bulk = bulkDays(created, n, fraction);
  const groups = new Map<number, number[]>(), undated: number[] = [];   // day number -> row numbers
  for (let i = 0; i < n; i++) {
    const d = placeDay(pday[i] || null, cday[i] || null, bulk);
    if (d === null) undated.push(i); else { const g = groups.get(d); if (g) g.push(i); else groups.set(d, [i]); }
  }
  await tick();

  const projects = [...projNames.keys()], types = [...typeNames.keys()];
  const order = projects.map((_, i) => i).sort((a, b) => (short(projects[a]) < short(projects[b]) ? -1 : short(projects[a]) > short(projects[b]) ? 1 : projects[a] < projects[b] ? -1 : projects[a] > projects[b] ? 1 : 0));
  const rank = new Int32Array(projects.length); order.forEach((p, r) => { rank[p] = r; });
  // a file's first moment: its chunks sort together, at the time its first chunk appeared
  const first = new Float64Array(fileNames.size).fill(Infinity);
  for (let i = 0; i < n; i++) if (made[i] < first[fix[i]]) first[fix[i]] = made[i];
  const byProject = (a: number, b: number) => rank[pix[a]] - rank[pix[b]] || first[fix[a]] - first[fix[b]] || fix[a] - fix[b] || made[a] - made[b] || rid[a] - rid[b];
  const byTime = (a: number, b: number) => first[fix[a]] - first[fix[b]] || fix[a] - fix[b] || made[a] - made[b] || rid[a] - rid[b];
  /** Chunk counts of the runs of one file (in one project), in list order, and the counts of a list: types, and per project [project, documents, files]. */
  const runs = (rows: number[]) => { const out: number[] = []; for (let k = 0; k < rows.length; k++) if (k && fix[rows[k]] === fix[rows[k - 1]] && pix[rows[k]] === pix[rows[k - 1]]) out[out.length - 1]++; else out.push(1); return out; };
  const counts = (rows: number[], sizes: number[]) => {
    const files = new Map<number, number>();
    let at = 0;
    for (const s of sizes) { files.set(pix[rows[at]], (files.get(pix[rows[at]]) ?? 0) + 1); at += s; }
    return {
      types: Object.fromEntries([...tally(rows, tix)].map(([t, c]) => [types[t], c])),
      projects: [...tally(rows, pix)].sort((a, b) => a[0] - b[0]).map(([p, c]) => [p, c, files.get(p) ?? 0] as ProjectCount),
    };
  };

  const lists: Record<string, number[]> = {}, sizes: Record<string, number[]> = {}, days: DayRow[] = [];
  let done = 0, fileTotal = 0;
  for (const d of [...groups.keys()].sort((a, b) => a - b)) {
    const rows = groups.get(d)!.sort(byProject), day = dayStr(d), runSizes = runs(rows);
    days.push({ day, total: rows.length, files: runSizes.length, ...counts(rows, runSizes) });
    lists[day] = rows.map((i) => rid[i]); sizes[day] = runSizes; fileTotal += runSizes.length;
    if (++done % 25 === 0) await tick();
  }
  undated.sort(byTime);
  const undatedSizes = runs(undated);
  lists[UNDATED] = undated.map((i) => rid[i]); sizes[UNDATED] = undatedSizes; fileTotal += undatedSizes.length;
  const rollup: Rollup = {
    total: n, dated: n - undated.length, files: fileTotal, first: days[0]?.day ?? null, last: days.at(-1)?.day ?? null, projects, days,
    undated: { total: undated.length, files: undatedSizes.length, ...counts(undated, undatedSizes), bulk: [...bulk].sort((a, b) => b[1] - a[1]).map(([d, c]) => ({ day: dayStr(d), n: c })) },
  };
  return { key: { v: VERSION, tenant, tz, fraction, count: n, maxRowid }, rollup, lists, sizes };
}
