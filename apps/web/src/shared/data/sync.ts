// Keeps this device's library (store.ts) in step with the server
// (apps/server): it sends the outbox, then fetches what changed
// since the last time. It runs after every change, every few seconds, and when
// the network comes back. Without a connection the app carries on with its own
// copy and catches up later.
//
// The web version always has an account on its own server. The desktop app
// keeps its library to itself until it is signed in to one.
import {
  cursor,
  dropUnusedFiles,
  forgetLibrary,
  getAll,
  keepFile,
  localFile,
  outbox,
  queueEverything,
  receive,
  sent,
  setCursor,
  smallOutbox,
  whenChanged,
  type Change,
  type Store,
} from "./store.ts";
import type { DocBlock, DocumentPlan, TemplateStyle } from "@ewport/core";

export interface Account {
  /** The server's address, ending in "/": the site the web version is served from. */
  server: string;
  name: string;
  token: string;
}

export type SyncStatus =
  | { state: "off" }
  | { state: "syncing" }
  | { state: "synced"; at: number }
  | { state: "offline"; waiting: number }
  | { state: "signed-out" };

const ACCOUNT = "presenter.account";
/** Which account this device's copy of the library belongs to. */
const OWNER = "presenter.owner";
const EVERY_MS = 10_000;
const BATCH_BYTES = 4 * 1024 * 1024;

export const isDesktop = Boolean((globalThis as { presenterDesktop?: unknown }).presenterDesktop);
/** Where the web version's own server is: next to its pages (the page's base: /songs/<song> is a page at the root). */
export const ownServer = () => new URL("./", document.baseURI).href;

export function account(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT) ?? "null");
  } catch {
    return null;
  }
}

class SignedOut extends Error {}

/**
 * The account was renamed on the server (rename-user): this device keeps its
 * sign-in, and its library stays the account's, under the new name, so that
 * signing in with the new name later isn't taken for another account.
 */
function renamed(name: string | undefined) {
  const a = account();
  if (!a || !name || name === a.name) return;
  if (localStorage.getItem(OWNER) === `${a.name}@${a.server}`)
    localStorage.setItem(OWNER, `${name}@${a.server}`);
  localStorage.setItem(ACCOUNT, JSON.stringify({ ...a, name } satisfies Account));
}

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const a = account();
  if (!a) throw new SignedOut();
  const res = await fetch(new URL(`api/${path}`, a.server), {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${a.token}` },
  });
  if (res.status === 401) {
    // the password changed, or the account was removed: sign in again
    localStorage.removeItem(ACCOUNT);
    throw new SignedOut();
  }
  if (!res.ok)
    throw new Error(
      `${path}: ${res.status} ${(await res.json().catch(() => ({}))).error ?? ""}`.trim(),
    );
  return res;
}

// ---- status, for the top bar

let status: SyncStatus = { state: account() ? "syncing" : isDesktop ? "off" : "signed-out" };
const listeners = new Set<(s: SyncStatus) => void>();
const changeListeners = new Set<(stores: Set<Store>) => void>();
function setStatus(s: SyncStatus) {
  status = s;
  for (const l of listeners) l(s);
}
export const syncStatus = () => status;
export function onStatus(listener: (s: SyncStatus) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** Called with the stores the server changed here. */
export function onRemoteChange(listener: (stores: Set<Store>) => void) {
  changeListeners.add(listener);
  return () => void changeListeners.delete(listener);
}

// ---- signing in and out

/** Signs in; returns an error message, or null. */
export async function signIn(
  server: string,
  name: string,
  password: string,
): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(new URL("api/login", server), {
      method: "POST",
      body: JSON.stringify({ name, password }),
    });
  } catch {
    return "Can't reach the server. Check the address and the connection.";
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok)
    return res.status === 429
      ? "Too many wrong passwords. Try again in a few minutes."
      : res.status === 403
        ? "Wrong user name or password."
        : `The server said: ${body.error ?? res.status}`;
  const owner = localStorage.getItem(OWNER);
  const key = `${body.name}@${server}`;
  if (owner !== key) {
    // The web version holds one account's library at a time. The desktop app
    // brings the library it already has into the account, and so does a
    // browser's first sign-in (its library from before there were accounts).
    if (owner && !isDesktop) await forgetLibrary();
    else {
      setCursor(0);
      await queueEverything();
    }
    localStorage.setItem(OWNER, key);
  }
  localStorage.setItem(
    ACCOUNT,
    JSON.stringify({ server, name: body.name, token: body.token } satisfies Account),
  );
  setStatus({ state: "syncing" });
  void syncNow();
  return null;
}

/**
 * Signs out. The web version forgets the library (a shared computer must not
 * keep it), after sending what is still waiting when it can; the desktop app
 * keeps its copy and stops syncing.
 */
export async function signOut(): Promise<void> {
  try {
    await syncNow();
    await api("logout", { method: "POST" });
  } catch {
    // signed out here regardless
  }
  localStorage.removeItem(ACCOUNT);
  if (!isDesktop) {
    await forgetLibrary();
    localStorage.removeItem(OWNER);
  }
  setStatus({ state: isDesktop ? "off" : "signed-out" });
}

// ---- the account

/** The planner page of the server this device syncs with, or of this site. */
export function plannerUrl(): string {
  return new URL("plan", account()?.server ?? ownServer()).href;
}

/** The songs page (public: the church's songs) of the server this device syncs with, or of this site. */
export function songsPageUrl(): string {
  return new URL("songs", account()?.server ?? ownServer()).href;
}

/** One record of the account, whole (the songs page edits a song without losing what it doesn't show). */
export async function getRecord<T>(store: Store, id: string): Promise<T> {
  return ((await (await api(`docs/${store}/${encodeURIComponent(id)}`)).json()) as { data: T })
    .data;
}

/** A song saved straight to the server, with the collections it changed (the songs page, which keeps no library of its own). */
export async function sendSong(
  song: import("@ewport/core").Song,
  collections: { id: string; title: string; songIds: string[] }[] = [],
): Promise<void> {
  const updated = Date.now();
  const docs = [
    { store: "songs", id: song.id, updated, data: song },
    ...collections.map((c) => ({ store: "collections", id: c.id, updated, data: c })),
  ];
  await api("docs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ docs }),
  });
}

export interface AccountInfo {
  name: string;
  /** When the account was made, in ms since 1970. */
  created: number;
  /** How many computers and browsers are signed in to it. */
  devices: number;
  /** Whether the public songs page shows this account's songs. */
  songsPage?: boolean;
}

/** The account as the server knows it; null when it can't be reached. */
export async function accountInfo(): Promise<AccountInfo | null> {
  try {
    return (await (await api("me")).json()) as AccountInfo;
  } catch {
    return null;
  }
}

/** Changes the password; returns an error message, or null. This device stays signed in, the others are signed out. */
export async function changePassword(current: string, password: string): Promise<string | null> {
  try {
    await api("password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ current, password }),
    });
    return null;
  } catch (e) {
    if (e instanceof SignedOut) return "Signed out: sign in again first.";
    const message = (e as Error).message;
    if (/ 403 /.test(message)) return "The current password is wrong.";
    if (/ 429 /.test(message)) return "Too many wrong passwords. Try again in a few minutes.";
    if (/ 400 /.test(message)) return "The new password needs at least 8 characters.";
    return "Can't reach the server. Try again when the connection is back.";
  }
}

/** Signs out every other computer and browser; returns false when the server can't be reached. */
export async function signOutOthers(): Promise<boolean> {
  try {
    await api("logout-others", { method: "POST" });
    return true;
  } catch {
    return false;
  }
}

// ---- links: fetched by the server (a browser can't fetch most sites' files itself)

/** A picture or video at a link, fetched through the server (signed in only). */
export async function fetchLink(url: string): Promise<Blob> {
  return (
    await api("fetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    })
  ).blob();
}

/** A video link's title and still, as its site describes it; nothing when it can't be had. */
export async function linkInfo(url: string): Promise<{ title?: string; thumbnail?: string }> {
  try {
    return await (
      await api("link-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      })
    ).json();
  } catch {
    return {};
  }
}

// ---- AI: slides and verses from a document (the server asks Claude: apps/server/src/api/routes/ai.ts)

/**
 * A document's outline as slides, its Bible passages and songs, by AI
 * (`/api/ai/slides`): it gets the document's numbered blocks (core
 * documentBlocks) and answers with their numbers, so the slides keep the
 * document's own words. With the previous answer and feedback on it, a
 * revision.
 */
export async function slidesByAi(body: {
  blocks: Pick<DocBlock, "id" | "text" | "kind">[];
  songs: { id: string; title: string; tags: string; first: string }[];
  previous?: DocumentPlan;
  feedback?: string;
}): Promise<DocumentPlan> {
  try {
    return await (
      await api("ai/slides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ).json();
  } catch (e) {
    if (e instanceof SignedOut) throw new Error("Sign in to an account to make slides with AI.");
    if (!navigator.onLine) throw new Error("Making slides with AI needs the internet.");
    throw new Error(
      (e as Error).message.replace(/^ai\/slides: \d+\s*/, "") || "the server didn't answer",
    );
  }
}

/** A slide template's look from a description, by AI (`/api/ai/template`): colours, the app's fonts and a layout. */
export async function templateByAi(description: string): Promise<TemplateStyle> {
  try {
    return await (
      await api("ai/template", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description }),
      })
    ).json();
  } catch (e) {
    if (e instanceof SignedOut)
      throw new Error("Sign in to an account to make a template with AI.");
    if (!navigator.onLine) throw new Error("Making a template with AI needs the internet.");
    throw new Error(
      (e as Error).message.replace(/^ai\/template: \d+\s*/, "") || "the server didn't answer",
    );
  }
}

// ---- the sync itself

let running: Promise<void> | null = null;
let again = false;

/** Sends the outbox and fetches what changed; at most one at a time. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await once();
    } while (again);
  })().finally(() => (running = null));
  return running;
}

async function once() {
  if (!account()) return setStatus({ state: isDesktop ? "off" : "signed-out" });
  try {
    if (status.state !== "synced") setStatus({ state: "syncing" });
    await push();
    await pull();
    setStatus({ state: "synced", at: Date.now() });
  } catch (e) {
    if (e instanceof SignedOut) return setStatus({ state: isDesktop ? "off" : "signed-out" });
    console.warn("sync:", e);
    setStatus({ state: "offline", waiting: (await outbox()).length });
  }
}

async function push() {
  const changes = await outbox();
  if (!changes.length) return;
  // a record goes after the file it names, so no device ever sees one without the other
  // (a link in the library has no file)
  const named = changes
    .flatMap((c) =>
      c.data && (c.store === "media" || c.store === "bibles")
        ? [(c.data as { hash: string }).hash]
        : [],
    )
    .filter(Boolean);
  // asked each time: the server deletes files no record names after a day (apps/server cleanFiles),
  // and asking keeps one it has for the record that follows
  await upload([...new Set(named)]);
  let batch: Change[] = [];
  let size = 0;
  const flush = async () => {
    if (!batch.length) return;
    await api("docs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ docs: batch }),
    });
    await sent(batch);
    batch = [];
    size = 0;
  };
  for (const c of changes) {
    const bytes = JSON.stringify(c.data).length;
    if (size + bytes > BATCH_BYTES) await flush();
    batch.push(c);
    size += bytes;
  }
  await flush();
}

async function upload(hashes: string[]) {
  if (!hashes.length) return;
  const { missing } = (await (
    await api("files/missing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hashes }),
    })
  ).json()) as { missing: string[] };
  for (const hash of missing) {
    const blob = await localFile(hash);
    // not here: it came from the server and was never fetched here, so the server had it. It
    // can't send it back if its record was deleted elsewhere for over a day meanwhile (rare)
    if (blob) await api(`files/${hash}`, { method: "PUT", body: blob });
  }
}

async function pull() {
  const changed = new Set<Store>();
  for (;;) {
    const page = (await (await api(`changes?since=${cursor()}`)).json()) as {
      docs: (Change & { seq: number })[];
      seq: number;
      more: boolean;
      name?: string;
    };
    renamed(page.name);
    await receive(page.docs);
    for (const d of page.docs) changed.add(d.store);
    setCursor(page.seq);
    if (!page.more) break;
  }
  if (changed.size) {
    for (const l of changeListeners) l(changed);
    void prefetch();
  }
}

// ---- files

const fetching = new Map<string, Promise<Blob | undefined>>();

/** A file by its hash: from this device, or else fetched from the server and kept. */
export function getFile(hash: string): Promise<Blob | undefined> {
  let f = fetching.get(hash);
  if (!f) {
    f = (async () => {
      const here = await localFile(hash);
      if (here || !account()) return here;
      try {
        const blob = await (await api(`files/${hash}`)).blob();
        await keepFile(hash, blob);
        return blob;
      } catch {
        return undefined;
      } finally {
        fetching.delete(hash);
      }
    })();
    fetching.set(hash, f);
  }
  return f;
}

/** Fetches every file the library names that isn't here yet, Bibles first, so a service never waits on one. */
async function prefetch() {
  const hashes = [
    ...(await getAll("bibles")).map((b) => b.hash),
    ...(await getAll("media")).map((m) => m.hash),
  ].filter(Boolean);
  for (const hash of hashes)
    if (!(await localFile(hash))) {
      await getFile(hash);
      // its record deleted while it came (a delete here, or synced from elsewhere): not kept for nothing
      await dropUnusedFiles([hash]);
    }
}

// ---- when to sync

let timer: ReturnType<typeof setTimeout> | undefined;
/** Soon after a change, so a burst of edits goes in one request. */
const soon = () => {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 400);
};

/** Starts syncing in the operator window (the output and stage windows only read). */
export function startSync() {
  whenChanged(soon);
  void syncNow();
  void prefetch();
  setInterval(() => document.visibilityState === "visible" && void syncNow(), EVERY_MS);
  addEventListener("online", () => void syncNow());
  addEventListener(
    "visibilitychange",
    () => document.visibilityState === "visible" && void syncNow(),
  );
  // a reload or close: what is still waiting goes with keepalive (cut short otherwise)
  addEventListener("pagehide", flushOnExit);
}

function flushOnExit() {
  const a = account();
  if (!a) return;
  const small = smallOutbox();
  const body = JSON.stringify({ docs: small });
  if (!small.length || body.length > 60_000) return;
  void fetch(new URL("api/docs", a.server), {
    method: "POST",
    keepalive: true,
    headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json" },
    body,
  });
}
