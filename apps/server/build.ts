// Bundles the server for deploying: dist/server.js (the API and its command line) and
// dist/ai-helper.mjs (the host's AI helper), plain JavaScript for any Node.js 24.
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "rolldown";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const entries = [
  { input: "src/main.ts", file: "dist/server.js" },
  { input: "src/ai-helper.ts", file: "dist/ai-helper.mjs" },
];

rmSync(here("dist"), { recursive: true, force: true });
for (const { input, file } of entries) {
  await build({
    input: here(input),
    platform: "node",
    external: [/^node:/],
    output: { file: here(file), format: "esm" },
  });
}
console.log(`built ${entries.map((e) => e.file).join(", ")}`);
