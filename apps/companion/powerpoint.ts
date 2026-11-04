// PowerPoint, driven for the companion (companion.ts): a presentation opened
// from the file the website sends, its slides saved as a PDF (the pictures the
// app shows for them), and its slideshow played in a window of its own,
// stepped click by click, for the companion to capture into the website's
// output.
//
// A Mac drives it with AppleScript (osascript). PowerPoint there is sandboxed:
// it opens files in Office's own container without asking, so the files go
// there. A slideshow in a window ("Browsed by an individual") takes no focus
// from the operator's browser, and goes on drawing while other windows cover
// it. AppleScript can't go to a slide during a show: the show starts again
// from it. Windows: windows.ts.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PowerPointDriver } from "./companion.ts";
import { createPowerPointWindows } from "./windows.ts";

/** A place on the screens, in points: the unseen screen's (capture.ts slideshowScreen). */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The unseen screen PowerPoint plays on (capture.ts slideshowScreen). */
export interface Stage {
  area(): Promise<Area | null>;
  onMove?(f: (area: Area) => void): void;
  release(now?: boolean): void;
}

export const CONTAINER = join(
  homedir(),
  "Library",
  "Group Containers",
  "UBF8T346G9.Office",
  "Presenter",
);

/** Runs an AppleScript; its result as text. */
export function osascript(script: string, timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "osascript",
      ["-"],
      { timeout: timeoutMs, maxBuffer: 1 << 20 },
      (error, stdout, stderr) =>
        error ? reject(new Error((stderr || error.message).trim())) : resolve(stdout.trim()),
    );
    child.stdin!.end(script);
  });
}
/** A string as AppleScript writes one. */
export const q = (s: unknown): string =>
  `"${String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
/**
 * The presentation open from `path`, in PowerPoint's terms: by its file's name
 * (unique: named for its contents). A "whose full name is" reference finds it,
 * but its slide show settings can't be reached through one.
 */
const deck = (path: string) => `(presentation ${q(path.split("/").pop())})`;

/**
 * AppleScript, in a "tell" to PowerPoint: a presentation's windows on the
 * unseen screen at `area` (capture.ts slideshowScreen), its own and, while it
 * plays, its slideshow's (a 1920-wide slide below the screen's menu bar).
 */
const onStage = (file: string, area: Area) => `try
    set w to document window 1 of ${deck(file)}
    set left position of w to ${area.x + 40}
    set top of w to ${area.y + 80}
  end try
  try
    set w to slide show window of ${deck(file)}
    set left position of w to ${area.x}
    set top of w to ${area.y + 40}
  end try`;

/** Whether PowerPoint is running now (without asking System Events, which would need the user's leave). */
const pptRunning = () =>
  new Promise<boolean>((resolve) =>
    execFile("pgrep", ["-x", "Microsoft PowerPoint"], (error) => resolve(!error)),
  );

/**
 * PowerPoint shown, not brought to the front (the operator's keys stay where
 * they are). Started from the companion, which runs without a window, it
 * comes up hidden, and a hidden app's windows aren't drawn to be captured.
 */
const unhide = () =>
  new Promise<void>((resolve) =>
    execFile(
      "osascript",
      [
        "-l",
        "JavaScript",
        "-e",
        'ObjC.import("AppKit"); const a = $.NSRunningApplication.runningApplicationsWithBundleIdentifier("com.microsoft.Powerpoint"); a.count > 0 && a.objectAtIndex(0).unhide',
      ],
      () => resolve(),
    ),
  );

/**
 * `screenWidth`: the width a slideshow's window may have, in points, on the
 * real screen (main.ts: the screen's). `stage`: the unseen screen PowerPoint's
 * windows go on (capture.ts slideshowScreen), where there is one.
 */
export function createPowerPoint({
  screenWidth = () => 1920,
  stage = null,
}: {
  screenWidth?: () => number;
  stage?: Stage | null;
} = {}): PowerPointDriver | null {
  if (process.platform === "win32") return createPowerPointWindows();
  if (process.platform !== "darwin") return null;
  /** PowerPoint was running before the companion used it: then it is left running. */
  let wasRunning: boolean | undefined;
  /** The presentations it opened: id → the file's path in Office's container, and how many pages have it open. */
  const open = new Map<string, string>();
  const users = new Map<string, number>();
  /** Presentations being opened: PowerPoint isn't quit under them. */
  let opening = 0;
  /** Where a show started (it counts its slides from there, as 1). */
  const from = new Map<string, number>();

  // the unseen screen made again (a real screen came or went): macOS moved its windows to the real ones, put back
  stage?.onMove?.((area) => {
    for (const file of open.values())
      void osascript(
        `tell application "Microsoft PowerPoint"\n${onStage(file, area)}\nend tell`,
      ).catch(() => {});
  });

  const path = (id: string) => {
    const p = open.get(id);
    if (!p) throw new Error("that presentation isn't open");
    return p;
  };

  return {
    /** Whether PowerPoint is installed. */
    available: async () => existsSync("/Applications/Microsoft PowerPoint.app"),

    /** Opens a presentation from its bytes (the same file again: the same one); its id. */
    async open(bytes, name) {
      opening++;
      try {
        wasRunning ??= await pptRunning();
        mkdirSync(CONTAINER, { recursive: true });
        const id = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
        const ext = /\.(pptx?|ppsx?|potx?)$/i.exec(name)?.[0] ?? ".pptx";
        const file = open.get(id) ?? join(CONTAINER, `${id}${ext}`);
        if (!open.has(id)) await writeFile(file, bytes);
        const area = await stage?.area().catch(() => null);
        await osascript(`tell application "Microsoft PowerPoint"
  if not (exists ${deck(file)}) then open ${q(file)}
  ${area ? onStage(file, area) : ""}
  return count of slides of ${deck(file)}
end tell`);
        open.set(id, file);
        users.set(id, (users.get(id) ?? 0) + 1);
        return id;
      } finally {
        opening--;
      }
    },

    /** Its slides as PowerPoint draws them: a PDF, a page a slide (hidden slides left out). */
    async pdf(id) {
      const file = path(id);
      const pdf = file.replace(/\.\w+$/, ".pdf");
      await osascript(
        `tell application "Microsoft PowerPoint" to save ${deck(file)} in (POSIX file ${q(pdf)}) as save as PDF`,
        300_000,
      );
      try {
        return readFileSync(pdf);
      } finally {
        rmSync(pdf, { force: true });
      }
    },

    /**
     * Its slideshow in a window of its own, as wide as the screen allows (a
     * 16:9 slide below its title bar), from slide `start` (1, its first
     * shown), every slide on a click: the window's title, to capture it by.
     */
    async show(id, start = 1) {
      const file = path(id);
      from.set(id, start);
      await unhide();
      // on the unseen screen, a 1920-wide slide; else at the real screen's left edge
      const area = await stage?.area().catch(() => null);
      const width = area ? Math.min(1920, area.width) : Math.min(1920, Math.floor(screenWidth()));
      await osascript(`tell application "Microsoft PowerPoint"
  set p to ${deck(file)}
  try
    exit slide show (slideshow view of slide show window of p)
  end try
  set s to slide show settings of p
  set show type of s to slide show type window
  set advance mode of s to slide show advance manual advance
  if ${start} > 1 then
    set range type of s to slide show range
    set starting slide of s to ${start}
    set ending slide of s to (count of slides of p)
  else
    set range type of s to slide show range show all
  end if
  run slide show s
  -- a 16:9 slide below its title bar, black above and below it where the window's corners round (capture.js
  -- takes the slide alone), at the screen's left edge, once its window is there (its bounds can't be set: its
  -- position and size can)
  repeat 40 times
    try
      set w to slide show window of p
      set left position of w to ${area ? area.x : 0}
      ${area ? `set top of w to ${area.y + 40}` : ""}
      set width of w to ${width}
      set height of w to ${Math.round((width * 9) / 16) + 28 + 32}
      if (width of w) is ${width} then exit repeat
    end try
    delay 0.05
  end repeat
  -- no pointer in its pictures, wherever the mouse is
  try
    set pointer type of slideshow view of slide show window of p to slide show pointer always hidden
  end try
end tell`);
      return `PowerPoint Slide Show - [${file
        .split("/")
        .pop()!
        .replace(/\.\w+$/, "")}]`;
    },

    /** The next click (or slide), or back one; then where the show is. */
    async step(id, action) {
      const file = path(id);
      const command = action === "prev" ? "go to previous slide" : "go to next slide";
      await osascript(
        `tell application "Microsoft PowerPoint" to ${command} (slideshow view of slide show window of ${deck(file)})`,
      );
      return this.state(id);
    },

    /**
     * Where its show is: its slide (1, the presentation's first shown), and
     * whether it has ended. During a transition PowerPoint says 0: asked again.
     */
    async state(id) {
      const file = path(id);
      for (let tries = 0; ; tries++) {
        const [position, state] = (
          await osascript(`tell application "Microsoft PowerPoint"
  set v to slideshow view of slide show window of ${deck(file)}
  return ((current show position of v) as string) & "," & ((slide state of v) as string)
end tell`)
        ).split(",");
        if (Number(position) > 0 || tries >= 10)
          return { slide: Number(position) + (from.get(id) ?? 1) - 1, done: /done/.test(state!) };
        await new Promise((r) => setTimeout(r, 100));
      }
    },

    /** Its slideshow ended (the presentation stays open). */
    async stop(id) {
      await osascript(`tell application "Microsoft PowerPoint"
  try
    exit slide show (slideshow view of slide show window of ${deck(path(id))})
  end try
end tell`);
    },

    /** Closed (once no page has it open), and its file gone; PowerPoint quit with it when the companion started it and nothing else is open. */
    async close(id) {
      const file = path(id);
      const left = (users.get(id) ?? 1) - 1;
      if (left > 0) return void users.set(id, left);
      users.delete(id);
      open.delete(id);
      await osascript(`tell application "Microsoft PowerPoint"
  try
    close ${deck(file)} saving no
  end try
end tell`);
      rmSync(file, { force: true });
      // the unseen screen goes a while after its last presentation
      if (!open.size) stage?.release();
      // asked straight after the close, PowerPoint still counts the presentation
      if (!wasRunning && !open.size) {
        await new Promise((r) => setTimeout(r, 1000));
        if (open.size || opening) return;
        await osascript(
          `tell application "Microsoft PowerPoint" to if (count of presentations) is 0 then quit saving no`,
        );
      }
    },
  };
}
