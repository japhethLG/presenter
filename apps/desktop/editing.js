// A file the website edits in PowerPoint or Word, for the companion
// (companion.js): opened in front, under its own name, and watched. Each time
// the user saves it there, its bytes go back to the website, with a PDF the
// app exports of it when asked (the pictures of a deck's slides, a document's
// pages). Done closes it, the app asking about unsaved changes itself.
//
// A Mac drives them with AppleScript, in Office's own container (powerpoint.js).
// The file stays open when the website goes: the user may still be working on
// it; what is saved after that stays in the container, not in the library.
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CONTAINER, osascript, q } from "./powerpoint.js";

/** The apps that edit each kind of file: AppleScript's name for one open there, and its PDF export. */
const APPS = {
  pptx: {
    app: "Microsoft PowerPoint",
    ref: (name) => `(presentation ${q(name)})`,
    open: (path) => `open ${q(path)}`,
    pdf: (ref, out) => `save ${ref} in (POSIX file ${q(out)}) as save as PDF`,
  },
  docx: {
    app: "Microsoft Word",
    ref: (name) => `(document ${q(name)})`,
    open: (path) => `open POSIX file ${q(path)}`,
    pdf: (ref, out) => `save as ${ref} file name ${q(out)} file format format PDF`,
  },
};

/** How often it looks for a save, and whether the file is still open, in ms. */
const POLL_MS = 1500;

/** Whether an app is running (asking it whether a file is open would start it). */
const running = (app) => new Promise((resolve) => execFile("pgrep", ["-x", app], (error) => resolve(!error)));

/** Files left from edits not finished (the website gone, the app quit): those no longer open in their app. */
async function sweep() {
  const root = join(CONTAINER, "Edit");
  for (const id of existsSync(root) ? readdirSync(root) : []) {
    const name = readdirSync(join(root, id)).find((f) => /\.(pptx|docx)$/i.test(f) && !f.startsWith("~$"));
    const app = name && APPS[name.split(".").pop().toLowerCase()];
    const open = app && (await running(app.app)) && (await osascript(`tell application "${app.app}" to return exists ${app.ref(name)}`).catch(() => "false")) === "true";
    if (!open) rmSync(join(root, id), { recursive: true, force: true });
  }
}

export function createEditing() {
  if (process.platform !== "darwin") return null;
  let swept = false;
  return {
    /** A file as its app draws it: a PDF (a Word document's pages), opened unseen behind the user's windows, then closed. */
    async convert(bytes, name) {
      const kind = /\.(pptx|docx)$/i.exec(name)?.[1].toLowerCase();
      const app = APPS[kind];
      if (!app) throw new Error(`${name} can't be drawn by Office`);
      const folder = join(CONTAINER, "Convert", randomUUID());
      mkdirSync(folder, { recursive: true });
      const path = join(folder, name);
      const out = join(folder, `${name}.pdf`);
      try {
        await writeFile(path, bytes);
        const ref = app.ref(name);
        await osascript(
          `tell application "${app.app}"
  ${app.open(path)}
  ${app.pdf(ref, out)}
  close ${ref} saving no
end tell`,
          300_000,
        );
        return readFileSync(out);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },

    /** Which kinds of file it can edit here: the Office apps installed. */
    kinds: () => ({ pptx: existsSync("/Applications/Microsoft PowerPoint.app"), docx: existsSync("/Applications/Microsoft Word.app") }),

    /**
     * Opens `bytes` as `name` in its app, in front; each save there to
     * `onSaved(file, pdf)` (pdf: with `pdf`), its closing to `onClosed()`.
     * Resolves with how to stop watching it, and close it (`done`).
     */
    async edit(bytes, name, { pdf = false, onSaved, onClosed }) {
      const kind = /\.(pptx|docx)$/i.exec(name)?.[1].toLowerCase();
      const app = APPS[kind];
      if (!app) throw new Error(`${name} can't be edited in Office`);
      if (!swept) {
        swept = true;
        await sweep().catch(() => {});
      }
      const folder = join(CONTAINER, "Edit", randomUUID());
      mkdirSync(folder, { recursive: true });
      const path = join(folder, name);
      await writeFile(path, bytes);
      const ref = app.ref(name);
      await osascript(`tell application "${app.app}"
  ${app.open(path)}
  activate
end tell`);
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
            if (now !== changing) return void (changing = now);
            last = now;
            changing = "";
            const file = readFileSync(path);
            let exported;
            if (pdf) {
              const out = join(folder, `.${name}.pdf`);
              await osascript(`tell application "${app.app}" to ${app.pdf(ref, out)}`, 300_000);
              exported = readFileSync(out);
              rmSync(out, { force: true });
            }
            onSaved(file, exported);
            return;
          }
          const open = await osascript(`tell application "${app.app}" to return exists ${ref}`).catch(() => "false");
          if (open !== "true") {
            stop();
            onClosed();
          }
        } catch (e) {
          console.warn(`editing ${name}:`, e.message);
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
          await osascript(
            `tell application "${app.app}"
  activate
  if exists ${ref} then close ${ref} saving ask
end tell`,
            30 * 60_000,
          );
          // its file gone once it is closed: at once, or once the user has answered the app's question about changes
          void (async () => {
            for (const end = Date.now() + 10 * 60_000; Date.now() < end; await new Promise((r) => setTimeout(r, 2000))) {
              const open = await osascript(`tell application "${app.app}" to return exists ${ref}`).catch(() => "false");
              if (open !== "true") return rmSync(folder, { recursive: true, force: true });
            }
          })();
        },
      };
    },
  };
}
