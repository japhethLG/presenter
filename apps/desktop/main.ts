// The desktop shell: the web build in a window, plus what a browser can't do
// well: putting the output window full screen on the second display. PowerPoint
// and Word are Presenter Companion's (apps/companion), as for the website: this
// app carries a copy, installs it, and starts it (companion-install.ts).
import { execFileSync } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, normalize } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
// shared with the web version; in the packaged app it sits next to this file
import type { ScreenInfo, WindowKind } from "@presenter/core/screens";
import { placeWindow, realScreens } from "@presenter/core/screens";
import type { ReadyUpdate } from "@presenter/electron-common";
import {
  COMPANION_ID,
  COMPANION_NAME,
  createUpdater,
  forgetStaleCopies,
  oldCompanion,
  passing,
  stopProcess,
} from "@presenter/electron-common";
import type { Display, MediaAccessPermissionRequest } from "electron";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  screen,
  session,
  shell,
  systemPreferences,
} from "electron";
import { ensureCompanion, startCompanion } from "./companion-install.ts";

// The web build: next to this file in the packaged app (tools/release/package-desktop.mjs),
// in apps/web/dist when run from the repository.
const packaged = fileURLToPath(new URL("./web/", import.meta.url));
const web = existsSync(packaged)
  ? packaged
  : fileURLToPath(new URL("../web/dist/", import.meta.url));

// PRESENTER_TEST=1 (the e2e tests): windows stay hidden and sound is muted.
const testing = process.env.PRESENTER_TEST === "1";
if (testing) app.commandLine.appendSwitch("mute-audio");
// A separate profile (the tests use a throwaway one, so they never touch real data).
if (process.env.PRESENTER_USER_DATA) app.setPath("userData", process.env.PRESENTER_USER_DATA);

/** Where the companion answers (apps/companion/companion.ts COMPANION_PORT; the tests: a port of their own). */
const COMPANION_PORT = Number(process.env.PRESENTER_COMPANION_PORT) || 47320;

// One of it at a time: started again (the dock, the Start menu), its window comes forward. Held by
// this app of before 0.5, in the background as the website's companion: that one stopped, and this
// one started again (it would only open the old one's window).
const first = app.requestSingleInstanceLock();
if (!first)
  void oldCompanion(COMPANION_PORT).then(async (pid) => {
    if (pid) {
      await stopProcess(pid);
      app.relaunch();
    }
    app.exit(0);
  });

// Serve the build from app://presenter/ rather than file://, so both windows
// share one real origin (IndexedDB and BroadcastChannel are per origin).
protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

/** The displays as packages/core/src/screens.ts knows screens, with the one the operator window is on. */
function screens(operatorWindow: BrowserWindow) {
  const info = (d: Display): ScreenInfo => ({
    label: d.label || "",
    left: d.bounds.x,
    top: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    primary: d.id === screen.getPrimaryDisplay().id,
  });
  const all = realScreens(screen.getAllDisplays());
  const mine = screen.getDisplayMatching(operatorWindow.getBounds());
  return { screens: all.map(info), operator: info(mine), mine };
}

/**
 * Where the output or the stage display goes (screens.ts decides, as in the web
 * version): full screen on a display, or a 960×540 window on the operator's.
 */
function windowBounds(which: WindowKind, choice: string | null, operatorWindow: BrowserWindow) {
  const { screens: all, operator, mine } = screens(operatorWindow);
  const target = placeWindow(which, all, operator, { [which]: choice || undefined });
  return target
    ? {
        bounds: { x: target.left, y: target.top, width: target.width, height: target.height },
        fullscreen: true,
      }
    : { bounds: { ...mine.workArea, width: 960, height: 540 }, fullscreen: false };
}

// LibreOffice for the browser (apps/web/office.json) is too large to ship in the
// app: it is downloaded from the website the first time a document is drawn as
// pages, and kept in the profile. PRESENTER_OFFICE_DIR (the tests) has it already.
const SITE = "https://bigclawdprojects.crabdance.com/presenter/";
const OFFICE_TYPES: Record<string, string> = {
  js: "text/javascript",
  wasm: "application/wasm",
  metadata: "application/json",
};
const downloading = new Map<string, Promise<void>>();
/**
 * A file of the site's kept in the profile (LibreOffice's): its path,
 * downloaded the first time. PRESENTER_OFFICE_DIR (the tests) has them already.
 */
async function keptFile(folder: string, version: string, name: string): Promise<string> {
  const override = process.env.PRESENTER_OFFICE_DIR;
  const local = override && join(override, version, name);
  if (local && existsSync(local)) return local;
  const kept = join(app.getPath("userData"), folder, version, name);
  if (!existsSync(kept)) {
    if (!downloading.has(kept))
      downloading.set(
        kept,
        (async () => {
          const res = await net.fetch(`${SITE}${folder}/${version}/${name}`);
          if (!res.ok) throw new Error(`${res.status}`);
          mkdirSync(join(kept, ".."), { recursive: true });
          await pipeline(Readable.fromWeb(res.body!), createWriteStream(`${kept}.part`));
          renameSync(`${kept}.part`, kept);
        })().finally(() => downloading.delete(kept)),
      );
    await downloading.get(kept);
  }
  return kept;
}
async function officeFile(version: string, name: string, folder = "office"): Promise<Response> {
  let file: string;
  try {
    file = await keptFile(folder, version, name);
  } catch (e) {
    return new Response(`LibreOffice couldn't be downloaded: ${(e as Error).message}`, {
      status: 502,
    });
  }
  const res = await net.fetch(pathToFileURL(file).toString());
  return new Response(res.body, {
    status: res.status,
    headers: {
      "Content-Type": OFFICE_TYPES[name.split(".").pop()!] ?? "application/octet-stream",
    },
  });
}

// ---- what this app of before 0.5 left: it was the website's companion

/**
 * Its start with the computer (--companion) and its presenter:// links let
 * go: the companion is its own app now. On a Mac its launch agent had the
 * label Presenter Companion's has, which writes its own over it; one still
 * starting this app goes.
 */
function forgetBeingTheCompanion() {
  if (process.platform === "darwin") {
    const agent = join(homedir(), "Library", "LaunchAgents", `${COMPANION_ID}.plist`);
    if (existsSync(agent) && !readFileSync(agent, "utf8").includes(`/${COMPANION_NAME}.app/`)) {
      try {
        execFileSync("launchctl", ["bootout", `gui/${process.getuid!()}/${COMPANION_ID}`], {
          stdio: "ignore",
        });
      } catch {}
      rmSync(agent, { force: true });
    }
  } else {
    app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, args: ["--companion"] });
    app.removeAsDefaultProtocolClient("presenter");
  }
  for (const marker of ["companion-off", "hidden-screen-off"])
    rmSync(join(app.getPath("userData"), marker), { force: true });
}

let openWindow = () => {};
app.on("second-instance", () => openWindow());
// the dock's icon clicked with no window open
app.on("activate", () => openWindow());

/**
 * Presenter Companion installed as this app carries it, and running (the
 * tests: in a folder of their own, PRESENTER_COMPANION_HOME, on their port).
 */
async function companionReady() {
  const home = process.env.PRESENTER_COMPANION_HOME;
  if ((!app.isPackaged || testing) && !home) return;
  const appPath =
    process.platform === "darwin"
      ? join(process.execPath, "..", "..", "..")
      : join(process.execPath, "..");
  const path = await ensureCompanion({
    resources: process.resourcesPath,
    appPath,
    port: COMPANION_PORT,
    home,
  });
  if (!path) return;
  const env = Object.fromEntries(
    [
      "PRESENTER_TEST",
      "PRESENTER_COMPANION_PORT",
      "PRESENTER_COMPANION_USER_DATA",
      "PRESENTER_COMPANION_ORIGINS",
      "PRESENTER_COMPANION_TRACE",
      "PRESENTER_COMPANION_NO_OFFICE",
    ]
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
  await startCompanion(path, COMPANION_PORT, env);
}

// ---- updates (updates.ts): a newer version from the website, downloaded and unpacked beside this one; the
// operator window offers "Restart to update", and it goes in as the app quits (by then, anyway: the next start is it)

/** The packaged app updates itself (the tests: only when they say from where). */
const updater =
  app.isPackaged && !passing(process.execPath) && (!testing || process.env.PRESENTER_UPDATE_URL)
    ? createUpdater({
        which: "desktop",
        version: app.getVersion(),
        log: (m) => console.log(`updates: ${m}`),
        onReady: (update) => {
          available = update;
          for (const w of BrowserWindow.getAllWindows()) w.webContents.send("update:ready", update);
        },
      })
    : null;
/** A newer version: staged (to restart into), or only to be downloaded by hand ({ version, manual }). */
let available: ReadyUpdate | null = null;
app.on("will-quit", () => void updater?.swapOnExit());

app.whenReady().then(() => {
  if (!first) return;
  ipcMain.handle("update:status", () => available);
  ipcMain.handle("update:version", () => app.getVersion());
  // asked by the operator (Settings, Updates): the answer once the site is asked (updates.ts check); a newer one staged
  // comes as update:ready, as when it's looked for by itself
  ipcMain.handle("update:check", async () => {
    if (updater) return updater.check();
    const why = !app.isPackaged
      ? "This copy isn't an installed app (it runs from the source)."
      : passing(process.execPath)
        ? "This copy runs from its disk image (or macOS moved it aside): move it to Applications, and it updates itself."
        : "This copy doesn't update itself.";
    return { state: "unavailable", current: app.getVersion(), message: why };
  });
  ipcMain.handle("update:install", () => {
    if (!updater?.ready) return false;
    updater.installOnQuit(true);
    app.quit();
    return true;
  });
  if (updater) {
    const look = () => void updater.check();
    setTimeout(look, testing ? 500 : 30_000);
    setInterval(look, 4 * 3_600_000).unref();
  }
  // YouTube refuses to play in a page that doesn't say where it is (its error 153), and
  // app:// pages send no Referer: its requests say they come from the app's website
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ["https://www.youtube.com/*", "https://www.youtube-nocookie.com/*"] },
    (details, callback) => {
      if (!details.requestHeaders.Referer)
        details.requestHeaders.Referer = "https://bigclawdprojects.crabdance.com/";
      callback({ requestHeaders: details.requestHeaders });
    },
  );
  // the microphone (listening for verses): on a Mac, macOS asks the user first (Info.plist says why); the rest is allowed as before
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const microphone =
      permission === "media" &&
      ((details as MediaAccessPermissionRequest).mediaTypes ?? []).includes("audio");
    if (microphone && process.platform === "darwin")
      void systemPreferences.askForMediaAccess("microphone").then(callback, () => callback(false));
    else callback(true);
  });
  protocol.handle("app", async (request) => {
    const path = normalize(decodeURIComponent(new URL(request.url).pathname)).replace(
      /^([/\\])+/,
      "",
    );
    if (path.startsWith("..")) return new Response("not found", { status: 404 });
    const office = /^office[/\\]([\w.-]+)[/\\](soffice\.[\w.]+)$/.exec(path);
    if (office) return officeFile(office[1]!, office[2]!);
    // every address is the one page, index.html (apps/web/src/router.tsx); a file has an extension
    const file = /\.\w+$/.test(path) ? path : "index.html";
    const res = await net.fetch(pathToFileURL(join(web, file)).toString());
    if (path !== "office.html") return res;
    // LibreOffice's frame, isolated alone (apps/web/src/office/main.ts)
    const headers = new Headers(res.headers);
    headers.set("Document-Isolation-Policy", "isolate-and-credentialless");
    return new Response(res.body, { status: res.status, headers });
  });

  // the speech models this app kept for its pages, before 0.16: Presenter Companion keeps its own now
  rmSync(join(app.getPath("userData"), "listen"), { recursive: true, force: true });

  // the companion: its own app, installed and started from here; this app's pages reach it as the website does
  if (app.isPackaged && !testing) {
    forgetBeingTheCompanion();
    void forgetStaleCopies(
      "io.github.japhethlg.presenter",
      join(process.execPath, "..", "..", ".."),
      app.getVersion(),
    );
  }
  const companionStarted = companionReady().catch((e) =>
    console.warn(`Presenter Companion couldn't be installed: ${e.message}`),
  );
  ipcMain.handle("companion:port", () => COMPANION_PORT);

  ipcMain.handle("companion:start", () => companionStarted.then(() => companionReady()));

  // (the remote is Presenter Companion's now, relayed to the operator window: apps/companion/remote.ts)
  let main: BrowserWindow | null = null;
  ipcMain.handle("screens:list", (event) => {
    const { screens: all, operator } = screens(
      BrowserWindow.fromWebContents(event.sender) ?? main!,
    );
    return { screens: all, operator };
  });

  openWindow = () => {
    if (main) {
      if (main.isMinimized()) main.restore();
      return main.focus();
    }
    main = createMainWindow();
    main.on("closed", () => {
      main = null;
    });
  };
  openWindow();
});

/** The app's extras for its pages (the companion's port among them): in every window, the output and stage too. */
const PRELOAD = fileURLToPath(new URL("./preload.cjs", import.meta.url));

/** The operator window, and the output and stage windows it opens. */
function createMainWindow(): BrowserWindow {
  const main = new BrowserWindow({
    width: 1600,
    height: 1000,
    title: "Presenter",
    backgroundColor: "#1d1f23",
    show: !testing,
    // Windows's default menu bar (File, Edit, View, Window) hidden: Alt shows it, and its shortcuts work
    autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD },
  });
  main.webContents.setWindowOpenHandler(({ url }) => {
    // the app's own windows only: a link that merely names /output is a web page
    const page = url.startsWith("app://presenter/") ? new URL(url).pathname : "";
    const which = page === "/output" ? "output" : page === "/stage" ? "stage" : null;
    if (!which) {
      // a song's link: in the system's browser, never in the app
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
      return { action: "deny" };
    }
    const choice = new URL(url).searchParams.get("screen");
    const { bounds, fullscreen } = windowBounds(which, choice, main);
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        ...bounds,
        fullscreen: fullscreen && !testing,
        show: !testing,
        backgroundColor: "#000000",
        autoHideMenuBar: true,
        title: which === "output" ? "Output" : "Stage display",
        // nobody clicks the output: a video from another site must still play with its sound
        webPreferences: { preload: PRELOAD, autoplayPolicy: "no-user-gesture-required" },
      },
    };
  });
  // the operator window asks before it closes while something is live (useOutputWindows.ts
  // beforeunload); Electron leaves the asking to the app
  main.webContents.on("will-prevent-unload", (e) => {
    const leave =
      testing ||
      dialog.showMessageBoxSync(main, {
        type: "warning",
        buttons: ["Close anyway", "Keep it open"],
        defaultId: 1,
        cancelId: 1,
        message: "Something is live",
        detail: "Closing Presenter takes it off the output.",
      }) === 0;
    if (leave) e.preventDefault();
  });
  void main.loadURL("app://presenter/");
  return main;
}

// Its windows closed: on a Mac it stays in the dock, as Mac apps do; elsewhere, and in the tests, it quits
app.on("window-all-closed", () => {
  if (testing || process.platform !== "darwin") app.quit();
});
