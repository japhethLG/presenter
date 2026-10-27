import initSqlJs, { type SqlJsStatic } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import type { SlideContent, Theme, Transition } from "@ewport/core";
import { mediaFile } from "./sync.ts";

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
  /** A countdown on the stage display: when it reaches zero, in ms since 1970. */
  timerEndsAt?: number;
}

/** Operator → output: the whole live state, small and serializable. Output → operator: "hello" on load. */
export type BusMessage = { type: "live"; state: LiveState } | { type: "hello" };

export const outputBus = () => new BroadcastChannel("presenter-output");

// Media is read by each window itself, from this device's copy, or fetched
// from the server the first time (a blob URL made in one window is not
// something the other should depend on).
const urls = new Map<string, Promise<string | undefined>>();
export function mediaUrl(path: string): Promise<string | undefined> {
  let url = urls.get(path);
  if (!url) {
    url = mediaFile(path).then((blob) => (blob ? URL.createObjectURL(blob) : undefined));
    // not found: asked again next time (it may still be on its way from the server)
    void url.then((u) => u || urls.delete(path));
    urls.set(path, url);
  }
  return url;
}

// ---- the desktop app's extras (apps/desktop/preload.cjs); absent in a browser

export type RemoteStatus = { on: false } | { on: true; pin: string; port: number; urls: string[] };
export type RemoteCommand = { cmd: "next" | "prev" | "black" | "clear" | "logo" } | { cmd: "go"; item: string; slide: number };
/** What phones see: the live item and slide, the output's mode, the schedule. */
export interface RemoteState {
  itemTitle?: string;
  liveItem?: string;
  slideLabel?: string;
  /** The live slide's words. */
  text?: string[];
  index: number;
  slides: string[];
  mode: OutputMode;
  schedule: { id: string; title: string }[];
}

interface DesktopBridge {
  /** The displays, and the one the operator window is on. */
  screens: { list(): Promise<import("./screens.ts").Screens> };
  remote: {
    start(): Promise<RemoteStatus>;
    stop(): Promise<RemoteStatus>;
    status(): Promise<RemoteStatus>;
    publish(state: RemoteState): void;
    onCommand(callback: (command: RemoteCommand) => void): () => void;
  };
}

export const desktop: DesktopBridge | undefined = (globalThis as { presenterDesktop?: DesktopBridge }).presenterDesktop;
