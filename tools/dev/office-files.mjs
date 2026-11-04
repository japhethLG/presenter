// Fetches LibreOffice for the browser (apps/web/office.json) into
// .cache/office/<version>/, once, and checks each file against its pinned
// SHA-256: the site's "latest" folder moves, the pinned files don't. Each file
// is kept as is and brotli-compressed (.br), which the site serves as stored.
//
// usage: node tools/dev/office-files.mjs   (prints the folder)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompressSync, constants } from "node:zlib";

const brotli = promisify(brotliCompress);

const root = join(import.meta.dirname, "../..");
const office = JSON.parse(readFileSync(join(root, "apps/web/office.json"), "utf8"));
export const officeDir = join(root, ".cache/office", office.version);

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

export async function officeFiles() {
  mkdirSync(officeDir, { recursive: true });
  // downloaded first, all of them, then compressed: a long compression left the next download's connection to time out
  for (const [name, want] of Object.entries(office.files)) {
    const file = join(officeDir, name);
    if (existsSync(file)) continue;
    process.stderr.write(`downloading ${name}…\n`);
    const res = await fetch(office.from + name, { headers: { "accept-encoding": "br" } });
    if (!res.ok) throw new Error(`${name}: ${res.status} from ${office.from}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (sha(bytes) !== want)
      throw new Error(
        `${name}: not the pinned file (its SHA-256 differs); see apps/web/office.json`,
      );
    writeFileSync(`${file}.part`, bytes);
    renameSync(`${file}.part`, file);
  }
  await Promise.all(
    Object.keys(office.files)
      .map((name) => join(officeDir, name))
      .filter((file) => !existsSync(`${file}.br`))
      .map(async (file) => {
        process.stderr.write(
          `compressing ${file.split("/").pop()} (a few minutes for the largest)…\n`,
        );
        const bytes = readFileSync(file);
        const packed = await brotli(bytes, {
          params: {
            [constants.BROTLI_PARAM_QUALITY]: 11,
            [constants.BROTLI_PARAM_LGWIN]: 24,
            [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
          },
        });
        writeFileSync(`${file}.br.part`, packed);
        renameSync(`${file}.br.part`, `${file}.br`);
      }),
  );
  for (const [name, want] of Object.entries(office.files)) {
    const file = join(officeDir, name);
    if (sha(readFileSync(file)) !== want)
      throw new Error(
        `${file}: changed since it was checked; delete ${dirname(file)} and run this again`,
      );
    if (sha(brotliDecompressSync(readFileSync(`${file}.br`))) !== want)
      throw new Error(`${file}.br: doesn't match ${name}`);
  }
  return officeDir;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(await officeFiles());
