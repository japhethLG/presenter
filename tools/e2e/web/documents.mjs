// Web e2e scenarios: links on a song; documents (lyric sheets, Word files, PDFs, by AI); a kept
// original edited in LibreOffice's own editor.
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { docx, pdf } from "../../../packages/core/test/documentSamples.ts";
import { expect, expectEqual, out, root } from "../lib.mjs";
import {
  context,
  drawnBy,
  expectEnabled,
  output,
  page,
  panel,
  scheduleTitles,
  songRows,
  tab,
  thumbLabels,
  thumbs,
} from "./setup.mjs";

export const scenarios = [
  [
    "links on a song: typed in the editor, checked, marked in the list, opened from Preview",
    async () => {
      // the pages stand in for the real sites: nothing is fetched from them
      await context.route(/^https:\/\/(www\.youtube\.com|example\.org)\//, (r) =>
        r.fulfill({ contentType: "text/html", body: "<title>stand-in</title>" }),
      );
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("Amazing Grace");
      await songRows(page).first().getByRole("button", { name: "Edit song" }).click();
      const editor = page.getByRole("form", { name: "Song editor" });
      const links = editor.getByRole("group", { name: "Links" });
      await links.getByRole("button", { name: "Add link" }).click();
      await links.getByLabel("Link 1 label").fill("Recording");
      await links.getByLabel("Link 1 address").fill("javascript:alert(1)");
      await editor
        .getByText('"javascript:alert(1)" is not a web address (http or https).')
        .waitFor();
      expect(
        await editor.getByRole("button", { name: /^Save/ }).isDisabled(),
        "not saved with a bad address",
      );
      await links.getByLabel("Link 1 address").fill("www.youtube.com/watch?v=e2e");
      await links.getByRole("button", { name: "Add link" }).click();
      await links.getByLabel("Link 2 address").fill("https://example.org/choir-part.mp3");
      await page.screenshot({ path: `${out}/song-editor-links.png` });
      await editor.getByRole("button", { name: /^Save/ }).click();
      await editor.waitFor({ state: "detached" });
      expectEqual(
        await songRows(page).first().getByLabel("Has links").count(),
        1,
        "marked in the list",
      );

      await songRows(page).first().click();
      await panel(page, "Preview").getByRole("button", { name: "Links" }).click();
      expectEqual(
        await page.getByRole("menu", { name: "Links" }).getByRole("menuitem").allInnerTexts(),
        ["Recording\nYouTube", "example.org"],
        "named by label, else by site",
      );
      const [tabOpened] = await Promise.all([
        context.waitForEvent("page"),
        page.getByRole("menuitem", { name: /^Recording/ }).click(),
      ]);
      await tabOpened.waitForLoadState();
      expectEqual(tabOpened.url(), "https://www.youtube.com/watch?v=e2e", "opened in a new tab");
      await tabOpened.close();
      await search.fill("");
      await context.unroute(/^https:\/\/(www\.youtube\.com|example\.org)\//);
    },
  ],

  [
    "documents: a lyric sheet as songs (its own import); a Word file as pages through LibreOffice, scrolled and zoomed live, its original kept; the same notes as slides and verses by AI (a stand-in), in their own words; a PDF page by page; an old .doc refused",
    async () => {
      const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const importDoc = async (name, bytes, mimeType = DOCX) => {
        await page.setInputFiles('input[aria-label="Import files"]', {
          name,
          mimeType,
          buffer: Buffer.from(bytes),
        });
        const dialog = page.getByRole("dialog", { name: `Import ${name}` });
        await dialog.getByRole("radiogroup", { name: "Import it as" }).waitFor();
        return dialog;
      };
      const chosen = (dialog) => dialog.getByRole("radio", { checked: true }).innerText();

      // a choir's lyric sheet, chosen as one under Songs: a bold title or a heading starts each song
      await tab(page, "Songs");
      await page.getByRole("button", { name: "From a lyric sheet…" }).waitFor();
      await page.setInputFiles('input[aria-label="Import lyric sheets"]', {
        name: "Choir Sheet.docx",
        mimeType: DOCX,
        buffer: Buffer.from(
          docx([
            { text: "Doc Hymn One", style: "bold" },
            { text: "1. First verse line\nSecond line of it" },
            { text: "Chorus:\nThe chorus line" },
            { text: "Doc Hymn Two", style: "heading" },
            { text: "Only verse here" },
          ]),
        ),
      });
      let dialog = page.getByRole("dialog", { name: "Songs from Choir Sheet.docx" });
      await dialog.locator("[data-slot=document-item-title]").first().waitFor();
      expectEqual(
        await dialog.locator("[data-slot=document-item-title]").allInnerTexts(),
        ["Doc Hymn One", "Doc Hymn Two"],
        "the songs found",
      );
      await page.screenshot({ path: `${out}/document-import-songs.png` });
      await dialog.getByRole("button", { name: "Add 2 songs" }).click();
      await page.getByText('Added 2 songs in the collection "Choir Sheet"').waitFor();
      await page.getByTestId("collection").filter({ hasText: "Choir Sheet" }).waitFor();
      await page.getByPlaceholder("Search titles and lyrics").fill("Doc Hymn One");
      await songRows(page).first().click();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Verse 1", "Chorus"],
        "its parts, as the sheet labelled them",
      );
      await page.getByPlaceholder("Search titles and lyrics").fill("");

      // a Word file as it is: LibreOffice, in this browser, draws its pages
      const notes = docx([
        { text: "Grace", style: "heading" },
        { text: "Saved through faith (Ephesians 2:8)" },
        { text: "Read John 3:16-18 and Romans 8:28. All things work together for good." },
      ]);
      dialog = await importDoc("Sermon Notes.docx", notes);
      expectEqual(
        await chosen(dialog),
        "Pages, as they are",
        "a document is shown as it is unless asked otherwise",
      );
      expectEqual(
        await dialog.getByRole("radio").allInnerTexts(),
        ["Pages, as they are", "Slides and verses (AI)"],
        "no songs here (lyric sheets are their own import), and no guessed slides",
      );
      expect(
        await dialog
          .getByLabel(
            "Keep the original file with it, to edit, download, or make slides and verses from later",
          )
          .isChecked(),
        "the original kept unless asked otherwise",
      );
      await page.screenshot({ path: `${out}/document-import-pages.png` });
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await page
        .getByText('Added the presentation "Sermon Notes": 1 slide')
        .waitFor({ timeout: 300_000 });
      // one hidden LibreOffice, kept a little for the next file, then removed
      expectEqual(
        await page
          .locator('iframe[title="LibreOffice"]')
          .evaluateAll((fs) => fs.map((f) => f.hidden)),
        [true],
        "one LibreOffice, hidden, for every file it draws",
      );
      await tab(page, "Presentations");
      const pages = page.getByTestId("presentation-item").filter({ hasText: "Sermon Notes" });
      await pages.click();
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      const live = panel(page, "Live");
      await live.getByTestId("page-zoom").waitFor();
      const outputPage = () =>
        output.evaluate(() => {
          const r = document
            .querySelector(
              "[data-slot=track-layer]:not([data-state=leaving]) [data-testid=page-image]",
            )
            .getBoundingClientRect();
          return {
            top: Math.round(r.top),
            width: Math.round(r.width),
            height: Math.round(r.height),
            screen: innerWidth,
          };
        });
      await output.waitForFunction(() =>
        document
          .querySelector(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-testid=page-image] [data-slot=layer]",
          )
          ?.style.background.includes("url("),
      );
      const shown = await outputPage();
      expectEqual(
        [shown.top, shown.width === shown.screen, shown.height > shown.width],
        [0, true, true],
        "a portrait page fills the output's width, top first",
      );
      expectEqual(await live.getByTestId("page-zoom").innerText(), "100%", "at full width");
      await live.getByRole("button", { name: "Scroll the page down" }).click();
      await output.waitForFunction(
        () =>
          document
            .querySelector(
              "[data-slot=track-layer]:not([data-state=leaving]) [data-testid=page-image]",
            )
            .getBoundingClientRect().top < -10,
      );
      await live.getByTestId("monitor").hover();
      await page.mouse.wheel(0, 120);
      await page.waitForTimeout(300);
      const scrolled = await outputPage();
      expect(scrolled.top < shown.top - 10, `scrolled down on the output (${scrolled.top})`);
      await live.getByRole("button", { name: "Whole page" }).click();
      await output.waitForFunction(() => {
        const r = document
          .querySelector(
            "[data-slot=track-layer]:not([data-state=leaving]) [data-testid=page-image]",
          )
          .getBoundingClientRect();
        return Math.abs(r.height - innerHeight) < 2 && r.width < innerWidth / 2;
      });
      expect(
        Number((await live.getByTestId("page-zoom").innerText()).replace("%", "")) < 60,
        "the whole page, zoomed out",
      );
      await live.getByRole("button", { name: "Zoom in" }).click();
      await live.getByRole("button", { name: "Full width" }).click();
      await output.waitForFunction(
        () =>
          document
            .querySelector(
              "[data-slot=track-layer]:not([data-state=leaving]) [data-testid=page-image]",
            )
            .getBoundingClientRect().width >=
          innerWidth - 1,
      );
      await page.screenshot({ path: `${out}/document-pages-live.png` });
      await output.screenshot({ path: `${out}/output-document-page.png` });
      // the original, kept with it
      await pages.hover();
      await pages.getByRole("button", { name: "Actions for Sermon Notes" }).click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("menuitem", { name: /^Download the file/ }).click(),
      ]);
      expectEqual(
        download.suggestedFilename(),
        "Sermon Notes.docx",
        "the original, as it was imported",
      );
      expectEqual(
        Buffer.compare(readFileSync(await download.path()), Buffer.from(notes)),
        0,
        "byte for byte",
      );

      // the same notes, as slides and verses by AI, later, from the pages' kept original: its sentences chosen by number, so in its own words
      await pages.hover();
      await pages.getByRole("button", { name: "Actions for Sermon Notes" }).click();
      await page.getByRole("menuitem", { name: "Slides and verses from it (AI)…" }).click();
      const ai = page.getByRole("dialog", { name: "Slides and verses from a document" });
      // the document, numbered by sentence, once it is read
      await ai
        .getByTestId("document-source")
        .getByText("Sermon Notes.docx · 4 sentences and headings")
        .waitFor();
      // first its outline, from the document's own heading: nothing of it missing
      await ai.getByRole("button", { name: "Propose an outline" }).click();
      await ai.getByTestId("outline-item").first().waitFor({ timeout: 120_000 });
      expectEqual(
        await ai.getByTestId("outline-unplaced").count(),
        0,
        "every sentence of the notes on a slide, or left out with a reason",
      );
      await page.screenshot({ path: `${out}/document-ai-outline.png` });
      await ai.getByRole("button", { name: "Make the slides" }).click();
      await ai.getByTestId("plan-passage").first().waitFor({ timeout: 30_000 });
      await ai.getByLabel("Bible", { exact: true }).selectOption({ label: "King James Version" });
      // the deployed copy asks the real Claude: the passages it must find, and slides of nothing but the notes' sentences
      const real = Boolean(process.env.E2E_URL);
      const found = await ai.getByTestId("plan-passage").allInnerTexts();
      if (real)
        expectEqual(
          found.filter((r) => r !== "Hezekiah 1:1"),
          ["Ephesians 2:8", "John 3:16-18", "Romans 8:28"],
          "the passages the notes give, in order",
        );
      else {
        expectEqual(
          found,
          ["Ephesians 2:8", "John 3:16-18", "Romans 8:28", "Hezekiah 1:1"],
          "the passages, in the order the notes come to them",
        );
        expectEqual(
          await ai.getByTestId("plan-passage-how").allInnerTexts(),
          ["reference given", "reference given", "reference given", "not in this Bible"],
          "how each came up",
        );
      }
      expect(
        await ai
          .locator("[data-slot=passage-sentence]")
          .first()
          .innerText()
          .then((s) => s.includes("Saved through faith (Ephesians 2:8)")),
        "with the sentence it came from",
      );
      // the template's rules and bars are boxes with no words
      const words = (
        await ai.locator("[data-slot=document-slides] [data-slot=text-fit]").allInnerTexts()
      )
        .flatMap((w) => w.split("\n"))
        .filter(Boolean);
      const sentences = [
        "Grace",
        "Saved through faith (Ephesians 2:8)",
        "Read John 3:16-18 and Romans 8:28.",
        "All things work together for good.",
      ];
      expect(
        words.length > 0 &&
          words.every((line) =>
            line.split(/(?<=[.!?)]) /).every((s) => sentences.some((x) => x.includes(s.trim()))),
          ),
        `the slides hold only the notes' own words: ${JSON.stringify(words)}`,
      );
      if (!real)
        expectEqual(
          words,
          [
            "Grace",
            "Grace",
            "Saved through faith (Ephesians 2:8)",
            "Read John 3:16-18 and Romans 8:28. All things work together for good.",
          ],
          "as the stand-in chose them",
        );
      await page.screenshot({ path: `${out}/document-ai-slides.png` });
      // its songs left out: the schedule is shared with later scenarios (and the real Claude may suggest one already in it)
      const songs = ai.getByRole("region", { name: "Songs" }).getByRole("checkbox");
      for (let i = 0; i < (await songs.count()); i++) await songs.nth(i).uncheck();
      const aiTitle = await ai.getByLabel("Title", { exact: true }).inputValue();
      const before = (await scheduleTitles(page)).length;
      await ai.getByRole("button", { name: "Add to this schedule" }).click();
      await page.getByText("Added the plan to the schedule").waitFor();
      expectEqual(
        (await scheduleTitles(page)).slice(before),
        ["Ephesians 2:8 (KJV)", "John 3:16-18 (KJV)", "Romans 8:28 (KJV)", aiTitle],
        "the verses as schedule items, then the slides",
      );
      if (!real)
        expectEqual(
          await page
            .getByTestId("presentation-item")
            .filter({ has: page.getByText("Grace", { exact: true }) })
            .getByTestId("slide-count")
            .innerText(),
          "2 slides",
          "the slides (a number the notes haven't was dropped), beside the pages",
        );
      // LibreOffice draws the slides after, while the operator goes on
      await drawnBy(page, aiTitle);

      // a PDF: each page a picture on a slide, sharp enough to zoom
      dialog = await importDoc(
        "Bulletin.pdf",
        pdf([["Welcome to worship"], ["Announcements"]]),
        "application/pdf",
      );
      expectEqual(await chosen(dialog), "Pages, as they are", "a PDF shown page by page");
      expectEqual(
        await dialog.getByRole("radio").allInnerTexts(),
        ["Pages, as they are", "Slides and verses (AI)"],
        "a PDF's choices",
      );
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await page
        .getByText('Added the presentation "Bulletin": 2 slides')
        .waitFor({ timeout: 30_000 });
      await page.getByTestId("presentation-item").filter({ hasText: "Bulletin" }).click();
      await page.waitForFunction(() =>
        getComputedStyle(
          document.querySelector(
            "[aria-label=Preview] [data-slot=slide-image] [data-slot=layer]",
          ) ?? document.body,
        ).backgroundImage.startsWith("url("),
      );
      const drawn = await page.evaluate(async () => {
        const url = /url\("(.*)"\)/.exec(
          getComputedStyle(
            document.querySelector(
              "[aria-label=Preview] [data-slot=slide-image] [data-slot=layer]",
            ),
          ).backgroundImage,
        )[1];
        const img = new Image();
        img.src = url;
        await img.decode();
        return { width: img.naturalWidth, type: (await (await fetch(url)).blob()).type };
      });
      expectEqual(
        drawn,
        { width: 2880, type: "image/webp" },
        "the page drawn 2880 pixels across, as WebP",
      );
      expectEqual(
        await panel(page, "Preview").getByTestId("monitor").getByTestId("page-image").count(),
        1,
        "shown as a page",
      );
      await page.waitForFunction(
        () =>
          [
            ...document.querySelectorAll(
              "[aria-label=Preview] [data-testid=slide-thumb] [data-slot=slide-image] [data-slot=layer]",
            ),
          ].filter((l) => getComputedStyle(l).backgroundImage.startsWith("url(")).length === 2,
      );
      await page.screenshot({ path: `${out}/document-pdf.png` });

      // Word 97–2003: not read, and said how to fix it
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Old.doc",
        mimeType: "application/msword",
        buffer: Buffer.from("old"),
      });
      await page
        .getByText(
          "Old.doc: not a file this app reads (Word 97–2003): open it in Word or Google Docs and save it as .docx",
        )
        .waitFor();
      await tab(page, "Songs");
    },
  ],

  [
    "a kept original edited in LibreOffice's own editor, here in the browser: typed in, saved with its own Save, its pages drawn again; a real PowerPoint file as pages",
    async () => {
      await tab(page, "Presentations");
      const notes = page
        .getByTestId("presentation-item")
        .filter({ has: page.getByText("Sermon Notes", { exact: true }) });
      await notes.hover();
      await notes.getByRole("button", { name: "Actions for Sermon Notes" }).click();
      await page.getByRole("menuitem", { name: "Edit in LibreOffice" }).click();
      const dialog = page.getByRole("dialog", { name: "Edit Sermon Notes.docx" });
      const save = dialog.getByRole("button", { name: "Save", exact: true });
      await expectEnabled(save, 300_000);
      // Writer, in the frame: a click in the page, then typing
      const canvas = dialog.frameLocator('iframe[title="LibreOffice"]').locator("canvas");
      const box = await canvas.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3);
      await page.keyboard.type("EDITED IN LIBREOFFICE ");
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${out}/office-editor.png` });
      // LibreOffice's own Save (Cmd+S here, Ctrl+S on Windows) is the app's Save
      await page.keyboard.press("ControlOrMeta+s");
      await page
        .getByText('Added the presentation "Sermon Notes": 1 slide')
        .waitFor({ timeout: 60_000 });
      await dialog.waitFor({ state: "detached" });
      // the original, as edited
      await notes.hover();
      await notes.getByRole("button", { name: "Actions for Sermon Notes" }).click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("menuitem", { name: /^Download the file/ }).click(),
      ]);
      const xml = new TextDecoder().decode(
        unzipSync(new Uint8Array(readFileSync(await download.path())))["word/document.xml"],
      );
      expect(xml.includes("EDITED IN LIBREOFFICE"), "the original holds what was typed");

      // a real PowerPoint file (made by LibreOffice), its slides as LibreOffice draws them
      await page.setInputFiles(
        'input[aria-label="Import files"]',
        `${root}tools/e2e/fixtures/Welcome.pptx`,
      );
      const pptx = page.getByRole("dialog", { name: "Import Welcome.pptx" });
      await pptx.getByRole("button", { name: "Add the presentation" }).click();
      await page
        .getByText('Added the presentation "Welcome": 2 slides', { exact: false })
        .waitFor({ timeout: 120_000 });
      await drawnBy(page, "Welcome");
      // each slide drawn at 4K, with a thumbnail, its words kept for the stage display and the remote
      const welcome = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const all = await new Promise(
          (r) =>
            (db.transaction("presentations").objectStore("presentations").getAll().onsuccess = (
              e,
            ) => r(e.target.result)),
        );
        return all
          .find((x) => x.title === "Welcome")
          .slides.map((s) => ({ ...s.drawn, words: s.texts.flatMap((t) => t.lines) }));
      });
      expectEqual(
        welcome,
        [
          {
            file: "PowerPoint/pptx-Welcome.pptx/slide-1.webp",
            thumb: "PowerPoint/pptx-Welcome.pptx/slide-1-small.webp",
            width: 3840,
            height: 2160,
            words: ["Welcome to worship", "Grace and peace to you"],
          },
          {
            file: "PowerPoint/pptx-Welcome.pptx/slide-2.webp",
            thumb: "PowerPoint/pptx-Welcome.pptx/slide-2-small.webp",
            width: 3840,
            height: 2160,
            words: ["Announcements", "Choir practice on Thursday"],
          },
        ],
        "Welcome, as LibreOffice drew it",
      );
      // shown so: in Preview, its thumbnails, and live
      await tab(page, "Presentations");
      await page
        .getByTestId("presentation-item")
        .filter({ has: page.getByText("Welcome", { exact: true }) })
        .click();
      await page
        .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
        .waitFor();
      expectEqual(
        await thumbs(page, "Preview").locator("[data-testid=drawn-slide]").count(),
        2,
        "its thumbnails, LibreOffice's too",
      );
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      await output.locator("[data-testid=drawn-slide]").waitFor();
      await output.waitForFunction(() => !document.querySelector("[data-state=leaving]"));
      await output.screenshot({ path: `${out}/output-pptx-drawn.png` });
      await tab(page, "Songs");
    },
  ],
];
