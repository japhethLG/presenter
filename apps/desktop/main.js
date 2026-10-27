// The desktop shell: the web build in a window, plus what a browser can't do
// well: putting the output window full screen on the second display.
import { app, BrowserWindow, ipcMain, net, protocol, screen } from "electron";
import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRemote } from "./remote.js";

// The web build: next to this file in the packaged app (tools/package-desktop.mjs),
// in apps/web/dist when run from the repository.
const packaged = fileURLToPath(new URL("./web/", import.meta.url));
const web = existsSync(packaged) ? packaged : fileURLToPath(new URL("../web/dist/", import.meta.url));

// PRESENTER_TEST=1 (the e2e tests): windows stay hidden and sound is muted.
const testing = process.env.PRESENTER_TEST === "1";
if (testing) app.commandLine.appendSwitch("mute-audio");
// A separate profile (the tests use a throwaway one, so they never touch real data).
if (process.env.PRESENTER_USER_DATA) app.setPath("userData", process.env.PRESENTER_USER_DATA);

// Serve the build from app://presenter/ rather than file://, so both windows
// share one real origin (IndexedDB and BroadcastChannel are per origin).
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

/** The output goes on the first display that isn't the operator's; the stage display on the next one. */
function windowBounds(which) {
  const primary = screen.getPrimaryDisplay();
  const externals = screen.getAllDisplays().filter((d) => d.id !== primary.id);
  const display = which === "output" ? externals[0] : externals[1];
  return display
    ? { bounds: display.bounds, fullscreen: true }
    : { bounds: { ...primary.workArea, width: 960, height: 540 }, fullscreen: false };
}

app.whenReady().then(() => {
  protocol.handle("app", (request) => {
    const path = normalize(decodeURIComponent(new URL(request.url).pathname)).replace(/^([/\\])+/, "");
    if (path.startsWith("..")) return new Response("not found", { status: 404 });
    return net.fetch(pathToFileURL(join(web, path || "index.html")).toString());
  });

  const main = new BrowserWindow({
    width: 1600,
    height: 1000,
    title: "Presenter",
    backgroundColor: "#1d1f23",
    show: !testing,
    webPreferences: { preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)) },
  });

  // The phone remote (remote.js): off until the operator turns it on. Its
  // commands go to the operator window, which owns the schedule and live state.
  const remote = createRemote({ onCommand: (command) => main.webContents.send("remote:command", command) });
  const remotePort = Number(process.env.PRESENTER_REMOTE_PORT ?? 7700);
  ipcMain.handle("remote:start", () => remote.start(remotePort, process.env.PRESENTER_REMOTE_HOST));
  ipcMain.handle("remote:stop", () => remote.stop());
  ipcMain.handle("remote:status", () => remote.status());
  ipcMain.on("remote:publish", (_event, state) => remote.publish(state));
  app.on("before-quit", () => void remote.stop());
  main.webContents.setWindowOpenHandler(({ url }) => {
    const which = url.includes("output.html") ? "output" : url.includes("stage.html") ? "stage" : null;
    if (!which) return { action: "deny" };
    const { bounds, fullscreen } = windowBounds(which);
    return {
      action: "allow",
      overrideBrowserWindowOptions: { ...bounds, fullscreen: fullscreen && !testing, show: !testing, backgroundColor: "#000000", autoHideMenuBar: true, title: which === "output" ? "Output" : "Stage display" },
    };
  });
  void main.loadURL("app://presenter/index.html");
});

app.on("window-all-closed", () => app.quit());
