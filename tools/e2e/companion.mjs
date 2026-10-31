// End-to-end test of Presenter Companion (apps/companion) as an app: in the
// tests' mode (PRESENTER_TEST=1: no menu bar icon, no login item, nothing of
// the system's touched), on a port and with a profile of its own.
//
//   node tools/e2e/companion.mjs                                                   the app from the repository
//   E2E_COMPANION_APP="release/…/Presenter Companion.app" node tools/e2e/companion.mjs   a packaged one
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { _electron } from "playwright-core";
import { expect, expectEqual, root, run, unregisterBuilds } from "./lib.mjs";

const PORT = 47393;
const profile = mkdtempSync(`${tmpdir()}/presenter-companion-e2e-`);
const env = { ...process.env, PRESENTER_TEST: "1", PRESENTER_COMPANION_PORT: String(PORT), PRESENTER_COMPANION_USER_DATA: profile };
delete env.ELECTRON_RUN_AS_NODE; // set in shells started from VS Code; it turns Electron into plain Node
const packaged = process.env.E2E_COMPANION_APP;
const executable = packaged ? `${packaged}/Contents/MacOS/Presenter Companion` : (await import("electron")).default;
const args = packaged ? [] : [`${root}apps/companion`];
const status = (origin = "app://presenter") => fetch(`http://127.0.0.1:${PORT}/status`, { headers: { Origin: origin } });
/** Its status, or null when nothing answers. */
async function answer() {
  try {
    return await (await status()).json();
  } catch {
    return null;
  }
}
let app;
/** Waits (up to 10 s) till `test` holds. */
async function until(test, what) {
  for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) if (await test()) return;
  throw new Error(`timed out waiting for ${what}`);
}

const ok = await run(packaged ? "packaged companion e2e" : "companion e2e", [
  [
    'the companion of before 0.5 (the desktop app, "Presenter") holding its port: stopped, and the port taken',
    async () => {
      // a stand-in for it: answers as it did, and holds the port
      const old = spawn(process.execPath, ["-e", `require("node:http").createServer((q, s) => s.end(JSON.stringify({ app: "Presenter", version: "0.4.1" }))).listen(${PORT}, "127.0.0.1")`], {
        stdio: "ignore",
      });
      await until(async () => (await answer()) !== null, "the stand-in listening");
      const exited = new Promise((r) => old.on("exit", r));
      app = await _electron.launch({ executablePath: executable, args, env });
      await Promise.race([exited, new Promise((_, no) => setTimeout(() => no(new Error("the old companion is still running")), 20_000))]);
      await until(async () => (await answer())?.app === "Presenter Companion", "the companion answering on its port");
    },
  ],

  [
    "runs without a window, answering as itself, in a process of its own",
    async () => {
      const answer = await (await status()).json();
      expectEqual([answer.app, answer.version > "", typeof answer.pid], ["Presenter Companion", true, "number"], "its status");
      expect(answer.pid !== process.pid, "its own process");
      expectEqual(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0, "no window");
    },
  ],

  [
    "answers this app's pages, and no other site's, nor a page that doesn't say",
    async () => {
      expectEqual((await status("https://example.com")).status, 403, "another site's page");
      expectEqual((await fetch(`http://127.0.0.1:${PORT}/status`)).status, 403, "no page at all");
    },
  ],

  [
    "one at a time: a second copy started (a link, a login) leaves it to the first",
    async () => {
      const second = spawn(executable, args, { env, stdio: "ignore" });
      const code = await Promise.race([new Promise((r) => second.on("exit", r)), new Promise((r) => setTimeout(() => r("still running"), 15_000))]);
      if (code === "still running") second.kill();
      expectEqual(code, 0, "the second copy's exit");
      expectEqual((await (await status()).json()).app, "Presenter Companion", "the first still answers");
    },
  ],
]);

await app?.close();
rmSync(profile, { recursive: true, force: true });
if (packaged) unregisterBuilds();
process.exit(ok ? 0 : 1);
