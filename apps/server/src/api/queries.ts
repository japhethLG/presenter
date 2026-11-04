import type { DatabaseSync, SQLInputValue, StatementSync } from "node:sqlite";
import type { UserRow } from "../data.ts";

/** A prepared statement whose rows are of type `Row`. */
export interface Query<Row> {
  get(...params: SQLInputValue[]): Row | undefined;
  all(...params: SQLInputValue[]): Row[];
  run(...params: SQLInputValue[]): ReturnType<StatementSync["run"]>;
}

function query<Row = never>(db: DatabaseSync, sql: string): Query<Row> {
  const statement = db.prepare(sql);
  return {
    get: (...params) => statement.get(...params) as Row | undefined,
    all: (...params) => statement.all(...params) as Row[],
    run: (...params) => statement.run(...params),
  };
}

/** The API's prepared statements. */
export function prepareQueries(db: DatabaseSync) {
  return {
    user: query<UserRow>(db, "SELECT id, name, password, created FROM users WHERE name = ?"),
    devices: query<{ n: number }>(db, "SELECT count(*) AS n FROM tokens WHERE user_id = ?"),
    dropOthers: query(db, "DELETE FROM tokens WHERE user_id = ? AND hash != ?"),
    token: query<{ id: number; name: string }>(
      db,
      "SELECT users.id, users.name FROM tokens JOIN users ON users.id = tokens.user_id WHERE tokens.hash = ?",
    ),
    addToken: query(db, "INSERT INTO tokens (hash, user_id, created) VALUES (?, ?, ?)"),
    dropToken: query(db, "DELETE FROM tokens WHERE hash = ?"),
    changes: query<{
      store: string;
      id: string;
      data: string | null;
      updated: number;
      seq: number;
    }>(
      db,
      "SELECT store, id, data, updated, seq FROM docs WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?",
    ),
    doc: query<{ updated: number }>(
      db,
      "SELECT updated FROM docs WHERE user_id = ? AND store = ? AND id = ?",
    ),
    record: query<{ data: string; updated: number }>(
      db,
      "SELECT data, updated FROM docs WHERE user_id = ? AND store = ? AND id = ? AND data IS NOT NULL",
    ),
    next: query<{ n: number }>(db, "UPDATE counter SET n = n + 1 RETURNING n"),
    put: query(
      db,
      `INSERT INTO docs (user_id, store, id, data, updated, seq) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, store, id) DO UPDATE SET data = excluded.data, updated = excluded.updated, seq = excluded.seq`,
    ),
    hasFile: query<{ 1: number }>(db, "SELECT 1 FROM files WHERE user_id = ? AND hash = ?"),
    choirDocs: query<{ store: string; id: string; data: string }>(
      db,
      "SELECT store, id, data FROM docs WHERE user_id = ? AND store IN ('collections', 'songs') AND data IS NOT NULL",
    ),
    /** An account's claim on a file, used now: an upload, or asking whether the server has it. */
    addFile: query(
      db,
      "INSERT INTO files (user_id, hash, touched) VALUES (?, ?, ?) ON CONFLICT (user_id, hash) DO UPDATE SET touched = excluded.touched",
    ),
    touchFile: query(db, "UPDATE files SET touched = ? WHERE user_id = ? AND hash = ?"),
  };
}

export type Queries = ReturnType<typeof prepareQueries>;
