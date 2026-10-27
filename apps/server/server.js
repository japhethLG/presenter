// The sync server: accounts, each with its own library, and the files the
// libraries use. Browsers and the desktop app keep a copy of everything and
// sync with it (apps/web/src/sync.ts); the live output never waits on it.
//
//   node server.js                         serve on PORT (8090), data in DATA_DIR (./data)
//   node server.js add-user <name> [password]   a new account (a password is made up when none is given)
//   node server.js passwd <name> [password]
//   node server.js remove-user <name>
//   node server.js users
//
// A record is a JSON document in a store (songs, themes, schedules…), with the
// time it was last changed on the device that changed it. The newer change
// wins. Every accepted change gets the next sequence number, and a device asks
// for the changes after the last number it has seen.
//
// Files (media, Bibles) are stored once, named by their SHA-256, and an
// account can read only the files it has uploaded.
//
// One thing is public: the songs of the collections an account has made
// public, for its choir page (GET /api/public/songs?u=<name>), with only
// their words, credits and links.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

export const STORES = ["songs", "themes", "presentations", "bibles", "media", "history", "schedules", "collections", "settings"];
const MAX_JSON = 64 * 1024 * 1024;
const MAX_FILE = 4 * 1024 * 1024 * 1024;
const PAGE = 500;
// wrong passwords: after MAX_TRIES from one address, it waits LOCK_MS
const MAX_TRIES = 10;
const LOCK_MS = 10 * 60 * 1000;

export function openData(dir) {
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
    INSERT INTO counter SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM counter);
  `);
  return { db, dir };
}

// ---- accounts

const hashPassword = (password, salt = randomBytes(16).toString("hex")) => `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
function passwordMatches(stored, password) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}
const tokenHash = (token) => createHash("sha256").update(token).digest("hex");
export const makePassword = () => randomBytes(9).toString("base64url");

export function addUser({ db }, name, password) {
  if (!/^[\w.@-]{1,64}$/.test(name)) throw new Error("a user name is letters, digits and . _ @ - (up to 64)");
  if (password.length < 8) throw new Error("a password needs at least 8 characters");
  db.prepare("INSERT INTO users (name, password, created) VALUES (?, ?, ?)").run(name, hashPassword(password), Date.now());
}

/** Changes a password, and signs the account out everywhere except the device holding `keep` (a token's hash). */
export function setPassword({ db }, name, password, keep = "") {
  if (password.length < 8) throw new Error("a password needs at least 8 characters");
  const user = db.prepare("SELECT id FROM users WHERE name = ?").get(name);
  if (!user) throw new Error(`no user ${name}`);
  db.prepare("UPDATE users SET password = ? WHERE id = ?").run(hashPassword(password), user.id);
  db.prepare("DELETE FROM tokens WHERE user_id = ? AND hash != ?").run(user.id, keep);
}

/**
 * Removes an account, its library, and every file no account has (its own,
 * and any left by an upload that finished after its account was removed).
 * Returns false if there is no such account.
 */
export function removeUser({ db, dir }, name) {
  const user = db.prepare("SELECT id FROM users WHERE name = ?").get(name);
  if (!user) return false;
  db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
  // an upload records its owner before its file appears, so this never takes one in progress
  const owned = db.prepare("SELECT 1 FROM files WHERE hash = ?");
  for (const f of readdirSync(join(dir, "files"))) if (/^[0-9a-f]{64}$/.test(f) && !owned.get(f)) rmSync(join(dir, "files", f), { force: true });
  return true;
}

// ---- the HTTP API

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_JSON) throw new HttpError(413, "too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "not JSON");
  }
}

export function createApi(data) {
  const { db, dir } = data;
  const failures = new Map();
  const q = {
    user: db.prepare("SELECT id, name, password, created FROM users WHERE name = ?"),
    devices: db.prepare("SELECT count(*) AS n FROM tokens WHERE user_id = ?"),
    dropOthers: db.prepare("DELETE FROM tokens WHERE user_id = ? AND hash != ?"),
    token: db.prepare("SELECT users.id, users.name FROM tokens JOIN users ON users.id = tokens.user_id WHERE tokens.hash = ?"),
    addToken: db.prepare("INSERT INTO tokens (hash, user_id, created) VALUES (?, ?, ?)"),
    dropToken: db.prepare("DELETE FROM tokens WHERE hash = ?"),
    changes: db.prepare("SELECT store, id, data, updated, seq FROM docs WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?"),
    doc: db.prepare("SELECT updated FROM docs WHERE user_id = ? AND store = ? AND id = ?"),
    next: db.prepare("UPDATE counter SET n = n + 1 RETURNING n"),
    put: db.prepare(`INSERT INTO docs (user_id, store, id, data, updated, seq) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, store, id) DO UPDATE SET data = excluded.data, updated = excluded.updated, seq = excluded.seq`),
    hasFile: db.prepare("SELECT 1 FROM files WHERE user_id = ? AND hash = ?"),
    choirDocs: db.prepare("SELECT store, id, data FROM docs WHERE user_id = ? AND store IN ('collections', 'songs') AND data IS NOT NULL"),
    addFile: db.prepare("INSERT OR IGNORE INTO files (user_id, hash) VALUES (?, ?)"),
  };
  const filePath = (hash) => join(dir, "files", hash);

  function signedIn(req) {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    const user = token && q.token.get(tokenHash(token));
    if (!user) throw new HttpError(401, "not signed in");
    return { ...user, token };
  }

  // behind the proxy, the client's address is the first in X-Forwarded-For
  const address = (req) => String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress).split(",")[0].trim();

  /** The account, if the password is right; wrong ones count against the address, here and in a password change alike. */
  function checkPassword(req, name, password) {
    const from = address(req);
    const tries = failures.get(from);
    if (tries && tries.count >= MAX_TRIES && Date.now() - tries.at < LOCK_MS) throw new HttpError(429, "too many wrong passwords; try again in a few minutes");
    const user = typeof name === "string" && q.user.get(name.trim());
    if (!user || typeof password !== "string" || !passwordMatches(user.password, password)) {
      failures.set(from, { count: (tries && Date.now() - tries.at < LOCK_MS ? tries.count : 0) + 1, at: Date.now() });
      throw new HttpError(403, "wrong user name or password");
    }
    failures.delete(from);
    return user;
  }

  async function login(req, res) {
    const { name, password } = await readJson(req);
    const user = checkPassword(req, name, password);
    const token = randomBytes(32).toString("base64url");
    q.addToken.run(tokenHash(token), user.id, Date.now());
    send(res, 200, { token, name: user.name });
  }

  /** A new password, given the current one; the other devices are signed out, this one stays in. */
  async function changePassword(user, req, res) {
    const { current, password } = await readJson(req);
    if (typeof password !== "string" || password.length < 8) throw new HttpError(400, "a password needs at least 8 characters");
    try {
      checkPassword(req, user.name, current);
    } catch (e) {
      throw e.status === 403 ? new HttpError(403, "the current password is wrong") : e;
    }
    setPassword(data, user.name, password, tokenHash(user.token));
    send(res, 200, { ok: true });
  }

  /** The choir page's songs: those of the account's public collections, and only what a singer needs. */
  function publicSongs(url, res) {
    const user = q.user.get((url.searchParams.get("u") ?? "").trim());
    if (!user) throw new HttpError(404, "no such account");
    const rows = q.choirDocs.all(user.id).map((r) => ({ store: r.store, id: r.id, data: JSON.parse(r.data) }));
    const songs = new Map(rows.filter((r) => r.store === "songs").map((r) => [r.id, r.data]));
    const collections = rows
      .filter((r) => r.store === "collections" && r.data.public === true)
      .map((r) => ({ id: r.id, title: String(r.data.title ?? ""), songIds: (r.data.songIds ?? []).filter((id) => songs.has(id)) }))
      .sort((a, b) => a.title.localeCompare(b.title));
    const shared = [...new Set(collections.flatMap((c) => c.songIds))].map((id) => {
      const s = songs.get(id);
      return { id, title: s.title ?? "", author: s.author ?? "", copyright: s.copyright ?? "", ccli: s.ccli ?? "", sections: s.sections ?? [], links: s.links ?? [] };
    });
    send(res, 200, { account: user.name, collections, songs: shared.sort((a, b) => a.title.localeCompare(b.title)) });
  }

  function changes(user, url, res) {
    const since = Number(url.searchParams.get("since") ?? 0) || 0;
    const rows = q.changes.all(user.id, since, PAGE);
    send(res, 200, {
      docs: rows.map((r) => ({ store: r.store, id: r.id, updated: r.updated, seq: r.seq, data: r.data === null ? null : JSON.parse(r.data) })),
      seq: rows.at(-1)?.seq ?? since,
      more: rows.length === PAGE,
    });
  }

  async function putDocs(user, req, res) {
    const { docs } = await readJson(req);
    if (!Array.isArray(docs)) throw new HttpError(400, "docs: expected a list");
    let accepted = 0;
    db.exec("BEGIN");
    try {
      for (const d of docs) {
        if (!STORES.includes(d?.store) || typeof d.id !== "string" || !d.id || d.id.length > 512 || !Number.isFinite(d.updated))
          throw new HttpError(400, `not a record: ${JSON.stringify(d).slice(0, 100)}`);
        // the newer change wins; on a tie, the one that arrives last
        const current = q.doc.get(user.id, d.store, d.id);
        if (current && current.updated > d.updated) continue;
        q.put.run(user.id, d.store, d.id, d.data == null ? null : JSON.stringify(d.data), d.updated, q.next.get().n);
        accepted++;
      }
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    send(res, 200, { accepted });
  }

  async function putFile(user, hash, req, res) {
    if (Number(req.headers["content-length"] ?? 0) > MAX_FILE) throw new HttpError(413, "too large");
    if (existsSync(filePath(hash))) {
      // already here (another account, or an earlier try): the bytes must still match
      const sum = createHash("sha256");
      for await (const chunk of req) sum.update(chunk);
      if (sum.digest("hex") !== hash) throw new HttpError(400, "the file does not match its name");
    } else {
      const tmp = join(dir, "files", "tmp", `${hash}.${randomBytes(4).toString("hex")}`);
      const sum = createHash("sha256");
      let size = 0;
      try {
        await pipeline(
          req,
          async function* (source) {
            for await (const chunk of source) {
              size += chunk.length;
              if (size > MAX_FILE) throw new HttpError(413, "too large");
              sum.update(chunk);
              yield chunk;
            }
          },
          createWriteStream(tmp),
        );
        if (sum.digest("hex") !== hash) throw new HttpError(400, "the file does not match its name");
        // the owner first: removeUser deletes files nobody owns
        q.addFile.run(user.id, hash);
        renameSync(tmp, filePath(hash));
      } finally {
        rmSync(tmp, { force: true });
      }
    }
    q.addFile.run(user.id, hash);
    send(res, 200, { ok: true });
  }

  /** Which of these files the account has not uploaded yet. */
  async function missingFiles(user, req, res) {
    const { hashes } = await readJson(req);
    if (!Array.isArray(hashes)) throw new HttpError(400, "hashes: expected a list");
    send(res, 200, { missing: hashes.filter((h) => typeof h === "string" && /^[0-9a-f]{64}$/.test(h) && !(q.hasFile.get(user.id, h) && existsSync(filePath(h)))) });
  }

  function getFile(user, hash, req, res) {
    if (!q.hasFile.get(user.id, hash) || !existsSync(filePath(hash))) throw new HttpError(404, "no such file");
    const size = statSync(filePath(hash)).size;
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": size, "Cache-Control": "private, max-age=31536000, immutable" });
    if (req.method === "HEAD") return res.end();
    createReadStream(filePath(hash)).pipe(res);
  }

  return async function handle(req, res) {
    // the desktop app calls from its own origin (app://presenter), with a token, never cookies
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, OPTIONS");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      if (req.method === "OPTIONS") return void res.writeHead(204).end();
      const url = new URL(req.url, "http://x");
      const path = url.pathname.replace(/^.*?\/api\//, "/api/");
      if (path === "/api/login" && req.method === "POST") return await login(req, res);
      if (path === "/api/public/songs" && req.method === "GET") return publicSongs(url, res);
      const user = signedIn(req);
      if (path === "/api/me" && req.method === "GET") return send(res, 200, { name: user.name, created: q.user.get(user.name).created, devices: q.devices.get(user.id).n });
      if (path === "/api/password" && req.method === "POST") return await changePassword(user, req, res);
      if (path === "/api/logout-others" && req.method === "POST") return (q.dropOthers.run(user.id, tokenHash(user.token)), send(res, 200, { ok: true }));
      if (path === "/api/logout" && req.method === "POST") return (q.dropToken.run(tokenHash(user.token)), send(res, 200, { ok: true }));
      if (path === "/api/changes" && req.method === "GET") return changes(user, url, res);
      if (path === "/api/docs" && req.method === "POST") return await putDocs(user, req, res);
      if (path === "/api/files/missing" && req.method === "POST") return await missingFiles(user, req, res);
      const file = /^\/api\/files\/([0-9a-f]{64})$/.exec(path);
      if (file && req.method === "PUT") return await putFile(user, file[1], req, res);
      if (file && (req.method === "GET" || req.method === "HEAD")) return getFile(user, file[1], req, res);
      throw new HttpError(404, "not found");
    } catch (e) {
      // (a client that went away mid-request is not the server's problem)
      if (!(e instanceof HttpError) && e.code !== "ECONNRESET") console.error(e);
      if (res.headersSent) return void res.destroy();
      // the rest of an unread upload is dropped with the connection
      res.setHeader("Connection", "close");
      send(res, e.status ?? 500, { error: e instanceof HttpError ? e.message : "server error" });
    }
  };
}

// ---- the command line

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = openData(resolve(process.env.DATA_DIR ?? "data"));
  const [command, name, given] = process.argv.slice(2);
  try {
    if (!command) {
      const port = Number(process.env.PORT ?? 8090);
      createServer(createApi(data)).listen(port, process.env.HOST ?? "0.0.0.0", () => console.log(`presenter server on :${port}`));
    } else if (command === "add-user" && name) {
      const password = given ?? makePassword();
      addUser(data, name, password);
      console.log(given ? `added ${name}` : `added ${name}, password: ${password}`);
    } else if (command === "passwd" && name) {
      const password = given ?? makePassword();
      setPassword(data, name, password);
      console.log(given ? `changed ${name}'s password` : `${name}'s new password: ${password}`);
    } else if (command === "remove-user" && name) {
      console.log(removeUser(data, name) ? `removed ${name}, their library, and files no one else has` : `no user ${name}`);
    } else if (command === "users") {
      for (const u of data.db.prepare("SELECT name, created FROM users ORDER BY name").all()) console.log(`${u.name}\t${new Date(u.created).toISOString().slice(0, 10)}`);
    } else {
      console.log("usage: node server.js [add-user <name> [password] | passwd <name> [password] | remove-user <name> | users]");
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
