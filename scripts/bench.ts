// bench.ts: time the routes on a real database, read-only. `bun scripts/bench.ts` (ORACLE_DB_PATH etc. as the plugin reads them).
// The index file goes to TIME_TRAVEL_CACHE (default: the data dir, as in the server); point it at a scratch file to leave the data dir alone.
import { dbPath, openDb } from '../tt-db.ts';
import { createHandlers } from '../tt-handlers.ts';
import { cachePath, fileStore } from '../tt-store.ts';

const ms = (t: number) => `${(performance.now() - t).toFixed(1)} ms`;
const file = cachePath(dbPath());
const make = () => createHandlers(openDb, { store: fileStore(file) });
const req = new Request('http://x/'), ctx = (query: object = {}) => ({ request: req, config: {}, query });
console.log('db', dbPath(), '\nindex file', file);
try { (await import('node:fs')).unlinkSync(file); } catch { /* none yet */ }

let h = make(), t = performance.now();
const d: any = await h.days(ctx());
console.log(`GET days  cold (scan every row, build, write the file):   ${ms(t)}  -> ${d.days.length} days ${d.first}..${d.last}, ${d.dated} dated, ${d.undated.total} undated (bulk ${d.undated.bulk.map((b: any) => `${b.day} ${b.n}`)}), ${d.projects.length} projects`);
console.log(`          index file ${((await Bun.file(file).size) / 1024 / 1024).toFixed(1)} MiB, /days payload ${(JSON.stringify(d).length / 1024).toFixed(0)} KiB`);
t = performance.now(); await h.days(ctx()); console.log(`GET days  again (in memory):                              ${ms(t)}`);
h = make(); t = performance.now(); await h.days(ctx());
console.log(`GET days  after a restart (file read, key matches):       ${ms(t)}`);
const h2 = make(); (h2 as any).cache; t = performance.now();
const stale = createHandlers(openDb, { store: fileStore(file), now: (() => { let x = 0; return () => (x += 301_000); })() });
await stale.days(ctx()); t = performance.now(); await stale.days(ctx());
console.log(`GET days  every 5 minutes (memory expired, key check only): ${ms(t)}`);

const sorted = [...d.days].sort((a: any, b: any) => b.total - a.total);
for (const [label, day, total] of [['busiest', sorted[0].day, sorted[0].total], ['undated', 'undated', d.undated.total], ['smallest', sorted.at(-1).day, sorted.at(-1).total]] as const) {
  for (const offset of [0, 50]) {
    t = performance.now();
    const p: any = await h.day(ctx({ day, limit: '50', offset: String(offset) }));
    console.log(`GET day   ${label} ${day} (${total} docs) offset ${offset}: ${ms(t)}  -> ${p.docs.length} rows, e.g. "${String(p.docs[0]?.title).slice(0, 50)}"`);
  }
}
t = performance.now(); await h.day(ctx({ day: 'undated', limit: '50', offset: '250000' })); console.log(`GET day   undated offset 250000: ${ms(t)}`);
const ids = ((await h.day(ctx({ day: sorted[0].day, limit: '50' }))) as any).docs.map((x: any) => x.id).join(',');
t = performance.now(); const w: any = await h.when(ctx({ ids }));
console.log(`GET when  50 ids: ${ms(t)} -> ${Object.keys(w.when).length} days`);
