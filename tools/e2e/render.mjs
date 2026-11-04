// Render check: our slide text against EasyWorship's own renders of the same
// slides (its thumbnail cache, copied by tools/re/ew_thumbs.py into
// reference/renders). Like the game ports' render_check, but measured rather
// than pixel-diffed, since fonts and anti-aliasing differ:
//
//   - the number of lines (from bands of white text pixels),
//   - each line's width as a share of the slide,
//   - the height of the text block,
//   - where the credit sits.
//
//   npm run build && node tools/e2e/render.mjs            check the app's own font
//   node tools/e2e/render.mjs --explore                    also rank candidate fonts
//
// Side-by-side images (EasyWorship | ours) go to tools/e2e/out/render/.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import initSqlJs from "sql.js";
import { chromium } from "playwright-core";
import { readEwSongs, readEwThemes, songSlides } from "../../packages/core/src/index.ts";
import { expect, out, root, run } from "./lib.mjs";

const renders = `${root}reference/renders`;
const profile = `${root}reference/profile/Default/v6.1/Databases/Data`;
if (!existsSync(`${renders}/manifest.json`) || !existsSync(profile)) {
  console.log(
    "render check: skipped (no reference/renders or reference/profile; see tools/re/ew_thumbs.py)",
  );
  process.exit(0);
}
const shots = `${out}/render`;
mkdirSync(shots, { recursive: true });

const manifest = JSON.parse(readFileSync(`${renders}/manifest.json`, "utf8")).filter((m) => m.file);
const SQL = await initSqlJs();
const db = (name) => new SQL.Database(readFileSync(`${profile}/${name}`));
const songs = readEwSongs(db("Songs.db"), db("SongWords.db"));
// EasyWorship's renders are square; font sizes follow the slide's width, so the
// square stage is 1920×1920. Every demo song theme has the same boxes: Song (0,0,1,1) and Copyright (y 0.92).
const theme = readEwThemes(db("PresentationLayouts.db")).find(
  (t) => t.kind === "song" && t.caption,
);

const PORT = 4318;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], {
  cwd: `${root}apps/web`,
  stdio: "ignore",
});
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--mute-audio"],
});
const page = await browser.newPage({ viewport: { width: 800, height: 800 }, deviceScaleFactor: 1 });
for (let i = 0; ; i++) {
  try {
    await page.goto(`http://localhost:${PORT}/render.html`);
    await page.waitForFunction(() => typeof window.renderSlide === "function");
    break;
  } catch (e) {
    if (i > 60) throw e;
    await page.waitForTimeout(250);
  }
}

/** Measures a PNG (as a data URL) in the page: white text pixels → lines, widths, block height, credit box. */
const measure = (dataUrl) =>
  page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const { data, width: W, height: H } = g.getImageData(0, 0, img.width, img.height);
    const white = (x, y) => {
      const i = (y * W + x) * 4;
      return data[i + 3] > 200 && data[i] > 200 && data[i + 1] > 200 && data[i + 2] > 200;
    };
    const dark = (x, y) => {
      const i = (y * W + x) * 4;
      return data[i + 3] > 200 && data[i] < 70 && data[i + 1] < 70 && data[i + 2] < 70;
    };
    const split = Math.round(H * 0.9); // the credit strip starts at 0.92
    const bands = [];
    let whites = 0,
      darks = 0;
    for (let y = 0; y < split; y++) {
      let lo = W,
        hi = -1;
      for (let x = 0; x < W; x++) {
        if (white(x, y)) {
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
          whites++;
        } else if (dark(x, y)) darks++;
      }
      const last = bands[bands.length - 1];
      if (hi < 0) continue;
      if (last && y - last.bottom <= 2)
        Object.assign(last, { bottom: y, lo: Math.min(last.lo, lo), hi: Math.max(last.hi, hi) });
      else bands.push({ top: y, bottom: y, lo, hi });
    }
    // bands thinner than a few pixels are dots or accents that came apart from their line
    const lines = bands.filter((b) => b.bottom - b.top >= H * 0.015);
    let cLo = W,
      cHi = -1,
      cTop = H,
      cBottom = -1;
    for (let y = split; y < H; y++)
      for (let x = 0; x < W; x++)
        if (white(x, y)) {
          cLo = Math.min(cLo, x);
          cHi = Math.max(cHi, x);
          cTop = Math.min(cTop, y);
          cBottom = Math.max(cBottom, y);
        }
    return {
      lines: lines.length,
      widths: lines.map((b) => +((b.hi - b.lo + 1) / W).toFixed(3)),
      block: lines.length ? +((lines.at(-1).bottom - lines[0].top + 1) / H).toFixed(3) : 0,
      top: lines.length ? +(lines[0].top / H).toFixed(3) : 0,
      outline: darks / Math.max(1, whites),
      credit:
        cHi < 0
          ? null
          : {
              left: +(cLo / W).toFixed(3),
              right: +(cHi / W).toFixed(3),
              top: +(cTop / H).toFixed(3),
              bottom: +(cBottom / H).toFixed(3),
            },
    };
  }, dataUrl);

const png = (buf) => `data:image/png;base64,${buf.toString("base64")}`;

/** Renders our version of one manifest entry at EasyWorship's size; returns the PNG. */
async function ours(entry, font) {
  const song = songs.find((s) => s.title === entry.title);
  expect(song, `song "${entry.title}" is in the profile`);
  const slide = songSlides(song)[entry.slide];
  expect(slide, `${entry.title} has slide ${entry.slide + 1}`);
  await page.evaluate((r) => window.renderSlide(r), {
    slide,
    theme,
    stage: { w: 1920, h: 1920 },
    width: entry.size,
    font,
  });
  return page.locator("[data-slot=stage-frame]").screenshot({ omitBackground: true });
}

/** Writes EasyWorship | ours side by side on a checkerboard. */
async function sideBySide(name, ew, mine) {
  const url = await page.evaluate(
    async ([a, b]) => {
      const load = async (u) => {
        const i = new Image();
        i.src = u;
        await i.decode();
        return i;
      };
      const [x, y] = [await load(a), await load(b)];
      const c = new OffscreenCanvas(x.width * 2 + 8, x.height);
      const g = c.getContext("2d");
      for (let i = 0; i < c.width; i += 16)
        for (let j = 0; j < c.height; j += 16) {
          g.fillStyle = (i + j) % 32 ? "#777" : "#999";
          g.fillRect(i, j, 16, 16);
        }
      g.drawImage(x, 0, 0);
      g.drawImage(y, x.width + 8, 0);
      const blob = await c.convertToBlob();
      return `data:image/png;base64,${btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))}`;
    },
    [ew, mine],
  );
  writeFileSync(`${shots}/${name}`, Buffer.from(url.split(",")[1], "base64"));
}

const reference = [];
for (const entry of manifest)
  reference.push({ entry, ew: await measure(png(readFileSync(`${renders}/${entry.file}`))) });

/** Compares our renders in one font with EasyWorship's; returns per-slide rows. */
async function compare(font, save) {
  const rows = [];
  for (const { entry, ew } of reference) {
    const mine = await ours(entry, font);
    if (save)
      await sideBySide(entry.file, png(readFileSync(`${renders}/${entry.file}`)), png(mine));
    const me = await measure(png(mine));
    const widthError =
      ew.lines === me.lines
        ? ew.widths.reduce((sum, w, i) => sum + Math.abs(w - me.widths[i]), 0) / ew.lines
        : null;
    rows.push({ slide: `${entry.title} ${entry.slide + 1}`, ew, me, widthError });
  }
  return rows;
}

const explore = process.argv.includes("--explore");
const ok = await run("render check", [
  ...(explore
    ? [
        [
          "rank candidate fonts by how closely lines wrap and fill",
          async () => {
            for (const font of [
              "Verdana",
              "Tahoma",
              "Arial",
              "Helvetica",
              "Geneva",
              "Lucida Grande",
            ]) {
              const rows = await compare(font, false);
              const sameLines = rows.filter((r) => r.widthError !== null);
              const width =
                sameLines.reduce((s, r) => s + r.widthError, 0) / Math.max(1, sameLines.length);
              const block =
                rows.reduce((s, r) => s + Math.abs(r.me.block - r.ew.block), 0) / rows.length;
              if (process.argv.includes("--verbose"))
                for (const r of rows)
                  console.log(
                    `        ${r.slide}: ew ${JSON.stringify(r.ew.widths)} me ${JSON.stringify(r.me.widths)}`,
                  );
              console.log(
                `      ${font.padEnd(14)} line counts match ${sameLines.length}/${rows.length}; mean line-width error ${width.toFixed(3)}; mean block-height error ${block.toFixed(3)}`,
              );
            }
          },
        ],
      ]
    : []),

  [
    "our renders lay out like EasyWorship's (app font)",
    async () => {
      const rows = await compare(undefined, true);
      for (const r of rows) {
        console.log(
          `      ${r.slide}: lines ${r.ew.lines}/${r.me.lines}  top ${r.ew.top}/${r.me.top}  block ${r.ew.block}/${r.me.block}  width error ${r.widthError?.toFixed(3) ?? "-"}  credit ${JSON.stringify(r.ew.credit)} / ${JSON.stringify(r.me.credit)}  outline ${r.ew.outline.toFixed(2)}/${r.me.outline.toFixed(2)}`,
        );
      }
      for (const r of rows) {
        expect(
          r.me.lines === r.ew.lines,
          `${r.slide}: ${r.me.lines} lines, EasyWorship has ${r.ew.lines}`,
        );
        expect(
          Math.abs(r.me.top - r.ew.top) <= 0.02,
          `${r.slide}: text starts at ${r.me.top} of the slide, EasyWorship at ${r.ew.top}`,
        );
        expect(
          Math.abs(r.me.block - r.ew.block) <= 0.1 * r.ew.block,
          `${r.slide}: text block height ${r.me.block}, EasyWorship ${r.ew.block} (more than 10% apart)`,
        );
        expect(r.ew.credit && r.me.credit, `${r.slide}: credit present in both`);
        expect(
          r.me.credit.left < 0.1 && r.me.credit.right < 0.75,
          `${r.slide}: our credit is bottom-left, got ${JSON.stringify(r.me.credit)}`,
        );
        expect(
          r.me.outline > 0.1 === r.ew.outline > 0.1,
          `${r.slide}: outline ${r.me.outline > 0.1 ? "present" : "absent"} in ours, ${r.ew.outline > 0.1 ? "present" : "absent"} in EasyWorship's`,
        );
      }
    },
  ],
]);

await browser.close();
server.kill();
process.exit(ok ? 0 : 1);
