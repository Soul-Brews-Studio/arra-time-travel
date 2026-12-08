// tt-handlers.ts: the three route handlers, built on a database getter so tests hand in an in-memory SQLite.
// The loader calls them with { query, request, config } and sends the returned object as JSON; { ok: false, status,
// error } is its error shape. Keys named ok, body or output would be read by the loader as its own: none is used.
import { dayPage, rollupDays, whenOf, type Db, type Rollup } from './tt-queries.ts';

const TTL_MS = 5 * 60_000;
const TENANT = /^[\w.-]{1,64}$/;
const fail = (status: number, error: string) => ({ ok: false, status, error });
type Ctx = { query?: Record<string, unknown>; request?: Request; config?: Record<string, unknown> };

export function createHandlers(getDb: () => Db, now: () => number = Date.now) {
  const cache = new Map<string, { at: number; value?: Rollup & Record<string, unknown>; pending?: Promise<Rollup & Record<string, unknown>> }>();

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

  /** GET days: one row per day. Cached 5 minutes per tenant and zone; one computation is shared by concurrent calls and
   *  survives the loader's timeout (the handler is abandoned, the cache still fills, the retry is instant). */
  async function days(c: Ctx) {
    const tenant = tenantOf(c), off = offsetOf(c);
    if (!tenant) return fail(400, 'bad x-oracle-tenant header');
    const key = `${tenant}|${off}`, hit = cache.get(key);
    if (hit?.value && now() - hit.at < TTL_MS) return hit.value;
    if (hit?.pending) return hit.pending;
    const pending = rollupDays(getDb(), tenant, off).then((r) => {
      const value = { tenant, tz: off, generated_at: now(), ...r };
      cache.set(key, { at: now(), value });
      return value;
    }, (e) => { cache.delete(key); throw e; });
    cache.set(key, { at: hit?.at ?? 0, value: hit?.value, pending });   // a stale value is kept only until the new one lands
    return pending;
  }

  /** GET day?day=YYYY-MM-DD&limit=&offset=: that day's documents, 50 by default, 200 at most. */
  function day(c: Ctx) {
    const tenant = tenantOf(c);
    if (!tenant) return fail(400, 'bad x-oracle-tenant header');
    const page = dayPage(getDb(), tenant, String(c.query?.day ?? ''), offsetOf(c), int(c.query?.limit, 50, 1, 200), int(c.query?.offset, 0, 0, 1e7));
    return page ?? fail(400, 'day must be a date as YYYY-MM-DD');
  }

  /** GET when?ids=a,b,c: created_at (epoch ms) of up to 100 documents, for the dates of a search's hits. */
  function when(c: Ctx) {
    const tenant = tenantOf(c);
    if (!tenant) return fail(400, 'bad x-oracle-tenant header');
    const ids = String(c.query?.ids ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return { when: whenOf(getDb(), tenant, ids) };
  }

  return { days, day, when, cache };
}
