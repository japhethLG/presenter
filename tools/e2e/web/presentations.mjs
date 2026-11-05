// Web e2e scenarios: PowerPoint files, drawn by the app and by LibreOffice; animations played by
// LibreOffice or by PowerPoint through the companion (stand-ins); Live's tabs; slide templates.
import { readFileSync } from "node:fs";
import { deck } from "../../../packages/core/test/pptxDeck.ts";
import { animatedDeck } from "../../../packages/core/test/animatedDeck.ts";
import { expect, expectEqual, out, root } from "../lib.mjs";
import {
  browser,
  currentLabel,
  drawnBy,
  expectEnabled,
  NO_COMPANION,
  open,
  output,
  page,
  panel,
  pdfOf,
  savedDeck,
  scheduleItem,
  standInPowerPoint,
  tab,
  thumbLabels,
  thumbs,
} from "./setup.mjs";

export const scenarios = [
  [
    "imports a PowerPoint file and shows its slides live: as the app draws them at once, then as LibreOffice draws them",
    async () => {
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Sunday.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: Buffer.from(deck()),
      });
      let dialog = page.getByRole("dialog", { name: "Import Sunday.pptx" });
      expectEqual(
        await dialog.getByRole("radio").count(),
        0,
        "a PowerPoint file is its slides: nothing to choose",
      );
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await page
        .getByText('Added the presentation "Sunday": 2 slides; LibreOffice is drawing them…')
        .waitFor();
      // till LibreOffice has drawn them, the app does
      await tab(page, "Presentations");
      await page.getByTestId("presentation-item").filter({ hasText: "Sunday" }).click();
      expectEqual(await thumbLabels(page, "Preview"), ["Slide 1", "Slide 3"], "its slides");
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      await output.getByText("Welcome & Worship").waitFor();
      const look = await output.evaluate(() => {
        const title = [
          ...document.querySelectorAll(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-fit]",
          ),
        ].find((e) => e.innerText === "Welcome & Worship");
        const s = getComputedStyle(title);
        return {
          color: s.color,
          font: s.fontFamily,
          weight: s.fontWeight,
          pictures: document.querySelectorAll(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=slide-image]",
          ).length,
        };
      });
      expectEqual(
        look,
        { color: "rgb(31, 42, 68)", font: "Georgia, sans-serif", weight: "400", pictures: 1 },
        "the title as the deck styles it, and its picture",
      );
      expect(await output.getByText("• First point").isVisible(), "the bulleted body");
      await output.waitForFunction(() => !document.querySelector("[data-state=leaving]"));
      await output.screenshot({ path: `${out}/output-pptx.png` });
      // what is actually on top in the middle of the title (the DOM can hold text that is covered)
      const onTop = await output.evaluate(() => {
        const title = [
          ...document.querySelectorAll(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-fit] > div",
          ),
        ].find((e) => e.innerText === "Welcome & Worship");
        const r = title.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.innerText;
      });
      expectEqual(onTop, "Welcome & Worship", "the title is visible, not covered");
      // then LibreOffice's drawing, in its place, live: its hidden slide left out, as the app leaves it out
      await drawnBy(page, "Sunday");
      await output.locator("[data-testid=drawn-slide]").waitFor();
      await output.waitForFunction(() => !document.querySelector("[data-state=leaving]"));
      expectEqual(
        await output.getByText("Welcome & Worship").count(),
        0,
        "the title is in LibreOffice's picture now, not the app's text",
      );
      await output.screenshot({ path: `${out}/output-pptx-drawn-sunday.png` });
      // importing the same file again replaces it
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Sunday.pptx",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(deck()),
      });
      dialog = page.getByRole("dialog", { name: "Import Sunday.pptx" });
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await page.getByText('Added the presentation "Sunday": 2 slides', { exact: false }).waitFor();
      await drawnBy(page, "Sunday");
      expectEqual(
        await page.getByTestId("presentation-item").filter({ hasText: "Sunday" }).count(),
        1,
        "one copy",
      );
      await tab(page, "Songs");
    },
  ],

  [
    "where LibreOffice can't run (Firefox, Safari), a deck is the app's drawing, said so; drawn from its menu where it can",
    async () => {
      // a computer of its own, without the offline copy (it would answer for office.html), where LibreOffice says it can't run
      const elsewhere = await browser.newContext({ serviceWorkers: "block" });
      try {
        const p = await open(elsewhere);
        await p.route("**/office.html*", (r) =>
          r.fulfill({
            contentType: "text/html",
            body: `<script>parent.postMessage({ type: "office", state: "unsupported" }, location.origin)</script>`,
          }),
        );
        await p.setInputFiles('input[aria-label="Import files"]', {
          name: "Later.pptx",
          mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          buffer: readFileSync(`${root}tools/e2e/fixtures/Welcome.pptx`),
        });
        await p
          .getByRole("dialog", { name: "Import Later.pptx" })
          .getByRole("button", { name: "Add the presentation" })
          .click();
        await p
          .getByText(`"Later" is shown as the app draws it: this browser can't run LibreOffice`, {
            exact: false,
          })
          .waitFor({ timeout: 60_000 });
        await p.unroute("**/office.html*");
        await tab(p, "Presentations");
        const later = p.getByTestId("presentation-item").filter({ hasText: "Later" });
        await later.click();
        await p
          .locator("[aria-label=Preview] [data-testid=monitor] [data-slot=text-box]")
          .first()
          .waitFor();
        expectEqual(
          await p
            .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
            .count(),
          0,
          "the app's own drawing",
        );
        // where it can: drawn when asked, and then not offered
        await later.hover();
        await later.getByRole("button", { name: "Actions for Later" }).click();
        await p.getByRole("menuitem", { name: "Draw with LibreOffice" }).click();
        await p.getByText('LibreOffice is drawing the slides of "Later"…').waitFor();
        await drawnBy(p, "Later");
        await p
          .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
          .waitFor();
        await later.hover();
        await later.getByRole("button", { name: "Actions for Later" }).click();
        expectEqual(
          await p.getByRole("menuitem", { name: "Draw with LibreOffice" }).count(),
          0,
          "not offered once drawn",
        );
      } finally {
        await elsewhere.close();
      }
    },
  ],

  [
    "a PowerPoint presentation with animations, live, without the companion: LibreOffice plays it on the output when chosen, a click at a time, opened ahead while in Preview; Live follows its slides; Black over it; off in Settings",
    async () => {
      await page.getByRole("button", { name: "Settings" }).click();
      await page
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Screens", exact: true })
        .click();
      await page.getByLabel("Play them in LibreOffice where PowerPoint can't").check();
      await page.keyboard.press("Escape");
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Animated.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: Buffer.from(animatedDeck()),
      });
      await page
        .getByRole("dialog", { name: "Import Animated.pptx" })
        .getByRole("button", { name: "Add the presentation" })
        .click();
      await drawnBy(page, "Animated");
      await tab(page, "Presentations");
      // in Preview, with no other presentation live (the output has one LibreOffice): opened ahead, unseen; live, played at once, over a black stage
      if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
        await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
      await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
      await output
        .locator('iframe[data-slot=slideshow][data-ready][data-file$="/Animated.pptx"]')
        .waitFor({ state: "attached", timeout: 120_000 });
      expectEqual(
        await output.locator("iframe[data-slot=slideshow][data-state=covering]").count(),
        0,
        "unseen while in Preview",
      );
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      const tag = page
        .getByRole("region", { name: "Live" })
        .getByRole("img", { name: "Slideshow" });
      await tag.waitFor({ timeout: 120_000 });
      await output.locator("iframe[data-slot=slideshow][data-state=covering]").waitFor();
      await output.waitForFunction(() => !document.querySelector("[data-state=leaving]"));
      expectEqual(
        await output.locator("[data-testid=drawn-slide]").count(),
        0,
        "the app's picture of the slide gone from under it",
      );
      /** Next or Previous at a presenter's pace (a press a second, during transitions too), and the Live slide then. */
      const press = async (key, want, what) => {
        await page.keyboard.press(key);
        await page.waitForTimeout(1000);
        expectEqual(await currentLabel(page, "Live"), want, what);
      };
      // its three bullets, a click each, on its first slide; then its second slide, whose box comes on a click
      await press("ArrowRight", "Slide 1", "the first bullet: still the first slide");
      await press("ArrowRight", "Slide 1", "the second bullet");
      await output.screenshot({ path: `${out}/output-slideshow.png` });
      await press("ArrowRight", "Slide 1", "the third bullet");
      await press("ArrowRight", "Slide 2", "then the next slide");
      await press("ArrowRight", "Slide 2", "its box");
      await press("ArrowRight", "Slide 3", "the last slide");
      // past its end, with nothing after it: it stays, without LibreOffice's end of the show
      await press("ArrowRight", "Slide 3", "past the end: nothing after it");
      expectEqual(
        await output.locator("iframe[data-slot=slideshow][data-state=covering]").count(),
        1,
        "still the slideshow on the output",
      );
      // back: the slide before, built; then a click back at a time
      await press("ArrowLeft", "Slide 2", "back: the slide before");
      await press("ArrowLeft", "Slide 2", "its box taken off");
      await press("ArrowLeft", "Slide 1", "the first slide");
      // a slide chosen in Live: from its start
      await thumbs(page, "Live").nth(2).click();
      await page.waitForTimeout(1500);
      expectEqual(await currentLabel(page, "Live"), "Slide 3", "the chosen slide");
      // Black covers it, and uncovers it
      await page.keyboard.press("b");
      await output.waitForFunction(
        () => !document.querySelector("iframe[data-slot=slideshow][data-state=covering]"),
      );
      await page.keyboard.press("b");
      await output.locator("iframe[data-slot=slideshow][data-state=covering]").waitFor();
      // off in Settings: the pictures, a slide a press
      await page.getByRole("button", { name: "Settings" }).click();
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("button", { name: "Screens", exact: true }).click();
      await settings.getByLabel("Play PowerPoint animations on the output").uncheck();
      await page.keyboard.press("Escape");
      await tag.waitFor({ state: "detached" });
      await output.waitForFunction(
        () => !document.querySelector("iframe[data-slot=slideshow][data-state=covering]"),
      );
      await thumbs(page, "Live").nth(0).click();
      await page.keyboard.press("ArrowRight");
      expectEqual(await currentLabel(page, "Live"), "Slide 2", "a press, a slide");
      await page.getByRole("button", { name: "Settings" }).click();
      await settings.getByRole("button", { name: "Screens", exact: true }).click();
      await settings.getByLabel("Play PowerPoint animations on the output").check();
      await settings.getByLabel("Play them in LibreOffice where PowerPoint can't").uncheck();
      await page.keyboard.press("Escape");
      await tab(page, "Songs");
    },
  ],

  [
    "the same presentation with the companion: PowerPoint plays it (a stand-in here, behind the real companion), its window's pictures drawn on the output, a click at a time; a slide chosen in Live starts its show there; a deck added then is drawn by PowerPoint, and edited in PowerPoint (a stand-in too), each save there coming back",
    async () => {
      const { createCompanion } = await import("../../../apps/companion/companion.ts");
      const port = 47394;
      const { powerpoint, capture, asked, shown } = await standInPowerPoint();
      // Office as the companion drives it to edit a file: what it was asked, and the user's saves there, by hand
      let edited;
      const editing = {
        kinds: () => ({ pptx: true, docx: true }),
        async edit(_bytes, name, options) {
          asked.push(`edit ${name}${options.pdf ? " with its PDF" : ""}`);
          edited = options;
          return { stop() {}, done: async () => void asked.push("done") };
        },
      };
      const companion = createCompanion({
        version: "9.9.9",
        port,
        origins: [new globalThis.URL(page.url()).origin],
        powerpoint,
        capture,
        editing,
      });
      await companion.start();
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      const press = async (key, want, colour, what) => {
        await page.keyboard.press(key);
        await page.waitForTimeout(500);
        expectEqual([await currentLabel(page, "Live"), await shown()], [want, colour], what);
      };
      try {
        if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
          await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        await tab(page, "Presentations");
        await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
        // opened ahead in PowerPoint, unseen
        await output
          .locator('canvas[data-slot=slideshow][data-ready][data-file$="/Animated.pptx"]')
          .waitFor({ state: "attached", timeout: 30_000 });
        expectEqual(
          await output.locator("[data-slot=slideshow][data-state=covering]").count(),
          0,
          "unseen while in Preview",
        );
        expectEqual(
          await output.locator("iframe[data-slot=slideshow]").count(),
          0,
          "no LibreOffice",
        );
        await page.getByRole("button", { name: "Go live", exact: true }).click();
        await page
          .getByRole("region", { name: "Live" })
          .getByRole("img", { name: "Slideshow" })
          .waitFor();
        await output.locator("canvas[data-slot=slideshow][data-state=covering]").waitFor();
        expectEqual(await shown(), "red", "its first slide, as PowerPoint shows it");
        await output.screenshot({ path: `${out}/output-powerpoint.png` });
        await press("ArrowRight", "Slide 1", "red", "the first bullet");
        await press("ArrowRight", "Slide 1", "red", "the second");
        await press("ArrowRight", "Slide 1", "red", "the third");
        await press("ArrowRight", "Slide 2", "green", "the next slide");
        await press("ArrowRight", "Slide 2", "green", "its box");
        await press("ArrowRight", "Slide 3", "blue", "the last slide");
        await press("ArrowRight", "Slide 3", "blue", "past the end: nothing after it");
        await press("ArrowLeft", "Slide 2", "green", "back: the slide before");
        await press("ArrowLeft", "Slide 2", "green", "its box taken off");
        await press("ArrowLeft", "Slide 1", "red", "the first slide");
        // a slide chosen in Live: PowerPoint's show starts again there, and back from it, from the slide before
        await thumbs(page, "Live").nth(2).click();
        await page.waitForTimeout(500);
        expectEqual(
          [await currentLabel(page, "Live"), await shown()],
          ["Slide 3", "blue"],
          "the chosen slide",
        );
        await press("ArrowLeft", "Slide 2", "green", "back from where its show started");
        expectEqual(
          asked.filter((a) => a.startsWith("show") || a.startsWith("open")),
          ["open true", "show from 1", "show from 3", "show from 2"],
          "what PowerPoint was asked to open and show",
        );
        expectEqual(asked.includes("close"), false, "still open");
        await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        await output.waitForFunction(
          () => !document.querySelector("[data-slot=slideshow][data-state=covering]"),
        );
        // a deck added now: its pictures are PowerPoint's (its PDF), not LibreOffice's
        await page.setInputFiles('input[aria-label="Import files"]', {
          name: "Drawn.pptx",
          mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          buffer: Buffer.from(animatedDeck()),
        });
        await page
          .getByRole("dialog", { name: "Import Drawn.pptx" })
          .getByRole("button", { name: "Add the presentation" })
          .click();
        await page.getByText('PowerPoint drew the slides of "Drawn"').waitFor({ timeout: 30_000 });
        await drawnBy(page, "Drawn");
        expectEqual(
          asked.slice(-3),
          ["open true", "pdf", "close"],
          "PowerPoint asked for its PDF, and closed it",
        );
        // edited: in PowerPoint, not LibreOffice; each save there is kept, its pictures PowerPoint's PDF
        const drawn = page.getByTestId("presentation-item").filter({ hasText: "Drawn" });
        // in Preview meanwhile: its first slide's picture, as PowerPoint drew it
        await drawn.click();
        const picture = () =>
          page
            .locator(
              "[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide] [data-slot=layer]",
            )
            .first()
            .evaluate((l) => l.style.background);
        await page
          .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
          .waitFor();
        const before = await picture();
        await drawn.hover();
        await drawn.getByRole("button", { name: "Actions for Drawn" }).click();
        await page.getByRole("menuitem", { name: "Edit in PowerPoint" }).click();
        const ed = page.getByRole("dialog", { name: "Edit Drawn.pptx" });
        await ed.getByText("is open in PowerPoint", { exact: false }).waitFor();
        await ed.getByTestId("office-app-state").getByText("Not saved yet.").waitFor();
        expectEqual(
          asked.at(-1),
          "edit Drawn.pptx with its PDF",
          "opened there, with its PDF asked for",
        );
        expectEqual(
          await page.locator("[data-slot=office-editor]").count(),
          0,
          "not LibreOffice's editor",
        );
        await page.screenshot({ path: `${out}/edit-in-powerpoint.png` });
        // saved there as two slides
        edited.onSaved(
          readFileSync(`${root}tools/e2e/fixtures/Welcome.pptx`),
          pdfOf([
            [0.9, 0.9, 0],
            [0, 0.9, 0.9],
          ]),
        );
        await ed
          .getByTestId("office-app-state")
          .getByText("Saved at", { exact: false })
          .waitFor({ timeout: 30_000 });
        const slides = () =>
          page.evaluate(async () => {
            const db = await new Promise(
              (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
            );
            const all = await new Promise(
              (r) =>
                (db.transaction("presentations").objectStore("presentations").getAll().onsuccess = (
                  e,
                ) => r(e.target.result)),
            );
            return all.find((x) => x.title === "Drawn").slides.map((s) => Boolean(s.drawn));
          });
        for (
          const end = Date.now() + 30_000;
          JSON.stringify(await slides()) !== "[true,true]" && Date.now() < end;
          await page.waitForTimeout(250)
        );
        expectEqual(
          await slides(),
          [true, true],
          "its two slides, drawn from the PDF PowerPoint saved with it",
        );
        expectEqual(asked.filter((a) => a === "pdf").length, 1, "not drawn again by opening it");
        // Preview shows the new picture under the same path
        for (
          const end = Date.now() + 10_000;
          (await picture()) === before && Date.now() < end;
          await page.waitForTimeout(200)
        );
        expect((await picture()) !== before, "Preview's picture is the slide as saved");
        await ed.getByRole("button", { name: "Done" }).click();
        await ed.waitFor({ state: "detached" });
        expectEqual(asked.at(-1), "done", "closed there");
      } finally {
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
        await companion.stop();
        // the operator looks for it again when its window is focused, as a user's coming back to it does
        await page.evaluate(() => dispatchEvent(new Event("focus")));
        await page.waitForTimeout(500);
      }
      await tab(page, "Songs");
    },
  ],

  [
    "Live's tabs: a verse in the middle of the sermon leaves its PowerPoint show as it was, at its slide and click; Back returns there, a deck in Preview meanwhile not taking its place; 1, 2, 3 pick a tab; Media its own; a tab closed; History by tab",
    async () => {
      const { createCompanion } = await import("../../../apps/companion/companion.ts");
      const port = 47394;
      const { powerpoint, capture, asked, shown } = await standInPowerPoint();
      const companion = createCompanion({
        version: "9.9.9",
        port,
        origins: [new globalThis.URL(page.url()).origin],
        powerpoint,
        capture,
      });
      await companion.start();
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      const live = panel(page, "Live");
      /** Live's tabs, as their names say, the one on the output marked with *. */
      const liveTabs = () =>
        live
          .getByRole("tab")
          .evaluateAll((ts) =>
            ts.map(
              (t) =>
                `${t.getAttribute("aria-selected") === "true" ? "*" : ""}${t.getAttribute("aria-label")}`,
            ),
          );
      const press = async (key, want, colour, what) => {
        await page.keyboard.press(key);
        await page.waitForTimeout(500);
        expectEqual([await currentLabel(page, "Live"), await shown()], [want, colour], what);
      };
      const opened = () => asked.filter((a) => a.startsWith("show") || a.startsWith("open"));
      try {
        // Live empty, its tabs too
        if (await live.getByRole("button", { name: "Take off" }).isEnabled())
          await live.getByRole("button", { name: "Take off" }).click();
        while (await live.getByRole("tab").count()) {
          // (a tab's × shows on the one on the output, and on one pointed at)
          await live.locator("[data-slot=live-tab]").first().hover();
          await live
            .getByRole("button", { name: /^Close the .* tab$/ })
            .first()
            .click();
        }
        expectEqual(await liveTabs(), [], "no tabs while one kind has gone live, or none");

        // the sermon: PowerPoint plays it, two clicks in
        await tab(page, "Presentations");
        await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
        await output
          .locator('canvas[data-slot=slideshow][data-ready][data-file$="/Animated.pptx"]')
          .waitFor({ state: "attached", timeout: 30_000 });
        await page.getByRole("button", { name: "Go live", exact: true }).click();
        await output.locator("canvas[data-slot=slideshow][data-state=covering]").waitFor();
        await press("ArrowRight", "Slide 1", "red", "its first bullet");
        await press("ArrowRight", "Slide 1", "red", "its second");
        const before = opened();

        // the preacher asks for a verse: it goes live in Words; the sermon waits in Presentations, its show unseen as it was
        await scheduleItem(page, "John 3:16-18").dblclick();
        await output.getByText("For God so loved the world", { exact: false }).first().waitFor();
        await output.waitForFunction(
          () => !document.querySelector("[data-slot=slideshow][data-state=covering]"),
        );
        expectEqual(
          await liveTabs(),
          ["*Words tab: John 3:16-18 (KJV), 1/3", "Presentations tab: Animated, 1/3 · click 2"],
          "two tabs: the verse on the output, the sermon where it was left",
        );
        expectEqual(
          await output.locator('canvas[data-slot=slideshow][data-file$="/Animated.pptx"]').count(),
          1,
          "the sermon's show kept, unseen",
        );
        await page.screenshot({ path: `${out}/live-tabs.png` });
        // another deck in Preview meanwhile: the output keeps the sermon's show rather than opening that one ahead
        await tab(page, "Presentations");
        await page.getByTestId("presentation-item").filter({ hasText: "Drawn" }).click();
        await page.waitForTimeout(800);
        expectEqual(
          await output.locator('canvas[data-slot=slideshow][data-file$="/Animated.pptx"]').count(),
          1,
          "still the sermon's show",
        );

        // Back: the sermon, at its slide and click, its show as it was (not opened or started again)
        await page.keyboard.press("Backspace");
        await output.locator("canvas[data-slot=slideshow][data-state=covering]").waitFor();
        expectEqual(
          [await currentLabel(page, "Live"), await shown()],
          ["Slide 1", "red"],
          "back at its first slide",
        );
        expectEqual(
          await liveTabs(),
          ["Words tab: John 3:16-18 (KJV), 1/3", "*Presentations tab: Animated, 1/3 · click 2"],
          "the sermon's tab on the output",
        );
        await press(
          "ArrowRight",
          "Slide 1",
          "red",
          "its third bullet: the click after the two before the verse",
        );
        await press("ArrowRight", "Slide 2", "green", "then its next slide");
        expectEqual(opened(), before, "PowerPoint wasn't asked to open or start it again");
        // Back again: the verse, where it was
        await page.keyboard.press("Backspace");
        await output.getByText("For God so loved the world", { exact: false }).first().waitFor();
        expectEqual(await currentLabel(page, "Live"), "John 3:16", "the verse again");
        // 2: Presentations; 1: Words
        await page.keyboard.press("2");
        await output.locator("canvas[data-slot=slideshow][data-state=covering]").waitFor();
        expectEqual(await currentLabel(page, "Live"), "Slide 2", "2: the sermon");

        // a picture: Media, a tab of its own, after the others
        await scheduleItem(page, "Vivid Gradient Still.jpg").dblclick();
        await output.waitForFunction(
          () => !document.querySelector("[data-slot=slideshow][data-state=covering]"),
        );
        expectEqual(
          await liveTabs(),
          [
            "Words tab: John 3:16-18 (KJV), 1/3",
            "Presentations tab: Animated, 2/3",
            "*Media tab: Vivid Gradient Still.jpg",
          ],
          "Words, Presentations, Media, in that order",
        );
        // its tab closed: the one before it (the sermon) on the output again
        await live.getByRole("button", { name: "Close the Media tab" }).click();
        await output.locator("canvas[data-slot=slideshow][data-state=covering]").waitFor();
        expectEqual(
          await liveTabs(),
          ["Words tab: John 3:16-18 (KJV), 1/3", "*Presentations tab: Animated, 2/3"],
          "Media closed",
        );
        // the Back button says where it goes
        expectEqual(
          await live.getByRole("button", { name: /^Back/ }).getAttribute("aria-label"),
          "Back to John 3:16-18 (KJV), as it was left (Backspace)",
          "Back names the verse",
        );

        // a strip of slides wider than its panel scrolls sideways with a mouse's wheel (0.22)
        // (its slides, few here, made to overflow it: the strip narrowed)
        const strip = page
          .locator("[data-slot=thumbs][data-layout=strip]")
          .filter({ has: page.locator("[data-testid=slide-thumb]:nth-child(2)") })
          .first();
        await strip.evaluate((el) => {
          el.style.maxWidth = "120px";
          el.scrollLeft = 0;
        });
        expect(
          await strip.evaluate((el) => el.scrollWidth > el.clientWidth),
          "the strip narrower than its slides",
        );
        await strip.hover();
        await page.mouse.wheel(0, 240);
        await page.waitForTimeout(300);
        expect(
          (await strip.evaluate((el) => el.scrollLeft)) > 0,
          "the wheel scrolled the strip sideways",
        );
        await strip.evaluate((el) => (el.style.maxWidth = ""));

        // History: one entry for the sermon, through the verse in its middle; by tab, under Words, Presentations, Media
        const history = page.getByRole("region", { name: "History" });
        if (
          (await history
            .getByRole("button", { name: /^History/ })
            .getAttribute("aria-expanded")) !== "true"
        )
          await history.getByRole("button", { name: /^History/ }).click();
        await history.getByRole("radio", { name: "By tab" }).click();
        const groups = await history
          .locator("[data-slot=history-tab] > span:not([data-slot=filter-count])")
          .allInnerTexts();
        expectEqual(
          groups.map((g) => g.toLowerCase()),
          ["words", "presentations", "media"],
          "grouped under Live's tabs",
        );
        const sermon = history
          .getByRole("group", { name: "Presentations" })
          .getByTestId("history-entry")
          .filter({ hasText: "Animated" });
        expectEqual(
          (await sermon.first().getByTestId("history-slides").innerText()).split(" · ").slice(0, 2),
          ["Slide 1", "Slide 2"],
          "the sermon's entry goes on through the verse",
        );
        // each tab folds away (0.22), and stays so
        const presentations = history.getByRole("button", { name: /^Presentations/ });
        await presentations.click();
        expectEqual(
          await presentations.getAttribute("aria-expanded"),
          "false",
          "Presentations folded",
        );
        expectEqual(
          await history
            .getByRole("group", { name: "Presentations" })
            .getByTestId("history-entry")
            .count(),
          0,
          "its entries hidden",
        );
        expect(
          (await history
            .getByRole("group", { name: "Words" })
            .getByTestId("history-entry")
            .count()) > 0,
          "Words still open",
        );
        expect(
          (
            await page.evaluate(
              () => JSON.parse(localStorage.getItem("presenter.device") ?? "{}").historyFolded,
            )
          )?.includes("presentations"),
          "kept on this computer",
        );
        await presentations.click();
        await history.getByRole("radio", { name: "One list" }).click();
        expectEqual(await history.locator("[data-slot=history-tab]").count(), 0, "one list again");
        await history.getByRole("button", { name: /^History/ }).click();
      } finally {
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
        await companion.stop();
        await page.evaluate(() => dispatchEvent(new Event("focus")));
        await page.waitForTimeout(500);
        // Live's tabs left empty for what follows
        if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
          await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        while (await panel(page, "Live").getByRole("tab").count()) {
          // (a tab's × shows on the one on the output, and on one pointed at)
          await panel(page, "Live").locator("[data-slot=live-tab]").first().hover();
          await panel(page, "Live")
            .getByRole("button", { name: /^Close the .* tab$/ })
            .first()
            .click();
        }
      }
      await tab(page, "Songs");
    },
  ],

  [
    "slide templates, edited in LibreOffice: a built-in one through it as it was, then reset; made by AI (a stand-in here), set as default for a new presentation; taken from a PowerPoint's look; a new one, renamed and deleted with its file",
    async () => {
      await tab(page, "Themes");
      const section = page.getByRole("region", { name: "Slide templates" });
      const titles = () =>
        section.getByTestId("template-card").locator("[data-slot=card-title]").allInnerTexts();
      expectEqual(
        (await titles()).slice(0, 4),
        ["Charcoal", "Paper", "Midnight", "Ember"],
        "the built-in ones",
      );
      const stored = (store) =>
        page.evaluate(async (store) => {
          const db = await new Promise(
            (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
          );
          return new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).getAll().onsuccess = (e) =>
                r(e.target.result)),
          );
        }, store);
      const card = (title) =>
        section
          .getByTestId("template-card")
          .filter({ has: page.getByText(title, { exact: true }) });
      const menu = async (title, entry) => {
        await card(title).hover();
        await card(title)
          .getByRole("button", { name: `Actions for ${title}` })
          .click();
        await page.getByRole("menuitem", { name: entry, exact: true }).click();
      };
      /** The file open in LibreOffice, saved as it is. */
      const saveInOffice = async (name, shot) => {
        const ed = page.getByRole("dialog", { name: `Edit ${name}` });
        const save = ed.getByRole("button", { name: "Save", exact: true });
        await expectEnabled(save, 300_000);
        if (shot) await page.screenshot({ path: `${out}/${shot}.png` });
        await save.click();
        await ed.waitFor({ state: "detached", timeout: 60_000 });
      };
      const templateFilesOf = async (id) =>
        (await stored("media"))
          .filter((m) => m.path.startsWith(`Templates/${id}/`))
          .map((m) => m.path);
      // a template is a PowerPoint file, an example of each kind of slide, edited in LibreOffice; through it, Ember is as it was
      await menu("Ember", "Edit in LibreOffice");
      await saveInOffice("Ember.pptx", "office-template");
      await page.getByText('Saved the template "Ember"', { exact: true }).waitFor();
      await card("Ember").getByText("Built in, edited").waitFor();
      const ember = (await stored("themes")).find((t) => t.id === "template-warm");
      expectEqual(
        Object.keys(ember.frames).sort(),
        ["closing", "point", "quote", "section", "text", "title"],
        "a frame for every kind of slide, from the file",
      );
      expectEqual(
        [
          ember.frames.point.heading.color,
          ember.frames.point.heading.font.split(",")[0].replace(/"/g, ""),
          ember.frames.point.body.color,
        ],
        ["#ffffff", "Inter", "#ece2d9"],
        "its heading and text as designed",
      );
      expectEqual(
        await templateFilesOf("template-warm"),
        ["Templates/template-warm/template.pptx"],
        "its file kept",
      );
      // reset: the design again, its file gone
      page.once("dialog", (d) => d.accept());
      await menu("Ember", "Reset to original");
      await page.getByText('Reset "Ember" to the original').waitFor();
      expectEqual(await templateFilesOf("template-warm"), [], "its file gone with the edit");
      // made by AI from a description
      if (!process.env.E2E_URL) {
        await section.getByRole("button", { name: "Make one with AI…" }).click();
        const dialog = page.getByRole("dialog", { name: "A slide template by AI" });
        await dialog.getByLabel("Describe the look").fill("Gold on maroon, like our banner");
        await dialog.getByRole("button", { name: "Make it" }).click();
        await dialog.getByLabel("Template name").waitFor();
        expectEqual(
          await dialog.getByLabel("Template name").inputValue(),
          "Maroon and gold",
          "named",
        );
        expectEqual(
          await dialog.locator("[data-slot=document-slides] li").count(),
          6,
          "shown on every kind of slide",
        );
        await page.screenshot({ path: `${out}/template-ai.png` });
        await dialog.getByRole("button", { name: "Keep the template" }).click();
        await page.getByText('Saved the template "Maroon and gold"').waitFor();
        const card = section.getByTestId("template-card").filter({ hasText: "Maroon and gold" });
        await card.hover();
        await card.getByRole("button", { name: "Actions for Maroon and gold" }).click();
        await page.getByRole("menuitem", { name: "Set as default" }).click();
        await card.getByText("Default").waitFor();
      }
      // a new presentation starts in the default template, in LibreOffice; kept when saved
      await tab(page, "Presentations");
      await page.getByRole("button", { name: "New presentation" }).first().click();
      const ed = page.getByRole("dialog", { name: "Edit New presentation.pptx" });
      const save = ed.getByRole("button", { name: "Save", exact: true });
      await expectEnabled(save, 300_000);
      await save.click();
      await savedDeck(page, "New presentation", 1);
      await ed.waitFor({ state: "detached" });
      await page.getByTestId("presentation-item").filter({ hasText: "New presentation" }).click();
      // in the default template, and shown as LibreOffice drew it (from the PDF saved with it)
      await page
        .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
        .waitFor();
      if (!process.env.E2E_URL) {
        const made = (await stored("presentations")).find((p) => p.title === "New presentation");
        expectEqual(
          [made.slides[0].background?.color, Boolean(made.slides[0].drawn)],
          ["#5a1020", true],
          "Maroon and gold's title, drawn",
        );
      }
      // a PowerPoint deck's look, as a template, finished in LibreOffice
      const sunday = page.getByTestId("presentation-item").filter({ hasText: "Sunday" });
      await sunday.hover();
      await sunday.getByRole("button", { name: "Actions for Sunday" }).click();
      await page.getByRole("menuitem", { name: "Make a template from its look" }).click();
      await saveInOffice("Sunday look.pptx");
      await page.getByText('Added the template "Sunday look"', { exact: true }).waitFor();
      const look = (await stored("themes")).find((t) => t.title === "Sunday look");
      expectEqual(
        look.frames.point.heading.font.split(",")[0].replace(/"/g, ""),
        "Georgia",
        "its title's font, for the heading",
      );
      await tab(page, "Themes");
      expect((await titles()).includes("Sunday look"), "kept with the templates");
      // a new template: the default one's copy, in LibreOffice; renamed, then deleted with its file
      await section.getByRole("button", { name: "New template" }).click();
      await saveInOffice("New template.pptx");
      await page.getByText('Added the template "New template"', { exact: true }).waitFor();
      const made = (await stored("themes")).find((t) => t.title === "New template");
      expectEqual((await templateFilesOf(made.id)).length, 1, "its file kept");
      page.once("dialog", (d) => d.accept("Youth"));
      await menu("New template", "Rename…");
      await card("Youth").waitFor();
      page.once("dialog", (d) => d.accept());
      await menu("Youth", "Delete");
      await card("Youth").waitFor({ state: "detached" });
      // said once its file is gone too (the card goes first)
      await page.getByText('Deleted the template "Youth"', { exact: true }).waitFor();
      expectEqual(await templateFilesOf(made.id), [], "its file gone with it");
      await tab(page, "Songs");
    },
  ],
];
