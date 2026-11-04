// The stores an account's library is kept in: synced by the web app (apps/web/src/shared/data/sync.ts) and
// accepted by the server (apps/server). Their names are stored data: never rename one.

/** Stores kept in IndexedDB: many records, some large. */
export const BIG_STORES = [
  "songs",
  "themes",
  "presentations",
  "bibles",
  "media",
  "history",
] as const;

/** Stores kept in localStorage: few, small records, read synchronously. */
export const SMALL_STORES = ["schedules", "collections", "settings", "remoteDevices"] as const;

export type BigStoreName = (typeof BIG_STORES)[number];
export type SmallStoreName = (typeof SMALL_STORES)[number];
export type StoreName = BigStoreName | SmallStoreName;

/** Every store a library syncs. */
export const STORES: readonly StoreName[] = [...BIG_STORES, ...SMALL_STORES];

export const isStoreName = (name: unknown): name is StoreName =>
  typeof name === "string" && (STORES as readonly string[]).includes(name);
