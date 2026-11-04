// The web e2e's setup, and the helpers and state its scenarios (web/*.mjs) share.
//
// start() starts what the scenarios run against: the sync API (in-process) and the app (vite
// preview, or the dev server with E2E_DEV), unless E2E_URL names a deployed copy; a stand-in
// microphone saying a reference; and a muted headless Chrome. stop() closes them. Nothing starts on
// import, so the scenarios can be listed without it (E2E_LIST, in web.mjs).
import { execFileSync, spawn } from "node:child_process";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { chromium } from "playwright-core";
import {
  expectEqual,
  Failure,
  root,
  signInIfAsked,
  startApi,
  tempDir,
  watchErrors,
} from "../lib.mjs";
import { lookAt } from "../look.mjs";

const PORT = 4317;
const API_PORT = 4320;
// What reference/profile (a first-run EasyWorship profile) holds: 37 song + 37 scripture themes, 23 images and videos.
export const PROFILE_THEMES = 74;
export const PROFILE_MEDIA = 23;
export const URL = process.env.E2E_URL ?? `http://localhost:${PORT}/`;
// The microphone, for listening for verses: Chrome's stand-in, saying a reference (macOS's say), again and again.
const SAID = "Please turn with me to the gospel of John, chapter three, verse sixteen.";

/**
 * The sync API this run started (none against E2E_URL): a call stops it; `renameUser`,
 * `cleanFiles` and `setSongsAccount` reach into its data.
 */
export let stopApi;
/** The muted headless Chrome the scenarios' pages are in. */
export let browser;
let server;

/** Starts the sync API and the app (unless E2E_URL), the stand-in microphone, and Chrome. */
export async function start() {
  stopApi = process.env.E2E_URL ? null : await startApi(API_PORT);
  server = process.env.E2E_URL
    ? null
    : spawn(
        "npx",
        [
          "vite",
          ...(process.env.E2E_DEV ? [] : ["preview"]),
          "--port",
          String(PORT),
          "--strictPort",
        ],
        {
          cwd: `${root}apps/web`,
          stdio: "ignore",
          env: { ...process.env, PRESENTER_API_PORT: String(API_PORT) },
        },
      );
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
  browser = await chromium.launch({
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
}

/** Closes Chrome and stops the app and the sync API. */
export async function stop() {
  await browser.close();
  server?.kill();
  stopApi?.();
}

export const errors = [];

// Each browser context is a computer, signed in to its own account unless it is given one.
export const accounts = new WeakMap();
let lastAccount = 0;
/** A page of the app, signed in. `refusals`: the server will refuse it on purpose (a wrong password, a revoked sign-in), so only script errors count. */
export async function open(context, account, { refusals = false, path = "" } = {}) {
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
export function pdfOf(colours) {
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
export function png([r, g, b], w = 32, h = 18) {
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
export const RED = [200, 30, 30],
  BLUE = [30, 60, 200],
  GREEN = [30, 160, 60];
export const picture = (name, colour, w, h) => ({
  name,
  mimeType: "image/png",
  buffer: png(colour, w, h),
});
/** The colour in the middle of the first picture shown inside an element (a card, a monitor, the output). */
export async function colourIn(locator) {
  for (let i = 0; ; i++) {
    const c = await locator.evaluate(async (el) => {
      const layer = [...el.querySelectorAll("[data-slot=layer]")].find((l) =>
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
export const confirmed = (page) =>
  new Promise((resolve) =>
    page.once("dialog", (d) => {
      resolve(d.message());
      void d.accept();
    }),
  );
export const declined = (page) =>
  new Promise((resolve) =>
    page.once("dialog", (d) => {
      resolve(d.message());
      void d.dismiss();
    }),
  );
export const LIVE_NOTE = "It is live: deleting it takes it off the output.";
/** Whether closing the tab would ask first (the browser's "Leave site?"): the app cancels its beforeunload. */
export const leaveAsks = (p) =>
  p.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true });
    dispatchEvent(e);
    return e.defaultPrevented;
  });
export const syncNow = async (q) => {
  await q.getByRole("button", { name: /^Sync:/ }).click();
  await q.getByRole("button", { name: "Sync now" }).click();
  await q.keyboard.press("Escape");
  await q.getByRole("button", { name: "Sync: Synced" }).waitFor({ timeout: 15_000 });
};

/** Waits for a button to be enabled. */
export const expectEnabled = async (button, timeout = 30_000) =>
  button
    .page()
    .waitForFunction((el) => !el.disabled, await button.elementHandle({ timeout }), { timeout });
export const tab = (page, name) => page.getByRole("tab", { name, exact: true }).click();
export const songRows = (page) => page.getByTestId("song-row");
export const songTitles = (page) => songRows(page).getByTestId("song-title").allInnerTexts();
export const scheduleItems = (page) => page.getByTestId("schedule-item");
export const scheduleItem = (page, title) => scheduleItems(page).filter({ hasText: title });
export const scheduleTitles = (page) =>
  scheduleItems(page).getByTestId("item-title").allInnerTexts();
export const panel = (page, name) => page.getByRole("region", { name, exact: true });
export const thumbs = (page, name) => panel(page, name).getByTestId("slide-thumb");
/** Waits until LibreOffice has drawn every slide of a presentation (its status shows only a few seconds); fails with why it didn't. */
export async function drawnBy(page, title, timeout = 300_000) {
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
export async function savedDeck(page, title, slides, timeout = 60_000) {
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
export const thumbLabels = (page, name) =>
  thumbs(page, name).getByTestId("slide-label").allInnerTexts();
/** The selected slide's label in Preview or Live. */
export const currentLabel = (page, name) =>
  thumbs(page, name)
    .and(page.locator("[aria-current=true]"))
    .getByTestId("slide-label")
    .innerText();
export const pressedModes = (page) =>
  page.getByRole("button", { name: /^(Black|Clear|Logo)/, pressed: true });
export const themeCard = (page, title) =>
  page.getByTestId("theme-card").filter({ hasText: title }).first();
/** A theme card's action: Set as default, Apply to selected item, Edit, Duplicate. */
export const themeAction = async (page, title, action) => {
  await themeCard(page, title).getByRole("button", { name: "Theme actions" }).click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};
export const bibleSelect = (page) => page.getByLabel("Bible", { exact: true });
export const mediaCard = (page, name) =>
  page.getByTestId("media-item").filter({ has: page.getByText(name, { exact: true }) });
/** A media card's action: Set as logo, New song theme with it, New scripture theme with it, Delete. */
export const mediaAction = async (page, name, action) => {
  await mediaCard(page, name)
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: action, exact: true }).click();
};
export const press = (page, key) => page.locator("body").press(key);
/** Shows the schedule panel's list of saved schedules, unless it is showing. */
export const showSaved = async (page) => {
  const button = page.getByRole("button", { name: "Saved schedules" });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
};
/** Opens a saved schedule from that list. */
export const openSaved = async (page, title) => {
  await showSaved(page);
  await page
    .getByTestId("saved-schedule")
    .filter({ has: page.getByText(title, { exact: true }) })
    .first()
    .getByRole("button")
    .first()
    .click();
};
export const savedTitles = async (page) => {
  await showSaved(page);
  const titles = await page
    .getByTestId("saved-schedule")
    .locator("[data-slot=saved-title]")
    .allInnerTexts();
  await page.keyboard.press("Escape");
  return titles;
};
export const mainMenu = async (page, item) => {
  await page.getByRole("button", { name: "Main menu" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};
/** The open schedule, as this computer keeps it. */
export const storedSchedule = (page) =>
  page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("presenter.device")).scheduleId;
    return JSON.parse(localStorage.getItem("presenter.docs.schedules"))[id].data;
  });

/**
 * What the scenarios share as they run: the operator's computer (a browser context) with its page
 * and output window, opened by the early scenarios and used by the later ones, and the default song
 * theme one of them keeps. The scenarios read them by name, as live bindings, and set them through
 * `shared`, since an imported binding can't be assigned: `shared.page = await open(context)`.
 */
export let themesDefault;
export let context, page, output;
export const shared = {
  set context(value) {
    context = value;
  },
  set page(value) {
    page = value;
  },
  set output(value) {
    output = value;
  },
  set themesDefault(value) {
    themesDefault = value;
  },
};
/** A port nothing listens on: where the app looks for the companion, outside the scenarios that run one. */
export const NO_COMPANION = 47395;

/**
 * PowerPoint as the companion drives it, stood in for (Animated.pptx: three
 * clicks on its first slide, one on its second, none on its third), and its
 * slideshow window's pictures (red, green, blue: its slides). `asked`: what it
 * was asked; `shown()`: the colour in the middle of the output's PowerPoint layer.
 */
export async function standInPowerPoint() {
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
        .querySelector("canvas[data-slot=slideshow]")
        .getContext("2d")
        .getImageData(960, 540, 1, 1).data;
      return ["red", "green", "blue"][[r, g, b].indexOf(Math.max(r, g, b))];
    });
  return { powerpoint, capture, asked, shown, at: () => at };
}
