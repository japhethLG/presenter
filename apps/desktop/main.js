// The desktop shell: the web build in a window, plus what a browser can't do
// well: putting the output window full screen on the second display. It is
// also the web version's companion (companion.js): started with the computer
// (--companion), it waits in the menu bar or the tray, without a window, for
// the website to ask it for PowerPoint and Word.
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, protocol, screen, session, shell, Tray } from "electron";
import { createWriteStream, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, normalize } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createCapture } from "./capture.js";
import { createEditing } from "./editing.js";
import { COMPANION_PORT, createCompanion } from "./companion.js";
import { createPowerPoint } from "./powerpoint.js";
import { createRemote } from "./remote.js";
// shared with the web version; in the packaged app it sits next to this file
import { placeWindow, realScreens } from "./screens.ts";

// The web build: next to this file in the packaged app (tools/package-desktop.mjs),
// in apps/web/dist when run from the repository.
const packaged = fileURLToPath(new URL("./web/", import.meta.url));
const web = existsSync(packaged) ? packaged : fileURLToPath(new URL("../web/dist/", import.meta.url));

// PRESENTER_TEST=1 (the e2e tests): windows stay hidden and sound is muted.
const testing = process.env.PRESENTER_TEST === "1";
if (testing) app.commandLine.appendSwitch("mute-audio");
// A separate profile (the tests use a throwaway one, so they never touch real data).
if (process.env.PRESENTER_USER_DATA) app.setPath("userData", process.env.PRESENTER_USER_DATA);

// One of it at a time: started again (from the dock, a presenter:// link), it is this one that answers.
if (!app.requestSingleInstanceLock()) app.exit(0);
/** Started for the website (at login, or a presenter:// link): no window till one is asked for. */
const companionMode = process.argv.includes("--companion") || process.argv.some((a) => a.startsWith("presenter://companion"));
/** PowerPoint's slideshow on an unseen screen (capture.js), unless turned off in the menu bar (a projector misbehaving with it, say). */
const hiddenOff = () => join(app.getPath("userData"), "hidden-screen-off");
const capture = createCapture({ hidden: () => !existsSync(hiddenOff()) });
const companion = createCompanion({
  version: app.getVersion(),
  port: process.env.PRESENTER_COMPANION_PORT ? Number(process.env.PRESENTER_COMPANION_PORT) : COMPANION_PORT,
  origins: (process.env.PRESENTER_COMPANION_ORIGINS ?? "").split(",").filter(Boolean),
  // a slideshow's window as wide as the screen allows (the one PowerPoint's on, near enough)
  powerpoint: createPowerPoint({ screenWidth: () => screen.getPrimaryDisplay().workAreaSize.width, stage: capture.stage }),
  capture,
  editing: createEditing(),
});

// Serve the build from app://presenter/ rather than file://, so both windows
// share one real origin (IndexedDB and BroadcastChannel are per origin).
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

/** The displays as packages/core/src/screens.ts knows screens, with the one the operator window is on. */
function screens(operatorWindow) {
  const info = (d) => ({ label: d.label || "", left: d.bounds.x, top: d.bounds.y, width: d.bounds.width, height: d.bounds.height, primary: d.id === screen.getPrimaryDisplay().id });
  const all = realScreens(screen.getAllDisplays());
  const mine = screen.getDisplayMatching(operatorWindow.getBounds());
  return { screens: all.map(info), operator: info(mine), mine };
}

/**
 * Where the output or the stage display goes (screens.ts decides, as in the web
 * version): full screen on a display, or a 960×540 window on the operator's.
 */
function windowBounds(which, choice, operatorWindow) {
  const { screens: all, operator, mine } = screens(operatorWindow);
  const target = placeWindow(which, all, operator, { [which]: choice || undefined });
  return target
    ? { bounds: { x: target.left, y: target.top, width: target.width, height: target.height }, fullscreen: true }
    : { bounds: { ...mine.workArea, width: 960, height: 540 }, fullscreen: false };
}

// LibreOffice for the browser (apps/web/office.json) is too large to ship in the
// app: it is downloaded from the website the first time a document is drawn as
// pages, and kept in the profile. PRESENTER_OFFICE_DIR (the tests) has it already.
const SITE = "https://bigclawdprojects.crabdance.com/presenter/";
const OFFICE_TYPES = { js: "text/javascript", wasm: "application/wasm", metadata: "application/json" };
const downloading = new Map();
async function officeFile(version, name) {
  const local = process.env.PRESENTER_OFFICE_DIR && join(process.env.PRESENTER_OFFICE_DIR, version, name);
  const kept = join(app.getPath("userData"), "office", version, name);
  const file = local && existsSync(local) ? local : kept;
  if (file === kept && !existsSync(kept)) {
    if (!downloading.has(kept))
      downloading.set(
        kept,
        (async () => {
          const res = await net.fetch(`${SITE}office/${version}/${name}`);
          if (!res.ok) throw new Error(`${res.status}`);
          mkdirSync(join(kept, ".."), { recursive: true });
          await pipeline(Readable.fromWeb(res.body), createWriteStream(`${kept}.part`));
          renameSync(`${kept}.part`, kept);
        })().finally(() => downloading.delete(kept)),
      );
    try {
      await downloading.get(kept);
    } catch (e) {
      return new Response(`LibreOffice couldn't be downloaded: ${e.message}`, { status: 502 });
    }
  }
  const res = await net.fetch(pathToFileURL(file).toString());
  return new Response(res.body, { status: res.status, headers: { "Content-Type": OFFICE_TYPES[name.split(".").pop()] ?? "application/octet-stream" } });
}

// ---- starting with the computer, as the companion

const LAUNCH_AGENT = join(homedir(), "Library", "LaunchAgents", "io.github.japhethlg.presenter.companion.plist");
/** Whether it starts with the computer: a Mac's launch agent, Windows's login item. */
function startsAtLogin() {
  if (process.platform === "darwin") return existsSync(LAUNCH_AGENT);
  return app.getLoginItemSettings({ path: process.execPath, args: ["--companion"] }).openAtLogin;
}
function setStartsAtLogin(on) {
  if (process.platform === "darwin") {
    // a launch agent of its own, which starts it with --companion (a login item can't pass arguments)
    if (!on) return rmSync(LAUNCH_AGENT, { force: true });
    mkdirSync(join(LAUNCH_AGENT, ".."), { recursive: true });
    writeFileSync(
      LAUNCH_AGENT,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>io.github.japhethlg.presenter.companion</string>
<key>ProgramArguments</key><array><string>${process.execPath}</string><string>--companion</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`,
    );
  } else app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, args: ["--companion"] });
}

// ---- presenter:// links: presenter://companion (be running), presenter://open (the window too)

if (!testing) app.setAsDefaultProtocolClient("presenter", ...(app.isPackaged ? [] : [process.execPath, [fileURLToPath(new URL(".", import.meta.url))]]));
let openWindow = () => {};
const followLink = (url) => url?.startsWith("presenter://open") && openWindow();
app.on("open-url", (e, url) => (e.preventDefault(), followLink(url)));
app.on("second-instance", (_e, argv) => {
  const link = argv.find((a) => a.startsWith("presenter://"));
  // started again without a link (the dock, the Start menu): its window
  if (link) followLink(link);
  else if (!argv.includes("--companion")) openWindow();
});

app.whenReady().then(() => {
  // YouTube refuses to play in a page that doesn't say where it is (its error 153), and
  // app:// pages send no Referer: its requests say they come from the app's website
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["https://www.youtube.com/*", "https://www.youtube-nocookie.com/*"] }, (details, callback) => {
    if (!details.requestHeaders.Referer) details.requestHeaders.Referer = "https://bigclawdprojects.crabdance.com/";
    callback({ requestHeaders: details.requestHeaders });
  });
  protocol.handle("app", async (request) => {
    const path = normalize(decodeURIComponent(new URL(request.url).pathname)).replace(/^([/\\])+/, "");
    if (path.startsWith("..")) return new Response("not found", { status: 404 });
    const office = /^office[/\\]([\w.-]+)[/\\](soffice\.[\w.]+)$/.exec(path);
    if (office) return officeFile(office[1], office[2]);
    const res = await net.fetch(pathToFileURL(join(web, path || "index.html")).toString());
    if (path !== "office.html") return res;
    // LibreOffice's frame, isolated alone (apps/web/src/office/main.ts)
    const headers = new Headers(res.headers);
    headers.set("Document-Isolation-Policy", "isolate-and-credentialless");
    return new Response(res.body, { status: res.status, headers });
  });

  // the companion, for the website (and this app's own pages): another program on its port leaves it off
  companion.start().catch((e) => console.warn(`The companion can't listen on its port: ${e.message}`));
  app.on("before-quit", () => void companion.stop());
  ipcMain.handle("companion:port", () => companion.port() ?? null);
  // the installed app starts with the computer from its first run: the website counts on it
  if (app.isPackaged && !testing && !startsAtLogin() && !existsSync(join(app.getPath("userData"), "companion-off"))) setStartsAtLogin(true);

  // The phone remote (remote.js): off until the operator turns it on. Its
  // commands go to the operator window, which owns the schedule and live state.
  let main = null;
  const remote = createRemote({ onCommand: (command) => main?.webContents.send("remote:command", command) });
  const remotePort = Number(process.env.PRESENTER_REMOTE_PORT ?? 7700);
  ipcMain.handle("screens:list", (event) => {
    const { screens: all, operator } = screens(BrowserWindow.fromWebContents(event.sender) ?? main);
    return { screens: all, operator };
  });
  ipcMain.handle("remote:start", () => remote.start(remotePort, process.env.PRESENTER_REMOTE_HOST));
  ipcMain.handle("remote:stop", () => remote.stop());
  ipcMain.handle("remote:status", () => remote.status());
  ipcMain.on("remote:publish", (_event, state) => remote.publish(state));
  app.on("before-quit", () => void remote.stop());

  // In the menu bar (a Mac) or the tray (Windows) while it runs: its window, starting with the computer, quitting.
  if (!testing) {
    const icon = nativeImage.createFromPath(join(web, "icon-192.png")).resize({ width: 18, height: 18 });
    const tray = new Tray(icon);
    tray.setToolTip("Presenter");
    const menu = () =>
      Menu.buildFromTemplate([
        { label: "Presenter is ready for the website", enabled: false },
        { type: "separator" },
        { label: "Open Presenter", click: () => openWindow() },
        {
          label: "Start with this computer",
          type: "checkbox",
          checked: startsAtLogin(),
          click: (item) => {
            setStartsAtLogin(item.checked);
            // turned off by hand: not turned on again at the next start
            if (item.checked) rmSync(join(app.getPath("userData"), "companion-off"), { force: true });
            else writeFileSync(join(app.getPath("userData"), "companion-off"), "");
          },
        },
        ...(process.platform === "darwin"
          ? [
              {
                label: "Hide PowerPoint on an unseen screen",
                type: "checkbox",
                checked: !existsSync(hiddenOff()),
                click: (item) => {
                  if (item.checked) rmSync(hiddenOff(), { force: true });
                  else {
                    writeFileSync(hiddenOff(), "");
                    capture.stage.release(true);
                  }
                },
              },
            ]
          : []),
        { type: "separator" },
        { label: "Quit Presenter", click: () => app.quit() },
      ]);
    tray.on("click", () => tray.popUpContextMenu(menu()));
    tray.on("right-click", () => tray.popUpContextMenu(menu()));
  }

  openWindow = () => {
    if (main) {
      if (main.isMinimized()) main.restore();
      return main.focus();
    }
    main = createMainWindow();
    main.on("closed", () => (main = null));
  };
  if (!companionMode || testing) openWindow();
  else if (process.platform === "darwin") app.dock?.hide();
});

/** The operator window, and the output and stage windows it opens. */
function createMainWindow() {
  const main = new BrowserWindow({
    width: 1600,
    height: 1000,
    title: "Presenter",
    backgroundColor: "#1d1f23",
    show: !testing,
    webPreferences: { preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)) },
  });
  if (process.platform === "darwin") void app.dock?.show();
  main.webContents.setWindowOpenHandler(({ url }) => {
    // the app's own windows only: a link that merely names output.html is a web page
    const page = url.startsWith("app://presenter/") ? new URL(url).pathname : "";
    const which = page === "/output.html" ? "output" : page === "/stage.html" ? "stage" : null;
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
        webPreferences: { autoplayPolicy: "no-user-gesture-required" },
      },
    };
  });
  // the operator window asks before it closes while something is live (useOperator's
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
  void main.loadURL("app://presenter/index.html");
  return main;
}

// Its windows closed, it keeps running for the website (in the menu bar or the tray); the tests' quits
app.on("window-all-closed", () => {
  if (testing) app.quit();
  else if (process.platform === "darwin") app.dock?.hide();
});
