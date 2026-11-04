// Where two LOOK snapshots' element trees part (look.mjs), for one snapshot and pass:
//   node tools/e2e/look-diverge.mjs <before> <after> <snapshot name> [pass] [context]
// Prints the paths around the first element that differs, side by side.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const [a, b, name, pass = "normal", context = "8"] = process.argv.slice(2);
const read = (run) =>
  JSON.parse(gunzipSync(readFileSync(`${root}.cache/look/${run}/${name}.json.gz`))).passes[
    pass
  ].els.map(([path]) =>
    path.replace(/\[[^\]]*\]/g, (m) => (m.length > 30 ? `${m.slice(0, 28)}…]` : m)),
  );
const x = read(a);
const y = read(b);
const shape = (p) => p.replace(/\[[^\]]*\]/g, "");
let i = 0;
while (i < x.length && i < y.length && shape(x[i]) === shape(y[i])) i++;
console.log(`${x.length} vs ${y.length} elements; first difference at ${i}`);
const n = Number(context);
for (let k = Math.max(0, i - 2); k < i + n; k++) {
  console.log(`  ${(x[k] ?? "").slice(-95).padEnd(96)} | ${(y[k] ?? "").slice(-95)}`);
}
