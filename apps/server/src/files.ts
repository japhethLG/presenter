import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { type Data, filePath, HASH } from "./data.ts";

/** How long an unnamed file is kept: its record may still be on its way. */
export const FILE_GRACE_MS = 24 * 60 * 60 * 1000;

export interface CleanOptions {
  now?: number;
  graceMs?: number;
  /** Only report what would go. */
  dryRun?: boolean;
}

export interface CleanReport {
  /** The claims dropped, by account name. */
  byAccount: Record<string, { files: number; bytes: number }>;
  /** The files deleted from disk. */
  deleted: { files: number; bytes: number };
}

const sizeOf = (path: string) => {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
};

/**
 * Deletes what no live record names: an account's claim on a file when none of its records holds
 * the file's hash and it hasn't been used for `graceMs`, then the files no account claims, and old
 * leftovers of uploads. Any live record counts, whatever its store: a wrong keep only costs disk.
 *
 * A device uploads a file before the record that names it, and asking whether the server has a
 * file counts as using it, so a file is never taken between the two.
 */
export function cleanFiles(
  { db, dir }: Data,
  { now = Date.now(), graceMs = FILE_GRACE_MS, dryRun = false }: CleanOptions = {},
): CleanReport {
  const before = now - graceMs;
  const owners = new Map<string, number>();
  for (const r of db.prepare("SELECT hash FROM files").all() as { hash: string }[]) {
    owners.set(r.hash, (owners.get(r.hash) ?? 0) + 1);
  }
  // A claim used since it was looked at here stays.
  const drop = db.prepare(
    "DELETE FROM files WHERE user_id = ? AND hash = ? AND (touched IS NULL OR touched < ?)",
  );
  const byAccount: CleanReport["byAccount"] = {};
  const users = db.prepare("SELECT id, name FROM users").all() as { id: number; name: string }[];
  for (const u of users) {
    const live = db
      .prepare("SELECT data FROM docs WHERE user_id = ? AND data IS NOT NULL")
      .all(u.id) as { data: string }[];
    const named = new Set(live.flatMap((r) => r.data.match(/[0-9a-f]{64}/g) ?? []));
    const claims = db.prepare("SELECT hash, touched FROM files WHERE user_id = ?").all(u.id) as {
      hash: string;
      touched: number | null;
    }[];
    for (const f of claims) {
      if (named.has(f.hash) || (f.touched ?? 0) >= before) continue;
      if (!dryRun && !drop.run(u.id, f.hash, before).changes) continue;
      owners.set(f.hash, (owners.get(f.hash) ?? 0) - 1);
      byAccount[u.name] ??= { files: 0, bytes: 0 };
      byAccount[u.name]!.files++;
      byAccount[u.name]!.bytes += sizeOf(filePath(dir, f.hash));
    }
  }
  const owned = db.prepare("SELECT 1 FROM files WHERE hash = ?");
  const deleted = { files: 0, bytes: 0 };
  for (const f of readdirSync(join(dir, "files"))) {
    const path = join(dir, "files", f);
    if (!HASH.test(f) || (owners.get(f) ?? 0) > 0) continue;
    // A file no one claims: one whose claims just went, or an old stray (an upload is claimed
    // before it lands).
    if (!owners.has(f) && statSync(path).mtimeMs >= before) continue;
    if (!dryRun && owned.get(f)) continue;
    deleted.files++;
    deleted.bytes += sizeOf(path);
    if (!dryRun) rmSync(path, { force: true });
  }
  for (const f of readdirSync(join(dir, "files", "tmp"))) {
    const path = join(dir, "files", "tmp", f);
    if (statSync(path).mtimeMs < before && !dryRun) rmSync(path, { force: true });
  }
  return { byAccount, deleted };
}

/** Deletes every file no account claims (after an account is removed). */
export function deleteUnclaimedFiles({ db, dir }: Data): void {
  // An upload records its owner before its file appears, so this never takes one in progress.
  const owned = db.prepare("SELECT 1 FROM files WHERE hash = ?");
  for (const f of readdirSync(join(dir, "files"))) {
    if (HASH.test(f) && !owned.get(f)) rmSync(filePath(dir, f), { force: true });
  }
}

/** A clean-up report in a line: "japheth: 109 files (47.0 MB); deleted from disk: 109 files (47.0 MB)". */
export function describeClean({ byAccount, deleted }: CleanReport): string {
  const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
  const accounts = Object.entries(byAccount).map(
    ([name, c]) => `${name}: ${c.files} files (${mb(c.bytes)})`,
  );
  return `${accounts.join("; ") || "no account had any"}; deleted from disk: ${deleted.files} files (${mb(deleted.bytes)})`;
}
