// Web e2e scenarios: the songs page on a phone.
import { expect, expectEqual, out, TEST_PASSWORD, watchErrors } from "../lib.mjs";
import {
  accounts,
  browser,
  context,
  errors,
  page,
  songRows,
  stopApi,
  syncNow,
  tab,
  thumbLabels,
  URL,
} from "./setup.mjs";

export const scenarios = [
  [
    "the songs page: every song on a phone, at its own addresses, no sign-in, offline too; signed in, a song added from it",
    async () => {
      // the songs page shows the church's account: here the operator's; on the live site the church's own (only read there)
      const live = Boolean(process.env.E2E_URL);
      let url = `${URL}songs`;
      if (!live) {
        stopApi.setSongsAccount(accounts.get(context));
        await page.getByRole("button", { name: "Settings" }).click();
        const settings = page.getByRole("dialog", { name: "Settings" });
        await settings.getByRole("button", { name: "Account", exact: true }).click();
        url = await settings.getByTestId("songs-link").innerText();
        expect(url.endsWith("/songs"), `the songs page's address: ${url}`);
        await page.keyboard.press("Escape");
      }

      const phone = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const p = await phone.newPage();
      watchErrors(p, errors);
      await p.goto(url);
      await p.getByTestId("choir-song").first().waitFor();
      expectEqual(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        "no sideways scrolling on a phone",
      );
      // a page's files asked for one folder down (as a browser's preload scanner may) are the real ones
      const css = await p.evaluate(() =>
        document.querySelector('link[rel="stylesheet"]').getAttribute("href"),
      );
      const nested = await p.evaluate(
        async (href) =>
          (
            await fetch(new URL(`songs/${href.replace(/^\.\//, "")}`, document.baseURI))
          ).headers.get("content-type"),
        css,
      );
      expect(nested?.startsWith("text/css"), `a stylesheet asked for under /songs/: ${nested}`);
      if (!live) {
        await tab(page, "Songs");
        const library = Number((await page.getByText(/^\d+ songs$/).innerText()).split(" ")[0]);
        expectEqual(
          await p.getByTestId("choir-song").count(),
          library,
          "every song of the library",
        );
        // the collections filter it
        await p
          .getByRole("navigation", { name: "Collections" })
          .getByRole("button", { name: "Advent" })
          .click();
        expectEqual(
          await p.getByTestId("choir-song").locator("span:first-child").allInnerTexts(),
          ["A Mighty Fortress (edited)", "Amazing Grace"],
          "the Advent collection",
        );
        await p.screenshot({ path: `${out}/choir-list.png` });
      }
      // a song has its own address, which a reload keeps
      const first = p
        .getByTestId("choir-song")
        .filter({ hasText: live ? "" : "Amazing Grace" })
        .first();
      const title = await first.locator("span:first-child").innerText();
      await first.click();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
      expect(
        /\/songs\/[^/]+$/.test(new globalThis.URL(p.url()).pathname),
        `the song's address: ${p.url()}`,
      );
      await p.reload();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
      if (!live) {
        expectEqual(
          await p.getByRole("navigation", { name: "Links" }).getByRole("link").count(),
          2,
          "its links",
        );
        await p.screenshot({ path: `${out}/choir-song.png` });
      }
      await p.getByRole("button", { name: "‹ Songs" }).click();
      await p.getByTestId("choir-song").first().waitFor();
      expect(
        new globalThis.URL(p.url()).pathname.endsWith("/songs"),
        `back at the list: ${p.url()}`,
      );
      await p.goBack();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();

      // offline, at a song's own address
      await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 });
      await phone.setOffline(true);
      await p.reload();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
      await p.getByText("Offline: the songs as of", { exact: false }).waitFor();
      await phone.setOffline(false);
      await p.getByRole("button", { name: "‹ Songs" }).click();

      // signed in with the church's account, a song added from the phone reaches the operator
      if (!live) {
        // signing in has its own address, and goes back to the list (0.28)
        await p.getByRole("button", { name: "Sign in to add songs" }).click();
        const signIn = p.getByRole("form", { name: "Sign in" });
        await signIn.waitFor();
        expect(p.url().endsWith("/songs/sign-in"), `signing in: ${p.url()}`);
        await p.getByRole("button", { name: "‹ Songs" }).click();
        await p.getByTestId("choir-song").first().waitFor();
        // adding a song, signed out: its address asks to sign in first, then comes back to it
        await p.goto(`${url}/new`);
        await signIn.waitFor();
        expect(
          p.url().endsWith("/songs/sign-in?redirect=%2Fsongs%2Fnew"),
          `signing in first: ${p.url()}`,
        );
        await signIn.getByLabel("User name").fill(accounts.get(context));
        await signIn.getByLabel("Password").fill(TEST_PASSWORD);
        await signIn.getByRole("button", { name: "Sign in" }).click();
        const form = p.getByRole("form", { name: "Add a song" });
        await form.waitFor();
        expect(p.url().endsWith("/songs/new"), `back to adding: ${p.url()}`);
        await form.getByLabel("Title").fill("Phone Song");
        await form
          .getByLabel(/^Lyrics/)
          .fill("Verse 1\nAdded on a phone\n\nChorus\nSung by the choir");
        await form.getByRole("checkbox", { name: "Advent" }).check();
        await p.screenshot({ path: `${out}/choir-add.png` });
        await form.getByRole("button", { name: "Add the song" }).click();
        await p.getByRole("heading", { name: "Phone Song", level: 1 }).waitFor();
        await syncNow(page);
        await page.getByPlaceholder("Search titles and lyrics").fill("Phone Song");
        await songRows(page).filter({ hasText: "Phone Song" }).waitFor({ timeout: 15_000 });
        await songRows(page).first().click();
        expectEqual(await thumbLabels(page, "Preview"), ["Verse 1", "Chorus"], "its parts");
        await page.getByPlaceholder("Search titles and lyrics").fill("");
        expectEqual(
          await page
            .getByTestId("collection")
            .filter({ hasText: "Advent" })
            .locator("[data-slot=filter-count]")
            .textContent(),
          "3",
          "in the Advent collection",
        );

        // edited from the phone: what the page doesn't show (the tags) is kept
        await p.getByRole("button", { name: "‹ Songs" }).click();
        await p.getByRole("button", { name: "+ Add a song" }).waitFor();
        await p.getByTestId("choir-song").filter({ hasText: "Amazing Grace" }).first().click();
        await p.getByRole("button", { name: "Edit" }).click();
        const editForm = p.getByRole("form", { name: "Edit the song" });
        await editForm.waitFor();
        expect(/\/songs\/[^/]+\/edit$/.test(p.url()), `editing has its own address: ${p.url()}`);
        await editForm.getByLabel("Copyright").fill("Public Domain (1779)");
        await editForm.getByRole("button", { name: "+ Add a link" }).click();
        await editForm.getByLabel("Link 3 label").fill("Choir part");
        await editForm.getByLabel("Link 3 address").fill("example.org/choir-part.mp3");
        await p.screenshot({ path: `${out}/choir-edit.png`, fullPage: true });
        await editForm.getByRole("button", { name: "Save" }).click();
        await p.getByText("Public Domain (1779)", { exact: false }).waitFor();
        expectEqual(
          await p.getByRole("navigation", { name: "Links" }).getByRole("link").count(),
          3,
          "the link added",
        );
        await syncNow(page);
        await page.waitForFunction(
          async () => {
            const db = await new Promise(
              (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
            );
            const all = await new Promise(
              (r) =>
                (db.transaction("songs").objectStore("songs").getAll().onsuccess = (e) =>
                  r(e.target.result)),
            );
            const song = all.find((s) => s.title === "Amazing Grace");
            return (
              song?.copyright === "Public Domain (1779)" &&
              song.tags === "Hymn, Grace" &&
              song.links.length === 3
            );
          },
          null,
          { timeout: 15_000 },
        );
      }
      await phone.close();
    },
  ],
];
