// Web e2e scenarios: adding pictures, a theme's picture background, deleting (live things,
// pictures, presentations, Bibles, songs, themes), a name reused.
import { expect, expectEqual, out } from "../lib.mjs";
import {
  accounts,
  bibleSelect,
  BLUE,
  browser,
  colourIn,
  confirmed,
  context,
  declined,
  GREEN,
  LIVE_NOTE,
  mediaAction,
  mediaCard,
  open,
  output,
  page,
  picture,
  png,
  RED,
  scheduleItem,
  scheduleTitles,
  shared,
  songRows,
  songTitles,
  stopApi,
  syncNow,
  tab,
  themeAction,
  themeCard,
  themesDefault,
} from "./setup.mjs";

export const scenarios = [
  [
    "adds pictures from the computer: by its button, dropped on the tab, or imported; a name taken by another file gets a number",
    async () => {
      await tab(page, "Media");
      const before = await page.getByTestId("media-item").count();
      const add = (files) =>
        page.setInputFiles('input[aria-label="Add pictures and videos"]', files);
      await add(picture("E2E Red.png", RED));
      await mediaCard(page, "E2E Red.png").waitFor();
      await page.getByText("Added 1 picture", { exact: true }).waitFor();
      // the same file under the same name is already here; another file of that name is kept apart
      await add(picture("E2E Red.png", RED));
      await add(picture("E2E Red.png", BLUE));
      await mediaCard(page, "E2E Red (2).png").waitFor();
      expectEqual(
        await page.getByTestId("media-item").count(),
        before + 2,
        "one new card for each new file",
      );
      expectEqual(await colourIn(mediaCard(page, "E2E Red.png")), RED, "the first file");
      expectEqual(
        await colourIn(mediaCard(page, "E2E Red (2).png")),
        BLUE,
        "the second file, under its own name",
      );
      // dropped from the computer onto the tab
      await page.evaluate(
        (bytes) => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(bytes)], "E2E Dropped.png", { type: "image/png" }));
          const tabPanel = document.querySelector("[role=tabpanel] > *");
          for (const type of ["dragenter", "dragover", "drop"])
            tabPanel.dispatchEvent(
              new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }),
            );
        },
        [...png(GREEN)],
      );
      await mediaCard(page, "E2E Dropped.png").waitFor();
      // or imported with the other files
      await page.setInputFiles(
        'input[aria-label="Import files"]',
        picture("E2E Imported.png", GREEN, 40, 20),
      );
      await mediaCard(page, "E2E Imported.png").waitFor();
      // what can't be shown is refused
      await add({ name: "hymn.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3") });
      await page
        .getByText("hymn.mp3: not a picture or video this app can show", { exact: false })
        .waitFor();
      await page.screenshot({ path: `${out}/library-media-added.png` });
    },
  ],

  [
    "a theme's background: a picture added in the theme editor or picked from the library, shown live",
    async () => {
      await tab(page, "Themes");
      const wasDefault = await page
        .getByTestId("theme-card")
        .and(page.locator("[data-default]"))
        .first()
        .locator("[data-slot=card-title]")
        .innerText();
      await page.getByRole("button", { name: "New song theme" }).click();
      const editor = page.getByRole("form", { name: "Theme editor" });
      await editor.getByLabel("Theme name").fill("E2E Picture Theme");
      await editor.getByLabel("Background", { exact: true }).selectOption("image");
      expectEqual(
        await editor.getByTestId("picked-file").innerText(),
        "No picture chosen",
        "nothing chosen yet",
      );
      expect(
        await editor.getByRole("button", { name: /^Save/ }).isDisabled(),
        "it can't be saved without its picture",
      );
      await editor
        .locator('input[aria-label="Add a background picture"]')
        .setInputFiles(picture("E2E Green.png", GREEN, 64, 36));
      await editor.getByTestId("picked-file").filter({ hasText: "E2E Green.png" }).waitFor();
      // or one of the library's
      await editor.getByRole("button", { name: "Choose…" }).click();
      await editor
        .getByRole("group", { name: "Library pictures" })
        .getByRole("button", { name: "E2E Red (2).png" })
        .click();
      expectEqual(
        await editor.getByTestId("picked-file").innerText(),
        "E2E Red (2).png",
        "picked from the library",
      );
      await page.screenshot({ path: `${out}/theme-editor-picture.png` });
      await editor.getByRole("button", { name: "Choose…" }).click();
      await editor
        .getByRole("group", { name: "Library pictures" })
        .getByRole("button", { name: "E2E Green.png" })
        .click();
      await editor.getByRole("button", { name: /^Save/ }).click();
      await page.getByText('Saved theme "E2E Picture Theme"').waitFor();
      await themeAction(page, "E2E Picture Theme", "Set as default");
      await scheduleItem(page, "Alleluia Alleluia").dblclick();
      await output.getByText("Alleluia", { exact: false }).first().waitFor();
      expectEqual(
        await colourIn(output.locator("[data-slot=track-background]")),
        GREEN,
        "the picture behind the song on the output",
      );
      await output.screenshot({ path: `${out}/output-picture-theme.png` });

      // a new theme from the media tab starts with the picture
      await tab(page, "Media");
      await mediaAction(page, "E2E Red.png", "New scripture theme with it");
      expectEqual(
        await editor.getByLabel("Theme name").inputValue(),
        "E2E Red",
        "named after the picture",
      );
      expectEqual(
        await editor.getByTestId("picked-file").innerText(),
        "E2E Red.png",
        "its background",
      );
      await editor.getByRole("button", { name: "Cancel" }).click();
      await editor.waitFor({ state: "detached" });
      shared.themesDefault = wasDefault;
    },
  ],

  [
    "deletes: what is live only when asked (it comes off the output); a picture, a presentation (its file kept, then deleted too), a Bible, several songs, a theme; another computer follows",
    async () => {
      // what is live, or behind it: the question says so, and No keeps it
      await tab(page, "Media");
      let live = declined(page);
      await mediaAction(page, "E2E Green.png", "Delete");
      expect((await live).includes(LIVE_NOTE), `the background of what is live: ${await live}`);
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("Alleluia Alleluia");
      await songRows(page)
        .first()
        .getByRole("button", { name: /^Actions for/ })
        .click();
      live = declined(page);
      await page.getByRole("menuitem", { name: "Delete song" }).click();
      expect((await live).includes(LIVE_NOTE), `a live song: ${await live}`);

      // a picture: the question says what uses it; the logo goes with it
      await tab(page, "Media");
      await mediaAction(page, "E2E Imported.png", "Set as logo");
      let asked = confirmed(page);
      await mediaAction(page, "E2E Imported.png", "Delete");
      expect(
        (await asked).includes("It is the logo."),
        `the question mentions the logo: ${await asked}`,
      );
      await mediaCard(page, "E2E Imported.png").waitFor({ state: "detached" });
      expectEqual(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem("presenter.docs.settings")).main.data.logo ?? null,
        ),
        null,
        "no logo left",
      );
      await mediaAction(page, "Echo Morph Still.jpg", "Set as logo");
      asked = confirmed(page);
      await mediaAction(page, "E2E Red (2).png", "Delete");
      await asked;
      await mediaCard(page, "E2E Red (2).png").waitFor({ state: "detached" });

      // a presentation, with the pictures only it had
      await tab(page, "Presentations");
      const sunday = page.getByTestId("presentation-item").filter({ hasText: "Sunday" });
      await sunday.hover();
      await sunday.getByRole("button", { name: "Actions for Sunday" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      // asked whether to keep its file: kept, in Media, under Documents
      const asking = page.getByRole("dialog", { name: 'Delete the presentation "Sunday"' });
      await asking.getByText("Sunday.pptx").waitFor();
      await asking.getByRole("button", { name: "Delete, keep the file" }).click();
      await page
        .getByText(
          'Deleted the presentation "Sunday"; "Sunday.pptx" is kept in Media, under Documents',
        )
        .waitFor();
      await sunday.waitFor({ state: "detached" });
      const pptxMedia = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const all = await new Promise(
          (r) =>
            (db.transaction("media").objectStore("media").getAll().onsuccess = (e) =>
              r(e.target.result)),
        );
        return all
          .filter(
            (m) =>
              m.path.startsWith("PowerPoint/pptx-Sunday.pptx/") ||
              m.path.startsWith("Documents/pptx-Sunday.pptx/"),
          )
          .map((m) => m.path);
      });
      expectEqual(pptxMedia, [], "the presentation's pictures and its own copy went with it");
      await tab(page, "Media");
      await page
        .getByRole("radiogroup", { name: "Show" })
        .getByRole("radio", { name: "Documents" })
        .click();
      const kept = page.getByTestId("file-item").filter({ hasText: "Sunday.pptx" });
      await kept.hover();
      await kept.getByRole("button", { name: "Actions for Sunday.pptx" }).click();
      await page.getByRole("menuitem", { name: "Import it again…" }).click();
      const again = page.getByRole("dialog", { name: "Import Sunday.pptx" });
      await again.waitFor();
      await again.getByRole("button", { name: "Cancel" }).click();
      await kept.hover();
      await kept.getByRole("button", { name: "Actions for Sunday.pptx" }).click();
      asked = confirmed(page);
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await asked;
      await kept.waitFor({ state: "detached" });
      await page
        .getByRole("radiogroup", { name: "Show" })
        .getByRole("radio", { name: "All" })
        .click();

      // a Bible: not while a passage from it is live
      await scheduleItem(page, "Juan 3:16 (RVA)").dblclick();
      await output.getByText("Porque de tal manera amó Dios al mundo").waitFor();
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "Reina-Valera Antigua" });
      const deleteBible = async () => {
        await page.getByRole("button", { name: "Bible actions" }).click();
        await page.getByRole("menuitem", { name: "Delete Reina-Valera Antigua" }).click();
      };
      live = declined(page);
      await deleteBible();
      expect((await live).includes(LIVE_NOTE), `a live passage from it: ${await live}`);
      await scheduleItem(page, "Alleluia Alleluia").dblclick();
      asked = confirmed(page);
      await deleteBible();
      expect(
        (await asked).includes("It is in a schedule"),
        `the question mentions the schedule: ${await asked}`,
      );
      await page.getByText('Deleted the Bible "Reina-Valera Antigua"').waitFor();
      expect(
        !(await bibleSelect(page).locator("option").allInnerTexts()).includes(
          "Reina-Valera Antigua",
        ),
        "gone from the list",
      );
      expect(
        (await scheduleItem(page, "Juan 3:16 (RVA)").getAttribute("title"))?.startsWith("Missing"),
        "its schedule item is marked missing",
      );

      // several songs at once: a range, less one
      await tab(page, "Songs");
      await search.fill("lord");
      const titles = await songTitles(page);
      expect(
        titles.length >= 3 && !titles.includes("Alleluia Alleluia"),
        `songs to pick from: ${titles}`,
      );
      await songRows(page).nth(0).click();
      await songRows(page)
        .nth(2)
        .click({ modifiers: ["Shift"] });
      expectEqual(
        await page.getByTestId("selected-count").innerText(),
        "3 selected",
        "a shift-click range",
      );
      await page
        .getByRole("toolbar", { name: "Selected songs" })
        .getByRole("button", { name: "Add to schedule" })
        .click();
      expectEqual(
        (await scheduleTitles(page)).slice(-3),
        titles.slice(0, 3),
        "all three added to the schedule, in order",
      );
      await songRows(page)
        .nth(1)
        .click({ modifiers: ["ControlOrMeta"] });
      expectEqual(
        await page.getByTestId("selected-count").innerText(),
        "2 selected",
        "a ⌘/ctrl-click takes one out",
      );
      asked = confirmed(page);
      await page
        .getByRole("toolbar", { name: "Selected songs" })
        .getByRole("button", { name: "Delete" })
        .click();
      expect((await asked).startsWith("Delete 2 songs?"), `the question: ${await asked}`);
      await page.getByText("Deleted 2 songs", { exact: true }).waitFor();
      const left = await songTitles(page);
      expect(
        !left.includes(titles[0]) && !left.includes(titles[2]) && left.includes(titles[1]),
        `the two are gone: ${left}`,
      );
      await search.fill("");
      const deletedSongs = [titles[0], titles[2]];

      // a theme, from its card
      await tab(page, "Themes");
      await themeAction(page, "Deep Ocean (edited)", "Duplicate");
      await page
        .getByRole("form", { name: "Theme editor" })
        .getByRole("button", { name: /^Save/ })
        .click();
      await page.getByText('Saved theme "Deep Ocean (edited) (copy)"').waitFor();
      asked = confirmed(page);
      await themeAction(page, "Deep Ocean (edited) (copy)", "Delete");
      await asked;
      await themeCard(page, "Deep Ocean (edited) (copy)").waitFor({ state: "detached" });
      await themeAction(page, themesDefault, "Set as default");

      // another computer on the account: the deletes reached it, and the added pictures with their files
      await syncNow(page);
      const other = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      const p = await open(other, accounts.get(context));
      await tab(page, "Songs");
      const songCount = await page.getByText(/^\d+ songs$/).innerText();
      await p.getByText(songCount, { exact: true }).waitFor({ timeout: 60_000 });
      for (const t of deletedSongs)
        expectEqual(
          await songRows(p)
            .filter({ has: p.getByText(t, { exact: true }) })
            .count(),
          0,
          `${t} deleted there too`,
        );
      await tab(p, "Media");
      await mediaCard(p, "E2E Red.png").waitFor({ timeout: 30_000 });
      expectEqual(
        await colourIn(mediaCard(p, "E2E Red.png")),
        RED,
        "an added picture, its file from the server",
      );
      expectEqual(await mediaCard(p, "E2E Red (2).png").count(), 0, "a deleted picture");
      await tab(p, "Presentations");
      expectEqual(
        await p.getByTestId("presentation-item").filter({ hasText: "Sunday" }).count(),
        0,
        "the deleted presentation",
      );
      await tab(p, "Scripture");
      await bibleSelect(p).waitFor();
      expect(
        !(await bibleSelect(p).locator("option").allInnerTexts()).includes("Reina-Valera Antigua"),
        "the deleted Bible",
      );
      await other.close();
    },
  ],

  [
    "a picture deleted and added again under its name shows the new file",
    async () => {
      await tab(page, "Media");
      expectEqual(
        await colourIn(mediaCard(page, "E2E Red.png")),
        RED,
        "the old file, shown here before",
      );
      const asked = confirmed(page);
      await mediaAction(page, "E2E Red.png", "Delete");
      await asked;
      await mediaCard(page, "E2E Red.png").waitFor({ state: "detached" });
      await page.setInputFiles(
        'input[aria-label="Add pictures and videos"]',
        picture("E2E Red.png", BLUE),
      );
      await mediaCard(page, "E2E Red.png").waitFor();
      expectEqual(await colourIn(mediaCard(page, "E2E Red.png")), BLUE, "the new file on its card");
      await mediaCard(page, "E2E Red.png").dblclick();
      await scheduleItem(page, "E2E Red.png").dblclick();
      await output.waitForFunction(() => !document.querySelector("[data-state=leaving]"));
      expectEqual(
        await colourIn(output.locator("[data-slot=track-background]")),
        BLUE,
        "and on the output",
      );
      await scheduleItem(page, "Alleluia Alleluia").dblclick();

      // deleted, the server cleaned (here without its day's wait), and the same file added again in this
      // session: it goes back to the server, and another computer gets it
      if (stopApi) {
        const again = confirmed(page);
        await mediaAction(page, "E2E Red.png", "Delete");
        await again;
        await mediaCard(page, "E2E Red.png").waitFor({ state: "detached" });
        await syncNow(page);
        const cleaned = stopApi.cleanFiles({ graceMs: 0 });
        expect(
          cleaned.deleted.files > 0,
          `the server deleted the files no record names: ${JSON.stringify(cleaned)}`,
        );
        await page.setInputFiles(
          'input[aria-label="Add pictures and videos"]',
          picture("E2E Red.png", BLUE),
        );
        await mediaCard(page, "E2E Red.png").waitFor();
        await syncNow(page);
        const other = await browser.newContext();
        const p = await open(other, accounts.get(context));
        await tab(p, "Media");
        await p.waitForFunction(
          () =>
            [...document.querySelectorAll("[data-testid=media-item]")].some((c) =>
              c.textContent.includes("E2E Red.png"),
            ),
          null,
          { timeout: 30_000 },
        );
        // the file arrives after the record: its picture shows once it is fetched
        await mediaCard(p, "E2E Red.png")
          .locator("[data-slot=layer]")
          .and(p.locator('[style*="url("]'))
          .first()
          .waitFor({ timeout: 60_000 });
        expectEqual(
          await colourIn(mediaCard(p, "E2E Red.png")),
          BLUE,
          "on another computer, fetched from the server",
        );
        await other.close();
      }
      await tab(page, "Songs");
    },
  ],
];
