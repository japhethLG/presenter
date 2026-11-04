// Web e2e scenarios: an output window opened late; writing a song, editing an imported one,
// deleting one that is scheduled and live.
import { expect, expectEqual, out, outputState, ref, watchErrors } from "../lib.mjs";
import {
  declined,
  errors,
  LIVE_NOTE,
  output,
  page,
  panel,
  press,
  pressedModes,
  scheduleItem,
  shared,
  songRows,
  songTitles,
  tab,
} from "./setup.mjs";

export const scenarios = [
  [
    "an output window opened later shows what is live",
    async () => {
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.close();
      const [late] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Open output" }).click(),
      ]);
      watchErrors(late, errors);
      await late.getByText("Amazing grace how sweet the sound").waitFor();
      shared.output = late;
    },
  ],

  [
    "writes a new song in the editor; typing there leaves the output alone",
    async () => {
      // what the shortcuts would change (a background video may finish starting meanwhile)
      const shown = async () => {
        const { text, caption, layers } = await outputState(output);
        return { text, caption, layers };
      };
      // settled first: no transition running, and the same twice in a row
      await output.waitForFunction(
        () =>
          !document.querySelector("[data-state=leaving]") &&
          [...document.querySelectorAll("video")].every((v) => v.readyState >= 2),
      );
      let before = await shown();
      for (let i = 0; i < 20; i++) {
        await output.waitForTimeout(250);
        const again = await shown();
        if (JSON.stringify(again) === JSON.stringify(before)) break;
        before = again;
      }
      await tab(page, "Songs");
      await page.getByRole("button", { name: "New song" }).click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("E2E Test Song");
      await editor.getByLabel("Author").fill("Test Author");
      const lyrics = editor.locator("textarea");
      // b, c, l, space and Enter are live-output shortcuts everywhere else
      await lyrics.pressSequentially(
        "Verse 1\nbe clear, let it be\nline two\n\nChorus\nsing it loud\n\nsecond chorus slide",
      );
      expectEqual(await shown(), before, "output after typing in the lyrics box");
      expectEqual(await pressedModes(page).count(), 0, "no Black/Clear/Logo toggled");
      expectEqual(
        await editor.getByTestId("slide-label").allInnerTexts(),
        ["Verse 1", "Chorus", "Chorus"],
        "editor preview slides",
      );
      // the editor takes the library's place: Live stays in view, and the shortcuts
      // work there too once the focus is out of the fields
      expect(
        (await panel(page, "Live").isVisible()) &&
          (await page.getByTestId("schedule-list").isVisible()),
        "Live and the schedule in view while editing",
      );
      await page.evaluate(() => document.activeElement?.blur());
      await press(page, "b");
      await output.waitForFunction(
        () =>
          !document.querySelector(
            "[data-slot=stage] [data-slot=layer], [data-slot=stage] [data-slot=text-box]",
          ),
      );
      await press(page, "b");
      await output
        .locator(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        )
        .waitFor();
      await page.screenshot({ path: `${out}/song-editor.png` });
      await editor.getByRole("button", { name: "Save" }).click();
      await editor.waitFor({ state: "detached" });

      await page.getByPlaceholder("Search titles and lyrics").fill("sing it loud");
      await songRows(page).filter({ hasText: "E2E Test Song" }).dblclick();
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      await output.getByText("be clear, let it be").waitFor();
      expect((await outputState(output)).caption.includes("Test Author"), "credit from the editor");
    },
  ],

  [
    "edits an imported song; the edit survives a reload and a re-import",
    async () => {
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("A Mighty Fortress");
      await songRows(page).first().hover();
      await songRows(page).first().getByRole("button", { name: "Edit" }).click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("A Mighty Fortress (edited)");
      await editor.getByRole("button", { name: "Save" }).click();
      // "Saved" appears once IndexedDB has the song (a reload before that would abort the write)
      await page.getByText('Saved "A Mighty Fortress (edited)"').waitFor();
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      await page.getByPlaceholder("Search titles and lyrics").fill("Mighty Fortress");
      await page.getByText("A Mighty Fortress (edited)").waitFor();
      await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg]);
      await page
        .getByText("demo.v5.ewpck: 223 songs (1 edited here kept)")
        .waitFor({ timeout: 60_000 });
      await page.getByPlaceholder("Search titles and lyrics").fill("Mighty Fortress");
      expectEqual(
        await songTitles(page),
        ["A Mighty Fortress (edited)"],
        "the edit survived the re-import",
      );
    },
  ],

  [
    "deleting a scheduled, live song marks its item missing",
    async () => {
      // the live window was reloaded above: reopen the output and take the new song live again
      await scheduleItem(page, "E2E Test Song").dblclick();
      await output.getByText("be clear, let it be").waitFor();
      await scheduleItem(page, "E2E Test Song").click();
      await panel(page, "Preview").getByRole("button", { name: "Edit song" }).click();
      // while it is live, the question says deleting takes it off the output
      const asked = declined(page);
      await page.getByRole("button", { name: "Delete song" }).click();
      expect((await asked).includes(LIVE_NOTE), `the question says it is live: ${await asked}`);
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.getByText("Amazing grace", { exact: false }).first().waitFor();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete song" }).click();
      await page.getByRole("form", { name: "Song editor" }).waitFor({ state: "detached" });
      await scheduleItem(page, "E2E Test Song").and(page.locator("[data-missing]")).waitFor();
    },
  ],
];
