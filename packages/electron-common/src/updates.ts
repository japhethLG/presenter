// Updates for the desktop app and Presenter Companion, from the website (the
// desktop app links this file, as it does housekeeping.ts). The site says what
// its newest version is (download/latest.json, tools/release/deploy.sh): its files, and
// each file's SHA-256 and size. A newer one is downloaded in the background,
// checked against its SHA-256, and unpacked beside the app ("staged"). It goes
// in when the app quits: a small script waits for this process to end, puts
// the new copy where the old one was, and starts it again when asked to.
//
// It goes in only where the app can be replaced: a copy that runs from a disk
// image, or that macOS moved aside (passing), or whose folder can't be written
// to, is only told of (the site's downloads, by hand).
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  accessSync,
  constants,
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { compareVersions, passing } from "./housekeeping.ts";

/** Where the site's downloads are (PRESENTER_UPDATE_URL: the tests' own). */
export const UPDATE_URL =
  process.env.PRESENTER_UPDATE_URL ?? "https://bigclawdprojects.crabdance.com/presenter/download/";

const run = (cmd: string, args: string[]): Promise<string> =>
  new Promise((resolve, reject) =>
    execFile(cmd, args, { windowsHide: true }, (error, stdout, stderr) =>
      error ? reject(new Error((stderr || error.message).trim())) : resolve(stdout),
    ),
  );

/** Which app an updater is for: Presenter Companion, or the desktop app. */
export type Which = "companion" | "desktop";

/** A computer's file of an app, by the name latest.json gives it. */
interface Files {
  mac?: string;
  macIntel?: string;
  windows?: string;
}

/** A file's SHA-256 and size, as latest.json has them. */
interface FileAbout {
  sha256?: string;
  size?: number;
}

/** The site's download/latest.json (tools/release/deploy.sh): the companion's files at its top, the desktop app's under "desktop". */
export interface Latest extends Files {
  version: string;
  desktop?: Files;
  /** Each file's SHA-256 and size, by its name. */
  files?: Record<string, FileAbout>;
}

/** A newer version's file for this computer, and what to check it against. */
export interface Update {
  version: string;
  file: string;
  sha256: string;
  size: number | undefined;
}

/** A newer version: staged (`{ version }`), or only to be downloaded by hand (`manual`). */
export interface ReadyUpdate {
  version: string;
  manual?: boolean;
}

/** What a look for a newer version found (createUpdater check). */
export interface CheckAnswer {
  state: "current" | "downloading" | "ready" | "manual" | "error";
  /** This app's own version. */
  current: string;
  /** "current": the site's version, if it has one for this computer. */
  latest?: string;
  version?: string;
  /** "error": why it couldn't look. */
  message?: string;
}

/**
 * The file for this app on this computer, as latest.json names it: `which` is
 * "companion" (at its top) or "desktop" (under "desktop"); its SHA-256 and size
 * from its `files`. Null when the site has none for it.
 */
export function updateFor(
  latest: Latest | null | undefined,
  which: Which,
  platform: string = process.platform,
  arch: string = process.arch,
): Update | null {
  const names = which === "desktop" ? latest?.desktop : latest;
  const key =
    platform === "darwin"
      ? arch === "arm64"
        ? "mac"
        : "macIntel"
      : platform === "win32" && arch === "x64"
        ? "windows"
        : null;
  const file = key && names?.[key];
  const about = (file && latest!.files?.[file]) as FileAbout | undefined;
  if (!file || !about?.sha256) return null;
  return { version: latest!.version, file, sha256: about.sha256, size: about.size };
}

/** Beside an app while an update puts it in place (updates.ts swapOnExit): its copy is half moved. */
export const updatingMarker = (location: string): string => `${location}.updating`;

/** Till the update being put in place at `location` (if any) is done: at most `ms`; a marker older than 2 minutes is a stale one. */
export async function updateSettled(location: string, ms = 60_000): Promise<void> {
  const marker = updatingMarker(location);
  for (
    const end = Date.now() + ms;
    existsSync(marker) && Date.now() < end;
    await new Promise((r) => setTimeout(r, 250))
  )
    try {
      if (Date.now() - statSync(marker).mtimeMs > 120_000) rmSync(marker, { force: true });
    } catch {}
}

/** The app's own copy: on a Mac its .app, elsewhere the folder its program is in. */
export function appLocation(
  execPath: string = process.execPath,
  platform: string = process.platform,
): string {
  return platform === "darwin" ? dirname(dirname(dirname(execPath))) : dirname(execPath);
}

const writable = (path: string): boolean => {
  try {
    accessSync(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};

export interface UpdaterOptions {
  which: Which;
  version: string;
  onReady?: (update: ReadyUpdate) => void;
  log?: (message: string) => void;
  location?: string;
  url?: string;
}

/** What swapOnExit is told. */
export interface SwapOptions {
  always?: boolean;
  args?: string[];
  background?: boolean;
}

/**
 * The updater of one app. `which`: "companion" or "desktop"; `version`: its
 * own; `onReady(update)`: a newer one is staged ({ version }), or can only be
 * downloaded by hand ({ version, manual: true }). `log`: what it did, and why it
 * didn't. `url`: where the site's downloads are (the tests': their own).
 */
export function createUpdater({
  which,
  version,
  onReady = () => {},
  log = () => {},
  location = appLocation(),
  url = UPDATE_URL,
}: UpdaterOptions) {
  const mac = process.platform === "darwin";
  const name = basename(location);
  // beside the app, so it is moved in place, not copied across disks
  const staging = join(
    dirname(location),
    mac ? `.${name.replace(/\.app$/, "")}-update.app` : `.${name}-update`,
  );
  let ready: ReadyUpdate | null = null;
  let checking: Promise<CheckAnswer> | null = null;
  let relaunch = false;

  /** What the script that puts an update in place said: in the temp folder, the last one's (presenter-update-<which>.log). */
  const swapLog = () => openSync(join(tmpdir(), `presenter-update-${which}.log`), "w");
  // what an earlier update left beside it (an old copy a quit couldn't remove, an update unpacked but never put in): gone
  try {
    for (const f of readdirSync(dirname(location)))
      if (f.startsWith(`${name}.old-`) || f === basename(staging))
        rmSync(join(dirname(location), f), { recursive: true, force: true });
  } catch {}
  const replaceable = () => !passing(location) && writable(dirname(location)) && writable(location);

  async function download(update: Update, to: string): Promise<void> {
    const res = await fetch(new URL(update.file, url), {
      signal: AbortSignal.timeout(30 * 60_000),
    });
    if (!res.ok || !res.body) throw new Error(`${update.file}: ${res.status}`);
    const hash = createHash("sha256");
    let size = 0;
    const counted = Readable.fromWeb(res.body).on("data", (chunk: Buffer) => {
      hash.update(chunk);
      size += chunk.length;
    });
    await pipeline(counted, createWriteStream(to));
    const sha256 = hash.digest("hex");
    if (sha256 !== update.sha256 || (update.size && size !== update.size))
      throw new Error(
        `${update.file}: not the file the site describes (SHA-256 ${sha256.slice(0, 12)}…, ${size} bytes)`,
      );
  }

  /** The downloaded file unpacked as the app (of `version`), at `staging`. */
  async function unpack(file: string, version: string): Promise<void> {
    rmSync(staging, { recursive: true, force: true });
    if (mac) {
      const mount = join(tmpdir(), `presenter-update-${process.pid}`);
      mkdirSync(mount, { recursive: true });
      await run("hdiutil", [
        "attach",
        file,
        "-nobrowse",
        "-readonly",
        "-noautoopen",
        "-mountpoint",
        mount,
      ]);
      try {
        const app = readdirSync(mount).find((f) => f.endsWith(".app"));
        if (!app) throw new Error("no app in the disk image");
        await run("ditto", [join(mount, app), staging]);
      } finally {
        await run("hdiutil", ["detach", mount, "-force"]).catch(() => {});
        // the folder it was mounted on, now empty (still mounted, it can't be removed: left be)
        try {
          rmdirSync(mount);
        } catch {}
      }
    } else {
      const unpacked = `${staging}-zip`;
      rmSync(unpacked, { recursive: true, force: true });
      mkdirSync(unpacked, { recursive: true });
      await run("tar", ["-xf", file, "-C", unpacked]);
      // the zip holds the app's folder (Presenter-win32-x64): that folder is the app
      const entries = readdirSync(unpacked);
      const inner =
        entries.length === 1 && statSync(join(unpacked, entries[0]!)).isDirectory()
          ? join(unpacked, entries[0]!)
          : unpacked;
      if (!existsSync(join(inner, basename(process.execPath))))
        throw new Error(`no ${basename(process.execPath)} in the zip`);
      renameSync(inner, staging);
      rmSync(unpacked, { recursive: true, force: true });
      // the version, for the desktop app to know which companion is installed (companion-install.ts)
      if (which === "companion") writeFileSync(join(staging, "version.txt"), version);
    }
  }

  return {
    /** The update staged, if one is. */
    get ready(): ReadyUpdate | null {
      return ready;
    },

    /**
     * Looks for a newer version; downloads and stages it (onReady when it is).
     * One look at a time: asked again meanwhile, the same answer. The answer
     * comes once the site is asked, not after the download (an operator who
     * asked waits for that alone): `{ state, current }`, and
     * - "current": nothing newer (`latest`: the site's version, if it has one for this computer);
     * - "downloading": `version` is out and being downloaded, onReady once it's staged;
     * - "ready": `version` is staged, to restart into;
     * - "manual": `version` is out, but this copy can't replace itself (from the site, by hand);
     * - "error": `message`, why it couldn't look (an update staged before stays staged).
     */
    check(): Promise<CheckAnswer> {
      if (checking) return checking;
      let answer!: (a: Omit<CheckAnswer, "current">) => void;
      checking = new Promise((resolve) => {
        answer = (a) => resolve({ current: version, ...a });
      });
      const asked = checking;
      void (async () => {
        try {
          let latest: Latest;
          try {
            const res = await fetch(new URL("latest.json", url), {
              cache: "no-store",
              signal: AbortSignal.timeout(20_000),
            });
            if (!res.ok) throw new Error(`it answered ${res.status}`);
            latest = (await res.json()) as Latest;
          } catch (e) {
            throw new Error(
              `Couldn't reach the website (${(e as Error).name === "SyntaxError" ? "it didn't say which version is newest" : (e as Error).message}).`,
            );
          }
          const update = updateFor(latest, which);
          if (!update || compareVersions(version, update.version) >= 0) {
            log(`up to date (${version}${update ? `; the site has ${update.version}` : ""})`);
            return answer({ state: "current", latest: update?.version });
          }
          if (ready?.version === update.version)
            return answer({ state: "ready", version: update.version });
          if (!replaceable()) {
            log(
              `${update.version} is out, but ${location} can't be replaced: by hand, from the site`,
            );
            onReady({ version: update.version, manual: true });
            return answer({ state: "manual", version: update.version });
          }
          answer({ state: "downloading", version: update.version });
          log(`${update.version}: downloading ${update.file}`);
          const file = join(tmpdir(), `presenter-update-${process.pid}-${update.file}`);
          try {
            await download(update, file);
            await unpack(file, update.version);
            ready = { version: update.version };
          } catch (e) {
            // what was staged before is half replaced (unpack begins by removing it)
            ready = null;
            throw new Error(`${update.version} couldn't be downloaded: ${(e as Error).message}`);
          } finally {
            rmSync(file, { force: true });
          }
          log(`${update.version}: staged at ${staging}`);
          onReady(ready);
        } catch (e) {
          log(`update: ${(e as Error).message}`);
          answer({ state: "error", message: (e as Error).message });
        } finally {
          // (asked again after the answer, while it downloads: the same answer, "downloading")
          if (checking === asked) checking = null;
        }
      })();
      return checking;
    },

    /** It goes in as the app quits; started again after, when `again`. Call app.quit() after this. */
    installOnQuit(again = true): void {
      relaunch = again;
    },

    /**
     * As the app quits (its will-quit): the staged update, if any, put in place
     * by a script once this process has ended, and the app started again when
     * asked (installOnQuit) or `always`; `background`: started without coming
     * to the front (the companion).
     */
    swapOnExit({ always = false, args = [], background = false }: SwapOptions = {}): boolean {
      if (!ready || !existsSync(staging)) return false;
      log(
        `${ready.version}: put in place as this quits${relaunch || always ? ", then started" : ""}`,
      );
      const again = relaunch || always;
      const env = Object.entries(process.env).filter(([k]) => k.startsWith("PRESENTER_")) as [
        string,
        string,
      ][];
      // what the script runs in: without ELECTRON_RUN_AS_NODE (set for processes Electron starts, and passed on by open), which
      // would start the app as plain Node, gone at once
      const scriptEnv = { ...process.env };
      delete scriptEnv.ELECTRON_RUN_AS_NODE;
      const old = `${location}.old-${process.pid}`;
      // While it is put in place, a marker beside it, which the script removes when done: the desktop app, which also
      // installs and starts the companion (companion-install.ts), waits on it rather than meeting it half moved
      const marker = updatingMarker(location);
      writeFileSync(marker, String(Date.now()));
      if (mac) {
        const q = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
        const script = [
          `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done`,
          `mv ${q(location)} ${q(old)} && mv ${q(staging)} ${q(location)} && rm -rf ${q(old)} || { [ -e ${q(location)} ] || mv ${q(old)} ${q(location)}; }`,
          // (its own settings, PRESENTER_*, carried on: open starts it afresh, without this process's environment)
          `rm -f ${q(marker)}`,
          again
            ? `open ${background ? "-g " : ""}${env.map(([k, v]) => `--env ${q(`${k}=${v}`)} `).join("")}-a ${q(location)}${args.length ? ` --args ${args.map(q).join(" ")}` : ""}`
            : ":",
        ].join("\n");
        const logFd = swapLog();
        spawn("/bin/sh", ["-c", `set -x\n${script}`], {
          detached: true,
          stdio: ["ignore", logFd, logFd],
          env: scriptEnv,
        }).unref();
      } else {
        const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
        const exe = join(location, basename(process.execPath));
        // (its helper processes may hold its files a moment after it has gone: the move tried again for up to 15 s)
        const script = [
          `"waiting for ${process.pid}"`,
          `try { Wait-Process -Id ${process.pid} -Timeout 60 -ErrorAction SilentlyContinue } catch {}`,
          "$moved = $false; $why = ''",
          `for ($i = 0; $i -lt 30 -and -not $moved; $i++) { try { Move-Item -LiteralPath ${q(location)} -Destination ${q(old)} -ErrorAction Stop; $moved = $true } catch { $why = $_.Exception.Message; Start-Sleep -Milliseconds 500 } }`,
          `if ($moved) { "moved aside after $i tries" } else { "couldn't move it aside: $why" }`,
          `if ($moved) { try { Move-Item -LiteralPath ${q(staging)} -Destination ${q(location)} -ErrorAction Stop; "put in place" } catch { "couldn't put it in place: " + $_.Exception.Message; if (-not (Test-Path -LiteralPath ${q(location)})) { Move-Item -LiteralPath ${q(old)} -Destination ${q(location)} } } }`,
          `Remove-Item -LiteralPath ${q(marker)} -Force -ErrorAction SilentlyContinue`,
          again
            ? `if (Test-Path -LiteralPath ${q(exe)}) { "starting it"; Start-Process -FilePath ${q(exe)}${args.length ? ` -ArgumentList ${args.map(q).join(",")}` : ""} } else { "not there to start" }`
            : "",
          // the old one gone, once its helpers have let go of its files (the next start sweeps what is left)
          `for ($i = 0; $i -lt 30 -and (Test-Path -LiteralPath ${q(old)}); $i++) { Remove-Item -LiteralPath ${q(old)} -Recurse -Force -ErrorAction SilentlyContinue; if (Test-Path -LiteralPath ${q(old)}) { Start-Sleep -Milliseconds 500 } }`,
          `if (Test-Path -LiteralPath ${q(old)}) { "the old one is left" } else { "the old one removed" }`,
        ].join("; ");
        // Started by Windows (WMI), not by this app: Electron's job ends every process it started as it quits, detached
        // or not. It runs with Windows' environment, not this app's: its own settings (PRESENTER_*) set first.
        const settings = env.map(([k, v]) => `$env:${k} = ${q(v)}`).join("; ");
        const body = `& { ${settings}${settings ? "; " : ""}Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue; ${script} } *> ${q(join(tmpdir(), `presenter-update-${which}.log`))}`;
        const line = `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${Buffer.from(body, "utf16le").toString("base64")}`;
        try {
          execFileSync(
            "powershell.exe",
            [
              "-NoProfile",
              "-NonInteractive",
              "-Command",
              `$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ${q(line)} }; exit $r.ReturnValue`,
            ],
            { windowsHide: true, timeout: 30_000 },
          );
        } catch (e) {
          log(`update: couldn't start what puts it in place: ${(e as Error).message}`);
          return false;
        }
      }
      return true;
    },
  };
}
