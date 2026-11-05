// Web e2e scenarios: schedule files (ours and EasyWorship's), collections and tags, saved
// schedules, a second computer on the account, drag and drop.
import { readFileSync, writeFileSync } from "node:fs";
import { unzipSync, zipSync } from "fflate";
import { expect, expectEqual, out, ref } from "../lib.mjs";
import {
  accounts,
  browser,
  context,
  mainMenu,
  open,
  openSaved,
  page,
  savedTitles,
  scheduleItem,
  scheduleItems,
  scheduleTitles,
  showSaved,
  songRows,
  songTitles,
  storedSchedule,
  syncNow,
  tab,
  themeCard,
  thumbLabels,
  thumbs,
} from "./setup.mjs";

export const scenarios = [
  [
    "saves the schedule to a file, starts a new one, and opens the file again",
    async () => {
      await page.getByLabel("Schedule title").fill("Sunday Service");
      const before = await scheduleTitles(page);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        mainMenu(page, "Export schedule file…"),
      ]);
      expectEqual(download.suggestedFilename(), "Sunday Service.schedule.json", "file name");
      const file = `${out}/Sunday Service.schedule.json`;
      await download.saveAs(file);
      const saved = JSON.parse(readFileSync(file, "utf8"));
      expectEqual(
        saved.schedule.items.map((i) => i.title),
        before,
        "items in the file",
      );
      // the deleted E2E Test Song is not in the library, so its copy can't be in the file
      expect(
        saved.songs.some((s) => s.title === "Amazing Grace") &&
          !saved.songs.some((s) => s.title === "E2E Test Song"),
        "songs carried in the file",
      );

      await page.getByRole("button", { name: "New schedule" }).click();
      expectEqual(await scheduleTitles(page), [], "a new schedule is empty");
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Untitled schedule",
        "new title",
      );

      await page.setInputFiles('input[aria-label="Open schedule file"]', file);
      await page.getByText('Opened "Sunday Service"').waitFor();
      expectEqual(await scheduleTitles(page), before, "items after opening");
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Sunday Service",
        "title after opening",
      );

      const bad = `${out}/damaged.schedule.json`;
      writeFileSync(bad, "{ not json");
      await page.setInputFiles('input[aria-label="Open schedule file"]', bad);
      await page.getByText("damaged.schedule.json: not a schedule file (not JSON)").waitFor();
      expectEqual(await scheduleTitles(page), before, "a damaged file leaves the schedule alone");
    },
  ],

  [
    "opens an EasyWorship schedule file (experimental, built from the demo's database)",
    async () => {
      // main.db with the presentation schema plus media/, as the binary describes EasyWorship's schedule files
      const pkg = unzipSync(readFileSync(ref.pkg));
      const file = `${out}/From EasyWorship.ewsx`;
      writeFileSync(
        file,
        zipSync({
          "main.db": pkg["Data/PresentationLayouts.db"],
          "media/Sky.jpg": pkg["Resources/Images/Vivid Gradient Still.jpg"],
        }),
      );
      const before = await page.getByLabel("Schedule title").inputValue();
      await page.setInputFiles('input[aria-label="Open schedule file"]', file);
      await page
        .getByText('Opened EasyWorship schedule "From EasyWorship.ewsx": 1 items')
        .waitFor();
      expectEqual(await scheduleTitles(page), ["Introduction"], "items");
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "From EasyWorship",
        "title from the file name",
      );
      await scheduleItem(page, "Introduction").click();
      expectEqual(await thumbLabels(page, "Preview"), ["Slide 1", "Slide 2"], "its slides");
      // a file that isn't one is refused, and the schedule is left as it was
      const bad = `${out}/not-a-schedule.ewsx`;
      writeFileSync(bad, "hello");
      await page.setInputFiles('input[aria-label="Open schedule file"]', bad);
      await page
        .getByText("not-a-schedule.ewsx: not an EasyWorship schedule (not a ZIP file)")
        .waitFor();
      expectEqual(await scheduleTitles(page), ["Introduction"], "unchanged by a bad file");
      // back to the schedule the rest of the run uses; the EasyWorship one stays in the list
      await openSaved(page, before);
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        before,
        "schedule reopened",
      );
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        before,
        "still open after a reload",
      );
    },
  ],

  [
    "a schedule file brings its songs to a computer that lacks them",
    async () => {
      const elsewhere = await browser.newContext();
      const p = await open(elsewhere);
      await p.setInputFiles(
        'input[aria-label="Open schedule file"]',
        `${out}/Sunday Service.schedule.json`,
      );
      await p
        .getByText(/^Opened "Sunday Service": \d+ items, \d+ songs added to the library/)
        .waitFor();
      // its songs come with it; its scripture needs a Bible this library doesn't have
      const file = JSON.parse(readFileSync(`${out}/Sunday Service.schedule.json`, "utf8"));
      const carried = new Set(file.songs.map((s) => s.id));
      const expected = file.schedule.items
        .filter((i) => i.type === "scripture" || (i.type === "song" && !carried.has(i.songId)))
        .map((i) => i.title);
      expect(
        expected.length > 0 && expected.length < file.schedule.items.length,
        "the file has both kinds of item",
      );
      expectEqual(
        await scheduleItems(p)
          .and(p.locator("[data-missing]"))
          .getByTestId("item-title")
          .allInnerTexts(),
        expected,
        "missing items",
      );
      await scheduleItem(p, "Amazing Grace").click();
      expect((await thumbs(p, "Preview").count()) > 0, "Amazing Grace has its slides here");
      await elsewhere.close();
    },
  ],

  [
    "collections and tags filter the songs",
    async () => {
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("");
      await page.getByRole("button", { name: "New collection" }).click();
      await page.getByLabel("Collection name").fill("Christmas");
      await page.getByLabel("Collection name").press("Enter");
      const christmas = page.getByTestId("collection").filter({ hasText: "Christmas" });
      await page.getByText("This collection is empty.").waitFor();
      await page.getByRole("button", { name: "All songs" }).click();
      // a song dragged onto it, another added from its row
      await search.fill("Amazing Grace");
      await songRows(page).first().dragTo(christmas);
      await search.fill("A Mighty Fortress");
      await songRows(page).first().hover();
      await songRows(page)
        .first()
        .getByRole("button", { name: /^Actions for/ })
        .click();
      await page.getByRole("menuitem", { name: "Add to Christmas" }).click();
      await search.fill("");
      await christmas.getByRole("button", { name: /^Christmas/ }).click();
      expectEqual(
        await songTitles(page),
        ["A Mighty Fortress (edited)", "Amazing Grace"],
        "the collection's songs (the first was renamed by an earlier scenario)",
      );
      expectEqual(
        await christmas.locator("[data-slot=filter-count]").textContent(),
        "2",
        "its count",
      );
      // renamed from its menu
      await christmas.hover();
      await christmas.getByRole("button", { name: "Actions for Christmas" }).click();
      await page.getByRole("menuitem", { name: "Rename" }).click();
      await page.getByLabel("Collection name").fill("Advent");
      await page.getByLabel("Collection name").press("Enter");
      await page.getByTestId("collection").filter({ hasText: "Advent" }).waitFor();
      // tags come from the songs
      await songRows(page)
        .filter({ hasText: "Amazing Grace" })
        .getByRole("button", { name: "Edit song" })
        .click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel(/^Tags/).fill("Hymn, Grace");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await page.getByRole("button", { name: "All songs" }).click();
      await page.getByRole("button", { name: /^Hymn/ }).click();
      expectEqual(await songTitles(page), ["Amazing Grace"], "songs tagged Hymn");
      await page.getByRole("button", { name: "All songs" }).click();
      await page.screenshot({ path: `${out}/library-collections.png` });
    },
  ],

  [
    "saved schedules: the list, a copy, a delete",
    async () => {
      const titles = await savedTitles(page);
      expect(
        titles.includes("Sunday Service") && titles.includes("From EasyWorship"),
        `saved schedules listed: ${titles}`,
      );
      const items = await scheduleTitles(page);
      await showSaved(page);
      // (the file opened earlier made a second "Sunday Service")
      await page
        .getByRole("button", { name: "Actions for Sunday Service", exact: true })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Duplicate" }).click();
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Sunday Service (copy)",
        "the copy is open",
      );
      expectEqual(await scheduleTitles(page), items, "the copy's items");
      page.once("dialog", (d) => d.accept());
      await showSaved(page);
      await page.getByRole("button", { name: "Actions for Sunday Service (copy)" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      expect(!(await savedTitles(page)).includes("Sunday Service (copy)"), "the copy is deleted");
      await openSaved(page, "Sunday Service");
      expectEqual(await scheduleTitles(page), items, "the original is untouched");
    },
  ],

  [
    "another computer signed in to the same account has the same library, and they stay in step",
    async () => {
      const other = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      const p = await open(other, accounts.get(context));
      // the library arrives from the server
      await p.getByText("223 songs", { exact: true }).waitFor({ timeout: 60_000 });
      expectEqual(await songRows(p).count(), 223, "songs");
      await openSaved(p, "Sunday Service");
      expectEqual(await scheduleTitles(p), await scheduleTitles(page), "the schedule");
      await p.getByTestId("collection").filter({ hasText: "Advent" }).waitFor({ timeout: 15_000 });
      expectEqual(
        await p.getByTestId("collection").locator("[data-slot=filter-name]").allInnerTexts(),
        ["Advent"],
        "the collections",
      );
      // and the files: a Bible, and a picture
      await scheduleItem(p, "John 3:16-18").click();
      await thumbs(p, "Preview").first().waitFor({ timeout: 30_000 });
      expectEqual(
        await thumbLabels(p, "Preview"),
        ["John 3:16", "John 3:17", "John 3:18"],
        "the passage, from the synced Bible",
      );
      await scheduleItem(p, "Vivid Gradient Still.jpg").click();
      await p.waitForFunction(
        () =>
          [
            ...document.querySelectorAll(
              "[aria-label=Preview] [data-testid=monitor] [data-slot=layer]",
            ),
          ].some((l) => getComputedStyle(l).backgroundImage.startsWith('url("blob:')),
        null,
        { timeout: 30_000 },
      );

      // a song made on one appears on the other; deleted there, it goes here
      await tab(p, "Songs");
      await p.getByRole("button", { name: "New song" }).click();
      const editor = p.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("Synced Song");
      await editor.getByLabel(/^Lyrics/).fill("Verse 1\nMade on the other computer");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await p.getByRole("button", { name: "Sync: Synced" }).waitFor();
      await syncNow(page);
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("Synced Song");
      await songRows(page).filter({ hasText: "Synced Song" }).waitFor({ timeout: 15_000 });
      page.once("dialog", (d) => d.accept());
      await songRows(page)
        .filter({ hasText: "Synced Song" })
        .getByRole("button", { name: "Edit" })
        .click();
      await page.getByRole("button", { name: "Delete song" }).click();
      await search.fill("");
      await page.getByRole("button", { name: "Sync: Synced" }).waitFor();
      await syncNow(p);
      await p.getByPlaceholder("Search titles and lyrics").fill("Synced Song");
      await songRows(p)
        .filter({ hasText: "Synced Song" })
        .waitFor({ state: "detached", timeout: 15_000 });

      // offline, it keeps working and keeps the change; back online, it sends it
      await other.setOffline(true);
      await p.getByRole("button", { name: "New schedule" }).click();
      await p.getByLabel("Schedule title").fill("Planned offline");
      await p.getByRole("button", { name: "Sync: Offline" }).waitFor({ timeout: 15_000 });
      await scheduleItems(p).first().waitFor({ state: "detached" });
      await other.setOffline(false);
      await syncNow(p);
      await p.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 15_000 });
      await syncNow(page);
      await showSaved(page);
      await page
        .getByTestId("saved-schedule")
        .filter({ hasText: "Planned offline" })
        .waitFor({ timeout: 15_000 }); // over the network, a moment
      await page.keyboard.press("Escape");

      // signing out of the web version takes the library off the computer
      await p.getByRole("button", { name: /^Sync:/ }).click();
      await p.getByRole("button", { name: "Sign out" }).click();
      await p.getByRole("form", { name: "Sign in" }).waitFor();
      const left = await p.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const count = (store) =>
          new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).count().onsuccess = (e) =>
                r(e.target.result)),
          );
        return {
          songs: await count("songs"),
          files: await count("files"),
          schedules: localStorage.getItem("presenter.docs.schedules"),
        };
      });
      expectEqual(left, { songs: 0, files: 0, schedules: null }, "what is left after signing out");
      await other.close();
      // the first computer still has it all
      await page.getByRole("button", { name: "Saved schedules" }).waitFor();
      await openSaved(page, "Sunday Service");
    },
  ],

  [
    "drag and drop: reorder, add from the library, apply a theme",
    async () => {
      const item = (title) => scheduleItem(page, title);
      const first = (await scheduleTitles(page))[0];
      await item("Vivid Gradient Still.jpg").dragTo(item(first));
      expectEqual(
        (await scheduleTitles(page)).slice(0, 2),
        ["Vivid Gradient Still.jpg", first],
        "dragged item now first",
      );

      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("Alleluia");
      const second = (await scheduleTitles(page))[1];
      await songRows(page).first().dragTo(item(second));
      expectEqual(
        (await scheduleTitles(page)).slice(1, 3),
        ["Alleluia Alleluia", second],
        "song dropped before the second item",
      );
      await page.getByText("Alleluia Alleluia").first().waitFor();

      // a song theme dragged onto Amazing Grace: its preview turns to Deep Ocean's gradient
      await tab(page, "Themes");
      await themeCard(page, "Deep Ocean").dragTo(item("Amazing Grace"));
      await item("Amazing Grace").click();
      await page.waitForFunction(() =>
        [
          ...document.querySelectorAll(
            "[aria-label=Preview] [data-testid=monitor] [data-slot=layer]",
          ),
        ].some((l) => l.style.background.includes("linear-gradient")),
      );
      const saved = (await storedSchedule(page)).items.find(
        (i) => i.title === "Amazing Grace",
      ).themeId;
      expect(typeof saved === "string" && saved.length > 0, "the theme is saved with the item");

      // things that are not ours (a text drag) are ignored
      const before = await scheduleTitles(page);
      await page.getByTestId("schedule-list").dispatchEvent("drop", {
        dataTransfer: await page.evaluateHandle(() => {
          const d = new DataTransfer();
          d.setData("text/plain", "hello");
          return d;
        }),
      });
      expectEqual(await scheduleTitles(page), before, "a foreign drop changes nothing");
    },
  ],
];
