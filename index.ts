// time-travel: the server side. Three read-only routes under /api/plugins/time-travel/ (the loader mounts a route's
// `path` as written): days (one row per day), day (that day's documents), when (days of some ids). The database is
// opened here, read-only, on first use; the day index built from it is kept in memory and in time-travel-index.json beside it. The page modules (time.mjs and its ui[] siblings) are the rest of the plugin.
import { dbPath, openDb } from './tt-db.ts';
import { createHandlers } from './tt-handlers.ts';
import { cachePath, fileStore } from './tt-store.ts';

const h = createHandlers(openDb, { store: fileStore(cachePath(dbPath())) });
export const days = h.days;
export const day = h.day;
export const when = h.when;
export default () => ({ ok: true });
