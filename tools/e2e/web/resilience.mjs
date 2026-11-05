// Web e2e scenarios: records from a newer version, and the app offline.
import { readFileSync, writeFileSync } from "node:fs";
import { expect, expectEqual, out, root, watchErrors } from "../lib.mjs";
import {
  browser,
  confirmed,
  errors,
  open,
  openSaved,
  output,
  page,
  scheduleItem,
  songRows,
  syncNow,
  tab,
  thumbs,
  URL,
} from "./setup.mjs";

export const scenarios = [
  [
    "records from a newer version: an unknown item type is shown, not a crash; unknown fields survive an edit; more stores mean a fresh fetch",
    async () => {
      // what a newer version would have synced: a schedule with an item type this one doesn't know, a song with fields it doesn't know
      await page.evaluate(async () => {
        const a = JSON.parse(localStorage.getItem("presenter.account"));
        const now = Date.now();
        const res = await fetch(new URL("api/docs", a.server), {
          method: "POST",
          headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            docs: [
              {
                store: "schedules",
                id: "from-newer",
                updated: now,
                data: {
                  id: "from-newer",
                  title: "From a newer version",
                  updated: now,
                  items: [
                    { id: "n1", type: "countdown", title: "Five minute countdown", minutes: 5 },
                    {
                      id: "n2",
                      type: "scripture",
                      bibleId: "KJV",
                      passage: "John 3:16",
                      title: "John 3:16 (KJV)",
                    },
                  ],
                },
              },
              {
                store: "songs",
                id: "future-song",
                updated: now,
                data: {
                  id: "future-song",
                  title: "Future Song",
                  author: "",
                  copyright: "",
                  administrator: "",
                  ccli: "",
                  tags: "",
                  sections: [{ label: "Verse 1", lines: ["Made by a newer version"] }],
                  links: [{ label: "Recording", url: "https://example.org/x" }],
                  futureField: 7,
                },
              },
            ],
          }),
        });
        if (!res.ok) throw new Error(`posting: ${res.status}`);
      });
      await syncNow(page);
      await openSaved(page, "From a newer version");
      const countdown = scheduleItem(page, "Five minute countdown");
      expectEqual(
        await countdown.getAttribute("data-newer"),
        "true",
        "marked as from a newer version",
      );
      expect(
        (await countdown.getAttribute("title")).includes("newer version of Presenter"),
        "and says so",
      );
      await countdown.click();
      await countdown.dblclick();
      expectEqual(await thumbs(page, "Preview").count(), 0, "nothing to preview");
      await scheduleItem(page, "John 3:16 (KJV)").dblclick();
      await output.getByText("For God so loved the world", { exact: false }).waitFor();
      // the song's unknown fields stay through an edit here
      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("Future Song");
      await songRows(page).first().getByRole("button", { name: "Edit song" }).click();
      await page
        .getByRole("form", { name: "Song editor" })
        .getByLabel("Title")
        .fill("Future Song (edited)");
      await page
        .getByRole("form", { name: "Song editor" })
        .getByRole("button", { name: /^Save/ })
        .click();
      await page.getByText('Saved "Future Song (edited)"').waitFor();
      const kept = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const song = await new Promise(
          (r) =>
            (db.transaction("songs").objectStore("songs").get("future-song").onsuccess = (e) =>
              r(e.target.result)),
        );
        return { links: song.links, futureField: song.futureField };
      });
      expectEqual(
        kept,
        { links: [{ label: "Recording", url: "https://example.org/x" }], futureField: 7 },
        "fields this version doesn't know",
      );
      await page.getByPlaceholder("Search titles and lyrics").fill("");
      // a version that knows more stores than the one that last fetched starts from the beginning
      await page.evaluate(() =>
        localStorage.setItem("presenter.cursorStores", JSON.stringify("songs,themes")),
      );
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      await page.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 15_000 });
      expect(
        (
          await page.evaluate(() => JSON.parse(localStorage.getItem("presenter.cursorStores")))
        ).includes("collections"),
        "fetched again with today's stores",
      );
      await openSaved(page, "Sunday Service");
    },
  ],

  [
    "offline: after the tab is closed, the app opens without internet, and so do the output and stage windows",
    async () => {
      const computer = await browser.newContext();
      const p = await open(computer);
      await p.getByRole("button", { name: "New song" }).click();
      const editor = p.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("Offline Song");
      await editor.getByLabel(/^Lyrics/).fill("Verse 1\nSung without the internet");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await syncNow(p);
      // the offline copy is in place once it is in charge of the page
      await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 });
      await p.close();

      await computer.setOffline(true);
      const q = await computer.newPage();
      watchErrors(q, errors);
      await q.goto(URL);
      await q.getByTestId("topbar").waitFor();
      await songRows(q).filter({ hasText: "Offline Song" }).waitFor();
      await q.getByRole("button", { name: "Sync: Offline" }).waitFor({ timeout: 15_000 });
      await songRows(q).first().dblclick();
      // taken live, the output opens with it; the stage display by its button
      const opened = { output: q.waitForEvent("popup"), stage: null };
      await scheduleItem(q, "Offline Song").dblclick();
      for (const [button, page] of [
        ["Open output", "output"],
        ["Open stage display", "stage"],
      ]) {
        const [popup] = opened[page]
          ? [await opened[page]]
          : await Promise.all([
              q.waitForEvent("popup"),
              q.getByRole("button", { name: button }).click(),
            ]);
        await popup.getByText("Sung without the internet").first().waitFor();
        expect(
          new globalThis.URL(popup.url()).pathname.endsWith(`/${page}`),
          `the ${page} window: ${popup.url()}`,
        );
        await popup.screenshot({ path: `${out}/offline-${page}.png` });
        await popup.close();
      }
      expectEqual(
        await q.getByRole("button", { name: "Update ready" }).count(),
        0,
        "no update offered: this is the newest",
      );
      await computer.setOffline(false);
      await q.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 30_000 });

      // a new build: offered, never forced; pressed, it asks first (a song is live), then loads it
      if (!process.env.E2E_URL) {
        const sw = `${root}apps/web/dist/sw.js`;
        const original = readFileSync(sw, "utf8");
        try {
          writeFileSync(
            sw,
            original.replace(/^const VERSION = "(\w+)";/, 'const VERSION = "$1-next";'),
          );
          await q.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
          await q.getByRole("button", { name: "Update ready" }).waitFor({ timeout: 30_000 });
          expect(
            (await q.evaluate(() => caches.keys())).some((k) => k.endsWith("-next")),
            "the new build is fetched beside the old one",
          );
          const asked = confirmed(q);
          await Promise.all([
            q.waitForEvent("load"),
            q.getByRole("button", { name: "Update ready" }).click(),
          ]);
          expect(
            (await asked).includes("takes what is live off the output"),
            `it asks first: ${await asked}`,
          );
          await q.getByTestId("topbar").waitFor();
          expectEqual(
            await q.getByRole("button", { name: "Update ready" }).count(),
            0,
            "the new build is in charge",
          );
          expectEqual(
            (await q.evaluate(() => caches.keys())).filter((k) => k.startsWith("presenter-"))
              .length,
            1,
            "the old copy is gone",
          );
        } finally {
          writeFileSync(sw, original);
        }
      }
      await computer.close();
    },
  ],
];
