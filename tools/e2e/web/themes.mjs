// Web e2e scenarios: building a theme in the editor, editing an imported one, deleting one.
import { expect, expectEqual, out, outputState, ref } from "../lib.mjs";
import { output, page, scheduleItem, tab, themeAction } from "./setup.mjs";

export const scenarios = [
  [
    "builds a theme in the editor and shows it live",
    async () => {
      await tab(page, "Themes");
      await page.getByRole("button", { name: "New song theme" }).click();
      const editor = page.getByRole("form", { name: "Theme editor" });
      await editor.getByLabel("Theme name").fill("E2E Theme");
      await editor.getByLabel("Background", { exact: true }).selectOption("color");
      await editor.getByLabel("Background colour").fill("#224466");
      await editor.getByLabel("Text position").selectOption("lower");
      await editor.getByLabel("Text align").selectOption("left");
      await editor.getByLabel("Text colour").fill("#ffff00");
      await page.screenshot({ path: `${out}/theme-editor.png` });
      await editor.getByRole("button", { name: "Save" }).click();
      await page.getByText('Saved theme "E2E Theme"').waitFor();
      await themeAction(page, "E2E Theme", "Set as default");

      // Alleluia Alleluia (dragged in above) has no theme of its own: it uses the default
      await scheduleItem(page, "Alleluia Alleluia").dblclick();
      await output.getByText("Alleluia", { exact: false }).first().waitFor();
      const look = await output.evaluate(() => {
        const text = document.querySelector(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        );
        const fit = text.querySelector("[data-slot=text-fit]");
        const stage = document.querySelector("[data-slot=stage]").getBoundingClientRect();
        const box = text.getBoundingClientRect();
        return {
          color: getComputedStyle(fit).color,
          align: getComputedStyle(fit).textAlign,
          background: getComputedStyle(
            document.querySelector("[data-slot=track-background] [data-slot=layer]"),
          ).backgroundColor,
          top: +((box.top - stage.top) / stage.height).toFixed(2),
        };
      });
      expectEqual(
        look,
        { color: "rgb(255, 255, 0)", align: "left", background: "rgb(34, 68, 102)", top: 0.62 },
        "the theme on the output",
      );
      expectEqual((await outputState(output)).textOnTop, true, "text visible");
      await output.screenshot({ path: `${out}/output-own-theme.png` });

      // with the credit turned off, the song shows none
      expect((await outputState(output)).caption, "the credit shows");
      await themeAction(page, "E2E Theme", "Edit");
      await editor.getByLabel("Show credit").uncheck();
      await editor.getByRole("button", { name: "Save" }).click();
      await editor.waitFor({ state: "detached" });
      await output.waitForFunction(
        () =>
          !document.querySelector(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=caption]",
          ),
      );
      expectEqual((await outputState(output)).textOnTop, true, "text visible without the credit");
    },
  ],

  [
    "edits an imported theme (kept on re-import); deleting a theme falls back to the default",
    async () => {
      await themeAction(page, "Deep Ocean", "Edit");
      const editor = page.getByRole("form", { name: "Theme editor" });
      await editor.getByLabel("Theme name").fill("Deep Ocean (edited)");
      await editor.getByRole("button", { name: "Save" }).click();
      await page.getByText('Saved theme "Deep Ocean (edited)"').waitFor();
      await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg]);
      await page.getByText(/^demo.v5.ewpck: 223 songs/).waitFor({ timeout: 60_000 });
      await tab(page, "Songs");
      await tab(page, "Themes");
      expect(
        (await page
          .getByTestId("theme-card")
          .filter({ hasText: "Deep Ocean (edited)" })
          .count()) === 1,
        "the edited theme survived the re-import",
      );

      page.once("dialog", (d) => d.accept());
      await themeAction(page, "E2E Theme", "Edit");
      await page.getByRole("button", { name: "Delete theme" }).click();
      await page.getByText('Deleted theme "E2E Theme"').waitFor();
      // the live song had it as the default: it falls back to the built-in black theme
      await output.waitForFunction(
        () =>
          getComputedStyle(document.querySelector("[data-slot=track-background] [data-slot=layer]"))
            .backgroundColor === "rgb(0, 0, 0)",
      );

      // the built-in Default can be edited too (live at once), and reset to how it came
      await themeAction(page, "Default", "Edit");
      const builtIn = page.getByRole("form", { name: "Theme editor" });
      expectEqual(
        await builtIn.getByRole("button", { name: "Delete theme" }).count(),
        0,
        "no Delete for a built-in theme",
      );
      await builtIn.getByLabel("Background colour").fill("#335522");
      await builtIn.getByRole("button", { name: "Save" }).click();
      await builtIn.waitFor({ state: "detached" });
      await output.waitForFunction(
        () =>
          getComputedStyle(document.querySelector("[data-slot=track-background] [data-slot=layer]"))
            .backgroundColor === "rgb(51, 85, 34)",
      );
      page.once("dialog", (d) => d.accept());
      await themeAction(page, "Default", "Reset to original");
      await page.getByText('Reset "Default" to the original').waitFor();
      await output.waitForFunction(
        () =>
          getComputedStyle(document.querySelector("[data-slot=track-background] [data-slot=layer]"))
            .backgroundColor === "rgb(0, 0, 0)",
      );
    },
  ],
];
