// tt-index.ts: the day index. One pass over `rowid, source_file, created_at, type, project` of every document (never the
// text), in chunks of 20,000 rows with the event loop released between them, places each document on a day (tt-dates.ts) and
// keeps, per day, the counts and the rowids in display order. /days, /day and /when answer from it; tt-store.ts persists it.
import { UNDATED, bulkDays, createdDay, dayStr, parseDay, pathDay, placeDay } from './tt-dates.ts';

export interface Db { query(sql: string): { all(...p: unknown[]): any[] } }
export const VERSION = 1, BULK_FRACTION = 0.25, CHUNK = 20_000;

export const SQL = {
  key: `SELECT COUNT(*) AS n, MAX(rowid) AS m FROM oracle_documents WHERE tenant_id = ?`,
  // NOT INDEXED: a plain walk of the table by rowid. With an index the planner sorts the whole tenant again for every chunk.
  scan: `SELECT rowid AS rid, source_file, created_at, type, COALESCE(project, '') AS project FROM oracle_documents NOT INDEXED
    WHERE tenant_id = ? AND rowid > ? ORDER BY rowid LIMIT ?`,
};

export interface Key { v: number; tenant: string; tz: number; fraction: number; count: number; maxRowid: number | null }
export interface DayRow { day: string; total: number; types: Record<string, number>; projects: Array<[number, number]> }
export interface Rollup {
  total: number; dated: number; first: string | null; last: string | null; projects: string[]; days: DayRow[];
  undated: { total: number; types: Record<string, number>; projects: Array<[number, number]>; bulk: Array<{ day: string; n: number }> };
}
export interface Persisted { key: Key; rollup: Rollup; lists: Record<string, number[]> }
export interface Index { key: Key; rollup: Rollup; lists: Map<string, Int32Array>; bulk: Set<number> }

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const short = (p: string) => p.split('/').filter(Boolean).pop() ?? p;

export function currentKey(db: Db, tenant: string, tz: number, fraction = BULK_FRACTION): Key {
  const r = db.query(SQL.key).all(tenant)[0];
  return { v: VERSION, tenant, tz, fraction, count: r?.n ?? 0, maxRowid: r?.m ?? null };
}
export const sameKey = (a: Key | undefined, b: Key) => !!a && (Object.keys(b) as Array<keyof Key>).every((k) => a[k] === b[k]);

export function toIndex(p: Persisted): Index {
  return { key: p.key, rollup: p.rollup, lists: new Map(Object.entries(p.lists).map(([d, ids]) => [d, Int32Array.from(ids)])), bulk: new Set(p.rollup.undated.bulk.map((b) => parseDay(b.day)!)) };
}

const tally = (rows: number[], arr: Int32Array) => {
  const m = new Map<number, number>();
  for (const i of rows) m.set(arr[i], (m.get(arr[i]) ?? 0) + 1);
  return m;
};

export async function buildIndex(db: Db, tenant: string, tz: number, o: { fraction?: number; chunk?: number } = {}): Promise<Persisted> {
  const fraction = o.fraction ?? BULK_FRACTION, chunk = o.chunk ?? CHUNK;
  const cap = (db.query(SQL.key).all(tenant)[0]?.n ?? 0) + 10_000;   // rows added during the scan are left for the next key check
  const rid = new Float64Array(cap), made = new Float64Array(cap), pday = new Int32Array(cap), cday = new Int32Array(cap), tix = new Int32Array(cap), pix = new Int32Array(cap);
  const typeNames = new Map<string, number>(), projNames = new Map<string, number>();
  const idx = (m: Map<string, number>, s: string) => { let i = m.get(s); if (i === undefined) m.set(s, (i = m.size)); return i; };
  let n = 0, last = -Infinity;
  for (;;) {
    const rows = db.query(SQL.scan).all(tenant, last, chunk);
    for (const r of rows) {
      if (n >= cap) break;
      rid[n] = r.rid; made[n] = r.created_at; pday[n] = pathDay(r.source_file) ?? 0; cday[n] = createdDay(r.created_at, tz) ?? 0;
      tix[n] = idx(typeNames, r.type); pix[n] = idx(projNames, r.project); n++;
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
  const byProject = (a: number, b: number) => rank[pix[a]] - rank[pix[b]] || made[a] - made[b] || rid[a] - rid[b];
  const byTime = (a: number, b: number) => made[a] - made[b] || rid[a] - rid[b];
  const counts = (rows: number[]) => ({
    types: Object.fromEntries([...tally(rows, tix)].map(([t, c]) => [types[t], c])),
    projects: [...tally(rows, pix)].sort((a, b) => a[0] - b[0]) as Array<[number, number]>,
  });

  const lists: Record<string, number[]> = {}, days: DayRow[] = [];
  let sorted = 0;
  for (const d of [...groups.keys()].sort((a, b) => a - b)) {
    const rows = groups.get(d)!.sort(byProject), day = dayStr(d);
    days.push({ day, total: rows.length, ...counts(rows) });
    lists[day] = rows.map((i) => rid[i]);
    if (++sorted % 25 === 0) await tick();
  }
  undated.sort(byTime);
  lists[UNDATED] = undated.map((i) => rid[i]);
  const u = counts(undated);
  const rollup: Rollup = {
    total: n, dated: n - undated.length, first: days[0]?.day ?? null, last: days.at(-1)?.day ?? null, projects, days,
    undated: { total: undated.length, ...u, bulk: [...bulk].sort((a, b) => b[1] - a[1]).map(([d, c]) => ({ day: dayStr(d), n: c })) },
  };
  return { key: { v: VERSION, tenant, tz, fraction, count: n, maxRowid }, rollup, lists };
}
