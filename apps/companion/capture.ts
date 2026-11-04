// Pictures of PowerPoint's slideshow window, for the companion (companion.ts):
// found by its title, and sent as JPEGs, 1920×1080, as often as it draws (at
// most 30 a second). Its title bar is left out: the window is sized to a 16:9
// slide below it (powerpoint.ts). A Mac asks the user once to let the app
// record the screen.
//
// On a Mac, capture-window (native/capture-window/, ScreenCaptureKit)
// takes them, without the pointer: Chrome's capture draws it whenever the
// operator's mouse is over the window, which spans the screen. On Windows,
// windows/capture.ps1 (PrintWindow), by the window's handle ("hwnd:<n>",
// windows.ts), off every screen and without the pointer. Elsewhere a hidden
// window watches it (capture.html), pointer and all.
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  session,
  shell,
  systemPreferences,
} from "electron";
import { fileURLToPath } from "node:url";
import type { DesktopCapturerSource, IpcMainEvent } from "electron";
import type { Capture, Watching } from "./companion.ts";
import type { Area, Stage } from "./powerpoint.ts";
import { powershell } from "./windows.ts";

const page = fileURLToPath(new URL("./capture.html", import.meta.url));
const preload = fileURLToPath(new URL("./capture-preload.cjs", import.meta.url));
/** The Mac's capture helper: in the app's Resources, or built here (tools/release/build-capture.sh). */
const helper = app.isPackaged
  ? join(process.resourcesPath, "capture-window")
  : fileURLToPath(new URL("./bin/capture-window", import.meta.url));

/** A picture from a helper is never this big (a 1920×1080 JPEG is well under 1 MB): a length past it is no length. */
const MAX_PICTURE = 32 << 20;

/** The window's pictures by a helper (capture-window, capture.ps1): its JPEGs, each after its length, on its stdout. */
function watchNative(
  child: ChildProcessWithoutNullStreams,
  onFrame: (jpeg: Buffer) => void,
): Promise<Watching> {
  return new Promise((resolve, reject) => {
    // what has come and isn't a whole picture yet, in pieces (joined once a picture is whole, not at each piece)
    let pieces: Buffer[] = [];
    let have = 0;
    let errors = "";
    let started = false;
    const stop = async () => {
      child.stdin.end();
      child.kill();
    };
    child.stdout.on("data", (chunk: Buffer) => {
      pieces.push(chunk);
      have += chunk.length;
      for (;;) {
        if (have < 4) return;
        if (pieces[0]!.length < 4) pieces = [Buffer.concat(pieces)];
        const n = pieces[0]!.readUInt32BE(0);
        if (n > MAX_PICTURE) {
          // out of step with it: stopped, rather than gathering gigabytes for a picture that isn't one
          console.warn(`capture: a picture of ${n} bytes said; out of step, stopped`);
          pieces = [];
          have = 0;
          child.kill();
          return;
        }
        if (have < 4 + n) return;
        const all = pieces.length === 1 ? pieces[0]! : Buffer.concat(pieces);
        const jpeg = Buffer.from(all.subarray(4, 4 + n));
        const rest = all.subarray(4 + n);
        pieces = rest.length ? [rest] : [];
        have = rest.length;
        // its first picture: watching
        if (!started) {
          started = true;
          resolve({ stop });
        }
        onFrame(jpeg);
      }
    });
    // no picture of it soon: not watching
    setTimeout(() => {
      if (!started) {
        child.kill();
        reject(new Error(errors.trim() || "PowerPoint's slideshow window sends no pictures"));
      }
    }, 15_000);
    child.stderr.on("data", (d: Buffer) => {
      errors += d;
    });
    child.on("error", (e) => reject(e));
    child.on("exit", () => {
      if (!started)
        reject(new Error(errors.trim() || "PowerPoint's slideshow window can't be captured"));
    });
  });
}

/**
 * The unseen screen PowerPoint plays on (capture-window --display), made when
 * a presentation is first opened, and gone a minute after the last closes:
 * its place, or null where there is none (not a Mac, no helper, or macOS
 * wouldn't make it, when PowerPoint's windows go off the real screen's edge).
 */
function slideshowScreen(wanted: () => boolean): Stage {
  let child: ChildProcessWithoutNullStreams | null = null;
  /** Its place as it last said, and the first time it says it. */
  let place: Area | null = null;
  /** Told when it is placed again (made again after a real screen came or went: macOS moved what was on it). */
  const moved = new Set<(area: Area) => void>();
  let placed: Promise<Area | null> | null = null;
  let idle: ReturnType<typeof setTimeout> | 0 = 0;
  const start = () => {
    child = spawn(helper, ["--display"], { stdio: ["pipe", "pipe", "pipe"] });
    let text = "";
    placed = new Promise((resolve) => {
      child!.stdout.on("data", (chunk: Buffer) => {
        text += chunk;
        for (let n = text.indexOf("\n"); n >= 0; n = text.indexOf("\n")) {
          const line = text.slice(0, n);
          text = text.slice(n + 1);
          try {
            const again = place !== null;
            place = JSON.parse(line) as Area;
            resolve(place);
            if (again) for (const f of moved) f(place);
          } catch {}
        }
      });
      child!.on("exit", () => {
        child = null;
        place = null;
        resolve(null);
      });
      setTimeout(() => resolve(null), 10_000);
    });
  };
  return {
    async area() {
      clearTimeout(idle);
      if (process.platform !== "darwin" || !existsSync(helper) || !wanted()) return null;
      if (!child) start();
      return place ?? (await placed!);
    },
    /** `f`, each time it is placed again. */
    onMove(f) {
      moved.add(f);
    },
    /** Gone a minute from now, or at once (`now`), unless asked for again meanwhile. */
    release(now = false) {
      clearTimeout(idle);
      idle = setTimeout(
        () => {
          child?.stdin.end();
          child?.kill();
          child = null;
          place = null;
        },
        now ? 0 : 60_000,
      );
    },
  };
}

/** `hidden`: whether PowerPoint plays on the unseen screen (the menu bar's checkbox; else behind the operator's windows). */
export function createCapture({ hidden = () => true }: { hidden?: () => boolean } = {}): Capture & {
  stage: Stage;
} {
  return {
    /** Where PowerPoint plays unseen (slideshowScreen). */
    stage: slideshowScreen(hidden),

    /** Whether the app may record the screen (a Mac asks the user; elsewhere, yes). */
    allowed: async () =>
      process.platform !== "darwin" ||
      systemPreferences.getMediaAccessStatus("screen") === "granted",

    /**
     * Asks for it: the first time, macOS asks the user itself; after that,
     * System Settings opens where they allow it (the app must start again
     * then, as macOS says).
     */
    async ask() {
      if (process.platform !== "darwin") return;
      await desktopCapturer
        .getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } })
        .catch(() => {});
      if (systemPreferences.getMediaAccessStatus("screen") !== "granted")
        await shell.openExternal(
          "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
        );
    },

    /** Watches the window titled `title`, a JPEG to `onFrame` each time it changes; resolves with how to stop. */
    async watch(title, onFrame) {
      if (title.startsWith("hwnd:"))
        return watchNative(
          powershell("capture.ps1", [
            "-Hwnd",
            title.slice(5),
            "-Width",
            "1920",
            "-Height",
            "1080",
            "-Fps",
            "30",
          ]),
          onFrame,
        );
      if (process.platform === "darwin" && existsSync(helper))
        return watchNative(
          spawn(helper, ["com.microsoft.Powerpoint", title, "1920", "1080", "30"], {
            stdio: ["pipe", "pipe", "pipe"],
          }),
          onFrame,
        );
      let source: DesktopCapturerSource | undefined;
      // it appears a moment after the slideshow starts
      for (let tries = 0; !source && tries < 50; tries++) {
        source = (
          await desktopCapturer.getSources({
            types: ["window"],
            thumbnailSize: { width: 0, height: 0 },
          })
        ).find((s) => s.name === title);
        if (!source) await new Promise((r) => setTimeout(r, 100));
      }
      if (!source)
        throw new Error(
          "PowerPoint's slideshow window can't be seen (is the app allowed to record the screen?)",
        );
      // asked for by getDisplayMedia (a session of its own: the app's pages never meet it)
      const partition = `capture-${Date.now()}`;
      session
        .fromPartition(partition)
        .setDisplayMediaRequestHandler((_request, callback) => callback({ video: source }));
      const win = new BrowserWindow({
        show: false,
        webPreferences: { preload, backgroundThrottling: false, partition },
      });
      const listener = (event: IpcMainEvent, jpeg: Uint8Array) =>
        event.sender === win.webContents && onFrame(Buffer.from(jpeg));
      ipcMain.on("capture:frame", listener);
      await win.loadFile(page);
      await win.webContents.executeJavaScript("startCapture()", true);
      return {
        stop: async () => {
          ipcMain.removeListener("capture:frame", listener);
          if (!win.isDestroyed()) win.destroy();
        },
      };
    },
  };
}
