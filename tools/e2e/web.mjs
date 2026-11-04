// End-to-end tests of the web app in headless, muted Chrome.
//
//   npm run build && node tools/e2e/web.mjs      against the production build (vite preview)
//   E2E_DEV=1 node tools/e2e/web.mjs             against the dev server
//   E2E_URL=https://…/presenter/ node tools/e2e/web.mjs   against a deployed copy
//
// Needs reference/extract (tools/re/extract.sh) and Google Chrome.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { unzipSync, zipSync } from "fflate";
import { chromium } from "playwright-core";
import { deck } from "../../packages/core/test/pptxDeck.ts";
import { animatedDeck } from "../../packages/core/test/animatedDeck.ts";
import { ZEFANIA } from "../../packages/core/test/zefaniaSample.ts";
import { docx, pdf } from "../../packages/core/test/documentSamples.ts";
import {
  expect,
  expectEqual,
  Failure,
  out,
  outputState,
  overflowingText,
  ref,
  root,
  run,
  signInIfAsked,
  startApi,
  tempDir,
  TEST_PASSWORD,
  watchErrors,
} from "./lib.mjs";
import { lookAt } from "./look.mjs";

const PORT = 4317;
const API_PORT = 4320;
// What reference/profile (a first-run EasyWorship profile) holds: 37 song + 37 scripture themes, 23 images and videos.
const PROFILE_THEMES = 74;
const PROFILE_MEDIA = 23;
const URL = process.env.E2E_URL ?? `http://localhost:${PORT}/`;
const stopApi = process.env.E2E_URL ? null : await startApi(API_PORT);
const server = process.env.E2E_URL
  ? null
  : spawn(
      "npx",
      ["vite", ...(process.env.E2E_DEV ? [] : ["preview"]), "--port", String(PORT), "--strictPort"],
      {
        cwd: `${root}apps/web`,
        stdio: "ignore",
        env: { ...process.env, PRESENTER_API_PORT: String(API_PORT) },
      },
    );
// The microphone, for listening for verses: Chrome's stand-in, saying a reference (macOS's say), again and again.
const SAID = "Please turn with me to the gospel of John, chapter three, verse sixteen.";
const microphone = join(tempDir("microphone"), "said.wav");
execFileSync("say", ["-o", `${microphone}.aiff`, SAID]);
execFileSync("afconvert", [
  "-f",
  "WAVE",
  "-d",
  "LEI16@16000",
  "-c",
  "1",
  `${microphone}.aiff`,
  microphone,
]);
// Muted: these runs must never play sound. Chrome's default autoplay policy is
// kept on purpose; the output window has to work under it.
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: [
    "--mute-audio",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${microphone}`,
  ],
});
await lookAt(browser);
const errors = [];

// Each browser context is a computer, signed in to its own account unless it is given one.
const accounts = new WeakMap();
let lastAccount = 0;
/** A page of the app, signed in. `refusals`: the server will refuse it on purpose (a wrong password, a revoked sign-in), so only script errors count. */
async function open(context, account, { refusals = false, path = "" } = {}) {
  if (account) accounts.set(context, account);
  if (!accounts.has(context)) accounts.set(context, `e2e-${++lastAccount}`);
  const page = await context.newPage();
  if (refusals) page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  else watchErrors(page, errors);
  for (let i = 0; ; i++) {
    try {
      await page.goto(URL + path);
      break;
    } catch (e) {
      if (i > 60) throw e;
      await page.waitForTimeout(250);
    }
  }
  await signInIfAsked(page, accounts.get(context));
  return page;
}

/** A PDF of 16:9 pages, each one colour ([r, g, b], 0 to 1): as PowerPoint would draw a deck. */
function pdfOf(colours) {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Kids[${colours.map((_, i) => `${3 + 2 * i} 0 R`).join(" ")}]/Count ${colours.length}>>`,
  ];
  for (const [i, [r, g, b]] of colours.entries()) {
    const content = `${r} ${g} ${b} rg 0 0 960 540 re f`;
    objects.push(
      `<</Type/Page/Parent 2 0 R/MediaBox[0 0 960 540]/Contents ${4 + 2 * i} 0 R>>`,
      `<</Length ${content.length}>>\nstream\n${content}\nendstream`,
    );
  }
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const offset = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return offset;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** A small PNG of one colour, [r, g, b]. */
function png([r, g, b], w = 32, h = 18) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bits per channel
  ihdr[9] = 2; // RGB
  const row = Buffer.from([0, ...Array.from({ length: w }, () => [r, g, b]).flat()]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const RED = [200, 30, 30],
  BLUE = [30, 60, 200],
  GREEN = [30, 160, 60];
const picture = (name, colour, w, h) => ({
  name,
  mimeType: "image/png",
  buffer: png(colour, w, h),
});
/** The colour in the middle of the first picture shown inside an element (a card, a monitor, the output). */
async function colourIn(locator) {
  for (let i = 0; ; i++) {
    const c = await locator.evaluate(async (el) => {
      const layer = [...el.querySelectorAll(".layer")].find((l) =>
        getComputedStyle(l).backgroundImage.startsWith("url("),
      );
      const url = layer && /url\("(.*)"\)/.exec(getComputedStyle(layer).backgroundImage)?.[1];
      if (!url) return null;
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [img.width, img.height];
      const g = canvas.getContext("2d");
      g.drawImage(img, 0, 0);
      return [...g.getImageData(img.width >> 1, img.height >> 1, 1, 1).data.slice(0, 3)];
    });
    if (c || i > 100) return c;
    await new Promise((r) => setTimeout(r, 100));
  }
}
/** Waits for a confirmation, answers yes, and returns what it asked. */
const confirmed = (page) =>
  new Promise((resolve) =>
    page.once("dialog", (d) => {
      resolve(d.message());
      void d.accept();
    }),
  );
const declined = (page) =>
  new Promise((resolve) =>
    page.once("dialog", (d) => {
      resolve(d.message());
      void d.dismiss();
    }),
  );
const LIVE_NOTE = "It is live: deleting it takes it off the output.";
/** Whether closing the tab would ask first (the browser's "Leave site?"): the app cancels its beforeunload. */
const leaveAsks = (p) =>
  p.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true });
    dispatchEvent(e);
    return e.defaultPrevented;
  });
const syncNow = async (q) => {
  await q.getByRole("button", { name: /^Sync:/ }).click();
  await q.getByRole("button", { name: "Sync now" }).click();
  await q.keyboard.press("Escape");
  await q.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 15_000 });
};

/** Waits for a button to be enabled. */
const expectEnabled = async (button, timeout = 30_000) =>
  button
    .page()
    .waitForFunction((el) => !el.disabled, await button.elementHandle({ timeout }), { timeout });
const tab = (page, name) => page.getByRole("tab", { name, exact: true }).click();
const songRows = (page) => page.getByTestId("song-row");
const songTitles = (page) => songRows(page).getByTestId("song-title").allInnerTexts();
const scheduleItems = (page) => page.getByTestId("schedule-item");
const scheduleItem = (page, title) => scheduleItems(page).filter({ hasText: title });
const scheduleTitles = (page) => scheduleItems(page).getByTestId("item-title").allInnerTexts();
const panel = (page, name) => page.getByRole("region", { name, exact: true });
const thumbs = (page, name) => panel(page, name).getByTestId("slide-thumb");
/** Waits until LibreOffice has drawn every slide of a presentation (its status shows only a few seconds); fails with why it didn't. */
async function drawnBy(page, title, timeout = 300_000) {
  const why = page.getByText(`"${title}" is shown as the app draws it`, { exact: false });
  for (const end = Date.now() + timeout; Date.now() < end; await page.waitForTimeout(500)) {
    if (await why.isVisible()) throw new Failure(await why.innerText());
    const done = await page.evaluate(async (title) => {
      const db = await new Promise(
        (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
      );
      const all = await new Promise(
        (r) =>
          (db.transaction("presentations").objectStore("presentations").getAll().onsuccess = (e) =>
            r(e.target.result)),
      );
      const p = all.find((x) => x.title === title);
      return Boolean(
        p?.slides.length && p.slides.every((s) => s.drawn || s.background?.kind === "video"),
      );
    }, title);
    if (done) return;
  }
  throw new Failure(`LibreOffice didn't draw "${title}" in ${timeout / 1000} s`);
}
/**
 * A PowerPoint saved in LibreOffice: "Added/Saved the presentation", or what replaces it at once when
 * its pictures come from the PDF saved with it ("LibreOffice drew the slides"); then the slides it has.
 */
async function savedDeck(page, title, slides, timeout = 60_000) {
  const said = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  await page
    .getByText(
      new RegExp(
        `^((Added|Saved) the presentation "${said(title)}"|LibreOffice drew the slides of "${said(title)}")`,
      ),
    )
    .waitFor({ timeout });
  await drawnBy(page, title, timeout);
  const count = await page.evaluate(async (title) => {
    const db = await new Promise(
      (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
    );
    const all = await new Promise(
      (r) =>
        (db.transaction("presentations").objectStore("presentations").getAll().onsuccess = (e) =>
          r(e.target.result)),
    );
    return all.find((x) => x.title === title)?.slides.length;
  }, title);
  expectEqual(count, slides, `the slides of "${title}"`);
}
const thumbLabels = (page, name) => thumbs(page, name).getByTestId("slide-label").allInnerTexts();
/** The selected slide's label in Preview or Live. */
const currentLabel = (page, name) =>
  thumbs(page, name)
    .and(page.locator("[aria-current=true]"))
    .getByTestId("slide-label")
    .innerText();
const pressedModes = (page) =>
  page.getByRole("button", { name: /^(Black|Clear|Logo)/, pressed: true });
const themeCard = (page, title) =>
  page.getByTestId("theme-card").filter({ hasText: title }).first();
/** A theme card's action: Set as default, Apply to selected item, Edit, Duplicate. */
const themeAction = async (page, title, action) => {
  await themeCard(page, title).getByRole("button", { name: "Theme actions" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};
const bibleSelect = (page) => page.getByLabel("Bible", { exact: true });
const mediaCard = (page, name) =>
  page.getByTestId("media-item").filter({ has: page.getByText(name, { exact: true }) });
/** A media card's action: Set as logo, New song theme with it, New scripture theme with it, Delete. */
const mediaAction = async (page, name, action) => {
  await mediaCard(page, name)
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};
const press = (page, key) => page.locator("body").press(key);
/** Shows the schedule panel's list of saved schedules, unless it is showing. */
const showSaved = async (page) => {
  const button = page.getByRole("button", { name: "Saved schedules" });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
};
/** Opens a saved schedule from that list. */
const openSaved = async (page, title) => {
  await showSaved(page);
  await page
    .getByTestId("saved-schedule")
    .filter({ has: page.getByText(title, { exact: true }) })
    .first()
    .getByRole("button")
    .first()
    .click();
};
const savedTitles = async (page) => {
  await showSaved(page);
  const titles = await page.getByTestId("saved-schedule").locator(".saved-title").allInnerTexts();
  await page.keyboard.press("Escape");
  return titles;
};
const mainMenu = async (page, item) => {
  await page.getByRole("button", { name: "Main menu" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};
/** The open schedule, as this computer keeps it. */
const storedSchedule = (page) =>
  page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("presenter.device")).scheduleId;
    return JSON.parse(localStorage.getItem("presenter.docs.schedules"))[id].data;
  });

let themesDefault;
let context, page, output;
/** A port nothing listens on: where the app looks for the companion, outside the scenarios that run one. */
const NO_COMPANION = 47395;

/**
 * PowerPoint as the companion drives it, stood in for (Animated.pptx: three
 * clicks on its first slide, one on its second, none on its third), and its
 * slideshow window's pictures (red, green, blue: its slides). `asked`: what it
 * was asked; `shown()`: the colour in the middle of the output's PowerPoint layer.
 */
async function standInPowerPoint() {
  // its slides' pictures: red, green, blue
  const colours = ["#c00000", "#00a000", "#0000c0"];
  const pictures = (
    await page.evaluate(
      (colours) =>
        colours.map((c) => {
          const canvas = Object.assign(document.createElement("canvas"), {
            width: 160,
            height: 90,
          });
          const g = canvas.getContext("2d");
          g.fillStyle = c;
          g.fillRect(0, 0, 160, 90);
          return canvas.toDataURL("image/jpeg").split(",")[1];
        }),
      colours,
    )
  ).map((b) => Buffer.from(b, "base64"));
  // PowerPoint as the companion drives it: its show from a slide, a click at a time (Animated.pptx: three, one, none)
  const clicks = [3, 1, 0];
  const asked = [];
  let at = { slide: 1, click: 0, from: 1, done: false };
  const powerpoint = {
    available: async () => true,
    open: async (bytes) => {
      asked.push(`open ${bytes.length > 1000}`);
      return "deck";
    },
    pdf: async () => {
      asked.push("pdf");
      return pdfOf([
        [0.8, 0, 0],
        [0, 0.6, 0],
        [0, 0, 0.8],
      ]);
    },
    show: async (_id, from) => {
      asked.push(`show from ${from}`);
      at = { slide: from, click: 0, from, done: false };
      return "PowerPoint Slide Show - [deck]";
    },
    async step(id, action) {
      asked.push(action);
      if (action === "next") {
        if (at.click < clicks[at.slide - 1]) at.click++;
        else if (at.slide < clicks.length) at = { ...at, slide: at.slide + 1, click: 0 };
        else at.done = true;
      } else if (at.done) at.done = false;
      else if (at.click > 0) at.click--;
      else if (at.slide > at.from) at = { ...at, slide: at.slide - 1, click: clicks[at.slide - 2] };
      return this.state(id);
    },
    state: async () => ({ slide: at.slide, done: at.done }),
    stop: async () => {},
    close: async () => void asked.push("close"),
  };
  const capture = {
    async watch(_title, onFrame) {
      const timer = setInterval(() => onFrame(pictures[at.slide - 1]), 50);
      return { stop: async () => clearInterval(timer) };
    },
  };
  /** The colour at the middle of the output's PowerPoint layer: its slide. */
  const shown = () =>
    output.evaluate(() => {
      const [r, g, b] = document
        .querySelector("canvas.slideshow")
        .getContext("2d")
        .getImageData(960, 540, 1, 1).data;
      return ["red", "green", "blue"][[r, g, b].indexOf(Math.max(r, g, b))];
    });
  return { powerpoint, capture, asked, shown, at: () => at };
}

const ok = await run("web e2e", [
  [
    "starts empty without errors",
    async () => {
      const empty = await browser.newContext();
      const p = await open(empty);
      expect(
        await p.getByText("No songs yet").isVisible(),
        "the empty song library explains how to import",
      );
      await tab(p, "Scripture");
      expect(
        await p.getByText("No Bibles yet").isVisible(),
        "the empty scripture tab explains how to import",
      );
      expectEqual(await leaveAsks(p), false, "closing the tab with nothing live doesn't ask");
      await empty.close();
    },
  ],

  [
    "imports an EasyWorship profile folder",
    async () => {
      if (!existsSync(ref.profile))
        return console.log("      (skipped: no reference/profile snapshot)");
      const fresh = await browser.newContext();
      const p = await open(fresh);
      await p.setInputFiles('input[aria-label="Import profile folder"]', ref.profile);
      await p.getByText(/^Default: 223 songs/).waitFor({ timeout: 90_000 });
      expectEqual(await songRows(p).count(), 223, "songs listed");
      await tab(p, "Media");
      expectEqual(
        await p.getByTestId("media-item").count(),
        PROFILE_MEDIA,
        "images and videos listed",
      );
      await tab(p, "Themes");
      expectEqual(
        await p.getByTestId("theme-card").count(),
        PROFILE_THEMES + 2,
        "song and scripture themes, plus the two defaults",
      );
      await fresh.close();
    },
  ],

  [
    "a library stored by the earlier version (before accounts) is kept and goes to the account",
    async () => {
      const old = await browser.newContext();
      // the earlier layout, written from a blank page of the same origin (the app must not run first)
      const pkg = unzipSync(readFileSync(ref.pkg));
      await old.route(`${URL}seed.html`, (r) =>
        r.fulfill({ contentType: "text/html", body: "<!doctype html><title>seed</title>" }),
      );
      await old.route(`${URL}seed/kjv.ewb`, (r) =>
        r.fulfill({ body: readFileSync(ref.bibles[0]) }),
      );
      await old.route(`${URL}seed/old.jpg`, (r) =>
        r.fulfill({
          contentType: "image/jpeg",
          body: Buffer.from(pkg["Resources/Images/Vivid Gradient Still.jpg"]),
        }),
      );
      const seed = await old.newPage();
      await seed.goto(`${URL}seed.html`);
      await seed.evaluate(async () => {
        const bytes = new Uint8Array(await (await fetch("seed/kjv.ewb")).arrayBuffer());
        const blob = await (await fetch("seed/old.jpg")).blob();
        const db = await new Promise((resolve, reject) => {
          const req = indexedDB.open("presenter", 2);
          req.onupgradeneeded = () => {
            for (const [name, keyPath] of [
              ["songs", "id"],
              ["themes", "id"],
              ["presentations", "id"],
              ["bibles", "id"],
              ["media", "path"],
              ["kv", null],
            ])
              req.result.createObjectStore(name, keyPath ? { keyPath } : undefined);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        const tx = db.transaction(["songs", "bibles", "media"], "readwrite");
        tx.objectStore("songs").put({
          id: "old-song",
          title: "Old Hymn",
          author: "",
          copyright: "",
          administrator: "",
          ccli: "",
          tags: "",
          sections: [{ label: "Verse 1", lines: ["Kept from before accounts"] }],
        });
        tx.objectStore("bibles").put({
          id: "KJV",
          name: "King James Version",
          abbrev: "KJV",
          bytes,
        });
        tx.objectStore("media").put({ path: "Images/Old.jpg", blob });
        await new Promise((r) => (tx.oncomplete = r));
        db.close();
        localStorage.setItem(
          "presenter.schedule",
          JSON.stringify({
            title: "Old Plan",
            items: [
              { id: "o1", type: "song", songId: "old-song", title: "Old Hymn" },
              {
                id: "o2",
                type: "scripture",
                bibleId: "KJV",
                passage: "Jn 3:16",
                title: "Jn 3:16 (KJV)",
              },
              { id: "o3", type: "media", path: "Images/Old.jpg", title: "Old.jpg" },
            ],
          }),
        );
        localStorage.setItem("presenter.settings", JSON.stringify({ logo: "Images/Old.jpg" }));
      });
      await seed.close();

      const p = await open(old);
      expectEqual(
        await p.getByLabel("Schedule title").inputValue(),
        "Old Plan",
        "the schedule it had open",
      );
      expectEqual(await scheduleTitles(p), ["Old Hymn", "Jn 3:16 (KJV)", "Old.jpg"], "its items");
      // (items show as missing until the library has loaded)
      await p.waitForFunction(() => !document.querySelector("[data-missing]"), null, {
        timeout: 30_000,
      });
      await scheduleItem(p, "Jn 3:16").click();
      expectEqual(await thumbLabels(p, "Preview"), ["John 3:16"], "the Bible works");
      await scheduleItem(p, "Old.jpg").click();
      await p.waitForFunction(() =>
        [...document.querySelectorAll("[aria-label=Preview] [data-testid=monitor] .layer")].some(
          (l) => getComputedStyle(l).backgroundImage.startsWith('url("blob:'),
        ),
      );
      expectEqual(await songTitles(p), ["Old Hymn"], "the song");
      await tab(p, "Media");
      await p
        .getByTestId("media-item")
        .filter({ hasText: "Old.jpg" })
        .getByText("Logo", { exact: true })
        .waitFor(); // the logo setting
      // and the server has it all now
      await p.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 30_000 });
      const { token } = await (
        await fetch(`${URL}api/login`, {
          method: "POST",
          body: JSON.stringify({ name: accounts.get(old), password: TEST_PASSWORD }),
        })
      ).json();
      const { docs } = await (
        await fetch(`${URL}api/changes?since=0`, { headers: { Authorization: `Bearer ${token}` } })
      ).json();
      const stores = docs
        .filter((d) => d.data)
        .map((d) => d.store)
        .sort();
      expectEqual(
        stores,
        ["bibles", "media", "schedules", "settings", "songs"],
        "records on the server",
      );
      const hashes = docs
        .filter((d) => d.store === "bibles" || d.store === "media")
        .map((d) => d.data.hash);
      const { missing } = await (
        await fetch(`${URL}api/files/missing`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({ hashes }),
        })
      ).json();
      expectEqual(missing, [], "files the server lacks");
      await old.close();
    },
  ],

  [
    "imports the demo package and three Bibles",
    async () => {
      context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      // the live site reaching the companion on this computer: Chrome's "local network access", allowed as a user would
      if (process.env.E2E_URL)
        await context.grantPermissions(["local-network-access"], {
          origin: new globalThis.URL(process.env.E2E_URL).origin,
        });
      page = await open(context);
      // never a companion this computer may be running (it would play presentations in its PowerPoint): one scenario runs its own
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        NO_COMPANION,
      );
      await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg, ...ref.bibles]);
      await page.getByText("RVA.ewb:").waitFor({ timeout: 90_000 });
      await songRows(page).first().waitFor();
      expectEqual(await songRows(page).count(), 223, "songs listed");
      // the flow below checks content, so it runs without transitions; one scenario tests them
      await page.getByLabel("Transition", { exact: true }).selectOption("none:");
      await tab(page, "Media");
      expectEqual(await page.getByTestId("media-item").count(), 9, "images and videos listed");
      await tab(page, "Themes");
      // 25 song + 25 scripture themes from the package, plus the built-in default of each
      expectEqual(
        await page.getByTestId("theme-card").count(),
        52,
        "song and scripture themes listed",
      );
      await tab(page, "Scripture");
      const bibles = await bibleSelect(page).locator("option").allInnerTexts();
      expectEqual(bibles.length, 3, "Bible count");
      expect(
        bibles.includes("King James Version") && bibles.includes("Reina-Valera Antigua"),
        `Bibles offered: ${bibles}`,
      );
    },
  ],

  [
    "rejects files it can't import",
    async () => {
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hi"),
      });
      await page
        .getByText(
          "notes.txt: not a picture, video, Word or PDF document, PowerPoint file (.pptx), EasyWorship package (.ewpck) or Bible (.ewb, Zefania .xml)",
        )
        .waitFor();
    },
  ],

  [
    "searches song titles, then lyrics",
    async () => {
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("mighty fortress");
      expectEqual(await songTitles(page), ["A Mighty Fortress Is Our God"], "title search");
      await search.fill("blessed jesus");
      expect(
        (await songTitles(page)).includes("A Heart Like Thine"),
        "lyrics search finds A Heart Like Thine",
      );
      // punctuation doesn't matter, in the search or the song
      await search.fill("A heart, like thine!");
      expectEqual(await songTitles(page), ["A Heart Like Thine"], "search without punctuation");
      await search.fill("zzzz no such song");
      expectEqual(await songRows(page).count(), 0, "no match");
    },
  ],

  [
    "builds a schedule, reorders it and keeps it after a reload",
    async () => {
      const search = page.getByPlaceholder("Search titles and lyrics");
      for (const title of ["Amazing Grace", "A Mighty Fortress Is Our God", "A Heart Like Thine"]) {
        await search.fill(title);
        await songRows(page).filter({ hasText: title }).first().dblclick();
      }
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      await page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse").fill("Jn 3:16-18");
      await page.keyboard.press("Enter");
      await tab(page, "Media");
      await page
        .getByTestId("media-item")
        .filter({ hasText: "Vivid Gradient Still.jpg" })
        .dblclick();
      expectEqual(
        await scheduleTitles(page),
        [
          "Amazing Grace",
          "A Mighty Fortress Is Our God",
          "A Heart Like Thine",
          "Jn 3:16-18 (KJV)",
          "Vivid Gradient Still.jpg",
        ],
        "schedule",
      );

      const item = (title) => scheduleItem(page, title);
      await item("A Heart Like Thine").hover();
      await item("A Heart Like Thine").getByTitle("Move up").click();
      await item("A Mighty Fortress").hover();
      await item("A Mighty Fortress").getByTitle("Remove").click();
      expectEqual(
        await scheduleTitles(page),
        ["Amazing Grace", "A Heart Like Thine", "Jn 3:16-18 (KJV)", "Vivid Gradient Still.jpg"],
        "after move and remove",
      );

      await page.reload();
      await scheduleItems(page).first().waitFor();
      expectEqual(
        await scheduleTitles(page),
        ["Amazing Grace", "A Heart Like Thine", "Jn 3:16-18 (KJV)", "Vivid Gradient Still.jpg"],
        "after reload",
      );
    },
  ],

  [
    "previews an item's slides with labels",
    async () => {
      await scheduleItem(page, "A Heart Like Thine").click();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Chorus 1", "Verse 1", "Verse 2", "Verse 3", "Verse 4"],
        "slide labels",
      );
      await scheduleItem(page, "Jn 3:16-18").click();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["John 3:16", "John 3:17", "John 3:18"],
        "verse labels",
      );
    },
  ],

  [
    "sets a default song theme and applies another to one item",
    async () => {
      await tab(page, "Themes");
      await themeAction(page, "Fall Skies 1", "Set as default");
      await scheduleItem(page, "A Heart Like Thine").click();
      await themeAction(page, "Cobalt Abyss", "Apply to selected item");
      await page.reload();
      await scheduleItems(page).first().waitFor();
      await tab(page, "Themes");
      // the cards draw once the library has loaded
      await page
        .getByTestId("theme-card")
        .and(page.locator("[data-default]"))
        .filter({ hasText: "Fall Skies 1" })
        .waitFor({ timeout: 10_000 })
        .catch(() => {});
      expect(
        (await page
          .getByTestId("theme-card")
          .and(page.locator("[data-default]"))
          .filter({ hasText: "Fall Skies 1" })
          .count()) === 1,
        "default song theme survives a reload",
      );
    },
  ],

  [
    "takes a song live: the output window opens with it, on a video background",
    async () => {
      await scheduleItem(page, "Amazing Grace").click();
      // Go live opens the output (Settings, Screens), its first time
      [output] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Go live", exact: true }).click(),
      ]);
      watchErrors(output, errors);
      await output.setViewportSize({ width: 960, height: 540 });
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();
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
      await output.waitForFunction(() => !document.querySelector(".text-box"));
      expect((await outputState(output)).video, "Clear keeps the background");
      await press(page, "ArrowLeft");
      expectEqual((await outputState(output)).text, null, "Clear stays on when the slide changes");
      await press(page, "c");
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();

      await press(page, "b");
      await output.waitForFunction(
        () => !document.querySelector(".stage .layer, .stage .text-box"),
      );
      await output.screenshot({ path: `${out}/output-black.png` });
      await press(page, "b");
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();

      await tab(page, "Media");
      await mediaAction(page, "Echo Morph Still.jpg", "Set as logo");
      await press(page, "l");
      await output.waitForFunction(() =>
        [...document.querySelectorAll(".layer")].some((l) =>
          getComputedStyle(l).backgroundImage.startsWith("url("),
        ),
      );
      expectEqual((await outputState(output)).text, null, "Logo hides the text");
      await output.screenshot({ path: `${out}/output-logo.png` });
      await press(page, "l");
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();

      // Take off: Live is empty and the output shows nothing, without showing something else first
      await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
      await output.waitForFunction(
        () => !document.querySelector(".track-layer:not(.leaving) .text-box"),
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
      [output] = await Promise.all([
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
      const textLayers = () => output.locator(".track-text .track-layer").count();

      await press(page, "ArrowRight");
      await output.locator(".track-text .track-layer.leaving").waitFor();
      expectEqual(await textLayers(), 2, "text layers mid-transition");
      expectEqual(
        await output.locator(".track-background .track-layer").count(),
        1,
        "background layers (same theme: not animated)",
      );
      // about halfway through a push to the left: the old text has moved left, the new is still coming in from the right
      await output.waitForTimeout(600);
      const shift = await output.evaluate(() => {
        const x = (el) => new DOMMatrix(getComputedStyle(el).transform).m41;
        return {
          leaving: x(document.querySelector(".track-text .track-layer.leaving")),
          incoming: x(document.querySelector(".track-text .track-layer:not(.leaving)")),
        };
      });
      expect(
        shift.leaving < -200 && shift.incoming > 200,
        `layers moving mid-push, got ${JSON.stringify(shift)}`,
      );
      await output.screenshot({ path: `${out}/output-transition.png` });
      await output.waitForFunction(
        () => document.querySelectorAll(".track-text .track-layer").length === 1,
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
        () => document.querySelectorAll(".track-text .track-layer").length === 1,
        null,
        { timeout: 5000 },
      );

      // Black fades the background out too, then nothing is left
      await press(page, "b");
      await output.locator(".track-background .track-layer.leaving").waitFor();
      await output.waitForFunction(
        () => !document.querySelector(".stage .layer, .stage .text-box"),
        null,
        { timeout: 5000 },
      );
      await press(page, "b");
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();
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
        "cube:left": [".track-text .track-layer:not(.leaving)", "transform", /^matrix3d/],
        "cube:up": [".track-text .track-layer:not(.leaving)", "transform", /^matrix3d/],
        "hextile:": [".track-text .track-layer:not(.leaving)", "clipPath", /^path\("M/],
        "pageflip:left": [".track-text .track-layer.leaving", "transform", /^matrix3d/],
        "pageflip:right": [".track-text .track-layer.leaving", "transform", /^matrix3d/],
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
          await output.locator(".track-background .track-layer.leaving").waitFor({ timeout: 300 });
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
                  [...document.querySelectorAll(".track-text .track-layer")]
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
              const stage = document.querySelector(".stage-frame").getBoundingClientRect();
              return [...document.querySelectorAll(".track-text .track-layer")].map((el) => {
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
            document.querySelectorAll(".track-background .track-layer, .track-text .track-layer")
              .length === 2,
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
      await scheduleItem(page, "Jn 3:16-18").dblclick();
      await output.getByText("16 For God so loved the world").waitFor();
      expectEqual((await outputState(output)).caption, "John 3:16 (KJV)", "scripture caption");
      await output.screenshot({ path: `${out}/output-scripture.png` });
      await press(page, "End"); // not bound: nothing should happen
      await press(page, "ArrowRight");
      await output.getByText("17 For God sent not his Son").waitFor();
      await scheduleItem(page, "Vivid Gradient Still.jpg").dblclick();
      await output.waitForFunction(
        () =>
          !document.querySelector(".text-box") &&
          [...document.querySelectorAll(".layer")].some((l) =>
            getComputedStyle(l).backgroundImage.startsWith("url("),
          ),
      );
      await output.screenshot({ path: `${out}/output-media.png` });
    },
  ],

  [
    "imports a PowerPoint file and shows its slides live: as the app draws them at once, then as LibreOffice draws them",
    async () => {
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Sunday.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: Buffer.from(deck()),
      });
      let dialog = page.getByRole("dialog", { name: "Import Sunday.pptx" });
      expectEqual(
        await dialog.getByRole("radio").count(),
        0,
        "a PowerPoint file is its slides: nothing to choose",
      );
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await page
        .getByText('Added the presentation "Sunday": 2 slides; LibreOffice is drawing them…')
        .waitFor();
      // till LibreOffice has drawn them, the app does
      await tab(page, "Presentations");
      await page.getByTestId("presentation-item").filter({ hasText: "Sunday" }).click();
      expectEqual(await thumbLabels(page, "Preview"), ["Slide 1", "Slide 3"], "its slides");
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      await output.getByText("Welcome & Worship").waitFor();
      const look = await output.evaluate(() => {
        const title = [...document.querySelectorAll(".track-layer:not(.leaving) .text-fit")].find(
          (e) => e.innerText === "Welcome & Worship",
        );
        const s = getComputedStyle(title);
        return {
          color: s.color,
          font: s.fontFamily,
          weight: s.fontWeight,
          pictures: document.querySelectorAll(".track-layer:not(.leaving) .slide-image").length,
        };
      });
      expectEqual(
        look,
        { color: "rgb(31, 42, 68)", font: "Georgia, sans-serif", weight: "400", pictures: 1 },
        "the title as the deck styles it, and its picture",
      );
      expect(await output.getByText("• First point").isVisible(), "the bulleted body");
      await output.waitForFunction(() => !document.querySelector(".leaving"));
      await output.screenshot({ path: `${out}/output-pptx.png` });
      // what is actually on top in the middle of the title (the DOM can hold text that is covered)
      const onTop = await output.evaluate(() => {
        const title = [
          ...document.querySelectorAll(".track-layer:not(.leaving) .text-fit > div"),
        ].find((e) => e.innerText === "Welcome & Worship");
        const r = title.getBoundingClientRect();
        return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.innerText;
      });
      expectEqual(onTop, "Welcome & Worship", "the title is visible, not covered");
      // then LibreOffice's drawing, in its place, live: its hidden slide left out, as the app leaves it out
      await drawnBy(page, "Sunday");
      await output.locator("[data-testid=drawn-slide]").waitFor();
      await output.waitForFunction(() => !document.querySelector(".leaving"));
      expectEqual(
        await output.getByText("Welcome & Worship").count(),
        0,
        "the title is in LibreOffice's picture now, not the app's text",
      );
      await output.screenshot({ path: `${out}/output-pptx-drawn-sunday.png` });
      // importing the same file again replaces it
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Sunday.pptx",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(deck()),
      });
      dialog = page.getByRole("dialog", { name: "Import Sunday.pptx" });
      await dialog.getByRole("button", { name: "Add the presentation" }).click();
      await page.getByText('Added the presentation "Sunday": 2 slides', { exact: false }).waitFor();
      await drawnBy(page, "Sunday");
      expectEqual(
        await page.getByTestId("presentation-item").filter({ hasText: "Sunday" }).count(),
        1,
        "one copy",
      );
      await tab(page, "Songs");
    },
  ],

  [
    "where LibreOffice can't run (Firefox, Safari), a deck is the app's drawing, said so; drawn from its menu where it can",
    async () => {
      // a computer of its own, without the offline copy (it would answer for office.html), where LibreOffice says it can't run
      const elsewhere = await browser.newContext({ serviceWorkers: "block" });
      try {
        const p = await open(elsewhere);
        await p.route("**/office.html*", (r) =>
          r.fulfill({
            contentType: "text/html",
            body: `<script>parent.postMessage({ type: "office", state: "unsupported" }, location.origin)</script>`,
          }),
        );
        await p.setInputFiles('input[aria-label="Import files"]', {
          name: "Later.pptx",
          mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          buffer: readFileSync(`${root}tools/e2e/fixtures/Welcome.pptx`),
        });
        await p
          .getByRole("dialog", { name: "Import Later.pptx" })
          .getByRole("button", { name: "Add the presentation" })
          .click();
        await p
          .getByText(`"Later" is shown as the app draws it: this browser can't run LibreOffice`, {
            exact: false,
          })
          .waitFor({ timeout: 60_000 });
        await p.unroute("**/office.html*");
        await tab(p, "Presentations");
        const later = p.getByTestId("presentation-item").filter({ hasText: "Later" });
        await later.click();
        await p.locator("[aria-label=Preview] [data-testid=monitor] .text-box").first().waitFor();
        expectEqual(
          await p
            .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
            .count(),
          0,
          "the app's own drawing",
        );
        // where it can: drawn when asked, and then not offered
        await later.hover();
        await later.getByRole("button", { name: "Actions for Later" }).click();
        await p.getByRole("menuitem", { name: "Draw with LibreOffice" }).click();
        await p.getByText('LibreOffice is drawing the slides of "Later"…').waitFor();
        await drawnBy(p, "Later");
        await p
          .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
          .waitFor();
        await later.hover();
        await later.getByRole("button", { name: "Actions for Later" }).click();
        expectEqual(
          await p.getByRole("menuitem", { name: "Draw with LibreOffice" }).count(),
          0,
          "not offered once drawn",
        );
      } finally {
        await elsewhere.close();
      }
    },
  ],

  [
    "a PowerPoint presentation with animations, live, without the companion: LibreOffice plays it on the output when chosen, a click at a time, opened ahead while in Preview; Live follows its slides; Black over it; off in Settings",
    async () => {
      await page.getByRole("button", { name: "Settings" }).click();
      await page
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Screens", exact: true })
        .click();
      await page.getByLabel("Play them in LibreOffice where PowerPoint can't").check();
      await page.keyboard.press("Escape");
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "Animated.pptx",
        mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: Buffer.from(animatedDeck()),
      });
      await page
        .getByRole("dialog", { name: "Import Animated.pptx" })
        .getByRole("button", { name: "Add the presentation" })
        .click();
      await drawnBy(page, "Animated");
      await tab(page, "Presentations");
      // in Preview, with no other presentation live (the output has one LibreOffice): opened ahead, unseen; live, played at once, over a black stage
      if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
        await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
      await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
      await output
        .locator('iframe.slideshow.ready[data-file$="/Animated.pptx"]')
        .waitFor({ state: "attached", timeout: 120_000 });
      expectEqual(
        await output.locator("iframe.slideshow.covering").count(),
        0,
        "unseen while in Preview",
      );
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      const tag = page
        .getByRole("region", { name: "Live" })
        .getByRole("img", { name: "Slideshow" });
      await tag.waitFor({ timeout: 120_000 });
      await output.locator("iframe.slideshow.covering").waitFor();
      await output.waitForFunction(() => !document.querySelector(".leaving"));
      expectEqual(
        await output.locator("[data-testid=drawn-slide]").count(),
        0,
        "the app's picture of the slide gone from under it",
      );
      /** Next or Previous at a presenter's pace (a press a second, during transitions too), and the Live slide then. */
      const press = async (key, want, what) => {
        await page.keyboard.press(key);
        await page.waitForTimeout(1000);
        expectEqual(await currentLabel(page, "Live"), want, what);
      };
      // its three bullets, a click each, on its first slide; then its second slide, whose box comes on a click
      await press("ArrowRight", "Slide 1", "the first bullet: still the first slide");
      await press("ArrowRight", "Slide 1", "the second bullet");
      await output.screenshot({ path: `${out}/output-slideshow.png` });
      await press("ArrowRight", "Slide 1", "the third bullet");
      await press("ArrowRight", "Slide 2", "then the next slide");
      await press("ArrowRight", "Slide 2", "its box");
      await press("ArrowRight", "Slide 3", "the last slide");
      // past its end, with nothing after it: it stays, without LibreOffice's end of the show
      await press("ArrowRight", "Slide 3", "past the end: nothing after it");
      expectEqual(
        await output.locator("iframe.slideshow.covering").count(),
        1,
        "still the slideshow on the output",
      );
      // back: the slide before, built; then a click back at a time
      await press("ArrowLeft", "Slide 2", "back: the slide before");
      await press("ArrowLeft", "Slide 2", "its box taken off");
      await press("ArrowLeft", "Slide 1", "the first slide");
      // a slide chosen in Live: from its start
      await thumbs(page, "Live").nth(2).click();
      await page.waitForTimeout(1500);
      expectEqual(await currentLabel(page, "Live"), "Slide 3", "the chosen slide");
      // Black covers it, and uncovers it
      await page.keyboard.press("b");
      await output.waitForFunction(() => !document.querySelector("iframe.slideshow.covering"));
      await page.keyboard.press("b");
      await output.locator("iframe.slideshow.covering").waitFor();
      // off in Settings: the pictures, a slide a press
      await page.getByRole("button", { name: "Settings" }).click();
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("button", { name: "Screens", exact: true }).click();
      await settings.getByLabel("Play PowerPoint animations on the output").uncheck();
      await page.keyboard.press("Escape");
      await tag.waitFor({ state: "detached" });
      await output.waitForFunction(() => !document.querySelector("iframe.slideshow.covering"));
      await thumbs(page, "Live").nth(0).click();
      await page.keyboard.press("ArrowRight");
      expectEqual(await currentLabel(page, "Live"), "Slide 2", "a press, a slide");
      await page.getByRole("button", { name: "Settings" }).click();
      await settings.getByRole("button", { name: "Screens", exact: true }).click();
      await settings.getByLabel("Play PowerPoint animations on the output").check();
      await settings.getByLabel("Play them in LibreOffice where PowerPoint can't").uncheck();
      await page.keyboard.press("Escape");
      await tab(page, "Songs");
    },
  ],

  [
    "the same presentation with the companion: PowerPoint plays it (a stand-in here, behind the real companion), its window's pictures drawn on the output, a click at a time; a slide chosen in Live starts its show there; a deck added then is drawn by PowerPoint, and edited in PowerPoint (a stand-in too), each save there coming back",
    async () => {
      const { createCompanion } = await import("../../apps/companion/companion.ts");
      const port = 47394;
      const { powerpoint, capture, asked, shown } = await standInPowerPoint();
      // Office as the companion drives it to edit a file: what it was asked, and the user's saves there, by hand
      let edited;
      const editing = {
        kinds: () => ({ pptx: true, docx: true }),
        async edit(_bytes, name, options) {
          asked.push(`edit ${name}${options.pdf ? " with its PDF" : ""}`);
          edited = options;
          return { stop() {}, done: async () => void asked.push("done") };
        },
      };
      const companion = createCompanion({
        version: "9.9.9",
        port,
        origins: [new globalThis.URL(page.url()).origin],
        powerpoint,
        capture,
        editing,
      });
      await companion.start();
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      const press = async (key, want, colour, what) => {
        await page.keyboard.press(key);
        await page.waitForTimeout(500);
        expectEqual([await currentLabel(page, "Live"), await shown()], [want, colour], what);
      };
      try {
        if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
          await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        await tab(page, "Presentations");
        await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
        // opened ahead in PowerPoint, unseen
        await output
          .locator('canvas.slideshow.ready[data-file$="/Animated.pptx"]')
          .waitFor({ state: "attached", timeout: 30_000 });
        expectEqual(
          await output.locator(".slideshow.covering").count(),
          0,
          "unseen while in Preview",
        );
        expectEqual(await output.locator("iframe.slideshow").count(), 0, "no LibreOffice");
        await page.getByRole("button", { name: "Go live", exact: true }).click();
        await page
          .getByRole("region", { name: "Live" })
          .getByRole("img", { name: "Slideshow" })
          .waitFor();
        await output.locator("canvas.slideshow.covering").waitFor();
        expectEqual(await shown(), "red", "its first slide, as PowerPoint shows it");
        await output.screenshot({ path: `${out}/output-powerpoint.png` });
        await press("ArrowRight", "Slide 1", "red", "the first bullet");
        await press("ArrowRight", "Slide 1", "red", "the second");
        await press("ArrowRight", "Slide 1", "red", "the third");
        await press("ArrowRight", "Slide 2", "green", "the next slide");
        await press("ArrowRight", "Slide 2", "green", "its box");
        await press("ArrowRight", "Slide 3", "blue", "the last slide");
        await press("ArrowRight", "Slide 3", "blue", "past the end: nothing after it");
        await press("ArrowLeft", "Slide 2", "green", "back: the slide before");
        await press("ArrowLeft", "Slide 2", "green", "its box taken off");
        await press("ArrowLeft", "Slide 1", "red", "the first slide");
        // a slide chosen in Live: PowerPoint's show starts again there, and back from it, from the slide before
        await thumbs(page, "Live").nth(2).click();
        await page.waitForTimeout(500);
        expectEqual(
          [await currentLabel(page, "Live"), await shown()],
          ["Slide 3", "blue"],
          "the chosen slide",
        );
        await press("ArrowLeft", "Slide 2", "green", "back from where its show started");
        expectEqual(
          asked.filter((a) => a.startsWith("show") || a.startsWith("open")),
          ["open true", "show from 1", "show from 3", "show from 2"],
          "what PowerPoint was asked to open and show",
        );
        expectEqual(asked.includes("close"), false, "still open");
        await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        await output.waitForFunction(() => !document.querySelector(".slideshow.covering"));
        // a deck added now: its pictures are PowerPoint's (its PDF), not LibreOffice's
        await page.setInputFiles('input[aria-label="Import files"]', {
          name: "Drawn.pptx",
          mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          buffer: Buffer.from(animatedDeck()),
        });
        await page
          .getByRole("dialog", { name: "Import Drawn.pptx" })
          .getByRole("button", { name: "Add the presentation" })
          .click();
        await page.getByText('PowerPoint drew the slides of "Drawn"').waitFor({ timeout: 30_000 });
        await drawnBy(page, "Drawn");
        expectEqual(
          asked.slice(-3),
          ["open true", "pdf", "close"],
          "PowerPoint asked for its PDF, and closed it",
        );
        // edited: in PowerPoint, not LibreOffice; each save there is kept, its pictures PowerPoint's PDF
        const drawn = page.getByTestId("presentation-item").filter({ hasText: "Drawn" });
        // in Preview meanwhile: its first slide's picture, as PowerPoint drew it
        await drawn.click();
        const picture = () =>
          page
            .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide] .layer")
            .first()
            .evaluate((l) => l.style.background);
        await page
          .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
          .waitFor();
        const before = await picture();
        await drawn.hover();
        await drawn.getByRole("button", { name: "Actions for Drawn" }).click();
        await page.getByRole("menuitem", { name: "Edit in PowerPoint" }).click();
        const ed = page.getByRole("dialog", { name: "Edit Drawn.pptx" });
        await ed.getByText("is open in PowerPoint", { exact: false }).waitFor();
        await ed.getByTestId("office-app-state").getByText("Not saved yet.").waitFor();
        expectEqual(
          asked.at(-1),
          "edit Drawn.pptx with its PDF",
          "opened there, with its PDF asked for",
        );
        expectEqual(await page.locator(".office-editor").count(), 0, "not LibreOffice's editor");
        await page.screenshot({ path: `${out}/edit-in-powerpoint.png` });
        // saved there as two slides
        edited.onSaved(
          readFileSync(`${root}tools/e2e/fixtures/Welcome.pptx`),
          pdfOf([
            [0.9, 0.9, 0],
            [0, 0.9, 0.9],
          ]),
        );
        await ed
          .getByTestId("office-app-state")
          .getByText("Saved at", { exact: false })
          .waitFor({ timeout: 30_000 });
        const slides = () =>
          page.evaluate(async () => {
            const db = await new Promise(
              (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
            );
            const all = await new Promise(
              (r) =>
                (db.transaction("presentations").objectStore("presentations").getAll().onsuccess = (
                  e,
                ) => r(e.target.result)),
            );
            return all.find((x) => x.title === "Drawn").slides.map((s) => Boolean(s.drawn));
          });
        for (
          const end = Date.now() + 30_000;
          JSON.stringify(await slides()) !== "[true,true]" && Date.now() < end;
          await page.waitForTimeout(250)
        );
        expectEqual(
          await slides(),
          [true, true],
          "its two slides, drawn from the PDF PowerPoint saved with it",
        );
        expectEqual(asked.filter((a) => a === "pdf").length, 1, "not drawn again by opening it");
        // Preview shows the new picture under the same path
        for (
          const end = Date.now() + 10_000;
          (await picture()) === before && Date.now() < end;
          await page.waitForTimeout(200)
        );
        expect((await picture()) !== before, "Preview's picture is the slide as saved");
        await ed.getByRole("button", { name: "Done" }).click();
        await ed.waitFor({ state: "detached" });
        expectEqual(asked.at(-1), "done", "closed there");
      } finally {
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
        await companion.stop();
        // the operator looks for it again when its window is focused, as a user's coming back to it does
        await page.evaluate(() => dispatchEvent(new Event("focus")));
        await page.waitForTimeout(500);
      }
      await tab(page, "Songs");
    },
  ],

  [
    "Live's tabs: a verse in the middle of the sermon leaves its PowerPoint show as it was, at its slide and click; Back returns there, a deck in Preview meanwhile not taking its place; 1, 2, 3 pick a tab; Media its own; a tab closed; History by tab",
    async () => {
      const { createCompanion } = await import("../../apps/companion/companion.ts");
      const port = 47394;
      const { powerpoint, capture, asked, shown } = await standInPowerPoint();
      const companion = createCompanion({
        version: "9.9.9",
        port,
        origins: [new globalThis.URL(page.url()).origin],
        powerpoint,
        capture,
      });
      await companion.start();
      await page.evaluate(
        (port) => localStorage.setItem("presenter.companionPort", String(port)),
        port,
      );
      const live = panel(page, "Live");
      /** Live's tabs, as their names say, the one on the output marked with *. */
      const liveTabs = () =>
        live
          .getByRole("tab")
          .evaluateAll((ts) =>
            ts.map(
              (t) =>
                `${t.getAttribute("aria-selected") === "true" ? "*" : ""}${t.getAttribute("aria-label")}`,
            ),
          );
      const press = async (key, want, colour, what) => {
        await page.keyboard.press(key);
        await page.waitForTimeout(500);
        expectEqual([await currentLabel(page, "Live"), await shown()], [want, colour], what);
      };
      const opened = () => asked.filter((a) => a.startsWith("show") || a.startsWith("open"));
      try {
        // Live empty, its tabs too
        if (await live.getByRole("button", { name: "Take off" }).isEnabled())
          await live.getByRole("button", { name: "Take off" }).click();
        while (await live.getByRole("tab").count()) {
          // (a tab's × shows on the one on the output, and on one pointed at)
          await live.locator(".live-tab").first().hover();
          await live
            .getByRole("button", { name: /^Close the .* tab$/ })
            .first()
            .click();
        }
        expectEqual(await liveTabs(), [], "no tabs while one kind has gone live, or none");

        // the sermon: PowerPoint plays it, two clicks in
        await tab(page, "Presentations");
        await page.getByTestId("presentation-item").filter({ hasText: "Animated" }).click();
        await output
          .locator('canvas.slideshow.ready[data-file$="/Animated.pptx"]')
          .waitFor({ state: "attached", timeout: 30_000 });
        await page.getByRole("button", { name: "Go live", exact: true }).click();
        await output.locator("canvas.slideshow.covering").waitFor();
        await press("ArrowRight", "Slide 1", "red", "its first bullet");
        await press("ArrowRight", "Slide 1", "red", "its second");
        const before = opened();

        // the preacher asks for a verse: it goes live in Words; the sermon waits in Presentations, its show unseen as it was
        await scheduleItem(page, "Jn 3:16-18").dblclick();
        await output.getByText("For God so loved the world", { exact: false }).first().waitFor();
        await output.waitForFunction(() => !document.querySelector(".slideshow.covering"));
        expectEqual(
          await liveTabs(),
          ["*Words tab: Jn 3:16-18 (KJV), 1/3", "Presentations tab: Animated, 1/3 · click 2"],
          "two tabs: the verse on the output, the sermon where it was left",
        );
        expectEqual(
          await output.locator('canvas.slideshow[data-file$="/Animated.pptx"]').count(),
          1,
          "the sermon's show kept, unseen",
        );
        await page.screenshot({ path: `${out}/live-tabs.png` });
        // another deck in Preview meanwhile: the output keeps the sermon's show rather than opening that one ahead
        await tab(page, "Presentations");
        await page.getByTestId("presentation-item").filter({ hasText: "Drawn" }).click();
        await page.waitForTimeout(800);
        expectEqual(
          await output.locator('canvas.slideshow[data-file$="/Animated.pptx"]').count(),
          1,
          "still the sermon's show",
        );

        // Back: the sermon, at its slide and click, its show as it was (not opened or started again)
        await page.keyboard.press("Backspace");
        await output.locator("canvas.slideshow.covering").waitFor();
        expectEqual(
          [await currentLabel(page, "Live"), await shown()],
          ["Slide 1", "red"],
          "back at its first slide",
        );
        expectEqual(
          await liveTabs(),
          ["Words tab: Jn 3:16-18 (KJV), 1/3", "*Presentations tab: Animated, 1/3 · click 2"],
          "the sermon's tab on the output",
        );
        await press(
          "ArrowRight",
          "Slide 1",
          "red",
          "its third bullet: the click after the two before the verse",
        );
        await press("ArrowRight", "Slide 2", "green", "then its next slide");
        expectEqual(opened(), before, "PowerPoint wasn't asked to open or start it again");
        // Back again: the verse, where it was
        await page.keyboard.press("Backspace");
        await output.getByText("For God so loved the world", { exact: false }).first().waitFor();
        expectEqual(await currentLabel(page, "Live"), "John 3:16", "the verse again");
        // 2: Presentations; 1: Words
        await page.keyboard.press("2");
        await output.locator("canvas.slideshow.covering").waitFor();
        expectEqual(await currentLabel(page, "Live"), "Slide 2", "2: the sermon");

        // a picture: Media, a tab of its own, after the others
        await scheduleItem(page, "Vivid Gradient Still.jpg").dblclick();
        await output.waitForFunction(() => !document.querySelector(".slideshow.covering"));
        expectEqual(
          await liveTabs(),
          [
            "Words tab: Jn 3:16-18 (KJV), 1/3",
            "Presentations tab: Animated, 2/3",
            "*Media tab: Vivid Gradient Still.jpg",
          ],
          "Words, Presentations, Media, in that order",
        );
        // its tab closed: the one before it (the sermon) on the output again
        await live.getByRole("button", { name: "Close the Media tab" }).click();
        await output.locator("canvas.slideshow.covering").waitFor();
        expectEqual(
          await liveTabs(),
          ["Words tab: Jn 3:16-18 (KJV), 1/3", "*Presentations tab: Animated, 2/3"],
          "Media closed",
        );
        // the Back button says where it goes
        expectEqual(
          await live.getByRole("button", { name: /^Back/ }).getAttribute("aria-label"),
          "Back to Jn 3:16-18 (KJV), as it was left (Backspace)",
          "Back names the verse",
        );

        // a strip of slides wider than its panel scrolls sideways with a mouse's wheel (0.22)
        // (its slides, few here, made to overflow it: the strip narrowed)
        const strip = page
          .locator(".thumbs.strip")
          .filter({ has: page.locator(".thumb:nth-child(2)") })
          .first();
        await strip.evaluate((el) => {
          el.style.maxWidth = "120px";
          el.scrollLeft = 0;
        });
        expect(
          await strip.evaluate((el) => el.scrollWidth > el.clientWidth),
          "the strip narrower than its slides",
        );
        await strip.hover();
        await page.mouse.wheel(0, 240);
        await page.waitForTimeout(300);
        expect(
          (await strip.evaluate((el) => el.scrollLeft)) > 0,
          "the wheel scrolled the strip sideways",
        );
        await strip.evaluate((el) => (el.style.maxWidth = ""));

        // History: one entry for the sermon, through the verse in its middle; by tab, under Words, Presentations, Media
        const history = page.getByRole("region", { name: "History" });
        if (
          (await history
            .getByRole("button", { name: /^History/ })
            .getAttribute("aria-expanded")) !== "true"
        )
          await history.getByRole("button", { name: /^History/ }).click();
        await history.getByRole("radio", { name: "By tab" }).click();
        const groups = await history
          .locator(".history-tab > span:not(.filter-count)")
          .allInnerTexts();
        expectEqual(
          groups.map((g) => g.toLowerCase()),
          ["words", "presentations", "media"],
          "grouped under Live's tabs",
        );
        const sermon = history
          .getByRole("group", { name: "Presentations" })
          .getByTestId("history-entry")
          .filter({ hasText: "Animated" });
        expectEqual(
          (await sermon.first().getByTestId("history-slides").innerText()).split(" · ").slice(0, 2),
          ["Slide 1", "Slide 2"],
          "the sermon's entry goes on through the verse",
        );
        // each tab folds away (0.22), and stays so
        const presentations = history.getByRole("button", { name: /^Presentations/ });
        await presentations.click();
        expectEqual(
          await presentations.getAttribute("aria-expanded"),
          "false",
          "Presentations folded",
        );
        expectEqual(
          await history
            .getByRole("group", { name: "Presentations" })
            .getByTestId("history-entry")
            .count(),
          0,
          "its entries hidden",
        );
        expect(
          (await history
            .getByRole("group", { name: "Words" })
            .getByTestId("history-entry")
            .count()) > 0,
          "Words still open",
        );
        expect(
          (
            await page.evaluate(
              () => JSON.parse(localStorage.getItem("presenter.device") ?? "{}").historyFolded,
            )
          )?.includes("presentations"),
          "kept on this computer",
        );
        await presentations.click();
        await history.getByRole("radio", { name: "One list" }).click();
        expectEqual(await history.locator(".history-tab").count(), 0, "one list again");
        await history.getByRole("button", { name: /^History/ }).click();
      } finally {
        await page.evaluate(
          (port) => localStorage.setItem("presenter.companionPort", String(port)),
          NO_COMPANION,
        );
        await companion.stop();
        await page.evaluate(() => dispatchEvent(new Event("focus")));
        await page.waitForTimeout(500);
        // Live's tabs left empty for what follows
        if (await panel(page, "Live").getByRole("button", { name: "Take off" }).isEnabled())
          await panel(page, "Live").getByRole("button", { name: "Take off" }).click();
        while (await panel(page, "Live").getByRole("tab").count()) {
          // (a tab's × shows on the one on the output, and on one pointed at)
          await panel(page, "Live").locator(".live-tab").first().hover();
          await panel(page, "Live")
            .getByRole("button", { name: /^Close the .* tab$/ })
            .first()
            .click();
        }
      }
      await tab(page, "Songs");
    },
  ],

  [
    "slide templates, edited in LibreOffice: a built-in one through it as it was, then reset; made by AI (a stand-in here), set as default for a new presentation; taken from a PowerPoint's look; a new one, renamed and deleted with its file",
    async () => {
      await tab(page, "Themes");
      const section = page.getByRole("region", { name: "Slide templates" });
      const titles = () =>
        section.getByTestId("template-card").locator(".card-title").allInnerTexts();
      expectEqual(
        (await titles()).slice(0, 4),
        ["Charcoal", "Paper", "Midnight", "Ember"],
        "the built-in ones",
      );
      const stored = (store) =>
        page.evaluate(async (store) => {
          const db = await new Promise(
            (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
          );
          return new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).getAll().onsuccess = (e) =>
                r(e.target.result)),
          );
        }, store);
      const card = (title) =>
        section
          .getByTestId("template-card")
          .filter({ has: page.getByText(title, { exact: true }) });
      const menu = async (title, entry) => {
        await card(title).hover();
        await card(title)
          .getByRole("button", { name: `Actions for ${title}` })
          .click();
        await page.getByRole("menuitem", { name: entry, exact: true }).click();
      };
      /** The file open in LibreOffice, saved as it is. */
      const saveInOffice = async (name, shot) => {
        const ed = page.getByRole("dialog", { name: `Edit ${name}` });
        const save = ed.getByRole("button", { name: "Save", exact: true });
        await expectEnabled(save, 300_000);
        if (shot) await page.screenshot({ path: `${out}/${shot}.png` });
        await save.click();
        await ed.waitFor({ state: "detached", timeout: 60_000 });
      };
      const templateFilesOf = async (id) =>
        (await stored("media"))
          .filter((m) => m.path.startsWith(`Templates/${id}/`))
          .map((m) => m.path);
      // a template is a PowerPoint file, an example of each kind of slide, edited in LibreOffice; through it, Ember is as it was
      await menu("Ember", "Edit in LibreOffice");
      await saveInOffice("Ember.pptx", "office-template");
      await page.getByText('Saved the template "Ember"', { exact: true }).waitFor();
      await card("Ember").getByText("Built in, edited").waitFor();
      const ember = (await stored("themes")).find((t) => t.id === "template-warm");
      expectEqual(
        Object.keys(ember.frames).sort(),
        ["closing", "point", "quote", "section", "text", "title"],
        "a frame for every kind of slide, from the file",
      );
      expectEqual(
        [
          ember.frames.point.heading.color,
          ember.frames.point.heading.font.split(",")[0].replace(/"/g, ""),
          ember.frames.point.body.color,
        ],
        ["#ffffff", "Inter", "#ece2d9"],
        "its heading and text as designed",
      );
      expectEqual(
        await templateFilesOf("template-warm"),
        ["Templates/template-warm/template.pptx"],
        "its file kept",
      );
      // reset: the design again, its file gone
      page.once("dialog", (d) => d.accept());
      await menu("Ember", "Reset to original");
      await page.getByText('Reset "Ember" to the original').waitFor();
      expectEqual(await templateFilesOf("template-warm"), [], "its file gone with the edit");
      // made by AI from a description
      if (!process.env.E2E_URL) {
        await section.getByRole("button", { name: "Make one with AI…" }).click();
        const dialog = page.getByRole("dialog", { name: "A slide template by AI" });
        await dialog.getByLabel("Describe the look").fill("Gold on maroon, like our banner");
        await dialog.getByRole("button", { name: "Make it" }).click();
        await dialog.getByLabel("Template name").waitFor();
        expectEqual(
          await dialog.getByLabel("Template name").inputValue(),
          "Maroon and gold",
          "named",
        );
        expectEqual(
          await dialog.locator(".document-slides li").count(),
          6,
          "shown on every kind of slide",
        );
        await page.screenshot({ path: `${out}/template-ai.png` });
        await dialog.getByRole("button", { name: "Keep the template" }).click();
        await page.getByText('Saved the template "Maroon and gold"').waitFor();
        const card = section.getByTestId("template-card").filter({ hasText: "Maroon and gold" });
        await card.hover();
        await card.getByRole("button", { name: "Actions for Maroon and gold" }).click();
        await page.getByRole("menuitem", { name: "Set as default" }).click();
        await card.getByText("Default").waitFor();
      }
      // a new presentation starts in the default template, in LibreOffice; kept when saved
      await tab(page, "Presentations");
      await page.getByRole("button", { name: "New presentation" }).first().click();
      const ed = page.getByRole("dialog", { name: "Edit New presentation.pptx" });
      const save = ed.getByRole("button", { name: "Save", exact: true });
      await expectEnabled(save, 300_000);
      await save.click();
      await savedDeck(page, "New presentation", 1);
      await ed.waitFor({ state: "detached" });
      await page.getByTestId("presentation-item").filter({ hasText: "New presentation" }).click();
      // in the default template, and shown as LibreOffice drew it (from the PDF saved with it)
      await page
        .locator("[aria-label=Preview] [data-testid=monitor] [data-testid=drawn-slide]")
        .waitFor();
      if (!process.env.E2E_URL) {
        const made = (await stored("presentations")).find((p) => p.title === "New presentation");
        expectEqual(
          [made.slides[0].background?.color, Boolean(made.slides[0].drawn)],
          ["#5a1020", true],
          "Maroon and gold's title, drawn",
        );
      }
      // a PowerPoint deck's look, as a template, finished in LibreOffice
      const sunday = page.getByTestId("presentation-item").filter({ hasText: "Sunday" });
      await sunday.hover();
      await sunday.getByRole("button", { name: "Actions for Sunday" }).click();
      await page.getByRole("menuitem", { name: "Make a template from its look" }).click();
      await saveInOffice("Sunday look.pptx");
      await page.getByText('Added the template "Sunday look"', { exact: true }).waitFor();
      const look = (await stored("themes")).find((t) => t.title === "Sunday look");
      expectEqual(
        look.frames.point.heading.font.split(",")[0].replace(/"/g, ""),
        "Georgia",
        "its title's font, for the heading",
      );
      await tab(page, "Themes");
      expect((await titles()).includes("Sunday look"), "kept with the templates");
      // a new template: the default one's copy, in LibreOffice; renamed, then deleted with its file
      await section.getByRole("button", { name: "New template" }).click();
      await saveInOffice("New template.pptx");
      await page.getByText('Added the template "New template"', { exact: true }).waitFor();
      const made = (await stored("themes")).find((t) => t.title === "New template");
      expectEqual((await templateFilesOf(made.id)).length, 1, "its file kept");
      page.once("dialog", (d) => d.accept("Youth"));
      await menu("New template", "Rename…");
      await card("Youth").waitFor();
      page.once("dialog", (d) => d.accept());
      await menu("Youth", "Delete");
      await card("Youth").waitFor({ state: "detached" });
      // said once its file is gone too (the card goes first)
      await page.getByText('Deleted the template "Youth"', { exact: true }).waitFor();
      expectEqual(await templateFilesOf(made.id), [], "its file gone with it");
      await tab(page, "Songs");
    },
  ],

  [
    "an output window opened later shows what is live",
    async () => {
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.close();
      const [late] = await Promise.all([
        page.waitForEvent("popup"),
        page.getByRole("button", { name: "Open output" }).click(),
      ]);
      watchErrors(late, errors);
      await late.getByText("Amazing grace how sweet the sound").waitFor();
      output = late;
    },
  ],

  [
    "writes a new song in the editor; typing there leaves the output alone",
    async () => {
      // what the shortcuts would change (a background video may finish starting meanwhile)
      const shown = async () => {
        const { text, caption, layers } = await outputState(output);
        return { text, caption, layers };
      };
      // settled first: no transition running, and the same twice in a row
      await output.waitForFunction(
        () =>
          !document.querySelector(".leaving") &&
          [...document.querySelectorAll("video")].every((v) => v.readyState >= 2),
      );
      let before = await shown();
      for (let i = 0; i < 20; i++) {
        await output.waitForTimeout(250);
        const again = await shown();
        if (JSON.stringify(again) === JSON.stringify(before)) break;
        before = again;
      }
      await tab(page, "Songs");
      await page.getByRole("button", { name: "New song" }).click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("E2E Test Song");
      await editor.getByLabel("Author").fill("Test Author");
      const lyrics = editor.locator("textarea");
      // b, c, l, space and Enter are live-output shortcuts everywhere else
      await lyrics.pressSequentially(
        "Verse 1\nbe clear, let it be\nline two\n\nChorus\nsing it loud\n\nsecond chorus slide",
      );
      expectEqual(await shown(), before, "output after typing in the lyrics box");
      expectEqual(await pressedModes(page).count(), 0, "no Black/Clear/Logo toggled");
      expectEqual(
        await editor.getByTestId("slide-label").allInnerTexts(),
        ["Verse 1", "Chorus", "Chorus"],
        "editor preview slides",
      );
      // the editor takes the library's place: Live stays in view, and the shortcuts
      // work there too once the focus is out of the fields
      expect(
        (await panel(page, "Live").isVisible()) &&
          (await page.getByTestId("schedule-list").isVisible()),
        "Live and the schedule in view while editing",
      );
      await page.evaluate(() => document.activeElement?.blur());
      await press(page, "b");
      await output.waitForFunction(
        () => !document.querySelector(".stage .layer, .stage .text-box"),
      );
      await press(page, "b");
      await output.locator(".track-layer:not(.leaving) .text-box.main").waitFor();
      await page.screenshot({ path: `${out}/song-editor.png` });
      await editor.getByRole("button", { name: "Save" }).click();
      await editor.waitFor({ state: "detached" });

      await page.getByPlaceholder("Search titles and lyrics").fill("sing it loud");
      await songRows(page).filter({ hasText: "E2E Test Song" }).dblclick();
      await page.getByRole("button", { name: "Go live", exact: true }).click();
      await output.getByText("be clear, let it be").waitFor();
      expect((await outputState(output)).caption.includes("Test Author"), "credit from the editor");
    },
  ],

  [
    "edits an imported song; the edit survives a reload and a re-import",
    async () => {
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("A Mighty Fortress");
      await songRows(page).first().hover();
      await songRows(page).first().getByRole("button", { name: "Edit" }).click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("A Mighty Fortress (edited)");
      await editor.getByRole("button", { name: "Save" }).click();
      // "Saved" appears once IndexedDB has the song (a reload before that would abort the write)
      await page.getByText('Saved "A Mighty Fortress (edited)"').waitFor();
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      await page.getByPlaceholder("Search titles and lyrics").fill("Mighty Fortress");
      await page.getByText("A Mighty Fortress (edited)").waitFor();
      await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg]);
      await page
        .getByText("demo.v5.ewpck: 223 songs (1 edited here kept)")
        .waitFor({ timeout: 60_000 });
      await page.getByPlaceholder("Search titles and lyrics").fill("Mighty Fortress");
      expectEqual(
        await songTitles(page),
        ["A Mighty Fortress (edited)"],
        "the edit survived the re-import",
      );
    },
  ],

  [
    "deleting a scheduled, live song marks its item missing",
    async () => {
      // the live window was reloaded above: reopen the output and take the new song live again
      await scheduleItem(page, "E2E Test Song").dblclick();
      await output.getByText("be clear, let it be").waitFor();
      await scheduleItem(page, "E2E Test Song").click();
      await panel(page, "Preview").getByRole("button", { name: "Edit song" }).click();
      // while it is live, the question says deleting takes it off the output
      const asked = declined(page);
      await page.getByRole("button", { name: "Delete song" }).click();
      expect((await asked).includes(LIVE_NOTE), `the question says it is live: ${await asked}`);
      await scheduleItem(page, "Amazing Grace").dblclick();
      await output.getByText("Amazing grace", { exact: false }).first().waitFor();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete song" }).click();
      await page.getByRole("form", { name: "Song editor" }).waitFor({ state: "detached" });
      await scheduleItem(page, "E2E Test Song").and(page.locator("[data-missing]")).waitFor();
    },
  ],

  [
    "saves the schedule to a file, starts a new one, and opens the file again",
    async () => {
      await page.getByLabel("Schedule title").fill("Sunday Service");
      const before = await scheduleTitles(page);
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        mainMenu(page, "Export schedule file…"),
      ]);
      expectEqual(download.suggestedFilename(), "Sunday Service.schedule.json", "file name");
      const file = `${out}/Sunday Service.schedule.json`;
      await download.saveAs(file);
      const saved = JSON.parse(readFileSync(file, "utf8"));
      expectEqual(
        saved.schedule.items.map((i) => i.title),
        before,
        "items in the file",
      );
      // the deleted E2E Test Song is not in the library, so its copy can't be in the file
      expect(
        saved.songs.some((s) => s.title === "Amazing Grace") &&
          !saved.songs.some((s) => s.title === "E2E Test Song"),
        "songs carried in the file",
      );

      await page.getByRole("button", { name: "New schedule" }).click();
      expectEqual(await scheduleTitles(page), [], "a new schedule is empty");
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Untitled schedule",
        "new title",
      );

      await page.setInputFiles('input[aria-label="Open schedule file"]', file);
      await page.getByText('Opened "Sunday Service"').waitFor();
      expectEqual(await scheduleTitles(page), before, "items after opening");
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Sunday Service",
        "title after opening",
      );

      const bad = `${out}/damaged.schedule.json`;
      writeFileSync(bad, "{ not json");
      await page.setInputFiles('input[aria-label="Open schedule file"]', bad);
      await page.getByText("damaged.schedule.json: not a schedule file (not JSON)").waitFor();
      expectEqual(await scheduleTitles(page), before, "a damaged file leaves the schedule alone");
    },
  ],

  [
    "opens an EasyWorship schedule file (experimental, built from the demo's database)",
    async () => {
      // main.db with the presentation schema plus media/, as the binary describes EasyWorship's schedule files
      const pkg = unzipSync(readFileSync(ref.pkg));
      const file = `${out}/From EasyWorship.ewsx`;
      writeFileSync(
        file,
        zipSync({
          "main.db": pkg["Data/PresentationLayouts.db"],
          "media/Sky.jpg": pkg["Resources/Images/Vivid Gradient Still.jpg"],
        }),
      );
      const before = await page.getByLabel("Schedule title").inputValue();
      await page.setInputFiles('input[aria-label="Open schedule file"]', file);
      await page
        .getByText('Opened EasyWorship schedule "From EasyWorship.ewsx": 1 items')
        .waitFor();
      expectEqual(await scheduleTitles(page), ["Introduction"], "items");
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "From EasyWorship",
        "title from the file name",
      );
      await scheduleItem(page, "Introduction").click();
      expectEqual(await thumbLabels(page, "Preview"), ["Slide 1", "Slide 2"], "its slides");
      // a file that isn't one is refused, and the schedule is left as it was
      const bad = `${out}/not-a-schedule.ewsx`;
      writeFileSync(bad, "hello");
      await page.setInputFiles('input[aria-label="Open schedule file"]', bad);
      await page
        .getByText("not-a-schedule.ewsx: not an EasyWorship schedule (not a ZIP file)")
        .waitFor();
      expectEqual(await scheduleTitles(page), ["Introduction"], "unchanged by a bad file");
      // back to the schedule the rest of the run uses; the EasyWorship one stays in the list
      await openSaved(page, before);
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        before,
        "schedule reopened",
      );
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        before,
        "still open after a reload",
      );
    },
  ],

  [
    "a schedule file brings its songs to a computer that lacks them",
    async () => {
      const elsewhere = await browser.newContext();
      const p = await open(elsewhere);
      await p.setInputFiles(
        'input[aria-label="Open schedule file"]',
        `${out}/Sunday Service.schedule.json`,
      );
      await p
        .getByText(/^Opened "Sunday Service": \d+ items, \d+ songs added to the library/)
        .waitFor();
      // its songs come with it; its scripture needs a Bible this library doesn't have
      const file = JSON.parse(readFileSync(`${out}/Sunday Service.schedule.json`, "utf8"));
      const carried = new Set(file.songs.map((s) => s.id));
      const expected = file.schedule.items
        .filter((i) => i.type === "scripture" || (i.type === "song" && !carried.has(i.songId)))
        .map((i) => i.title);
      expect(
        expected.length > 0 && expected.length < file.schedule.items.length,
        "the file has both kinds of item",
      );
      expectEqual(
        await scheduleItems(p)
          .and(p.locator("[data-missing]"))
          .getByTestId("item-title")
          .allInnerTexts(),
        expected,
        "missing items",
      );
      await scheduleItem(p, "Amazing Grace").click();
      expect((await thumbs(p, "Preview").count()) > 0, "Amazing Grace has its slides here");
      await elsewhere.close();
    },
  ],

  [
    "collections and tags filter the songs",
    async () => {
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("");
      await page.getByRole("button", { name: "New collection" }).click();
      await page.getByLabel("Collection name").fill("Christmas");
      await page.getByLabel("Collection name").press("Enter");
      const christmas = page.getByTestId("collection").filter({ hasText: "Christmas" });
      await page.getByText("This collection is empty.").waitFor();
      await page.getByRole("button", { name: "All songs" }).click();
      // a song dragged onto it, another added from its row
      await search.fill("Amazing Grace");
      await songRows(page).first().dragTo(christmas);
      await search.fill("A Mighty Fortress");
      await songRows(page).first().hover();
      await songRows(page)
        .first()
        .getByRole("button", { name: /^Actions for/ })
        .click();
      await page.getByRole("menuitem", { name: "Add to Christmas" }).click();
      await search.fill("");
      await christmas.getByRole("button", { name: /^Christmas/ }).click();
      expectEqual(
        await songTitles(page),
        ["A Mighty Fortress (edited)", "Amazing Grace"],
        "the collection's songs (the first was renamed by an earlier scenario)",
      );
      expectEqual(await christmas.locator(".filter-count").textContent(), "2", "its count");
      // renamed from its menu
      await christmas.hover();
      await christmas.getByRole("button", { name: "Actions for Christmas" }).click();
      await page.getByRole("menuitem", { name: "Rename" }).click();
      await page.getByLabel("Collection name").fill("Advent");
      await page.getByLabel("Collection name").press("Enter");
      await page.getByTestId("collection").filter({ hasText: "Advent" }).waitFor();
      // tags come from the songs
      await songRows(page)
        .filter({ hasText: "Amazing Grace" })
        .getByRole("button", { name: "Edit song" })
        .click();
      const editor = page.getByRole("form", { name: "Song editor" });
      await editor.getByLabel(/^Tags/).fill("Hymn, Grace");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await page.getByRole("button", { name: "All songs" }).click();
      await page.getByRole("button", { name: /^Hymn/ }).click();
      expectEqual(await songTitles(page), ["Amazing Grace"], "songs tagged Hymn");
      await page.getByRole("button", { name: "All songs" }).click();
      await page.screenshot({ path: `${out}/library-collections.png` });
    },
  ],

  [
    "saved schedules: the list, a copy, a delete",
    async () => {
      const titles = await savedTitles(page);
      expect(
        titles.includes("Sunday Service") && titles.includes("From EasyWorship"),
        `saved schedules listed: ${titles}`,
      );
      const items = await scheduleTitles(page);
      await showSaved(page);
      // (the file opened earlier made a second "Sunday Service")
      await page
        .getByRole("button", { name: "Actions for Sunday Service", exact: true })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Duplicate" }).click();
      expectEqual(
        await page.getByLabel("Schedule title").inputValue(),
        "Sunday Service (copy)",
        "the copy is open",
      );
      expectEqual(await scheduleTitles(page), items, "the copy's items");
      page.once("dialog", (d) => d.accept());
      await showSaved(page);
      await page.getByRole("button", { name: "Actions for Sunday Service (copy)" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      expect(!(await savedTitles(page)).includes("Sunday Service (copy)"), "the copy is deleted");
      await openSaved(page, "Sunday Service");
      expectEqual(await scheduleTitles(page), items, "the original is untouched");
    },
  ],

  [
    "another computer signed in to the same account has the same library, and they stay in step",
    async () => {
      const other = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      const p = await open(other, accounts.get(context));
      // the library arrives from the server
      await p.getByText("223 songs", { exact: true }).waitFor({ timeout: 60_000 });
      expectEqual(await songRows(p).count(), 223, "songs");
      await openSaved(p, "Sunday Service");
      expectEqual(await scheduleTitles(p), await scheduleTitles(page), "the schedule");
      await p.getByTestId("collection").filter({ hasText: "Advent" }).waitFor({ timeout: 15_000 });
      expectEqual(
        await p.getByTestId("collection").locator(".filter-name").allInnerTexts(),
        ["Advent"],
        "the collections",
      );
      // and the files: a Bible, and a picture
      await scheduleItem(p, "Jn 3:16-18").click();
      await thumbs(p, "Preview").first().waitFor({ timeout: 30_000 });
      expectEqual(
        await thumbLabels(p, "Preview"),
        ["John 3:16", "John 3:17", "John 3:18"],
        "the passage, from the synced Bible",
      );
      await scheduleItem(p, "Vivid Gradient Still.jpg").click();
      await p.waitForFunction(
        () =>
          [...document.querySelectorAll("[aria-label=Preview] [data-testid=monitor] .layer")].some(
            (l) => getComputedStyle(l).backgroundImage.startsWith('url("blob:'),
          ),
        null,
        { timeout: 30_000 },
      );

      // a song made on one appears on the other; deleted there, it goes here
      await tab(p, "Songs");
      await p.getByRole("button", { name: "New song" }).click();
      const editor = p.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("Synced Song");
      await editor.getByLabel(/^Lyrics/).fill("Verse 1\nMade on the other computer");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await p.getByRole("button", { name: "Sync: Synced" }).waitFor();
      await syncNow(page);
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("Synced Song");
      await songRows(page).filter({ hasText: "Synced Song" }).waitFor({ timeout: 15_000 });
      page.once("dialog", (d) => d.accept());
      await songRows(page)
        .filter({ hasText: "Synced Song" })
        .getByRole("button", { name: "Edit" })
        .click();
      await page.getByRole("button", { name: "Delete song" }).click();
      await search.fill("");
      await page.getByRole("button", { name: "Sync: Synced" }).waitFor();
      await syncNow(p);
      await p.getByPlaceholder("Search titles and lyrics").fill("Synced Song");
      await songRows(p)
        .filter({ hasText: "Synced Song" })
        .waitFor({ state: "detached", timeout: 15_000 });

      // offline, it keeps working and keeps the change; back online, it sends it
      await other.setOffline(true);
      await p.getByRole("button", { name: "New schedule" }).click();
      await p.getByLabel("Schedule title").fill("Planned offline");
      await p.getByRole("button", { name: "Sync: Offline" }).waitFor({ timeout: 15_000 });
      await scheduleItems(p).first().waitFor({ state: "detached" });
      await other.setOffline(false);
      await syncNow(p);
      await p.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 15_000 });
      await syncNow(page);
      await showSaved(page);
      await page
        .getByTestId("saved-schedule")
        .filter({ hasText: "Planned offline" })
        .waitFor({ timeout: 15_000 }); // over the network, a moment
      await page.keyboard.press("Escape");

      // signing out of the web version takes the library off the computer
      await p.getByRole("button", { name: /^Sync:/ }).click();
      await p.getByRole("button", { name: "Sign out" }).click();
      await p.getByRole("form", { name: "Sign in" }).waitFor();
      const left = await p.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const count = (store) =>
          new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).count().onsuccess = (e) =>
                r(e.target.result)),
          );
        return {
          songs: await count("songs"),
          files: await count("files"),
          schedules: localStorage.getItem("presenter.docs.schedules"),
        };
      });
      expectEqual(left, { songs: 0, files: 0, schedules: null }, "what is left after signing out");
      await other.close();
      // the first computer still has it all
      await page.getByRole("button", { name: "Saved schedules" }).waitFor();
      await openSaved(page, "Sunday Service");
    },
  ],

  [
    "drag and drop: reorder, add from the library, apply a theme",
    async () => {
      const item = (title) => scheduleItem(page, title);
      const first = (await scheduleTitles(page))[0];
      await item("Vivid Gradient Still.jpg").dragTo(item(first));
      expectEqual(
        (await scheduleTitles(page)).slice(0, 2),
        ["Vivid Gradient Still.jpg", first],
        "dragged item now first",
      );

      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("Alleluia");
      const second = (await scheduleTitles(page))[1];
      await songRows(page).first().dragTo(item(second));
      expectEqual(
        (await scheduleTitles(page)).slice(1, 3),
        ["Alleluia Alleluia", second],
        "song dropped before the second item",
      );
      await page.getByText("Alleluia Alleluia").first().waitFor();

      // a song theme dragged onto Amazing Grace: its preview turns to Deep Ocean's gradient
      await tab(page, "Themes");
      await themeCard(page, "Deep Ocean").dragTo(item("Amazing Grace"));
      await item("Amazing Grace").click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("[aria-label=Preview] [data-testid=monitor] .layer")].some(
          (l) => l.style.background.includes("linear-gradient"),
        ),
      );
      const saved = (await storedSchedule(page)).items.find(
        (i) => i.title === "Amazing Grace",
      ).themeId;
      expect(typeof saved === "string" && saved.length > 0, "the theme is saved with the item");

      // things that are not ours (a text drag) are ignored
      const before = await scheduleTitles(page);
      await page.getByTestId("schedule-list").dispatchEvent("drop", {
        dataTransfer: await page.evaluateHandle(() => {
          const d = new DataTransfer();
          d.setData("text/plain", "hello");
          return d;
        }),
      });
      expectEqual(await scheduleTitles(page), before, "a foreign drop changes nothing");
    },
  ],

  [
    "builds a theme in the editor and shows it live",
    async () => {
      await tab(page, "Themes");
      await page.getByRole("button", { name: "New song theme" }).click();
      const editor = page.getByRole("form", { name: "Theme editor" });
      await editor.getByLabel("Theme name").fill("E2E Theme");
      await editor.getByLabel("Background", { exact: true }).selectOption("color");
      await editor.getByLabel("Background colour").fill("#224466");
      await editor.getByLabel("Text position").selectOption("lower");
      await editor.getByLabel("Text align").selectOption("left");
      await editor.getByLabel("Text colour").fill("#ffff00");
      await page.screenshot({ path: `${out}/theme-editor.png` });
      await editor.getByRole("button", { name: "Save" }).click();
      await page.getByText('Saved theme "E2E Theme"').waitFor();
      await themeAction(page, "E2E Theme", "Set as default");

      // Alleluia Alleluia (dragged in above) has no theme of its own: it uses the default
      await scheduleItem(page, "Alleluia Alleluia").dblclick();
      await output.getByText("Alleluia", { exact: false }).first().waitFor();
      const look = await output.evaluate(() => {
        const text = document.querySelector(".track-layer:not(.leaving) .text-box.main");
        const fit = text.querySelector(".text-fit");
        const stage = document.querySelector(".stage").getBoundingClientRect();
        const box = text.getBoundingClientRect();
        return {
          color: getComputedStyle(fit).color,
          align: getComputedStyle(fit).textAlign,
          background: getComputedStyle(document.querySelector(".track-background .layer"))
            .backgroundColor,
          top: +((box.top - stage.top) / stage.height).toFixed(2),
        };
      });
      expectEqual(
        look,
        { color: "rgb(255, 255, 0)", align: "left", background: "rgb(34, 68, 102)", top: 0.62 },
        "the theme on the output",
      );
      expectEqual((await outputState(output)).textOnTop, true, "text visible");
      await output.screenshot({ path: `${out}/output-own-theme.png` });

      // with the credit turned off, the song shows none
      expect((await outputState(output)).caption, "the credit shows");
      await themeAction(page, "E2E Theme", "Edit");
      await editor.getByLabel("Show credit").uncheck();
      await editor.getByRole("button", { name: "Save" }).click();
      await editor.waitFor({ state: "detached" });
      await output.waitForFunction(
        () => !document.querySelector(".track-layer:not(.leaving) .text-box.caption"),
      );
      expectEqual((await outputState(output)).textOnTop, true, "text visible without the credit");
    },
  ],

  [
    "edits an imported theme (kept on re-import); deleting a theme falls back to the default",
    async () => {
      await themeAction(page, "Deep Ocean", "Edit");
      const editor = page.getByRole("form", { name: "Theme editor" });
      await editor.getByLabel("Theme name").fill("Deep Ocean (edited)");
      await editor.getByRole("button", { name: "Save" }).click();
      await page.getByText('Saved theme "Deep Ocean (edited)"').waitFor();
      await page.setInputFiles('input[aria-label="Import files"]', [ref.pkg]);
      await page.getByText(/^demo.v5.ewpck: 223 songs/).waitFor({ timeout: 60_000 });
      await tab(page, "Songs");
      await tab(page, "Themes");
      expect(
        (await page
          .getByTestId("theme-card")
          .filter({ hasText: "Deep Ocean (edited)" })
          .count()) === 1,
        "the edited theme survived the re-import",
      );

      page.once("dialog", (d) => d.accept());
      await themeAction(page, "E2E Theme", "Edit");
      await page.getByRole("button", { name: "Delete theme" }).click();
      await page.getByText('Deleted theme "E2E Theme"').waitFor();
      // the live song had it as the default: it falls back to the built-in black theme
      await output.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".track-background .layer")).backgroundColor ===
          "rgb(0, 0, 0)",
      );

      // the built-in Default can be edited too (live at once), and reset to how it came
      await themeAction(page, "Default", "Edit");
      const builtIn = page.getByRole("form", { name: "Theme editor" });
      expectEqual(
        await builtIn.getByRole("button", { name: "Delete theme" }).count(),
        0,
        "no Delete for a built-in theme",
      );
      await builtIn.getByLabel("Background colour").fill("#335522");
      await builtIn.getByRole("button", { name: "Save" }).click();
      await builtIn.waitFor({ state: "detached" });
      await output.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".track-background .layer")).backgroundColor ===
          "rgb(51, 85, 34)",
      );
      page.once("dialog", (d) => d.accept());
      await themeAction(page, "Default", "Reset to original");
      await page.getByText('Reset "Default" to the original').waitFor();
      await output.waitForFunction(
        () =>
          getComputedStyle(document.querySelector(".track-background .layer")).backgroundColor ===
          "rgb(0, 0, 0)",
      );
    },
  ],

  [
    "presentations are edited in LibreOffice: the demo's Introduction, written as a PowerPoint file the first time and saved, is as it was, its pictures not copied; a presentation renamed",
    async () => {
      await tab(page, "Presentations");
      const stored = (store) =>
        page.evaluate(async (store) => {
          const db = await new Promise(
            (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
          );
          return new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).getAll().onsuccess = (e) =>
                r(e.target.result)),
          );
        }, store);
      const family = (font) => (font ?? "Tahoma").split(",")[0].replace(/"/g, "").trim();
      const summary = async () => {
        const p = (await stored("presentations")).find((x) => x.title === "Introduction");
        return {
          source: p.source ?? null,
          slides: p.slides.map((s) => ({
            background: s.background && {
              kind: s.background.kind,
              file: s.background.file ?? null,
              color: s.background.color ?? null,
            },
            texts: s.texts.map((t) => ({
              lines: t.lines,
              fill: t.box.fillOpacity ?? null,
              font: family(t.box.font),
              bold: t.box.bold !== false,
              align: t.box.align,
            })),
            images: s.images.map((i) => i.file),
            transition: s.transition ? `${s.transition.kind} ${s.transition.direction}` : null,
            advanceMs: s.advanceMs ?? null,
          })),
        };
      };
      const was = await summary();
      const mediaBefore = (await stored("media")).map((m) => m.path);
      const intro = page.getByTestId("presentation-item").filter({ hasText: "Introduction" });
      await intro.hover();
      await intro.getByRole("button", { name: "Actions for Introduction" }).click();
      await page.getByRole("menuitem", { name: "Edit in LibreOffice" }).click();
      const dialog = page.getByRole("dialog", { name: "Edit Introduction.pptx" });
      const save = dialog.getByRole("button", { name: "Save", exact: true });
      await expectEnabled(save, 300_000);
      await page.screenshot({ path: `${out}/office-presentation.png` });
      await save.click();
      await savedDeck(page, "Introduction", 2);
      await dialog.waitFor({ state: "detached" });
      const now = await summary();
      expect(
        now.source?.endsWith("/Introduction.pptx"),
        `the PowerPoint file is the presentation's own now: ${now.source}`,
      );
      expectEqual(now.slides, was.slides, "its slides as they were, through LibreOffice");
      // nothing new but the file and LibreOffice's drawing of its slides (not of one with a video), drawn after: its pictures are the library's own
      await drawnBy(page, "Introduction");
      const intro2 = (await stored("presentations")).find((x) => x.title === "Introduction");
      const drawnFiles = intro2.slides.flatMap((s) =>
        s.drawn ? [s.drawn.file, s.drawn.thumb] : [],
      );
      expect(
        intro2.slides.every((s) => Boolean(s.drawn) !== (s.background?.kind === "video")),
        "each slide drawn by LibreOffice, but one with a video",
      );
      expectEqual(
        (await stored("media"))
          .map((m) => m.path)
          .filter((p) => !mediaBefore.includes(p))
          .sort(),
        [now.source, ...drawnFiles].sort(),
        "nothing new but the file and its slides' pictures",
      );

      // renamed (the new presentation from the templates scenario)
      const fresh = page.getByTestId("presentation-item").filter({ hasText: "New presentation" });
      await fresh.hover();
      await fresh.getByRole("button", { name: "Actions for New presentation" }).click();
      page.once("dialog", (d) => d.accept("Welcome night"));
      await page.getByRole("menuitem", { name: "Rename…" }).click();
      await page.getByText('Renamed the presentation "Welcome night"').waitFor();
      await page.getByTestId("presentation-item").filter({ hasText: "Welcome night" }).waitFor();
      await tab(page, "Songs");
    },
  ],

  [
    "presentations: the demo's Introduction with its own transitions and auto-advance, drawn by LibreOffice",
    async () => {
      await tab(page, "Presentations");
      const row = page.getByTestId("presentation-item").filter({ hasText: "Introduction" });
      expectEqual(
        await row.getByTestId("slide-count").innerText(),
        "2 slides",
        "listed with its slide count",
      );
      await page.getByLabel("Transition", { exact: true }).selectOption("none:");
      await row.dblclick();
      await scheduleItem(page, "Introduction").waitFor();
      expectEqual(await thumbLabels(page, "Preview"), ["Slide 1", "Slide 2"], "slides");

      await page.getByRole("button", { name: "Go live", exact: true }).click();
      // the slide's own transition (Cover, 750 ms) runs although the chosen one is None
      await output.locator(".track-text .track-layer.leaving").waitFor({ timeout: 1000 });
      // as LibreOffice drew it (the scenario before edited it there)
      await output.locator("[data-testid=drawn-slide]").first().waitFor();
      await output.waitForTimeout(800);
      await output.screenshot({ path: `${out}/output-presentation.png` });
      // after 5 s it moves on by itself to the second slide
      const shown = Date.now();
      for (let i = 0; i < 80 && (await currentLabel(page, "Live")) !== "Slide 2"; i++)
        await page.waitForTimeout(100);
      const waited = Date.now() - shown;
      expect(waited > 3000, `advanced after its 5 s delay, not at once (${waited} ms)`);
      expectEqual(await currentLabel(page, "Live"), "Slide 2", "Live is on slide 2");
    },
  ],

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
        .locator(".alert.message", { hasText: "The car ABC 123 has its lights on" })
        .waitFor();
      expectEqual(
        await output.locator(".alert.nursery strong").innerText(),
        "123",
        "nursery number",
      );
      // on top of the slide, not under it (the text runs right across the nursery box's corner)
      // (elementFromPoint skips pointer-events: none, which the alerts have; lift it while looking)
      const onTop = await output.evaluate(() => {
        const layer = document.querySelector(".alerts");
        layer.style.pointerEvents = "auto";
        const hits = [".alert.message", ".alert.nursery"].map((sel) => {
          const r = document.querySelector(sel).getBoundingClientRect();
          return Boolean(
            document
              .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
              ?.closest(".alert"),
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
        () => !document.querySelector(".stage .layer, .stage .text-box"),
      );
      expect(
        await output.locator(".alert.nursery").isVisible(),
        "the nursery number stays on Black",
      );
      await page.locator("body").press("b");
      await panel.getByRole("button", { name: "Hide" }).first().click();
      await output.locator(".alert.message").waitFor({ state: "detached" });
      expect(
        await output.locator(".alert.nursery").isVisible(),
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
      expect(/^\d\d:\d\d$/.test(await stage.locator(".stage-clock").innerText()), "a clock");
      await panel.getByLabel("Stage message").fill("Five minutes left");
      await panel.getByLabel("Stage message").press("Enter");
      await stage.locator(".stage-message", { hasText: "Five minutes left" }).waitFor();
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
      await stage.locator(".stage-mode", { hasText: "CLEAR on screen" }).waitFor();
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
      await output.locator(".alert").waitFor({ state: "detached" });
      await stage.locator(".stage-message").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Alerts" }).click();
      await stage.close();
    },
  ],

  [
    "scripture: other Bibles, one-chapter books, bad references",
    async () => {
      await tab(page, "Scripture");
      const input = page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse");
      await bibleSelect(page).selectOption({ label: "Reina-Valera Antigua" });
      await input.fill("Juan 3:16");
      await page.keyboard.press("Enter");
      await scheduleItem(page, "Juan 3:16 (RVA)").dblclick();
      await output.getByText("Porque de tal manera amó Dios al mundo").waitFor();
      await bibleSelect(page).selectOption({ label: "King James Version" });
      await input.fill("Jude 3");
      expectEqual(await thumbLabels(page, "Preview"), ["Jude 1:3"], "Jude 3 means verse 3");
      await input.fill("John 99:1");
      await page.getByText("Not a passage in this Bible.").waitFor();
      expect(
        await page
          .getByRole("tabpanel")
          .getByRole("button", { name: "Add to schedule" })
          .isDisabled(),
        "can't add a bad reference",
      );
    },
  ],

  [
    "scripture by its words (0.23): the verses found, the words in a row first; previewed, opened in their chapter; accents not counting",
    async () => {
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      const input = page.getByLabel("Reference", { exact: true });
      await input.fill("having your conversation honest");
      const found = page.getByTestId("verse-found");
      await found.first().waitFor();
      expect(
        /Peter 2:12$/.test(await found.first().locator(".verse-result-ref").innerText()),
        `1 Peter 2:12 first: ${await found.first().innerText()}`,
      );
      expectEqual(
        (await found.first().locator("mark").allInnerTexts()).slice(0, 4),
        ["Having", "your", "conversation", "honest"],
        "the words marked (each time they come)",
      );
      await found.first().locator(".verse-result-main").click();
      expect(/Peter 2:12$/.test((await thumbLabels(page, "Preview"))[0]), "previewed");
      await found
        .first()
        .getByRole("button", { name: /^Open .* in its chapter$/ })
        .click();
      expect(
        /Peter 2:12$/.test(await input.inputValue()),
        "opened in its chapter: the reference typed",
      );
      await page
        .getByRole("group", { name: "Verses", exact: true })
        .getByRole("button", { name: "13", exact: true })
        .waitFor();
      // without the accents, in another Bible
      await bibleSelect(page).selectOption({ label: "Reina-Valera Antigua" });
      await input.fill("tal manera amo dios");
      expect(
        /Juan 3:16$/.test(await found.first().locator(".verse-result-ref").innerText()),
        `Juan 3:16: ${await found.first().innerText()}`,
      );
      await input.fill("zzqx words no verse has");
      await page.getByText("No verse in Reina-Valera Antigua has these words.").waitFor();
      await bibleSelect(page).selectOption({ label: "King James Version" });
      await input.fill("");
    },
  ],

  [
    "scripture picker: a book, a chapter, then a range of verses",
    async () => {
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "King James Version" });
      const group = (name) => page.getByRole("group", { name, exact: true });
      await group("Books")
        .getByRole("button", { name: /^Psalms?$/ })
        .click();
      await group("Chapters").getByRole("button", { name: "23", exact: true }).click();
      expectEqual(
        (await thumbLabels(page, "Preview")).length,
        6,
        "the whole of Psalm 23 previewed",
      );
      await group("Verses").getByRole("button", { name: "2", exact: true }).click();
      await group("Verses")
        .getByRole("button", { name: "4", exact: true })
        .click({ modifiers: ["Shift"] });
      expect(
        /^Psalms? 23:2-4$/.test(await page.getByLabel("Reference", { exact: true }).inputValue()),
        "shift-click makes a range",
      );
      const labels = await thumbLabels(page, "Preview");
      expect(
        labels.length === 3 && labels[0].endsWith("23:2") && labels[2].endsWith("23:4"),
        `verses 2 to 4 previewed: ${labels}`,
      );
      expectEqual(
        await group("Verses").getByRole("button", { pressed: true }).allInnerTexts(),
        ["2", "3", "4"],
        "the range is marked",
      );
    },
  ],

  [
    "media: pictures and videos apart",
    async () => {
      await tab(page, "Media");
      const all = await page.getByTestId("media-item").count();
      await page.getByRole("radio", { name: "Videos" }).click();
      const videos = await page.getByTestId("media-item").allInnerTexts();
      expect(
        videos.length > 0 && videos.length < all && videos.every((v) => v.includes("Video")),
        `videos only: ${videos.length} of ${all}`,
      );
      await page.getByRole("radio", { name: "Pictures" }).click();
      expectEqual(await page.getByTestId("media-item").count(), all - videos.length, "pictures");
      await page.getByRole("radio", { name: "All" }).click();
      // video thumbnails show a frame from a second in (not the black first frame of a fade-in)
      await page.waitForFunction(
        () => {
          const vs = [...document.querySelectorAll("[data-testid=media-item] video")];
          return (
            vs.length > 0 && vs.every((v) => v.readyState >= 2 && v.currentTime > 0 && !v.seeking)
          );
        },
        null,
        { timeout: 10_000 },
      );
      await page.screenshot({ path: `${out}/library-media.png` });
    },
  ],

  [
    "fit sweep: every demo song's slides fit their text boxes",
    async () => {
      // Preview every song in the library (with the default video theme) and check
      // each thumbnail and the large preview: no text may overflow its box.
      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("");
      const rows = songRows(page);
      const count = await rows.count();
      const bad = [];
      for (let i = 0; i < count; i++) {
        await rows.nth(i).click();
        await page.waitForTimeout(30);
        // not vacuous: the preview and each slide's thumbnail render text boxes
        const boxes = await panel(page, "Preview").locator(".text-fit").count();
        const shown = await thumbs(page, "Preview").count();
        expect(shown > 0 && boxes > shown, `song ${i}: ${shown} thumbnails, ${boxes} text boxes`);
        const over = await overflowingText(page);
        if (over.length)
          bad.push(`${await rows.nth(i).getByTestId("song-title").innerText()}: ${over[0]}`);
      }
      expectEqual(bad, [], "songs with overflowing text");
    },
  ],

  [
    "fit sweep: long passages fit (Esther 8:9, Psalm 119)",
    async () => {
      await tab(page, "Scripture");
      const input = page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse");
      for (const r of ["Esther 8:9", "Psalm 119", "Rev 22"]) {
        await input.fill(r);
        await thumbs(page, "Preview").first().waitFor();
        expectEqual(await overflowingText(page), [], `${r}: overflowing text`);
      }
      await page.screenshot({ path: `${out}/operator.png` });
    },
  ],

  [
    "imports a free Bible (Zefania XML) and finds passages by Cebuano or English names",
    async () => {
      await page.setInputFiles('input[aria-label="Import files"]', {
        name: "cebuano.xml",
        mimeType: "text/xml",
        buffer: Buffer.from(ZEFANIA),
      });
      await page.getByText("cebuano.xml: Cebuano Ang Biblia (Bugna Version)").waitFor();
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "Cebuano Ang Biblia (Bugna Version)" });
      const input = page.getByPlaceholder("Reference (Jn 3:16-18) or words of a verse");
      await input.fill("Juan 3:16-17");
      await thumbs(page, "Preview").first().waitFor();
      expectEqual(
        await thumbLabels(page, "Preview"),
        ["Juan 3:16", "Juan 3:17"],
        "by the Cebuano name",
      );
      await input.fill("Psalm 23:1");
      await page.waitForFunction(
        () =>
          document.querySelector("[aria-label=Preview] [data-testid=slide-label]")?.textContent ===
          "Mga Salmo 23:1",
      );
      // it is kept (and synced) like any Bible: still there after a reload
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      await tab(page, "Scripture");
      // the library's Bibles are opened as it loads
      await bibleSelect(page)
        .locator("option", { hasText: "Cebuano Ang Biblia (Bugna Version)" })
        .waitFor({ state: "attached", timeout: 30_000 });
      await bibleSelect(page).selectOption({ label: "King James Version" });

      // the default Bible (Settings, Bible): the Scripture tab opens on it
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const settings = page.getByRole("dialog", { name: "Settings" });
      await settings.getByRole("button", { name: "Bible", exact: true }).click();
      await settings
        .getByLabel("Default Bible")
        .selectOption({ label: "Cebuano Ang Biblia (Bugna Version)" });
      await settings.getByRole("button", { name: "Close" }).click();
      await tab(page, "Songs");
      await tab(page, "Scripture");
      const picked = () => bibleSelect(page).evaluate((s) => s.selectedOptions[0].textContent);
      expectEqual(
        await picked(),
        "Cebuano Ang Biblia (Bugna Version)",
        "the Scripture tab opens on the default Bible",
      );
      expect(await page.getByText("Default", { exact: true }).isVisible(), "marked as the default");
      // another made the default from its menu
      await bibleSelect(page).selectOption({ label: "King James Version" });
      expect(
        !(await page.getByText("Default", { exact: true }).isVisible()),
        "the King James isn't the default yet",
      );
      await page.getByRole("button", { name: "Bible actions" }).click();
      await page.getByRole("menuitem", { name: "Set as default" }).click();
      await page.getByText("Default", { exact: true }).waitFor();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await settings.getByRole("button", { name: "Bible", exact: true }).click();
      expectEqual(
        await settings
          .getByLabel("Default Bible")
          .evaluate((s) => s.selectedOptions[0].textContent),
        "King James Version",
        "Settings says so too",
      );
      await settings.getByRole("button", { name: "Close" }).click();
      await tab(page, "Songs");
    },
  ],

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
      const { createCompanion } = await import("../../apps/companion/companion.ts");
      const { createListening } = await import("../../apps/companion/listen.ts");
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
              rs.map((r) => r.querySelector(".model-name")?.firstChild?.textContent?.trim()),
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
              .locator(".heard-words")
              .getAttribute("title")
              .catch(() => "")} (${e.message.split("\n")[0]})`,
          );
        });
        expectEqual(await chip.locator(".heard-kind").innerText(), "said", "a reference said");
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

  [
    "adds pictures from the computer: by its button, dropped on the tab, or imported; a name taken by another file gets a number",
    async () => {
      await tab(page, "Media");
      const before = await page.getByTestId("media-item").count();
      const add = (files) =>
        page.setInputFiles('input[aria-label="Add pictures and videos"]', files);
      await add(picture("E2E Red.png", RED));
      await mediaCard(page, "E2E Red.png").waitFor();
      await page.getByText("Added 1 picture", { exact: true }).waitFor();
      // the same file under the same name is already here; another file of that name is kept apart
      await add(picture("E2E Red.png", RED));
      await add(picture("E2E Red.png", BLUE));
      await mediaCard(page, "E2E Red (2).png").waitFor();
      expectEqual(
        await page.getByTestId("media-item").count(),
        before + 2,
        "one new card for each new file",
      );
      expectEqual(await colourIn(mediaCard(page, "E2E Red.png")), RED, "the first file");
      expectEqual(
        await colourIn(mediaCard(page, "E2E Red (2).png")),
        BLUE,
        "the second file, under its own name",
      );
      // dropped from the computer onto the tab
      await page.evaluate(
        (bytes) => {
          const dt = new DataTransfer();
          dt.items.add(new File([new Uint8Array(bytes)], "E2E Dropped.png", { type: "image/png" }));
          const tabPanel = document.querySelector("[role=tabpanel] > *");
          for (const type of ["dragenter", "dragover", "drop"])
            tabPanel.dispatchEvent(
              new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }),
            );
        },
        [...png(GREEN)],
      );
      await mediaCard(page, "E2E Dropped.png").waitFor();
      // or imported with the other files
      await page.setInputFiles(
        'input[aria-label="Import files"]',
        picture("E2E Imported.png", GREEN, 40, 20),
      );
      await mediaCard(page, "E2E Imported.png").waitFor();
      // what can't be shown is refused
      await add({ name: "hymn.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3") });
      await page
        .getByText("hymn.mp3: not a picture or video this app can show", { exact: false })
        .waitFor();
      await page.screenshot({ path: `${out}/library-media-added.png` });
    },
  ],

  [
    "a theme's background: a picture added in the theme editor or picked from the library, shown live",
    async () => {
      await tab(page, "Themes");
      const wasDefault = await page
        .getByTestId("theme-card")
        .and(page.locator("[data-default]"))
        .first()
        .locator(".card-title")
        .innerText();
      await page.getByRole("button", { name: "New song theme" }).click();
      const editor = page.getByRole("form", { name: "Theme editor" });
      await editor.getByLabel("Theme name").fill("E2E Picture Theme");
      await editor.getByLabel("Background", { exact: true }).selectOption("image");
      expectEqual(
        await editor.getByTestId("picked-file").innerText(),
        "No picture chosen",
        "nothing chosen yet",
      );
      expect(
        await editor.getByRole("button", { name: /^Save/ }).isDisabled(),
        "it can't be saved without its picture",
      );
      await editor
        .locator('input[aria-label="Add a background picture"]')
        .setInputFiles(picture("E2E Green.png", GREEN, 64, 36));
      await editor.getByTestId("picked-file").filter({ hasText: "E2E Green.png" }).waitFor();
      // or one of the library's
      await editor.getByRole("button", { name: "Choose…" }).click();
      await editor
        .getByRole("group", { name: "Library pictures" })
        .getByRole("button", { name: "E2E Red (2).png" })
        .click();
      expectEqual(
        await editor.getByTestId("picked-file").innerText(),
        "E2E Red (2).png",
        "picked from the library",
      );
      await page.screenshot({ path: `${out}/theme-editor-picture.png` });
      await editor.getByRole("button", { name: "Choose…" }).click();
      await editor
        .getByRole("group", { name: "Library pictures" })
        .getByRole("button", { name: "E2E Green.png" })
        .click();
      await editor.getByRole("button", { name: /^Save/ }).click();
      await page.getByText('Saved theme "E2E Picture Theme"').waitFor();
      await themeAction(page, "E2E Picture Theme", "Set as default");
      await scheduleItem(page, "Alleluia Alleluia").dblclick();
      await output.getByText("Alleluia", { exact: false }).first().waitFor();
      expectEqual(
        await colourIn(output.locator(".track-background")),
        GREEN,
        "the picture behind the song on the output",
      );
      await output.screenshot({ path: `${out}/output-picture-theme.png` });

      // a new theme from the media tab starts with the picture
      await tab(page, "Media");
      await mediaAction(page, "E2E Red.png", "New scripture theme with it");
      expectEqual(
        await editor.getByLabel("Theme name").inputValue(),
        "E2E Red",
        "named after the picture",
      );
      expectEqual(
        await editor.getByTestId("picked-file").innerText(),
        "E2E Red.png",
        "its background",
      );
      await editor.getByRole("button", { name: "Cancel" }).click();
      await editor.waitFor({ state: "detached" });
      themesDefault = wasDefault;
    },
  ],

  [
    "deletes: what is live only when asked (it comes off the output); a picture, a presentation (its file kept, then deleted too), a Bible, several songs, a theme; another computer follows",
    async () => {
      // what is live, or behind it: the question says so, and No keeps it
      await tab(page, "Media");
      let live = declined(page);
      await mediaAction(page, "E2E Green.png", "Delete");
      expect((await live).includes(LIVE_NOTE), `the background of what is live: ${await live}`);
      await tab(page, "Songs");
      const search = page.getByPlaceholder("Search titles and lyrics");
      await search.fill("Alleluia Alleluia");
      await songRows(page)
        .first()
        .getByRole("button", { name: /^Actions for/ })
        .click();
      live = declined(page);
      await page.getByRole("menuitem", { name: "Delete song" }).click();
      expect((await live).includes(LIVE_NOTE), `a live song: ${await live}`);

      // a picture: the question says what uses it; the logo goes with it
      await tab(page, "Media");
      await mediaAction(page, "E2E Imported.png", "Set as logo");
      let asked = confirmed(page);
      await mediaAction(page, "E2E Imported.png", "Delete");
      expect(
        (await asked).includes("It is the logo."),
        `the question mentions the logo: ${await asked}`,
      );
      await mediaCard(page, "E2E Imported.png").waitFor({ state: "detached" });
      expectEqual(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem("presenter.docs.settings")).main.data.logo ?? null,
        ),
        null,
        "no logo left",
      );
      await mediaAction(page, "Echo Morph Still.jpg", "Set as logo");
      asked = confirmed(page);
      await mediaAction(page, "E2E Red (2).png", "Delete");
      await asked;
      await mediaCard(page, "E2E Red (2).png").waitFor({ state: "detached" });

      // a presentation, with the pictures only it had
      await tab(page, "Presentations");
      const sunday = page.getByTestId("presentation-item").filter({ hasText: "Sunday" });
      await sunday.hover();
      await sunday.getByRole("button", { name: "Actions for Sunday" }).click();
      await page.getByRole("menuitem", { name: "Delete" }).click();
      // asked whether to keep its file: kept, in Media, under Documents
      const asking = page.getByRole("dialog", { name: 'Delete the presentation "Sunday"' });
      await asking.getByText("Sunday.pptx").waitFor();
      await asking.getByRole("button", { name: "Delete, keep the file" }).click();
      await page
        .getByText(
          'Deleted the presentation "Sunday"; "Sunday.pptx" is kept in Media, under Documents',
        )
        .waitFor();
      await sunday.waitFor({ state: "detached" });
      const pptxMedia = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const all = await new Promise(
          (r) =>
            (db.transaction("media").objectStore("media").getAll().onsuccess = (e) =>
              r(e.target.result)),
        );
        return all
          .filter(
            (m) =>
              m.path.startsWith("PowerPoint/pptx-Sunday.pptx/") ||
              m.path.startsWith("Documents/pptx-Sunday.pptx/"),
          )
          .map((m) => m.path);
      });
      expectEqual(pptxMedia, [], "the presentation's pictures and its own copy went with it");
      await tab(page, "Media");
      await page
        .getByRole("radiogroup", { name: "Show" })
        .getByRole("radio", { name: "Documents" })
        .click();
      const kept = page.getByTestId("file-item").filter({ hasText: "Sunday.pptx" });
      await kept.hover();
      await kept.getByRole("button", { name: "Actions for Sunday.pptx" }).click();
      await page.getByRole("menuitem", { name: "Import it again…" }).click();
      const again = page.getByRole("dialog", { name: "Import Sunday.pptx" });
      await again.waitFor();
      await again.getByRole("button", { name: "Cancel" }).click();
      await kept.hover();
      await kept.getByRole("button", { name: "Actions for Sunday.pptx" }).click();
      asked = confirmed(page);
      await page.getByRole("menuitem", { name: "Delete" }).click();
      await asked;
      await kept.waitFor({ state: "detached" });
      await page
        .getByRole("radiogroup", { name: "Show" })
        .getByRole("radio", { name: "All" })
        .click();

      // a Bible: not while a passage from it is live
      await scheduleItem(page, "Juan 3:16 (RVA)").dblclick();
      await output.getByText("Porque de tal manera amó Dios al mundo").waitFor();
      await tab(page, "Scripture");
      await bibleSelect(page).selectOption({ label: "Reina-Valera Antigua" });
      const deleteBible = async () => {
        await page.getByRole("button", { name: "Bible actions" }).click();
        await page.getByRole("menuitem", { name: "Delete Reina-Valera Antigua" }).click();
      };
      live = declined(page);
      await deleteBible();
      expect((await live).includes(LIVE_NOTE), `a live passage from it: ${await live}`);
      await scheduleItem(page, "Alleluia Alleluia").dblclick();
      asked = confirmed(page);
      await deleteBible();
      expect(
        (await asked).includes("It is in a schedule"),
        `the question mentions the schedule: ${await asked}`,
      );
      await page.getByText('Deleted the Bible "Reina-Valera Antigua"').waitFor();
      expect(
        !(await bibleSelect(page).locator("option").allInnerTexts()).includes(
          "Reina-Valera Antigua",
        ),
        "gone from the list",
      );
      expect(
        (await scheduleItem(page, "Juan 3:16 (RVA)").getAttribute("title"))?.startsWith("Missing"),
        "its schedule item is marked missing",
      );

      // several songs at once: a range, less one
      await tab(page, "Songs");
      await search.fill("lord");
      const titles = await songTitles(page);
      expect(
        titles.length >= 3 && !titles.includes("Alleluia Alleluia"),
        `songs to pick from: ${titles}`,
      );
      await songRows(page).nth(0).click();
      await songRows(page)
        .nth(2)
        .click({ modifiers: ["Shift"] });
      expectEqual(
        await page.getByTestId("selected-count").innerText(),
        "3 selected",
        "a shift-click range",
      );
      await page
        .getByRole("toolbar", { name: "Selected songs" })
        .getByRole("button", { name: "Add to schedule" })
        .click();
      expectEqual(
        (await scheduleTitles(page)).slice(-3),
        titles.slice(0, 3),
        "all three added to the schedule, in order",
      );
      await songRows(page)
        .nth(1)
        .click({ modifiers: ["ControlOrMeta"] });
      expectEqual(
        await page.getByTestId("selected-count").innerText(),
        "2 selected",
        "a ⌘/ctrl-click takes one out",
      );
      asked = confirmed(page);
      await page
        .getByRole("toolbar", { name: "Selected songs" })
        .getByRole("button", { name: "Delete" })
        .click();
      expect((await asked).startsWith("Delete 2 songs?"), `the question: ${await asked}`);
      await page.getByText("Deleted 2 songs", { exact: true }).waitFor();
      const left = await songTitles(page);
      expect(
        !left.includes(titles[0]) && !left.includes(titles[2]) && left.includes(titles[1]),
        `the two are gone: ${left}`,
      );
      await search.fill("");
      const deletedSongs = [titles[0], titles[2]];

      // a theme, from its card
      await tab(page, "Themes");
      await themeAction(page, "Deep Ocean (edited)", "Duplicate");
      await page
        .getByRole("form", { name: "Theme editor" })
        .getByRole("button", { name: /^Save/ })
        .click();
      await page.getByText('Saved theme "Deep Ocean (edited) (copy)"').waitFor();
      asked = confirmed(page);
      await themeAction(page, "Deep Ocean (edited) (copy)", "Delete");
      await asked;
      await themeCard(page, "Deep Ocean (edited) (copy)").waitFor({ state: "detached" });
      await themeAction(page, themesDefault, "Set as default");

      // another computer on the account: the deletes reached it, and the added pictures with their files
      await syncNow(page);
      const other = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
      const p = await open(other, accounts.get(context));
      await tab(page, "Songs");
      const songCount = await page.getByText(/^\d+ songs$/).innerText();
      await p.getByText(songCount, { exact: true }).waitFor({ timeout: 60_000 });
      for (const t of deletedSongs)
        expectEqual(
          await songRows(p)
            .filter({ has: p.getByText(t, { exact: true }) })
            .count(),
          0,
          `${t} deleted there too`,
        );
      await tab(p, "Media");
      await mediaCard(p, "E2E Red.png").waitFor({ timeout: 30_000 });
      expectEqual(
        await colourIn(mediaCard(p, "E2E Red.png")),
        RED,
        "an added picture, its file from the server",
      );
      expectEqual(await mediaCard(p, "E2E Red (2).png").count(), 0, "a deleted picture");
      await tab(p, "Presentations");
      expectEqual(
        await p.getByTestId("presentation-item").filter({ hasText: "Sunday" }).count(),
        0,
        "the deleted presentation",
      );
      await tab(p, "Scripture");
      await bibleSelect(p).waitFor();
      expect(
        !(await bibleSelect(p).locator("option").allInnerTexts()).includes("Reina-Valera Antigua"),
        "the deleted Bible",
      );
      await other.close();
    },
  ],

  [
    "a picture deleted and added again under its name shows the new file",
    async () => {
      await tab(page, "Media");
      expectEqual(
        await colourIn(mediaCard(page, "E2E Red.png")),
        RED,
        "the old file, shown here before",
      );
      const asked = confirmed(page);
      await mediaAction(page, "E2E Red.png", "Delete");
      await asked;
      await mediaCard(page, "E2E Red.png").waitFor({ state: "detached" });
      await page.setInputFiles(
        'input[aria-label="Add pictures and videos"]',
        picture("E2E Red.png", BLUE),
      );
      await mediaCard(page, "E2E Red.png").waitFor();
      expectEqual(await colourIn(mediaCard(page, "E2E Red.png")), BLUE, "the new file on its card");
      await mediaCard(page, "E2E Red.png").dblclick();
      await scheduleItem(page, "E2E Red.png").dblclick();
      await output.waitForFunction(() => !document.querySelector(".leaving"));
      expectEqual(await colourIn(output.locator(".track-background")), BLUE, "and on the output");
      await scheduleItem(page, "Alleluia Alleluia").dblclick();

      // deleted, the server cleaned (here without its day's wait), and the same file added again in this
      // session: it goes back to the server, and another computer gets it
      if (stopApi) {
        const again = confirmed(page);
        await mediaAction(page, "E2E Red.png", "Delete");
        await again;
        await mediaCard(page, "E2E Red.png").waitFor({ state: "detached" });
        await syncNow(page);
        const cleaned = stopApi.cleanFiles({ graceMs: 0 });
        expect(
          cleaned.deleted.files > 0,
          `the server deleted the files no record names: ${JSON.stringify(cleaned)}`,
        );
        await page.setInputFiles(
          'input[aria-label="Add pictures and videos"]',
          picture("E2E Red.png", BLUE),
        );
        await mediaCard(page, "E2E Red.png").waitFor();
        await syncNow(page);
        const other = await browser.newContext();
        const p = await open(other, accounts.get(context));
        await tab(p, "Media");
        await p.waitForFunction(
          () =>
            [...document.querySelectorAll("[data-testid=media-item]")].some((c) =>
              c.textContent.includes("E2E Red.png"),
            ),
          null,
          { timeout: 30_000 },
        );
        // the file arrives after the record: its picture shows once it is fetched
        await mediaCard(p, "E2E Red.png")
          .locator(".layer")
          .and(p.locator('[style*="url("]'))
          .first()
          .waitFor({ timeout: 60_000 });
        expectEqual(
          await colourIn(mediaCard(p, "E2E Red.png")),
          BLUE,
          "on another computer, fetched from the server",
        );
        await other.close();
      }
      await tab(page, "Songs");
    },
  ],

  [
    "account settings: who is signed in, signing out the others, changing the password",
    async () => {
      // an account of its own, on two computers
      const one = await browser.newContext();
      const a = await open(one, undefined, { refusals: true });
      const name = accounts.get(one);
      const two = await browser.newContext();
      const b = await open(two, name, { refusals: true });
      await a.getByRole("button", { name: /^Sync:/ }).click();
      await a.getByRole("button", { name: "Account…" }).click();
      const dialog = a.getByRole("dialog", { name: "Settings" });
      expectEqual(await dialog.getByTestId("account-user").innerText(), name, "the user name");
      await dialog
        .getByTestId("account-devices")
        .filter({ hasText: "2 computers and browsers" })
        .waitFor();
      await a.screenshot({ path: `${out}/settings-account.png` });

      await dialog.getByRole("button", { name: "Sign out of other computers" }).click();
      await dialog.getByText("Signed out everywhere else.").waitFor();
      await dialog
        .getByTestId("account-devices")
        .filter({ hasText: "1 computer or browser" })
        .waitFor();
      await b.reload();
      await b.getByRole("form", { name: "Sign in" }).waitFor();
      await signInIfAsked(b, name);

      const form = dialog.getByRole("form", { name: "Change password" });
      const fill = async (current, next, again = next) => {
        await form.getByLabel("Current password").fill(current);
        await form.getByLabel("New password", { exact: true }).fill(next);
        await form.getByLabel("New password again").fill(again);
        await form.getByRole("button", { name: "Change password" }).click();
      };
      await fill("not-the-password", "e2e-changed-1");
      await form.getByRole("alert").filter({ hasText: "The current password is wrong." }).waitFor();
      await fill(TEST_PASSWORD, "e2e-changed-1", "e2e-changed-2");
      await form
        .getByRole("alert")
        .filter({ hasText: "The new passwords are not the same." })
        .waitFor();
      await fill(TEST_PASSWORD, "short");
      await form.getByRole("alert").filter({ hasText: "at least 8 characters" }).waitFor();
      await fill(TEST_PASSWORD, "e2e-changed-1");
      await form.getByRole("status").filter({ hasText: "Password changed." }).waitFor();
      await a.keyboard.press("Escape");
      // this computer stays signed in; the other has to sign in again, with the new password
      await syncNow(a);
      await b.reload();
      const signIn = b.getByRole("form", { name: "Sign in" });
      await signIn.getByLabel("User name").fill(name);
      await signIn.getByLabel("Password").fill(TEST_PASSWORD);
      await signIn.getByRole("button", { name: "Sign in" }).click();
      await signIn.getByRole("alert").filter({ hasText: "Wrong user name or password." }).waitFor();
      await signIn.getByLabel("Password").fill("e2e-changed-1");
      await signIn.getByRole("button", { name: "Sign in" }).click();
      await b.getByTestId("topbar").waitFor();

      // a library with no pictures yet: the Logo button leads to where a logo is chosen, and one is added there
      await a.getByRole("button", { name: "Logo", exact: true }).click();
      const logo = a
        .getByRole("dialog", { name: "Settings" })
        .getByRole("region", { name: "Logo" });
      expectEqual(
        await logo.getByTestId("picked-file").innerText(),
        "No picture chosen",
        "no logo yet",
      );
      await logo
        .locator('input[aria-label="Add a logo"]')
        .setInputFiles(picture("Church Logo.png", BLUE));
      await logo.getByTestId("picked-file").filter({ hasText: "Church Logo.png" }).waitFor();
      await a.screenshot({ path: `${out}/settings-logo.png` });
      await a.keyboard.press("Escape");
      expectEqual(
        await a.getByRole("button", { name: "Logo", exact: true }).getAttribute("title"),
        "Logo (L)",
        "the button has a logo to show",
      );
      await a.getByRole("button", { name: "Logo", exact: true }).click();
      expectEqual(
        await a.getByRole("button", { name: "Logo", exact: true }).getAttribute("aria-pressed"),
        "true",
        "and shows it",
      );
      expectEqual(
        await colourIn(a.getByRole("region", { name: "Live", exact: true }).getByTestId("monitor")),
        BLUE,
        "the logo in Live",
      );
      // it is the account's: the other computer has it
      await syncNow(a);
      await syncNow(b);
      await b.getByRole("button", { name: "Settings" }).click();
      await b
        .getByRole("dialog", { name: "Settings" })
        .getByRole("button", { name: "Logo", exact: true })
        .click();
      await b
        .getByRole("region", { name: "Logo" })
        .getByTestId("picked-file")
        .filter({ hasText: "Church Logo.png" })
        .waitFor();
      await one.close();
      await two.close();
    },
  ],

  [
    "records from a newer version: an unknown item type is shown, not a crash; unknown fields survive an edit; more stores mean a fresh fetch",
    async () => {
      // what a newer version would have synced: a schedule with an item type this one doesn't know, a song with fields it doesn't know
      await page.evaluate(async () => {
        const a = JSON.parse(localStorage.getItem("presenter.account"));
        const now = Date.now();
        const res = await fetch(new URL("api/docs", a.server), {
          method: "POST",
          headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            docs: [
              {
                store: "schedules",
                id: "from-newer",
                updated: now,
                data: {
                  id: "from-newer",
                  title: "From a newer version",
                  updated: now,
                  items: [
                    { id: "n1", type: "countdown", title: "Five minute countdown", minutes: 5 },
                    {
                      id: "n2",
                      type: "scripture",
                      bibleId: "KJV",
                      passage: "John 3:16",
                      title: "John 3:16 (KJV)",
                    },
                  ],
                },
              },
              {
                store: "songs",
                id: "future-song",
                updated: now,
                data: {
                  id: "future-song",
                  title: "Future Song",
                  author: "",
                  copyright: "",
                  administrator: "",
                  ccli: "",
                  tags: "",
                  sections: [{ label: "Verse 1", lines: ["Made by a newer version"] }],
                  links: [{ label: "Recording", url: "https://example.org/x" }],
                  futureField: 7,
                },
              },
            ],
          }),
        });
        if (!res.ok) throw new Error(`posting: ${res.status}`);
      });
      await syncNow(page);
      await openSaved(page, "From a newer version");
      const countdown = scheduleItem(page, "Five minute countdown");
      expectEqual(
        await countdown.getAttribute("data-newer"),
        "true",
        "marked as from a newer version",
      );
      expect(
        (await countdown.getAttribute("title")).includes("newer version of Presenter"),
        "and says so",
      );
      await countdown.click();
      await countdown.dblclick();
      expectEqual(await thumbs(page, "Preview").count(), 0, "nothing to preview");
      await scheduleItem(page, "John 3:16 (KJV)").dblclick();
      await output.getByText("For God so loved the world", { exact: false }).waitFor();
      // the song's unknown fields stay through an edit here
      await tab(page, "Songs");
      await page.getByPlaceholder("Search titles and lyrics").fill("Future Song");
      await songRows(page).first().getByRole("button", { name: "Edit song" }).click();
      await page
        .getByRole("form", { name: "Song editor" })
        .getByLabel("Title")
        .fill("Future Song (edited)");
      await page
        .getByRole("form", { name: "Song editor" })
        .getByRole("button", { name: /^Save/ })
        .click();
      await page.getByText('Saved "Future Song (edited)"').waitFor();
      const kept = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const song = await new Promise(
          (r) =>
            (db.transaction("songs").objectStore("songs").get("future-song").onsuccess = (e) =>
              r(e.target.result)),
        );
        return { links: song.links, futureField: song.futureField };
      });
      expectEqual(
        kept,
        { links: [{ label: "Recording", url: "https://example.org/x" }], futureField: 7 },
        "fields this version doesn't know",
      );
      await page.getByPlaceholder("Search titles and lyrics").fill("");
      // a version that knows more stores than the one that last fetched starts from the beginning
      await page.evaluate(() =>
        localStorage.setItem("presenter.cursorStores", JSON.stringify("songs,themes")),
      );
      await page.reload();
      await page.getByTestId("topbar").waitFor();
      await page.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 15_000 });
      expect(
        (
          await page.evaluate(() => JSON.parse(localStorage.getItem("presenter.cursorStores")))
        ).includes("collections"),
        "fetched again with today's stores",
      );
      await openSaved(page, "Sunday Service");
    },
  ],

  [
    "offline: after the tab is closed, the app opens without internet, and so do the output and stage windows",
    async () => {
      const computer = await browser.newContext();
      const p = await open(computer);
      await p.getByRole("button", { name: "New song" }).click();
      const editor = p.getByRole("form", { name: "Song editor" });
      await editor.getByLabel("Title").fill("Offline Song");
      await editor.getByLabel(/^Lyrics/).fill("Verse 1\nSung without the internet");
      await editor.getByRole("button", { name: /^Save/ }).click();
      await syncNow(p);
      // the offline copy is in place once it is in charge of the page
      await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 });
      await p.close();

      await computer.setOffline(true);
      const q = await computer.newPage();
      watchErrors(q, errors);
      await q.goto(URL);
      await q.getByTestId("topbar").waitFor();
      await songRows(q).filter({ hasText: "Offline Song" }).waitFor();
      await q.getByRole("button", { name: "Sync: Offline" }).waitFor({ timeout: 15_000 });
      await songRows(q).first().dblclick();
      // taken live, the output opens with it; the stage display by its button
      const opened = { output: q.waitForEvent("popup"), stage: null };
      await scheduleItem(q, "Offline Song").dblclick();
      for (const [button, page] of [
        ["Open output", "output"],
        ["Open stage display", "stage"],
      ]) {
        const [popup] = opened[page]
          ? [await opened[page]]
          : await Promise.all([
              q.waitForEvent("popup"),
              q.getByRole("button", { name: button }).click(),
            ]);
        await popup.getByText("Sung without the internet").first().waitFor();
        expect(popup.url().includes(`${page}.html`), `the ${page} window: ${popup.url()}`);
        await popup.screenshot({ path: `${out}/offline-${page}.png` });
        await popup.close();
      }
      expectEqual(
        await q.getByRole("button", { name: "Update ready" }).count(),
        0,
        "no update offered: this is the newest",
      );
      await computer.setOffline(false);
      await q.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 30_000 });

      // a new build: offered, never forced; pressed, it asks first (a song is live), then loads it
      if (!process.env.E2E_URL) {
        const sw = `${root}apps/web/dist/sw.js`;
        const original = readFileSync(sw, "utf8");
        try {
          writeFileSync(
            sw,
            original.replace(/^const VERSION = "(\w+)";/, 'const VERSION = "$1-next";'),
          );
          await q.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
          await q.getByRole("button", { name: "Update ready" }).waitFor({ timeout: 30_000 });
          expect(
            (await q.evaluate(() => caches.keys())).some((k) => k.endsWith("-next")),
            "the new build is fetched beside the old one",
          );
          const asked = confirmed(q);
          await Promise.all([
            q.waitForEvent("load"),
            q.getByRole("button", { name: "Update ready" }).click(),
          ]);
          expect(
            (await asked).includes("takes what is live off the output"),
            `it asks first: ${await asked}`,
          );
          await q.getByTestId("topbar").waitFor();
          expectEqual(
            await q.getByRole("button", { name: "Update ready" }).count(),
            0,
            "the new build is in charge",
          );
          expectEqual(
            (await q.evaluate(() => caches.keys())).filter((k) => k.startsWith("presenter-"))
              .length,
            1,
            "the old copy is gone",
          );
        } finally {
          writeFileSync(sw, original);
        }
      }
      await computer.close();
    },
  ],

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
      await dialog.locator(".document-item-title").first().waitFor();
      expectEqual(
        await dialog.locator(".document-item-title").allInnerTexts(),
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
            .querySelector(".track-layer:not(.leaving) [data-testid=page-image]")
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
          .querySelector(".track-layer:not(.leaving) [data-testid=page-image] .layer")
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
            .querySelector(".track-layer:not(.leaving) [data-testid=page-image]")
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
          .querySelector(".track-layer:not(.leaving) [data-testid=page-image]")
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
            .querySelector(".track-layer:not(.leaving) [data-testid=page-image]")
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
          .locator(".passage-sentence")
          .first()
          .innerText()
          .then((s) => s.includes("Saved through faith (Ephesians 2:8)")),
        "with the sentence it came from",
      );
      // the template's rules and bars are boxes with no words
      const words = (await ai.locator(".document-slides .text-fit").allInnerTexts())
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
          document.querySelector("[aria-label=Preview] .slide-image .layer") ?? document.body,
        ).backgroundImage.startsWith("url("),
      );
      const drawn = await page.evaluate(async () => {
        const url = /url\("(.*)"\)/.exec(
          getComputedStyle(document.querySelector("[aria-label=Preview] .slide-image .layer"))
            .backgroundImage,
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
              "[aria-label=Preview] [data-testid=slide-thumb] .slide-image .layer",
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
      await output.waitForFunction(() => !document.querySelector(".leaving"));
      await output.screenshot({ path: `${out}/output-pptx-drawn.png` });
      await tab(page, "Songs");
    },
  ],

  [
    "the songs page: every song on a phone, at its own addresses, no sign-in, offline too; signed in, a song added from it",
    async () => {
      // the songs page shows the church's account: here the operator's; on the live site the church's own (only read there)
      const live = Boolean(process.env.E2E_URL);
      let url = `${URL}songs`;
      if (!live) {
        stopApi.setSongsAccount(accounts.get(context));
        await page.getByRole("button", { name: "Settings" }).click();
        const settings = page.getByRole("dialog", { name: "Settings" });
        await settings.getByRole("button", { name: "Account", exact: true }).click();
        url = await settings.getByTestId("songs-link").innerText();
        expect(url.endsWith("/songs"), `the songs page's address: ${url}`);
        await page.keyboard.press("Escape");
      }

      const phone = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const p = await phone.newPage();
      watchErrors(p, errors);
      await p.goto(url);
      await p.getByTestId("choir-song").first().waitFor();
      expectEqual(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        "no sideways scrolling on a phone",
      );
      // a page's files asked for one folder down (as a browser's preload scanner may) are the real ones
      const css = await p.evaluate(() =>
        document.querySelector('link[rel="stylesheet"]').getAttribute("href"),
      );
      const nested = await p.evaluate(
        async (href) =>
          (
            await fetch(new URL(`songs/${href.replace(/^\.\//, "")}`, document.baseURI))
          ).headers.get("content-type"),
        css,
      );
      expect(nested?.startsWith("text/css"), `a stylesheet asked for under /songs/: ${nested}`);
      if (!live) {
        await tab(page, "Songs");
        const library = Number((await page.getByText(/^\d+ songs$/).innerText()).split(" ")[0]);
        expectEqual(
          await p.getByTestId("choir-song").count(),
          library,
          "every song of the library",
        );
        // the collections filter it
        await p
          .getByRole("navigation", { name: "Collections" })
          .getByRole("button", { name: "Advent" })
          .click();
        expectEqual(
          await p.getByTestId("choir-song").locator("span:first-child").allInnerTexts(),
          ["A Mighty Fortress (edited)", "Amazing Grace"],
          "the Advent collection",
        );
        await p.screenshot({ path: `${out}/choir-list.png` });
      }
      // a song has its own address, which a reload keeps
      const first = p
        .getByTestId("choir-song")
        .filter({ hasText: live ? "" : "Amazing Grace" })
        .first();
      const title = await first.locator("span:first-child").innerText();
      await first.click();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
      expect(
        /\/songs\/[^/]+$/.test(new globalThis.URL(p.url()).pathname),
        `the song's address: ${p.url()}`,
      );
      await p.reload();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
      if (!live) {
        expectEqual(
          await p.getByRole("navigation", { name: "Links" }).getByRole("link").count(),
          2,
          "its links",
        );
        await p.screenshot({ path: `${out}/choir-song.png` });
      }
      await p.getByRole("button", { name: "‹ Songs" }).click();
      await p.getByTestId("choir-song").first().waitFor();
      expect(
        new globalThis.URL(p.url()).pathname.endsWith("/songs"),
        `back at the list: ${p.url()}`,
      );
      await p.goBack();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();

      // offline, at a song's own address
      await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 30_000 });
      await phone.setOffline(true);
      await p.reload();
      await p.getByRole("heading", { name: title, level: 1 }).waitFor();
      await p.getByText("Offline: the songs as of", { exact: false }).waitFor();
      await phone.setOffline(false);
      await p.getByRole("button", { name: "‹ Songs" }).click();

      // signed in with the church's account, a song added from the phone reaches the operator
      if (!live) {
        await p.getByRole("button", { name: "Sign in to add songs" }).click();
        const signIn = p.getByRole("form", { name: "Sign in" });
        await signIn.getByLabel("User name").fill(accounts.get(context));
        await signIn.getByLabel("Password").fill(TEST_PASSWORD);
        await signIn.getByRole("button", { name: "Sign in" }).click();
        await p.getByRole("button", { name: "+ Add a song" }).click();
        const form = p.getByRole("form", { name: "Add a song" });
        await form.getByLabel("Title").fill("Phone Song");
        await form
          .getByLabel(/^Lyrics/)
          .fill("Verse 1\nAdded on a phone\n\nChorus\nSung by the choir");
        await form.getByRole("checkbox", { name: "Advent" }).check();
        await p.screenshot({ path: `${out}/choir-add.png` });
        await form.getByRole("button", { name: "Add the song" }).click();
        await p.getByRole("heading", { name: "Phone Song", level: 1 }).waitFor();
        await syncNow(page);
        await page.getByPlaceholder("Search titles and lyrics").fill("Phone Song");
        await songRows(page).filter({ hasText: "Phone Song" }).waitFor({ timeout: 15_000 });
        await songRows(page).first().click();
        expectEqual(await thumbLabels(page, "Preview"), ["Verse 1", "Chorus"], "its parts");
        await page.getByPlaceholder("Search titles and lyrics").fill("");
        expectEqual(
          await page
            .getByTestId("collection")
            .filter({ hasText: "Advent" })
            .locator(".filter-count")
            .textContent(),
          "3",
          "in the Advent collection",
        );

        // edited from the phone: what the page doesn't show (the tags) is kept
        await p.getByRole("button", { name: "‹ Songs" }).click();
        await p.getByTestId("choir-song").filter({ hasText: "Amazing Grace" }).first().click();
        await p.getByRole("button", { name: "Edit" }).click();
        const editForm = p.getByRole("form", { name: "Edit the song" });
        await editForm.getByLabel("Copyright").fill("Public Domain (1779)");
        await editForm.getByRole("button", { name: "+ Add a link" }).click();
        await editForm.getByLabel("Link 3 label").fill("Choir part");
        await editForm.getByLabel("Link 3 address").fill("example.org/choir-part.mp3");
        await p.screenshot({ path: `${out}/choir-edit.png`, fullPage: true });
        await editForm.getByRole("button", { name: "Save" }).click();
        await p.getByText("Public Domain (1779)", { exact: false }).waitFor();
        expectEqual(
          await p.getByRole("navigation", { name: "Links" }).getByRole("link").count(),
          3,
          "the link added",
        );
        await syncNow(page);
        await page.waitForFunction(
          async () => {
            const db = await new Promise(
              (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
            );
            const all = await new Promise(
              (r) =>
                (db.transaction("songs").objectStore("songs").getAll().onsuccess = (e) =>
                  r(e.target.result)),
            );
            const song = all.find((s) => s.title === "Amazing Grace");
            return (
              song?.copyright === "Public Domain (1779)" &&
              song.tags === "Hymn, Grace" &&
              song.links.length === 3
            );
          },
          null,
          { timeout: 15_000 },
        );
      }
      await phone.close();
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

  [
    "the remote on the local network (0.26): paired by its QR code's address, it shows Live as it looks and steps it; previews from the library and goes live; kept paired; removed, shut out",
    async () => {
      const { createCompanion } = await import("../../apps/companion/companion.ts");
      const { createRemoteRelay } = await import("../../apps/companion/remote.ts");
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
              [...document.querySelectorAll(".live .monitor .layer")].some((v) =>
                v.style.backgroundImage.includes("blob:"),
              ),
            null,
            { timeout: 20_000 },
          )
          .catch(async () => {
            throw new Failure(
              `no picture on the phone's Live: ${(await phoneLive.locator(".monitor").innerHTML()).slice(0, 400)}`,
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
        await phone.getByLabel("Search songs").fill("A Heart Like");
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
          .locator(".speaker-title")
          .getByText(/, \d+ of [1-9]\d*$/)
          .waitFor({ timeout: 5_000 });
        await phone
          .getByTestId("speaker-timer")
          .getByText(/^[45]:\d\d$/)
          .waitFor({ timeout: 10_000 });
        await phone.screenshot({ path: `${out}/remote-speaker.png` });
        await phone.getByRole("button", { name: "Speaker" }).click();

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
        await page.getByTestId("link-item").locator(".card-title").allInnerTexts(),
        ["Welcome Video"],
        "the link in the library",
      );
      expectEqual(await page.getByTestId("media-item").count(), 0, "only links shown");
      await page.getByRole("radio", { name: "All" }).click();

      // live: the output plays it, Live shows a still
      await scheduleItem(page, "Welcome Video").dblclick();
      await output.waitForFunction(() =>
        document.querySelector("iframe.embed-frame")?.src.includes("youtube.com/embed/AbCdEfGhIjK"),
      );
      await output.waitForFunction(() => window.told.includes("playVideo"), null, {
        timeout: 10_000,
      });
      expectEqual(
        await page.locator('iframe:not([title="LibreOffice"])').count(),
        0,
        "no player in the operator window",
      );
      await panel(page, "Live").locator(".embed-poster").first().waitFor();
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
      expectEqual(await output.locator("iframe.embed-frame").count(), 1, "still there in Clear");
      await press(page, "c");
      await press(page, "b");
      await output.waitForFunction(() => !document.querySelector("iframe.embed-frame"));
      await press(page, "b");
      await output.waitForFunction(() => document.querySelector("iframe.embed-frame"));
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
      await output.waitForFunction(() => document.querySelector("iframe.embed-frame"));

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
          .locator(".toast")
          .filter({ hasText: /^(Added|Couldn't|.*: not a)/ })
          .first()
          .waitFor({ timeout: 30_000 });
        expectEqual(
          await page.locator(".toast span").first().innerText(),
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
      await output.waitForFunction(() => !document.querySelector("iframe.embed-frame"));
      expectEqual(await thumbs(page, "Live").count(), 0, "nothing live");
      await context.unroute(/^https:\/\/www\.youtube\.com\/embed\//);
      await context.unroute(/^https:\/\/i\.ytimg\.com\//);
      await tab(page, "Songs");
    },
  ],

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
        await dialog.getByTestId("outline-item").locator(".outline-kind").allInnerTexts(),
        ["TITLE", "POINT", "POINT"],
        "a title, then a slide for each heading",
      );
      expectEqual(
        await dialog.getByTestId("outline-item").locator(".outline-heading").allInnerTexts(),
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
        await dialog.locator(".passage-check").nth(3).getByRole("checkbox").isDisabled(),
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
        .locator(".document-slides .card-slide")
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
        () => document.fullscreenElement || document.querySelector(".fill-note"),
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
      const { createCompanion } = await import("../../apps/companion/companion.ts");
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
          [".companion-downloads", "the companion"],
          [".desktop-downloads", "the desktop app"],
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
              (h) => (which === ".companion-downloads") === /PresenterCompanion-/.test(h),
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

  [
    "an account renamed on the server: a computer signed in to it stays signed in, and takes the new name as the same account",
    async () => {
      if (!stopApi) return;
      const computer = await browser.newContext();
      const p = await open(computer);
      const name = accounts.get(computer);
      stopApi.renameUser(name, `${name}-renamed`);
      await syncNow(p);
      // taken in as the sync's answer is handled, which can finish just after
      const names = () =>
        p.evaluate(() => [
          JSON.parse(localStorage.getItem("presenter.account")).name,
          localStorage.getItem("presenter.owner")?.split("@")[0],
        ]);
      let kept = await names();
      for (
        const end = Date.now() + 10_000;
        kept[0] !== `${name}-renamed` && Date.now() < end;
        kept = await names()
      )
        await p.waitForTimeout(250);
      expectEqual(
        kept,
        [`${name}-renamed`, `${name}-renamed`],
        "the new name, for the sign-in and the library's owner",
      );
      await p.reload();
      await p.getByTestId("topbar").waitFor();
      expectEqual(await p.getByRole("form", { name: "Sign in" }).count(), 0, "still signed in");
      stopApi.renameUser(`${name}-renamed`, name);
      await computer.close();
    },
  ],

  [
    "every file kept on this computer is one the library names: deletes and edits leave none behind",
    async () => {
      const unnamed = await page.evaluate(async () => {
        const db = await new Promise(
          (r) => (indexedDB.open("presenter").onsuccess = (e) => r(e.target.result)),
        );
        const all = (store) =>
          new Promise(
            (r) =>
              (db.transaction(store).objectStore(store).getAll().onsuccess = (e) =>
                r(e.target.result)),
          );
        const named = new Set(
          [...(await all("media")), ...(await all("bibles"))].map((r) => r.hash),
        );
        return (await all("files"))
          .filter((f) => !named.has(f.hash))
          .map((f) => `${f.hash.slice(0, 8)} (${f.blob.type}, ${f.blob.size} bytes)`);
      });
      expectEqual(unnamed, [], "files kept here that nothing names");
    },
  ],

  [
    "no page errors in either window",
    async () => {
      expectEqual(errors, [], "page errors");
    },
  ],
]);

await browser.close();
server?.kill();
stopApi?.();
process.exit(ok ? 0 : 1);
