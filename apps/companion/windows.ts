// Presenter Companion on Windows: PowerPoint and Word through their COM
// objects, in one PowerShell kept running (windows/office-host.ps1), and
// PowerPoint's slideshows for the output (createPowerPointWindows, as
// powerpoint.ts does on a Mac).
//
// A slideshow plays in a window of its own ("browsed by an individual"),
// sized for a 1920×1080 slide and placed left of every screen, out of the
// taskbar and Alt+Tab: nobody sees it, and the pointer can't reach it.
// capture.ts takes its pictures (windows/capture.ps1). Unlike a Mac's,
// PowerPoint here can go to any slide during a show.
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PowerPointDriver, ShowState } from "./companion.ts";
import { trace } from "./companion.ts";

/** What the host answers a command with (and says once it is ready). */
interface HostAnswer {
  id?: number;
  ok?: boolean;
  ready?: boolean;
  error?: string;
  result?: HostResult;
}

/** The host (windows/office-host.ps1), one for the companion. */
export interface OfficeHost {
  call(op: string, args?: Record<string, unknown>, timeoutMs?: number): Promise<HostResult>;
  stop(): void;
}

/** A command's result, as the host gives it: what each command answers (`pptx`, `hwnd`, `slide`...). */
export type HostResult = Record<string, unknown>;

/** Where the companion keeps the files it opens in Office: its own folder. */
export const WINDOWS_FOLDER = join(
  process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
  "Presenter Companion",
  "Office",
);

/** A PowerShell script of the companion's: in the app's Resources when packaged (outside its archive, to be run), else here. */
export function windowsScript(name: string): string {
  const packaged = process.resourcesPath && join(process.resourcesPath, "windows", name);
  return packaged && existsSync(packaged)
    ? packaged
    : fileURLToPath(new URL(`./windows/${name}`, import.meta.url));
}

/** PowerShell running a script of the companion's, hidden, stopping when the companion does. */
export function powershell(name: string, args: string[] = []): ChildProcessWithoutNullStreams {
  return spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      windowsScript(name),
      ...args,
      "-Parent",
      String(process.pid),
    ],
    {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}

let shared: OfficeHost | null = null;
/**
 * The host (windows/office-host.ps1): commands to it, one at a time as it
 * takes them, each answered. Started when first asked, and again if it goes.
 */
export function officeHost(): OfficeHost {
  if (shared) return shared;
  let child: ChildProcessWithoutNullStreams | null = null;
  let ready: Promise<void> | null = null;
  let next = 0;
  const waiting = new Map<number | undefined, (m: HostAnswer) => void>();
  const start = () => {
    child = powershell("office-host.ps1");
    let text = "";
    let errors = "";
    ready = new Promise((resolve, reject) => {
      child!.stdout.setEncoding("utf8");
      child!.stdout.on("data", (chunk: string) => {
        text += chunk;
        for (let n = text.indexOf("\n"); n >= 0; n = text.indexOf("\n")) {
          const line = text.slice(0, n).trim();
          text = text.slice(n + 1);
          if (!line) continue;
          let m: HostAnswer;
          try {
            m = JSON.parse(line) as HostAnswer;
          } catch {
            continue;
          }
          if (m.ready) resolve();
          else waiting.get(m.id)?.(m);
        }
      });
      child!.stderr.on("data", (d: Buffer) => {
        errors += d;
      });
      child!.on("exit", () => {
        child = null;
        reject(new Error(errors.trim() || "Office's helper stopped"));
        for (const [id, answer] of waiting)
          answer({ id, ok: false, error: errors.trim() || "Office's helper stopped" });
      });
    });
    ready.catch(() => {});
  };
  shared = {
    /** A command (`op`, with `args`); its result, or it fails as the host says. */
    async call(op, args = {}, timeoutMs = 120_000) {
      if (!child) start();
      await ready;
      const id = ++next;
      const answer = new Promise<HostAnswer>((resolve) => waiting.set(id, resolve));
      child!.stdin.write(`${JSON.stringify({ id, op, ...args })}\n`);
      const timer = setTimeout(
        () => waiting.get(id)?.({ id, ok: false, error: `Office took too long (${op})` }),
        timeoutMs,
      );
      const m = await answer;
      trace(
        `  office ${op} ${args.path ? (args.path as string).split(/[\\/]/).pop() : ""} ${m.ok ? "ok" : `failed: ${m.error}`}`,
      );
      clearTimeout(timer);
      waiting.delete(id);
      if (!m.ok) throw new Error(m.error ?? `Office couldn't do that (${op})`);
      return m.result ?? {};
    },
    stop() {
      child?.stdin.end();
      child = null;
    },
  };
  return shared;
}

/** PowerPoint on Windows, for the companion's slideshows: what powerpoint.ts's createPowerPoint is on a Mac. */
export function createPowerPointWindows(): PowerPointDriver {
  const host = officeHost();
  const folder = join(WINDOWS_FOLDER, "Slideshows");
  /** The presentations it opened: id → the file's path, and how many pages have it open. */
  const open = new Map<string, string>();
  const users = new Map<string, number>();
  let installed: boolean | null = null;
  const path = (id: string) => {
    const p = open.get(id);
    if (!p) throw new Error("that presentation isn't open");
    return p;
  };
  /** Where its show is: its slide (1, the first), whether it has ended, its clicks. */
  const where = (s: HostResult): ShowState => ({
    slide: s.slide as number,
    done: Boolean(s.done),
    click: s.click as number | undefined,
    clicks: s.clicks as number | undefined,
  });

  return {
    /** It goes to a slide during a show (a Mac starts its show again there). */
    seeks: true,
    /** Whether PowerPoint is installed. */
    available: async () => {
      installed ??= Boolean((await host.call("installed").catch((): HostResult => ({}))).pptx);
      return installed;
    },

    /** Opens a presentation from its bytes (the same file again: the same one); its id. */
    async open(bytes, name) {
      mkdirSync(folder, { recursive: true });
      const id = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      const ext = /\.(pptx?|ppsx?|potx?)$/i.exec(name)?.[0] ?? ".pptx";
      const file = open.get(id) ?? join(folder, `${id}${ext}`);
      if (!open.has(id)) await writeFile(file, bytes);
      await host.call("ppt.open", { path: file });
      open.set(id, file);
      users.set(id, (users.get(id) ?? 0) + 1);
      return id;
    },

    /** Its slides as PowerPoint draws them: a PDF, a page a slide (hidden slides left out). */
    async pdf(id) {
      const file = path(id);
      const out = file.replace(/\.\w+$/, ".pdf");
      await host.call("ppt.pdf", { path: file, out }, 300_000);
      try {
        return readFileSync(out);
      } finally {
        rmSync(out, { force: true });
      }
    },

    /** Its slideshow, unseen, at slide `start` (1, its first): what capture.ts watches it by ("hwnd:<window>"). */
    async show(id, start = 1) {
      const r = await host.call("ppt.show", { path: path(id), start, width: 1920, height: 1080 });
      return `hwnd:${r.hwnd}`;
    },

    /** The next click (or slide), or back one; then where the show is. */
    step: async (id, action) => where(await host.call("ppt.step", { path: path(id), action })),
    /** Straight to a slide (1, the first), at its start. */
    goTo: async (id, slide) => where(await host.call("ppt.goto", { path: path(id), slide })),
    state: async (id) => where(await host.call("ppt.state", { path: path(id) })),
    /** Its slideshow ended (the presentation stays open). */
    stop: async (id) => void (await host.call("ppt.stop", { path: path(id) })),

    /** Closed (once no page has it open), and its file gone; PowerPoint quit with it when the companion started it and nothing else is open. */
    async close(id) {
      const file = path(id);
      const left = (users.get(id) ?? 1) - 1;
      if (left > 0) return void users.set(id, left);
      users.delete(id);
      open.delete(id);
      await host.call("ppt.close", { path: file }).catch(() => {});
      rmSync(file, { force: true });
    },
  };
}
