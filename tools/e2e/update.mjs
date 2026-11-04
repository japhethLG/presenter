// End-to-end test of the apps' updates (apps/companion/updates.js), on a Mac,
// with the packaged apps: each copied into a folder of the test's own (an
// install), a "newer" one made of it (version 99.0.0, signed again, in a disk
// image), and a website of the test's own saying so (latest.json, with its
// SHA-256 and size). The companion takes it by itself once nothing uses it;
// the desktop app offers "Restart to update", and comes back as the new one.
//
//   E2E_COMPANION_APP="release/apps.noindex/Presenter Companion-darwin-arm64/Presenter Companion.app" \
//   E2E_APP="release/apps.noindex/Presenter-darwin-arm64/Presenter.app" node tools/e2e/update.mjs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { _electron } from "playwright-core";
import { expect, expectEqual, out, run } from "./lib.mjs";

const companionApp = process.env.E2E_COMPANION_APP;
const desktopApp = process.env.E2E_APP;
if (process.platform !== "darwin" || !companionApp || !desktopApp) {
  console.log(
    "update e2e: a Mac and the packaged apps (E2E_COMPANION_APP, E2E_APP) are needed; skipped",
  );
  process.exit(0);
}
const NEW = "99.0.0";
const COMPANION_PORT = 47398;
const lsregister =
  "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister";
const home = mkdtempSync(`${tmpdir()}/presenter-update-e2e-`);
const site = join(home, "site");
mkdirSync(site);
const plistVersion = (app) =>
  execFileSync(
    "plutil",
    ["-extract", "CFBundleShortVersionString", "raw", join(app, "Contents/Info.plist")],
    { encoding: "utf8" },
  ).trim();
/** What the build signed with (tools/package-desktop.mjs): the same again for the newer copy. */
const signedBy = execFileSync("sh", ["-c", `codesign -dvv "${companionApp}" 2>&1`], {
  encoding: "utf8",
});
const identity = /Authority=Presenter Developer/.test(signedBy)
  ? (/\b([0-9A-F]{40}) "Presenter Developer"/.exec(
      execFileSync("security", ["find-identity", "-p", "codesigning"], { encoding: "utf8" }),
    )?.[1] ?? "-")
  : "-";

/** An app's archive (app.asar) with `version` in its package.json. */
async function withVersion(asarFile, version) {
  const asar = await import("@electron/asar");
  const dir = mkdtempSync(`${tmpdir()}/presenter-update-asar-`);
  asar.extractAll(asarFile, dir);
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ ...pkg, version }, null, 2));
  rmSync(asarFile);
  await asar.createPackage(dir, asarFile);
  rmSync(dir, { recursive: true, force: true });
}

/** An install of `app` (copied), and its newer self (99.0.0) as a disk image on the test's website. */
async function prepare(app, dmgName) {
  const name = basename(app);
  const installed = join(home, "Applications", name);
  mkdirSync(join(home, "Applications"), { recursive: true });
  execFileSync("ditto", [app, installed]);
  const folder = join(home, `newer-${dmgName}`);
  mkdirSync(folder);
  const newer = join(folder, name);
  execFileSync("ditto", [app, newer]);
  for (const key of ["CFBundleShortVersionString", "CFBundleVersion"])
    execFileSync("plutil", ["-replace", key, "-string", NEW, join(newer, "Contents/Info.plist")]);
  // its version as the app itself says it (app.getVersion: its package.json, in its archive)
  await withVersion(join(newer, "Contents/Resources/app.asar"), NEW);
  execFileSync("codesign", ["--force", "--deep", "--sign", identity, newer]);
  execFileSync("hdiutil", [
    "create",
    "-quiet",
    "-volname",
    name.replace(/\.app$/, ""),
    "-srcfolder",
    folder,
    "-ov",
    "-format",
    "UDZO",
    join(site, dmgName),
  ]);
  rmSync(folder, { recursive: true, force: true });
  return installed;
}
const companion = await prepare(companionApp, "PresenterCompanion-99.0.0-arm64.dmg");
const desktop = await prepare(desktopApp, "Presenter-99.0.0-arm64.dmg");
const about = (f) => ({
  sha256: createHash("sha256")
    .update(readFileSync(join(site, f)))
    .digest("hex"),
  size: statSync(join(site, f)).size,
});
const files = readdirSync(site);
writeFileSync(
  join(site, "latest.json"),
  JSON.stringify({
    version: NEW,
    mac: "PresenterCompanion-99.0.0-arm64.dmg",
    macIntel: "PresenterCompanion-99.0.0-arm64.dmg",
    windows: "none.zip",
    desktop: {
      mac: "Presenter-99.0.0-arm64.dmg",
      macIntel: "Presenter-99.0.0-arm64.dmg",
      windows: "none.zip",
    },
    files: Object.fromEntries(files.map((f) => [f, about(f)])),
  }),
);
// the test's website: its files, and what was asked of it
const asked = [];
const server = createServer((req, res) => {
  asked.push(req.url);
  const file = join(
    site,
    decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, ""),
  );
  if (!file.startsWith(site) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "Content-Type": "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const updateUrl = `http://127.0.0.1:${server.address().port}/`;

const env = {
  ...process.env,
  PRESENTER_TEST: "1",
  PRESENTER_UPDATE_URL: updateUrl,
  PRESENTER_COMPANION_PORT: String(COMPANION_PORT),
  PRESENTER_COMPANION_USER_DATA: mkdtempSync(`${tmpdir()}/presenter-update-companion-`),
  PRESENTER_COMPANION_NO_OFFICE: "1",
};
delete env.ELECTRON_RUN_AS_NODE;
const status = async () => {
  try {
    return await (
      await fetch(`http://127.0.0.1:${COMPANION_PORT}/status`, {
        headers: { Origin: "app://presenter" },
        signal: AbortSignal.timeout(2000),
      })
    ).json();
  } catch {
    return null;
  }
};
const until = async (test, ms, what) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500)))
    if (await test()) return;
  throw new Error(`not within ${ms / 1000} s: ${what}`);
};
const running = (app) =>
  execFileSync("sh", ["-c", `pgrep -f "${app}/Contents/MacOS/" || true`], {
    encoding: "utf8",
  }).trim();

const ok = await run("update e2e", [
  [
    "the companion, nothing using it: finds 99.0.0 on the website, checks it, puts it in its own place and starts again as it",
    async () => {
      const before = plistVersion(companion);
      const { spawn } = await import("node:child_process");
      // what it says (its updates' steps), in out/update-companion.log
      const { openSync } = await import("node:fs");
      const log = openSync(`${out}/update-companion.log`, "w");
      spawn(join(companion, "Contents/MacOS/Presenter Companion"), [], {
        env,
        stdio: ["ignore", log, log],
        detached: true,
      }).unref();
      await until(
        async () => (await status())?.version === before,
        20_000,
        "the installed one answers",
      );
      await until(
        async () => (await status())?.version === NEW,
        120_000,
        "the new one answers, started again in its place",
      );
      expectEqual(plistVersion(companion), NEW, "the app in its place is the new one");
      expect(
        asked.includes("/latest.json") && asked.includes("/PresenterCompanion-99.0.0-arm64.dmg"),
        `asked of the website: ${asked}`,
      );
      expectEqual(
        readdirSync(join(home, "Applications")).filter(
          (f) => f.includes("update") || f.includes(".old-"),
        ),
        [],
        "nothing left beside it",
      );
      const s = await status();
      process.kill(s.pid);
    },
  ],
  [
    "the desktop app: Restart to update (Settings, Updates: a check as asked says it's ready), then it comes back as 99.0.0, where it was",
    async () => {
      const desktopEnv = {
        ...env,
        PRESENTER_USER_DATA: mkdtempSync(`${tmpdir()}/presenter-update-desktop-`),
        PRESENTER_COMPANION_HOME: join(home, "Applications"),
        PRESENTER_REMOTE_PORT: "0",
      };
      const app = await _electron.launch({
        executablePath: join(desktop, "Contents/MacOS/Presenter"),
        args: [],
        env: desktopEnv,
        timeout: 60_000,
      });
      const page = await app.firstWindow();
      const button = page.getByRole("button", { name: "Restart to update" });
      await button.waitFor({ timeout: 120_000 });
      expectEqual(
        await button.getAttribute("title"),
        `Presenter ${NEW} is ready. Restart to use it; quitting puts it in too.`,
        "it says which",
      );
      // asked in Settings: ready, and restarted from there
      await page.getByRole("button", { name: "Settings" }).click();
      const dialog = page.getByRole("dialog", { name: "Settings" });
      await dialog.getByRole("button", { name: "Updates", exact: true }).click();
      await dialog.getByRole("button", { name: "Check for updates" }).click();
      await dialog
        .getByTestId("update-status")
        .getByText(`Presenter ${NEW} is ready. Restart to use it; quitting puts it in too.`)
        .waitFor({ timeout: 30_000 });
      const closed = new Promise((r) => app.process().once("exit", r));
      await dialog.getByRole("button", { name: "Restart to update" }).click();
      await closed;
      await until(async () => plistVersion(desktop) === NEW, 30_000, "the new one in its place");
      await until(async () => running(desktop) !== "", 30_000, "started again");
      for (const pid of running(desktop).split("\n")) if (pid) process.kill(Number(pid));
    },
  ],
]);

// the test's copies stopped, let go by the Mac (started by open, they were registered), and gone
for (const app of [companion, desktop]) {
  for (const pid of running(app).split("\n"))
    if (pid)
      try {
        process.kill(Number(pid));
      } catch {}
  try {
    execFileSync(lsregister, ["-u", app], { stdio: "ignore" });
  } catch {}
}
const s = await status();
if (s?.pid)
  try {
    process.kill(s.pid);
  } catch {}
server.close();
await new Promise((r) => setTimeout(r, 1500));
rmSync(home, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
