// The apps' updates on Windows (packages/electron-common/src/updates.ts), in the VM, as run.sh runs it (Electron as Node), with
// the unpacked companion and desktop app as its arguments: each copied as an install, and a website of the test's
// own (.cache/win/update-site, update-site.mjs: version 99.0.0) served here. The companion takes it by itself once
// nothing uses it; the desktop app offers "Restart to update", and comes back as the new one.
import { execFileSync, spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const R = fileURLToPath(new URL("../../../", import.meta.url));
const { _electron } = await import(
  new URL("../../../node_modules/playwright-core/index.mjs", import.meta.url)
);
const asarModule = await import(
  new URL("../../../node_modules/@electron/asar/lib/asar.js", import.meta.url)
);
const asar = asarModule.extractFile ? asarModule : asarModule.default;
const [companionExe, desktopExe] = process.argv.slice(2);
const NEW = "99.0.0";
const PORT = 47396;
const t0 = Date.now();
const t = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const fail = (m) => {
  console.log(t(), "FAIL", m);
  process.exitCode = 1;
};
const site = join(R, ".cache/win/update-site");
const out = join(R, ".cache/win/out");

// the installs: copies of the unpacked apps, in a folder of the test's own
const home = mkdtempSync(join(tmpdir(), "pc-update-"));
const install = (exe) => {
  const to = join(home, basename(dirname(exe)));
  cpSync(dirname(exe), to, { recursive: true });
  return join(to, basename(exe));
};
const companion = install(companionExe);
const desktop = install(desktopExe);
const versionOf = (exe) =>
  JSON.parse(asar.extractFile(join(dirname(exe), "resources/app.asar"), "package.json").toString())
    .version;
const before = versionOf(companion);
writeFileSync(join(dirname(companion), "version.txt"), before);

// the test's website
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
const env = {
  ...process.env,
  PRESENTER_TEST: "1",
  PRESENTER_UPDATE_URL: `http://127.0.0.1:${server.address().port}/`,
  PRESENTER_COMPANION_PORT: String(PORT),
  PRESENTER_COMPANION_USER_DATA: mkdtempSync(join(tmpdir(), "pc-")),
  PRESENTER_COMPANION_NO_OFFICE: "1",
};
delete env.ELECTRON_RUN_AS_NODE;
const status = async () => {
  try {
    return await (
      await fetch(`http://127.0.0.1:${PORT}/status`, {
        headers: { Origin: "app://presenter" },
        signal: AbortSignal.timeout(2000),
      })
    ).json();
  } catch {
    return null;
  }
};
const until = async (test, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 500)))
    if (await test()) return true;
  return false;
};
/** The processes running a program, by its path. */
const running = (exe) =>
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      `Get-Process | ? { $_.Path -eq '${exe.replaceAll("'", "''")}' } | % Id`,
    ],
    { encoding: "utf8" },
  )
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);
const leftovers = () =>
  readdirSync(home).filter(
    (f) => f.includes("-update") || f.includes(".old-") || f.endsWith(".updating"),
  );

try {
  // the companion: nothing uses it, so it takes the update by itself and starts again as it
  const log = openSync(join(out, "update-companion.log"), "w");
  spawn(companion, [], { env, stdio: ["ignore", log, log], detached: true }).unref();
  if (!(await until(async () => (await status())?.version === before, 30_000)))
    fail(`the installed companion (${before}) doesn't answer`);
  else console.log(t(), "the companion", before, "up");
  if (!(await until(async () => (await status())?.version === NEW, 180_000)))
    fail("the companion didn't come back as 99.0.0");
  else {
    console.log(t(), "the companion came back as", NEW);
    const v = readFileSync(join(dirname(companion), "version.txt"), "utf8").trim();
    if (v !== NEW) fail(`its version.txt says ${v}`);
    if (versionOf(companion) !== NEW) fail("the app in its place isn't the new one");
    // (the old one goes once its helpers have let go of its files)
    if (!(await until(() => !leftovers().length, 20_000))) fail(`left beside it: ${leftovers()}`);
    process.kill((await status()).pid);
  }

  // the desktop app: Restart to update; it comes back as the new one, where it was
  const app = await _electron.launch({
    executablePath: desktop,
    args: [],
    env: {
      ...env,
      PRESENTER_USER_DATA: mkdtempSync(join(tmpdir(), "p-")),
      PRESENTER_COMPANION_HOME: home,
      PRESENTER_REMOTE_PORT: "0",
    },
    timeout: 120_000,
  });
  const page = await app.firstWindow();
  const button = page.getByRole("button", { name: "Restart to update" });
  await button.waitFor({ timeout: 180_000 });
  console.log(t(), "the desktop app offers:", await button.getAttribute("title"));
  const gone = new Promise((r) => app.process().once("exit", r));
  await button.click();
  await gone;
  if (!(await until(async () => versionOf(desktop) === NEW, 60_000)))
    fail("the desktop app in its place isn't the new one");
  else if (!(await until(async () => running(desktop).length > 0, 60_000)))
    fail("the new desktop app didn't start");
  else console.log(t(), "the desktop app came back as", NEW);
  if (!(await until(() => !leftovers().length, 20_000))) fail(`left beside them: ${leftovers()}`);
  if (!asked.includes("/latest.json")) fail(`asked of the website: ${asked}`);
} catch (e) {
  fail(e.message.split("\n")[0]);
}
// everything the test started stopped, its folders gone
for (const exe of [companion, desktop])
  for (const pid of running(exe))
    try {
      process.kill(pid);
    } catch {}
const s = await status();
if (s?.pid)
  try {
    process.kill(s.pid);
  } catch {}
server.close();
await new Promise((r) => setTimeout(r, 3000));
try {
  rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
} catch {}
if (!process.exitCode) console.log(t(), "PASS");
process.exit(process.exitCode ?? 0);
