// Web e2e scenarios: alerts on the output, and the stage display.
import { expect, expectEqual, out, watchErrors } from "../lib.mjs";
import { errors, output, page, scheduleItem } from "./setup.mjs";

export const scenarios = [
  [
    "alerts on the output (over Black too), and the stage display",
    async () => {
      await scheduleItem(page, "A Heart Like Thine").dblclick();
      await output.getByText("Come to my soul, blessed Jesus.").waitFor();
      await page.getByRole("button", { name: "Alerts" }).click();
      const panel = page.getByRole("dialog", { name: "Alerts" });
      await panel.getByLabel("Alert message").fill("The car ABC 123 has its lights on");
      await panel.getByLabel("Alert message").press("Enter");
      await panel.getByLabel("Nursery number").fill("123");
      await panel.getByLabel("Nursery number").press("Enter");
      await output
        .locator("[data-slot=alert][data-kind=message]", {
          hasText: "The car ABC 123 has its lights on",
        })
        .waitFor();
      expectEqual(
        await output.locator("[data-slot=alert][data-kind=nursery] strong").innerText(),
        "123",
        "nursery number",
      );
      // on top of the slide, not under it (the text runs right across the nursery box's corner)
      // (elementFromPoint skips pointer-events: none, which the alerts have; lift it while looking)
      const onTop = await output.evaluate(() => {
        const layer = document.querySelector("[data-slot=alerts]");
        layer.style.pointerEvents = "auto";
        const hits = [
          "[data-slot=alert][data-kind=message]",
          "[data-slot=alert][data-kind=nursery]",
        ].map((sel) => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return Boolean(
            document
              .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
              ?.closest("[data-slot=alert]"),
          );
        });
        layer.style.pointerEvents = "";
        return hits;
      });
      expectEqual(onTop, [true, true], "alerts drawn over the slide");
      await output.waitForTimeout(500); // the fade-in
      await output.screenshot({ path: `${out}/output-alerts.png` });
      // Black hides the slide, not the alerts (focus off the text field first: there, b is just a letter)
      await page.evaluate(() => document.activeElement?.blur());
      await page.locator("body").press("b");
      await output.waitForFunction(
        () =>
          !document.querySelector(
            "[data-slot=stage] [data-slot=layer], [data-slot=stage] [data-slot=text-box]",
          ),
      );
      expect(
        await output.locator("[data-slot=alert][data-kind=nursery]").isVisible(),
        "the nursery number stays on Black",
      );
      await page.locator("body").press("b");
      await panel.getByRole("button", { name: "Hide" }).first().click();
      await output.locator("[data-slot=alert][data-kind=message]").waitFor({ state: "detached" });
      expect(
        await output.locator("[data-slot=alert][data-kind=nursery]").isVisible(),
        "hiding the message leaves the nursery number",
      );

      // the stage display: the live slide, the next one, a clock, and its own messages
      const [stage] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Open stage" }).click(),
      ]);
      watchErrors(stage, errors);
      // the click elsewhere closed the alerts popover, as popovers do; open it again
      await page.getByRole("button", { name: "Alerts" }).click();
      await stage.setViewportSize({ width: 960, height: 540 });
      const current = stage.getByRole("region", { name: "Current slide" });
      const next = stage.getByRole("region", { name: "Next slide" });
      await current.getByText("Come to my soul, blessed Jesus.").waitFor();
      await next.getByText("Give me a love that knows no ill.").waitFor();
      expect(
        /^\d\d:\d\d$/.test(await stage.locator("[data-slot=stage-clock]").innerText()),
        "a clock",
      );
      await panel.getByLabel("Stage message").fill("Five minutes left");
      await panel.getByLabel("Stage message").press("Enter");
      await stage.locator("[data-slot=stage-message]", { hasText: "Five minutes left" }).waitFor();
      await panel.getByLabel("Countdown minutes").fill("5");
      await panel.getByLabel("Countdown minutes").press("Enter");
      const countdown = stage.getByLabel("Countdown");
      await countdown.waitFor();
      expect(
        /^(5:00|4:5\d)$/.test(await countdown.innerText()),
        `a five-minute countdown: ${await countdown.innerText()}`,
      );
      expectEqual(
        await output.getByLabel("Countdown").count(),
        0,
        "the countdown is not on the audience output",
      );
      expectEqual(
        await output.getByText("Five minutes left").count(),
        0,
        "the stage message is not on the audience output",
      );
      await page.evaluate(() => document.activeElement?.blur());
      await page.locator("body").press("ArrowRight");
      await current.getByText("Give me a love that knows no ill.").waitFor();
      await page.locator("body").press("c");
      await stage.locator("[data-slot=stage-mode]", { hasText: "CLEAR on screen" }).waitFor();
      expect(
        await current.getByText("Give me a love that knows no ill.").isVisible(),
        "the stage still shows the words under Clear",
      );
      await stage.screenshot({ path: `${out}/stage-display.png` });
      await page.locator("body").press("c");
      await panel.getByRole("button", { name: "Hide" }).last().click();
      await panel.getByRole("button", { name: "Clear" }).click();
      await panel.getByRole("button", { name: "Stop" }).click();
      await countdown.waitFor({ state: "detached" });
      await output.locator("[data-slot=alert]").waitFor({ state: "detached" });
      await stage.locator("[data-slot=stage-message]").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Alerts" }).click();
      await stage.close();
    },
  ],
];
