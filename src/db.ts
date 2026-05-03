import Database from "better-sqlite3";
import * as sqliteVec from "sqlite-vec";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export type Db = Database.Database;

// FTS5 external-content table — chunks is the source of truth,
// triggers keep the index in sync manually.
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS chunks (
    id         TEXT    PRIMARY KEY,
    agent_id   TEXT    NOT NULL,
    content    TEXT    NOT NULL,
    metadata   TEXT    DEFAULT '{}',
    importance REAL    DEFAULT 0.5,
    created_at INTEGER NOT NULL DEFAULT (unixepoch()),
    updated_at INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
    content,
    content=chunks,
    content_rowid=rowid
  );

  CREATE TRIGGER IF NOT EXISTS trg_fts_insert
  AFTER INSERT ON chunks BEGIN
    INSERT INTO chunks_fts(rowid, content) VALUES (new.rowid, new.content);
  END;

  CREATE TRIGGER IF NOT EXISTS trg_fts_delete
  AFTER DELETE ON chunks BEGIN
    INSERT INTO chunks_fts(chunks_fts, rowid, content)
      VALUES ('delete', old.rowid, old.content);
  END;

  -- Only fires when content itself changes; importance/metadata edits skip it.
  CREATE TRIGGER IF NOT EXISTS trg_fts_update
  AFTER UPDATE OF content ON chunks BEGIN
    INSERT INTO chunks_fts(chunks_fts, rowid, content)
      VALUES ('delete', old.rowid, old.content);
    INSERT INTO chunks_fts(rowid, content) VALUES (new.rowid, new.content);
  END;
`;

export function openDb(dbPath: string): Db {
  if (dbPath !== ":memory:") {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  sqliteVec.load(db);

  db.pragma("journal_mode = WAL");
  db.pragma("mmap_size = 268435456"); // 256 MiB
  db.pragma("cache_size = -8000");    // 8 MB page cache
  db.pragma("synchronous = NORMAL");  // safe with WAL
  db.pragma("temp_store = MEMORY");

  db.exec(SCHEMA);
  return db;
}

/**
 * Creates chunks_vec the first time an embedding dimension is known.
 * On subsequent calls it validates that the stored dimension matches.
 * Also wires the DELETE trigger so removing a chunk cleans up its vector.
 */
export function ensureVectorTable(db: Db, dimensions: number): void {
  const row = db
    .prepare(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'chunks_vec'`
    )
    .get() as { sql: string } | undefined;

  if (row) {
    const match = row.sql.match(/float\[(\d+)\]/);
    if (match && parseInt(match[1], 10) !== dimensions) {
      throw new Error(
        `chunks_vec was created with ${match[1]} dimensions; cannot reuse with ${dimensions}`
      );
    }
    return;
  }

  db.exec(`
    CREATE VIRTUAL TABLE chunks_vec USING vec0(
      chunk_id  TEXT PRIMARY KEY,
      embedding float[${dimensions}]
    );

    CREATE TRIGGER IF NOT EXISTS trg_vec_delete
    AFTER DELETE ON chunks BEGIN
      DELETE FROM chunks_vec WHERE chunk_id = old.id;
    END;
  `);
}
