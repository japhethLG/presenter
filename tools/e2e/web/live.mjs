// Web e2e scenarios: going live: the output window, keyboard stepping, Black, Clear and Logo,
// transitions, scripture and media full screen.
import {
  expect,
  expectEqual,
  Failure,
  out,
  outputState,
  overflowingText,
  watchErrors,
} from "../lib.mjs";
import {
  currentLabel,
  errors,
  leaveAsks,
  mainMenu,
  mediaAction,
  output,
  page,
  panel,
  press,
  pressedModes,
  scheduleItem,
  scheduleItems,
  shared,
  tab,
  thumbs,
} from "./setup.mjs";

export const scenarios = [
  [
    "takes a song live: the output window opens with it, on a video background",
    async () => {
      await scheduleItem(page, "Amazing Grace").click();
      // Go live opens the output (Settings, Screens), its first time
      [shared.output] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Go live", exact: true }).click(),
      ]);
      watchErrors(output, errors);
      await output.setViewportSize({ width: 960, height: 540 });
      await output
        .locator(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        )
        .waitFor();
      expectEqual(
        await leaveAsks(page),
        true,
        "closing the tab while something is live asks first",
      );
      await output.waitForFunction(
        () => {
          const v = document.querySelector("video");
          return v && !v.paused && v.readyState >= 2;
        },
        null,
        { timeout: 30_000 },
      );
      const s = await outputState(output);
      expect(
        s.text.startsWith("Amazing grace how sweet the sound"),
        `first slide shown, got ${JSON.stringify(s.text)}`,
      );
      expect(s.caption.includes("John Newton"), "credit caption on the first slide");
      expect(s.videoPlaying, "theme video plays (muted) under the default autoplay policy");
      expectEqual(s.textOnTop, true, "the text is visible, not covered by the background");
      expectEqual(await overflowingText(output), [], "output text that overflows");
      await output.screenshot({ path: `${out}/output-song.png` });
    },
  ],

  [
    "steps with the keyboard, across schedule items",
    async () => {
      await press(page, "ArrowRight");
      await output.getByText("T'was grace that taught").waitFor();
      const slides = await thumbs(page, "Live").count();
      const lastSlide = await thumbs(page, "Live").last().getByTestId("slide-label").innerText();
      // from slide 2 to the last slide, then once more: into the next item, A Heart Like Thine
      for (let i = 2; i < slides; i++) await press(page, "ArrowRight");
      await thumbs(page, "Live").last().and(page.locator("[aria-current=true]")).waitFor();
      await press(page, "ArrowRight");
      await output.getByText("Come to my soul, blessed Jesus.").waitFor();
      expectEqual(await currentLabel(page, "Live"), "Chorus 1", "first slide of the next item");
      expect(
        !(await outputState(output)).video,
        "the item's own theme (a gradient) replaced the default video theme",
      );
      expectEqual(
        await scheduleItems(page)
          .and(page.locator("[data-live]"))
          .getByTestId("item-title")
          .innerText(),
        "A Heart Like Thine",
        "live item marked in the schedule",
      );
      // and back: the previous item's last slide
      await press(page, "ArrowLeft");
      await scheduleItem(page, "Amazing Grace").and(page.locator("[data-live]")).waitFor();
      expectEqual(
        await currentLabel(page, "Live"),
        lastSlide,
        "back on the last slide of Amazing Grace",
      );
    },
  ],

  [
    "Black, Clear and Logo toggle, and survive slide changes; Take off empties Live",
    async () => {
      await press(page, "c");
      await output.waitForFunction(() => !document.querySelector("[data-slot=text-box]"));
      expect((await outputState(output)).video, "Clear keeps the background");
      await press(page, "ArrowLeft");
      expectEqual((await outputState(output)).text, null, "Clear stays on when the slide changes");
      await press(page, "c");
      await output
        .locator(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        )
        .waitFor();

      await press(page, "b");
      await output.waitForFunction(
        () =>
          !document.querySelector(
            "[data-slot=stage] [data-slot=layer], [data-slot=stage] [data-slot=text-box]",
          ),
      );
      await output.screenshot({ path: `${out}/output-black.png` });
      await press(page, "b");
      await output
        .locator(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        )
        .waitFor();

      await tab(page, "Media");
      await mediaAction(page, "Echo Morph Still.jpg", "Set as logo");
      await press(page, "l");
      await output.waitForFunction(() =>
        [...document.querySelectorAll("[data-slot=layer]")].some((l) =>
          getComputedStyle(l).backgroundImage.startsWith("url("),
        ),
      );
      expectEqual((await outputState(output)).text, null, "Logo hides the text");
      await output.screenshot({ path: `${out}/output-logo.png` });
      await press(page, "l");
      await output
        .locator(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        )
        .waitFor();

      // Take off: Live is empty and the output shows nothing, without showing something else first
      await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
      await output.waitForFunction(
        () =>
          !document.querySelector(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box]",
          ),
      );
      expectEqual(await thumbs(page, "Live").count(), 0, "Live is empty");
      expect(
        await panel(page, "Live").getByRole("button", { name: "Take off" }).isDisabled(),
        "nothing left to take off",
      );
    },
  ],

  [
    "keys after a mouse click: Space steps, menus keep their arrows, the toast goes",
    async () => {
      // a clicked button keeps the focus; the keys must still drive Live (not press it again)
      await scheduleItem(page, "Amazing Grace").click();
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      await output.getByText("Amazing grace how sweet the sound").waitFor();
      await page.keyboard.press("Space");
      await output.getByText("T'was grace that taught").waitFor();
      await panel(page, "Live").getByRole("button", { name: "Black", exact: true }).click();
      await page.keyboard.press("Space");
      expectEqual(
        await pressedModes(page).count(),
        1,
        "Space after clicking Black steps on; Black stays on",
      );
      expectEqual(await currentLabel(page, "Live"), "Verse 3", "stepped under Black");
      await panel(page, "Live").getByRole("button", { name: "Black", exact: true }).click();
      // arrowing through a menu leaves Live alone
      await page.getByRole("button", { name: "Main menu" }).click();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Escape");
      expectEqual(
        await currentLabel(page, "Live"),
        "Verse 3",
        "Live after arrowing through the menu",
      );
      // Output, clicked while its window is open, closes it; what is live stays live, and shows when it opens again
      await Promise.all([
        output.waitForEvent("close"),
        page.getByRole("button", { name: "Close output" }).click(),
      ]);
      await page.getByRole("button", { name: "Open output" }).waitFor();
      expectEqual(await currentLabel(page, "Live"), "Verse 3", "still live");
      [shared.output] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Open output" }).click(),
      ]);
      watchErrors(output, errors);
      await output.setViewportSize({ width: 960, height: 540 });
      await output.getByText("Through many dangers").waitFor();
      // a message goes after its few seconds, though the window redraws all the while
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        mainMenu(page, "Export schedule file…"),
      ]);
      await download.cancel();
      await page.getByRole("status").waitFor();
      for (let i = 0; i < 14; i++) {
        await page.locator("body").press(i % 2 ? "ArrowLeft" : "ArrowRight");
        await page.waitForTimeout(500);
      }
      expectEqual(
        await page.getByRole("status").count(),
        0,
        "the message is gone after 7 s of stepping",
      );
    },
  ],

  [
    "transitions: two layers while animating, one after; the video background keeps playing",
    async () => {
      await page.getByLabel("Transition", { exact: true }).selectOption("push:left");
      await page.getByLabel("Transition duration (ms)").fill("1500");
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.getByText("Amazing grace how sweet the sound").waitFor();
      await output.waitForTimeout(1600);
      // mark the background video: it must be the same element after the slide changes
      await output.evaluate(() => (document.querySelector("video").dataset.mark = "kept"));
      const textLayers = () =>
        output.locator("[data-slot=track-text] [data-slot=track-layer]").count();

      await press(page, "ArrowRight");
      await output
        .locator("[data-slot=track-text] [data-slot=track-layer][data-state=leaving]")
        .waitFor();
      expectEqual(await textLayers(), 2, "text layers mid-transition");
      expectEqual(
        await output.locator("[data-slot=track-background] [data-slot=track-layer]").count(),
        1,
        "background layers (same theme: not animated)",
      );
      // about halfway through a push to the left: the old text has moved left, the new is still coming in from the right
      await output.waitForTimeout(600);
      const shift = await output.evaluate(() => {
        const x = (el) => new DOMMatrix(getComputedStyle(el).transform).m41;
        return {
          leaving: x(
            document.querySelector(
              "[data-slot=track-text] [data-slot=track-layer][data-state=leaving]",
            ),
          ),
          incoming: x(
            document.querySelector(
              "[data-slot=track-text] [data-slot=track-layer]:not([data-state=leaving])",
            ),
          ),
        };
      });
      expect(
        shift.leaving < -200 && shift.incoming > 200,
        `layers moving mid-push, got ${JSON.stringify(shift)}`,
      );
      await output.screenshot({ path: `${out}/output-transition.png` });
      await output.waitForFunction(
        () =>
          document.querySelectorAll("[data-slot=track-text] [data-slot=track-layer]").length === 1,
        null,
        { timeout: 5000 },
      );
      expectEqual(
        await output.evaluate(() => document.querySelector("video")?.dataset.mark),
        "kept",
        "the video background was not restarted",
      );
      expect((await outputState(output)).text.startsWith("T'was grace"), "second slide shown");
      expectEqual((await outputState(output)).textOnTop, true, "text visible after the transition");

      // rapid presses never pile up layers
      let most = 0;
      for (let i = 0; i < 3; i++) {
        await press(page, i % 2 ? "ArrowLeft" : "ArrowRight");
        most = Math.max(most, await textLayers());
      }
      expect(most <= 2, `at most two text layers, saw ${most}`);
      await output.waitForFunction(
        () =>
          document.querySelectorAll("[data-slot=track-text] [data-slot=track-layer]").length === 1,
        null,
        { timeout: 5000 },
      );

      // Black fades the background out too, then nothing is left
      await press(page, "b");
      await output
        .locator("[data-slot=track-background] [data-slot=track-layer][data-state=leaving]")
        .waitFor();
      await output.waitForFunction(
        () =>
          !document.querySelector(
            "[data-slot=stage] [data-slot=layer], [data-slot=stage] [data-slot=text-box]",
          ),
        null,
        { timeout: 5000 },
      );
      await press(page, "b");
      await output
        .locator(
          "[data-slot=track-layer]:not([data-state=leaving]) [data-slot=text-box][data-kind=main]",
        )
        .waitFor();
      await page.getByLabel("Transition", { exact: true }).selectOption("none:");
    },
  ],

  [
    "transition sweep: every kind, across a change of background",
    async () => {
      // Amazing Grace (the default video theme) → A Heart Like Thine (its own gradient theme):
      // both tracks change. The old background must stay until the new one has arrived.
      const kinds = [
        "blend:",
        "push:left",
        "cover:left",
        "reveal:left",
        "wipe:left",
        "iris:out",
        "iris:in",
        "drop:",
        "cube:left",
        "cube:up",
        "hextile:",
        "pageflip:left",
        "pageflip:right",
      ];
      // the 3D and clip-path effects, checked partway through: the layer that moves and what moves it
      const midway = {
        "cube:left": [
          "[data-slot=track-text] [data-slot=track-layer]:not([data-state=leaving])",
          "transform",
          /^matrix3d/,
        ],
        "cube:up": [
          "[data-slot=track-text] [data-slot=track-layer]:not([data-state=leaving])",
          "transform",
          /^matrix3d/,
        ],
        "hextile:": [
          "[data-slot=track-text] [data-slot=track-layer]:not([data-state=leaving])",
          "clipPath",
          /^path\("M/,
        ],
        "pageflip:left": [
          "[data-slot=track-text] [data-slot=track-layer][data-state=leaving]",
          "transform",
          /^matrix3d/,
        ],
        "pageflip:right": [
          "[data-slot=track-text] [data-slot=track-layer][data-state=leaving]",
          "transform",
          /^matrix3d/,
        ],
      };
      // long enough that a busy machine still samples them mid-way
      await page.getByLabel("Transition duration (ms)").fill("1200");
      for (const kind of kinds) {
        await page.getByLabel("Transition", { exact: true }).selectOption("none:");
        await scheduleItem(page, "Amazing Grace").dblclick();
        await output.getByText("Amazing grace how sweet the sound").waitFor();
        await page.getByLabel("Transition", { exact: true }).selectOption(kind);
        await scheduleItem(page, "A Heart Like Thine").dblclick();
        try {
          await output
            .locator("[data-slot=track-background] [data-slot=track-layer][data-state=leaving]")
            .waitFor({ timeout: 300 });
        } catch {
          throw new Failure(
            `${kind}: the old background vanished at once instead of staying during the transition`,
          );
        }
        if (midway[kind]) {
          const [selector, property, pattern] = midway[kind];
          await output.waitForTimeout(350);
          const value = await output.evaluate(
            ([sel, prop]) => {
              const el = document.querySelector(sel);
              return el ? getComputedStyle(el)[prop] : "(no layer)";
            },
            [selector, property],
          );
          const debug = pattern.test(value)
            ? ""
            : await output.evaluate(
                (_sel) =>
                  [...document.querySelectorAll("[data-slot=track-text] [data-slot=track-layer]")]
                    .map(
                      (el) =>
                        `${el.className}: ${el
                          .getAnimations()
                          .map(
                            (a) =>
                              `${a.playState} ${a.currentTime?.toFixed?.(0)} ${JSON.stringify(a.effect.getKeyframes().map((k) => k.transform))}`,
                          )
                          .join(" | ")}`,
                    )
                    .join(" || "),
                selector,
              );
          expect(
            pattern.test(value),
            `${kind}: ${property} partway through is ${value.slice(0, 40)} ${debug}`,
          );
          if (kind.startsWith("cube:")) {
            // both faces turn away from the viewer: neither grows past the screen across the turn
            // (a face turning toward the viewer, as a sign error once made them, does)
            const sideways = kind === "cube:left";
            const faces = await output.evaluate((horizontal) => {
              const stage = document
                .querySelector("[data-slot=stage-frame]")
                .getBoundingClientRect();
              return [
                ...document.querySelectorAll("[data-slot=track-text] [data-slot=track-layer]"),
              ].map((el) => {
                const r = el.getBoundingClientRect();
                return horizontal
                  ? r.top >= stage.top - 2 && r.bottom <= stage.bottom + 2
                  : r.left >= stage.left - 2 && r.right <= stage.right + 2;
              });
            }, sideways);
            expectEqual(
              faces,
              [true, true],
              `${kind}: both cube faces turned away from the viewer`,
            );
          }
          if (kind === "hextile:")
            await output.screenshot({ path: `${out}/transition-hextile.png` });
          if (kind === "cube:left") await output.screenshot({ path: `${out}/transition-cube.png` });
        }
        await output.waitForFunction(
          () =>
            document.querySelectorAll(
              "[data-slot=track-background] [data-slot=track-layer], [data-slot=track-text] [data-slot=track-layer]",
            ).length === 2,
          null,
          { timeout: 3000 },
        );
        const s = await outputState(output);
        expect(s.text?.startsWith("Come to my soul"), `${kind}: new text shown`);
        expectEqual(s.textOnTop, true, `${kind}: text visible after the transition`);
      }
      await page.getByLabel("Transition", { exact: true }).selectOption("none:");
    },
  ],

  [
    "shows scripture with its reference, and media full screen",
    async () => {
      await scheduleItem(page, "John 3:16-18").dblclick();
      await output.getByText("16 For God so loved the world").waitFor();
      expectEqual((await outputState(output)).caption, "John 3:16 (KJV)", "scripture caption");
      await output.screenshot({ path: `${out}/output-scripture.png` });
      await press(page, "End"); // not bound: nothing should happen
      await press(page, "ArrowRight");
      await output.getByText("17 For God sent not his Son").waitFor();
      await scheduleItem(page, "Vivid Gradient Still.jpg").dblclick();
      await output.waitForFunction(
        () =>
          !document.querySelector("[data-slot=text-box]") &&
          [...document.querySelectorAll("[data-slot=layer]")].some((l) =>
            getComputedStyle(l).backgroundImage.startsWith("url("),
          ),
      );
      await output.screenshot({ path: `${out}/output-media.png` });
    },
  ],
];
