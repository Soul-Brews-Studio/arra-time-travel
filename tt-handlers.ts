// tt-handlers.ts: the three route handlers, built on a database getter and a store so tests hand in an in-memory SQLite.
// The loader calls them with { query, request, config } and sends the returned object as JSON; { ok: false, status,
// error } is its error shape. Keys named ok, body or output would be read by the loader as its own: none is used.
import { UNDATED, parseDay } from './tt-dates.ts';
import { BULK_FRACTION, buildIndex, currentKey, sameKey, toIndex, type Db, type Index } from './tt-index.ts';
import { dayPage, whenOf } from './tt-queries.ts';
import { memoryStore, type Store } from './tt-store.ts';

export const TTL_MS = 5 * 60_000;
const TENANT = /^[\w.-]{1,64}$/;
const fail = (status: number, error: string) => ({ ok: false, status, error });
type Ctx = { query?: Record<string, unknown>; request?: Request; config?: Record<string, unknown> };
export interface Options { now?: () => number; store?: Store; fraction?: number; chunk?: number }

export function createHandlers(getDb: () => Db, o: Options = {}) {
  const now = o.now ?? Date.now, store = o.store ?? memoryStore(), fraction = o.fraction ?? BULK_FRACTION;
  const cache = new Map<string, { at: number; index?: Index; pending?: Promise<Index> }>();

  const tenantOf = (c: Ctx) => {
    const t = c.request?.headers.get('x-oracle-tenant');
    return t === null || t === undefined || t === '' ? 'default' : TENANT.test(t) ? t : null;
  };
  // UTC by default (the day counts of the brief are UTC days). Another zone, in minutes east of UTC (Bangkok = 420):
  // `config.tzOffsetMinutes` in plugin.json, else the env TIME_TRAVEL_TZ_OFFSET_MINUTES. (The loader hands a handler the
  // manifest's own `config` only, not the values saved by the Plugins page, so there is no configSchema to edit.)
  const offsetOf = (c: Ctx) => {
    const v = Number(c.config?.tzOffsetMinutes ?? process.env.TIME_TRAVEL_TZ_OFFSET_MINUTES ?? 0);
    return Number.isInteger(v) && Math.abs(v) <= 14 * 60 ? v : 0;
  };
  const int = (v: unknown, dflt: number, min: number, max: number) => { const n = Number(v); return v === undefined || v === '' || !Number.isFinite(n) ? dflt : Math.min(max, Math.max(min, Math.trunc(n))); };

  /** The index of a tenant and zone. Held in memory for 5 minutes; after that the key (count and max rowid) is checked, and
   *  only a change rescans. After a restart the persisted file is used when its key still matches. One build is shared by
   *  concurrent callers and survives the loader's handler timeout: the retry finds it done. */
  function index(tenant: string, tz: number): Promise<Index> {
    const k = `${tenant}|${tz}`, hit = cache.get(k);
    if (hit?.index && now() - hit.at < TTL_MS) return Promise.resolve(hit.index);
    if (hit?.pending) return hit.pending;
    const pending = (async () => {
      const key = currentKey(getDb(), tenant, tz, fraction);
      if (hit?.index && sameKey(hit.index.key, key)) return hit.index;
      const saved = store.read(k);
      if (saved && sameKey(saved.key, key)) return toIndex(saved);
      const built = await buildIndex(getDb(), tenant, tz, { fraction, chunk: o.chunk });
      store.write(k, built);
      return toIndex(built);
    })().then((i) => { cache.set(k, { at: now(), index: i }); return i; }, (e) => { cache.set(k, { at: hit?.at ?? 0, index: hit?.index }); throw e; });
    cache.set(k, { at: hit?.at ?? 0, index: hit?.index, pending });
    return pending;
  }

  /** GET days: one row per day with documents (placed by path date, else created_at), the undated block, the projects. */
  async function days(c: Ctx) {
    const tenant = tenantOf(c);
    if (!tenant) return fail(400, 'bad x-oracle-tenant header');
    const tz = offsetOf(c), i = await index(tenant, tz);
    return { tenant, tz, generated_at: now(), ...i.rollup };
  }

  /** GET day?day=YYYY-MM-DD|undated&limit=&offset=: that day's documents, 50 by default, 200 at most. */
  async function day(c: Ctx) {
    const tenant = tenantOf(c);
    if (!tenant) return fail(400, 'bad x-oracle-tenant header');
    const d = String(c.query?.day ?? '');
    if (d !== UNDATED && parseDay(d) === null) return fail(400, 'day must be a date as YYYY-MM-DD, or "undated"');
    const tz = offsetOf(c);
    return dayPage(getDb(), await index(tenant, tz), tenant, d, tz, int(c.query?.limit, 50, 1, 200), int(c.query?.offset, 0, 0, 1e7));
  }

  /** GET when?ids=a,b,c: the day each of up to 100 documents is placed on, for the dates of a search's hits. */
  async function when(c: Ctx) {
    const tenant = tenantOf(c);
    if (!tenant) return fail(400, 'bad x-oracle-tenant header');
    const tz = offsetOf(c), ids = String(c.query?.ids ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return { when: ids.length ? whenOf(getDb(), await index(tenant, tz), tenant, tz, ids) : {} };
  }

  return { days, day, when, cache };
}
