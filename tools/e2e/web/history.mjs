// Web e2e scenarios: History: what went live, to show again.
import { expect, expectEqual, out } from "../lib.mjs";
import {
  confirmed,
  currentLabel,
  output,
  page,
  press,
  scheduleItem,
  scheduleTitles,
  songRows,
  syncNow,
  tab,
  thumbLabels,
  thumbs,
  URL,
} from "./setup.mjs";

export const scenarios = [
  [
    "history: what went live, under the schedule, to show again: previewed, dragged in, taken live; changed and deleted since",
    async () => {
      await tab(page, "Songs");
      await page.getByRole("button", { name: "New song" }).click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("History Song");
      await editor.getByLabel("Author").fill("E2E Author");
      await editor
        .getByLabel(/^Lyrics/)
        .fill("Verse 1\nFirst words\n\nVerse 2\nSecond words\n\nVerse 3\nThird words");
      await editor.getByRole("button", { name: /^Save/ }).click();
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("History Song");
      await songRows(page).first().dblclick();
      await scheduleItem(page, "History Song").dblclick();
      await output.getByText("First words").waitFor();
      await press(page, "ArrowRight");
      await output.getByText("Second words").waitFor();
      // back to its first slide from Live's thumbnails, and on again: still the same showing
      await thumbs(page, "Live").first().click();
      await output.getByText("First words").waitFor();
      await press(page, "ArrowRight");
      await output.getByText("Second words").waitFor();
      // something else goes live: the entry is complete
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.getByText("Amazing grace", { exact: false }).first().waitFor();

      // the song changes afterwards
      await songRows(page).first().getByRole("button", { name: "Edit song" }).click();
      await editor
        .getByLabel(/^Lyrics/)
        .fill("Verse 1\nChanged words\n\nVerse 2\nSecond words\n\nVerse 3\nThird words");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await page.getByText('Saved "History Song"').waitFor();

      // History, under the schedule: open it
      const history = page.getByRole("region", { name: "History" });
      if (
        (await history.getByRole("button", { name: /^History/ }).getAttribute("aria-expanded")) !==
        "true"
      )
        await history.getByRole("button", { name: /^History/ }).click();
      const entry = history
        .getByTestId("history-entry")
        .filter({
          has: page.getByTestId("history-title").getByText("History Song", { exact: true }),
        })
        .first();
      expectEqual(await entry.getAttribute("data-status"), "changed", "changed since");
      expectEqual(
        await history
          .getByTestId("history-entry")
          .filter({
            has: page.getByTestId("history-title").getByText("History Song", { exact: true }),
          })
          .count(),
        1,
        "one entry for the whole showing, through its slides",
      );
      expectEqual(
        await entry.getByTestId("history-slides").innerText(),
        "Verse 1 · Verse 2",
        "the slides it showed, in order",
      );
      expect(
        (await history.getByTestId("history-entry").filter({ hasText: "Amazing Grace" }).count()) >
          0,
        "Amazing Grace is there too",
      );
      // a click previews it again, as it is now, at the slide it was on last
      await entry.click();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Verse 1", "Verse 2", "Verse 3"],
        "previewed",
      );
      expectEqual(await currentLabel(page, "Preview"), "Verse 2", "at the slide shown last");
      await page.screenshot({ path: `${out}/history.png` });
      // dragged into the schedule
      await entry.dragTo(page.getByTestId("schedule-list"));
      expectEqual((await scheduleTitles(page)).at(-1), "History Song", "dragged into the schedule");

      // deleted since: still there, shown with the words it showed then, not added again
      await search.fill("History Song");
      await songRows(page)
        .first()
        .getByRole("button", { name: /^Actions for/ })
        .click();
      const asked = confirmed(page);
      await page.getByRole("menuitem", { name: "Delete song" }).click();
      await asked;
      await search.fill("");
      const gone = history
        .getByTestId("history-entry")
        .filter({
          has: page.getByTestId("history-title").getByText("History Song", { exact: true }),
        })
        .first();
      // this entry: an older one may already show "deleted"
      await gone
        .and(page.locator("[data-status=deleted]"))
        .waitFor({ timeout: 10_000 })
        .catch(() => {});
      expectEqual(await gone.getAttribute("data-status"), "deleted", "deleted since");
      expect(
        await gone.getByRole("button", { name: "Add to schedule" }).isDisabled(),
        "can't be added again",
      );
      expectEqual(await gone.getAttribute("draggable"), "false", "nor dragged in");
      await gone.dblclick();
      await output.getByText("Second words").waitFor();
      await scheduleItem(page, "Amazing Grace").first().dblclick();

      // kept on the server, for the other computers
      await syncNow(page);
      // (the sync button can already say Synced while the entries are on their way: asked until they arrive)
      let onServer = 0;
      for (let i = 0; i < 30 && onServer < 2; i++) {
        if (i) await page.waitForTimeout(500);
        onServer = await page.evaluate(async () => {
          const a = JSON.parse(localStorage.getItem("presenter.account"));
          let n = 0;
          for (let since = 0, more = true; more; ) {
            const res = await (
              await fetch(new URL(`api/changes?since=${since}`, a.server), {
                headers: { Authorization: `Bearer ${a.token}` },
              })
            ).json();
            n += res.docs.filter(
              (d) => d.store === "history" && d.data?.item.title === "History Song",
            ).length;
            ({ seq: since, more } = res);
          }
          return n;
        });
      }
      // two: the first showing, and the one from showing it again out of the history
      expectEqual(onServer, 2, "its entries on the server");

      // dates: today has it all, yesterday nothing
      const rows = () => history.getByTestId("history-entry").count();
      const all = await rows();
      await history.getByLabel("When").selectOption("today");
      expectEqual(await rows(), all, "everything was shown today");
      await history.getByLabel("When").selectOption("yesterday");
      await history.getByText("Nothing shown matches.").waitFor();
      await history.getByLabel("When").selectOption("date");
      await history.getByLabel("Date").fill(new Date().toLocaleDateString("en-CA"));
      expectEqual(await rows(), all, "today's date, picked");
      await history.getByLabel("When").selectOption("all");
      // one deleted; then all cleared, after asking
      const firstTitle = await history.getByTestId("history-title").first().innerText();
      await history.getByTestId("history-entry").first().hover();
      await history
        .getByTestId("history-entry")
        .first()
        .getByRole("button", { name: "Delete from the history" })
        .click();
      await page.waitForFunction(
        (n) => document.querySelectorAll("[data-testid=history-entry]").length === n,
        all - 1,
      );
      // the entry of what is live: not written back when it leaves Live
      await scheduleItem(page, "A Heart Like Thine").dblclick();
      await page.waitForTimeout(500);
      expectEqual(
        await rows(),
        all,
        `one entry (${firstTitle}) deleted, one added for what went live since`,
      );
      expectEqual(
        await history.getByTestId("history-title").first().innerText(),
        "A Heart Like Thine",
        "the newest",
      );
      const clearing = confirmed(page);
      await history.getByRole("button", { name: "Clear history" }).click();
      expect(
        (await clearing).startsWith(`Clear all ${all} entries of the history?`),
        `it asks first: ${await clearing}`,
      );
      await history.getByText("What goes live is listed here, to show again.").waitFor();
      await syncNow(page);
    },
  ],
];
