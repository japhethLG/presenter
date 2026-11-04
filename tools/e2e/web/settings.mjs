// Web e2e scenarios: screens (one, then two simulated), and the companion app in Settings.
import { expect, expectEqual, out } from "../lib.mjs";
import { browser, mainMenu, NO_COMPANION, open, page } from "./setup.mjs";

export const scenarios = [
  [
    "Settings: screens need the browser's permission here (one screen, headless)",
    async () => {
      await page.getByRole("button", { name: "Settings" }).click();
      const dialog = page.getByRole("dialog", { name: "Settings" });
      await dialog.getByRole("button", { name: "Screens", exact: true }).click();
      await dialog.getByRole("region", { name: "Screens" }).waitFor();
      // headless Chrome has the Window Management API but has not been allowed to use it
      await dialog.getByRole("button", { name: "Find my screens" }).waitFor();
      await page.screenshot({ path: `${out}/settings.png` });
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
    },
  ],

  [
    "with two screens (simulated), the output opens on the other one, to fill it",
    async () => {
      const two = await browser.newContext();
      await two.addInitScript(() => {
        const laptop = {
          label: "Built-in",
          left: 0,
          top: 0,
          width: 1512,
          height: 982,
          isPrimary: true,
        };
        const projector = {
          label: "Projector",
          left: 1512,
          top: 0,
          width: 1920,
          height: 1080,
          isPrimary: false,
        };
        Object.defineProperty(screen, "isExtended", { get: () => true });
        window.getScreenDetails = async () => ({
          screens: [laptop, projector],
          currentScreen: laptop,
        });
        const query = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = (d) =>
          d.name === "window-management" ? Promise.resolve({ state: "granted" }) : query(d);
        const real = window.open;
        window.opened = [];
        window.open = (...args) => {
          window.opened.push(args);
          return real.apply(window, args);
        };
      });
      const p = await open(two);
      const [popup] = await Promise.all([
        p.waitForEvent("popup"),
        p.getByRole("button", { name: "Open output" }).click(),
      ]);
      const [url, , features] = (await p.evaluate(() => window.opened))[0];
      expectEqual(url, "output.html#fill", "the output's address asks it to fill its screen");
      expect(
        features.includes("left=1512") &&
          features.includes("width=1920") &&
          features.includes("height=1080"),
        `placed on the projector: ${features}`,
      );
      // it goes full screen, or, where the browser wants a click first (headless Chrome on
      // http://localhost), the note asks for one
      await popup.waitForFunction(
        () => document.fullscreenElement || document.querySelector("[data-slot=fill-note]"),
      );
      // the settings name the screens, and automatic means the projector
      await p.getByRole("button", { name: "Settings" }).click();
      await p
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Screens", exact: true })
        .click();
      expectEqual(
        await p.getByLabel("Output (the audience screen)").locator("option").first().innerText(),
        "Automatic: Projector (1920×1080)",
        "automatic, named",
      );
      expectEqual(
        [
          await p.getByLabel("Open the output when something goes live").isChecked(),
          await p.getByLabel("Open the stage display when something goes live").isChecked(),
        ],
        [true, false],
        "going live opens the output, not the stage display, unless set otherwise",
      );
      await two.close();
    },
  ],

  [
    "the companion app, in Settings: not running; the downloads the site has; running, it answers this site's pages and no other",
    async () => {
      const { createCompanion } = await import("../../../apps/companion/companion.ts");
      const origin = new globalThis.URL(page.url()).origin;
      // a port of its own: never a companion this computer may be running
      const port = 47398;
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      await mainMenu(page, "Companion app…");
      const dialog = page.getByRole("dialog", { name: "Settings" });
      const status = dialog.getByTestId("companion-status");
      await status.getByText("Not running on this computer", { exact: false }).waitFor();
      expect(
        await dialog.getByRole("button", { name: "Start the companion" }).isVisible(),
        "a way to start it",
      );
      if (process.env.E2E_URL) {
        // the site's: the companion's and the desktop app's, one for each system, and each there to download
        for (const [which, what] of [
          ["[data-slot=companion-downloads]", "the companion"],
          ["[data-slot=desktop-downloads]", "the desktop app"],
        ]) {
          const links = dialog.locator(`${which} a`);
          await links.first().waitFor();
          expectEqual(
            (await links.allInnerTexts()).map((t) => t.split("\n")[0]).sort(),
            ["Mac with Apple chip", "Mac with Intel chip", "Windows"],
            `a download of ${what} for each system`,
          );
          for (const href of await links.evaluateAll((as) => as.map((a) => a.href)))
            expectEqual((await fetch(href, { method: "HEAD" })).status, 200, `${href} is there`);
          expect(
            (await links.evaluateAll((as) => as.map((a) => a.href))).every(
              (h) =>
                (which === "[data-slot=companion-downloads]") === /PresenterCompanion-/.test(h),
            ),
            `${what}'s own files`,
          );
        }
      } else await dialog.getByText("The downloads aren't on this server.").waitFor();
      await page.screenshot({ path: `${out}/settings-companion.png` });
      // PowerPoint there (a stand-in), but not yet allowed to record the screen, which its slideshows need
      let allowed = false;
      const capture = {
        allowed: async () => allowed,
        ask: async () => {
          allowed = true;
        },
        watch: async () => ({ stop: async () => {} }),
      };
      const companion = createCompanion({
        version: "9.9.9",
        port,
        origins: [origin],
        powerpoint: { available: async () => true },
        capture,
      });
      await companion.start();
      try {
        await dialog.getByRole("button", { name: "Check again" }).click();
        await status.getByText("Running: Presenter Companion 9.9.9.", { exact: false }).waitFor();
        const screen = dialog.getByTestId("companion-screen");
        await screen
          .getByText("has to be allowed to record the screen", { exact: false })
          .waitFor();
        await page.screenshot({ path: `${out}/settings-companion-screen.png` });
        await screen.getByRole("button", { name: "Allow screen recording…" }).click();
        await screen.waitFor({ state: "detached" });
        expect(allowed, "the companion asked for it");
        // another site's page, or none, gets nothing from it
        expectEqual(
          (
            await fetch(`http://127.0.0.1:${port}/status`, {
              headers: { Origin: "https://example.com" },
            })
          ).status,
          403,
          "another site's page",
        );
        expectEqual((await fetch(`http://127.0.0.1:${port}/status`)).status, 403, "no page at all");
      } finally {
        await companion.stop();
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
      }
      await page.keyboard.press("Escape");
    },
  ],
];
