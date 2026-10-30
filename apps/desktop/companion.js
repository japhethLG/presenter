// The companion: what the web version asks of this computer through the desktop
// app, which keeps running for it in the background (main.js --companion). A
// web page can't reach PowerPoint or Word; this can.
//
// It listens on 127.0.0.1 only, and answers only the app's own pages: the
// website, the desktop app (app://presenter), and those named in
// PRESENTER_COMPANION_ORIGINS (the tests). Anything else on this computer that
// a browser shows gets nothing: a page's Origin is the browser's to set. Chrome
// asks the user once before a website may reach it ("local network access").
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { createServer } from "node:http";

/** Where the web version looks for it (apps/web/src/companion.ts). */
export const COMPANION_PORT = 47320;
const SITE = "https://bigclawdprojects.crabdance.com";

/** Whether an Office app is installed: on a Mac, in Applications; on Windows, registered. */
async function installed(app) {
  if (process.platform === "darwin") return existsSync(`/Applications/Microsoft ${app}.app`);
  if (process.platform !== "win32") return false;
  return new Promise((resolve) => execFile("reg", ["query", `HKCR\\${app}.Application\\CurVer`], { windowsHide: true }, (error) => resolve(!error)));
}

export function createCompanion({ version, port = COMPANION_PORT, origins = [] }) {
  const allowed = new Set([SITE, "app://presenter", ...origins]);
  let server = null;

  /** What it can do here: the Office apps found. */
  async function status() {
    const [powerpoint, word] = await Promise.all([installed("PowerPoint"), installed("Word")]);
    return { app: "Presenter", version, platform: process.platform, arch: process.arch, office: { powerpoint, word } };
  }

  async function handle(req, res) {
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) {
      res.writeHead(403, { "Content-Type": "text/plain" });
      return res.end("not for this page");
    }
    const headers = { "Access-Control-Allow-Origin": origin, Vary: "Origin", "Content-Type": "application/json" };
    if (req.method === "OPTIONS") {
      // Chrome's preflight for a public site reaching this computer
      res.writeHead(204, { ...headers, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Private-Network": "true" });
      return res.end();
    }
    if (req.method === "GET" && req.url === "/status") {
      res.writeHead(200, headers);
      return res.end(JSON.stringify(await status()));
    }
    res.writeHead(404, headers);
    res.end(JSON.stringify({ error: "no such request" }));
  }

  return {
    /** Listens, once; resolves with the port (another program on it: rejects). */
    start: () =>
      new Promise((resolve, reject) => {
        if (server) return resolve(server.address().port);
        const s = createServer((req, res) => void handle(req, res).catch((e) => (res.writeHead(500), res.end(String(e)))));
        s.once("error", reject);
        s.listen(port, "127.0.0.1", () => {
          server = s;
          resolve(s.address().port);
        });
      }),
    stop: () => new Promise((resolve) => (server ? server.close(() => resolve()) : resolve(), (server = null))),
    port: () => server?.address().port,
  };
}
