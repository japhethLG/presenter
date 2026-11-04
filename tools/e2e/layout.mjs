// Layout checks of the operator window at the screen sizes churches use, from
// a small laptop to a full HD monitor: nothing in the bars is clipped, wraps
// or overlaps, and Preview and Live always show at least one whole row of
// slide thumbnails. Screenshots of each size go to tools/e2e/out/layout-*.png.
//
//   npm run build && node tools/e2e/layout.mjs
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import {
  expect,
  expectEqual,
  out,
  ref,
  root,
  run,
  signInIfAsked,
  startApi,
  watchErrors,
} from "./lib.mjs";
import { lookAt } from "./look.mjs";

const PORT = 4319;
const API_PORT = 4321;
const SIZES = [
  [1280, 720],
  [1366, 768],
  [1600, 1000],
  [1920, 1080],
];
const stopApi = await startApi(API_PORT);
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
  cwd: `${root}apps/web`,
  stdio: "ignore",
  env: { ...process.env, PRESENTER_API_PORT: String(API_PORT) },
});
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--mute-audio"],
});
await lookAt(browser);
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
    const name = (el) =>
      (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30);
    const visible = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0;
    };
    for (const bar of document.querySelectorAll(
      "[data-testid=topbar], [data-slot=panel-head], [data-slot=slide-bar], [data-slot=library-toolbar], [data-slot=editor-foot], [data-slot=selection-bar], [data-slot=settings-actions], [data-slot=bg-file-current]",
    )) {
      const b = bar.getBoundingClientRect();
      const controls = [
        ...bar.querySelectorAll("button, input, select, [data-slot=wordmark], [data-slot=eyebrow]"),
      ]
        .filter(visible)
        .filter(
          (el) => !el.closest("[data-slot=item-actions], [data-slot=popover], [data-slot=menu]"),
        );
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        if (
          r.left < b.left - 1 ||
          r.right > b.right + 1 ||
          r.top < b.top - 1 ||
          r.bottom > b.bottom + 1
        )
          problems.push(`${name(el)}: outside its bar`);
        if (r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          problems.push(`${name(el)}: off screen`);
        if (el.scrollWidth > el.clientWidth + 1 && el.tagName === "BUTTON")
          problems.push(`${name(el)}: text cut off`);
      }
      for (let i = 0; i < controls.length; i++)
        for (let j = i + 1; j < controls.length; j++) {
          const a = controls[i].getBoundingClientRect(),
            c = controls[j].getBoundingClientRect();
          const overlap =
            Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 &&
            Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
          if (overlap && !controls[i].contains(controls[j]) && !controls[j].contains(controls[i]))
            problems.push(`${name(controls[i])} overlaps ${name(controls[j])}`);
        }
    }
    const bar = document.querySelector("[data-testid=topbar]").getBoundingClientRect();
    if (bar.height > 44.5) problems.push(`top bar wrapped (${bar.height}px tall)`);
    return problems;
  });

/** For Preview and Live: is the selected slide's thumbnail wholly inside its list? */
const thumbVisible = (page, panel) =>
  page.evaluate((name) => {
    const list = document.querySelector(`[aria-label="${name}"] [data-slot=thumbs]`);
    const thumb = list?.querySelector("[aria-current=true]");
    if (!thumb) return "no thumbnails";
    const l = list.getBoundingClientRect(),
      t = thumb.getBoundingClientRect();
    return t.top >= l.top - 1 &&
      t.bottom <= l.bottom + 1 &&
      t.left >= l.left - 1 &&
      t.right <= l.right + 1
      ? true
      : `thumbnail at ${Math.round(t.top)}–${Math.round(t.bottom)}, list ${Math.round(l.top)}–${Math.round(l.bottom)}`;
  }, panel);

/**
 * Text colours that miss WCAG AA (4.5:1) on a surface they appear on, in the
 * theme the page shows: the tokens, read from the page.
 */
const contrastProblems = (page) =>
  page.evaluate(() => {
    const css = getComputedStyle(document.documentElement);
    const rgb = (name) => {
      const v = css.getPropertyValue(name).trim();
      // the build may shorten #ffffff to #fff
      const hex =
        v.match(/^#([0-9a-f]{6})$/i)?.[1] ??
        v.match(/^#([0-9a-f]{3})$/i)?.[1].replace(/./g, "$&$&");
      if (!hex) throw new Error(`${name} is not #rrggbb: ${v}`);
      return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    };
    const lum = (c) =>
      c
        .map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
        .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => {
      const [hi, lo] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const problems = [];
    for (const text of ["--text-1", "--text-2", "--text-3", "--live", "--warn", "--danger-text"])
      for (const surface of ["--surface-1", "--surface-2", "--surface-3", "--field"])
        if (ratio(text, surface) < 4.5)
          problems.push(`${text} on ${surface}: ${ratio(text, surface).toFixed(2)}`);
    // white text on the filled buttons
    for (const fill of ["--accent-fill", "--live-fill"]) {
      const white = 1.05 / (lum(rgb(fill)) + 0.05);
      if (white < 4.5) problems.push(`white on ${fill}: ${white.toFixed(2)}`);
    }
    return problems;
  });

let context, page;

const ok = await run("layout", [
  [
    "the sign-in page, then the first run, empty, at the smallest size",
    async () => {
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
      expect(
        await p.getByText("The schedule is empty").isVisible(),
        "the empty schedule says how to fill it",
      );
      expect(
        await p.getByRole("button", { name: "Import files…" }).isVisible(),
        "the empty library offers an import",
      );
      await p.screenshot({ path: `${out}/layout-empty.png` });
      await empty.close();
    },
  ],

  [
    "imports the demo, with a song in Preview and Live",
    async () => {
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
    },
  ],

  ...SIZES.map(([w, h]) => [
    `${w}×${h}: nothing clipped or overlapping; a whole row of slides in Preview and Live`,
    async () => {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      expectEqual(await chromeProblems(page), [], "chrome problems");
      expectEqual(await thumbVisible(page, "Preview"), true, "Preview's selected slide");
      expectEqual(await thumbVisible(page, "Live"), true, "Live's selected slide");
      // Preview and Live fill the space above the library (not listening: no Heard strip above them)
      const { stack, monitors } = await page.evaluate(() => ({
        stack: document.querySelector("[data-slot=monitor-stack]").getBoundingClientRect().height,
        monitors: document.querySelector("[data-slot=monitors]").getBoundingClientRect().height,
      }));
      expect(monitors >= stack - 1, `the monitors fill their space: ${monitors} of ${stack} px`);
      for (const tab of ["Songs", "Scripture", "Presentations", "Media", "Themes"]) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        expectEqual(await chromeProblems(page), [], `chrome problems on the ${tab} tab`);
        if (w === 1366)
          await page.screenshot({ path: `${out}/layout-tab-${tab.toLowerCase()}.png` });
      }
      await page.getByRole("tab", { name: "Songs", exact: true }).click();
      await page.screenshot({ path: `${out}/layout-${w}x${h}.png` });
    },
  ]),

  [
    "the dark theme's colours pass WCAG AA",
    async () => {
      expectEqual(await contrastProblems(page), [], "contrast problems");
    },
  ],

  [
    "the light theme: nothing clipped, colours pass WCAG AA, every tab",
    async () => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.getByRole("button", { name: "Settings" }).click();
      await page
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Appearance", exact: true })
        .click();
      await page.getByRole("radio", { name: "Light" }).click();
      expectEqual(
        await page.getByRole("radio", { checked: true }).innerText(),
        "Light",
        "the choice shown",
      );
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300); // the buttons' colour transitions
      await page.screenshot({ path: `${out}/layout-light-settings.png` });
      await page
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Close" })
        .click();
      expectEqual(
        await page.evaluate(() => document.documentElement.dataset.theme),
        "light",
        "the theme",
      );
      expectEqual(await contrastProblems(page), [], "contrast problems");
      expectEqual(
        await page.evaluate(() => getComputedStyle(document.querySelector("input")).colorScheme),
        "light",
        "form controls drawn light",
      );
      for (const tab of ["Songs", "Scripture", "Presentations", "Media", "Themes"]) {
        await page.getByRole("tab", { name: tab, exact: true }).click();
        expectEqual(await chromeProblems(page), [], `chrome problems on the ${tab} tab`);
        await page.screenshot({ path: `${out}/layout-light-${tab.toLowerCase()}.png` });
      }
      await page.getByRole("tab", { name: "Songs", exact: true }).click();
      // it stays light after a reload, and goes back to dark
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      expectEqual(
        await page.evaluate(() => document.documentElement.dataset.theme),
        "light",
        "the theme after a reload",
      );
      await page.getByRole("button", { name: "Settings" }).click();
      await page
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Appearance", exact: true })
        .click();
      await page.getByRole("radio", { name: "Dark" }).click();
      await page
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Close" })
        .click();
      expectEqual(
        await page.evaluate(() => document.documentElement.dataset.theme),
        "dark",
        "back to dark",
      );
      // the reload left Preview and Live empty: the next scenario wants a song live
      await page.getByTestId("schedule-item").first().dblclick();
      await page.locator("body").press("ArrowRight");
      await page.getByTestId("schedule-item").nth(1).click();
    },
  ],

  [
    "stepping to the last slide keeps it in view",
    async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.locator("body").press("b");
      const count = await page
        .getByRole("region", { name: "Live", exact: true })
        .getByTestId("slide-thumb")
        .count();
      for (let i = 1; i < count; i++) await page.locator("body").press("ArrowRight");
      await page.waitForTimeout(400); // the smooth scroll
      expectEqual(await thumbVisible(page, "Live"), true, "the last slide's thumbnail");
    },
  ],

  [
    "the song and theme editors fit at the smallest size, under Preview and Live",
    async () => {
      await page
        .getByRole("region", { name: "Preview", exact: true })
        .getByRole("button", { name: "Edit song" })
        .click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.waitFor();
      expectEqual(await chromeProblems(page), [], "chrome problems with the song editor open");
      const lyrics = await editor.locator("textarea").boundingBox();
      expect(
        lyrics && lyrics.height >= 120 && lyrics.y + lyrics.height <= 720,
        `the lyrics box has room: ${JSON.stringify(lyrics)}`,
      );
      expect(
        await page
          .getByRole("region", { name: "Live", exact: true })
          .getByTestId("monitor")
          .isVisible(),
        "Live in view",
      );
      await page.screenshot({ path: `${out}/layout-song-editor.png` });
      await editor.getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("tab", { name: "Themes", exact: true }).click();
      await page.getByRole("button", { name: "New song theme" }).click();
      const themeEditor = page.getByRole("form", { name: "Theme editor" });
      expectEqual(await chromeProblems(page), [], "chrome problems with the theme editor open");
      expect(
        (
          await themeEditor
            .locator("[data-slot=theme-preview] [data-slot=stage-frame]")
            .boundingBox()
        ).width >= 240,
        "the theme preview is a usable size",
      );
      await page.screenshot({ path: `${out}/layout-theme-editor.png` });
      // a picture background: the library's pictures to choose from
      await themeEditor.getByLabel("Background", { exact: true }).selectOption("image");
      await themeEditor.getByRole("group", { name: "Library pictures" }).waitFor();
      expectEqual(await chromeProblems(page), [], "chrome problems with the picture picker open");
      await page.screenshot({ path: `${out}/layout-theme-picture.png` });
      page.once("dialog", (d) => d.accept()); // discard the change
      await themeEditor.getByRole("button", { name: "Cancel" }).click();
      await page.getByRole("tab", { name: "Songs", exact: true }).click();
    },
  ],

  [
    "the alerts popover and the menu fit on screen",
    async () => {
      await page.getByRole("button", { name: "Alerts" }).click();
      const box = await page.getByRole("dialog", { name: "Alerts" }).boundingBox();
      expect(
        box && box.x >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 720,
        `alerts popover inside the window: ${JSON.stringify(box)}`,
      );
      await page.screenshot({ path: `${out}/layout-alerts.png` });
      await page.keyboard.press("Escape");
      await page.getByRole("dialog", { name: "Alerts" }).waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Main menu" }).click();
      await page.getByRole("menu", { name: "Main menu" }).waitFor();
      await page.screenshot({ path: `${out}/layout-menu.png` });
      await page.keyboard.press("Escape");
      for (const [button, dialog, shot] of [
        ["Saved schedules", "Saved schedules", "schedules"],
        [/^Sync:/, "Sync", "sync"],
      ]) {
        await page.getByRole("button", { name: button }).click();
        const box = await page.getByRole("dialog", { name: dialog }).boundingBox();
        expect(
          box && box.x >= 0 && box.x + box.width <= 1280 && box.y + box.height <= 720,
          `${dialog} popover inside the window: ${JSON.stringify(box)}`,
        );
        await page.screenshot({ path: `${out}/layout-${shot}.png` });
        await page.keyboard.press("Escape");
      }
      await page.locator("body").press("?");
      await page.getByRole("dialog", { name: "Keyboard shortcuts" }).waitFor();
      await page.screenshot({ path: `${out}/layout-shortcuts.png` });
      await page.keyboard.press("Escape");
    },
  ],

  [
    "the account settings and a selection of songs fit at the smallest size",
    async () => {
      await page.getByRole("button", { name: /^Sync:/ }).click();
      await page.getByRole("button", { name: "Account…" }).click();
      const dialog = page.getByRole("dialog", { name: "Settings" });
      await dialog.getByTestId("account-devices").waitFor();
      const box = await dialog.boundingBox();
      expect(
        box && box.x >= 0 && box.x + box.width <= 1280 && box.y >= 0 && box.y + box.height <= 720,
        `the dialog inside the window: ${JSON.stringify(box)}`,
      );
      expectEqual(await chromeProblems(page), [], "chrome problems in the account settings");
      await page.screenshot({ path: `${out}/layout-settings-account.png` });
      // the Screens section's checkboxes: a box beside its words, not stretched across the dialog
      await dialog.getByRole("button", { name: "Screens", exact: true }).click();
      const checks = await dialog
        .locator("[data-slot=settings-section] [data-slot=check]")
        .evaluateAll((labels) =>
          labels.map((l) => {
            const box = l.querySelector("input").getBoundingClientRect();
            const label = l.getBoundingClientRect();
            return { box: Math.round(box.width), gap: Math.round(label.width - box.width) };
          }),
        );
      expect(
        checks.length === 4 && checks.every((c) => c.box <= 20 && c.gap < 400),
        `checkboxes beside their words: ${JSON.stringify(checks)}`,
      );
      await page.screenshot({ path: `${out}/layout-settings-screens.png` });
      await page.keyboard.press("Escape");
      await page.getByPlaceholder("Search titles and lyrics").fill("");
      // a song row's buttons: one line, the same size
      await page.getByTestId("song-row").first().hover();
      const buttons = await page
        .getByTestId("song-row")
        .first()
        .locator("[data-slot=row-buttons] button")
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { middle: Math.round(r.top + r.height / 2), height: Math.round(r.height) };
          }),
        );
      expect(
        buttons.length === 3 &&
          buttons.every(
            (b) => Math.abs(b.middle - buttons[0].middle) <= 1 && b.height === buttons[0].height,
          ),
        `the row's buttons aligned: ${JSON.stringify(buttons)}`,
      );
      await page.getByTestId("song-row").nth(1).click();
      await page
        .getByTestId("song-row")
        .nth(3)
        .click({ modifiers: ["Shift"] });
      await page.getByRole("toolbar", { name: "Selected songs" }).waitFor();
      expectEqual(await chromeProblems(page), [], "chrome problems with songs selected");
      await page.screenshot({ path: `${out}/layout-songs-selected.png` });
      await page.getByRole("button", { name: "Clear the selection" }).click();
    },
  ],

  [
    "the schedule panel's History opens under the schedule at the smallest size",
    async () => {
      await page.setViewportSize({ width: 1280, height: 720 });
      const history = page.getByRole("region", { name: "History" });
      await history.getByRole("button", { name: /^History/ }).click();
      await history.getByTestId("history-entry").first().waitFor();
      const list = await page.getByTestId("schedule-list").boundingBox();
      const box = await history.boundingBox();
      const panel = await page
        .locator("[data-slot=panel]:has(> [data-testid=schedule-list])")
        .boundingBox();
      expect(
        list && box && list.height >= 120 && box.y + box.height <= 720,
        `the schedule and History both in view: ${JSON.stringify({ list, box })}`,
      );
      expect(
        Math.abs(box.height / panel.height - 0.5) < 0.05,
        `half the panel: ${box.height} of ${panel.height}`,
      );
      await page.screenshot({ path: `${out}/layout-history.png` });
      // collapsed, its header stays at the bottom of the panel
      await history.getByRole("button", { name: /^History/ }).click();
      const closed = await history.boundingBox();
      expect(
        Math.abs(closed.y + closed.height - (panel.y + panel.height)) <= 1,
        `at the bottom: ${JSON.stringify({ closed, panel })}`,
      );
    },
  ],

  [
    "no page errors",
    async () => {
      expectEqual(errors, [], "page errors");
    },
  ],
]);

await browser.close();
server.kill();
stopApi();
process.exit(ok ? 0 : 1);
