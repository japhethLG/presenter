// Web e2e scenarios: listening for verses, through Presenter Companion.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, expectEqual, Failure, out, root, tempDir } from "../lib.mjs";
import { NO_COMPANION, page, panel, tab, thumbs } from "./setup.mjs";

export const scenarios = [
  [
    "listens for verses, in Presenter Companion only: without it, Listen says why; with it, a reference said is suggested above Preview, previewed with a click, shown by autopilot, heard by two models at once",
    async () => {
      // the Bible suggestions are in, and the microphones, in Settings
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("button", { name: "Listening" }).click();
      await settings
        .getByLabel("Bible for suggestions")
        .selectOption({ label: "King James Version" });
      await settings
        .getByLabel("Microphone")
        .locator("option")
        .nth(1)
        .waitFor({ state: "attached" });
      // without the companion: no listening at all (a page runs no speech model), and it says why
      const unavailable = settings.getByTestId("listen-unavailable");
      await unavailable.waitFor();
      expect(
        /needs Presenter Companion/.test(await unavailable.innerText()),
        `why: ${await unavailable.innerText()}`,
      );
      expect(
        await settings.getByRole("button", { name: "Check this computer" }).isDisabled(),
        "no check without it",
      );
      expectEqual(
        await settings.getByText(/Whisper|in the page|WebGPU/).count(),
        0,
        "nothing runs in the page",
      );
      await settings.getByRole("button", { name: "Close" }).click();
      const listen = page.getByRole("button", { name: "Listen for verses" });
      expect(
        (await listen.isDisabled()) &&
          /needs Presenter Companion/.test(await listen.getAttribute("title")),
        "Listen is off, and says why",
      );

      // the companion, running the models natively (apps/companion/listen.ts), each downloaded from this site the first time
      const { createCompanion } = await import("../../../apps/companion/companion.ts");
      const { createListening } = await import("../../../apps/companion/listen.ts");
      // kept between runs: 2 GB
      const listening = createListening({ dataDir: `${root}.cache/e2e/companion-listen` });
      // a port of its own (the system picks): never a companion this computer may be running
      const companion = createCompanion({
        version: "9.9.9",
        port: 0,
        origins: [new globalThis.URL(page.url()).origin],
        listening,
      });
      const port = await companion.start();
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      // looked for again when the window comes back
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.waitForFunction(
        () => !document.querySelector("button[aria-label='Listen for verses']")?.disabled,
      );
      const strip = page.getByRole("region", { name: "Heard" });
      const row = (name) =>
        settings.getByRole("radio", {
          name: new RegExp(`^${name.replace(/[()]/g, "\\$&")}\\s+\\d`),
        });
      const BOTH = "Omnilingual 1B and Nemotron, together";
      try {
        // the system check: the companion times the 300M (downloading it the first time)
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await settings.getByRole("button", { name: "Listening" }).click();
        await settings.getByRole("button", { name: "Check this computer" }).click();
        await settings
          .getByRole("button", { name: "Check again" })
          .waitFor({ timeout: process.env.E2E_URL ? 900_000 : 120_000 });
        const machine = await settings.getByTestId("machine").innerText();
        expect(
          /GB memory/.test(machine) && /cores/.test(machine) && /of an M4's speed/.test(machine),
          `what the check found: ${machine}`,
        );
        for (const name of [
          "Omnilingual 300M",
          "Omnilingual 1B",
          "Nemotron English, 1120 ms",
          "Nemotron English, 560 ms",
          "Nemotron English, 160 ms",
          "Nemotron English, 80 ms",
          "FastConformer 114M, 480 ms",
          "Parakeet Realtime 120M",
          BOTH,
        ]) {
          const text = await row(name).innerText();
          // each judged by this computer's speed as timed (a busy computer: Too slow)
          expect(/Recommended|Works|Too slow/.test(text), `${name}: ${text.replace(/\s+/g, " ")}`);
        }
        expect(
          /English only/.test(await row("Nemotron English, 560 ms").innerText()),
          "Nemotron says it hears English only",
        );
        // grouped by kind; the 300M, downloaded by the check, says so (looked at again once the check is done)
        expectEqual(
          await settings
            .getByRole("radiogroup", { name: "Speech model" })
            .getByRole("group")
            .evaluateAll((gs) => gs.map((g) => g.getAttribute("aria-label"))),
          ["Omnilingual", "Nemotron", "Light", "Together"],
          "the models' groups",
        );
        expectEqual(
          await settings.getByRole("group", { name: "Nemotron" }).getByRole("radio").count(),
          4,
          "Nemotron's four",
        );
        // the light ones (0.21), on their own
        expectEqual(
          await settings
            .getByRole("group", { name: "Light" })
            .getByRole("radio")
            .evaluateAll((rs) =>
              rs.map((r) =>
                r.querySelector("[data-slot=model-name]")?.firstChild?.textContent?.trim(),
              ),
            ),
          ["FastConformer 114M, 480 ms", "Parakeet Realtime 120M"],
          "the light ones",
        );
        await row("Omnilingual 300M")
          .getByText(/^(Downloaded|Loaded)$/)
          .waitFor();
        await row("Omnilingual 300M").click();
        expectEqual(
          await row("Omnilingual 300M").getAttribute("aria-checked"),
          "true",
          "the 300M chosen",
        );
        await settings.screenshot({ path: `${out}/settings-listening.png` });
        await settings.getByRole("button", { name: "Close" }).click();

        // Listen: the model loads in the companion, the microphone (Chrome's stand-in) is heard
        await listen.click();
        await strip.getByLabel("Microphone level").waitFor({ timeout: 120_000 });
        const chip = strip.getByRole("listitem").filter({ hasText: "John 3:16" });
        await chip.waitFor({ timeout: 60_000 }).catch(async (e) => {
          // what it did hear, to tell a deaf model from a wrong suggestion
          throw new Failure(
            `no John 3:16 in a minute; the strip: ${await strip.innerText()}; heard: ${await strip
              .locator("[data-slot=heard-words]")
              .getAttribute("title")
              .catch(() => "")} (${e.message.split("\n")[0]})`,
          );
        });
        expectEqual(
          await chip.locator("[data-slot=heard-kind]").innerText(),
          "said",
          "a reference said",
        );
        await page.screenshot({ path: `${out}/listening.png` });
        // said again and again (the stand-in loops): one suggestion, not one each time
        await page.waitForTimeout(8_000);
        expectEqual(
          await strip.getByRole("listitem").filter({ hasText: "John 3:16" }).count(),
          1,
          "suggested once",
        );
        // nothing went live by itself; a click previews it
        await chip.click();
        await page.waitForFunction(
          () =>
            document.querySelector("[aria-label=Preview] [data-testid=slide-label]")
              ?.textContent === "John 3:16",
        );
        await strip.getByRole("button", { name: "Stop listening" }).click();
        await strip.waitFor({ state: "detached" });
        expect(await listen.isVisible(), "Listen is off again");

        // autopilot: the verse heard goes to the output by itself, after its wait; nothing else was on it
        if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
          await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await settings.getByRole("button", { name: "Listening" }).click();
        await settings.getByRole("checkbox", { name: "Autopilot" }).check();
        expectEqual(
          await settings.getByLabel("Autopilot shows verses in").inputValue(),
          "live",
          "to the output, unless told Preview",
        );
        await settings.getByRole("button", { name: "Close" }).click();
        await listen.click();
        expectEqual(
          await strip.getByRole("button", { name: "Autopilot" }).getAttribute("aria-pressed"),
          "true",
          "the strip says autopilot is on",
        );
        await thumbs(page, "Live")
          .filter({ hasText: "John 3:16" })
          .first()
          .waitFor({ timeout: 60_000 });
        // the chips of the last time stay; the newest is this one
        expect(
          (await strip.getByRole("listitem").first().innerText()).includes("John 3:16"),
          "suggested as well",
        );
        // its switch pauses it, and stays so
        await strip.getByRole("button", { name: "Autopilot" }).click();
        expectEqual(
          await strip.getByRole("button", { name: "Autopilot" }).getAttribute("aria-pressed"),
          "false",
          "paused",
        );
        await strip.getByRole("button", { name: "Stop listening" }).click();
        await strip.waitFor({ state: "detached" });

        // the 1B and Nemotron together: downloaded and timed ahead (Download and check), the first to suggest a verse shows it
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await settings.getByRole("button", { name: "Listening" }).click();
        await row(BOTH).click();
        expectEqual(
          await row(BOTH).getAttribute("aria-checked"),
          "true",
          "the two together chosen",
        );
        // downloaded on an earlier run (the test's companion keeps them): loaded and checked, not downloaded again
        // the model chosen, its state and its one next step (0.22)
        await settings.getByRole("button", { name: /^(Download|Load) and test$/ }).click();
        await settings
          .getByTestId("model-state")
          .getByText("Ready to listen")
          .waitFor({ timeout: process.env.E2E_URL ? 1_800_000 : 300_000 });
        // (loaded shows as soon as the companion says so; tested, once its timing is done)
        await settings
          .getByTestId("model-kept")
          .getByText(/Loaded in Presenter Companion\. Tested today\./)
          .waitFor({ timeout: 60_000 })
          .catch(async () => {
            throw new Failure(
              `not tested today: ${(await settings.getByTestId("model-current").innerText()).replace(/\s+/g, " ")}`,
            );
          });
        expectEqual(
          await settings.getByRole("button", { name: "Test again" }).count(),
          1,
          "its next step: test again",
        );
        expectEqual(
          await row(BOTH).getByText("Loaded").count(),
          1,
          "the two marked loaded in the list",
        );
        await settings.screenshot({ path: `${out}/settings-model-ready.png` });
        // closed and opened again: still ready (the companion says what it has loaded)
        await settings.getByRole("button", { name: "Close" }).click();
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await settings.getByRole("button", { name: "Listening" }).click();
        await settings
          .getByTestId("model-state")
          .getByText("Ready to listen")
          .waitFor({ timeout: 10_000 });
        await settings.getByRole("button", { name: "Close" }).click();
        await listen.click();
        await strip.getByLabel("Microphone level").waitFor({ timeout: 120_000 });
        // the last times' chips (shown again with the strip) cleared away, before either model has heard a whole reference
        await strip.getByRole("button", { name: "Clear" }).click();
        await strip.getByRole("listitem").first().waitFor({ state: "detached" });
        await page
          .waitForFunction(
            () =>
              document
                .querySelector("[aria-label='Verses heard'] [role=listitem]:first-child")
                ?.textContent?.includes("John 3:16"),
            null,
            { timeout: 60_000 },
          )
          .catch(async (e) => {
            throw new Failure(
              `the two together suggested no new John 3:16; the strip: ${await strip.innerText()} (${e.message.split("\n")[0]})`,
            );
          });
        // both heard it: one suggestion, the first's
        await page.waitForTimeout(8_000);
        expectEqual(
          await strip.getByRole("listitem").filter({ hasText: "John 3:16" }).count(),
          1,
          "suggested once, though both models heard it",
        );
        // nor "John 3" (the chapter) from the one a moment behind
        expectEqual(
          await strip.getByRole("listitem").allInnerTexts(),
          [await strip.getByRole("listitem").first().innerText()],
          "one chip in all",
        );
        await page.screenshot({ path: `${out}/listening-both.png` });

        // a passage read through (2 Peter 1:1-4, as a preacher opened a sermon): autopilot puts the range up when it's said,
        // then follows the reading, the slide on each verse as it begins (core's Following)
        await strip.getByRole("button", { name: "Stop listening" }).click();
        await strip.waitFor({ state: "detached" });
        await page.getByRole("button", { name: "Settings", exact: true }).click();
        await settings.getByRole("button", { name: "Listening" }).click();
        await settings.getByRole("checkbox", { name: "Autopilot" }).check();
        await settings.getByRole("button", { name: "Close" }).click();
        const reading = join(tempDir("reading"), "reading");
        execFileSync("say", [
          "-o",
          `${reading}.aiff`,
          "Second Peter chapter one, verses one through four. Simon Peter, a servant and an apostle of Jesus Christ, to them that have obtained like precious faith with us through the righteousness of God and our Saviour Jesus Christ. " +
            "Grace and peace be multiplied unto you through the knowledge of God, and of Jesus our Lord, " +
            "according as his divine power hath given unto us all things that pertain unto life and godliness, through the knowledge of him that hath called us to glory and virtue: " +
            "whereby are given unto us exceeding great and precious promises: that by these ye might be partakers of the divine nature, having escaped the corruption that is in the world through lust.",
        ]);
        execFileSync("afconvert", [
          "-f",
          "WAVE",
          "-d",
          "LEI16@16000",
          "-c",
          "1",
          `${reading}.aiff`,
          `${reading}.wav`,
        ]);
        const wav = readFileSync(`${reading}.wav`);
        const at = wav.indexOf("data") + 8;
        const said = [
          ...Array.from(
            { length: (wav.length - at) / 2 },
            (_, i) => wav.readInt16LE(at + i * 2) / 32768,
          ),
          ...Array(48000).fill(0),
        ];
        await listen.click();
        await strip.getByLabel("Microphone level").waitFor({ timeout: 120_000 });
        // the stand-in microphone (John 3:16, again and again) stopped in the listening frame, listening going on: the reading heard instead, as it's said
        const slides = await page.evaluate(async (said) => {
          const frame = document.querySelector("iframe[title=Listening]").contentWindow;
          frame.postMessage({ type: "stop" }, location.origin);
          const seen = [];
          const look = setInterval(() => {
            const label = document.querySelector(
              "[aria-label=Live] [aria-current=true] [data-testid=slide-label]",
            )?.textContent;
            if (label && label !== seen.at(-1)) seen.push(label);
          }, 100);
          for (let i = 0; i < said.length; i += 1600) {
            const sound = Float32Array.from(said.slice(i, i + 1600));
            frame.postMessage({ type: "hear", sound }, location.origin, [sound.buffer]);
            await new Promise((r) => setTimeout(r, 100));
          }
          await new Promise((r) => setTimeout(r, 3000));
          clearInterval(look);
          return seen;
        }, said);
        // (the Bible's own name for the book: "2 Peter", "II Peter")
        const peter = slides
          .filter((l) => /Peter 1:\d+$/.test(l))
          .map((l) => l.replace(/.*Peter /, ""));
        expectEqual(
          peter,
          ["1:1", "1:2", "1:3", "1:4"],
          `the range up, then each verse as it's read (the live slides: ${slides.join(", ")})`,
        );
        await page.screenshot({ path: `${out}/listening-following.png` });

        // read on past what's up (0.21.1): a verse alone said, then the next read without a word of it ("Honest Conversation",
        // 1 Peter 2:11, then 12): the passage up again to the verse being read, on its last slide
        const onward = join(tempDir("reading"), "onward");
        execFileSync("say", [
          "-o",
          `${onward}.aiff`,
          "Now look at Second Peter chapter one, verse five. And beside this, giving all diligence, add to your faith virtue; and to virtue knowledge; " +
            "and to knowledge temperance; and to temperance patience; and to patience godliness.",
        ]);
        execFileSync("afconvert", [
          "-f",
          "WAVE",
          "-d",
          "LEI16@16000",
          "-c",
          "1",
          `${onward}.aiff`,
          `${onward}.wav`,
        ]);
        const wav2 = readFileSync(`${onward}.wav`);
        const at2 = wav2.indexOf("data") + 8;
        const said2 = [
          ...Array.from(
            { length: (wav2.length - at2) / 2 },
            (_, i) => wav2.readInt16LE(at2 + i * 2) / 32768,
          ),
          ...Array(48000).fill(0),
        ];
        // past the hold of the passage up (10 s)
        await page.waitForTimeout(10_000);
        const items = await page.evaluate(async (said) => {
          const frame = document.querySelector("iframe[title=Listening]").contentWindow;
          const seen = [];
          const look = setInterval(() => {
            const label = document.querySelector(
              "[aria-label=Live] [aria-current=true] [data-testid=slide-label]",
            )?.textContent;
            if (label && label !== seen.at(-1)) seen.push(label);
          }, 100);
          for (let i = 0; i < said.length; i += 1600) {
            const sound = Float32Array.from(said.slice(i, i + 1600));
            frame.postMessage({ type: "hear", sound }, location.origin, [sound.buffer]);
            await new Promise((r) => setTimeout(r, 100));
          }
          await new Promise((r) => setTimeout(r, 3000));
          clearInterval(look);
          return seen;
        }, said2);
        const on = items
          .filter((l) => /Peter 1:\d+$/.test(l))
          .map((l) => l.replace(/.*Peter /, ""));
        expectEqual(
          on.slice(-2),
          ["1:5", "1:6"],
          `verse 5 said, then 6 read on to (the live slides: ${items.join(", ")})`,
        );
        expect(
          /Peter 1:5-6/.test(await page.getByRole("region", { name: "Live" }).innerText()),
          "the passage up again, to verse 6",
        );
        await page.screenshot({ path: `${out}/listening-read-on.png` });
        // the Scripture tab has what autopilot showed typed in (0.23), the verse before or after a click away; a History verse too
        await tab(page, "Scripture");
        const reference = page.getByLabel("Reference", { exact: true });
        expect(
          /Peter 1:5-6$/.test(await reference.inputValue()),
          `typed in the Scripture tab: ${await reference.inputValue()}`,
        );
        expectEqual(
          await page
            .getByRole("group", { name: "Verses" })
            .getByRole("button", { name: "7", exact: true })
            .count(),
          1,
          "verse 7 there to click",
        );
        const historyRegion = page.getByRole("region", { name: "History" });
        if (
          (await historyRegion
            .getByRole("button", { name: /^History/ })
            .getAttribute("aria-expanded")) !== "true"
        )
          await historyRegion.getByRole("button", { name: /^History/ }).click();
        await historyRegion
          .getByTestId("history-entry")
          .filter({ hasText: "John 3:16" })
          .first()
          .click();
        expect(
          /John 3:16$/.test(await reference.inputValue()),
          `a History verse typed in: ${await reference.inputValue()}`,
        );
        await historyRegion.getByRole("button", { name: /^History/ }).click();
        await listen.click();
        await strip.getByLabel("Microphone level").waitFor({ timeout: 120_000 });

        // the companion goes away mid-service: listening stops, and says why
        await companion.stop();
        await strip
          .getByText("Presenter Companion stopped", { exact: false })
          .waitFor({ timeout: 30_000 });
        await strip.getByRole("button", { name: "Stop listening" }).click();
        await page.evaluate(() => dispatchEvent(new Event("focus")));
        await page
          .waitForFunction(
            () => document.querySelector("button[aria-label='Listen for verses']")?.disabled,
          )
          .catch(async () => {
            const b = await page.evaluate(() => {
              const x = document.querySelector(
                "button[aria-label='Listen for verses'], button[aria-label='Stop listening']",
              );
              return {
                label: x?.getAttribute("aria-label"),
                disabled: x?.disabled,
                title: x?.title,
              };
            });
            throw new Failure(
              `Listen isn't disabled once the companion has gone: ${JSON.stringify(b)}`,
            );
          });
      } finally {
        await companion.stop();
        await listening.unload();
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
      }
    },
  ],
];
