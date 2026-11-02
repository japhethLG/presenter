// End-to-end test of the Electron app: hidden windows, muted (PRESENTER_TEST=1),
// in a throwaway profile.
//
//   npm run build && node tools/e2e/desktop.mjs                    the app from the repository
//   E2E_APP=release/…/Presenter.app node tools/e2e/desktop.mjs     a packaged app (npm run release)
//
// A packaged app installs the companion it carries, into a folder of the
// test's own (PRESENTER_COMPANION_HOME, over an older copy put there first),
// and starts it with the test's settings: no login item, no menu bar icon, and
// the system's record of it let go afterwards.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron, chromium } from "playwright-core";
import { expect, expectEqual, out, outputState, ref, root, run, startApi, TEST_PASSWORD, unregisterBuilds, watchErrors } from "./lib.mjs";
import { docx, pdf } from "../../packages/core/test/documentSamples.ts";

const profile = mkdtempSync(`${tmpdir()}/presenter-e2e-`);
// the remote on a port the system picks, so a test never clashes with a running app
// LibreOffice from this repository's .cache (tools/office-files.mjs), not downloaded from the website
// the companion on a port of its own, so a test never meets one this computer runs
const COMPANION_PORT = 47397;
const env = {
  ...process.env,
  PRESENTER_TEST: "1",
  PRESENTER_USER_DATA: profile,
  PRESENTER_REMOTE_PORT: "0",
  PRESENTER_REMOTE_HOST: "127.0.0.1",
  PRESENTER_OFFICE_DIR: `${root}.cache/office`,
  PRESENTER_LISTEN_DIR: `${root}.cache/listen`,
  PRESENTER_COMPANION_PORT: String(COMPANION_PORT),
};
// a test's companion left running on that port (a run stopped before its end): stopped, as the tests expect none there
const left = await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, { headers: { Origin: "app://presenter" }, signal: AbortSignal.timeout(1500) }).then(
  (r) => r.json(),
  () => null,
);
if (left?.pid) {
  try {
    process.kill(left.pid);
  } catch {}
  for (
    let i = 0;
    i < 25 &&
    (await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, { headers: { Origin: "app://presenter" } }).then(
      () => true,
      () => false,
    ));
    i++
  )
    await new Promise((r) => setTimeout(r, 200));
}
const packagedApp = process.env.E2E_APP;
/** Where a packaged app installs the companion, and the companion's own profile. */
const companionHome = mkdtempSync(`${tmpdir()}/presenter-companion-home-`);
const installedCompanion = `${companionHome}/Presenter Companion.app`;
if (packagedApp) {
  // (the companion it installs leaves this Mac's PowerPoint and Word alone: a test never drives them)
  Object.assign(env, { PRESENTER_COMPANION_HOME: companionHome, PRESENTER_COMPANION_USER_DATA: mkdtempSync(`${tmpdir()}/presenter-companion-`), PRESENTER_COMPANION_NO_OFFICE: "1" });
  // an older companion there already: the app replaces it
  mkdirSync(`${installedCompanion}/Contents`, { recursive: true });
  writeFileSync(`${installedCompanion}/Contents/Info.plist`, "<plist><dict><key>CFBundleShortVersionString</key><string>0.4.0</string></dict></plist>");
}
const launch = packagedApp ? { executablePath: `${packagedApp}/Contents/MacOS/Presenter`, args: [], env } : { args: [`${root}apps/desktop`], env };
delete env.ELECTRON_RUN_AS_NODE; // set in shells started from VS Code; it turns Electron into plain Node
const errors = [];
let app, main, output;

const ok = await run(packagedApp ? "packaged app e2e" : "desktop e2e", [
  [
    "starts and serves the app from app://",
    async () => {
      app = await _electron.launch(launch);
      main = await app.firstWindow();
      watchErrors(main, errors);
      await main.getByTestId("topbar").waitFor();
      expectEqual(main.url(), "app://presenter/index.html", "main window URL");
    },
  ],

  [
    "imports, then shows a song in the output window",
    async () => {
      // A fresh profile for each run: clear what a previous run stored.
      await main.evaluate(async () => {
        localStorage.clear();
        await new Promise((r) => {
          const q = indexedDB.deleteDatabase("presenter");
          q.onsuccess = q.onerror = q.onblocked = r;
        });
      });
      await main.reload();
      await main.setInputFiles('input[aria-label="Import files"]', [ref.pkg, ref.bibles[0]]);
      await main.getByText("KJV.ewb:").waitFor({ timeout: 90_000 });
      await main.getByPlaceholder("Search titles and lyrics").fill("amazing grace");
      await main.getByTestId("song-row").first().dblclick();

      [output] = await Promise.all([app.waitForEvent("window"), main.getByRole("button", { name: "Open output" }).click()]);
      watchErrors(output, errors);
      await output.waitForLoadState();
      expectEqual(output.url(), "app://presenter/output.html", "output window URL");
      // the Output button's light stays on while the window is open (window.open gave a real window)
      await main.waitForTimeout(1500);
      expect((await main.getByRole("button", { name: "Close output" }).getAttribute("data-open")) !== null, "the Output light is on, and the button closes it");
      await main.getByRole("button", { name: "Go live", exact: true }).click();
      await output.getByText("Amazing grace how sweet the sound").waitFor();
      await main.locator("body").press("ArrowRight");
      await output.getByText("T'was grace that taught").waitFor();
      expectEqual((await outputState(output)).textOnTop, true, "the text is visible, not covered by the background");
      await output.screenshot({ path: `${out}/desktop-output.png` });
    },
  ],

  [
    "Presenter Companion: not this app (it has no server of its own); installed and started by it from the packaged app, over an older one; its pages reach it, no other site",
    async () => {
      await main.getByRole("button", { name: "Settings" }).click();
      const dialog = main.getByRole("dialog", { name: "Settings" });
      await dialog.getByRole("button", { name: "Companion app", exact: true }).click();
      const status = dialog.getByTestId("companion-status");
      let fake = null;
      if (packagedApp) {
        // the one it carries, installed over the older one and started (the test's settings passed on)
        for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, { headers: { Origin: "app://presenter" } }).catch(() => null)); i++) await main.waitForTimeout(200);
        const version = JSON.parse(readFileSync(`${root}apps/desktop/package.json`, "utf8")).version;
        const plist = readFileSync(`${installedCompanion}/Contents/Info.plist`, "utf8");
        expect(plist.includes(`<string>${version}</string>`) && plist.includes("io.github.japhethlg.presenter.companion"), "the companion it carries, installed over the older one");
        expect(!existsSync(`${packagedApp}/Contents/Resources/Presenter Companion.app`), "carried as an archive, never as an app of its own inside this one");
        // Settings looked before it was up
        await dialog.getByRole("button", { name: "Check again" }).click();
      } else {
        // from the repository it installs none: Not running, then a companion (a stand-in) found
        await status.getByText("Not running: start it", { exact: false }).waitFor();
        const { createCompanion } = await import("../../apps/companion/companion.js");
        fake = createCompanion({ version: "9.9.9", port: COMPANION_PORT });
        await fake.start();
        await dialog.getByRole("button", { name: "Check again" }).click();
      }
      try {
        await status.getByText(`Running: Presenter Companion ${packagedApp ? JSON.parse(readFileSync(`${root}apps/desktop/package.json`, "utf8")).version : "9.9.9"}.`, { exact: false }).waitFor();
        const answer = await (await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, { headers: { Origin: "app://presenter" } })).json();
        expectEqual([answer.app, typeof answer.office.powerpoint], ["Presenter Companion", "boolean"], "its status, with the Office apps it found");
        const pid = await app.evaluate(() => process.pid);
        expect(answer.pid !== pid, "a process of its own, not this app's");
        expectEqual((await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, { headers: { Origin: "https://example.com" } })).status, 403, "another site's page gets nothing");
        await main.screenshot({ path: `${out}/desktop-companion.png` });
      } finally {
        await fake?.stop();
      }
      await main.keyboard.press("Escape");
    },
  ],

  [
    "places the output window",
    async () => {
      const info = await app.evaluate(({ BrowserWindow, screen }) => ({
        displays: screen.getAllDisplays().length,
        output: BrowserWindow.getAllWindows()
          .find((w) => w.getTitle() === "Output")
          ?.getBounds(),
      }));
      expect(info.output, "an Output window exists");
      // With one display it is a 960×540 window; with two it covers the second (full screen outside tests).
      if (info.displays === 1) expectEqual([info.output.width, info.output.height], [960, 540], "output size on one display");
      console.log(`      ${info.displays} display(s); output at ${JSON.stringify(info.output)}`);
    },
  ],

  [
    "Settings: the screens for the output and the stage display",
    async () => {
      await main.getByRole("button", { name: "Settings" }).click();
      await main.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Screens", exact: true }).click();
      const output = main.getByLabel("Output (the audience screen)");
      await output.waitFor();
      // the real ones: never the unseen screen PowerPoint plays on (core/screens.ts SLIDESHOW_SCREEN)
      const displays = await app.evaluate(({ screen }) => screen.getAllDisplays().filter((d) => d.label !== "Presenter Slideshow").length);
      // automatic, each display, a window
      expectEqual(await output.locator("option").count(), displays + 2, "choices for the output");
      await output.selectOption("window");
      await main.getByRole("button", { name: "Close", exact: true }).click();
      expectEqual(await main.evaluate(() => JSON.parse(localStorage.getItem("presenter.device")).outputScreen), "window", "the choice is kept");
      await main.getByRole("button", { name: "Settings" }).click();
      await main.getByLabel("Output (the audience screen)").selectOption("");
      await main.getByRole("button", { name: "Close", exact: true }).click();
    },
  ],

  [
    "Black works through the desktop shell too",
    async () => {
      await main.locator("body").press("b");
      await output.waitForFunction(() => !document.querySelector(".stage .layer, .stage .text-box"));
      await main.locator("body").press("b");
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();
      expect((await outputState(output)).text.startsWith("T'was grace"), "the same slide is back after Black");
    },
  ],

  [
    "the phone remote: on with a PIN, follows the live slide, and drives the output",
    async () => {
      await main.getByRole("button", { name: "Remote" }).click();
      const panel = main.getByRole("dialog", { name: "Phone remote" });
      await panel.getByRole("button", { name: "Turn on" }).click();
      const pin = await panel.getByTestId("remote-pin").innerText();
      expect(/^\d{4}$/.test(pin), `a 4-digit PIN, got ${pin}`);
      const url = new URL(await panel.getByTestId("remote-url").first().innerText());
      const local = `http://127.0.0.1:${url.port}`;

      const wrong = await fetch(`${local}/events?pin=0000${pin === "0000" ? "1" : ""}`);
      expectEqual(wrong.status, 403, "a wrong PIN is refused");

      const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
      try {
        const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await phone.goto(`${local}/?pin=${pin}`);
        await phone.locator("#now", { hasText: "Amazing Grace" }).waitFor();
        expect((await phone.locator("#slides button").count()) > 2, "the live item's slides are listed");
        await phone.screenshot({ path: `${out}/remote-phone.png` });

        await phone.getByRole("button", { name: "Next" }).click();
        await output.getByText("Through many dangers").waitFor();
        await phone.locator("#slide", { hasText: "(3 of" }).waitFor();
        await phone.getByRole("button", { name: "Black" }).click();
        await output.waitForFunction(() => !document.querySelector(".stage .layer, .stage .text-box"));
        await phone.locator('[data-mode="black"].on').waitFor();
        await phone.getByRole("button", { name: "Black" }).click();
        await phone.locator("#slides button").first().click();
        await output.getByText("Amazing grace how sweet the sound").waitFor();
      } finally {
        await browser.close();
      }

      // five wrong PINs in a row shut the device out, the right PIN included
      for (let i = 0; i < 5; i++) await fetch(`${local}/events?pin=0000`);
      const locked = await fetch(`${local}/events?pin=${pin}`);
      expectEqual(locked.status, 429, "locked out after five wrong PINs");

      await panel.getByRole("button", { name: "Turn off" }).click();
      await panel.getByRole("button", { name: "Turn on" }).waitFor();
      const off = await fetch(`${local}/`).then(
        () => "answered",
        () => "refused",
      );
      expectEqual(off, "refused", "the server is off when the remote is turned off");
    },
  ],

  [
    "a PDF imported page by page (pdf.js and its worker from app://)",
    async () => {
      await main.setInputFiles('input[aria-label="Import files"]', { name: "Bulletin.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf([["Welcome"], ["Announcements"]])) });
      const dialog = main.getByRole("dialog", { name: "Import Bulletin.pdf" });
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await main.getByText('Added the presentation "Bulletin": 2 slides').waitFor({ timeout: 30_000 });
    },
  ],

  [
    "a Word file drawn as pages by LibreOffice, in its own isolated frame of app://",
    async () => {
      const name = "Notes.docx";
      await main.setInputFiles('input[aria-label="Import files"]', {
        name,
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: Buffer.from(docx([{ text: "Grace", style: "heading" }, { text: "Saved through faith" }])),
      });
      const dialog = main.getByRole("dialog", { name: `Import ${name}` });
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await main.getByText('Added the presentation "Notes": 1 slide').waitFor({ timeout: 120_000 });
      expectEqual(await main.evaluate(() => crossOriginIsolated), false, "the operator window itself isn't isolated (its video players keep working)");
    },
  ],

  [
    "listening for verses: its frame isolated in app:// (threads), the speech model through the app, loaded in its worker",
    async () => {
      const loaded = await main.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const f = document.createElement("iframe");
            f.hidden = true;
            f.src = "listen.html";
            addEventListener("message", (e) => {
              if (e.source !== f.contentWindow) return;
              if (e.data.type === "listen") f.contentWindow.postMessage({ type: "load", model: "omni-300m", device: "wasm" }, location.origin);
              else if (e.data.type === "loaded") resolve(e.data);
              else if (e.data.type === "failed") reject(new Error(e.data.message));
            });
            document.body.append(f);
          }),
      );
      expect(loaded.threads >= 1, `the model loaded, on ${loaded.threads} threads`);
      const frame = main.frames().find((f) => f.url().endsWith("listen.html"));
      expectEqual(await frame.evaluate(() => crossOriginIsolated), true, "the listening frame is isolated");
    },
  ],

  [
    "listening for verses, natively: the desktop app reads speech with ONNX Runtime for Node, and says what this computer is",
    async () => {
      const system = await main.evaluate(() => window.presenterDesktop.listen.system());
      expect(system.memoryGB > 1 && system.cpus >= 1 && system.platform === process.platform, `this computer: ${JSON.stringify(system)}`);
      if (!system.native) return console.log("      (no native build of ONNX Runtime here: skipped)");
      // a reference said (macOS's say), as the listening frame would pass a piece on
      const dir = mkdtempSync(join(tmpdir(), "presenter-said-"));
      execFileSync("say", ["-o", join(dir, "said.aiff"), "Turn with me to John chapter three verse sixteen."]);
      execFileSync("afconvert", ["-f", "WAVE", "-d", "LEI16@16000", "-c", "1", join(dir, "said.aiff"), join(dir, "said.wav")]);
      const wav = readFileSync(join(dir, "said.wav"));
      const at = wav.indexOf("data") + 8;
      // with the pause around it that the listening frame cuts pieces at
      const pause = Array(8000).fill(0);
      const sound = [...pause, ...Array.from({ length: (wav.length - at) / 2 }, (_, i) => wav.readInt16LE(at + i * 2) / 32768), ...pause];
      const { text, words } = await main.evaluate((s) => window.presenterDesktop.listen.read("omni-300m", Float32Array.from(s)), sound);
      expect(words.length > 3 && words.every((w, i) => w.end > w.start && (i === 0 || w.start >= words[i - 1].end)), `word by word, in order: ${JSON.stringify(words)}`);
      expect(/john/i.test(text) && /sixteen|16/i.test(text), `heard: ${text}`);
      await main.evaluate(() => window.presenterDesktop.listen.unload());
    },
  ],

  [
    "a song's link opens in the system's browser, never as an app window",
    async () => {
      // the system's browser is stood in for: nothing really opens
      await app.evaluate(({ shell }) => {
        globalThis.opened = [];
        shell.openExternal = async (url) => void globalThis.opened.push(url);
      });
      const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
      const before = await windows();
      await main.evaluate(() => {
        window.open("https://example.org/recording", "_blank", "noopener");
        window.open("https://example.org/output.html", "_blank", "noopener");
        window.open("javascript:alert(1)", "_blank");
      });
      await main.waitForTimeout(300);
      expectEqual(await app.evaluate(() => globalThis.opened), ["https://example.org/recording", "https://example.org/output.html"], "handed to the browser");
      expectEqual(await windows(), before, "no new window in the app");
    },
  ],

  [
    "sync: signing in brings this computer's library into the account",
    async () => {
      const port = 4322;
      const stopApi = await startApi(port);
      try {
        const server = `http://127.0.0.1:${port}/`;
        await main.getByRole("button", { name: "Sync: Sync off" }).click();
        const form = main.getByRole("form", { name: "Sign in" });
        await form.getByLabel("Server").fill(server);
        await form.getByLabel("User name").fill("e2e-1");
        await form.getByLabel("Password").fill(TEST_PASSWORD);
        await form.getByRole("button", { name: "Sign in" }).click();
        await main.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 60_000 });
        // what the server now has for the account
        const { token } = await (await fetch(`${server}api/login`, { method: "POST", body: JSON.stringify({ name: "e2e-1", password: TEST_PASSWORD }) })).json();
        const auth = { Authorization: `Bearer ${token}` };
        const docs = [];
        for (let since = 0, more = true; more; ) {
          const page = await (await fetch(`${server}api/changes?since=${since}`, { headers: auth })).json();
          docs.push(...page.docs);
          ({ seq: since, more } = page);
        }
        const count = (store) => docs.filter((d) => d.store === store && d.data).length;
        // media: the demo's 9; the PDF imported above, its 2 pages and its original; the Word file's page and its original
        expectEqual([count("songs"), count("bibles"), count("media")], [223, 1, 14], "songs, Bibles and media on the server");
        const hashes = docs.filter((d) => d.store === "media" || d.store === "bibles").map((d) => d.data.hash);
        const { missing } = await (await fetch(`${server}api/files/missing`, { method: "POST", headers: auth, body: JSON.stringify({ hashes }) })).json();
        expectEqual(missing, [], "files the server lacks");
        // the desktop app keeps its library when it signs out
        await main.getByRole("button", { name: "Sync: Synced" }).click();
        await main.getByRole("button", { name: "Sign out" }).click();
        await main.getByRole("button", { name: "Sync: Sync off" }).waitFor();
        expectEqual((await main.getByTestId("song-row").count()) > 0, true, "songs still here");
      } finally {
        stopApi();
      }
    },
  ],

  ["no page errors", async () => expectEqual(errors, [], "page errors")],
]);

await app?.close();
rmSync(profile, { recursive: true, force: true });
if (packagedApp) {
  // the companion it started stopped, the system's record of the test's copy let go, and its folders gone
  const status = await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, { headers: { Origin: "app://presenter" } }).then(
    (r) => r.json(),
    () => null,
  );
  if (status?.pid) process.kill(status.pid);
  try {
    execFileSync("/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister", ["-u", installedCompanion]);
  } catch {}
  rmSync(env.PRESENTER_COMPANION_USER_DATA, { recursive: true, force: true });
  unregisterBuilds();
}
rmSync(companionHome, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
