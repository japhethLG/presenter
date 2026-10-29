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
  const { addUser, cleanFiles, createApi, openData, renameUser, setSongsAccount } = await import("../../apps/server/server.js");
  const dir = mkdtempSync(`${tmpdir()}/presenter-e2e-`);
  const data = openData(dir);
  for (let i = 1; i <= TEST_ACCOUNTS; i++) addUser(data, `e2e-${i}`, TEST_PASSWORD);
  // the tests' pictures are on this machine: links to it may be fetched here.
  // And a stand-in for Claude. For a document (/api/ai/slides), by its numbered blocks: a title slide, a point
  // for each heading with the blocks under it, and one slide with a number the document hasn't (the server drops
  // it); each "Book 1:2" written as cited, "God so loved the world" as quoted, and one no Bible has; the library's
  // first song for a sermon. For the first plan (/api/ai/plan): the references it was given, and two slides.
  const ai = async ({ prompt }) => {
    // a template: maroon and gold, whatever was asked
    if (prompt.startsWith("<description>"))
      return { title: "Maroon and gold", background: { colors: ["#5a1020", "#1e0508"], angle: 160 }, heading: { font: "Georgia", color: "#f2c45a", align: "center" }, body: { font: "Georgia", color: "#fff4dc", align: "center" }, layout: "heading above", shadow: true };
    if (prompt.includes("<document>")) {
      const blocks = [...prompt.matchAll(/^\[(\d+)\](?: \((heading|bold)\))? (.*)$/gm)].map((m) => ({ id: Number(m[1]), kind: m[2] ?? "text", text: m[3] }));
      const last = blocks.length;
      const heads = blocks.filter((b) => b.kind === "heading");
      const slides = heads.length
        ? [{ kind: "title", heading: heads[0].id, from: heads[0].id, to: heads[0].id }, ...heads.map((h, i) => ({ kind: "point", heading: h.id, from: h.id + 1, to: (heads[i + 1]?.id ?? last + 1) - 1 })).filter((s) => s.from <= s.to)]
        : [{ kind: "text", heading: null, from: 1, to: last }];
      const passages = blocks.flatMap((b) => [
        ...[...b.text.matchAll(/((?:[1-3] )?[A-Z][a-z]+) (\d+:\d+(?:-\d+)?)/g)].map((m) => ({ ref: `${m[1]} ${m[2]}`, at: b.id, how: "cited" })),
        ...(/God so loved the world/.test(b.text) ? [{ ref: "John 3:16", at: b.id, how: "quoted" }] : []),
      ]);
      const song = /The church's songs[^\n]*\n([^ |]+) \|/.exec(prompt)?.[1];
      const sermon = !/budget/i.test(prompt);
      return {
        title: heads[0]?.text ?? "Untitled",
        kind: sermon ? "sermon" : "other",
        slides: [...slides, { kind: "text", heading: null, from: last + 5, to: last + 6 }],
        passages: [...passages, { ref: "Hezekiah 1:1", at: last, how: "named" }],
        songs: sermon && song ? [{ id: song, when: "opening", reason: "A stand-in" }] : [],
      };
    }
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
  /** The server's cleanup of files no record names (it runs daily, after a day's grace). */
  stop.cleanFiles = (options) => cleanFiles(data, options);
  stop.renameUser = (name, to) => renameUser(data, name, to);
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
