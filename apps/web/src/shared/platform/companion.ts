// The companion: Presenter Companion, a small app running on this computer for
// the website and the desktop app (apps/companion), which reaches what a web
// page can't (PowerPoint, Word). It answers on 127.0.0.1, to this site's pages
// and the desktop app's only; Chrome asks the user once before a website may
// reach it. The desktop app carries a copy and installs it.
import { desktop } from "./platform.ts";
import { device, saveDevice } from "../data/store.ts";

/** Where it listens (apps/companion/companion.js COMPANION_PORT). */
const COMPANION_PORT = 47320;

export interface CompanionStatus {
  /** "Presenter Companion"; "Presenter" before 0.5, when the desktop app was the companion. */
  app: string;
  version: string;
  platform: string;
  arch: string;
  office: { powerpoint: boolean; word: boolean };
  /** It can draw PowerPoint's slides (as a PDF), and play its slideshows into the output (0.4 and later, on a Mac for now). */
  pictures?: boolean;
  slideshows?: boolean;
  /** It may record the screen, which a slideshow's pictures need (a Mac asks the user). */
  screenRecording?: boolean;
  /** The kinds of file it can open in Office to edit (0.4 and later, on a Mac for now). */
  editing?: { pptx?: boolean; docx?: boolean };
  /** Listening for verses natively (0.16 and later): whether it can here (not on an Intel Mac), the models it runs, and the computer; `downloaded`: the models whose files it has already (0.20 and later; before, not said). */
  listening?: {
    native: boolean;
    models: string[];
    memoryGB: number;
    cpus: number;
    downloaded?: string[];
    loaded?: string[];
  };
  /** The remote on the local network, relayed (0.26 and later). */
  remote?: { lan: boolean };
}

/** The companion's address on this computer (its port the tests' or a second copy's where set). */
export const companionBase = () => base();
async function base() {
  // another port (the tests, a developer's second copy): localStorage presenter.companionPort
  const other = Number(localStorage.getItem("presenter.companionPort")) || undefined;
  return `http://127.0.0.1:${other ?? (await desktop?.companion?.port()) ?? COMPANION_PORT}`;
}

/** What a command answers: a presentation's id, where its show is; a file, for "pdf". */
export interface CompanionResult {
  doc?: string;
  slide?: number;
  done?: boolean;
  /** A slide can be gone to in the show running (Windows), not only by starting it again there (a Mac). */
  seek?: boolean;
  file?: Uint8Array;
}
/** What it tells unasked: a file edited in Office saved there (its bytes, and its PDF when asked for), or closed. */
export interface CompanionEvent {
  event: "saved" | "closed";
  doc: string;
  file?: Uint8Array;
  pdf?: Uint8Array;
}

interface Reply {
  id: number;
  ok: boolean;
  result?: CompanionResult;
  /** A file follows, as the next binary message (a byte 2, then the file). */
  file?: number;
  error?: string;
}

/**
 * A connection to the companion (its WebSocket, apps/companion/companion.js
 * connect): commands one at a time, each answered; a slideshow's pictures
 * (a byte 1, then a JPEG) to `onPicture`. What it opened in PowerPoint is
 * closed when the connection is.
 */
export class CompanionConnection {
  private next = 0;
  private replies = new Map<number, (r: Reply) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  /** The reply whose file comes next. */
  private awaitingFile?: Reply;
  /** An event whose files come next (a byte 3, then its file; a byte 4, then its PDF), and how many. */
  private awaitingEvent?: { event: CompanionEvent; files: number };
  onPicture: (jpeg: Uint8Array) => void = () => {};
  onEvent: (e: CompanionEvent) => void = () => {};
  /** A speech model's files downloading (listen-load): bytes so far, of all. */
  onListenProgress: (model: string, loaded: number, total: number) => void = () => {};
  /** It went away (quit, or the connection closed). */
  onClose: () => void = () => {};

  private ws: WebSocket;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.binaryType = "arraybuffer";
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (typeof e.data === "string") {
        const m = JSON.parse(e.data) as
          | Reply
          | { event: CompanionEvent["event"]; doc: string; file?: number; pdf?: number }
          | { event: "listen-progress"; model: string; loaded: number; total: number };
        if ("event" in m && m.event === "listen-progress")
          return this.onListenProgress(m.model, m.loaded, m.total);
        if ("event" in m) {
          const files = (m.file !== undefined ? 1 : 0) + (m.pdf !== undefined ? 1 : 0);
          const event: CompanionEvent = { event: m.event, doc: m.doc };
          if (files) {
            this.awaitingEvent = { event, files };
            return;
          }
          return this.onEvent(event);
        }
        if (m.ok && m.file !== undefined) {
          this.awaitingFile = m;
          return;
        }
        return this.replies.get(m.id)?.(m);
      }
      const bytes = new Uint8Array(e.data);
      if (bytes[0] === 1) this.onPicture(bytes.subarray(1));
      else if ((bytes[0] === 3 || bytes[0] === 4) && this.awaitingEvent) {
        const waiting = this.awaitingEvent;
        waiting.event[bytes[0] === 3 ? "file" : "pdf"] = bytes.slice(1);
        if (--waiting.files === 0) {
          this.awaitingEvent = undefined;
          this.onEvent(waiting.event);
        }
      } else if (bytes[0] === 2 && this.awaitingFile) {
        const r = this.awaitingFile;
        this.awaitingFile = undefined;
        this.replies.get(r.id)?.({ ...r, result: { ...r.result, file: bytes.subarray(1) } });
      }
    };
    ws.onclose = () => {
      this.replies.forEach((r, id) => {
        r({ id, ok: false, error: "the companion went away" });
      });
      this.onClose();
    };
  }

  static async open(): Promise<CompanionConnection> {
    const ws = new WebSocket(`${(await base()).replace(/^http/, "ws")}/ws`);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("the companion can't be reached"));
    });
    return new CompanionConnection(ws);
  }

  /** A command, after those before it (a file's bytes after it, for "open"). */
  send(m: Record<string, unknown>, bytes?: Uint8Array): Promise<CompanionResult> {
    const run = async () => {
      const id = ++this.next;
      const reply = new Promise<Reply>((resolve) => this.replies.set(id, resolve));
      this.ws.send(JSON.stringify({ ...m, id }));
      if (bytes) this.ws.send(bytes as Uint8Array<ArrayBuffer>);
      const r = await reply;
      this.replies.delete(id);
      if (!r.ok) throw new Error(r.error ?? "PowerPoint couldn't do that");
      return r.result ?? {};
    };
    const done = this.queue.then(run, run);
    this.queue = done.catch(() => {});
    return done;
  }

  close() {
    this.ws.close();
  }
}

/**
 * A PowerPoint or Word file as its app draws it: a PDF (a page a slide,
 * hidden ones left out; a document's pages), from the companion, when it can
 * drive that app here; else null.
 */
export async function officePdf(name: string, bytes: Uint8Array): Promise<ArrayBuffer | null> {
  if (/\.docx$/i.test(name)) return wordPdf(name, bytes);
  if (!(await companionStatus())?.pictures) return null;
  const c = await CompanionConnection.open();
  try {
    const { doc } = await c.send({ cmd: "open", name }, bytes);
    const { file } = await c.send({ cmd: "pdf", doc });
    await c.send({ cmd: "close", doc });
    return file ? file.slice().buffer : null;
  } finally {
    c.close();
  }
}

/** A Word document as Word draws it, a PDF, from the companion when it can drive Word here; else null. */
async function wordPdf(name: string, bytes: Uint8Array): Promise<ArrayBuffer | null> {
  if (!(await companionStatus())?.editing?.docx) return null;
  const c = await CompanionConnection.open();
  try {
    const { file } = await c.send({ cmd: "convert", name }, bytes);
    return file ? file.slice().buffer : null;
  } finally {
    c.close();
  }
}

/**
 * Whether the app may look for it unasked (to draw slides, play a slideshow,
 * edit a file): in the desktop app, which is the companion, or once Settings
 * has found it on this computer. A website looking for it makes Chrome ask
 * the user about "local network access", which nobody without it should see.
 */
export const companionKnown = () =>
  Boolean(desktop?.companion) ||
  Boolean(localStorage.getItem("presenter.companionPort")) ||
  device().companion === true;

/**
 * What it says of itself; null when it doesn't answer (not installed, not
 * running, or this browser not allowed to ask), or, unless `asked` (the
 * user's own check, in Settings), when it isn't known here. Found when asked,
 * it is known from then on.
 */
export async function companionStatus(
  timeoutMs = 1500,
  { asked = false } = {},
): Promise<CompanionStatus | null> {
  if (!asked && !companionKnown()) return null;
  try {
    const res = await fetch(`${await base()}/status`, { signal: AbortSignal.timeout(timeoutMs) });
    const status = res.ok ? ((await res.json()) as CompanionStatus) : null;
    if (status && !device().companion) saveDevice({ ...device(), companion: true });
    return status;
  } catch {
    return null;
  }
}

/** Has it ask for leave to record the screen: macOS asks the user, or System Settings opens where they allow it. */
export async function askScreenRecording() {
  const c = await CompanionConnection.open();
  try {
    await c.send({ cmd: "allow-screen" });
  } finally {
    c.close();
  }
}

/**
 * Starts it, and waits for it to answer: its status, or null. The desktop app
 * installs it and starts it; a website, by its link (presenter-companion://,
 * which only Presenter Companion answers; the browser asks once).
 */
export async function startCompanion(waitMs = 15_000): Promise<CompanionStatus | null> {
  if (desktop?.companion?.start) await desktop.companion.start().catch(() => {});
  else {
    const link = document.createElement("a");
    link.href = "presenter-companion://start";
    link.click();
  }
  for (
    const end = Date.now() + waitMs;
    Date.now() < end;
    await new Promise((r) => setTimeout(r, 1000))
  ) {
    const s = await companionStatus(1500, { asked: true });
    if (s) return s;
  }
  return null;
}

/** The downloads the site has (tools/release/deploy.sh writes download/latest.json): file names under download/, the companion's, and the desktop app's (0.5 and later). */
export interface Downloads {
  mac?: string;
  macIntel?: string;
  windows?: string;
}
export interface CompanionDownloads extends Downloads {
  version: string;
  desktop?: Downloads;
}
export async function companionDownloads(): Promise<CompanionDownloads | null> {
  try {
    const res = await fetch("download/latest.json", { cache: "no-store" });
    return res.ok ? ((await res.json()) as CompanionDownloads) : null;
  } catch {
    return null;
  }
}

/** This computer's system, to offer its download first: a browser can't tell an Intel Mac from one with Apple's chip. */
export function thisSystem(): "mac" | "windows" | "other" {
  const p = (
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform
  ).toLowerCase();
  return p.includes("mac") ? "mac" : p.includes("win") ? "windows" : "other";
}
