// The packaged desktop app on Windows, with real PowerPoint through the companion it installs (test mode: a
// folder, port and profiles of the test's own; nothing of the system's touched): a deck drawn by PowerPoint,
// played on the output a click at a time, a slide chosen in Live. Run inside Windows by
// tools/e2e/windows/run.sh (Electron as Node), with Presenter.exe as its argument.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const R = fileURLToPath(new URL("../../../", import.meta.url)).replace(/\\/g, "/");
const { _electron } = await import(
  new URL("../../../node_modules/playwright-core/index.mjs", import.meta.url)
);
const [exe] = process.argv.slice(2);
const t0 = Date.now();
const t = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
const out = `${R}.cache/win/out/`;
const PORT = 47392;
const home = mkdtempSync(`${tmpdir()}/pc-home-`),
  profile = mkdtempSync(`${tmpdir()}/p-`),
  cprofile = mkdtempSync(`${tmpdir()}/pc-`);
const env = {
  ...process.env,
  PRESENTER_TEST: "1",
  PRESENTER_USER_DATA: profile,
  PRESENTER_REMOTE_PORT: "0",
  PRESENTER_COMPANION_PORT: String(PORT),
  PRESENTER_COMPANION_HOME: home,
  PRESENTER_COMPANION_USER_DATA: cprofile,
  PRESENTER_COMPANION_TRACE: `${out}companion-trace.log`,
  PRESENTER_OFFICE_DIR: `${R}.cache/office`,
};
delete env.ELECTRON_RUN_AS_NODE;
// Chromium's own log too (a packaged Windows app has no console of its own): out/chromium.log
const app = await _electron.launch({
  executablePath: exe,
  args: ["--enable-logging=file", `--log-file=${out}chromium.log`],
  env,
  timeout: 120_000,
});
// what the app says (its main process, its windows), kept (in out/desktop-app.log) for when it fails
let log = "";
const note = (from) => (m) =>
  (log += `${t()} ${from} ${m.type?.() ?? "error"}: ${m.text?.() ?? m.stack ?? m}\n`);
for (const s of [app.process().stdout, app.process().stderr]) s?.on("data", (d) => (log += d));
app.on("console", note("main"));
const watch = (w) => {
  const name = `window ${app.windows().indexOf(w)}`;
  w.on("console", note(name));
  w.on("pageerror", note(name));
  w.on(
    "requestfailed",
    (r) => (log += `${t()} ${name} request failed: ${r.url()} ${r.failure()?.errorText}\n`),
  );
  w.on("crash", () => (log += `${t()} ${name} crashed\n`));
  w.on("close", () => (log += `${t()} ${name} closed\n`));
};
for (const w of app.windows()) watch(w);
app.on("window", watch);
// the companion as the test sees it: its process, each time it changes (started again, gone)
let lastPid;
setInterval(async () => {
  const pid =
    (
      await fetch(`http://127.0.0.1:${PORT}/status`, {
        headers: { Origin: "app://presenter" },
        signal: AbortSignal.timeout(3000),
      }).then(
        (r) => r.json(),
        () => null,
      )
    )?.pid ?? null;
  if (pid !== lastPid) log += `${t()} companion pid ${pid}\n`;
  lastPid = pid;
}, 1000).unref();
const keepLog = () => writeFileSync(`${out}desktop-app.log`, log);
/** Pictures of every window the app has open (out/fail-<tag>-<n>.png), as far as they can be taken. */
const snapAll = async (tag) => {
  const wins = app.windows();
  for (const [i, w] of wins.entries())
    log += `--- window ${i} ${w.url()}\n${await w.evaluate(() => `${[...document.querySelectorAll("[data-slot=slideshow]")].map((e) => `${e.tagName} ${e.className}`).join(", ")}\n${document.body.innerText.slice(0, 1500)}`).catch((e) => e.message)}\n`;
  await Promise.all(
    wins.map((w, i) =>
      w.screenshot({ timeout: 5000 }).then(
        (b) => writeFileSync(`${out}fail-${tag}-${i}.png`, b),
        () => {},
      ),
    ),
  );
  return wins.length;
};
// the app gone during the test: a failure now, not Playwright waiting on it for ever
app.process().on("exit", (code, signal) => {
  if (finished) return;
  console.log(
    t(),
    `FAIL the app quit (code ${code}, signal ${signal}); its output in .cache/win/out/desktop-app.log`,
  );
  keepLog();
  process.exit(1);
});
// a stalled run (Office waiting on a dialog of its own) fails rather than waiting for ever
setTimeout(async () => {
  const n = await snapAll("stalled");
  console.log(
    t(),
    `FAIL stalled; still running after 10 minutes (${n} windows in .cache/win/out/fail-stalled-*.png)`,
  );
  keepLog();
  app.process()?.kill();
  process.exit(1);
}, 600_000).unref();
let finished = false;
let failed = null;
try {
  const page = await app.firstWindow();
  await page.getByTestId("topbar").waitFor({ timeout: 120_000 });
  console.log(t(), "the app is up");
  // the companion it installed, running
  let s = null;
  for (let i = 0; i < 120 && !s?.slideshows; i++) {
    await page.waitForTimeout(1000);
    s = await fetch(`http://127.0.0.1:${PORT}/status`, {
      headers: { Origin: "app://presenter" },
    }).then(
      (r) => r.json(),
      () => null,
    );
  }
  console.log(t(), "companion", JSON.stringify(s));
  await page.setInputFiles('input[aria-label="Import files"]', {
    name: "Animated.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: readFileSync(`${R}.cache/win/fixtures/Animated.pptx`),
  });
  await page
    .getByRole("dialog", { name: "Import Animated.pptx" })
    .getByRole("button", { name: "Add the presentation" })
    .click();
  await page.getByText('PowerPoint drew the slides of "Animated"').waitFor({ timeout: 300_000 });
  console.log(t(), "PowerPoint drew the slides");
  await page.getByRole("tab", { name: "Presentations" }).click();
  await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
  const [output] = await Promise.all([
    app.waitForEvent("window"),
    page.getByRole("button", { name: "Open output" }).click(),
  ]);
  await output
    .locator("canvas[data-slot=slideshow][data-ready]")
    .waitFor({ state: "attached", timeout: 120_000 });
  console.log(t(), "opened ahead in PowerPoint");
  // the operator's and the output's messages about the slideshow, in the log (desktop-app.log)
  await page.evaluate(() => {
    const t0 = performance.now();
    new BroadcastChannel("presenter-output").onmessage = (e) => {
      if (/^show/.test(e.data?.type))
        console.log("bus", Math.round(performance.now() - t0), JSON.stringify(e.data));
    };
  });
  await page.getByRole("button", { name: "Go live", exact: true }).click();
  await page
    .getByRole("region", { name: "Live" })
    .getByRole("img", { name: "Slideshow" })
    .waitFor({ timeout: 60_000 });
  await output.locator("canvas[data-slot=slideshow][data-state=covering]").waitFor();
  await page.waitForTimeout(2000);
  const label = () =>
    page
      .locator(
        "[aria-label=Live] [data-testid=slide-thumb][aria-current=true] [data-testid=slide-label]",
      )
      .innerText();
  // pictures of the output, to look at (a hidden window on Windows may not draw: then none, and no failure)
  const shot = (tag) =>
    output.screenshot({ timeout: 5000 }).then(
      (b) => writeFileSync(`${out}ui-${tag}.png`, b),
      () => {},
    );
  await shot("00");
  // its first slide's three clicks, its second slide's one, the last slide, and nothing past it
  const seen = [];
  for (let i = 1; i <= 7; i++) {
    log += `${t()} press ${i}\n`;
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(2200);
    seen.push(await label());
    await shot(String(i).padStart(2, "0"));
  }
  console.log(t(), "Live after each press:", seen.join(", "));
  const want = ["Slide 1", "Slide 1", "Slide 1", "Slide 2", "Slide 2", "Slide 3", "Slide 3"];
  if (seen.join() !== want.join())
    throw new Error(`Live after each press: ${seen} (expected ${want})`);
  // a slide chosen in Live: gone to in the same show; back from it, the slide before
  await page.locator("[aria-label=Live] [data-testid=slide-thumb]").nth(1).click();
  await page.waitForTimeout(2500);
  const chosen = await label();
  await shot("chosen");
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(2500);
  const back = await label();
  console.log(t(), "chosen in Live:", chosen, "; back from it:", back);
  if (chosen !== "Slide 2" || back !== "Slide 1") throw new Error(`chosen ${chosen}, back ${back}`);
  // Live's tabs: on to the second slide and its box's click; a picture live (Media) meanwhile; Back to the deck,
  // its show as it was: the next click is its third slide, not the box again (as a show started again would play)
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(2200);
  }
  const before = await label();
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 64, height: 36 });
    const g = c.getContext("2d");
    g.fillStyle = "#2050c0";
    g.fillRect(0, 0, 64, 36);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.setInputFiles('input[aria-label="Import files"]', {
    name: "Welcome.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await page.getByRole("tab", { name: "Media", exact: true }).click();
  await page.getByTestId("media-item").filter({ hasText: "Welcome.png" }).click();
  await page.getByRole("button", { name: "Go live", exact: true }).click();
  await output.waitForFunction(
    () => !document.querySelector("[data-slot=slideshow][data-state=covering]"),
  );
  const tabs = await page
    .getByRole("region", { name: "Live" })
    .getByRole("tab")
    .evaluateAll((ts) => ts.map((t) => t.getAttribute("aria-label")));
  await shot("tabs");
  await page.keyboard.press("Backspace");
  await output
    .locator("canvas[data-slot=slideshow][data-state=covering]")
    .waitFor({ timeout: 30_000 });
  const returned = await label();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(2500);
  const after = await label();
  console.log(
    t(),
    "before the picture:",
    before,
    "; tabs:",
    tabs.join(" | "),
    "; back:",
    returned,
    "; then:",
    after,
  );
  if (
    before !== "Slide 2" ||
    returned !== "Slide 2" ||
    after !== "Slide 3" ||
    !tabs.some((x) => /Presentations tab: Animated, 2\/3 · click 1/.test(x))
  )
    throw new Error(`Live's tabs: before ${before}, tabs ${tabs}, back ${returned}, then ${after}`);
  await page
    .getByRole("region", { name: "Live" })
    .getByRole("button", { name: "Take off" })
    .click();
  await output.close();
} catch (e) {
  failed = e;
  console.log(t(), "FAIL", e.message.split("\n").slice(0, 4).join(" | "));
  await snapAll("error");
  keepLog();
}
finished = true;
// the companion it started stopped; the test's folders gone
const s = await fetch(`http://127.0.0.1:${PORT}/status`, {
  headers: { Origin: "app://presenter" },
}).then(
  (r) => r.json(),
  () => null,
);
// (an app already gone: Playwright would wait on it for ever)
if (app.process().exitCode === null)
  await Promise.race([app.close().catch(() => {}), new Promise((r) => setTimeout(r, 15_000))]);
app.process().kill();
if (s?.pid)
  try {
    process.kill(s.pid);
  } catch {}
await new Promise((r) => setTimeout(r, 3000));
// (the companion still letting go of its files: tried again; what's left, left to Windows's temp clean-up)
for (const d of [home, profile, cprofile])
  try {
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (e) {
    console.log(t(), "left", d, e.code);
  }
if (failed) process.exit(1);
console.log(t(), "PASS");
process.exit(0);
