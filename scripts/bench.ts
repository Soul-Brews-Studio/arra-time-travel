// bench.ts: time the two routes on a real database, read-only. `bun scripts/bench.ts` (ORACLE_DB_PATH etc. as the plugin reads them).
import { dbPath, openDb } from '../tt-db.ts';
import { createHandlers } from '../tt-handlers.ts';

const ms = (t: number) => `${(performance.now() - t).toFixed(1)} ms`;
const h = createHandlers(openDb);
const req = new Request('http://x/', { headers: {} });
console.log('db', dbPath());

let t = performance.now();
const d: any = await h.days({ request: req, config: {} });
console.log(`GET days  first call (uncached, the whole rollup): ${ms(t)}  -> ${d.days.length} days, ${d.total} docs, ${d.projects.length} projects, ${d.first}..${d.last}`);
t = performance.now(); await h.days({ request: req, config: {} });
console.log(`GET days  second call (cache):                     ${ms(t)}`);
const json = JSON.stringify(d);
console.log(`GET days  payload: ${(json.length / 1024).toFixed(0)} KiB`);
const sorted = [...d.days].sort((a: any, b: any) => b.total - a.total);
const typical = d.days[Math.floor(d.days.length / 2)];
for (const [label, row] of [['busiest', sorted[0]], ['median-position', typical], ['smallest', sorted.at(-1)]] as const) {
  for (const offset of [0, 50]) {
    t = performance.now();
    const p: any = await h.day({ request: req, config: {}, query: { day: row.day, limit: '50', offset: String(offset) } });
    console.log(`GET day   ${label} ${row.day} (${row.total} docs) offset ${offset}: ${ms(t)}  -> ${p.docs.length} rows, e.g. "${p.docs[0]?.title}"`);
  }
}
const ids = (await h.day({ request: req, config: {}, query: { day: sorted[0].day, limit: '50' } }) as any).docs.map((x: any) => x.id).join(',');
t = performance.now(); const w: any = h.when({ request: req, query: { ids } });
console.log(`GET when  50 ids: ${ms(t)} -> ${Object.keys(w.when).length} dates`);
// where a big day's time goes
const day = sorted[0].day, b = (await import('../tt-queries.ts')).dayBounds(day, 0)!;
const { SQL } = await import('../tt-queries.ts'); const db = openDb();
t = performance.now(); db.query(SQL.count).all('default', b[0], b[1]); console.log(`  count of ${day}: ${ms(t)}`);
t = performance.now(); db.query(SQL.page).all('default', b[0], b[1], 50, 0); console.log(`  page ORDER BY project (sorts the whole day): ${ms(t)}`);
t = performance.now(); db.query(SQL.pageByTime).all('default', b[0], b[1], 50, 0); console.log(`  page ORDER BY created_at, offset 0: ${ms(t)}`);
t = performance.now(); db.query(SQL.pageByTime).all('default', b[0], b[1], 50, 250000); console.log(`  page ORDER BY created_at, offset 250000: ${ms(t)}`);
