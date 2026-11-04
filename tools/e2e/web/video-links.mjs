// Web e2e scenarios: video links, a picture link, a page.
import { expect, expectEqual, out } from "../lib.mjs";
import {
  confirmed,
  context,
  GREEN,
  LIVE_NOTE,
  mediaCard,
  output,
  page,
  panel,
  png,
  press,
  RED,
  scheduleItem,
  scheduleTitles,
  songRows,
  tab,
  thumbs,
  URL,
} from "./setup.mjs";

export const scenarios = [
  [
    "video links: a YouTube link played on the output and paused from Live; a picture link downloaded; a song's video link; a page",
    async () => {
      // the sites stand in: a player that reports what it is told, and a still
      // (it says where it is as YouTube's does: infoDelivery, every quarter second, once listened to; 2 minutes long)
      const standIn = `<body style="margin:0;background:#c81e1e"><script>
        let t = 0, playing = true, muted = false, timer = 0;
        const say = () => parent.postMessage(JSON.stringify({ event: "infoDelivery", info: { currentTime: t, duration: 120, playerState: playing ? 1 : 2, muted } }), "*");
        addEventListener("message", (e) => { try {
          const d = JSON.parse(e.data);
          if (d.event === "listening" && !timer) timer = setInterval(() => { if (playing) t = Math.min(120, t + 0.25); say(); }, 250);
          if (d.event !== "command") return;
          if (d.func === "playVideo") playing = true;
          if (d.func === "pauseVideo") playing = false;
          if (d.func === "seekTo") t = d.args[0];
          if (d.func === "mute") muted = true;
          if (d.func === "unMute") muted = false;
          parent.postMessage({ standIn: d.func }, "*");
        } catch {} });
      </script></body>`;
      await context.route(/^https:\/\/www\.youtube\.com\/embed\//, (r) =>
        r.fulfill({ contentType: "text/html", body: standIn }),
      );
      await context.route(/^https:\/\/i\.ytimg\.com\//, (r) =>
        r.fulfill({ contentType: "image/png", body: png(RED, 64, 36) }),
      );
      await output.evaluate(() => {
        window.told = [];
        addEventListener("message", (e) => e.data?.standIn && window.told.push(e.data.standIn));
      });

      // a YouTube video, kept in the library and put in the schedule
      await tab(page, "Media");
      const addLink = async (link) => {
        await page.getByRole("button", { name: "Add a link…" }).first().click();
        const dialog = page.getByRole("dialog", { name: "Add a link" });
        await dialog.getByLabel("Link").fill(link);
        return dialog;
      };
      let dialog = await addLink("https://www.youtube.com/watch?v=AbCdEfGhIjK");
      await dialog.getByLabel("Title").fill("Welcome Video");
      await dialog.getByText("The controls over Live play, pause, seek and mute it.").waitFor();
      await page.screenshot({ path: `${out}/link-dialog.png` });
      await dialog.getByRole("button", { name: "Add to the schedule" }).click();
      await dialog.waitFor({ state: "detached" });
      await page.getByRole("radio", { name: "Links" }).click();
      expectEqual(
        await page.getByTestId("link-item").locator("[data-slot=card-title]").allInnerTexts(),
        ["Welcome Video"],
        "the link in the library",
      );
      expectEqual(await page.getByTestId("media-item").count(), 0, "only links shown");
      await page.getByRole("radio", { name: "All" }).click();

      // live: the output plays it, Live shows a still
      await scheduleItem(page, "Welcome Video").dblclick();
      await output.waitForFunction(() =>
        document
          .querySelector("iframe[data-kind=embed-frame]")
          ?.src.includes("youtube.com/embed/AbCdEfGhIjK"),
      );
      await output.waitForFunction(() => window.told.includes("playVideo"), null, {
        timeout: 10_000,
      });
      expectEqual(
        await page.locator('iframe:not([title="LibreOffice"])').count(),
        0,
        "no player in the operator window",
      );
      await panel(page, "Live").locator("[data-kind=embed-poster]").first().waitFor();
      // its controls over the Live monitor (0.24): how long it is and where, as the player says; pause, seek, mute
      const live = panel(page, "Live");
      await live.getByTestId("media-duration").getByText("2:00").waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await output.waitForFunction(() => window.told.includes("pauseVideo"));
      await page.getByRole("button", { name: "Play", exact: true }).waitFor();
      await live.getByLabel("Where the video is").fill("60");
      await output.waitForFunction(() => window.told.includes("seekTo"));
      await live
        .getByTestId("media-at")
        .getByText(/^1:0\d$/)
        .waitFor({ timeout: 5_000 });
      await live.getByRole("button", { name: "Mute" }).click();
      await output.waitForFunction(() => window.told.includes("mute"));
      await live.getByRole("button", { name: "Turn the sound on" }).waitFor();
      await page.screenshot({ path: `${out}/live-media-controls.png` });
      await live.getByRole("button", { name: "Turn the sound on" }).click();
      await output.waitForFunction(() => window.told.includes("unMute"));
      await page.getByRole("button", { name: "Play", exact: true }).click();
      // Clear keeps a video, like a picture; Black takes it off
      await press(page, "c");
      await output.waitForTimeout(400);
      expectEqual(
        await output.locator("iframe[data-kind=embed-frame]").count(),
        1,
        "still there in Clear",
      );
      await press(page, "c");
      await press(page, "b");
      await output.waitForFunction(() => !document.querySelector("iframe[data-kind=embed-frame]"));
      await press(page, "b");
      await output.waitForFunction(() => document.querySelector("iframe[data-kind=embed-frame]"));
      await output.screenshot({ path: `${out}/output-embed.png` });

      // a video of the library's (0.24): on the output with its controls under Live; paused and sought there, the output's follows
      await tab(page, "Media");
      await mediaCard(page, "EWM-ewm_bg #1_14.HD720.mp4").dblclick();
      await scheduleItem(page, "EWM-ewm_bg #1_14.HD720.mp4").dblclick();
      await output.waitForFunction(
        () => document.querySelector("video[data-media-video]")?.readyState >= 1,
      );
      await live
        .getByTestId("media-duration")
        .getByText(/^\d+:\d\d$/)
        .waitFor({ timeout: 10_000 });
      await page.getByRole("button", { name: "Pause", exact: true }).click();
      await output.waitForFunction(() => document.querySelector("video[data-media-video]").paused);
      await live.getByLabel("Where the video is").fill("2");
      await output.waitForFunction(
        () => Math.abs(document.querySelector("video[data-media-video]").currentTime - 2) < 0.5,
      );
      await page.getByRole("button", { name: "Play", exact: true }).click();
      await output.waitForFunction(() => !document.querySelector("video[data-media-video]").paused);
      // the browser here plays it muted (nobody clicked the output window): it says so
      expect(
        await live.getByRole("button", { name: /^(Mute|Turn the sound on)$/ }).count(),
        "its sound button",
      );
      // the YouTube video live again, as the rest of this scenario has it
      await scheduleItem(page, "Welcome Video").dblclick();
      await output.waitForFunction(() => document.querySelector("iframe[data-kind=embed-frame]"));

      // a picture at a link: downloaded into the library
      // (here a site of the test's own on this machine; against a deployed copy, that site's icon)
      const { createServer } = await import("node:http");
      const site = createServer((_, res) =>
        res.writeHead(200, { "Content-Type": "image/png" }).end(png(GREEN, 96, 54)),
      );
      await new Promise((r) => site.listen(0, "127.0.0.1", r));
      const [pictureUrl, pictureName] = process.env.E2E_URL
        ? [`${URL}icon-512.png`, "icon-512.png"]
        : [`http://127.0.0.1:${site.address().port}/Sunrise%20Link.png`, "Sunrise Link.png"];
      try {
        dialog = await addLink(pictureUrl);
        await dialog.getByText("A picture or video file", { exact: false }).waitFor();
        await dialog.getByRole("button", { name: "Download into the library" }).click();
        // the outcome, not the progress ("Downloading…", "Adding…") before it
        await page
          .locator("[data-slot=toast]")
          .filter({ hasText: /^(Added|Couldn't|.*: not a)/ })
          .first()
          .waitFor({ timeout: 30_000 });
        expectEqual(
          await page.locator("[data-slot=toast] span").first().innerText(),
          "Added 1 picture",
          "the picture downloaded",
        );
        await mediaCard(page, pictureName).waitFor();
      } finally {
        site.close();
      }

      // any other page: shown if its site allows; said so
      dialog = await addLink("example.org/welcome");
      await dialog
        .getByText("Many sites don't allow being shown inside another page", { exact: false })
        .waitFor();
      await dialog.getByRole("button", { name: "Cancel" }).click();

      // a song's video link, to the schedule from Preview
      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("Abide With Me");
      await songRows(page).first().getByRole("button", { name: "Edit song" }).click();
      const links = page
        .getByRole("form", { name: "Song editor" })
        .getByRole("group", { name: "Links" });
      await links.getByRole("button", { name: "Add link" }).click();
      await links.getByLabel("Link 1 label").fill("Choir recording");
      await links.getByLabel("Link 1 address").fill("youtu.be/AbCdEfGhIjK");
      await page
        .getByRole("form", { name: "Song editor" })
        .getByRole("button", { name: /^Save/ })
        .click();
      await songRows(page).first().click();
      await panel(page, "Preview").getByRole("button", { name: "Links" }).click();
      await page.getByRole("menuitem", { name: "Add “Choir recording” to the schedule" }).click();
      expectEqual(
        (await scheduleTitles(page)).at(-1),
        "Abide With Me: Choir recording",
        "the song's video in the schedule",
      );
      await page.getByPlaceholder("Search titles and lyrics").fill("");

      // not deleted while live; then deleted
      await tab(page, "Media");
      const card = page.getByTestId("link-item").filter({ hasText: "Welcome Video" });
      const deleteIt = async () => {
        await card.hover();
        await card.getByRole("button", { name: "Actions for Welcome Video" }).click();
        await page.getByRole("menuitem", { name: "Delete" }).click();
      };
      // deleted while live, as asked: it comes off the output
      const asked = confirmed(page);
      await deleteIt();
      expect((await asked).includes(LIVE_NOTE), `the question says it is live: ${await asked}`);
      await card.waitFor({ state: "detached" });
      await output.waitForFunction(() => !document.querySelector("iframe[data-kind=embed-frame]"));
      expectEqual(await thumbs(page, "Live").count(), 0, "nothing live");
      await context.unroute(/^https:\/\/www\.youtube\.com\/embed\//);
      await context.unroute(/^https:\/\/i\.ytimg\.com\//);
      await tab(page, "Songs");
    },
  ],
];
