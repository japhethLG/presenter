// A file the website edits in PowerPoint or Word, for the companion
// (companion.ts): opened in front, under its own name, and watched. Each time
// the user saves it there, its bytes go back to the website, with a PDF the
// app exports of it when asked (the pictures of a deck's slides, a document's
// pages). Done closes it, the app asking about unsaved changes itself.
//
// A Mac drives them with AppleScript, in Office's own container (powerpoint.ts);
// Windows through their COM objects (windows.ts), in the companion's folder.
// The file stays open when the website goes: the user may still be working on
// it; what is saved after that stays in the container, not in the library.
//
// Each file is in a folder of its own, named by a UUID, and found by it: Word
// and PowerPoint open two files of the same name at once (the user's own
// "Sermon.docx" beside this one), and a reference by name reaches only one of
// them.
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Editing, EditSession, OfficeKinds } from "./companion.ts";
import { CONTAINER, osascript, q } from "./powerpoint.ts";
import type { HostResult } from "./windows.ts";
import { officeHost, WINDOWS_FOLDER } from "./windows.ts";

/** The kinds of file it edits. */
type Kind = "pptx" | "docx";
/** A file name's match of its kind: the whole, then the extension. */
type KindMatch = [string, string];

/** An Office app, as AppleScript knows it. */
interface OfficeApp {
  app: string;
  kind: string;
  kinds: string;
  open: (path: string) => string;
  pdf: (out: string) => string;
}

/** What each system does with a file in its app (`mac`, `windows()`). */
interface Office {
  /** Where its files go (an Edit and a Convert folder in it). */
  root: string;
  kinds(): Promise<OfficeKinds>;
  isOpen(kind: Kind, key: string): Promise<boolean>;
  openFront(kind: Kind, path: string): Promise<unknown>;
  pdf(kind: Kind, key: string, out: string): Promise<unknown>;
  closeAsking(kind: Kind, key: string): Promise<unknown>;
  convert(kind: Kind, path: string, key: string, out: string): Promise<unknown>;
}

/** The apps that edit each kind of file: what AppleScript calls a file open there, and its PDF export of `target`. */
const APPS: Record<Kind, OfficeApp> = {
  pptx: {
    app: "Microsoft PowerPoint",
    kind: "presentation",
    kinds: "presentations",
    open: (path) => `open ${q(path)}`,
    pdf: (out) => `save target in (POSIX file ${q(out)}) as save as PDF`,
  },
  docx: {
    app: "Microsoft Word",
    kind: "document",
    kinds: "documents",
    open: (path) => `open POSIX file ${q(path)}`,
    pdf: (out) => `save as target file name ${q(out)} file format format PDF`,
  },
};

/** AppleScript, in a "tell" to the app: `target`, the file open there from the folder named `key`, or missing value. */
const find = (app: OfficeApp, key: string) => `set target to missing value
  repeat with i from 1 to (count of ${app.kinds})
    if (full name of ${app.kind} i) contains ${q(key)} then set target to ${app.kind} i
  end repeat`;

/**
 * What each system does with a file in its app (`kind`: "pptx" or "docx"),
 * found by `key` (its folder's name, in its path): whether it is open (the app
 * not started to tell), opened in front, its PDF exported, closed as the user
 * would (the app asking about changes), and a file drawn as a PDF unseen.
 */
const mac: Office = {
  root: CONTAINER,
  kinds: async () => ({
    pptx: existsSync("/Applications/Microsoft PowerPoint.app"),
    docx: existsSync("/Applications/Microsoft Word.app"),
  }),
  async isOpen(kind, key) {
    const app = APPS[kind];
    if (!(await running(app.app))) return false;
    return (
      (await osascript(`tell application "${app.app}"
  ${find(app, key)}
  return target is not missing value
end tell`).catch(() => "false")) === "true"
    );
  },
  openFront: (kind, path) =>
    osascript(`tell application "${APPS[kind].app}"
  ${APPS[kind].open(path)}
  activate
end tell`),
  pdf: (kind, key, out) =>
    osascript(
      `tell application "${APPS[kind].app}"
  ${find(APPS[kind], key)}
  ${APPS[kind].pdf(out)}
end tell`,
      300_000,
    ),
  closeAsking: (kind, key) =>
    osascript(
      `tell application "${APPS[kind].app}"
  activate
  ${find(APPS[kind], key)}
  if target is not missing value then close target saving ask
end tell`,
      30 * 60_000,
    ),
  convert: (kind, path, key, out) =>
    osascript(
      `tell application "${APPS[kind].app}"
  ${APPS[kind].open(path)}
  ${find(APPS[kind], key)}
  ${APPS[kind].pdf(out)}
  close target saving no
end tell`,
      300_000,
    ),
};

/** Windows: the same, through the companion's PowerShell (windows/office-host.ps1). */
function windows(): Office {
  const host = officeHost();
  return {
    root: WINDOWS_FOLDER,
    kinds: async () => {
      const r = await host.call("installed").catch((): HostResult => ({}));
      return { pptx: Boolean(r.pptx), docx: Boolean(r.docx) };
    },
    isOpen: async (kind, key) =>
      Boolean((await host.call("office.isOpen", { kind, key }).catch((): HostResult => ({}))).open),
    openFront: (kind, path) => host.call("office.edit", { kind, path }),
    pdf: (kind, key, out) => host.call("office.pdf", { kind, key, out }, 300_000),
    closeAsking: (kind, key) => host.call("office.done", { kind, key }),
    convert: (kind, path, _key, out) => host.call("office.convert", { kind, path, out }, 300_000),
  };
}

/** How often it looks for a save, and whether the file is still open, in ms. */
const POLL_MS = 1500;

/** Whether an app is running (asking it whether a file is open would start it). */
const running = (app: string) =>
  new Promise<boolean>((resolve) => execFile("pgrep", ["-x", app], (error) => resolve(!error)));

/** Files left from edits not finished (the website gone, the app quit): those no longer open in their app. */
async function sweep(office: Office): Promise<void> {
  const root = join(office.root, "Edit");
  for (const id of existsSync(root) ? readdirSync(root) : []) {
    const name = readdirSync(join(root, id)).find(
      (f) => /\.(pptx|docx)$/i.test(f) && !f.startsWith("~$"),
    );
    // biome-ignore lint/suspicious/noNonNullAssertedOptionalChain: a split always has a last part
    const kind = name?.split(".").pop()!.toLowerCase() as Kind | undefined;
    if (!kind || !(await office.isOpen(kind, id)))
      rmSync(join(root, id), { recursive: true, force: true });
  }
}

export function createEditing(): Editing | null {
  const office =
    process.platform === "darwin" ? mac : process.platform === "win32" ? windows() : null;
  if (!office) return null;
  let swept = false;
  /** The kinds of file it edits: found once (Windows asks the registry, through the host). */
  let kinds: OfficeKinds | null = null;
  void office.kinds().then((k) => {
    kinds = k;
  });
  return {
    /** A file as its app draws it: a PDF (a Word document's pages), opened unseen behind the user's windows, then closed. */
    async convert(bytes, name) {
      const kind = (/\.(pptx|docx)$/i.exec(name) as KindMatch | null)?.[1].toLowerCase() as
        | Kind
        | undefined;
      if (!kind) throw new Error(`${name} can't be drawn by Office`);
      // named for itself alone: never one of the user's
      const key = randomUUID();
      const folder = join(office.root, "Convert", key);
      mkdirSync(folder, { recursive: true });
      const path = join(folder, `${key}.${kind}`);
      const out = join(folder, `${key}.pdf`);
      try {
        await writeFile(path, bytes);
        await office.convert(kind, path, key, out);
        return readFileSync(out);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },

    /** Which kinds of file it can edit here: the Office apps installed. */
    kinds: () => kinds ?? {},

    /**
     * Opens `bytes` as `name` in its app, in front; each save there to
     * `onSaved(file, pdf)` (pdf: with `pdf`), its closing to `onClosed()`.
     * Resolves with how to stop watching it, and close it (`done`).
     */
    async edit(bytes, name, { pdf = false, onSaved, onClosed }): Promise<EditSession> {
      const kind = (/\.(pptx|docx)$/i.exec(name) as KindMatch | null)?.[1].toLowerCase() as
        | Kind
        | undefined;
      if (!kind) throw new Error(`${name} can't be edited in Office`);
      if (!swept) {
        swept = true;
        await sweep(office).catch(() => {});
      }
      const key = randomUUID();
      const folder = join(office.root, "Edit", key);
      mkdirSync(folder, { recursive: true });
      const path = join(folder, name);
      await writeFile(path, bytes);
      await office.openFront(kind, path);
      const stamp = () => {
        const s = statSync(path, { throwIfNoEntry: false });
        return s ? `${s.mtimeMs}:${s.size}` : "";
      };
      let last = stamp();
      /** A change seen once, kept till it holds still (the app writes a file in steps). */
      let changing = "";
      let stopped = false;
      let busy = false;
      const tick = async () => {
        if (stopped || busy) return;
        busy = true;
        try {
          const now = stamp();
          if (now && now !== last) {
            if (now !== changing) {
              changing = now;
              return;
            }
            last = now;
            changing = "";
            const file = readFileSync(path);
            let exported: Buffer | undefined;
            if (pdf) {
              const out = join(folder, `.${name}.pdf`);
              await office.pdf(kind, key, out);
              exported = readFileSync(out);
              rmSync(out, { force: true });
            }
            onSaved(file, exported);
            return;
          }
          if (!(await office.isOpen(kind, key))) {
            stop();
            onClosed();
          }
        } catch (e) {
          console.warn(`editing ${name}:`, (e as Error).message);
        } finally {
          busy = false;
        }
      };
      const timer = setInterval(() => void tick(), POLL_MS);
      const stop = () => {
        stopped = true;
        clearInterval(timer);
      };
      return {
        stop,
        /** Closed in its app, which asks about changes not saved; the file gone once closed. */
        async done() {
          stop();
          await office.closeAsking(kind, key);
          // its file gone once it is closed: at once, or once the user has answered the app's question about changes
          void (async () => {
            for (
              const end = Date.now() + 10 * 60_000;
              Date.now() < end;
              await new Promise((r) => setTimeout(r, 2000))
            ) {
              if (!(await office.isOpen(kind, key)))
                return rmSync(folder, { recursive: true, force: true });
            }
          })();
        },
      };
    },
  };
}
