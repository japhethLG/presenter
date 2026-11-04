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
  /** A live video (Media's, or from another site): playing or paused (it starts playing), and muted (MediaPlayback.ts). */
  mediaPlaying?: boolean;
  mediaMuted?: boolean;
  /** Sound asked for again, the nth time (the output's browser may have refused it). */
  mediaSoundAsk?: number;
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
  | { type: "show"; file: string; ready: boolean; index?: number; past?: "end" | "start"; click?: number }
  /** The output: where the live video is (`key`: its file, or its address). */
  | ({ type: "media"; key: string } & import("./MediaPlayback.ts").MediaReport)
  /** The operator: the live video to these seconds. */
  | { type: "media-seek"; key: string; to: number }
  /**
   * The presenting operator window (one per browser: useOperator's lock), to the others: what's live, so they
   * show it and can take over where it is, with the History entries still open.
   */
  | { type: "operator"; tabs: unknown; mode: OutputMode; showings: unknown }
  /** Another operator window opened: the presenting one says what's live. */
  | { type: "operator-hello" };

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

/**
 * Looking for a newer version, as asked (apps/companion/updates.js check):
 * nothing newer; one being downloaded (it's ready, onReady, once it is); one
 * ready to restart into; one this copy can't put in itself; or why it couldn't
 * look, or doesn't.
 */
export type UpdateCheck =
  | { state: "current"; current: string; latest?: string }
  | { state: "downloading" | "ready" | "manual"; current: string; version: string }
  | { state: "error" | "unavailable"; current: string; message: string };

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
    /** This app's version, and looking for a newer one now. Not in desktop apps before 0.19. */
    version?(): Promise<string>;
    check?(): Promise<UpdateCheck>;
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
