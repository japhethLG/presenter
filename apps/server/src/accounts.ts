import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Data } from "./data.ts";
import { deleteUnclaimedFiles } from "./files.ts";

const USER_NAME = /^[\w.@-]{1,64}$/;
const BAD_NAME = "a user name is letters, digits and . _ @ - (up to 64)";
const SHORT_PASSWORD = "a password needs at least 8 characters";

/** A password as stored: "salt:scrypt hash", both hex. */
export const hashPassword = (password: string, salt = randomBytes(16).toString("hex")) =>
  `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;

export function passwordMatches(stored: string, password: string): boolean {
  const [salt = "", hash = ""] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}

/** Sign-in tokens are stored by their SHA-256 only. */
export const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new random password, for the command line. */
export const makePassword = () => randomBytes(9).toString("base64url");

export function addUser({ db }: Data, name: string, password: string): void {
  if (!USER_NAME.test(name)) throw new Error(BAD_NAME);
  if (password.length < 8) throw new Error(SHORT_PASSWORD);
  db.prepare("INSERT INTO users (name, password, created) VALUES (?, ?, ?)").run(
    name,
    hashPassword(password),
    Date.now(),
  );
}

/** Changes a password, and signs the account out everywhere except the device holding `keep` (a token's hash). */
export function setPassword({ db }: Data, name: string, password: string, keep = ""): void {
  if (password.length < 8) throw new Error(SHORT_PASSWORD);
  const user = db.prepare("SELECT id FROM users WHERE name = ?").get(name) as
    | { id: number }
    | undefined;
  if (!user) throw new Error(`no user ${name}`);
  db.prepare("UPDATE users SET password = ? WHERE id = ?").run(hashPassword(password), user.id);
  db.prepare("DELETE FROM tokens WHERE user_id = ? AND hash != ?").run(user.id, keep);
}

/**
 * Renames an account. Its library, files, password and sign-ins stay (the devices learn the new
 * name on their next sync), and the songs page keeps showing it when it did.
 */
export function renameUser({ db }: Data, name: string, to: string): void {
  if (!USER_NAME.test(to)) throw new Error(BAD_NAME);
  if (!db.prepare("SELECT 1 FROM users WHERE name = ?").get(name)) {
    throw new Error(`no user ${name}`);
  }
  if (db.prepare("SELECT 1 FROM users WHERE name = ?").get(to)) throw new Error(`${to} is taken`);
  db.prepare("UPDATE users SET name = ? WHERE name = ?").run(to, name);
  db.prepare("UPDATE config SET value = ? WHERE key = 'songs_account' AND value = ?").run(to, name);
}

/**
 * Removes an account, its library, and every file no account has (its own, and any left by an
 * upload that finished after its account was removed). Returns false if there is no such account.
 */
export function removeUser(data: Data, name: string): boolean {
  const user = data.db.prepare("SELECT id FROM users WHERE name = ?").get(name) as
    | { id: number }
    | undefined;
  if (!user) return false;
  data.db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
  deleteUnclaimedFiles(data);
  return true;
}

// The public songs page shows one account's songs: the one named here, else the only account.

/** Names the account whose songs the public songs page shows; null to go back to "the only account". */
export function setSongsAccount({ db }: Data, name: string | null): void {
  if (name === null) {
    db.prepare("DELETE FROM config WHERE key = 'songs_account'").run();
    return;
  }
  if (!db.prepare("SELECT 1 FROM users WHERE name = ?").get(name)) {
    throw new Error(`no user ${name}`);
  }
  db.prepare(
    "INSERT INTO config (key, value) VALUES ('songs_account', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  ).run(name);
}

/** The account the songs page shows: the one named, else the only one; undefined when there is none. */
export function songsAccount({ db }: Data): { id: number; name: string } | undefined {
  const named = (
    db.prepare("SELECT value FROM config WHERE key = 'songs_account'").get() as
      | { value: string }
      | undefined
  )?.value;
  if (named) {
    return db.prepare("SELECT id, name FROM users WHERE name = ?").get(named) as
      | { id: number; name: string }
      | undefined;
  }
  const users = db.prepare("SELECT id, name FROM users LIMIT 2").all() as {
    id: number;
    name: string;
  }[];
  return users.length === 1 ? users[0] : undefined;
}
