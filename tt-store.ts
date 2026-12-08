// tt-store.ts: the persisted index, one JSON file in the oracle data dir (beside the database). A restart reads it instead
// of scanning 500,000 rows; it is used only when its key (count and max rowid, tenant, zone, rule) matches the database.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface Store { read(entry: string): any | null; write(entry: string, value: unknown): void }
const V = 1;

/** TIME_TRAVEL_CACHE, else <ORACLE_DATA_DIR or the database's folder>/time-travel-index.json. */
export function cachePath(dbFile: string, env: Record<string, string | undefined> = process.env): string {
  return env.TIME_TRAVEL_CACHE || join(env.ORACLE_DATA_DIR || dirname(dbFile), 'time-travel-index.json');
}

export function fileStore(path: string): Store {
  const load = (): Record<string, unknown> => {
    try { const f = JSON.parse(readFileSync(path, 'utf8')); return f?.v === V && f.entries && typeof f.entries === 'object' ? f.entries : {}; } catch { return {}; }
  };
  return {
    read: (entry) => (load()[entry] as any) ?? null,
    write(entry, value) {
      // a cache: a folder we cannot write to only costs the next restart a rescan
      try {
        const tmp = `${path}.${process.pid}.tmp`;
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(tmp, JSON.stringify({ v: V, entries: { ...load(), [entry]: value } }));
        renameSync(tmp, path);
      } catch { /* ignored */ }
    },
  };
}

export function memoryStore(): Store & { entries: Map<string, unknown> } {
  const entries = new Map<string, unknown>();
  return { entries, read: (e) => (entries.has(e) ? JSON.parse(JSON.stringify(entries.get(e))) : null), write: (e, v) => { entries.set(e, JSON.parse(JSON.stringify(v))); } };
}
