// An in-memory SQLite with the columns time-travel reads, as arra's schema has them (oracle_documents with its
// idx_documents_tenant_created, and the FTS shadow table oracle_fts_content with idx_oracle_fts_content_c0).
import { Database } from 'bun:sqlite';

export const DAY = 86_400_000;
export const at = (iso: string) => Date.parse(iso);

export function memoryDb(): Database {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE oracle_documents (
      id text PRIMARY KEY NOT NULL, type text NOT NULL, source_file text NOT NULL, concepts text NOT NULL DEFAULT '[]',
      created_at integer NOT NULL, updated_at integer NOT NULL DEFAULT 0, indexed_at integer NOT NULL DEFAULT 0,
      superseded_by text, superseded_at integer, superseded_reason text, origin text, project text, created_by text,
      tenant_id text DEFAULT 'default' NOT NULL, usage_count integer DEFAULT 0 NOT NULL, last_accessed_at integer, valid_time integer);
    CREATE INDEX idx_documents_tenant_created ON oracle_documents(tenant_id, created_at);
    CREATE TABLE oracle_fts_content(id INTEGER PRIMARY KEY, c0, c1, c2);
    CREATE INDEX idx_oracle_fts_content_c0 ON oracle_fts_content(c0);`);
  return db;
}

export interface Seed { id: string; type?: string; project?: string | null; file?: string; created: number | string; tenant?: string; text?: string }

export function seed(db: Database, docs: Seed[]) {
  const d = db.prepare('INSERT INTO oracle_documents (id, type, source_file, created_at, project, tenant_id) VALUES (?,?,?,?,?,?)');
  const f = db.prepare('INSERT INTO oracle_fts_content (c0, c1, c2) VALUES (?,?,?)');
  db.transaction(() => {
    for (const x of docs) {
      d.run(x.id, x.type ?? 'learning', x.file ?? `ψ/memory/${x.id}.md`, typeof x.created === 'string' ? at(x.created) : x.created, x.project === undefined ? 'github.com/o/alpha' : x.project, x.tenant ?? 'default');
      f.run(x.id, x.text ?? `# Title of ${x.id}\n\nbody of ${x.id}`, '[]');
    }
  })();
}

/** Every SQL string a Database is asked for (query and prepare), so a test can read what a handler runs. */
export function recordSql(db: Database): string[] {
  const seen: string[] = [];
  const q = db.query.bind(db), p = db.prepare.bind(db);
  (db as any).query = (sql: string) => { seen.push(sql); return q(sql); };
  (db as any).prepare = (sql: string) => { seen.push(sql); return p(sql); };
  return seen;
}
