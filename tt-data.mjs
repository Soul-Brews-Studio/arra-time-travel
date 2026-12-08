// tt-data.mjs: what the page asks the server. `host` is Studio's ctx.host; fetchJson unwraps { data } and throws the
// server's own error text on a non-2xx answer.
export const BASE = '/api/plugins/time-travel';
export const loadDays = (host) => host.fetchJson(`${BASE}/days`);
export const loadDay = (host, day, offset = 0, limit = 50) => host.fetchJson(`${BASE}/day?day=${encodeURIComponent(day)}&limit=${limit}&offset=${offset}`);
export const loadDoc = (host, id) => host.fetchJson(`/api/doc/${encodeURIComponent(id)}`);

/** Full-text hits for `q` (FTS mode: a literal is matched as written), at most 100. */
export async function search(host, q) {
  const r = await host.fetchJson(`/api/search?q=${encodeURIComponent(q)}&limit=100&mode=fts`);
  return { total: Number(r?.total) || 0, results: Array.isArray(r?.results) ? r.results : [] };
}

/** { id: created_at ms } for a list of ids, 25 per request (GET: the ids ride in the URL). */
export async function datesOf(host, ids) {
  const out = {};
  const parts = [];
  for (let i = 0; i < ids.length; i += 25) parts.push(ids.slice(i, i + 25));
  const got = await Promise.all(parts.map((p) => host.fetchJson(`${BASE}/when?ids=${encodeURIComponent(p.join(','))}`)));
  for (const g of got) Object.assign(out, g?.when ?? {});
  return out;
}
