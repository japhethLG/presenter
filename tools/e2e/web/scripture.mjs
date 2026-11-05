// Web e2e scenarios: other Bibles, scripture by its words, the picker; the media tab; the fit
// sweeps (songs, long passages); a Zefania Bible.
import { ZEFANIA } from "../../../packages/core/test/zefaniaSample.ts";
import { expect, expectEqual, out, overflowingText } from "../lib.mjs";
import {
  bibleSelect,
  output,
  page,
  panel,
  scheduleItem,
  songRows,
  songTitles,
  tab,
  thumbLabels,
  thumbs,
} from "./setup.mjs";

export const scenarios = [
  [
    "scripture: other Bibles, one-chapter books, bad references",
    async () => {
      await tab(page, "Scripture");
      const input = page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse");
      await bibleSelect(page).selectOption({ label: "Reina-Valera Antigua" });
      await input.fill("Juan 3:16");
      await page.keyboard.press("Enter");
      await scheduleItem(page, "Juan 3:16 (RVA)").dblclick();
      await output.getByText("Porque de tal manera amó Dios al mundo").waitFor();
      await bibleSelect(page).selectOption({ label: "King James Version" });
      await input.fill("Jude 3");
      expectEqual(await thumbLabels(page, "Preview"), ["Jude 1:3"], "Jude 3 means verse 3");
      await input.fill("John 99:1");
      await page.getByText("Not a passage in this Bible.").waitFor();
      expect(
        await page
          .getByRole("tabpanel")
          .getByRole("button", { name: "Add to schedule" })
          .isDisabled(),
        "can't add a bad reference",
      );
    },
  ],

  [
    "scripture by its words (0.23): the verses found, the words in a row first; previewed, opened in their chapter; accents not counting",
    async () => {
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      const input = page.getByLabel("Reference", { exact: true });
      await input.fill("having your conversation honest");
      const found = page.getByTestId("verse-found");
      await found.first().waitFor();
      expect(
        /Peter 2:12$/.test(await found.first().locator("[data-slot=verse-result-ref]").innerText()),
        `1 Peter 2:12 first: ${await found.first().innerText()}`,
      );
      expectEqual(
        (await found.first().locator("mark").allInnerTexts()).slice(0, 4),
        ["Having", "your", "conversation", "honest"],
        "the words marked (each time they come)",
      );
      await found.first().locator("[data-slot=verse-result-main]").click();
      expect(/Peter 2:12$/.test((await thumbLabels(page, "Preview"))[0]), "previewed");
      await found
        .first()
        .getByRole("button", { name: /^Open .* in its chapter$/ })
        .click();
      expect(
        /Peter 2:12$/.test(await input.inputValue()),
        "opened in its chapter: the reference typed",
      );
      await page
        .getByRole("group", { name: "Verses", exact: true })
        .getByRole("button", { name: "13", exact: true })
        .waitFor();
      // without the accents, in another Bible
      await bibleSelect(page).selectOption({ label: "Reina-Valera Antigua" });
      await input.fill("tal manera amo dios");
      expect(
        /Juan 3:16$/.test(await found.first().locator("[data-slot=verse-result-ref]").innerText()),
        `Juan 3:16: ${await found.first().innerText()}`,
      );
      await input.fill("zzqx words no verse has");
      await page.getByText("No verse in Reina-Valera Antigua has these words.").waitFor();
      await bibleSelect(page).selectOption({ label: "King James Version" });
      await input.fill("");
    },
  ],

  [
    "scripture picker: a book, a chapter, then a range of verses",
    async () => {
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      const group = (name) => page.getByRole("group", { name, exact: true });
      await group("Books")
        .getByRole("button", { name: /^Psalms?$/ })
        .click();
      await group("Chapters").getByRole("button", { name: "23", exact: true }).click();
      expectEqual(
        (await thumbLabels(page, "Preview")).length,
        6,
        "the whole of Psalm 23 previewed",
      );
      await group("Verses").getByRole("button", { name: "2", exact: true }).click();
      await group("Verses")
        .getByRole("button", { name: "4", exact: true })
        .click({ modifiers: ["Shift"] });
      expect(
        /^Psalms? 23:2-4$/.test(await page.getByLabel("Reference", { exact: true }).inputValue()),
        "shift-click makes a range",
      );
      const labels = await thumbLabels(page, "Preview");
      expect(
        labels.length === 3 && labels[0].endsWith("23:2") && labels[2].endsWith("23:4"),
        `verses 2 to 4 previewed: ${labels}`,
      );
      expectEqual(
        await group("Verses").getByRole("button", { pressed: true }).allInnerTexts(),
        ["2", "3", "4"],
        "the range is marked",
      );
    },
  ],

  [
    "typing a reference (0.29): a space or another mark between chapter and verse, a book's name a letter wrong; a book's name and a song's title completed inline, Tab takes it, a deletion puts it away",
    async () => {
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      const input = page.getByLabel("Reference", { exact: true });
      for (const [typed, label] of [
        ["genesis 1 1", "Genesis 1:1"],
        ["genisis 1.2", "Genesis 1:2"],
        ["jn 3 16", "John 3:16"],
        ["rom 8 28 to 29", "Romans 8:28"],
      ]) {
        await input.fill(typed);
        expectEqual((await thumbLabels(page, "Preview"))[0], label, `${typed}, previewed`);
      }
      await page.keyboard.press("Enter");
      await scheduleItem(page, "Romans 8:28-29 (KJV)").waitFor();

      // the rest of a book's name, greyed after what is typed; Tab takes it and stays in the box
      const rest = page.locator("[data-slot=completion]");
      await input.fill("");
      await input.pressSequentially("rev");
      expectEqual(await rest.innerText(), "elation", "the rest of the book's name");
      await page
        .locator("[data-slot=library-toolbar]")
        .first()
        .screenshot({ path: `${out}/completion-reference.png` });
      await page.keyboard.press("Tab");
      expectEqual(await input.inputValue(), "Revelation ", "Tab takes it");
      expect(
        await input.evaluate((el) => el === document.activeElement),
        "the box keeps the focus",
      );
      await input.pressSequentially("21 4");
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Revelation 21:4"],
        "then the chapter and verse",
      );
      // a few letters several books begin with: the one most often read
      await input.fill("");
      await input.pressSequentially("jo");
      expectEqual(await rest.innerText(), "hn", "jo: John");
      await page.keyboard.press("Backspace");
      expectEqual(await rest.count(), 0, "a deletion puts it away");
      await input.fill("");

      // a song's title
      await tab(page, "Songs");
      const search = page.getByLabel("Search songs");
      await search.pressSequentially("a heart");
      await rest.waitFor();
      await page
        .locator("[data-slot=library-toolbar]")
        .first()
        .screenshot({ path: `${out}/completion-song.png` });
      await page.keyboard.press("ArrowRight");
      const title = await search.inputValue();
      expect(
        title.startsWith("A Heart ") && (await songTitles(page)).includes(title),
        `→ takes a song's title: ${title}`,
      );
      await search.fill("");
    },
  ],

  [
    "media: pictures and videos apart",
    async () => {
      await tab(page, "Media");
      const all = await page.getByTestId("media-item").count();
      await page.getByRole("radio", { name: "Videos" }).click();
      const videos = await page.getByTestId("media-item").allInnerTexts();
      expect(
        videos.length > 0 && videos.length < all && videos.every((v) => v.includes("Video")),
        `videos only: ${videos.length} of ${all}`,
      );
      await page.getByRole("radio", { name: "Pictures" }).click();
      expectEqual(await page.getByTestId("media-item").count(), all - videos.length, "pictures");
      await page.getByRole("radio", { name: "All" }).click();
      // video thumbnails show a frame from a second in (not the black first frame of a fade-in)
      await page.waitForFunction(
        () => {
          const vs = [...document.querySelectorAll("[data-testid=media-item] video")];
          return (
            vs.length > 0 && vs.every((v) => v.readyState >= 2 && v.currentTime > 0 && !v.seeking)
          );
        },
        null,
        { timeout: 10_000 },
      );
      await page.screenshot({ path: `${out}/library-media.png` });
    },
  ],

  [
    "fit sweep: every demo song's slides fit their text boxes",
    async () => {
      // Preview every song in the library (with the default video theme) and check
      // each thumbnail and the large preview: no text may overflow its box.
      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("");
      const rows = songRows(page);
      const count = await rows.count();
      const bad = [];
      for (let i = 0; i < count; i++) {
        await rows.nth(i).click();
        await page.waitForTimeout(30);
        // not vacuous: the preview and each slide's thumbnail render text boxes
        const boxes = await panel(page, "Preview").locator("[data-slot=text-fit]").count();
        const shown = await thumbs(page, "Preview").count();
        expect(shown > 0 && boxes > shown, `song ${i}: ${shown} thumbnails, ${boxes} text boxes`);
        const over = await overflowingText(page);
        if (over.length)
          bad.push(`${await rows.nth(i).getByTestId("song-title").innerText()}: ${over[0]}`);
      }
      expectEqual(bad, [], "songs with overflowing text");
    },
  ],

  [
    "fit sweep: long passages fit (Esther 8:9, Psalm 119)",
    async () => {
      await tab(page, "Scripture");
      const input = page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse");
      for (const r of ["Esther 8:9", "Psalm 119", "Rev 22"]) {
        await input.fill(r);
        await thumbs(page, "Preview").first().waitFor();
        expectEqual(await overflowingText(page), [], `${r}: overflowing text`);
      }
      await page.screenshot({ path: `${out}/operator.png` });
    },
  ],

  [
    "imports a free Bible (Zefania XML) and finds passages by Cebuano or English names",
    async () => {
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "cebuano.xml",
        mimeType: "text/xml",
        buffer: Buffer.from(ZEFANIA),
      });
      await page.getByText("cebuano.xml: Cebuano Ang Biblia (Bugna Version)").waitFor();
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "Cebuano Ang Biblia (Bugna Version)" });
      const input = page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse");
      await input.fill("Juan 3:16-17");
      await thumbs(page, "Preview").first().waitFor();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Juan 3:16", "Juan 3:17"],
        "by the Cebuano name",
      );
      await input.fill("Psalm 23:1");
      await page.waitForFunction(
        () =>
          document.querySelector("[aria-label=Preview] [data-testid=slide-label]")?.textContent ===
          "Mga Salmo 23:1",
      );
      // it is kept (and synced) like any Bible: still there after a reload
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      await tab(page, "Scripture");
      // the library's Bibles are opened as it loads
      await bibleSelect(page)
        .locator("option", { hasText: "Cebuano Ang Biblia (Bugna Version)" })
        .waitFor({ state: "attached", timeout: 30_000 });
      await bibleSelect(page).selectOption({ label: "King James Version" });

      // the default Bible (Settings, Bible): the Scripture tab opens on it
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("button", { name: "Bible", exact: true }).click();
      await settings
        .getByLabel("Default Bible")
        .selectOption({ label: "Cebuano Ang Biblia (Bugna Version)" });
      await settings.getByRole("button", { name: "Close" }).click();
      await tab(page, "Songs");
      await tab(page, "Scripture");
      const picked = () => bibleSelect(page).evaluate((s) => s.selectedOptions[0].textContent);
      expectEqual(
        await picked(),
        "Cebuano Ang Biblia (Bugna Version)",
        "the Scripture tab opens on the default Bible",
      );
      expect(await page.getByText("Default", { exact: true }).isVisible(), "marked as the default");
      // another made the default from its menu
      await bibleSelect(page).selectOption({ label: "King James Version" });
      expect(
        !(await page.getByText("Default", { exact: true }).isVisible()),
        "the King James isn't the default yet",
      );
      await page.getByRole("button", { name: "Bible actions" }).click();
      await page.getByRole("menuitem", { name: "Set as default" }).click();
      await page.getByText("Default", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await settings.getByRole("button", { name: "Bible", exact: true }).click();
      expectEqual(
        await settings
          .getByLabel("Default Bible")
          .evaluate((s) => s.selectedOptions[0].textContent),
        "King James Version",
        "Settings says so too",
      );
      await settings.getByRole("button", { name: "Close" }).click();
      await tab(page, "Songs");
    },
  ],
];
