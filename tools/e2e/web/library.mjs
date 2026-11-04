// Web e2e scenarios: an empty start, importing (a profile, an older library, the demo, Bibles),
// what isn't importable, song search.
import { existsSync, readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { expect, expectEqual, ref, TEST_PASSWORD } from "../lib.mjs";
import {
  accounts,
  bibleSelect,
  browser,
  context,
  leaveAsks,
  NO_COMPANION,
  open,
  page,
  PROFILE_MEDIA,
  PROFILE_THEMES,
  scheduleItem,
  scheduleTitles,
  shared,
  songRows,
  songTitles,
  tab,
  thumbLabels,
  URL,
} from "./setup.mjs";

export const scenarios = [
  [
    "starts empty without errors",
    async () => {
      const empty = await browser.newContext();
      const p = await open(empty);
      expect(
        await p.getByText("No songs yet").isVisible(),
        "the empty song library explains how to import",
      );
      await tab(p, "Scripture");
      expect(
        await p.getByText("No Bibles yet").isVisible(),
        "the empty scripture tab explains how to import",
      );
      expectEqual(await leaveAsks(p), false, "closing the tab with nothing live doesn't ask");
      await empty.close();
    },
  ],

  [
    "imports an EasyWorship profile folder",
    async () => {
      if (!existsSync(ref.profile))
        return console.log("      (skipped: no reference/profile snapshot)");
      const fresh = await browser.newContext();
      const p = await open(fresh);
      await p.setInputFiles('input[aria-label="Import profile folder"]', ref.profile);
      await p.getByText(/^Default: 223 songs/).waitFor({ timeout: 90_000 });
      expectEqual(await songRows(p).count(), 223, "songs listed");
      await tab(p, "Media");
      expectEqual(
        await p.getByTestId("media-item").count(),
        PROFILE_MEDIA,
        "images and videos listed",
      );
      await tab(p, "Themes");
      expectEqual(
        await p.getByTestId("theme-card").count(),
        PROFILE_THEMES + 2,
        "song and scripture themes, plus the two defaults",
      );
      await fresh.close();
    },
  ],

  [
    "a library stored by the earlier version (before accounts) is kept and goes to the account",
    async () => {
      const old = await browser.newContext();
      // the earlier layout, written from a blank page of the same origin (the app must not run first)
      const pkg = unzipSync(readFileSync(ref.pkg));
      await old.route(`${URL}seed.html`, (r) =>
        r.fulfill({ contentType: "text/html", body: "<!doctype html><title>seed</title>" }),
      );
      await old.route(`${URL}seed/kjv.ewb`, (r) =>
        r.fulfill({ body: readFileSync(ref.bibles[0]) }),
      );
      await old.route(`${URL}seed/old.jpg`, (r) =>
        r.fulfill({
          contentType: "image/jpeg",
          body: Buffer.from(pkg["Resources/Images/Vivid Gradient Still.jpg"]),
        }),
      );
      const seed = await old.newPage();
      await seed.goto(`${URL}seed.html`);
      await seed.evaluate(async () => {
        const bytes = new Uint8Array(await (await fetch("seed/kjv.ewb")).arrayBuffer());
        const blob = await (await fetch("seed/old.jpg")).blob();
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open("presenter", 2);
          req.onupgradeneeded = () => {
            for (const [name, keyPath] of [
              ["songs", "id"],
              ["themes", "id"],
              ["presentations", "id"],
              ["bibles", "id"],
              ["media", "path"],
              ["kv", null],
            ])
              req.result.createObjectStore(name, keyPath ? { keyPath } : undefined);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const tx = db.transaction(["songs", "bibles", "media"], "readwrite");
        tx.objectStore("songs").put({
          id: "old-song",
          title: "Old Hymn",
          author: "",
          copyright: "",
          administrator: "",
          ccli: "",
          tags: "",
          sections: [{ label: "Verse 1", lines: ["Kept from before accounts"] }],
        });
        tx.objectStore("bibles").put({
          id: "KJV",
          name: "King James Version",
          abbrev: "KJV",
          bytes,
        });
        tx.objectStore("media").put({ path: "Images/Old.jpg", blob });
        await new Promise((r) => (tx.oncomplete = r));
        db.close();
        localStorage.setItem(
          "presenter.schedule",
          JSON.stringify({
            title: "Old Plan",
            items: [
              { id: "o1", type: "song", songId: "old-song", title: "Old Hymn" },
              {
                id: "o2",
                type: "scripture",
                bibleId: "KJV",
                passage: "Jn 3:16",
                title: "Jn 3:16 (KJV)",
              },
              { id: "o3", type: "media", path: "Images/Old.jpg", title: "Old.jpg" },
            ],
          }),
        );
        localStorage.setItem("presenter.settings", JSON.stringify({ logo: "Images/Old.jpg" }));
      });
      await seed.close();

      const p = await open(old);
      expectEqual(
        await p.getByLabel("Schedule title").inputValue(),
        "Old Plan",
        "the schedule it had open",
      );
      expectEqual(await scheduleTitles(p), ["Old Hymn", "Jn 3:16 (KJV)", "Old.jpg"], "its items");
      // (items show as missing until the library has loaded)
      await p.waitForFunction(() => !document.querySelector("[data-missing]"), null, {
        timeout: 30_000,
      });
      await scheduleItem(p, "Jn 3:16").click();
      expectEqual(await thumbLabels(p, "Preview"), ["John 3:16"], "the Bible works");
      await scheduleItem(p, "Old.jpg").click();
      await p.waitForFunction(() =>
        [
          ...document.querySelectorAll(
            "[aria-label=Preview] [data-testid=monitor] [data-slot=layer]",
          ),
        ].some((l) => getComputedStyle(l).backgroundImage.startsWith('url("blob:')),
      );
      expectEqual(await songTitles(p), ["Old Hymn"], "the song");
      await tab(p, "Media");
      await p
        .getByTestId("media-item")
        .filter({ hasText: "Old.jpg" })
        .getByText("Logo", { exact: true })
        .waitFor(); // the logo setting
      // and the server has it all now
      await p.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 30_000 });
      const { token } = await (
        await fetch(`${URL}api/login`, {
          method: "POST",
          body: JSON.stringify({ name: accounts.get(old), password: TEST_PASSWORD }),
        })
      ).json();
      const { docs } = await (
        await fetch(`${URL}api/changes?since=0`, { headers: { Authorization: `Bearer ${token}` } })
      ).json();
      const stores = docs
        .filter((d) => d.data)
        .map((d) => d.store)
        .sort();
      expectEqual(
        stores,
        ["bibles", "media", "schedules", "settings", "songs"],
        "records on the server",
      );
      const hashes = docs
        .filter((d) => d.store === "bibles" || d.store === "media")
        .map((d) => d.data.hash);
      const { missing } = await (
        await fetch(`${URL}api/files/missing`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ hashes }),
        })
      ).json();
      expectEqual(missing, [], "files the server lacks");
      await old.close();
    },
  ],

  [
    "imports the demo package and three Bibles",
    async () => {
      shared.context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      // the live site reaching the companion on this computer: Chrome's "local network access", allowed as a user would
      if (process.env.E2E_URL)
        await context.grantPermissions(["local-network-access"], {
          origin: new globalThis.URL(process.env.E2E_URL).origin,
        });
      shared.page = await open(context);
      // never a companion this computer may be running (it would play presentations in its PowerPoint): one scenario runs its own
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        NO_COMPANION,
      );
      await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg, ...ref.bibles]);
      await page.getByText("RVA.ewb:").waitFor({ timeout: 90_000 });
      await songRows(page).first().waitFor();
      expectEqual(await songRows(page).count(), 223, "songs listed");
      // the flow below checks content, so it runs without transitions; one scenario tests them
      await page.getByLabel("Transition", { exact: true }).selectOption("none:");
      await tab(page, "Media");
      expectEqual(await page.getByTestId("media-item").count(), 9, "images and videos listed");
      await tab(page, "Themes");
      // 25 song + 25 scripture themes from the package, plus the built-in default of each
      expectEqual(
        await page.getByTestId("theme-card").count(),
        52,
        "song and scripture themes listed",
      );
      await tab(page, "Scripture");
      const bibles = await bibleSelect(page).locator("option").allInnerTexts();
      expectEqual(bibles.length, 3, "Bible count");
      expect(
        bibles.includes("King James Version") && bibles.includes("Reina-Valera Antigua"),
        `Bibles offered: ${bibles}`,
      );
    },
  ],

  [
    "rejects files it can't import",
    async () => {
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hi"),
      });
      await page
        .getByText(
          "notes.txt: not a picture, video, Word or PDF document, PowerPoint file (.pptx), EasyWorship package (.ewpck) or Bible (.ewb, Zefania .xml)",
        )
        .waitFor();
    },
  ],

  [
    "searches song titles, then lyrics",
    async () => {
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("mighty fortress");
      expectEqual(await songTitles(page), ["A Mighty Fortress Is Our God"], "title search");
      await search.fill("blessed jesus");
      expect(
        (await songTitles(page)).includes("A Heart Like Thine"),
        "lyrics search finds A Heart Like Thine",
      );
      // punctuation doesn't matter, in the search or the song
      await search.fill("A heart, like thine!");
      expectEqual(await songTitles(page), ["A Heart Like Thine"], "search without punctuation");
      await search.fill("zzzz no such song");
      expectEqual(await songRows(page).count(), 0, "no match");
    },
  ],
];
