// Web e2e scenarios: building a schedule and finding it after a reload, previewing its slides, the
// default song theme and one applied to an item.
import { expect, expectEqual } from "../lib.mjs";
import {
  bibleSelect,
  page,
  scheduleItem,
  scheduleItems,
  scheduleTitles,
  songRows,
  tab,
  themeAction,
  thumbLabels,
} from "./setup.mjs";

export const scenarios = [
  [
    "builds a schedule, reorders it and keeps it after a reload",
    async () => {
      const search = page.getByPlaceholder("Search titles and lyrics");
      for (const title of ["Amazing Grace", "A Mighty Fortress Is Our God", "A Heart Like Thine"]) {
        await search.fill(title);
        await songRows(page).filter({ hasText: title }).first().dblclick();
      }
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      await page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse").fill("Jn 3:16-18");
      await page.keyboard.press("Enter");
      await tab(page, "Media");
      await page
        .getByTestId("media-item")
        .filter({ hasText: "Vivid Gradient Still.jpg" })
        .dblclick();
      expectEqual(
        await scheduleTitles(page),
        [
          "Amazing Grace",
          "A Mighty Fortress Is Our God",
          "A Heart Like Thine",
          "John 3:16-18 (KJV)",
          "Vivid Gradient Still.jpg",
        ],
        "schedule",
      );

      const item = (title) => scheduleItem(page, title);
      await item("A Heart Like Thine").hover();
      await item("A Heart Like Thine").getByTitle("Move up").click();
      await item("A Mighty Fortress").hover();
      await item("A Mighty Fortress").getByTitle("Remove").click();
      expectEqual(
        await scheduleTitles(page),
        ["Amazing Grace", "A Heart Like Thine", "John 3:16-18 (KJV)", "Vivid Gradient Still.jpg"],
        "after move and remove",
      );

      await page.reload();
      await scheduleItems(page).first().waitFor();
      expectEqual(
        await scheduleTitles(page),
        ["Amazing Grace", "A Heart Like Thine", "John 3:16-18 (KJV)", "Vivid Gradient Still.jpg"],
        "after reload",
      );
    },
  ],

  [
    "previews an item's slides with labels",
    async () => {
      await scheduleItem(page, "A Heart Like Thine").click();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Chorus 1", "Verse 1", "Verse 2", "Verse 3", "Verse 4"],
        "slide labels",
      );
      await scheduleItem(page, "John 3:16-18").click();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["John 3:16", "John 3:17", "John 3:18"],
        "verse labels",
      );
    },
  ],

  [
    "sets a default song theme and applies another to one item",
    async () => {
      await tab(page, "Themes");
      await themeAction(page, "Fall Skies 1", "Set as default");
      await scheduleItem(page, "A Heart Like Thine").click();
      await themeAction(page, "Cobalt Abyss", "Apply to selected item");
      await page.reload();
      await scheduleItems(page).first().waitFor();
      await tab(page, "Themes");
      // the cards draw once the library has loaded
      await page
        .getByTestId("theme-card")
        .and(page.locator("[data-default]"))
        .filter({ hasText: "Fall Skies 1" })
        .waitFor({ timeout: 10_000 })
        .catch(() => {});
      expect(
        (await page
          .getByTestId("theme-card")
          .and(page.locator("[data-default]"))
          .filter({ hasText: "Fall Skies 1" })
          .count()) === 1,
        "default song theme survives a reload",
      );
    },
  ],
];
