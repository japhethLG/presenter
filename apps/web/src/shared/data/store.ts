// This device's copy of the library. The sync (sync.ts) keeps it in step with
// the server; everything here works without it, so the live output never waits
// on the network.
//
// Large records live in IndexedDB; the schedules, collections and settings are
// small and change with every click, so they live in localStorage, whose writes
// are synchronous: Chrome aborts IndexedDB writes still in flight when the
// window closes or reloads, losing the last edit (the e2e test "keeps it after
// a reload" caught this).
//
// Every change also goes into an outbox, which the sync empties.
import type {
  HistoryEntry,
  LiveTabGrouping,
  Presentation,
  Schedule,
  Song,
  Theme,
  Transition,
} from "@presenter/core";
import {
  BIG_STORES,
  type BigStoreName,
  SMALL_STORES,
  type SmallStoreName,
} from "@presenter/protocol";

export interface StoredBible {
  id: string;
  name: string;
  abbrev: string;
  /** The file, by its SHA-256 (see getFile): an `.ewb`, or the app's own gzipped JSON (core/openBible.ts). */
  hash: string;
  /** "ewb" when absent. */
  format?: "ewb" | "json";
}

export interface StoredMedia {
  /** `Images/Sky.jpg`: the path themes and media items refer to. `Links/<id>` is a video or page on another site, with no file. */
  path: string;
  /** The file's SHA-256; empty for a link. */
  hash: string;
  type: string;
  size: number;
  /** A link's address, title, site and still (core/links.ts embedOf). */
  url?: string;
  title?: string;
  site?: string;
  thumbnail?: string;
}

/** Settings shared by every device signed in to the account. */
export interface Settings {
  songThemeId?: string;
  scriptureThemeId?: string;
  /** The slide template new presentations and AI slides start with (core/templates.ts). */
  presentationTemplateId?: string;
  /** Media path shown by the Logo button. */
  logo?: string;
  /** Between live slides; Black, Clear and Logo fade with its duration. */
  transition?: Transition;
  /** Live's tabs (core/liveTabs.ts): songs and verses in one (Words, unless "apart"), presentations, media. */
  liveTabs?: LiveTabGrouping;
  /** The default Bible (its abbreviation): the Scripture tab opens on it, and verses from documents and listening are in it. The first, by abbreviation, when absent or deleted. */
  bibleId?: string;
  /** Before 0.26.5, the devices paired with the remote: moved to their own store (remoteDevices) the first time a newer version sees them. */
  remoteDevices?: RemoteDevice[];
}

/**
 * A device paired with the remote (docs/remote.md), its token kept only as its SHA-256.
 * One record each, so two computers pairing, removing or noting "last seen" at once never undo each other.
 */
export interface RemoteDevice {
  id: string;
  name: string;
  hash: string;
  paired: number;
  seen?: number;
}

export interface SavedSchedule extends Schedule {
  id: string;
  /** When it was last changed, in ms since 1970. */
  updated: number;
}

export interface Collection {
  id: string;
  title: string;
  songIds: string[];
}

interface BigStores extends Record<BigStoreName, unknown> {
  songs: Song;
  themes: Theme;
  presentations: Presentation;
  bibles: StoredBible;
  media: StoredMedia;
  /** What went live (core/history.ts); entries are only added, and updated once when they leave Live. */
  history: HistoryEntry;
}
interface SmallStores extends Record<SmallStoreName, unknown> {
  schedules: SavedSchedule;
  collections: Collection;
  settings: Settings;
  remoteDevices: RemoteDevice;
}
export type BigStore = keyof BigStores;
export type SmallStore = keyof SmallStores;
export type Store = BigStore | SmallStore;
export const BIG: BigStore[] = [...BIG_STORES];
export const SMALL: SmallStore[] = [...SMALL_STORES];

/** One change waiting to go to the server; `data` null is a delete. */
export interface Change {
  store: Store;
  id: string;
  updated: number;
  data: unknown;
}

const KEYS: Record<BigStore, string> = {
  songs: "id",
  themes: "id",
  presentations: "id",
  bibles: "id",
  media: "path",
  history: "id",
};
const keyOf = (store: BigStore, value: object) => (value as Record<string, string>)[KEYS[store]]!;
const outboxKey = (store: Store, id: string) => `${store}\n${id}`;

// Writes that came from the server must not go back to it.
let onChange: () => void = () => {};
/** Called after every local change (the sync schedules a push). */
export const whenChanged = (callback: () => void) => (onChange = callback);

// ---- IndexedDB

let opening: Promise<IDBDatabase> | undefined;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    // 2 added presentations; 3 the files and the outbox (records name their file by hash); 4 the history
    const req = indexedDB.open("presenter", 4);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const store of BIG)
        if (!d.objectStoreNames.contains(store))
          d.createObjectStore(store, { keyPath: KEYS[store] });
      if (!d.objectStoreNames.contains("files")) d.createObjectStore("files", { keyPath: "hash" });
      if (!d.objectStoreNames.contains("outbox")) d.createObjectStore("outbox");
      if (d.objectStoreNames.contains("kv")) d.deleteObjectStore("kv");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    // another window still has the old version open: it closes it when asked (below)
    req.onblocked = () =>
      console.warn("waiting for another Presenter window to close the old database");
  }).then((d) => {
    // another window upgrades or deletes the database: let it, and open it afresh next time
    d.onversionchange = () => {
      d.close();
      opening = undefined;
    };
    return d;
  });
  return opening;
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
const committed = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

export async function getAll<S extends BigStore>(store: S): Promise<BigStores[S][]> {
  return done((await db()).transaction(store).objectStore(store).getAll());
}

export async function get<S extends BigStore>(
  store: S,
  key: string,
): Promise<BigStores[S] | undefined> {
  return done((await db()).transaction(store).objectStore(store).get(key));
}

/** Stores records here and queues them for the server. */
// Media records replaced (a document drawn again, its pages under the same
// paths): told to every window of this app, whose pictures are looked up again
// (SlideView useMediaUrl). A path alone doesn't say its file changed.
const mediaChannel =
  typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("presenter-media");
const mediaListeners = new Set<() => void>();
if (mediaChannel)
  mediaChannel.onmessage = () => {
    for (const f of mediaListeners) f();
  };
function mediaChanged() {
  for (const f of mediaListeners) f();
  mediaChannel?.postMessage("changed");
}
/** Told when media records change, here or in another window; returns how to stop. */
export function onMediaChange(f: () => void): () => void {
  mediaListeners.add(f);
  return () => void mediaListeners.delete(f);
}

export async function putAll<S extends BigStore>(store: S, values: BigStores[S][]): Promise<void> {
  if (!values.length) return;
  const replaced = await replacedFiles(store, values);
  const tx = (await db()).transaction([store, "outbox"], "readwrite");
  const updated = Date.now();
  for (const v of values) {
    tx.objectStore(store).put(v);
    tx.objectStore("outbox").put(
      { store, id: keyOf(store, v), updated, data: v } satisfies Change,
      outboxKey(store, keyOf(store, v)),
    );
  }
  await committed(tx);
  await dropUnusedFiles(replaced);
  if (store === "media") mediaChanged();
  onChange();
}

export async function remove(store: BigStore, key: string): Promise<void> {
  return removeAll(store, [key]);
}

/** Deletes records here and queues the deletes for the server, in one write. */
export async function removeAll(store: BigStore, keys: string[]): Promise<void> {
  if (!keys.length) return;
  const tx = (await db()).transaction([store, "outbox"], "readwrite");
  const updated = Date.now();
  for (const key of keys) {
    tx.objectStore(store).delete(key);
    tx.objectStore("outbox").put(
      { store, id: key, updated, data: null } satisfies Change,
      outboxKey(store, key),
    );
  }
  await committed(tx);
  onChange();
}

// ---- files (media and Bibles), named by their SHA-256

export async function sha256(bytes: BufferSource): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Keeps a file here; returns its hash. `at` is when, so a file whose record is still to be written is never swept (sweepFiles). */
export async function putFile(bytes: Uint8Array, type: string): Promise<string> {
  const hash = await sha256(bytes as BufferSource);
  await done(
    (await db())
      .transaction("files", "readwrite")
      .objectStore("files")
      .put({ hash, blob: new Blob([bytes as BlobPart], { type }), at: Date.now() }),
  );
  return hash;
}

export async function localFile(hash: string): Promise<Blob | undefined> {
  return (
    (await done((await db()).transaction("files").objectStore("files").get(hash))) as
      | { blob: Blob }
      | undefined
  )?.blob;
}

export async function keepFile(hash: string, blob: Blob): Promise<void> {
  await done(
    (await db())
      .transaction("files", "readwrite")
      .objectStore("files")
      .put({ hash, blob, at: Date.now() }),
  );
}

/** The files of media and Bible records about to be written that replace other content under the same name (an edited presentation's file). */
async function replacedFiles(store: string, values: unknown[]): Promise<string[]> {
  if (store !== "media" && store !== "bibles") return [];
  const out: string[] = [];
  for (const v of values as (StoredMedia | StoredBible)[]) {
    const old = await get(store, keyOf(store, v as never));
    if (old?.hash && old.hash !== v.hash) out.push(old.hash);
  }
  return out;
}

/**
 * Frees the files no media or Bible record here names, kept for more than an
 * hour: what an edit, a delete or an earlier version left. Run once when the
 * operator window opens; a file just kept, whose record is still to come (an
 * import in another tab), is left alone.
 */
export async function sweepFiles(): Promise<number> {
  const named = new Set(
    [...(await getAll("media")), ...(await getAll("bibles"))].map((r) => r.hash),
  );
  const before = Date.now() - 60 * 60 * 1000;
  // looked through without holding the files up (the library is reading them), then only those taken
  const read = (await db()).transaction("files");
  const unnamed: string[] = [];
  await new Promise<void>((resolve, reject) => {
    const req = read.objectStore("files").openCursor();
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const c = req.result;
      if (!c) return resolve();
      const f = c.value as { hash: string; at?: number };
      if (!named.has(f.hash) && (f.at ?? 0) < before) unnamed.push(f.hash);
      c.continue();
    };
  });
  await dropUnusedFiles(unnamed);
  return unnamed.length;
}

/** Frees the space of files no media or Bible here names any more (after a delete or an edit). The server cleans its own later (apps/server cleanFiles). */
export async function dropUnusedFiles(hashes: string[]): Promise<void> {
  if (!hashes.length) return;
  const named = new Set(
    [...(await getAll("media")), ...(await getAll("bibles"))].map((r) => r.hash),
  );
  const tx = (await db()).transaction("files", "readwrite");
  for (const hash of new Set(hashes)) if (!named.has(hash)) tx.objectStore("files").delete(hash);
  await committed(tx);
}

// ---- small records, in localStorage

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`presenter.${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
const write = (key: string, value: unknown) =>
  localStorage.setItem(`presenter.${key}`, JSON.stringify(value));

type Small<S extends SmallStore> = Record<string, { updated: number; data: SmallStores[S] }>;
const smallAll = <S extends SmallStore>(store: S) => read<Small<S>>(`docs.${store}`, {});

export const docs = <S extends SmallStore>(store: S): SmallStores[S][] =>
  Object.values(smallAll(store)).map((x) => x.data);
export const doc = <S extends SmallStore>(store: S, id: string): SmallStores[S] | undefined =>
  smallAll(store)[id]?.data;

/** Pending small changes, by outbox key: their data is read from the store when they are sent. */
const pending = () => read<Record<string, number>>("pending", {});

export function putDoc<S extends SmallStore>(
  store: S,
  id: string,
  data: SmallStores[S] | null,
  updated = Date.now(),
) {
  const all = smallAll(store);
  if (data === null) delete all[id];
  else all[id] = { updated, data };
  write(`docs.${store}`, all);
  write("pending", { ...pending(), [outboxKey(store, id)]: updated });
  onChange();
}

export const settings = (): Settings => doc("settings", "main") ?? {};
export const saveSettings = (s: Settings) => putDoc("settings", "main", s);

// ---- this device only (never synced)

export interface DeviceSettings {
  /** The schedule open on this device. */
  scheduleId?: string;
  appearance?: "system" | "light" | "dark";
  /** Where the output and stage windows go: a screen chosen by name, "window", or automatic when absent. */
  outputScreen?: string;
  stageScreen?: string;
  /** Opened when something goes live, if not open yet: the output unless false, the stage display when true. */
  outputOnLive?: boolean;
  stageOnLive?: boolean;
  /** PowerPoint presentations played as slideshows on the output (output/Slideshow.tsx), unless false: by PowerPoint, through the companion. */
  liveSlideshows?: boolean;
  /** Where PowerPoint can't play them: LibreOffice does, when true. */
  libreOfficeSlideshows?: boolean;
  /** The companion was found on this computer (Settings): the app looks for it unasked from then on (companion.ts companionKnown). */
  companion?: boolean;
  /** The remote is on, on this computer (Presenter Companion relays it on the local network). */
  remoteOn?: boolean;
  /** What this computer is called to a remote choosing between the account's computers (the Remote panel renames it). */
  computerName?: string;
  /** This computer's id with the remote's online relay (useRemoteHost.ts). */
  remoteSession?: string;
  /** The History panel's list: in one list (absent), or under Live's tabs. */
  historyByTab?: boolean;
  /** Its tabs folded away (listed by tab). */
  historyFolded?: string[];
  /** Listening for verses (operator/listening/useListening.ts): the microphone (the default one when absent), and the Bible suggestions are in (the first when absent). */
  listenDevice?: string;
  listenBible?: string;
  /** The speech model (packages/listen/models.json, or "both"; omni-300m when absent), run in Presenter Companion. */
  listenModel?: string;
  /** Speed seen while listening, by model, in the companion: seconds of work per second of speech. */
  listenMeasured?: Record<string, number>;
  /** When each model was last downloaded, loaded and tested here (Settings, Listening: Download and test), ms since 1970. */
  listenTested?: Record<string, number>;
  /** The last system check's findings (listen/check.ts Machine). */
  listenCheck?: import("../../listen/check.ts").Machine;
  /** Autopilot: verses heard shown without a click (operator/listening/autopilot.ts; off when absent). */
  listenAutopilot?: Partial<import("../../operator/listening/autopilot.ts").Autopilot>;
}
export const device = (): DeviceSettings => read("device", {});
export const saveDevice = (d: DeviceSettings) => write("device", d);

// ---- for the sync

/** Everything waiting to go to the server. */
export async function outbox(): Promise<Change[]> {
  const big = (await done(
    (await db()).transaction("outbox").objectStore("outbox").getAll(),
  )) as Change[];
  return [...smallOutbox(), ...big];
}

/** The small records waiting, read at once (for a window that is closing). */
export function smallOutbox(): Change[] {
  return Object.entries(pending()).map(([key, updated]) => {
    const [store, id] = key.split("\n") as [SmallStore, string];
    const entry = smallAll(store)[id];
    // the same time means it is unchanged since; otherwise a delete
    return {
      store,
      id,
      updated,
      data: entry && entry.updated === updated ? entry.data : null,
    } satisfies Change;
  });
}

/** The server has these; drops them from the outbox unless they changed again since. */
export async function sent(changes: Change[]): Promise<void> {
  const p = pending();
  const tx = (await db()).transaction("outbox", "readwrite");
  const box = tx.objectStore("outbox");
  for (const c of changes) {
    const key = outboxKey(c.store, c.id);
    if ((SMALL as Store[]).includes(c.store)) {
      if (p[key] === c.updated) delete p[key];
    } else {
      const req = box.get(key);
      req.onsuccess = () =>
        (req.result as Change | undefined)?.updated === c.updated && box.delete(key);
    }
  }
  write("pending", p);
  await committed(tx);
}

/** Applies changes from the server, except where this device has a newer one waiting. */
export async function receive(changes: Change[]): Promise<void> {
  const waiting = new Set((await outbox()).map((c) => outboxKey(c.store, c.id)));
  const fresh = changes.filter((c) => !waiting.has(outboxKey(c.store, c.id)));
  const big = fresh.filter((c): c is Change & { store: BigStore } =>
    (BIG as Store[]).includes(c.store),
  );
  if (big.length) {
    // the files of media and Bibles deleted or replaced elsewhere, to free here too
    const gone: string[] = [];
    for (const c of big)
      if (c.store === "media" || c.store === "bibles") {
        const old = await get(c.store, c.id);
        if (old && (c.data === null || (c.data as { hash?: string }).hash !== old.hash))
          gone.push(old.hash);
      }
    const stores = [...new Set(big.map((c) => c.store))];
    const tx = (await db()).transaction(stores, "readwrite");
    for (const c of big)
      c.data === null ? tx.objectStore(c.store).delete(c.id) : tx.objectStore(c.store).put(c.data);
    await committed(tx);
    await dropUnusedFiles(gone);
    if (stores.includes("media")) mediaChanged();
  }
  for (const store of SMALL) {
    const mine = fresh.filter((c) => c.store === store);
    if (!mine.length) continue;
    const all = smallAll(store);
    for (const c of mine)
      if (c.data === null) delete all[c.id];
      else all[c.id] = { updated: c.updated, data: c.data as never };
    write(`docs.${store}`, all);
  }
}

/**
 * Queues every record here for the server: when a device that kept its library
 * on its own is first signed in. Records never changed here count as old, so
 * the server's copy of the same one wins; songs and themes edited here, and the
 * small records (which know when they changed), win when they are newer.
 */
export async function queueEverything(): Promise<void> {
  const tx = (await db()).transaction([...BIG, "outbox"], "readwrite");
  for (const store of BIG) {
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => {
      for (const v of req.result as { edited?: boolean }[]) {
        const id = keyOf(store, v);
        tx.objectStore("outbox").put(
          { store, id, updated: v.edited ? Date.now() : 0, data: v } satisfies Change,
          outboxKey(store, id),
        );
      }
    };
  }
  await committed(tx);
  const p = pending();
  for (const store of SMALL)
    for (const [id, entry] of Object.entries(smallAll(store)))
      p[outboxKey(store, id)] = entry.updated;
  write("pending", p);
  onChange();
}

/** Forgets this device's copy of the library (another account signs in here). */
export async function forgetLibrary(): Promise<void> {
  const tx = (await db()).transaction([...BIG, "files", "outbox"], "readwrite");
  for (const store of [...BIG, "files", "outbox"]) tx.objectStore(store).clear();
  await committed(tx);
  for (const store of SMALL) localStorage.removeItem(`presenter.docs.${store}`);
  for (const key of ["pending", "cursor", "cursorStores"])
    localStorage.removeItem(`presenter.${key}`);
  saveDevice({ ...device(), scheduleId: undefined });
}

/**
 * Where the last fetch from the server ended. It counts only while this
 * version knows the same stores as the one that fetched: an older version
 * skips records of stores it doesn't know (but moves past them), so a version
 * that knows more starts again from the beginning to get them.
 */
const STORES_KEY = [...BIG, ...SMALL].join(",");
export const cursor = () =>
  read<string>("cursorStores", "") === STORES_KEY ? read<number>("cursor", 0) : 0;
export function setCursor(seq: number) {
  write("cursor", seq);
  write("cursorStores", STORES_KEY);
}

// ---- what earlier versions stored

/**
 * Before version 3, media records held their file and Bibles their bytes, and
 * the one schedule and the settings had keys of their own. Moves them to
 * today's layout, once.
 */
export async function upgradeOldData(): Promise<void> {
  const legacySchedule = read<Schedule | null>("schedule", null);
  if (legacySchedule) {
    const id = crypto.randomUUID();
    putDoc("schedules", id, { ...legacySchedule, id, updated: Date.now() });
    saveDevice({ ...device(), scheduleId: id });
    localStorage.removeItem("presenter.schedule");
  }
  const legacySettings = read<Settings | null>("settings", null);
  if (legacySettings) {
    saveSettings(legacySettings);
    localStorage.removeItem("presenter.settings");
  }
  const media = (await getAll("media")) as (StoredMedia & { blob?: Blob })[];
  const oldMedia = media.filter((m) => m.blob);
  const bibles = (await getAll("bibles")) as (StoredBible & { bytes?: Uint8Array })[];
  const oldBibles = bibles.filter((b) => b.bytes);
  if (!oldMedia.length && !oldBibles.length) return;
  const newMedia: StoredMedia[] = [];
  for (const m of oldMedia) {
    const bytes = new Uint8Array(await m.blob!.arrayBuffer());
    newMedia.push({
      path: m.path,
      hash: await putFile(bytes, m.blob!.type),
      type: m.blob!.type,
      size: bytes.length,
    });
  }
  const newBibles: StoredBible[] = [];
  for (const b of oldBibles)
    newBibles.push({
      id: b.id,
      name: b.name,
      abbrev: b.abbrev,
      hash: await putFile(b.bytes!, "application/octet-stream"),
    });
  await putAll("media", newMedia);
  await putAll("bibles", newBibles);
}

/** Done once the data from earlier versions is moved (in whichever window loads first). */
export const upgraded = upgradeOldData().catch((e) =>
  console.error("upgrading the stored data:", e),
);
