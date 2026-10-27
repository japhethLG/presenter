import initSqlJs, { type SqlJsStatic } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import type { SlideContent, Theme, Transition } from "@ewport/core";
import { get } from "./store.ts";

// sql.js can't find its .wasm inside a bundle; hand it the URL Vite emitted.
let sql: Promise<SqlJsStatic> | undefined;
export const sqlJs = () => (sql ??= initSqlJs({ locateFile: () => wasmUrl }));

export type OutputMode = "normal" | "black" | "clear" | "logo";

export interface LiveState {
  slide: SlideContent | null;
  theme: Theme | null;
  mode: OutputMode;
  logo?: string;
  transition: Transition;
  /** Shown over everything on the output, Black included: a message band, or a nursery number. */
  alerts?: { message?: string; nursery?: string };
  /** For the stage display only: the next slide, the live item's title, a message to the stage. */
  next?: SlideContent | null;
  itemTitle?: string;
  stageMessage?: string;
}

/** Operator → output: the whole live state, small and serializable. Output → operator: "hello" on load. */
export type BusMessage = { type: "live"; state: LiveState } | { type: "hello" };

export const outputBus = () => new BroadcastChannel("presenter-output");

// Media is read from IndexedDB by each window itself (a blob URL made in one
// window is not something the other should depend on).
const urls = new Map<string, Promise<string | undefined>>();
export function mediaUrl(path: string): Promise<string | undefined> {
  let url = urls.get(path);
  if (!url) {
    url = get("media", path).then((m) => (m ? URL.createObjectURL(m.blob) : undefined));
    urls.set(path, url);
  }
  return url;
}
