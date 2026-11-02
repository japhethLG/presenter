import initSqlJs, { type SqlJsStatic } from "sql.js";
import wasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import type { PageView, SlideContent, Theme, Transition } from "@ewport/core";
import { get } from "./store.ts";
import { getFile } from "./sync.ts";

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
  /** A video from another site on the output: playing or paused (it starts playing). */
  embedPlaying?: boolean;
  /** A document's page on the output: how far it is zoomed and scrolled (core/pages.ts). */
  pageView?: PageView;
  /**
   * The live slide is a PowerPoint presentation's, which the output plays in
   * LibreOffice when it can (output/Slideshow.tsx): its file, the live slide
   * and how many slides it has.
   */
  show?: SlideshowAt;
  /** A PowerPoint presentation likely to go live next (in Preview, or next in the schedule): the output has it ready. */
  showNext?: Omit<SlideshowAt, "index">;
  /**
   * The presentation in Live's Presentations tab while another tab is on the
   * output (a verse in the middle of the sermon): its slideshow is kept as it
   * was, at its slide and click, to go back to. It comes before `showNext`.
   */
  held?: SlideshowAt;
  /** Live came back to a tab (Back, a tab picked): a video goes on where it was when it left the output. */
  resume?: boolean;
}

/** A presentation's PowerPoint file, played as a slideshow: at which of its slides, out of how many. */
export interface SlideshowAt {
  file: string;
  index: number;
  count: number;
}

/**
 * Operator → output: the whole live state, small and serializable; a click
 * of a slideshow the output plays (its next or previous animation, or slide).
 * Output → operator: "hello" on load; where its slideshow is (`ready` false:
 * it can't play it, or no longer does), or that a click went past its end or
 * start, for the operator to go on to the next or previous item.
 */
export type BusMessage =
  | { type: "live"; state: LiveState }
  | { type: "hello" }
  | { type: "show-step"; file: string; action: "next" | "prev" }
  | { type: "show"; file: string; ready: boolean; index?: number; past?: "end" | "start"; click?: number };

export const outputBus = () => new BroadcastChannel("presenter-output");

// Media is read by each window itself, from this device's copy, or fetched
// from the server the first time (a blob URL made in one window is not
// something the other should depend on). The URLs are kept by file, not by
// path: a picture deleted and added again under its name is another file.
const urls = new Map<string, Promise<string | undefined>>();
/** The URL each path had last time: shown at once, while mediaUrl checks it is still that file. */
const lastUrl = new Map<string, string>();
export const knownMediaUrl = (path: string) => lastUrl.get(path);
/** After a delete: a file added later under the same name must not start out showing this one. */
export const forgetMediaUrl = (path: string) => void lastUrl.delete(path);
export async function mediaUrl(path: string): Promise<string | undefined> {
  const m = await get("media", path);
  if (!m) return void lastUrl.delete(path);
  let url = urls.get(m.hash);
  if (!url) {
    // the type is the record's: a file fetched from the server comes as bytes
    url = getFile(m.hash).then((blob) => (blob ? URL.createObjectURL(blob.type === m.type ? blob : new Blob([blob], { type: m.type })) : undefined));
    // not found: asked again next time (it may still be on its way from the server)
    void url.then((u) => u || urls.delete(m.hash));
    urls.set(m.hash, url);
  }
  const u = await url;
  if (u) lastUrl.set(path, u);
  return u;
}

/** Opens a web page (a song's link) in the browser; the desktop app hands it to the system's browser. */
export function openLink(url: string) {
  window.open(url, "_blank", "noopener,noreferrer");
}

// ---- the desktop app's extras (apps/desktop/preload.cjs); absent in a browser

export type RemoteStatus = { on: false } | { on: true; pin: string; port: number; urls: string[] };
export type RemoteCommand = { cmd: "next" | "prev" | "black" | "clear" | "logo" | "back" } | { cmd: "go"; item: string; slide: number };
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
  /** What Back goes to: the title of the item in the tab on the output before (Live's tabs). */
  back?: string;
}

/** A newer version of the desktop app (apps/companion/updates.js): `manual` when it can't replace itself (run from its disk image, say). */
export interface DesktopUpdate {
  version: string;
  manual?: boolean;
}

/** This computer, as the desktop app sees it (os module): for the system check. */
export interface SystemInfo {
  memoryGB: number;
  freeGB: number;
  cpus: number;
  cpu: string;
  platform: string;
  arch: string;
  /** Whether the desktop app can run models natively here (no build of ONNX Runtime for Intel Macs). */
  native: boolean;
}

interface DesktopBridge {
  /** Presenter Companion (apps/companion): its port; starting it (installed first, as the desktop app carries it; 0.5 and later). Not in desktop apps before 0.3. */
  companion?: { port(): Promise<number | null>; start?(): Promise<void> };
  /** The displays, and the one the operator window is on. */
  screens: { list(): Promise<import("./screens.ts").Screens> };
  /** A newer version of the desktop app: staged (Restart to update), or to download by hand. Not in desktop apps before 0.8. */
  updates?: {
    status(): Promise<DesktopUpdate | null>;
    install(): Promise<boolean>;
    onReady(callback: (update: DesktopUpdate) => void): () => void;
  };
  /** Listening for verses: models run natively (apps/desktop/listen.js), and this computer, for the system check. Not in desktop apps before 0.10. */
  listen?: {
    /** One piece of sound (16 kHz mono) read by a model of apps/web/listen.json: its text, word by word with when each was said. The model is loaded (and downloaded) the first time. */
    read(model: string, sound: Float32Array): Promise<{ text: string; words?: { word: string; start: number; end: number }[] }>;
    /** Lets the model go (another was chosen, or listening stopped for good). */
    unload(): Promise<void>;
    system(): Promise<SystemInfo>;
  };
  remote: {
    start(): Promise<RemoteStatus>;
    stop(): Promise<RemoteStatus>;
    status(): Promise<RemoteStatus>;
    publish(state: RemoteState): void;
    onCommand(callback: (command: RemoteCommand) => void): () => void;
  };
}

export const desktop: DesktopBridge | undefined = (globalThis as { presenterDesktop?: DesktopBridge }).presenterDesktop;
