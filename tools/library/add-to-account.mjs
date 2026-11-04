// Adds free songs and Bibles to an account on a Presenter server, through the
// same API the app syncs with; every device signed in to the account then
// gets them.
//
//   PRESENTER_PASSWORD=… node tools/library/add-to-account.mjs <server> <user> hymns <openhymnal folder>
//   PRESENTER_PASSWORD=… node tools/library/add-to-account.mjs <server> <user> bible <zefania.xml> [name] [abbrev]
//
// hymns: the public-domain hymns of the Open Hymnal Project (a checkout of
//   github.com/mzealey/openhymnal), one song per hymn (its first tune's file),
//   gathered in a collection "Open Hymnal". Run again, it updates them, except
//   songs edited in the app since.
// bible:  a Zefania XML Bible, stored in the app's own format.
//
// <server> is the site's address, e.g. https://bigclawdprojects.crabdance.com/presenter/
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { gzipSync } from "fflate";
import { readZefania } from "../../packages/core/src/openBible.ts";
import { songFromAbc } from "./abc.mjs";

const [server, user, what, source, ...rest] = process.argv.slice(2);
const password = process.env.PRESENTER_PASSWORD;
if (!server || !user || !source || !password || !["hymns", "bible"].includes(what)) {
  console.error(
    "usage: PRESENTER_PASSWORD=… node tools/library/add-to-account.mjs <server> <user> hymns <openhymnal folder> | bible <zefania.xml> [name] [abbrev]",
  );
  process.exit(2);
}
const base = new URL("api/", server.endsWith("/") ? server : `${server}/`);

const login = await fetch(new URL("login", base), {
  method: "POST",
  body: JSON.stringify({ name: user, password }),
});
if (!login.ok)
  throw new Error(`sign-in: ${login.status} ${(await login.json().catch(() => ({}))).error ?? ""}`);
const { token } = await login.json();
const auth = { Authorization: `Bearer ${token}` };
const api = async (path, init = {}) => {
  const res = await fetch(new URL(path, base), { ...init, headers: { ...init.headers, ...auth } });
  if (!res.ok)
    throw new Error(`${path}: ${res.status} ${(await res.json().catch(() => ({}))).error ?? ""}`);
  return res.json();
};

/** Sends records, in batches the server takes comfortably. */
async function put(docs) {
  for (let i = 0; i < docs.length; i += 200)
    await api("docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docs: docs.slice(i, i + 200) }),
    });
}

/** The account's current records of a store, by id. */
async function existing(store) {
  const out = new Map();
  for (let since = 0, more = true; more; ) {
    const page = await api(`changes?since=${since}`);
    for (const d of page.docs)
      if (d.store === store) d.data ? out.set(d.id, d.data) : out.delete(d.id);
    ({ seq: since, more } = page);
  }
  return out;
}

try {
  const updated = Date.now();
  if (what === "hymns") {
    const files = [];
    const walk = (d) => {
      for (const f of readdirSync(d).sort()) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith(".abc")) files.push(p);
      }
    };
    walk(source);
    // one song per hymn: a hymn's folder holds one file per tune, with the same words
    const songs = new Map();
    const titles = new Set();
    for (const f of files) {
      const id = `openhymnal:${basename(dirname(f))}`;
      if (songs.has(id)) continue;
      const song = songFromAbc(readFileSync(f, "utf8"), id);
      if (!song || titles.has(song.title.toLowerCase())) continue;
      titles.add(song.title.toLowerCase());
      songs.set(id, song);
    }
    const had = await existing("songs");
    const kept = [...songs.values()].filter((s) => had.get(s.id)?.edited);
    const fresh = [...songs.values()].filter((s) => !had.get(s.id)?.edited);
    await put(fresh.map((s) => ({ store: "songs", id: s.id, updated, data: s })));
    const collection = { id: "openhymnal", title: "Open Hymnal", songIds: [...songs.keys()] };
    await put([{ store: "collections", id: collection.id, updated, data: collection }]);
    console.log(
      `${user}: ${fresh.length} hymns${kept.length ? ` (${kept.length} edited in the app left as they are)` : ""}, in the collection "Open Hymnal"`,
    );
  } else {
    const bible = readZefania(readFileSync(source, "utf8"));
    if (rest[0]) bible.name = rest[0];
    if (rest[1]) bible.abbrev = rest[1];
    const bytes = gzipSync(new TextEncoder().encode(JSON.stringify(bible)), { level: 9 });
    const hash = createHash("sha256").update(bytes).digest("hex");
    const { missing } = await api("files/missing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hashes: [hash] }),
    });
    if (missing.length) await api(`files/${hash}`, { method: "PUT", body: bytes });
    // the record after its file, as the app does
    await put([
      {
        store: "bibles",
        id: bible.abbrev,
        updated,
        data: { id: bible.abbrev, name: bible.name, abbrev: bible.abbrev, hash, format: "json" },
      },
    ]);
    const verses = bible.books.reduce(
      (n, b) => n + b.chapters.reduce((m, c) => m + c.length, 0),
      0,
    );
    console.log(
      `${user}: ${bible.name} (${bible.abbrev}), ${bible.books.length} books, ${verses} verses`,
    );
  }
} finally {
  await fetch(new URL("logout", base), { method: "POST", headers: auth });
}
