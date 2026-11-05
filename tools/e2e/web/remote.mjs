// Web e2e scenarios: the remote on the local network.
import { expect, expectEqual, Failure, out, TEST_PASSWORD, watchErrors } from "../lib.mjs";
import {
  accounts,
  browser,
  context,
  errors,
  NO_COMPANION,
  output,
  page,
  panel,
  scheduleItem,
  URL,
} from "./setup.mjs";

export const scenarios = [
  [
    "the remote on the local network (0.26): paired by its QR code's address, it shows Live as it looks and steps it; previews from the library and goes live; kept paired; removed, shut out",
    async () => {
      const { createCompanion } = await import("../../../apps/companion/companion.ts");
      const { createRemoteRelay } = await import("../../../apps/companion/remote.ts");
      const port = 47396;
      // (a port of its own: the companion started again later is at the same address, as on a real computer)
      const relay = createRemoteRelay({ port: 47398, host: "127.0.0.1" });
      const companion = createCompanion({
        version: "9.9.9",
        port,
        origins: [new globalThis.URL(page.url()).origin],
        remote: relay,
      });
      await companion.start();
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      const phoneContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      });
      try {
        await scheduleItem(page, "Amazing Grace").dblclick();
        await output.getByText("Amazing grace how").first().waitFor();
        // on: the QR code and its address, the pairing code after #
        await page.getByRole("button", { name: "Remote", exact: true }).click();
        const popover = page.getByRole("dialog", { name: "Remote" });
        await popover.getByRole("button", { name: "Turn on" }).click();
        // the address to open and the 6-digit code, as a person would read them off the panel
        const address = await popover
          .getByTestId("remote-address")
          .first()
          .innerText({ timeout: 15_000 });
        const pairCode = () =>
          popover
            .getByTestId("remote-code")
            .innerText()
            .then((t) => t.replace(/\D/g, ""));
        expect(/^\d{6}$/.test(await pairCode()), `a 6-digit code: ${await pairCode()}`);
        const url = `${address}/#pair=${await pairCode()}`;
        expect(
          /^http:\/\/127\.0\.0\.1:\d+\/#pair=\d{6}$/.test(url),
          `the remote's address: ${url}`,
        );
        await popover.getByRole("img", { name: /QR code/ }).waitFor();
        await page.screenshot({ path: `${out}/remote-panel.png` });

        // a phone: Live as it looks (its video background fetched through the relay), and Next steps the output
        const phone = await phoneContext.newPage();
        watchErrors(phone, errors);
        await phone.goto(url);
        const phoneLive = phone.getByRole("region", { name: "Live" });
        await phoneLive.getByText("Amazing Grace").first().waitFor({ timeout: 20_000 });
        expect(/#device=/.test(phone.url()), `its address says who it is now: ${phone.url()}`);
        await phone.screenshot({ path: `${out}/remote-phone.png` });
        // a picture of the library, live: drawn on the phone from the file the operator page sends through the relay
        await scheduleItem(page, "Vivid Gradient Still.jpg").dblclick();
        await phoneLive.getByText("Vivid Gradient Still.jpg").first().waitFor();
        await phone
          .waitForFunction(
            () =>
              [
                ...document.querySelectorAll(
                  "[aria-label='Live'] [data-slot=monitor] [data-slot=layer]",
                ),
              ].some((v) => v.style.backgroundImage.includes("blob:")),
            null,
            { timeout: 20_000 },
          )
          .catch(async () => {
            throw new Failure(
              `no picture on the phone's Live: ${(await phoneLive.locator("[data-slot=monitor]").innerHTML()).slice(0, 400)}`,
            );
          });
        await scheduleItem(page, "Amazing Grace").dblclick();
        await phoneLive.getByText("Amazing Grace").first().waitFor();
        await phoneLive.getByRole("button", { name: "Next slide" }).click();
        await output.getByText("taught my heart to fear").first().waitFor();
        // (clicks on the operator page closed the panel: open it again)
        const panelOpen = async () =>
          (await popover.isVisible()) ||
          (await page.getByRole("button", { name: "Remote", exact: true }).click());
        await panelOpen();
        await popover
          .getByTestId("remote-connected")
          .getByText(/iPhone|Android|A device|Mac/)
          .waitFor();
        expectEqual(
          await popover.getByTestId("remote-devices").getByRole("listitem").count(),
          1,
          "one device paired, connected now: one row",
        );
        // kept one record per device, not a list in the settings (two computers pairing at once can't undo each other)
        expectEqual(
          await page.evaluate(() => [
            Object.keys(JSON.parse(localStorage.getItem("presenter.docs.remoteDevices") ?? "{}"))
              .length,
            JSON.parse(localStorage.getItem("presenter.docs.settings") ?? "{}").main?.data
              ?.remoteDevices,
          ]),
          [1, undefined],
          "the paired device, in its own store",
        );
        expect(
          /^On · 1 connected$/.test(await popover.getByTestId("remote-state").innerText()),
          "the panel's state: on, one connected",
        );
        await popover.screenshot({ path: `${out}/remote-panel-devices.png` });
        // from the library: previewed on the operator's Preview, then taken live from the phone
        await phone.getByRole("tab", { name: "Library" }).click();
        // a title completed inline (0.29): → takes it
        await phone.getByLabel("Search songs").pressSequentially("a heart l");
        await phone.locator("[data-slot=completion]").waitFor();
        await phone.keyboard.press("ArrowRight");
        expectEqual(
          await phone.getByLabel("Search songs").inputValue(),
          "A Heart Like Thine",
          "the remote completes a song's title",
        );
        await phone
          .getByRole("button", { name: /^A Heart Like Thine/ })
          .first()
          .click();
        await panel(page, "Preview").getByText("A Heart Like Thine").first().waitFor();
        await phone.getByRole("tab", { name: "Preview" }).click();
        await phone
          .getByRole("region", { name: "Preview" })
          .getByRole("button", { name: "Go live" })
          .click();
        await panel(page, "Live").getByText("A Heart Like Thine").first().waitFor();
        // Previous and Next where they'd do nothing (0.29): the song came from the library, not
        // the schedule, so its first and last slides are the ends
        await phone.getByRole("tab", { name: "Live", exact: true }).click();
        const step = (name, disabled) =>
          phoneLive.getByRole("button", { name, disabled }).first().waitFor({ timeout: 5_000 });
        await step("Previous slide", true);
        await step("Next slide", false);
        await phoneLive.getByRole("button", { name: /, 2 of 5$/ }).click();
        await step("Previous slide", false);
        await phoneLive.getByRole("button", { name: /, 5 of 5$/ }).click();
        await step("Next slide", true);
        await phone.screenshot({ path: `${out}/remote-last-slide.png` });
        await phoneLive.getByRole("button", { name: /, 2 of 5$/ }).click();
        await step("Next slide", false);
        // a reference typed on the phone: a book's name completed, then read with spaces (0.29)
        await phone.getByRole("tab", { name: "Library" }).click();
        await phone.getByRole("tab", { name: "Scripture" }).click();
        const reference = phone.getByLabel("Reference");
        await reference.pressSequentially("gen");
        await phone.locator("[data-slot=completion]").waitFor();
        await phone.screenshot({ path: `${out}/remote-completion.png` });
        await phone.keyboard.press("Tab");
        await reference.pressSequentially("1 1");
        expectEqual(await reference.inputValue(), "Genesis 1 1", "the book's name taken");
        await phone.getByRole("button", { name: "Find" }).click();
        await phone.getByText("Genesis 1:1: in Preview.").waitFor();
        await panel(page, "Preview").getByText("Genesis 1:1").first().waitFor();
        // kept paired: reloaded, it's let in by its own token
        await phone.reload();
        await phoneLive.getByText("A Heart Like Thine").first().waitFor({ timeout: 20_000 });
        // a tablet: Preview and Live side by side, the schedule and the library under them
        const tablet = await browser.newContext({
          viewport: { width: 1180, height: 820 },
          hasTouch: true,
        });
        const pad = await tablet.newPage();
        await pad.goto(url.replace(/#.*/, `#${new globalThis.URL(phone.url()).hash.slice(1)}`));
        // (a laptop's width: the operator window's columns, the schedule beside Preview and Live)
        await pad.getByRole("region", { name: "Schedule" }).waitFor({ timeout: 20_000 });
        await pad.getByRole("region", { name: "Preview" }).waitFor();
        await pad.getByRole("region", { name: "Live" }).waitFor();
        await pad.getByRole("tab", { name: "Library" }).click();
        await pad.getByRole("region", { name: "Library" }).waitFor();
        await pad.screenshot({ path: `${out}/remote-tablet.png` });
        await tablet.close();
        // a device not paired, the address typed: asked for the code; a wrong one said so, the right one pairs it
        const stranger = await browser.newContext({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
        });
        const s = await stranger.newPage();
        watchErrors(s, errors);
        await s.goto(`${address}/`);
        const pairForm = s.getByRole("form", { name: "Pair this device" });
        await pairForm.waitFor({ timeout: 15_000 });
        await panelOpen();
        const right = await pairCode();
        await pairForm.getByLabel("Pairing code").fill(right === "123456" ? "654321" : "123456");
        await pairForm.getByRole("button", { name: "Pair" }).click();
        await pairForm
          .getByRole("alert")
          .getByText(/isn't the code/)
          .waitFor({ timeout: 15_000 });
        await s.screenshot({ path: `${out}/remote-pair-code.png` });
        await panelOpen();
        await pairForm.getByLabel("Pairing code").fill(await pairCode());
        await pairForm.getByRole("button", { name: "Pair" }).click();
        await s.getByRole("region", { name: "Live" }).waitFor({ timeout: 15_000 });
        expect(/#device=/.test(s.url()), "paired: its address says who it is");
        await stranger.close();
        // online (phase 3): the second way in, through the account's server, for a device that can't reach this computer
        await panelOpen();
        // (folded away while this network works: opened)
        await popover.getByText("Not on this network? Connect online").click({ timeout: 20_000 });
        const onlineUrl = await popover.getByTestId("remote-online-url").innerText();
        expect(
          /\/remote#session=[\w-]+&pair=[\w-]+$/.test(onlineUrl),
          `the online address: ${onlineUrl}`,
        );
        const far = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const farPage = await far.newPage();
        watchErrors(farPage, errors);
        await farPage.goto(onlineUrl);
        await farPage
          .getByTestId("remote-route")
          .getByText(/^Online/)
          .waitFor({ timeout: 20_000 });
        const beforeNext = await output.evaluate(() => document.body.innerText);
        await farPage
          .getByRole("region", { name: "Live" })
          .getByRole("button", { name: "Next slide" })
          .click();
        await output.waitForFunction((was) => document.body.innerText !== was, beforeNext, {
          timeout: 10_000,
        });
        await farPage.screenshot({ path: `${out}/remote-online.png` });
        await far.close();
        // the website's remote, signed out and not told which computer: signing in first, on the
        // operator's page, then back to it, at this computer, the account's only one on (0.28)
        const visitor = await browser.newContext({ viewport: { width: 390, height: 844 } });
        const v = await visitor.newPage();
        watchErrors(v, errors);
        await v.goto(`${URL}remote`);
        const signIn = v.getByRole("form", { name: "Sign in" });
        await signIn.waitFor({ timeout: 15_000 });
        const back = encodeURIComponent(`${new globalThis.URL(URL).pathname}remote`);
        expect(v.url().endsWith(`/sign-in?redirect=${back}`), `signing in first: ${v.url()}`);
        await signIn.getByLabel("User name").fill(accounts.get(context));
        await signIn.getByLabel("Password").fill(TEST_PASSWORD);
        await signIn.getByRole("button", { name: "Sign in" }).click();
        await v
          .getByTestId("remote-route")
          .getByText(/^Online · /)
          .waitFor({ timeout: 20_000 });
        expect(/\/remote#session=[\w-]+$/.test(v.url()), `back at the remote: ${v.url()}`);
        await visitor.close();
        // signed in to the account on this browser: the website's remote page lets it in without pairing
        // (the pill names the computer it controls; its own name, "(signed in)", is in its title)
        await panelOpen();
        const thisComputer = await popover.getByTestId("remote-computer").innerText();
        const mine = await context.newPage();
        await mine.goto(`${URL}remote`);
        await mine
          .getByTestId("remote-route")
          .getByText(`Online · ${thisComputer}`)
          .waitFor({ timeout: 20_000 });
        expect(
          /signed in/.test((await mine.getByTestId("remote-route").getAttribute("title")) ?? ""),
          "signed in, as its title says",
        );
        expect(
          !(await mine.getByRole("button", { name: "Switch computer" }).isVisible()),
          "one computer on: nothing to switch to",
        );
        await mine.close();
        // two computers of the account with the remote on (another, at home, on another network): the website's remote asks which
        const token = await page.evaluate(
          () => JSON.parse(localStorage.getItem("presenter.account")).token,
        );
        const home = new globalThis.WebSocket(
          `${URL.replace(/^http/, "ws")}api/remote/host?${new globalThis.URLSearchParams({ token, session: "e2e-home-laptop", name: "Home laptop" })}`,
        );
        await new Promise((resolve, reject) => {
          home.onopen = resolve;
          home.onerror = () =>
            reject(new Failure("the second computer couldn't connect to the relay"));
        });
        try {
          const two = await context.newPage();
          watchErrors(two, errors);
          await two.goto(`${URL}remote`);
          const choose = two.getByRole("region", { name: "Choose a computer" });
          await choose.getByRole("button", { name: /Home laptop/ }).waitFor({ timeout: 15_000 });
          await two.screenshot({ path: `${out}/remote-choose.png` });
          await choose
            .getByRole("button", {
              name: new RegExp(thisComputer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
            })
            .click();
          await two
            .getByTestId("remote-route")
            .getByText(`Online · ${thisComputer}`)
            .waitFor({ timeout: 20_000 });
          await two.getByRole("button", { name: "Switch computer" }).waitFor();
          // opened again: the one chosen, without asking
          await two.goto(`${URL}remote`);
          await two
            .getByTestId("remote-route")
            .getByText(`Online · ${thisComputer}`)
            .waitFor({ timeout: 20_000 });
          // renamed on the operator ("Booth PC"), then Switch computer: asked again, by the new name
          await panelOpen();
          await popover.getByRole("button", { name: "Rename" }).click();
          await popover.getByLabel("This computer's name").fill("Booth PC");
          await popover.getByRole("button", { name: "Save" }).click();
          await popover.getByTestId("remote-computer").getByText("Booth PC").waitFor();
          await two.getByRole("button", { name: "Switch computer" }).click();
          const again = two.getByRole("region", { name: "Choose a computer" });
          await again
            .getByRole("button", { name: /Booth PC.*Last used/ })
            .waitFor({ timeout: 15_000 });
          await two.screenshot({ path: `${out}/remote-choose-again.png` });
          // (back to the companion's name for it)
          await panelOpen();
          await popover.getByRole("button", { name: "Rename" }).click();
          await popover.getByLabel("This computer's name").fill("");
          await popover.getByRole("button", { name: "Save" }).click();
          await popover.getByTestId("remote-computer").getByText(thisComputer).waitFor();
          await two.close();
        } finally {
          home.close();
        }
        // the local network gone (the companion stopped): the phone goes online by itself, and back when it returns
        await companion.stop();
        await phone
          .getByTestId("remote-route")
          .getByText(/^Online/)
          .waitFor({ timeout: 30_000 });
        await companion.start();
        await phone
          .getByTestId("remote-route")
          .getByText(/^Local network/)
          .waitFor({ timeout: 45_000 });
        // (the phone's browser said so while the local network was gone: as meant, not an error of the app's)
        for (let i = errors.length - 1; i >= 0; i--)
          if (
            errors[i].startsWith("http://127.0.0.1:47398/") &&
            /ERR_CONNECTION_REFUSED/.test(errors[i])
          )
            errors.splice(i, 1);

        // phase 4: an alert from the phone, on the output; the speaker view, with the time and a countdown
        await phone.getByRole("button", { name: /^Alerts/ }).click();
        await phone.getByLabel("Alert message").fill("The car ABC 123 has its lights on");
        await phone
          .getByRole("dialog", { name: "Alerts" })
          .getByRole("button", { name: "Show" })
          .first()
          .click();
        await output.getByText("The car ABC 123 has its lights on").waitFor({ timeout: 10_000 });
        await phone
          .getByRole("dialog", { name: "Alerts" })
          .getByRole("button", { name: "Start countdown" })
          .click();
        await phone
          .getByRole("dialog", { name: "Alerts" })
          .getByRole("button", { name: "Off" })
          .first()
          .click();
        await output
          .getByText("The car ABC 123 has its lights on")
          .waitFor({ state: "detached", timeout: 10_000 });
        await phone
          .getByRole("dialog", { name: "Alerts" })
          .getByRole("button", { name: "Close" })
          .click();
        await phone.getByRole("button", { name: "Speaker" }).click();
        await phone.getByTestId("speaker-clock").waitFor();
        // its slides there though sent before it was opened (kept as they came)
        await phone
          .locator("[data-slot=speaker-title]")
          .getByText(/, \d+ of [1-9]\d*$/)
          .waitFor({ timeout: 5_000 });
        await phone
          .getByTestId("speaker-timer")
          .getByText(/^[45]:\d\d$/)
          .waitFor({ timeout: 10_000 });
        await phone.screenshot({ path: `${out}/remote-speaker.png` });
        // in its address (0.28): a stage's tablet opens it there
        const search = () => new globalThis.URL(phone.url()).search;
        expectEqual(search(), "?view=speaker", "the speaker view's address");
        await phone.reload();
        await phone.getByTestId("speaker-clock").waitFor({ timeout: 20_000 });
        await phone.getByRole("button", { name: "Speaker" }).click();
        await phone.getByTestId("speaker-clock").waitFor({ state: "detached" });
        expectEqual(search(), "", "the speaker view off, out of the address");

        // removed on the operator: the phone is shut out at once
        await panelOpen();
        await popover
          .getByTestId("remote-devices")
          .getByRole("button", { name: /^Remove/ })
          .first()
          .click();
        await phone
          .getByText("This device was removed from the remote.")
          .waitFor({ timeout: 10_000 });
        // a computer still on 0.26.4 or before: its paired devices a list in the settings, synced here; moved to their own records
        const legacy = {
          id: "e2e-old-tablet",
          name: "Old tablet",
          hash: "0".repeat(64),
          paired: 1,
          seen: Date.now() - 3 * 86_400_000,
        };
        await page.evaluate(async (legacy) => {
          const a = JSON.parse(localStorage.getItem("presenter.account"));
          const main =
            JSON.parse(localStorage.getItem("presenter.docs.settings") ?? "{}").main?.data ?? {};
          const r = await fetch(new URL("api/docs", a.server), {
            method: "POST",
            headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              docs: [
                {
                  store: "settings",
                  id: "main",
                  updated: Date.now() + 1000,
                  data: { ...main, remoteDevices: [legacy] },
                },
              ],
            }),
          });
          if (!r.ok) throw new Error(`the old computer's settings: ${r.status}`);
        }, legacy);
        await panelOpen();
        await popover
          .getByTestId("remote-devices")
          .getByText("Old tablet")
          .waitFor({ timeout: 30_000 });
        await popover.getByTestId("remote-devices").getByText("Last seen 3 days ago").waitFor();
        await page.waitForFunction(
          () =>
            !JSON.parse(localStorage.getItem("presenter.docs.settings") ?? "{}").main?.data
              ?.remoteDevices,
          null,
          { timeout: 10_000 },
        );
        await popover.getByRole("button", { name: "Remove Old tablet" }).click();
        await popover.getByText("Old tablet").waitFor({ state: "detached" });
        await popover.getByRole("button", { name: "Turn off" }).click();
        await page.keyboard.press("Escape");
      } finally {
        await phoneContext.close();
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
        await companion.stop();
      }
    },
  ],
];
