// Web e2e scenarios: the planner, and one presenting window per browser.
import { expect, expectEqual, out, outputState, signInIfAsked, watchErrors } from "../lib.mjs";
import {
  accounts,
  browser,
  context,
  errors,
  open,
  openSaved,
  output,
  page,
  panel,
  press,
  pressedModes,
  scheduleItem,
  scheduleTitles,
  songRows,
  syncNow,
  thumbLabels,
  URL,
} from "./setup.mjs";

/** Where a page is, from the site's root: "plan", "sign-in?redirect=…". */
const at = (page) => {
  const u = new globalThis.URL(page.url());
  return u.pathname.slice(new globalThis.URL(URL).pathname.length) + u.search;
};

export const scenarios = [
  [
    "sign-in first (0.28): the planner's address, signed out, asks to sign in and comes back to it; signed in, sign-in goes on; another site's address isn't followed",
    async () => {
      const c = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await c.newPage();
      watchErrors(p, errors);
      // where to come back to: the address as the browser has it (/presenter/plan on the site)
      const plan = encodeURIComponent(`${new globalThis.URL(URL).pathname}plan`);
      await p.goto(`${URL}plan`);
      await p.getByRole("form", { name: "Sign in" }).waitFor();
      expectEqual(at(p), `sign-in?redirect=${plan}`, "the sign-in page's address");
      await p.getByRole("heading", { name: "Presenter · Planner" }).waitFor();
      await signInIfAsked(p, accounts.get(context));
      await p.getByText("Planner", { exact: true }).waitFor();
      expectEqual(at(p), "plan", "back at the planner, signed in");
      // signed in already, sign-in's address goes where it was going
      await p.goto(`${URL}sign-in?redirect=${plan}`);
      await p.getByText("Planner", { exact: true }).waitFor();
      expectEqual(at(p), "plan", "sign-in, signed in: on to the planner");
      // never to another site, whatever the address says
      for (const elsewhere of ["//example.com/plan", "https://example.com/"]) {
        await p.goto(`${URL}sign-in?redirect=${encodeURIComponent(elsewhere)}`);
        await p.getByTestId("topbar").waitFor();
        expectEqual(at(p), "", `${elsewhere}: the operator instead`);
      }
      await c.close();
    },
  ],
  [
    "the planner: the schedule and library without Live; its song and note reach the operator; it leaves the output alone",
    async () => {
      // in the operator's own browser first: it must not speak to the output
      const before = await outputState(output);
      const sameBrowser = await context.newPage();
      watchErrors(sameBrowser, errors);
      await sameBrowser.goto(`${URL}plan`);
      await sameBrowser.getByTestId("topbar").waitFor();
      await sameBrowser.waitForTimeout(500);
      expectEqual(
        (await outputState(output)).text,
        before.text,
        "the output, untouched by a planner in the same browser",
      );
      await sameBrowser.close();

      // a pastor's computer
      const pastor = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const p = await open(pastor, accounts.get(context), { path: "plan" });
      await p.getByText("Planner", { exact: true }).waitFor();
      for (const [what, n] of [
        [p.getByRole("button", { name: "Go live" }), "Go live"],
        [p.getByRole("button", { name: "Open output" }), "Output"],
        [p.getByRole("button", { name: "Alerts" }), "Alerts"],
        [panel(p, "Live"), "Live"],
      ])
        expectEqual(await what.count(), 0, `no ${n} in the planner`);
      await p.waitForFunction(
        () => document.querySelectorAll("[data-testid=song-row]").length > 100,
        null,
        { timeout: 60_000 },
      );
      await openSaved(p, "Sunday Service");
      await p.getByPlaceholder("Search titles and lyrics").fill("A Mighty Fortress");
      await songRows(p).first().dblclick();
      await p.getByPlaceholder("Search titles and lyrics").fill("");
      // live keys do nothing here; a double-click previews
      await p.evaluate(() => document.activeElement?.blur());
      await p.keyboard.press("b");
      await scheduleItem(p, "Amazing Grace").dblclick();
      expect((await thumbLabels(p, "Preview")).includes("Verse 1"), "previewed, not taken live");
      // a Preview slide double-clicked: chosen, and nothing goes live, no output window opens (0.24)
      const pagesBefore = pastor.pages().length;
      await panel(p, "Preview").getByTestId("slide-thumb").nth(1).dblclick();
      await p.waitForTimeout(800);
      expectEqual(pastor.pages().length, pagesBefore, "no output window opened");
      expectEqual(
        await panel(p, "Preview").getByTestId("slide-thumb").nth(1).getAttribute("aria-current"),
        "true",
        "the slide chosen in Preview",
      );
      // what only the operator has use for isn't here: the History, the shortcuts, the companion, most of Settings
      for (const [what, n] of [
        [p.getByRole("region", { name: "History" }), "History"],
        [p.getByRole("button", { name: "Keyboard shortcuts" }), "the shortcuts button"],
      ])
        expectEqual(await what.count(), 0, `no ${n} in the planner`);
      await p.getByRole("button", { name: "Main menu" }).click();
      const menuItems = await p.getByRole("menuitem").allInnerTexts();
      expect(
        !menuItems.some((m) => /Companion app|Keyboard shortcuts/.test(m)),
        `the main menu: ${menuItems.join(" | ")}`,
      );
      await p.keyboard.press("Escape");
      await p.getByRole("button", { name: "Settings", exact: true }).click();
      expectEqual(
        await p
          .getByRole("navigation", { name: "Settings sections" })
          .getByRole("button")
          .allInnerTexts(),
        ["Account", "Bible", "Appearance"],
        "the planner's Settings",
      );
      await p
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Close" })
        .click();
      // a note for whoever runs the service
      await scheduleItem(p, "Amazing Grace").hover();
      await scheduleItem(p, "Amazing Grace").getByRole("button", { name: "Add a note" }).click();
      await scheduleItem(p, "Amazing Grace")
        .getByRole("textbox", { name: "Note" })
        .fill("Skip verse 3");
      await scheduleItem(p, "Amazing Grace").getByRole("textbox", { name: "Note" }).press("Enter");
      expectEqual(
        await scheduleItem(p, "Amazing Grace").getByTestId("item-note").innerText(),
        "Skip verse 3",
        "the note",
      );
      await p.screenshot({ path: `${out}/planner.png` });
      await syncNow(p);

      // the operator gets both, and is told
      await syncNow(page);
      await page
        .getByText('"Sunday Service" was changed on another computer')
        .waitFor({ timeout: 15_000 });
      await scheduleItem(page, "Amazing Grace")
        .getByTestId("item-note")
        .filter({ hasText: "Skip verse 3" })
        .waitFor();
      expectEqual(
        (await scheduleTitles(page)).at(-1),
        "A Mighty Fortress (edited)",
        "the song the pastor added",
      );
      expectEqual(
        await pressedModes(page).count(),
        0,
        "the planner's key presses reached nothing here",
      );
      await pastor.close();
    },
  ],

  [
    "one presenting window per browser (0.25): a second shows what the first does, takes over where it is, and hands back when closed",
    async () => {
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.getByText("Amazing grace how").first().waitFor();
      expectEqual(
        await page.getByTestId("presenting-note").count(),
        0,
        "the first window presents",
      );
      const second = await context.newPage();
      watchErrors(second, errors);
      await second.goto(URL);
      await second.getByTestId("topbar").waitFor();
      await second.getByTestId("presenting-note").waitFor();
      // it shows what's live there, and can't go live or open the output
      await panel(second, "Live").getByText("Amazing Grace").first().waitFor();
      expect(
        await second.getByRole("button", { name: "Go live" }).isDisabled(),
        "Go live off in the second",
      );
      expect(
        await second.getByRole("button", { name: /^(Open|Close) output$/ }).isDisabled(),
        "Output off in the second",
      );
      expect(
        await panel(second, "Live").getByRole("button", { name: "Next slide" }).isDisabled(),
        "Live's own controls off in the second",
      );
      await panel(second, "Live").getByTestId("slide-thumb").nth(2).click();
      await second.waitForTimeout(300);
      expect(
        !(await output.getByText("Through many dangers").count()),
        "a Live slide clicked in the second changed nothing",
      );
      // the first moves on: the second follows
      await press(page, "ArrowRight");
      await output.getByText("taught my heart to fear").first().waitFor();
      await panel(second, "Live")
        .locator("[data-testid=slide-thumb][aria-current=true]")
        .getByText("Verse 2")
        .waitFor();
      const history = await page.evaluate(
        async () =>
          await new Promise((r) => {
            const q = indexedDB.open("presenter");
            q.onsuccess = () => {
              const t = q.result.transaction("history").objectStore("history").count();
              t.onsuccess = () => r(t.result);
            };
          }),
      );
      // taken over: the second presents from there, the first shows what it shows
      await second.getByRole("button", { name: "Take over" }).click();
      await second.getByTestId("presenting-note").waitFor({ state: "detached" });
      await page.getByTestId("presenting-note").waitFor();
      await press(second, "ArrowRight");
      await output.getByText("Through many dangers").first().waitFor();
      await panel(page, "Live")
        .locator("[data-testid=slide-thumb][aria-current=true]")
        .getByText("Verse 3")
        .waitFor();
      await second.waitForTimeout(500);
      const after = await page.evaluate(
        async () =>
          await new Promise((r) => {
            const q = indexedDB.open("presenter");
            q.onsuccess = () => {
              const t = q.result.transaction("history").objectStore("history").count();
              t.onsuccess = () => r(t.result);
            };
          }),
      );
      expectEqual(after, history, "the same History entry carried on: none added by the take-over");
      await second.screenshot({ path: `${out}/presenting-take-over.png` });
      await page.screenshot({ path: `${out}/presenting-note.png` });
      // the second closed: the first presents again, the output as it was
      const before = (await outputState(output)).text;
      await second.close();
      await page.getByTestId("presenting-note").waitFor({ state: "detached" });
      await page.waitForTimeout(400);
      expectEqual(
        (await outputState(output)).text,
        before,
        "the output unchanged by the hand-back",
      );
      await press(page, "ArrowRight");
      await output.getByText("When we've been there").first().waitFor();
    },
  ],
];
