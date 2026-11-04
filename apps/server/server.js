// The sync server: accounts, each with its own library, and the files the
// libraries use. Browsers and the desktop app keep a copy of everything and
// sync with it (apps/web/src/sync.ts); the live output never waits on it.
//
//   node server.js                         serve on PORT (8090), data in DATA_DIR (./data)
//   node server.js add-user <name> [password]   a new account (a password is made up when none is given)
//   node server.js passwd <name> [password]
//   node server.js remove-user <name>
//   node server.js rename-user <name> <new name>
//   node server.js users
//   node server.js clean-files [--dry-run]     delete the files no record names any more (also daily)
//
// A record is a JSON document in a store (songs, themes, schedules…), with the
// time it was last changed on the device that changed it. The newer change
// wins. Every accepted change gets the next sequence number, and a device asks
// for the changes after the last number it has seen.
//
// Files (media, Bibles) are stored once, named by their SHA-256, and an
// account can read only the files it has uploaded. A file no record names
// any more (its presentation or picture deleted, or replaced by an edit) is
// deleted after a day unused (cleanFiles): a device uploads a file before the
// record that names it, and asking whether the server has a file counts as
// using it, so a file is never taken between the two.
//
// One thing is public: the church's songs, for the songs page (GET
// /api/public/songs), with only their words, credits and links, and the
// collections to filter them by. The church's account is the one named with
// `node server.js songs-account <name>`, else the only account there is.
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";
import { lookup as dnsLookup } from "node:dns";
import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { createRemoteRelay } from "./remote-relay.js";

export const STORES = [
  "songs",
  "themes",
  "presentations",
  "bibles",
  "media",
  "history",
  "schedules",
  "collections",
  "settings",
  "remoteDevices",
];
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
    CREATE TABLE IF NOT EXISTS config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO counter SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM counter);
  `);
  // when an account last uploaded or asked for the file (older data has none: long unused)
  if (
    !db
      .prepare("PRAGMA table_info(files)")
      .all()
      .some((c) => c.name === "touched")
  )
    db.exec("ALTER TABLE files ADD COLUMN touched INTEGER");
  return { db, dir };
}

// ---- files no record names any more

/** How long an unnamed file is kept: its record may still be on its way. */
export const FILE_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes what no live record names: an account's claim on a file when none
 * of its records holds the file's hash and it hasn't been used for
 * `graceMs`, then the files no account claims, and old leftovers of uploads.
 * Any live record counts, whatever its store: a wrong keep only costs disk.
 * With `dryRun`, only reports. Returns what went (or would), by account.
 */
export function cleanFiles(
  { db, dir },
  { now = Date.now(), graceMs = FILE_GRACE_MS, dryRun = false } = {},
) {
  const before = now - graceMs;
  const size = (path) => {
    try {
      return statSync(path).size;
    } catch {
      return 0;
    }
  };
  const owners = new Map();
  for (const r of db.prepare("SELECT hash FROM files").all())
    owners.set(r.hash, (owners.get(r.hash) ?? 0) + 1);
  // a claim used since it was looked at here stays
  const drop = db.prepare(
    "DELETE FROM files WHERE user_id = ? AND hash = ? AND (touched IS NULL OR touched < ?)",
  );
  const byAccount = {};
  for (const u of db.prepare("SELECT id, name FROM users").all()) {
    const live = db
      .prepare("SELECT data FROM docs WHERE user_id = ? AND data IS NOT NULL")
      .all(u.id);
    const named = new Set(live.flatMap((r) => r.data.match(/[0-9a-f]{64}/g) ?? []));
    for (const f of db.prepare("SELECT hash, touched FROM files WHERE user_id = ?").all(u.id)) {
      if (named.has(f.hash) || (f.touched ?? 0) >= before) continue;
      if (!dryRun && !drop.run(u.id, f.hash, before).changes) continue;
      owners.set(f.hash, owners.get(f.hash) - 1);
      const mine = (byAccount[u.name] ??= { files: 0, bytes: 0 });
      mine.files++;
      mine.bytes += size(join(dir, "files", f.hash));
    }
  }
  const owned = db.prepare("SELECT 1 FROM files WHERE hash = ?");
  const deleted = { files: 0, bytes: 0 };
  for (const f of readdirSync(join(dir, "files"))) {
    const path = join(dir, "files", f);
    if (!/^[0-9a-f]{64}$/.test(f) || owners.get(f) > 0) continue;
    // a file no one claims: one whose claims just went, or an old stray (an upload is claimed before it lands)
    if (!owners.has(f) && statSync(path).mtimeMs >= before) continue;
    if (!dryRun && owned.get(f)) continue;
    deleted.files++;
    deleted.bytes += size(path);
    if (!dryRun) rmSync(path, { force: true });
  }
  for (const f of readdirSync(join(dir, "files", "tmp"))) {
    const path = join(dir, "files", "tmp", f);
    if (statSync(path).mtimeMs < before && !dryRun) rmSync(path, { force: true });
  }
  return { byAccount, deleted };
}

// ---- accounts

const hashPassword = (password, salt = randomBytes(16).toString("hex")) =>
  `${salt}:${scryptSync(password, salt, 32).toString("hex")}`;
function passwordMatches(stored, password) {
  const [salt, hash] = stored.split(":");
  return timingSafeEqual(Buffer.from(hash, "hex"), scryptSync(password, salt, 32));
}
const tokenHash = (token) => createHash("sha256").update(token).digest("hex");
export const makePassword = () => randomBytes(9).toString("base64url");

const USER_NAME = /^[\w.@-]{1,64}$/;

export function addUser({ db }, name, password) {
  if (!USER_NAME.test(name))
    throw new Error("a user name is letters, digits and . _ @ - (up to 64)");
  if (password.length < 8) throw new Error("a password needs at least 8 characters");
  db.prepare("INSERT INTO users (name, password, created) VALUES (?, ?, ?)").run(
    name,
    hashPassword(password),
    Date.now(),
  );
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
 * Renames an account: its library, files and password stay, and so do its
 * sign-ins (the devices learn the new name on their next sync). The songs
 * page keeps showing it when it did.
 */
export function renameUser({ db }, name, to) {
  if (!USER_NAME.test(to)) throw new Error("a user name is letters, digits and . _ @ - (up to 64)");
  if (!db.prepare("SELECT 1 FROM users WHERE name = ?").get(name))
    throw new Error(`no user ${name}`);
  if (db.prepare("SELECT 1 FROM users WHERE name = ?").get(to)) throw new Error(`${to} is taken`);
  db.prepare("UPDATE users SET name = ? WHERE name = ?").run(to, name);
  db.prepare("UPDATE config SET value = ? WHERE key = 'songs_account' AND value = ?").run(to, name);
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
  for (const f of readdirSync(join(dir, "files")))
    if (/^[0-9a-f]{64}$/.test(f) && !owned.get(f)) rmSync(join(dir, "files", f), { force: true });
  return true;
}

// ---- fetching a link for an account (a picture or video on another site)

const FETCH_MAX = 1024 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 120_000;

/** Addresses a link must never reach: this machine, its private networks, the others' services beside it. */
export function isPrivateAddress(address) {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = address.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPrivateAddress(mapped[1]);
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^ff/.test(v6);
}

/** Resolves a host for a request, refusing private addresses: checked as the connection is made, so a name can't change in between. */
const publicLookup = (allowPrivate) => (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const bad = !allowPrivate && addresses.find((a) => isPrivateAddress(a.address));
    if (bad)
      return callback(
        Object.assign(new Error(`${hostname} is a private address`), { code: "EPRIVATE" }),
      );
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** GETs a public http(s) address, following up to 3 redirects (each checked); resolves to the response. `allowPrivate` is for tests only. */
export function fetchPublic(
  link,
  { redirects = 3, allowPrivate = false, timeout = FETCH_TIMEOUT_MS } = {},
) {
  return new Promise((resolve, reject) => {
    let url;
    try {
      url = new URL(link);
    } catch {
      return reject(new HttpError(400, "not a web address"));
    }
    if (url.protocol !== "https:" && url.protocol !== "http:")
      return reject(new HttpError(400, "only http and https links"));
    const literal = url.hostname.replace(/^\[|\]$/g, "");
    if (!allowPrivate && isIP(literal) && isPrivateAddress(literal))
      return reject(new HttpError(400, "a private address"));
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        lookup: publicLookup(allowPrivate),
        headers: { "User-Agent": "Presenter (church presentation app)", Accept: "*/*" },
        timeout,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (!redirects) return reject(new HttpError(502, "too many redirects"));
          return resolve(
            fetchPublic(new URL(res.headers.location, url).href, {
              redirects: redirects - 1,
              allowPrivate,
              timeout,
            }),
          );
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new HttpError(502, `the site answered ${res.statusCode}`));
        }
        resolve(res);
      },
    );
    req.on("timeout", () => req.destroy(new HttpError(504, "the site took too long")));
    req.on("error", (e) =>
      reject(
        e instanceof HttpError
          ? e
          : new HttpError(
              e.code === "EPRIVATE" ? 400 : 502,
              e.code === "EPRIVATE"
                ? "a private address"
                : `can't reach the site (${e.code ?? e.message})`,
            ),
      ),
    );
    req.end();
  });
}

/** Where video sites describe a link (oEmbed): its title and still picture. */
const OEMBED = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, "https://www.youtube.com/oembed?format=json&url="],
  [/(^|\.)vimeo\.com$/, "https://vimeo.com/api/oembed.json?url="],
  [/(^|\.)dailymotion\.com$|^dai\.ly$/, "https://www.dailymotion.com/services/oembed?url="],
  [/(^|\.)tiktok\.com$/, "https://www.tiktok.com/oembed?url="],
];

// ---- AI: a service plan from a sermon (for testing on the Claude CLI; see ai-helper.mjs)

// a document's outline and a few rounds of feedback on it, for a couple of services a day
const AI_DAILY = 60;
const SERMON_MAX = 60_000;

/** Songs from the church's library that fit a sermon, by id. */
const SONGS_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["id", "when", "reason"],
    properties: {
      id: { type: "string" },
      when: { type: "string", enum: ["opening", "before the sermon", "response", "closing"] },
      reason: { type: "string" },
    },
  },
};

const block = { type: "integer" };
const SLIDE_KINDS = ["title", "section", "point", "text", "quote", "closing"];
const LEFT_OUT = ["cue", "note", "repeat"];
/** What Claude answers for a document (`/api/ai/slides`): its outline as slides, by block numbers, never words of its own. */
export const SLIDES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "kind", "structure", "note", "slides", "left", "passages", "songs"],
  properties: {
    title: { type: "string" },
    kind: { type: "string", enum: ["sermon", "other"] },
    structure: { type: "string", enum: ["document", "proposed"] },
    note: { type: "string" },
    slides: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "heading", "section", "from", "to"],
        properties: {
          kind: { type: "string", enum: SLIDE_KINDS },
          heading: { anyOf: [block, { type: "null" }] },
          section: { anyOf: [block, { type: "null" }] },
          from: block,
          to: block,
        },
      },
    },
    left: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["from", "to", "why"],
        properties: { from: block, to: block, why: { type: "string", enum: LEFT_OUT } },
      },
    },
    passages: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ref", "at", "how"],
        properties: {
          ref: { type: "string" },
          at: block,
          how: { type: "string", enum: ["cited", "named", "quoted"] },
        },
      },
    },
    songs: SONGS_SCHEMA,
  },
};

export const SLIDES_SYSTEM = `You make the slides for a church's screen from a document: usually a sermon or sermon notes, sometimes something else (an announcement, a report, a budget proposal). The slides are the document as its author wrote it, in its order and its structure, divided into slides. The words on them are the document's own.

The document comes as numbered blocks, one per line: "[12] text". A heading is one block, marked (heading); every other line is split into its sentences, one block each, marked (bold) when the line is in bold. Each item of a list written in one paragraph ("(1) … (2) …") starts a block of its own.

You never write slide text. You only choose blocks by their numbers; the app copies their exact words onto the slides. Don't interpret, summarise, shorten or translate.

Follow the document's outline exactly:
- Every heading, numbered or lettered point and sub-point becomes a slide, in the document's order: its title; each section (a main point such as "I." or "II.", an introduction, a conclusion); each point under a section ("A.", "B."), with its items ("(1)", "(2)", "(a)") as the slide's text, in their order.
- Every sentence of the document goes on a slide. Never leave one out because it seems less important, long or repetitive: a long point keeps all of it, and the app spreads a slide's text over as many screens as it needs. The only blocks left out are:
  - "cue": a line that only leads into what comes next, for the speaker ("Transition: Read Joshua 9:3-16.", "The second guideline is"), or a heading's own label line such as "Introduction:" when the next slide already shows it;
  - "note": a note to the speaker, not for the congregation ("[Comment on each point.]", "Pause here");
  - "repeat": the same words again, as they already are on a slide.
  List each in left, with its reason. Anything else left out is a mistake.

Give:
- title: a short name for the presentation, in the document's language. It names it in the library; it isn't shown on a slide.
- kind: "sermon" for a sermon or sermon notes, else "other".
- structure: "document" when the document marks its outline itself: headings, lines in bold, or labels such as "I.", "A.", "1." or "Introduction:" on the lines that are its points. "proposed" when it doesn't (a manuscript in plain paragraphs) and you chose which sentences are its points, even when its words say "the first guideline is". Then each point's heading is the sentence of the document that states it most plainly, still by number, and its sentences follow it in order.
- note: one or two plain sentences to the person preparing the service, in English, not shown on a slide: for "document", which outline you followed ("Title, introduction, four guidelines with their points, conclusion"); for "proposed", what you proposed and why.
- slides, in the document's order, no block on two slides:
  - kind: "title" for the opening slide with the document's title or theme (and its Bible passage when it gives one); "section" for a main point, introduction or conclusion heading; "point" for a point under a section, with its items; "text" for text with no heading of its own (an illustration, an explanation); "quote" for a quotation or a passage of Scripture the author quotes at length on its own; "closing" for the closing appeal or prayer.
  - heading: the number of the block that states the slide's point: the document's own heading or label for it. null when the slide needs none.
  - section: for a point, or text, under a section: the number of that section's heading block, so the slide shows where it belongs. null otherwise.
  - from, to: the first and last blocks of the slide's text, both included, in order. Start after the heading when it comes first. A slide that is its heading alone has from and to equal to the heading. A slide may run over blocks you leave out (a note in the middle of a point): they aren't shown, and the point stays one slide.
- left: what is on no slide, as from and to block numbers, and why ("cue", "note" or "repeat").
- passages: the Bible passages the document reads or relies on, in the order they come up, as references with English book names, such as "John 3:16-18" or "Psalm 23". For each, at: the block where it comes up, and how:
  - "cited": that block gives the reference ("Juan 3:16", "Rom. 8:28", "(Proverbs 18:13)", "(v.7)" read with the sermon's passage);
  - "named": it names the book and chapter or verse in words ("in the eighth chapter of Romans", "Paul tells the Corinthians");
  - "quoted": it quotes a verse, or plainly echoes one, without saying where it is from. Only when you are sure which verse it is.
  Give none for a document that doesn't use the Bible.
- songs: only for a sermon: up to 5 songs from the church's library that fit it, each with when it fits (opening, before the sermon, response, closing) and a short reason. Only ids from the library list. If none fit, or it isn't a sermon, give none.

The person preparing the service may ask for changes to your previous answer. Then make them, keep the rest as it was, and keep to everything above: the words stay the document's own, chosen by number, in the document's order. If they ask for words of your own (a new title on a slide, a summary), say in the note that the slides can only hold the document's words, and do what you can with them.

The document may be in English, Cebuano, Tagalog or a mix of them.`;

/** The request to Claude for a document's slides; with a previous answer and the feedback on it, for a revision. */
export function slidesPrompt({ blocks, songs, previous, feedback }) {
  const doc = blocks
    .map((b) => `[${b.id}]${b.kind === "text" ? "" : ` (${b.kind})`} ${b.text}`)
    .join("\n");
  const library = songs.map((s) => `${s.id} | ${s.title} | ${s.tags} | ${s.first}`).join("\n");
  const revision = previous
    ? `\n\n<previous_answer>\n${JSON.stringify(previous)}\n</previous_answer>\n\n<feedback>\n${feedback}\n</feedback>\n\nRevise the previous answer as the feedback asks.`
    : "";
  return `<document>\n${doc}\n</document>\n\nThe church's songs (id | title | tags | first line):\n${library || "(none)"}${revision}`;
}

/**
 * An answer for a document of `last` blocks, kept to what it may hold: block
 * numbers it has, slides in order with no block on two, and, worked out
 * here, the blocks on no slide and not left out (`unplaced`), for the
 * operator to see. Also checks a previous answer sent back for a revision.
 */
export function checkedPlan(output, last, library = []) {
  const isBlock = (n) => Number.isInteger(n) && n >= 1 && n <= last;
  const text = (v, max) =>
    String(v ?? "")
      .trim()
      .slice(0, max);
  const known = new Set(library.map((s) => s.id));
  const sermon = output?.kind === "sermon";
  const taken = new Set();
  const slides = [];
  for (const s of [...(output?.slides ?? [])]
    .filter((s) => isBlock(s?.from) && isBlock(s?.to) && s.from <= s.to)
    .sort((a, b) => a.from - b.from)
    .slice(0, 300)) {
    const heading = isBlock(s.heading) ? s.heading : null;
    const blocks = [...Array(s.to - s.from + 1)].map((_, i) => s.from + i).concat(heading ?? []);
    // a block already on a slide isn't put on another (one left out inside a slide's range isn't on it)
    if (blocks.some((b) => taken.has(b) && b !== heading)) continue;
    blocks.forEach((b) => taken.add(b));
    slides.push({
      kind: SLIDE_KINDS.includes(s.kind) ? s.kind : "text",
      heading,
      section: isBlock(s.section) ? s.section : null,
      from: s.from,
      to: s.to,
    });
  }
  const left = (output?.left ?? [])
    .filter((l) => isBlock(l?.from) && isBlock(l?.to) && l.from <= l.to)
    .slice(0, 500)
    .map((l) => ({ from: l.from, to: l.to, why: LEFT_OUT.includes(l.why) ? l.why : "cue" }));
  const out = new Set([
    ...taken,
    ...left.flatMap((l) => [...Array(l.to - l.from + 1)].map((_, i) => l.from + i)),
  ]);
  return {
    title: text(output?.title, 120),
    kind: sermon ? "sermon" : "other",
    structure: output?.structure === "proposed" ? "proposed" : "document",
    note: text(output?.note, 600),
    slides,
    left,
    unplaced: [...Array(last)].map((_, i) => i + 1).filter((n) => !out.has(n)),
    passages: (output?.passages ?? [])
      .filter((p) => isBlock(p?.at) && text(p?.ref, 60))
      .slice(0, 60)
      .map((p) => ({
        ref: text(p.ref, 60),
        at: p.at,
        how: ["cited", "named", "quoted"].includes(p.how) ? p.how : "cited",
      })),
    songs: sermon
      ? (output?.songs ?? [])
          .filter((s) => known.has(s?.id))
          .slice(0, 8)
          .map((s) => ({ id: s.id, when: text(s.when, 30), reason: text(s.reason, 240) }))
      : [],
  };
}

// A slide template's look from a description (`/api/ai/template`): one of the
// app's design families, colours and fonts from its list, nothing free-form
// (core/templates.ts templateFromStyle).
// core/templates.ts TEMPLATE_FONTS and core/designs.ts TEMPLATE_DESIGNS
const FONTS = [
  "Inter",
  "Source Serif 4",
  "Arial",
  "Verdana",
  "Georgia",
  "Times New Roman",
  "Helvetica",
  "Trebuchet MS",
  "Gill Sans",
  "Tahoma",
];
const DESIGNS = ["modern", "classic", "bold", "minimal"];
const hexColor = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
const type = {
  type: "object",
  additionalProperties: false,
  required: ["font", "color"],
  properties: { font: { type: "string", enum: FONTS }, color: hexColor },
};
export const TEMPLATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "design", "background", "accent", "heading", "body", "muted"],
  properties: {
    title: { type: "string" },
    design: { type: "string", enum: DESIGNS },
    background: hexColor,
    accent: hexColor,
    heading: type,
    body: type,
    muted: hexColor,
  },
};

export const TEMPLATE_SYSTEM = `You design the look of a church's slides from what the church describes ("dark blue, calm, for Advent"; "like our logo: gold on maroon"). A template lays out every kind of slide (the sermon's title, its sections, its points with their items, quotations, the closing) in one family, so you choose the family and its colours and type, not slide by slide.

Give:
- title: a short name for the look, in the description's language.
- design: the family.
  - "modern": left-aligned, a short accent rule under headings; clean and contemporary.
  - "classic": centred, a fine accent rule; suits a serif heading and a traditional church.
  - "bold": the title and sections on the accent colour, a bar of it beside each point; strong and energetic.
  - "minimal": type alone with wide margins; quiet and reflective, often on a light background.
- background: one solid colour for every slide. No gradients.
- accent: the colour of rules and bars, and in "bold" the background of the title and sections.
- heading and body: each a font from the list and a colour. Inter is a clean sans-serif, Source Serif 4 a readable serif; prefer them, as the app carries them to every screen. Use at most two fonts.
- muted: the colour of small labels (the section a point is under, the passage under the title).

It is read from the back of a church: the heading and muted colours must contrast with the background at 3:1 or more, the body colour at 4.5:1 or more, and in "bold" white or near-black text must read on the accent. Prefer a dark background with light text for a dark room, a light one for a bright room. Keep it professional and restrained: one accent colour, used sparingly.`;

/** Claude through the helper on this machine's socket (ai-helper.mjs). */
export function socketAi(socket) {
  return (job) =>
    new Promise((resolve, reject) => {
      const req = httpRequest(
        { socketPath: socket, path: "/run", method: "POST", timeout: 300_000 },
        (res) => {
          let text = "";
          res
            .on("data", (d) => (text += d))
            .on("end", () => {
              let body;
              try {
                body = JSON.parse(text);
              } catch {
                return reject(new HttpError(502, "the AI helper gave no answer"));
              }
              res.statusCode === 200
                ? resolve(body.output)
                : reject(new HttpError(502, body.error ?? "the AI helper failed"));
            });
        },
      );
      req.on("timeout", () => req.destroy(new HttpError(504, "the AI took too long")));
      req.on("error", (e) =>
        reject(
          e instanceof HttpError
            ? e
            : new HttpError(
                503,
                e.code === "ENOENT" || e.code === "ECONNREFUSED"
                  ? "AI isn't set up on this server"
                  : `the AI helper: ${e.code ?? e.message}`,
              ),
        ),
      );
      req.end(JSON.stringify(job));
    });
}

/** Names the account whose songs the public songs page shows; null to go back to "the only account". */
export function setSongsAccount({ db }, name) {
  if (name === null) return void db.prepare("DELETE FROM config WHERE key = 'songs_account'").run();
  if (!db.prepare("SELECT 1 FROM users WHERE name = ?").get(name))
    throw new Error(`no user ${name}`);
  db.prepare(
    "INSERT INTO config (key, value) VALUES ('songs_account', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  ).run(name);
}

/** The account the songs page shows: the one named, else the only one; undefined when there is none. */
export function songsAccount({ db }) {
  const named = db.prepare("SELECT value FROM config WHERE key = 'songs_account'").get()?.value;
  if (named) return db.prepare("SELECT id, name FROM users WHERE name = ?").get(named);
  const users = db.prepare("SELECT id, name FROM users LIMIT 2").all();
  return users.length === 1 ? users[0] : undefined;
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

/**
 * `allowPrivateFetch`: links to private addresses may be fetched (the tests, which serve their pictures locally).
 * `ai`: runs Claude for a job ({ system, prompt, schema }) and resolves to its output; by default the
 * helper on PRESENTER_AI_SOCKET, or none (the tests give a stand-in).
 */
export function createApi(
  data,
  {
    allowPrivateFetch = false,
    ai = process.env.PRESENTER_AI_SOCKET ? socketAi(process.env.PRESENTER_AI_SOCKET) : null,
    now = Date.now,
  } = {},
) {
  const aiUse = new Map();
  const { db, dir } = data;
  const failures = new Map();
  const q = {
    user: db.prepare("SELECT id, name, password, created FROM users WHERE name = ?"),
    devices: db.prepare("SELECT count(*) AS n FROM tokens WHERE user_id = ?"),
    dropOthers: db.prepare("DELETE FROM tokens WHERE user_id = ? AND hash != ?"),
    token: db.prepare(
      "SELECT users.id, users.name FROM tokens JOIN users ON users.id = tokens.user_id WHERE tokens.hash = ?",
    ),
    addToken: db.prepare("INSERT INTO tokens (hash, user_id, created) VALUES (?, ?, ?)"),
    dropToken: db.prepare("DELETE FROM tokens WHERE hash = ?"),
    changes: db.prepare(
      "SELECT store, id, data, updated, seq FROM docs WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?",
    ),
    doc: db.prepare("SELECT updated FROM docs WHERE user_id = ? AND store = ? AND id = ?"),
    record: db.prepare(
      "SELECT data, updated FROM docs WHERE user_id = ? AND store = ? AND id = ? AND data IS NOT NULL",
    ),
    next: db.prepare("UPDATE counter SET n = n + 1 RETURNING n"),
    put: db.prepare(`INSERT INTO docs (user_id, store, id, data, updated, seq) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, store, id) DO UPDATE SET data = excluded.data, updated = excluded.updated, seq = excluded.seq`),
    hasFile: db.prepare("SELECT 1 FROM files WHERE user_id = ? AND hash = ?"),
    choirDocs: db.prepare(
      "SELECT store, id, data FROM docs WHERE user_id = ? AND store IN ('collections', 'songs') AND data IS NOT NULL",
    ),
    // an account's claim on a file, used now (an upload, or asking whether the server has it)
    addFile: db.prepare(
      "INSERT INTO files (user_id, hash, touched) VALUES (?, ?, ?) ON CONFLICT (user_id, hash) DO UPDATE SET touched = excluded.touched",
    ),
    touchFile: db.prepare("UPDATE files SET touched = ? WHERE user_id = ? AND hash = ?"),
  };
  const filePath = (hash) => join(dir, "files", hash);

  function signedIn(req) {
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1];
    const user = token && q.token.get(tokenHash(token));
    if (!user) throw new HttpError(401, "not signed in");
    return { ...user, token };
  }

  // behind the proxy, the client's address is the first in X-Forwarded-For
  const address = (req) =>
    String(req.headers["x-forwarded-for"] ?? req.socket.remoteAddress)
      .split(",")[0]
      .trim();

  /** The account, if the password is right; wrong ones count against the address, here and in a password change alike. */
  function checkPassword(req, name, password) {
    const from = address(req);
    const tries = failures.get(from);
    if (tries && tries.count >= MAX_TRIES && Date.now() - tries.at < LOCK_MS)
      throw new HttpError(429, "too many wrong passwords; try again in a few minutes");
    const user = typeof name === "string" && q.user.get(name.trim());
    if (!user || typeof password !== "string" || !passwordMatches(user.password, password)) {
      failures.set(from, {
        count: (tries && Date.now() - tries.at < LOCK_MS ? tries.count : 0) + 1,
        at: Date.now(),
      });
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
    if (typeof password !== "string" || password.length < 8)
      throw new HttpError(400, "a password needs at least 8 characters");
    try {
      checkPassword(req, user.name, current);
    } catch (e) {
      throw e.status === 403 ? new HttpError(403, "the current password is wrong") : e;
    }
    setPassword(data, user.name, password, tokenHash(user.token));
    send(res, 200, { ok: true });
  }

  /** The songs page's songs: every song of the church's account, with only what a singer needs, and its collections. */
  function publicSongs(res) {
    const user = songsAccount(data);
    if (!user) throw new HttpError(404, "no songs page on this server");
    const rows = q.choirDocs
      .all(user.id)
      .map((r) => ({ store: r.store, id: r.id, data: JSON.parse(r.data) }));
    const songs = rows
      .filter((r) => r.store === "songs")
      .map(({ id, data: s }) => ({
        id,
        title: s.title ?? "",
        author: s.author ?? "",
        copyright: s.copyright ?? "",
        sections: s.sections ?? [],
        links: s.links ?? [],
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
    const known = new Set(songs.map((s) => s.id));
    const collections = rows
      .filter((r) => r.store === "collections")
      .map((r) => ({
        id: r.id,
        title: String(r.data.title ?? ""),
        songIds: (r.data.songIds ?? []).filter((id) => known.has(id)),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));
    send(res, 200, { account: user.name, collections, songs });
  }

  /** A link fetched for a signed-in account, passed on as it comes (a picture or video to keep in the library). */
  async function fetchLink(req, res) {
    const { url } = await readJson(req);
    if (typeof url !== "string") throw new HttpError(400, "url: expected an address");
    const from = await fetchPublic(url, { allowPrivate: allowPrivateFetch });
    const size = Number(from.headers["content-length"] ?? 0);
    if (size > FETCH_MAX) {
      from.destroy();
      throw new HttpError(413, "too large (over 1 GB)");
    }
    res.writeHead(200, {
      "Content-Type": from.headers["content-type"] ?? "application/octet-stream",
      "Cache-Control": "no-store",
      ...(size ? { "Content-Length": size } : {}),
    });
    let seen = 0;
    from.on("data", (chunk) => {
      seen += chunk.length;
      if (seen > FETCH_MAX) from.destroy(), res.destroy();
    });
    await pipeline(from, res);
  }

  /** A video link's title and still, from its site; always answers, with nothing when the site doesn't. */
  async function linkInfo(req, res) {
    const { url } = await readJson(req);
    let host = "";
    try {
      host = new URL(url).hostname.replace(/^(www|m)\./, "");
    } catch {
      return send(res, 200, {});
    }
    const provider = OEMBED.find(([re]) => re.test(host));
    if (!provider) return send(res, 200, {});
    try {
      const from = await fetchPublic(provider[1] + encodeURIComponent(url), {
        allowPrivate: allowPrivateFetch,
        timeout: 8000,
      });
      let body = "";
      for await (const chunk of from) {
        body += chunk;
        if (body.length > 1024 * 1024) throw new Error("too long");
      }
      const info = JSON.parse(body);
      send(res, 200, {
        ...(typeof info.title === "string" ? { title: info.title.slice(0, 200) } : {}),
        ...(typeof info.thumbnail_url === "string" && info.thumbnail_url.startsWith("https://")
          ? { thumbnail: info.thumbnail_url }
          : {}),
      });
    } catch {
      send(res, 200, {});
    }
  }

  /** Counts a use of the AI against the account's daily limit. */
  function countAiUse(user) {
    const today = new Date().toISOString().slice(0, 10);
    const use = aiUse.get(user.id);
    const count = use?.day === today ? use.count : 0;
    if (count >= AI_DAILY)
      throw new HttpError(
        429,
        `the AI has been asked ${AI_DAILY} times for this account today; try again tomorrow`,
      );
    aiUse.set(user.id, { day: today, count: count + 1 });
  }

  /**
   * Slides, Bible passages and songs for a document, which comes in numbered
   * blocks (core/document.ts documentBlocks). Claude answers with block
   * numbers only; any number the document doesn't have is dropped here, so
   * the slides can only ever hold the document's own words. With `previous`
   * (an answer, checked again here) and `feedback`, it revises that answer.
   */
  async function aiSlides(user, req, res) {
    if (!ai) throw new HttpError(503, "AI isn't set up on this server");
    const { blocks, songs = [], previous, feedback } = await readJson(req);
    if (!Array.isArray(blocks) || !blocks.length || blocks.length > 5000)
      throw new HttpError(400, "blocks: expected the document's numbered blocks");
    if (!Array.isArray(songs) || songs.length > 5000)
      throw new HttpError(400, "songs: expected a list");
    if (
      previous !== undefined &&
      (typeof feedback !== "string" || !feedback.trim() || feedback.length > 4000)
    )
      throw new HttpError(400, "feedback: expected what to change, with the previous answer");
    const doc = blocks.map((b) => ({
      id: Number(b?.id),
      text: String(b?.text ?? "")
        .replace(/\s+/g, " ")
        .trim(),
      kind: ["heading", "bold"].includes(b?.kind) ? b.kind : "text",
    }));
    if (doc.some((b, i) => b.id !== i + 1))
      throw new HttpError(400, "blocks: expected them numbered from 1, in order");
    if (doc.reduce((n, b) => n + b.text.length, 0) > SERMON_MAX)
      throw new HttpError(
        413,
        `the document is too long (over ${SERMON_MAX.toLocaleString("en")} characters)`,
      );
    countAiUse(user);
    const library = songs
      .filter((s) => s && typeof s.id === "string")
      .map((s) => ({
        id: s.id,
        title: String(s.title ?? "").slice(0, 120),
        tags: String(s.tags ?? "").slice(0, 80),
        first: String(s.first ?? "").slice(0, 80),
      }));
    // what the browser sends back is checked like a fresh answer; only what Claude may give goes back to it
    const before =
      previous === undefined
        ? undefined
        : (({ unplaced, ...rest }) => rest)(checkedPlan(previous, doc.length, library));
    const output = await ai({
      system: SLIDES_SYSTEM,
      prompt: slidesPrompt({
        blocks: doc,
        songs: library,
        previous: before,
        feedback: feedback?.trim(),
      }),
      schema: SLIDES_SCHEMA,
    });
    send(res, 200, checkedPlan(output, doc.length, library));
  }

  /** A slide template's look from what the church describes: only colours, the app's fonts and its layouts. */
  async function aiTemplate(user, req, res) {
    if (!ai) throw new HttpError(503, "AI isn't set up on this server");
    const { description } = await readJson(req);
    if (typeof description !== "string" || !description.trim())
      throw new HttpError(400, "description: expected what the look should be");
    if (description.length > 1000)
      throw new HttpError(413, "the description is too long (over 1,000 characters)");
    countAiUse(user);
    const output = await ai({
      system: TEMPLATE_SYSTEM,
      prompt: `<description>\n${description.trim()}\n</description>`,
      schema: TEMPLATE_SCHEMA,
    });
    const color = (v, fallback) =>
      typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback;
    const look = (x, fallback) => ({
      font: FONTS.includes(x?.font) ? x.font : "Inter",
      color: color(x?.color, fallback),
    });
    // the browser makes the colours readable where they aren't (core/templates.ts templateFromStyle)
    send(res, 200, {
      title:
        String(output?.title ?? "")
          .trim()
          .slice(0, 60) || "New look",
      design: DESIGNS.includes(output?.design) ? output.design : "modern",
      background: color(output?.background, "#16181d"),
      accent: color(output?.accent, "#d9a441"),
      heading: look(output?.heading, "#ffffff"),
      body: look(output?.body, "#e5e7eb"),
      muted: color(output?.muted, "#9aa3b2"),
    });
  }

  function changes(user, url, res) {
    const since = Number(url.searchParams.get("since") ?? 0) || 0;
    const rows = q.changes.all(user.id, since, PAGE);
    send(res, 200, {
      docs: rows.map((r) => ({
        store: r.store,
        id: r.id,
        updated: r.updated,
        seq: r.seq,
        data: r.data === null ? null : JSON.parse(r.data),
      })),
      seq: rows.at(-1)?.seq ?? since,
      more: rows.length === PAGE,
      // the account's name now: a device signed in before a rename learns it
      name: user.name,
    });
  }

  async function putDocs(user, req, res) {
    const { docs } = await readJson(req);
    if (!Array.isArray(docs)) throw new HttpError(400, "docs: expected a list");
    let accepted = 0;
    db.exec("BEGIN");
    try {
      for (const d of docs) {
        if (
          !STORES.includes(d?.store) ||
          typeof d.id !== "string" ||
          !d.id ||
          d.id.length > 512 ||
          !Number.isFinite(d.updated)
        )
          throw new HttpError(400, `not a record: ${JSON.stringify(d).slice(0, 100)}`);
        // the newer change wins; on a tie, the one that arrives last
        const current = q.doc.get(user.id, d.store, d.id);
        if (current && current.updated > d.updated) continue;
        q.put.run(
          user.id,
          d.store,
          d.id,
          d.data == null ? null : JSON.stringify(d.data),
          d.updated,
          q.next.get().n,
        );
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
    if (Number(req.headers["content-length"] ?? 0) > MAX_FILE)
      throw new HttpError(413, "too large");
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
        if (sum.digest("hex") !== hash)
          throw new HttpError(400, "the file does not match its name");
        // the owner first: removeUser and cleanFiles delete files nobody owns
        q.addFile.run(user.id, hash, now());
        renameSync(tmp, filePath(hash));
      } finally {
        rmSync(tmp, { force: true });
      }
    }
    q.addFile.run(user.id, hash, now());
    send(res, 200, { ok: true });
  }

  /** Which of these files the account has not uploaded yet. */
  async function missingFiles(user, req, res) {
    const { hashes } = await readJson(req);
    if (!Array.isArray(hashes)) throw new HttpError(400, "hashes: expected a list");
    const missing = [];
    for (const h of hashes) {
      if (typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h)) continue;
      // one the server has is used now: its record is about to come, so it isn't cleaned away meanwhile
      if (q.hasFile.get(user.id, h) && existsSync(filePath(h))) q.touchFile.run(now(), user.id, h);
      else missing.push(h);
    }
    send(res, 200, { missing });
  }

  function getFile(user, hash, req, res) {
    if (!q.hasFile.get(user.id, hash) || !existsSync(filePath(hash)))
      throw new HttpError(404, "no such file");
    const size = statSync(filePath(hash)).size;
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": size,
      "Cache-Control": "private, max-age=31536000, immutable",
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(filePath(hash)).pipe(res);
  }

  // the remote, online: a relay between remotes and the operator page presenting (remote-relay.js)
  const relay = createRemoteRelay({
    userOf: (token) => (token ? q.token.get(tokenHash(token)) : null) ?? null,
    address,
  });

  async function handle(req, res) {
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
      if (path === "/api/public/songs" && req.method === "GET") return publicSongs(res);
      const user = signedIn(req);
      if (path === "/api/me" && req.method === "GET")
        return send(res, 200, {
          name: user.name,
          created: q.user.get(user.name).created,
          devices: q.devices.get(user.id).n,
          songsPage: songsAccount(data)?.id === user.id,
        });
      if (path === "/api/password" && req.method === "POST")
        return await changePassword(user, req, res);
      if (path === "/api/remote/sessions" && req.method === "GET")
        return send(res, 200, { sessions: relay.sessions(user.id) });
      if (path === "/api/fetch" && req.method === "POST") return await fetchLink(req, res);
      if (path === "/api/ai/slides" && req.method === "POST") return await aiSlides(user, req, res);
      if (path === "/api/ai/template" && req.method === "POST")
        return await aiTemplate(user, req, res);
      if (path === "/api/link-info" && req.method === "POST") return await linkInfo(req, res);
      if (path === "/api/logout-others" && req.method === "POST")
        return (q.dropOthers.run(user.id, tokenHash(user.token)), send(res, 200, { ok: true }));
      if (path === "/api/logout" && req.method === "POST")
        return (q.dropToken.run(tokenHash(user.token)), send(res, 200, { ok: true }));
      if (path === "/api/changes" && req.method === "GET") return changes(user, url, res);
      if (path === "/api/docs" && req.method === "POST") return await putDocs(user, req, res);
      // one record of the account, whole (the songs page edits a song without losing what it doesn't show)
      const one = /^\/api\/docs\/(\w+)\/(.+)$/.exec(path);
      if (one && req.method === "GET") {
        const row =
          STORES.includes(one[1]) && q.record.get(user.id, one[1], decodeURIComponent(one[2]));
        if (!row) throw new HttpError(404, "no such record");
        return send(res, 200, { data: JSON.parse(row.data), updated: row.updated });
      }
      if (path === "/api/files/missing" && req.method === "POST")
        return await missingFiles(user, req, res);
      const file = /^\/api\/files\/([0-9a-f]{64})$/.exec(path);
      if (file && req.method === "PUT") return await putFile(user, file[1], req, res);
      if (file && (req.method === "GET" || req.method === "HEAD"))
        return getFile(user, file[1], req, res);
      throw new HttpError(404, "not found");
    } catch (e) {
      // (a client that went away mid-request is not the server's problem)
      if (!(e instanceof HttpError) && e.code !== "ECONNRESET") console.error(e);
      if (res.headersSent) return void res.destroy();
      // the rest of an unread upload is dropped with the connection
      res.setHeader("Connection", "close");
      send(res, e.status ?? 500, { error: e instanceof HttpError ? e.message : "server error" });
    }
  }
  // WebSockets: the remote's relay (an unknown one is closed)
  handle.upgrade = (req, socket) => relay.upgrade(req, socket) || socket.destroy();
  return handle;
}

// ---- the command line

/** What cleanFiles did, in a line: "japheth: 109 files (47.0 MB); deleted from disk: 109 files (47.0 MB)". */
function describeClean({ byAccount, deleted }) {
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
  const accounts = Object.entries(byAccount).map(
    ([name, c]) => `${name}: ${c.files} files (${mb(c.bytes)})`,
  );
  return `${accounts.join("; ") || "no account had any"}; deleted from disk: ${deleted.files} files (${mb(deleted.bytes)})`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = openData(resolve(process.env.DATA_DIR ?? "data"));
  const [command, name, given] = process.argv.slice(2);
  try {
    if (!command) {
      const port = Number(process.env.PORT ?? 8090);
      const api = createApi(data);
      createServer(api)
        .on("upgrade", api.upgrade)
        .listen(port, process.env.HOST ?? "0.0.0.0", () =>
          console.log(`presenter server on :${port}`),
        );
      // once a day (not at start: a deploy shouldn't delete anything by itself)
      setInterval(
        () => console.log(`cleaned files: ${describeClean(cleanFiles(data))}`),
        FILE_GRACE_MS,
      ).unref();
    } else if (command === "add-user" && name) {
      const password = given ?? makePassword();
      addUser(data, name, password);
      console.log(given ? `added ${name}` : `added ${name}, password: ${password}`);
    } else if (command === "passwd" && name) {
      const password = given ?? makePassword();
      setPassword(data, name, password);
      console.log(given ? `changed ${name}'s password` : `${name}'s new password: ${password}`);
    } else if (command === "remove-user" && name) {
      console.log(
        removeUser(data, name)
          ? `removed ${name}, their library, and files no one else has`
          : `no user ${name}`,
      );
    } else if (command === "rename-user" && name && given) {
      renameUser(data, name, given);
      console.log(`renamed ${name} to ${given}`);
    } else if (command === "songs-account") {
      if (name) setSongsAccount(data, name);
      console.log(
        songsAccount(data)
          ? `the songs page shows ${songsAccount(data).name}'s songs`
          : "the songs page shows nothing: name an account",
      );
    } else if (command === "clean-files") {
      const dryRun = name === "--dry-run";
      console.log(
        `${dryRun ? "would clean" : "cleaned"}: ${describeClean(cleanFiles(data, { dryRun }))}`,
      );
    } else if (command === "users") {
      for (const u of data.db.prepare("SELECT name, created FROM users ORDER BY name").all())
        console.log(`${u.name}\t${new Date(u.created).toISOString().slice(0, 10)}`);
    } else {
      console.log(
        "usage: node server.js [add-user <name> [password] | passwd <name> [password] | remove-user <name> | rename-user <name> <new name> | users | songs-account [name] | clean-files [--dry-run]]",
      );
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
