// Web e2e scenarios: slides and verses from a sermon, by AI (a stand-in).
import { docx } from "../../../packages/core/test/documentSamples.ts";
import { expect, expectEqual, out } from "../lib.mjs";
import { openSaved, page, scheduleItem, scheduleTitles, thumbs } from "./setup.mjs";

export const scenarios = [
  [
    "a sermon, by AI (a stand-in here): its outline first, revised with feedback; slides in its own words, verses with where they came up (a quoted one too), a song, a new schedule in order",
    async () => {
      // the deployed copy asks the real Claude: that is checked by hand
      if (process.env.E2E_URL) return;
      await page.getByRole("button", { name: "Main menu" }).click();
      await page.getByRole("menuitem", { name: /^Slides and verses from a document/ }).click();
      const dialog = page.getByRole("dialog", { name: "Slides and verses from a document" });
      await dialog.locator('input[aria-label="Document file"]').setInputFiles({
        name: "Grace.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: Buffer.from(
          docx([
            { text: "Saved by Grace", style: "heading" },
            { text: "We are saved through faith (Ephesians 2:8). For God so loved the world." },
            { text: "Good", style: "heading" },
            { text: "And all things work together for good: Romans 8:28." },
          ]),
        ),
      });
      await dialog.getByText("Grace.docx · 5 sentences and headings").waitFor();
      await dialog.getByRole("button", { name: "Propose an outline" }).click();
      // the outline first: the document's own, in order, its headings shown
      await dialog
        .getByTestId("outline-source")
        .getByText("The document's own outline")
        .waitFor({ timeout: 30_000 });
      expectEqual(
        await dialog
          .getByTestId("outline-item")
          .locator("[data-slot=outline-kind]")
          .allInnerTexts(),
        ["TITLE", "POINT", "POINT"],
        "a title, then a slide for each heading",
      );
      expectEqual(
        await dialog
          .getByTestId("outline-item")
          .locator("[data-slot=outline-heading]")
          .allInnerTexts(),
        ["Saved by Grace", "Saved by Grace", "Good"],
        "its headings",
      );
      // feedback: sent back with the outline, and the revision shows what was asked
      await dialog.getByLabel("Feedback").fill("Put the verse about the world on its own slide.");
      await dialog.getByRole("button", { name: "Revise the outline" }).click();
      await dialog
        .getByRole("list", { name: "Rounds" })
        .getByText("You asked: “Put the verse about the world on its own slide.”")
        .waitFor({ timeout: 30_000 });
      await dialog
        .getByTestId("outline-source")
        .getByText("Revised as asked: Put the verse about the world on its own slide.", {
          exact: false,
        })
        .waitFor();
      expectEqual(
        await dialog.getByLabel("Feedback").inputValue(),
        "",
        "the box is empty for the next round",
      );
      await page.screenshot({ path: `${out}/sermon-outline.png` });
      await dialog.getByRole("button", { name: "Make the slides" }).click();
      await dialog.getByTestId("plan-passage").first().waitFor({ timeout: 30_000 });
      await dialog
        .getByLabel("Bible", { exact: true })
        .selectOption({ label: "King James Version" });
      expectEqual(
        await dialog.getByTestId("plan-passage").allInnerTexts(),
        ["Ephesians 2:8", "John 3:16", "Romans 8:28", "Hezekiah 1:1"],
        "the passages, in order",
      );
      expectEqual(
        await dialog.getByTestId("plan-passage-how").allInnerTexts(),
        ["reference given", "quoted, no reference", "reference given", "not in this Bible"],
        "how each came up",
      );
      expect(
        await dialog.locator("[data-slot=passage-check]").nth(3).getByRole("checkbox").isDisabled(),
        "one no Bible has can't be chosen",
      );
      const song = await dialog.getByTestId("plan-song").innerText();
      await dialog.getByText("Slides · 3").waitFor();
      expectEqual(
        await dialog.getByLabel("Title", { exact: true }).inputValue(),
        "Saved by Grace",
        "titled",
      );
      await page.screenshot({ path: `${out}/sermon-plan.png` });
      await dialog.getByRole("button", { name: "Make a new schedule" }).click();
      await page.getByText('Made the schedule "Saved by Grace": 5 items').waitFor();
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Saved by Grace",
        "the new schedule",
      );
      expectEqual(
        await scheduleTitles(page),
        [song, "Ephesians 2:8 (KJV)", "John 3:16 (KJV)", "Romans 8:28 (KJV)", "Saved by Grace"],
        "in a service's order",
      );
      await scheduleItem(page, "Saved by Grace").click();
      expectEqual(await thumbs(page, "Preview").count(), 3, "the sermon's slides");
      await openSaved(page, "Sunday Service");

      // a long sermon: every slide's card keeps the slide's shape, however many there are
      await page.getByRole("button", { name: "Main menu" }).click();
      await page.getByRole("menuitem", { name: /^Slides and verses from a document/ }).click();
      const long = page.getByRole("dialog", { name: "Slides and verses from a document" });
      await long.locator('input[aria-label="Document file"]').setInputFiles({
        name: "Long.docx",
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        buffer: Buffer.from(
          docx(
            Array.from({ length: 24 }, (_, i) => [
              { text: `Point ${i + 1}`, style: "heading" },
              { text: `What point ${i + 1} says.` },
            ]).flat(),
          ),
        ),
      });
      await long.getByRole("button", { name: "Propose an outline" }).click();
      await long.getByRole("button", { name: "Make the slides" }).click();
      await long.getByText("Slides · 25").waitFor({ timeout: 30_000 });
      const shapes = await long
        .locator("[data-slot=document-slides] [data-slot=card-slide]")
        .evaluateAll((cards) =>
          cards.map((c) => c.getBoundingClientRect().height / c.getBoundingClientRect().width),
        );
      expect(
        shapes.length === 25 && shapes.every((r) => Math.abs(r - 9 / 16) < 0.02),
        `every card 16:9: ${JSON.stringify(shapes.map((r) => r.toFixed(2)))}`,
      );
      await page.screenshot({ path: `${out}/sermon-plan-long.png` });
      await long.getByRole("button", { name: "Close" }).click();
    },
  ],
];
