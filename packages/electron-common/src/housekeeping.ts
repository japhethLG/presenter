// What Presenter Companion and the desktop app (which installs it,
// apps/desktop/main.ts) each do to stay tidy as versions come and go: which
// copy of the companion to keep, the companion of before 0.5 (the desktop app
// itself, started with --companion) stopped, and the system's record of copies
// that are gone or old let go, so a link or a login starts the right one.
// Shared: apps/desktop/housekeeping.ts is a link to this file.
import { execFile } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

/** The companion's bundle id, link scheme and name. */
export const COMPANION_ID = "io.github.japhethlg.presenter.companion";
export const COMPANION_SCHEME = "presenter-companion";
export const COMPANION_NAME = "Presenter Companion";

const run = (cmd: string, args: string[], timeout = 15_000): Promise<string | null> =>
  new Promise((resolve) =>
    execFile(cmd, args, { timeout, maxBuffer: 8 << 20, windowsHide: true }, (error, stdout) =>
      resolve(error ? null : stdout.toString()),
    ),
  );

/** -1, 0 or 1: "0.10.0" is after "0.9.2" (numbers, not text). */
export function compareVersions(a: unknown, b: unknown): number {
  const x = String(a).split(".").map(Number);
  const y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** What the desktop app does with the companion it carries, given the one installed (its version, or none). */
export function companionPlan(
  installed: string | null | undefined,
  bundled: string,
): "install" | "upgrade" | "keep" {
  if (!installed) return "install";
  return compareVersions(installed, bundled) < 0 ? "upgrade" : "keep";
}

/** A copy that is no place to run from for good: on a disk image, or moved aside by Gatekeeper ("App Translocation"). */
export const passing = (path: string): boolean =>
  path.startsWith("/Volumes/") || path.includes("/AppTranslocation/");

/** An app bundle's version (a Mac's Info.plist); null if it isn't there. */
export function bundleVersion(app: string): string | null {
  const plist = join(app, "Contents", "Info.plist");
  if (!existsSync(plist)) return null;
  return (
    /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(
      readFileSync(plist, "utf8"),
    )?.[1] ?? null
  );
}

/** The copies of an app a Mac knows of, by bundle id (LaunchServices). */
export async function knownCopies(bundleId: string): Promise<string[]> {
  const out = await run("osascript", [
    "-l",
    "JavaScript",
    "-e",
    `ObjC.import("AppKit"); const u = $.NSWorkspace.sharedWorkspace.URLsForApplicationsWithBundleIdentifier(${JSON.stringify(bundleId)}); const p = []; for (let i = 0; i < u.count; i++) p.push(u.objectAtIndex(i).path.js); JSON.stringify(p)`,
  ]);
  try {
    return JSON.parse(out ?? "[]") as string[];
  } catch {
    return [];
  }
}

const LSREGISTER =
  "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
const real = (p: string): string => {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
};

/**
 * The Mac's record of other copies of this app let go: those gone, on a disk
 * image or translocated, and those older than `version`; never the one
 * running (`current`), nor one as new or newer. Then a link or a login finds
 * this one. Returns the copies let go.
 */
export async function forgetStaleCopies(
  bundleId: string,
  current: string,
  version: string,
): Promise<string[]> {
  if (process.platform !== "darwin") return [];
  const mine = real(current);
  const gone: string[] = [];
  for (const copy of await knownCopies(bundleId)) {
    const path = real(copy);
    if (path === mine) continue;
    const v = existsSync(path) ? bundleVersion(path) : null;
    if (existsSync(path) && !passing(path) && v && compareVersions(v, version) >= 0) continue;
    await run(LSREGISTER, ["-u", copy]);
    gone.push(copy);
  }
  return gone;
}

/**
 * The companion of before 0.5, if it holds the companion's port: the desktop
 * app itself ("Presenter"), started with --companion. Its process id, to stop
 * it (it can't be asked to); null when the port is free or another program
 * (a newer companion: "Presenter Companion") has it.
 */
export async function oldCompanion(port: number): Promise<number | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/status`, {
      headers: { Origin: "app://presenter" },
      signal: AbortSignal.timeout(1500),
    });
    const status = (await res.json()) as { app?: unknown };
    if (status.app !== "Presenter") return null;
  } catch {
    return null;
  }
  return listening(port);
}

/** The process listening on a local port. */
async function listening(port: number): Promise<number | null> {
  if (process.platform === "win32") {
    const out = await run("netstat", ["-ano", "-p", "tcp"]);
    const line = out
      ?.split(/\r?\n/)
      .find((l) => new RegExp(`127\\.0\\.0\\.1:${port}\\s.*LISTENING`).test(l));
    return line ? Number(line.trim().split(/\s+/).pop()) || null : null;
  }
  const out = await run("lsof", ["-nP", "-t", `-iTCP:${port}`, "-sTCP:LISTEN"]);
  return Number(out?.trim().split("\n")[0]) || null;
}

/** Stops a process and waits (up to 10 s) till it is gone. */
export async function stopProcess(pid: number): Promise<void> {
  try {
    process.kill(pid);
  } catch {
    return;
  }
  for (let i = 0; i < 100; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
}
