// Draws the web app's PNG icons from apps/web/public/icon.svg (for installing
// it: browsers want 192 and 512 pixel PNGs). Run after changing the SVG:
//
//   node tools/release/icons.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const dir = new URL("../../apps/web/public/", import.meta.url);
const svg = readFileSync(new URL("icon.svg", dir), "utf8");
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--mute-audio"],
});
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`,
  );
  await page.screenshot({
    path: fileURLToPath(new URL(`icon-${size}.png`, dir)),
    omitBackground: true,
  });
  await page.close();
}
await browser.close();
console.log("wrote icon-192.png and icon-512.png");
