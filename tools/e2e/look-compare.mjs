// What changed in how the app looks between two LOOK=record runs (look.mjs):
//
//   node tools/e2e/look-compare.mjs <before> <after> [<before-again>]
//
// <before-again>, a second run of the same code as <before>, marks what
// changes from run to run anyway (a clock, a loading spinner caught midway):
// those differences are left out. Prints each difference once, with how often
// and where it was seen; exits 1 if there are any.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const [a, b, again] = process.argv.slice(2);
if (!a || !b) {
  console.error("usage: node tools/e2e/look-compare.mjs <before> <after> [<before-again>]");
  process.exit(2);
}
const dirOf = (n) => `${root}.cache/look/${n}`;
const load = (n, f) =>
  existsSync(`${dirOf(n)}/${f}`) ? JSON.parse(gunzipSync(readFileSync(`${dirOf(n)}/${f}`))) : null;

/**
 * A list value that repeats one entry ("0.12s, 0.12s, 0.12s"), as one ("0.12s"): CSS repeats a
 * list that is shorter than the properties it applies to, so the two mean the same.
 */
const LISTS =
  /^(transition|animation)-(duration|delay|timing-function|behavior|iteration-count|direction|fill-mode|play-state|composition)$/;
function normal(prop, value) {
  // a blob: URL is new on every run; whether there is a picture is what's compared
  if (value.includes("blob:")) value = value.replace(/blob:[^")]+/g, "blob:");
  if (!LISTS.test(prop) || !value.includes(",")) return value;
  const parts = value.split(/,(?![^(]*\))/).map((v) => v.trim());
  return parts.every((v) => v === parts[0]) ? parts[0] : value;
}

/**
 * A pass's elements as [path, style] for the element, ::before, ::after; each distinct style read
 * once, with a key to compare it by without going through its properties.
 */
function expand(pass) {
  const cache = new Map();
  const style = (i) => {
    if (i < 0) return null;
    let found = cache.get(i);
    if (!found) {
      const values = pass.props.map((p, k) => normal(p, pass.styles[i][k]));
      found = Object.fromEntries(pass.props.map((p, k) => [p, values[k]]));
      Object.defineProperty(found, KEY, { value: values.join("\u0001") });
      cache.set(i, found);
    }
    return found;
  };
  return pass.els.map(([path, s, before, after]) => ({
    path,
    el: style(s),
    before: style(before),
    after: style(after),
  }));
}

const KEY = Symbol("key");

/** A path without its labels (test ids, ARIA labels, roles): elements are matched by tag and position. */
const shape = (path) => path.replace(/\[[^\]]*\]/g, "");

/** Whether a property's value can't be seen: the colour of a border, outline or rule not drawn. */
/** The physical side a logical border property draws (horizontal, left-to-right text). */
const SIDES = {
  "block-start": "top",
  "block-end": "bottom",
  "inline-start": "left",
  "inline-end": "right",
};
function unseen(style, prop) {
  const logical = /^border-(block-start|block-end|inline-start|inline-end)-color$/.exec(prop)?.[1];
  const side = logical ? SIDES[logical] : /^border-(top|right|bottom|left)-color$/.exec(prop)?.[1];
  if (side)
    return style[`border-${side}-style`] === "none" || style[`border-${side}-width`] === "0px";
  if (prop === "outline-color")
    return style["outline-style"] === "none" || style["outline-width"] === "0px";
  if (prop === "column-rule-color") return style["column-rule-style"] === "none";
  // where a background has no image, its position, size and repeat draw nothing
  if (/^background-(position|position-x|position-y|size|repeat|attachment|origin)$/.test(prop))
    return style["background-image"] === "none";
  if (prop === "text-decoration-color") return style["text-decoration-line"] === "none";
  return false;
}

function diffPass(x, y) {
  const out = [];
  const ex = expand(x);
  const ey = expand(y);
  if (ex.length !== ey.length || ex.some((e, i) => shape(e.path) !== shape(ey[i].path))) {
    const i = ex.findIndex((e, k) => shape(e.path) !== shape(ey[k]?.path ?? ""));
    out.push({
      structure: true,
      at: ex[i]?.path ?? ey[i]?.path ?? "(end)",
      counts: [ex.length, ey.length],
    });
    return out;
  }
  for (let i = 0; i < ex.length; i++)
    for (const part of ["el", "before", "after"]) {
      const s = ex[i][part];
      const t = ey[i][part];
      if ((!s && !t) || (s && t && s[KEY] === t[KEY])) continue;
      if (!s || !t) {
        out.push({
          path: ex[i].path,
          part,
          prop: "(exists)",
          from: String(Boolean(s)),
          to: String(Boolean(t)),
        });
        continue;
      }
      for (const p of new Set([...Object.keys(s), ...Object.keys(t)]))
        if (s[p] !== t[p] && !(unseen(s, p) && unseen(t, p)))
          out.push({ path: ex[i].path, part, prop: p, from: s[p], to: t[p] });
    }
  return out;
}

const files = readdirSync(dirOf(a)).filter((f) => f.endsWith(".json.gz"));
const missing = files.filter((f) => !existsSync(`${dirOf(b)}/${f}`));
const extra = readdirSync(dirOf(b)).filter(
  (f) => f.endsWith(".json.gz") && !existsSync(`${dirOf(a)}/${f}`),
);
const found = new Map();
let compared = 0;
let noisy = 0;
for (const f of files) {
  const x = load(a, f);
  const y = load(b, f);
  if (!x || !y) continue;
  const z = again ? load(again, f) : null;
  for (const pass of Object.keys(x.passes)) {
    if (!y.passes[pass]) continue;
    compared++;
    const noise = new Set();
    let skip = false;
    if (again) {
      if (!z?.passes[pass]) skip = true;
      else
        for (const d of diffPass(x.passes[pass], z.passes[pass])) {
          if (d.structure) skip = true;
          else noise.add(`${d.path}|${d.part}|${d.prop}`);
        }
    }
    if (skip) {
      noisy++;
      continue;
    }
    for (const d of diffPass(x.passes[pass], y.passes[pass])) {
      if (!d.structure && noise.has(`${d.path}|${d.part}|${d.prop}`)) continue;
      const key = d.structure
        ? `structure at ${d.at}`
        : `${d.part === "el" ? "" : `::${d.part} `}${d.prop}: ${d.from} → ${d.to}`;
      const seen = found.get(key) ?? { n: 0, where: new Set() };
      seen.n++;
      if (seen.where.size < 4)
        seen.where.add(
          `${f.replace(/\.json\.gz$/, "")} [${pass}] ${d.path ?? d.counts.join(" vs ")}`,
        );
      found.set(key, seen);
    }
  }
}

console.log(
  `compared ${compared} snapshots (${files.length} files; ${noisy} left out as they differ between runs of the same code)`,
);
if (missing.length)
  console.log(`missing from ${b}: ${missing.length} (e.g. ${missing.slice(0, 5).join(", ")})`);
if (extra.length)
  console.log(`only in ${b}: ${extra.length} (e.g. ${extra.slice(0, 5).join(", ")})`);
const list = [...found].sort((p, q) => q[1].n - p[1].n);
for (const [key, { n, where }] of list.slice(0, Number(process.env.LOOK_LIMIT ?? 200))) {
  console.log(`\n${key}  (×${n})`);
  for (const w of where) console.log(`    ${w}`);
}
console.log(list.length ? `\n${list.length} differences` : "\nno differences");
process.exit(list.length || missing.length ? 1 : 0);
