// tt-db.ts: the database of time-travel, opened once, read-only. ORACLE_DB_PATH, else $ORACLE_DATA_DIR/oracle.db,
// else ~/.arra-oracle-v2/oracle.db. The plugin never writes: SQLite refuses it on a readonly handle.
import { Database } from 'bun:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';

export function dbPath(env: Record<string, string | undefined> = process.env): string {
  if (env.ORACLE_DB_PATH) return env.ORACLE_DB_PATH;
  if (env.ORACLE_DATA_DIR) return join(env.ORACLE_DATA_DIR, 'oracle.db');
  return join(homedir(), '.arra-oracle-v2', 'oracle.db');
}

let db: Database | null = null;
export function openDb(): Database {
  if (db) return db;
  const handle = new Database(dbPath(), { readonly: true });
  handle.exec('PRAGMA busy_timeout = 5000');
  return (db = handle);
}
