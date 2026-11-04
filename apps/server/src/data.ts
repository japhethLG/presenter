import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** The server's data: its database, and the folder holding it and the uploaded files. */
export interface Data {
  db: DatabaseSync;
  dir: string;
}

/** An account, as the tables hold it. */
export interface UserRow {
  id: number;
  name: string;
  password: string;
  created: number;
}

/** Where an uploaded file is kept: named by its SHA-256. */
export const filePath = (dir: string, hash: string) => join(dir, "files", hash);

/** A file name that is a SHA-256 in hex. */
export const HASH = /^[0-9a-f]{64}$/;

/**
 * Opens (creating when needed) the database and file folders in `dir`.
 *
 * A record is a JSON document in a store (songs, themes, schedules…), with the time it was last
 * changed on the device that changed it. Every accepted change gets the next sequence number from
 * `counter`, and a device asks for the changes after the last number it has seen.
 */
export function openData(dir: string): Data {
  mkdirSync(join(dir, "files", "tmp"), { recursive: true });
  const db = new DatabaseSync(join(dir, "presenter.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, password TEXT NOT NULL, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS docs (
      user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
      store TEXT NOT NULL, id TEXT NOT NULL, data TEXT, updated INTEGER NOT NULL, seq INTEGER NOT NULL,
      PRIMARY KEY (user_id, store, id)
    );
    CREATE INDEX IF NOT EXISTS docs_seq ON docs (user_id, seq);
    CREATE TABLE IF NOT EXISTS files (user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, hash TEXT NOT NULL, PRIMARY KEY (user_id, hash));
    CREATE TABLE IF NOT EXISTS counter (n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO counter SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM counter);
  `);
  // When an account last uploaded or asked for the file. Older data has none: long unused.
  const columns = db.prepare("PRAGMA table_info(files)").all() as { name: string }[];
  if (!columns.some((c) => c.name === "touched")) {
    db.exec("ALTER TABLE files ADD COLUMN touched INTEGER");
  }
  return { db, dir };
}
