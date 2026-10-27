// Layout checks of the operator window at the screen sizes churches use, from
// a small laptop to a full HD monitor: nothing in the bars is clipped, wraps
// or overlaps, and Preview and Live always show at least one whole row of
// slide thumbnails. Screenshots of each size go to tools/e2e/out/layout-*.png.
//
//   npm run build && node tools/e2e/layout.mjs
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { expect, expectEqual, out, ref, root, run, signInIfAsked, startApi, watchErrors } from "./lib.mjs";

const PORT = 4319;
const API_PORT = 4321;
const SIZES = [[1280, 720], [1366, 768], [1600, 1000], [1920, 1080]];
const stopApi = await startApi(API_PORT);
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { cwd: `${root}apps/web`, stdio: "ignore", env: { ...process.env, PRESENTER_API_PORT: String(API_PORT) } });
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--mute-audio"] });
const errors = [];

// each browser context signs in to an account of its own
const accounts = new WeakMap();
let lastAccount = 0;
async function open(context) {
  if (!accounts.has(context)) accounts.set(context, `e2e-${++lastAccount}`);
  const page = await context.newPage();
  watchErrors(page, errors);
  await goto(page);
  await signInIfAsked(page, accounts.get(context));
  return page;
}

/** Loads the app, waiting for the preview server to start. */
async function goto(page) {
  for (let i = 0; ; i++) {
    try {
      return await page.goto(`http://localhost:${PORT}/`);
    } catch (e) {
      if (i > 60) throw e;
      await page.waitForTimeout(250);
    }
  }
}

/**
 * Problems with the window's chrome: controls in the top bar, panel headers and
 * slide bars that are cut off by their bar or the window, or that overlap each other.
 */
const chromeProblems = (page) =>
  page.evaluate(() => {
    const problems = [];
    const name = (el) => (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30);
    const visible = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0;
    };
    for (const bar of document.querySelectorAll(".topbar, .panel-head, .slide-bar, .library-toolbar, .editor-foot")) {
      const b = bar.getBoundingClientRect();
      const controls = [...bar.querySelectorAll("button, input, select, .wordmark, .eyebrow")].filter(visible).filter((el) => !el.closest(".item-actions, .popover, .menu"));
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) problems.push(`${name(el)}: outside its bar`);
        if (r.right > innerWidth + 1 || r.bottom > innerHeight + 1) problems.push(`${name(el)}: off screen`);
        if (el.scrollWidth > el.clientWidth + 1 && el.tagName === "BUTTON") problems.push(`${name(el)}: text cut off`);
      }
      for (let i = 0; i < controls.length; i++)
        for (let j = i + 1; j < controls.length; j++) {
          const a = controls[i].getBoundingClientRect(), c = controls[j].getBoundingClientRect();
          const overlap = Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
          if (overlap && !controls[i].contains(controls[j]) && !controls[j].contains(controls[i])) problems.push(`${name(controls[i])} overlaps ${name(controls[j])}`);
        }
    }
    const bar = document.querySelector(".topbar").getBoundingClientRect();
    if (bar.height > 44.5) problems.push(`top bar wrapped (${bar.height}px tall)`);
    return problems;
  });

/** For Preview and Live: is the selected slide's thumbnail wholly inside its list? */
const thumbVisible = (page, panel) =>
  page.evaluate((name) => {
    const list = document.querySelector(`[aria-label="${name}"] .thumbs`);
    const thumb = list?.querySelector("[aria-current=true]");
    if (!thumb) return "no thumbnails";
    const l = list.getBoundingClientRect(), t = thumb.getBoundingClientRect();
    return t.top >= l.top - 1 && t.bottom <= l.bottom + 1 && t.left >= l.left - 1 && t.right <= l.right + 1 ? true : `thumbnail at ${Math.round(t.top)}–${Math.round(t.bottom)}, list ${Math.round(l.top)}–${Math.round(l.bottom)}`;
  }, panel);

let context, page;

const ok = await run("layout", [
  ["the sign-in page, then the first run, empty, at the smallest size", async () => {
    const empty = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const signIn = await empty.newPage();
    await goto(signIn);
    await signIn.getByRole("form", { name: "Sign in" }).waitFor();
    await signIn.getByLabel("User name").fill("nobody");
    await signIn.getByLabel("Password").fill("not the password");
    await signIn.getByRole("button", { name: "Sign in" }).click();
    await signIn.getByRole("alert").filter({ hasText: "Wrong user name or password." }).waitFor();
    await signIn.screenshot({ path: `${out}/layout-sign-in.png` });
    await signIn.close();
    const p = await open(empty);
    expectEqual(await chromeProblems(p), [], "chrome problems");
    expect(await p.getByText("The schedule is empty").isVisible(), "the empty schedule says how to fill it");
    expect(await p.getByRole("button", { name: "Import files…" }).isVisible(), "the empty library offers an import");
    await p.screenshot({ path: `${out}/layout-empty.png` });
    await empty.close();
  }],

  ["imports the demo, with a song in Preview and Live", async () => {
    context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    page = await open(context);
    await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg, ...ref.bibles]);
    await page.getByText("RVA.ewb:").waitFor({ timeout: 90_000 });
    await page.getByLabel("Transition", { exact: true }).selectOption("none:");
    await page.getByPlaceholder("Search titles and lyrics").fill("Amazing Grace");
    await page.getByTestId("song-row").first().dblclick();
    await page.getByPlaceholder("Search titles and lyrics").fill("A Heart Like Thine");
    await page.getByTestId("song-row").first().dblclick();
    await page.getByTestId("schedule-item").first().dblclick();
    await page.locator("body").press("ArrowRight");
    await page.getByTestId("schedule-item").nth(1).click();
    // Black on, so Live shows its mode too
    await page.locator("body").press("b");
  }],

  ...SIZES.map(([w, h]) => [`${w}×${h}: nothing clipped or overlapping; a whole row of slides in Preview and Live`, async () => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(150);
    expectEqual(await chromeProblems(page), [], "chrome problems");
    expectEqual(await thumbVisible(page, "Preview"), true, "Preview's selected slide");
    expectEqual(await thumbVisible(page, "Live"), true, "Live's selected slide");
    for (const tab of ["Songs", "Scripture", "Presentations", "Media", "Themes"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      expectEqual(await chromeProblems(page), [], `chrome problems on the ${tab} tab`);
      if (w === 1366) await page.screenshot({ path: `${out}/layout-tab-${tab.toLowerCase()}.png` });
    }
    await page.getByRole("tab", { name: "Songs", exact: true }).click();
    await page.screenshot({ path: `${out}/layout-${w}x${h}.png` });
  }]),

  ["stepping to the last slide keeps it in view", async () => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.locator("body").press("b");
    const count = await page.getByRole("region", { name: "Live", exact: true }).getByTestId("slide-thumb").count();
    for (let i = 1; i < count; i++) await page.locator("body").press("ArrowRight");
    await page.waitForTimeout(400); // the smooth scroll
    expectEqual(await thumbVisible(page, "Live"), true, "the last slide's thumbnail");
  }],

  ["the song and theme editors fit at the smallest size, under Preview and Live", async () => {
    await page.getByRole("region", { name: "Preview", exact: true }).getByRole("button", { name: "Edit song" }).click();
    const editor = page.getByRole("form", { name: "Song editor" });
    await editor.waitFor();
    expectEqual(await chromeProblems(page), [], "chrome problems with the song editor open");
    const lyrics = await editor.locator("textarea").boundingBox();
    expect(lyrics && lyrics.height >= 120 && lyrics.y + lyrics.height <= 720, `the lyrics box has room: ${JSON.stringify(lyrics)}`);
    expect(await page.getByRole("region", { name: "Live", exact: true }).getByTestId("monitor").isVisible(), "Live in view");
    await page.screenshot({ path: `${out}/layout-song-editor.png` });
    await editor.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("tab", { name: "Themes", exact: true }).click();
    await page.getByRole("button", { name: "New song theme" }).click();
    const themeEditor = page.getByRole("form", { name: "Theme editor" });
    expectEqual(await chromeProblems(page), [], "chrome problems with the theme editor open");
    expect((await themeEditor.locator(".theme-preview .stage-frame").boundingBox()).width >= 240, "the theme preview is a usable size");
    await page.screenshot({ path: `${out}/layout-theme-editor.png` });
    await themeEditor.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("tab", { name: "Songs", exact: true }).click();
  }],

  ["the alerts popover and the menu fit on screen", async () => {
    await page.getByRole("button", { name: "Alerts" }).click();
    const box = await page.getByRole("dialog", { name: "Alerts" }).boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 720, `alerts popover inside the window: ${JSON.stringify(box)}`);
    await page.screenshot({ path: `${out}/layout-alerts.png` });
    await page.keyboard.press("Escape");
    await page.getByRole("dialog", { name: "Alerts" }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Main menu" }).click();
    await page.getByRole("menu", { name: "Main menu" }).waitFor();
    await page.screenshot({ path: `${out}/layout-menu.png` });
    await page.keyboard.press("Escape");
    for (const [button, dialog, shot] of [["Saved schedules", "Saved schedules", "schedules"], [/^Sync:/, "Sync", "sync"]]) {
      await page.getByRole("button", { name: button }).click();
      const box = await page.getByRole("dialog", { name: dialog }).boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 720, `${dialog} popover inside the window: ${JSON.stringify(box)}`);
      await page.screenshot({ path: `${out}/layout-${shot}.png` });
      await page.keyboard.press("Escape");
    }
    await page.locator("body").press("?");
    await page.getByRole("dialog", { name: "Keyboard shortcuts" }).waitFor();
    await page.screenshot({ path: `${out}/layout-shortcuts.png` });
    await page.keyboard.press("Escape");
  }],

  ["no page errors", async () => {
    expectEqual(errors, [], "page errors");
  }],
]);

await browser.close();
server.kill();
stopApi();
process.exit(ok ? 0 : 1);
