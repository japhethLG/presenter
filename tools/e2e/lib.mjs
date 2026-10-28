// Shared by the end-to-end tests: paths, the EasyWorship reference files, a
// scenario runner, and checks that run inside the app's pages.
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("../../", import.meta.url));
export const out = process.env.E2E_OUT ?? `${root}tools/e2e/out`;
mkdirSync(out, { recursive: true });

export const ref = {
  pkg: `${root}reference/extract/plugins/Packages/demo.v5.ewpck`,
  bibles: ["KJV", "HCSB", "RVA"].map((b) => `${root}reference/extract/plugins/Bibles/${b}.ewb`),
  /** A snapshot of a real profile folder (/Users/Shared/Softouch/Easyworship/Default); optional. */
  profile: `${root}reference/profile/Default`,
};
if (!existsSync(ref.pkg)) {
  console.error("reference/extract is missing: run tools/re/extract.sh first");
  process.exit(2);
}

export class Failure extends Error {}
export function expect(ok, message) {
  if (!ok) throw new Failure(message);
}
export function expectEqual(actual, expected, what) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Failure(`${what}: expected ${e}, got ${a}`);
}

/** Runs scenarios in order, stopping at the first failure; prints one line each. */
export async function run(name, scenarios) {
  let failed = 0;
  for (const [title, fn] of scenarios) {
    const start = Date.now();
    try {
      await fn();
      console.log(`  ✓ ${title} (${((Date.now() - start) / 1000).toFixed(1)}s)`);
    } catch (e) {
      failed++;
      console.log(`  ✗ ${title}\n      ${e instanceof Failure ? e.message : e.stack}`);
      break;
    }
  }
  console.log(failed ? `${name}: FAILED` : `${name}: all ${scenarios.length} passed; screenshots in ${out}`);
  return failed === 0;
}

/** Collects uncaught page errors and console errors from a page. */
export function watchErrors(page, errors) {
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errors.push(`${page.url()}: console: ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${page.url()}: ${r.status()} ${r.url()}`));
}

/** Text boxes on the page whose text does not fit (the auto-fit gave up or overflowed). */
export const overflowingText = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".text-fit")]
      .filter((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)
      .map((el) => el.innerText.slice(0, 60)),
  );

/** What the output window shows: mode-dependent layers and the text. */
export const outputState = (page) =>
  page.evaluate(() => ({
    // the incoming layer only: during a transition the outgoing one is marked .leaving
    text: document.querySelector(".track-layer:not(.leaving) .text-box.main")?.innerText ?? null,
    caption: document.querySelector(".track-layer:not(.leaving) .text-box.caption")?.innerText ?? null,
    video: Boolean(document.querySelector("video")),
    videoPlaying: (() => {
      const v = document.querySelector("video");
      return Boolean(v && !v.paused && v.readyState >= 2);
    })(),
    image: [...document.querySelectorAll(".layer")].some((l) => getComputedStyle(l).backgroundImage.startsWith("url(")),
    layers: document.querySelectorAll(".stage .layer, .stage .text-box").length,
    // what is actually on top at the middle of the text box (the DOM can hold text that is covered)
    textOnTop: (() => {
      const box = document.querySelector(".track-layer:not(.leaving) .text-box.main .text-fit > div");
      if (!box) return null;
      const r = box.getBoundingClientRect();
      return Boolean(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".text-box"));
    })(),
  }));

/**
 * The sync server for a test run, in this process, with a throwaway data
 * folder and accounts e2e-1, e2e-2… (each browser context signs in to its own,
 * so it starts with an empty library).
 */
export async function startApi(port) {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { createServer } = await import("node:http");
  const { addUser, createApi, openData, setSongsAccount } = await import("../../apps/server/server.js");
  const dir = mkdtempSync(`${tmpdir()}/presenter-e2e-`);
  const data = openData(dir);
  for (let i = 1; i <= TEST_ACCOUNTS; i++) addUser(data, `e2e-${i}`, TEST_PASSWORD);
  // the tests' pictures are on this machine: links to it may be fetched here.
  // And a stand-in for Claude: the references it was given (and one no Bible has), the library's first song, two slides.
  const ai = async ({ prompt }) => {
    const refs = /References already found in it: (.*)/.exec(prompt)?.[1];
    const song = /The church's songs[^\n]*\n([^ |]+) \|/.exec(prompt)?.[1];
    return {
      title: "Saved by Grace",
      summary: "A stand-in plan.",
      slides: [{ heading: "Saved by grace", lines: ["Not by works"] }, { heading: "Through faith", lines: [] }],
      passages: [...(refs && refs !== "none" ? refs.split("; ") : []), "Hezekiah 1:1"],
      songs: song ? [{ id: song, when: "opening", reason: "A stand-in" }] : [],
    };
  };
  const server = createServer(createApi(data, { allowPrivateFetch: true, ai }));
  await new Promise((r) => server.listen(port, "127.0.0.1", r));
  const stop = () => {
    server.closeAllConnections();
    server.close();
    data.db.close();
    rmSync(dir, { recursive: true, force: true });
  };
  /** Names the account the public songs page shows. */
  stop.setSongsAccount = (name) => setSongsAccount(data, name);
  return stop;
}
export const TEST_ACCOUNTS = 12;
/** Against a deployed copy, E2E_PASSWORD is the password of its e2e-* accounts (tools/e2e/live.sh makes them). */
export const TEST_PASSWORD = process.env.E2E_PASSWORD ?? "e2e-password";

/** Signs a page in to an account, if it shows the sign-in form. */
export async function signInIfAsked(page, name) {
  const form = page.getByRole("form", { name: "Sign in" });
  await Promise.race([page.getByTestId("topbar").waitFor(), form.waitFor()]);
  if (!(await form.isVisible())) return;
  await form.getByLabel("User name").fill(name);
  await form.getByLabel("Password").fill(TEST_PASSWORD);
  await form.getByRole("button", { name: "Sign in" }).click();
  await page.getByTestId("topbar").waitFor();
}
