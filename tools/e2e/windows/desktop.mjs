// The packaged desktop app on Windows, with real PowerPoint through the companion it installs (test mode: a
// folder, port and profiles of the test's own; nothing of the system's touched): a deck drawn by PowerPoint,
// played on the output a click at a time, a slide chosen in Live. Run inside Windows by
// tools/e2e/windows/run.sh (Electron as Node), with Presenter.exe as its argument.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
const R = fileURLToPath(new URL("../../../", import.meta.url)).replace(/\\/g, "/");
const { _electron } = await import(new URL("../../../node_modules/playwright-core/index.mjs", import.meta.url));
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
  PRESENTER_OFFICE_DIR: `${R}.cache/office`,
};
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({ executablePath: exe, args: [], env, timeout: 120_000 });
let failed = null;
try {
  const page = await app.firstWindow();
  await page.getByTestId("topbar").waitFor({ timeout: 120_000 });
  console.log(t(), "the app is up");
  // the companion it installed, running
  let s = null;
  for (let i = 0; i < 120 && !s?.slideshows; i++) {
    await page.waitForTimeout(1000);
    s = await fetch(`http://127.0.0.1:${PORT}/status`, { headers: { Origin: "app://presenter" } }).then(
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
  await page.getByRole("dialog", { name: "Import Animated.pptx" }).getByRole("button", { name: "Add the presentation" }).click();
  await page.getByText('PowerPoint drew the slides of "Animated"').waitFor({ timeout: 300_000 });
  console.log(t(), "PowerPoint drew the slides");
  await page.getByRole("tab", { name: "Presentations" }).click();
  await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
  const [output] = await Promise.all([app.waitForEvent("window"), page.getByRole("button", { name: "Open output" }).click()]);
  await output.locator("canvas.slideshow.ready").waitFor({ state: "attached", timeout: 120_000 });
  console.log(t(), "opened ahead in PowerPoint");
  await page.getByRole("button", { name: "Go live", exact: true }).click();
  await page.getByRole("region", { name: "Live" }).getByText("Slideshow", { exact: true }).waitFor({ timeout: 60_000 });
  await output.locator("canvas.slideshow.covering").waitFor();
  await page.waitForTimeout(2000);
  const label = () => page.locator("[aria-label=Live] [data-testid=slide-thumb][aria-current=true] [data-testid=slide-label]").innerText();
  const shot = async (tag) => writeFileSync(`${out}ui-${tag}.png`, await output.screenshot());
  await shot("00");
  // its first slide's three clicks, its second slide's one, the last slide, and nothing past it
  const seen = [];
  for (let i = 1; i <= 7; i++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(2200);
    seen.push(await label());
    await shot(String(i).padStart(2, "0"));
  }
  console.log(t(), "Live after each press:", seen.join(", "));
  const want = ["Slide 1", "Slide 1", "Slide 1", "Slide 2", "Slide 2", "Slide 3", "Slide 3"];
  if (seen.join() !== want.join()) throw new Error(`Live after each press: ${seen} (expected ${want})`);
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
  await page.getByRole("region", { name: "Live" }).getByRole("button", { name: "Take off" }).click();
  await output.close();
} catch (e) {
  failed = e;
}
// the companion it started stopped; the test's folders gone
const s = await fetch(`http://127.0.0.1:${PORT}/status`, { headers: { Origin: "app://presenter" } }).then(
  (r) => r.json(),
  () => null,
);
await app.close().catch(() => {});
if (s?.pid)
  try {
    process.kill(s.pid);
  } catch {}
await new Promise((r) => setTimeout(r, 3000));
for (const d of [home, profile, cprofile]) rmSync(d, { recursive: true, force: true });
if (failed) {
  console.log(t(), "FAIL", failed.message.split("\n").slice(0, 4).join(" | "));
  process.exit(1);
}
console.log(t(), "PASS");
process.exit(0);
