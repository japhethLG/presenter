// Presenter Companion, as the desktop app carries it (tools/release/package-desktop.mjs:
// an archive and its version in the app's Resources, never a runnable copy
// there, which the system could take for the companion): installed where
// there is none, upgraded over an older one (stopped first), and left alone
// when the one installed is as new or newer. Then started, if it isn't
// running. The website starts the companion by its own link, so the desktop app
// is never what opens for it.
import { execFile, spawn } from "node:child_process";
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  bundleVersion,
  COMPANION_ID,
  COMPANION_NAME,
  companionPlan,
  knownCopies,
  passing,
  stopProcess,
} from "@presenter/electron-common";
import { updateSettled } from "@presenter/electron-common";

/** What the companion says of itself on its port (/status), as far as this app reads it. */
export interface CompanionStatus {
  app?: string;
  pid?: number;
  version?: string;
}

const run = (cmd: string, args: string[]): Promise<string> =>
  new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true, maxBuffer: 8 << 20 }, (error, stdout, stderr) =>
      error ? reject(new Error((stderr || error.message).trim())) : resolve(stdout),
    ),
  );
const writable = (dir: string): boolean => {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

/** What the companion says of itself on its port; null if nothing answers. */
export async function companionRunning(port: number): Promise<CompanionStatus | null> {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/status`, {
      headers: { Origin: "app://presenter" },
      signal: AbortSignal.timeout(1500),
    });
    return res.ok ? ((await res.json()) as CompanionStatus) : null;
  } catch {
    return null;
  }
}

/** The companion this app carries: its archive and version; null when it carries none (run from the repository). */
function carried(resources: string): { zip: string; version: string } | null {
  const zip = join(resources, `${COMPANION_NAME}.zip`);
  const version = join(resources, "companion-version.txt");
  return existsSync(zip) && existsSync(version)
    ? { zip, version: readFileSync(version, "utf8").trim() }
    : null;
}

/**
 * Where it is installed, or goes: on a Mac beside this app (in Applications),
 * or in the user's own Applications when that can't be written to; on Windows
 * in the user's programs. `home` (the tests): there.
 */
function placeFor(appPath: string, home: string | undefined): string {
  if (process.platform === "darwin") {
    const dir =
      home ??
      (!passing(appPath) && writable(dirname(appPath))
        ? dirname(appPath)
        : join(homedir(), "Applications"));
    return join(dir, `${COMPANION_NAME}.app`);
  }
  return join(
    home ?? join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "Programs"),
    COMPANION_NAME,
  );
}

/** The companion installed (its path and version): on a Mac the newest copy the system knows of, not on a disk image; else at its place. */
async function installed(
  place: string,
  home: string | undefined,
): Promise<{ path: string; version: string } | null> {
  if (process.platform === "darwin") {
    const copies = home ? [place] : [place, ...(await knownCopies(COMPANION_ID))];
    let best: { path: string; version: string } | null = null;
    for (const path of new Set(copies)) {
      const version = existsSync(path) && !passing(path) ? bundleVersion(path) : null;
      if (version && (!best || companionPlan(best.version, version) === "upgrade"))
        best = { path, version };
    }
    return best;
  }
  if (!existsSync(place)) return null;
  const file = join(place, "version.txt");
  return { path: place, version: existsSync(file) ? readFileSync(file, "utf8").trim() : "0" };
}

/** The archive unpacked in place of `path` (a new copy beside it first, then swapped in). */
async function unpack(zip: string, path: string): Promise<void> {
  mkdirSync(dirname(path), { recursive: true });
  const temp = mkdtempSync(join(dirname(path), ".companion-"));
  try {
    if (process.platform === "darwin") {
      // without the download's quarantine: the user let the desktop app in, and this is part of it
      await run("ditto", ["-x", "-k", "--noqtn", zip, temp]);
      rmSync(path, { recursive: true, force: true });
      renameSync(join(temp, `${COMPANION_NAME}.app`), path);
    } else {
      // Windows's own tar reads zips (10 and later), much faster than PowerShell's Expand-Archive
      await run("tar", ["-xf", zip, "-C", temp]);
      rmSync(path, { recursive: true, force: true });
      renameSync(temp, path);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/**
 * The companion installed as it should be, given what this app carries
 * (`resources`): its path, or null when this app carries none. `appPath`:
 * this app's own (Presenter.app, or its folder on Windows); `port`: where a
 * running companion answers, to stop an older one before it is replaced.
 */
export async function ensureCompanion({
  resources,
  appPath,
  port,
  home,
}: {
  resources: string;
  appPath: string;
  port: number;
  home?: string;
}): Promise<string | null> {
  const mine = carried(resources);
  if (!mine) return null;
  const place = placeFor(appPath, home);
  // (the companion updating itself meanwhile: done first, rather than met half moved)
  await updateSettled(place);
  const now = await installed(place, home);
  if (now && now.path !== place) await updateSettled(now.path);
  const plan = companionPlan(now?.version ?? null, mine.version);
  if (plan === "keep") return now!.path;
  // an older one: stopped (its files can't be replaced while it runs, on Windows), and replaced where it is when that can be written to
  const target = plan === "upgrade" && writable(dirname(now!.path)) ? now!.path : place;
  const running = await companionRunning(port);
  if (running?.pid && running.app === COMPANION_NAME && plan === "upgrade")
    await stopProcess(running.pid);
  await unpack(mine.zip, target);
  if (process.platform === "win32") writeFileSync(join(target, "version.txt"), mine.version);
  return target;
}

/**
 * Starts the companion at `path`, in the background, unless it is running.
 * `env`: what the tests pass on (its port, a profile of its own, no menu bar).
 */
export async function startCompanion(
  path: string,
  port: number,
  env: Record<string, string | undefined> = {},
): Promise<void> {
  await updateSettled(path);
  if (await companionRunning(port)) return;
  if (process.platform === "darwin")
    await run("open", [
      "-g",
      ...Object.entries(env).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
      "-a",
      path,
    ]);
  else
    spawn(join(path, `${COMPANION_NAME}.exe`), [], {
      detached: true,
      stdio: "ignore",
      env: { ...process.env, ...env },
    }).unref();
}
