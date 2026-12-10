// Presenter Companion: a small app that waits in the menu bar (or the tray),
// without a window, for the website (and the desktop app) to ask it for
// PowerPoint and Word (companion.ts). It starts with the computer; the website
// starts it with a presenter-companion:// link, and the desktop app, which
// carries a copy, installs it and starts it (apps/desktop/main.ts).
//
// Each start it puts itself in order (housekeeping.ts): its login item points
// at this copy, the Mac's record of copies that are gone or old is let go, and
// the companion of before 0.5 (the desktop app itself) is stopped if it holds
// the port.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { MenuItem, MessageBoxOptions } from "electron";
import { app, dialog, Menu, nativeImage, screen, shell, Tray } from "electron";
import { createCapture } from "./capture.ts";
import { COMPANION_PORT, createCompanion } from "./companion.ts";
import { createMdns } from "./mdns.ts";
import { createRemoteRelay, lanAddresses, REMOTE_PORT } from "./remote.ts";
import { createEditing } from "./editing.ts";
import { createListening } from "./listen.ts";
import {
  COMPANION_ID,
  COMPANION_NAME,
  COMPANION_SCHEME,
  forgetStaleCopies,
  oldCompanion,
  passing,
  stopProcess,
} from "@presenter/electron-common";
import { createPowerPoint } from "./powerpoint.ts";
import type { CheckAnswer, ReadyUpdate } from "@presenter/electron-common";
import { createUpdater, UPDATE_URL } from "@presenter/electron-common";

// PRESENTER_TEST=1 (the e2e tests): no menu bar icon, no login item, nothing of the system's touched.
const testing = process.env.PRESENTER_TEST === "1";
// a profile of its own (the tests): never the desktop app's, whose lock it would share
if (process.env.PRESENTER_COMPANION_USER_DATA)
  app.setPath("userData", process.env.PRESENTER_COMPANION_USER_DATA);

// One of it at a time: started again (a link, a login), this one answers.
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on("second-instance", () => {});
app.on("open-url", (e) => e.preventDefault());

const port = process.env.PRESENTER_COMPANION_PORT
  ? Number(process.env.PRESENTER_COMPANION_PORT)
  : COMPANION_PORT;
/** PowerPoint on an unseen screen (capture.ts), unless turned off in the menu bar (a projector misbehaving with it, say). */
const hiddenOff = () => join(app.getPath("userData"), "hidden-screen-off");
/** Not started with the computer: turned off by hand, so not turned on again. */
const loginOff = () => join(app.getPath("userData"), "login-off");
const capture = createCapture({ hidden: () => !existsSync(hiddenOff()) });
// PRESENTER_COMPANION_NO_OFFICE=1 (the desktop app's tests on a Mac): PowerPoint and Word left alone, as if absent,
// so a test never drives the Office apps of whoever runs it (the Windows tests, in their VM, drive Office on purpose)
const noOffice = process.env.PRESENTER_COMPANION_NO_OFFICE === "1";
const companion = createCompanion({
  version: app.getVersion(),
  port,
  origins: (process.env.PRESENTER_COMPANION_ORIGINS ?? "").split(",").filter(Boolean),
  // a slideshow's window as wide as the screen allows, where there is no unseen screen
  powerpoint: noOffice
    ? undefined
    : createPowerPoint({
        screenWidth: () => screen.getPrimaryDisplay().workAreaSize.width,
        stage: capture.stage,
      }),
  capture,
  editing: noOffice ? undefined : createEditing(),
  // the speech models of listening for verses, kept in this app's user data
  listening: createListening({ dataDir: join(app.getPath("userData"), "listen") }),
  // the remote on the local network, relayed to the operator page presenting (remote.ts); PRESENTER_REMOTE_HOST 127.0.0.1: the tests
  remote: createRemoteRelay({
    port: Number(process.env.PRESENTER_REMOTE_PORT) || REMOTE_PORT,
    host: process.env.PRESENTER_REMOTE_HOST || "0.0.0.0",
    log: (m) => console.warn(m),
    // presenter.local on the network (not in the tests, which keep to this computer)
    mdns: process.env.PRESENTER_REMOTE_HOST
      ? null
      : createMdns({ address: () => lanAddresses()[0], log: (m) => console.warn(m) }),
  }),
});

// ---- starting with the computer

/**
 * A Mac's launch agent (a login item can't be kept from opening a window on
 * some systems; this one starts it in the background). Its label is the one
 * the companion of before 0.5 used: writing it replaces that one.
 */
const LAUNCH_AGENT = join(homedir(), "Library", "LaunchAgents", `${COMPANION_ID}.plist`);
function startsAtLogin(): boolean {
  if (process.platform === "darwin")
    return (
      existsSync(LAUNCH_AGENT) &&
      readFileSync(LAUNCH_AGENT, "utf8").includes(`<string>${process.execPath}</string>`)
    );
  return app.getLoginItemSettings({ path: process.execPath }).openAtLogin;
}
function setStartsAtLogin(on: boolean) {
  if (process.platform === "darwin") {
    // the agent loaded now (this copy's, or an old one's) let go before it is written again
    try {
      execFileSync("launchctl", ["bootout", `gui/${process.getuid!()}/${COMPANION_ID}`], {
        stdio: "ignore",
      });
    } catch {}
    if (!on) return rmSync(LAUNCH_AGENT, { force: true });
    mkdirSync(join(LAUNCH_AGENT, ".."), { recursive: true });
    writeFileSync(
      LAUNCH_AGENT,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>${COMPANION_ID}</string>
<key>ProgramArguments</key><array><string>${process.execPath}</string></array>
<key>RunAtLoad</key><true/>
</dict></plist>
`,
    );
  } else
    app.setLoginItemSettings({ openAtLogin: on, path: process.execPath, name: COMPANION_NAME });
}

/** Listens on its port; the companion of before 0.5 holding it is stopped first, another program tried again later. */
async function listen() {
  for (;;) {
    try {
      return await companion.start();
    } catch (e) {
      const old = await oldCompanion(port);
      if (old) await stopProcess(old);
      else {
        console.warn(`The companion can't listen on its port ${port}: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 10_000));
      }
    }
  }
}

// ---- updates (updates.ts): a newer version from the website, downloaded, and put in while no page uses it

/** The packaged app updates itself (the tests: only when they say from where). */
const updater =
  app.isPackaged && !passing(process.execPath) && (!testing || process.env.PRESENTER_UPDATE_URL)
    ? createUpdater({
        which: "companion",
        version: app.getVersion(),
        log: (m) => console.log(`updates: ${m}`),
        onReady: (update) => {
          available = update;
        },
      })
    : null;
/** A newer version: staged (to restart into), or only to be downloaded by hand. */
let available: ReadyUpdate | null = null;
const watchForUpdates = () => {
  if (!updater) return;
  const look = () => void updater.check();
  setTimeout(look, testing ? 500 : 60_000);
  setInterval(look, 4 * 3_600_000).unref();
  // staged, and nothing connected: it restarts into it by itself (a background app; the operator sees nothing)
  setInterval(
    () => {
      if (!updater.ready || companion.busy()) return;
      updater.installOnQuit(true);
      app.quit();
    },
    testing ? 1000 : 60_000,
  ).unref();
};
/** Looking now, as asked (the tray's Check for Updates…), and what it found, in a dialog. */
let asking = false;
async function checkForUpdates() {
  if (asking) return;
  asking = true;
  try {
    const current = app.getVersion();
    const found: Omit<CheckAnswer, "state" | "current"> & {
      state: CheckAnswer["state"] | "unavailable";
    } = updater
      ? await updater.check()
      : {
          state: "unavailable",
          message: passing(process.execPath)
            ? "This copy runs from its disk image (or macOS moved it aside): move it to Applications, and it updates itself."
            : "This copy doesn't update itself.",
        };
    const using = companion.busy()
      ? " Presenter is using it now: restarting stops a slideshow, or listening, for a moment."
      : "";
    const box = (
      {
        current: { message: `${COMPANION_NAME} ${current} is the newest version.` },
        downloading: {
          message: `${COMPANION_NAME} ${found.version} is out.`,
          detail:
            "It's downloading. Once it's ready, it restarts into it by itself while nothing uses it, or choose Restart to update in this menu.",
        },
        ready: {
          message: `${COMPANION_NAME} ${found.version} is ready.`,
          detail: `It restarts into it by itself while nothing uses it, or now.${using}`,
          buttons: ["Restart Now", "Later"],
        },
        manual: {
          message: `${COMPANION_NAME} ${found.version} is out.`,
          detail:
            "This copy can't update itself (it runs from its disk image, or can't be written to): download it from the website.",
          buttons: ["Download", "Later"],
        },
        error: { type: "warning", message: "Couldn't check for updates", detail: found.message },
        unavailable: {
          type: "warning",
          message: "Couldn't check for updates",
          detail: found.message,
        },
      } satisfies Record<typeof found.state, MessageBoxOptions>
    )[found.state];
    // (no window, no Dock icon: the dialog comes forward only if the app does)
    app.focus({ steal: true });
    const { response } = await dialog.showMessageBox({
      type: "info",
      buttons: ["OK"],
      defaultId: 0,
      cancelId: box.buttons ? 1 : 0,
      ...box,
    });
    if (response !== 0) return;
    if (found.state === "ready" && updater?.ready) {
      updater.installOnQuit(true);
      app.quit();
    } else if (found.state === "manual") void shell.openExternal(new URL("..", UPDATE_URL).href);
  } finally {
    asking = false;
  }
}
// as it quits: the staged update put in its place (started again if it restarts for it)
app.on("will-quit", () => void updater?.swapOnExit({ background: true }));

app.whenReady().then(async () => {
  if (process.platform === "darwin") app.dock?.hide();
  void listen();
  app.on("before-quit", () => void companion.stop());
  app.on("will-quit", () => void companion.listening?.unload());
  watchForUpdates();
  if (testing) return;

  // opened from its disk image (or moved aside by Gatekeeper): into Applications, where it can stay
  if (
    app.isPackaged &&
    process.platform === "darwin" &&
    passing(process.execPath) &&
    !app.isInApplicationsFolder()
  ) {
    const { response } = await dialog.showMessageBox({
      type: "question",
      buttons: ["Move to Applications", "Not now"],
      defaultId: 0,
      message: "Move Presenter Companion to Applications?",
      detail:
        "It starts with the computer from there, ready for the website. From the disk image it runs only till the computer restarts.",
    });
    if (response === 0) app.moveToApplicationsFolder();
  }
  if (app.isPackaged && !passing(process.execPath)) {
    // this copy is the one a login and a link start
    if (!existsSync(loginOff()) && !startsAtLogin()) setStartsAtLogin(true);
    if (process.platform === "darwin")
      void forgetStaleCopies(
        COMPANION_ID,
        join(process.execPath, "..", "..", ".."),
        app.getVersion(),
      );
    else app.setAsDefaultProtocolClient(COMPANION_SCHEME);
  }

  const icon = nativeImage
    .createFromPath(join(import.meta.dirname, "icon.png"))
    .resize({ width: 18, height: 18 });
  const tray = new Tray(icon);
  tray.setToolTip(COMPANION_NAME);
  const menu = () =>
    Menu.buildFromTemplate([
      { label: `${COMPANION_NAME} ${app.getVersion()} is ready for the website`, enabled: false },
      { type: "separator" },
      {
        label: "Start with this computer",
        type: "checkbox",
        checked: startsAtLogin(),
        click: (item: MenuItem) => {
          setStartsAtLogin(item.checked);
          if (item.checked) rmSync(loginOff(), { force: true });
          else writeFileSync(loginOff(), "");
        },
      },
      ...(process.platform === "darwin"
        ? [
            {
              label: "Hide PowerPoint on an unseen screen",
              type: "checkbox" as const,
              checked: !existsSync(hiddenOff()),
              click: (item: MenuItem) => {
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
      {
        label: asking ? "Checking for Updates…" : "Check for Updates…",
        enabled: !asking,
        click: () => void checkForUpdates(),
      },
      ...(updater?.ready
        ? [
            {
              label: `Restart to update to ${updater.ready.version}`,
              click: () => {
                updater.installOnQuit(true);
                app.quit();
              },
            },
          ]
        : available?.manual
          ? [
              {
                label: `${available.version} is out: download it`,
                click: () => void shell.openExternal(new URL("..", UPDATE_URL).href),
              },
            ]
          : []),
      { type: "separator" },
      { label: `Quit ${COMPANION_NAME}`, click: () => app.quit() },
    ]);
  tray.on("click", () => tray.popUpContextMenu(menu()));
  tray.on("right-click", () => tray.popUpContextMenu(menu()));
});

// it has no windows (but a dialog's): it keeps running
app.on("window-all-closed", () => {});
