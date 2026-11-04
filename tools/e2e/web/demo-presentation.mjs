// Web e2e scenarios: the demo's Introduction edited in LibreOffice, and played with its own
// transitions and auto-advance.
import { expect, expectEqual, out } from "../lib.mjs";
import {
  currentLabel,
  drawnBy,
  expectEnabled,
  output,
  page,
  savedDeck,
  scheduleItem,
  tab,
  thumbLabels,
} from "./setup.mjs";

export const scenarios = [
  [
    "presentations are edited in LibreOffice: the demo's Introduction, written as a PowerPoint file the first time and saved, is as it was, its pictures not copied; a presentation renamed",
    async () => {
      await tab(page, "Presentations");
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
      const family = (font) => (font ?? "Tahoma").split(",")[0].replace(/"/g, "").trim();
      const summary = async () => {
        const p = (await stored("presentations")).find((x) => x.title === "Introduction");
        return {
          source: p.source ?? null,
          slides: p.slides.map((s) => ({
            background: s.background && {
              kind: s.background.kind,
              file: s.background.file ?? null,
              color: s.background.color ?? null,
            },
            texts: s.texts.map((t) => ({
              lines: t.lines,
              fill: t.box.fillOpacity ?? null,
              font: family(t.box.font),
              bold: t.box.bold !== false,
              align: t.box.align,
            })),
            images: s.images.map((i) => i.file),
            transition: s.transition ? `${s.transition.kind} ${s.transition.direction}` : null,
            advanceMs: s.advanceMs ?? null,
          })),
        };
      };
      const was = await summary();
      const mediaBefore = (await stored("media")).map((m) => m.path);
      const intro = page.getByTestId("presentation-item").filter({ hasText: "Introduction" });
      await intro.hover();
      await intro.getByRole("button", { name: "Actions for Introduction" }).click();
      await page.getByRole("menuitem", { name: "Edit in LibreOffice" }).click();
      const dialog = page.getByRole("dialog", { name: "Edit Introduction.pptx" });
      const save = dialog.getByRole("button", { name: "Save", exact: true });
      await expectEnabled(save, 300_000);
      await page.screenshot({ path: `${out}/office-presentation.png` });
      await save.click();
      await savedDeck(page, "Introduction", 2);
      await dialog.waitFor({ state: "detached" });
      const now = await summary();
      expect(
        now.source?.endsWith("/Introduction.pptx"),
        `the PowerPoint file is the presentation's own now: ${now.source}`,
      );
      expectEqual(now.slides, was.slides, "its slides as they were, through LibreOffice");
      // nothing new but the file and LibreOffice's drawing of its slides (not of one with a video), drawn after: its pictures are the library's own
      await drawnBy(page, "Introduction");
      const intro2 = (await stored("presentations")).find((x) => x.title === "Introduction");
      const drawnFiles = intro2.slides.flatMap((s) =>
        s.drawn ? [s.drawn.file, s.drawn.thumb] : [],
      );
      expect(
        intro2.slides.every((s) => Boolean(s.drawn) !== (s.background?.kind === "video")),
        "each slide drawn by LibreOffice, but one with a video",
      );
      expectEqual(
        (await stored("media"))
          .map((m) => m.path)
          .filter((p) => !mediaBefore.includes(p))
          .sort(),
        [now.source, ...drawnFiles].sort(),
        "nothing new but the file and its slides' pictures",
      );

      // renamed (the new presentation from the templates scenario)
      const fresh = page.getByTestId("presentation-item").filter({ hasText: "New presentation" });
      await fresh.hover();
      await fresh.getByRole("button", { name: "Actions for New presentation" }).click();
      page.once("dialog", (d) => d.accept("Welcome night"));
      await page.getByRole("menuitem", { name: "Rename…" }).click();
      await page.getByText('Renamed the presentation "Welcome night"').waitFor();
      await page.getByTestId("presentation-item").filter({ hasText: "Welcome night" }).waitFor();
      await tab(page, "Songs");
    },
  ],

  [
    "presentations: the demo's Introduction with its own transitions and auto-advance, drawn by LibreOffice",
    async () => {
      await tab(page, "Presentations");
      const row = page.getByTestId("presentation-item").filter({ hasText: "Introduction" });
      expectEqual(
        await row.getByTestId("slide-count").innerText(),
        "2 slides",
        "listed with its slide count",
      );
      await page.getByLabel("Transition", { exact: true }).selectOption("none:");
      await row.dblclick();
      await scheduleItem(page, "Introduction").waitFor();
      expectEqual(await thumbLabels(page, "Preview"), ["Slide 1", "Slide 2"], "slides");

      await page.getByRole("button", { name: "Go live", exact: true }).click();
      // the slide's own transition (Cover, 750 ms) runs although the chosen one is None
      await output
        .locator("[data-slot=track-text] [data-slot=track-layer][data-state=leaving]")
        .waitFor({ timeout: 1000 });
      // as LibreOffice drew it (the scenario before edited it there)
      await output.locator("[data-testid=drawn-slide]").first().waitFor();
      await output.waitForTimeout(800);
      await output.screenshot({ path: `${out}/output-presentation.png` });
      // after 5 s it moves on by itself to the second slide
      const shown = Date.now();
      for (let i = 0; i < 80 && (await currentLabel(page, "Live")) !== "Slide 2"; i++)
        await page.waitForTimeout(100);
      const waited = Date.now() - shown;
      expect(waited > 3000, `advanced after its 5 s delay, not at once (${waited} ms)`);
      expectEqual(await currentLabel(page, "Live"), "Slide 2", "Live is on slide 2");
    },
  ],
];
