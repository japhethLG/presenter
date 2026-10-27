// Everything the app keeps lives in one IndexedDB database, in both windows.
import type { Presentation, Schedule, Song, Theme, Transition } from "@ewport/core";

export interface StoredBible {
  id: string;
  name: string;
  abbrev: string;
  bytes: Uint8Array;
}

export interface Settings {
  songThemeId?: string;
  scriptureThemeId?: string;
  /** Media path shown by the Logo button. */
  logo?: string;
  /** Between live slides; Black, Clear and Logo fade with its duration. */
  transition?: Transition;
}

interface Stores {
  songs: Song;
  themes: Theme;
  presentations: Presentation;
  bibles: StoredBible;
  media: { path: string; blob: Blob };
  kv: unknown;
}

type StoreName = keyof Stores;

const KEYS: Record<StoreName, string | null> = { songs: "id", themes: "id", presentations: "id", bibles: "id", media: "path", kv: null };

let opening: Promise<IDBDatabase> | undefined;

function db(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    // version 2 added presentations; an upgrade creates whichever stores are missing
    const req = indexedDB.open("presenter", 2);
    req.onupgradeneeded = () => {
      for (const [name, keyPath] of Object.entries(KEYS))
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, keyPath ? { keyPath } : undefined);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

export async function getAll<S extends StoreName>(store: S): Promise<Stores[S][]> {
  return done((await db()).transaction(store).objectStore(store).getAll());
}

export async function get<S extends StoreName>(store: S, key: string): Promise<Stores[S] | undefined> {
  return done((await db()).transaction(store).objectStore(store).get(key));
}

export async function putAll<S extends StoreName>(store: S, values: Stores[S][]): Promise<void> {
  const tx = (await db()).transaction(store, "readwrite");
  for (const v of values) tx.objectStore(store).put(v);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function remove(store: StoreName, key: string): Promise<void> {
  await done((await db()).transaction(store, "readwrite").objectStore(store).delete(key));
}

// The schedule and settings are small and change with every click. They go to
// localStorage, whose writes are synchronous: Chrome aborts IndexedDB writes
// still in flight when the window closes or reloads, losing the last edit
// (the e2e test "keeps it after a reload" caught this).
function loadSmall<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(`presenter.${key}`);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function saveSmall(key: string, value: unknown) {
  localStorage.setItem(`presenter.${key}`, JSON.stringify(value));
}

export const loadSchedule = (): Schedule => loadSmall("schedule", { title: "Untitled schedule", items: [] });
export const saveSchedule = (s: Schedule) => saveSmall("schedule", s);
export const loadSettings = (): Settings => loadSmall("settings", {});
export const saveSettings = (s: Settings) => saveSmall("settings", s);
