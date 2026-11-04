// How the app looks, as numbers: at each screenshot the end-to-end tests take,
// and before each click, the computed style of every element on the page
// (and of its ::before and ::after), as it is, with every element hovered,
// and with every element focused. A run with LOOK=record:<name> keeps them in
// .cache/look/<name>/; tools/e2e/look-compare.mjs says what changed between
// two runs. That is how a change meant to leave the UI as it is (the move to
// Tailwind, docs/refactor-plan.md) is shown to leave it so.
//
// Off unless LOOK is set: lookAt(browser) does nothing then.
import { mkdirSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

const [mode, name] = (process.env.LOOK ?? "").split(":");
export const looking = mode === "record" && Boolean(name);
const dir = `${root}.cache/look/${name}`;
if (looking) mkdirSync(dir, { recursive: true });

let scenario = "start";
let clicks = 0;
/** The scenario now running (lib.mjs run): snapshots are named after it. */
export function lookScenario(title) {
  scenario = title.replace(/[^\w.-]+/g, "_").slice(0, 80);
  clicks = 0;
}

const SKIP = new Set([
  "HEAD",
  "SCRIPT",
  "STYLE",
  "META",
  "LINK",
  "TITLE",
  "NOSCRIPT",
  "TEMPLATE",
  "BASE",
]);

/** In the page: every element's computed style, deduplicated. */
function readStyles(skip) {
  const skipped = new Set(skip);
  const props = [...getComputedStyle(document.documentElement)]
    .filter((p) => !p.startsWith("--"))
    .sort();
  const styles = [];
  const index = new Map();
  const keep = (cs) => {
    const values = props.map((p) => cs.getPropertyValue(p));
    const key = values.join("\u0001");
    let i = index.get(key);
    if (i === undefined) {
      i = styles.push(values) - 1;
      index.set(key, i);
    }
    return i;
  };
  const els = [];
  const walk = (el, path) => {
    if (skipped.has(el.tagName)) return;
    const id =
      el.getAttribute("data-testid") ??
      el.getAttribute("aria-label") ??
      el.getAttribute("role") ??
      "";
    const here = `${path}/${el.tagName.toLowerCase()}${id ? `[${id.slice(0, 40)}]` : ""}`;
    const before = getComputedStyle(el, "::before");
    const after = getComputedStyle(el, "::after");
    els.push([
      here,
      keep(getComputedStyle(el)),
      before.content === "none" ? -1 : keep(before),
      after.content === "none" ? -1 : keep(after),
    ]);
    let n = 0;
    for (const child of el.children) walk(child, `${here}>${n++}`);
  };
  walk(document.documentElement, "");
  // As a string: parsed here, not in the tests' process (which may be running Presenter Companion).
  return JSON.stringify({ props, styles, els });
}

/** Every element of the page in a forced state (hover, focus-visible), read, then let go. */
async function forced(page, states) {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root: doc } = await cdp.send("DOM.getDocument", { depth: 0 });
    const { nodeIds } = await cdp.send("DOM.querySelectorAll", {
      nodeId: doc.nodeId,
      selector: "body, body *",
    });
    await Promise.all(
      nodeIds.map((nodeId) =>
        cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: states }).catch(() => {}),
      ),
    );
    // the app's transitions (120 ms) run to their end before the styles are read
    await page.waitForTimeout(300);
    const read = await page.evaluate(readStyles, [...SKIP]);
    await Promise.all(
      nodeIds.map((nodeId) =>
        cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] }).catch(() => {}),
      ),
    );
    return read;
  } finally {
    await cdp.detach().catch(() => {});
  }
}

const taken = new Map();
/** Snapshots still being written. */
const pending = [];
/** Waits until every snapshot is written: before a run exits. */
export const lookWritten = () => Promise.all(pending);
async function snapshot(page, label, full) {
  if (!page || page.isClosed()) return;
  let key = `${scenario}--${label}`;
  // the same name twice in a scenario (a loop's screenshots): numbered
  const n = (taken.get(key) ?? 0) + 1;
  taken.set(key, n);
  if (n > 1) key += `-${n}`;
  try {
    // transitions under way (a click's hover, a panel opening) run to their end first: what is
    // compared is how things look, not a moment of their change (endless animations excepted)
    await page
      .waitForFunction(
        () =>
          !document
            .getAnimations()
            .some((a) => a instanceof CSSTransition && a.playState === "running"),
        null,
        { timeout: 600, polling: 50 },
      )
      .catch(() => {});
    const passes = [`"normal":${await page.evaluate(readStyles, [...SKIP])}`];
    if (full) {
      passes.push(`"hover":${await forced(page, ["hover"])}`);
      passes.push(`"focus":${await forced(page, ["focus", "focus-visible", "focus-within"])}`);
    }
    const head = JSON.stringify({ url: page.url(), viewport: page.viewportSize() }).slice(0, -1);
    const json = `${head},"passes":{${passes.join(",")}}}`;
    // Compressed off the main thread and written in the background.
    pending.push(promisify(gzip)(json).then((gz) => writeFile(`${dir}/${key}.json.gz`, gz)));
  } catch {
    // the page went (navigated, closed) while it was read: no snapshot
  }
}

/** Wraps screenshot and click for every page of this browser (or Electron app): a no-op unless LOOK=record:<name>. */
export async function lookAt(browser) {
  if (!looking) return;
  const context = await browser.newContext();
  const page = await context.newPage();
  const Page = Object.getPrototypeOf(page);
  const Locator = Object.getPrototypeOf(page.locator("body"));
  await context.close();
  if (Page.__look) return;
  Page.__look = true;
  const shot = Page.screenshot;
  Page.screenshot = async function (options = {}) {
    await snapshot(
      this,
      String(options.path ?? "page")
        .split("/")
        .pop()
        .replace(/\.png$/, ""),
      true,
    );
    return shot.call(this, options);
  };
  const locatorShot = Locator.screenshot;
  Locator.screenshot = async function (options = {}) {
    await snapshot(
      this.page(),
      String(options.path ?? "element")
        .split("/")
        .pop()
        .replace(/\.png$/, ""),
      true,
    );
    return locatorShot.call(this, options);
  };
  const click = Locator.click;
  Locator.click = async function (options) {
    await snapshot(this.page(), `click${String(++clicks).padStart(3, "0")}`, false);
    return click.call(this, options);
  };
}
