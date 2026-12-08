// tt-dates.ts: which day a document belongs to. Pure functions, no database.
//   1. the date in its source_file path: the first `YYYY-MM/DD/` (the vault layout ψ/memory/retrospectives/2026-08/14/…),
//      else the first `YYYY-MM-DD` anywhere in the path. Years 2000 to 2099, a real calendar day.
//   2. else the day of created_at, unless that day is a BULK day (see placeDay), when the document is undated.
export const DAY_MS = 86_400_000;
export const UNDATED = 'undated';
export const SANE_MIN = Date.UTC(2000, 0, 1), SANE_MAX = Date.UTC(2100, 0, 1);   // a created_at outside is a bad row, not a day

const NESTED = /(?<![0-9])(20[0-9]{2})-(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\//g;
const FLAT = /(?<![0-9])(20[0-9]{2})-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])(?![0-9])/g;

/** Day number (days since 1970-01-01) of a real calendar date, else null (2026-02-30 is not one). */
export function calendarDay(y: number, m: number, d: number): number | null {
  const t = Date.UTC(y, m - 1, d), dt = new Date(t);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? t / DAY_MS : null;
}
function firstValid(re: RegExp, s: string): number | null {
  re.lastIndex = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) { const n = calendarDay(+m[1], +m[2], +m[3]); if (n !== null) return n; }
  return null;
}
/** The day a source_file path names: `YYYY-MM/DD/` first, else `YYYY-MM-DD`; null when it names none. */
export const pathDay = (sourceFile: unknown): number | null => {
  const s = typeof sourceFile === 'string' ? sourceFile : '';
  return s.length < 10 ? null : firstValid(NESTED, s) ?? firstValid(FLAT, s);
};
/** The day of an epoch-ms instant in a zone `tz` minutes east of UTC; null when the instant is not a sane date. */
export const createdDay = (ms: unknown, tz: number): number | null =>
  typeof ms === 'number' && ms >= SANE_MIN && ms < SANE_MAX ? Math.floor((ms + tz * 60_000) / DAY_MS) : null;

export const dayStr = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** A `YYYY-MM-DD` that is a real date, as its day number; else null. */
export const parseDay = (s: unknown): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
  return m ? calendarDay(+m[1], +m[2], +m[3]) : null;
};

/** Bulk days: days (by created_at) holding MORE than `fraction` of all documents: a re-index stamps one day on everything.
 *  Not a fixed date: it is whatever the data says. */
export function bulkDays(createdCounts: Map<number, number>, total: number, fraction: number): Map<number, number> {
  const out = new Map<number, number>();
  for (const [d, n] of createdCounts) if (n > fraction * total) out.set(d, n);
  return out;
}

/** The one placement rule, for the index and for the dates of search hits: path day, else created day, else undated (null). */
export const placeDay = (path: number | null, created: number | null, bulk: { has(d: number): boolean }): number | null =>
  path ?? (created !== null && !bulk.has(created) ? created : null);
