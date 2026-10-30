// Pictures of PowerPoint's slideshow window, for the companion (companion.js):
// found by its title, watched in a hidden window (capture.html), and sent as
// JPEGs, 1920×1080, as often as it draws (at most 30 a second). Its title bar
// is left out: the window is sized to a 16:9 slide below it (powerpoint.js).
// A Mac asks the user once to let the app record the screen.
import { BrowserWindow, desktopCapturer, ipcMain, session } from "electron";
import { fileURLToPath } from "node:url";

const page = fileURLToPath(new URL("./capture.html", import.meta.url));
const preload = fileURLToPath(new URL("./capture-preload.cjs", import.meta.url));

export function createCapture() {
  return {
    /** Watches the window titled `title`, a JPEG to `onFrame` each time it changes; resolves with how to stop. */
    async watch(title, onFrame) {
      let source;
      // it appears a moment after the slideshow starts
      for (let tries = 0; !source && tries < 50; tries++) {
        source = (await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: 0, height: 0 } })).find((s) => s.name === title);
        if (!source) await new Promise((r) => setTimeout(r, 100));
      }
      if (!source) throw new Error("PowerPoint's slideshow window can't be seen (is the app allowed to record the screen?)");
      // asked for by getDisplayMedia, the one route that can leave the pointer out (a session of its own: the app's pages never meet it)
      const partition = `capture-${Date.now()}`;
      session.fromPartition(partition).setDisplayMediaRequestHandler((_request, callback) => callback({ video: source }));
      const win = new BrowserWindow({ show: false, webPreferences: { preload, backgroundThrottling: false, partition } });
      const listener = (event, jpeg) => event.sender === win.webContents && onFrame(Buffer.from(jpeg));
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
