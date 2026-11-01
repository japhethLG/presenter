// Fetches the speech model for listening for verses (apps/web/listen.json)
// into .cache/listen/<version>/, once, and checks each file against its pinned
// SHA-256. The site serves them from there (tools/deploy.sh), as do the dev and
// test servers.
//
// usage: node tools/listen-files.mjs   (prints the folder)
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "..");
const listen = JSON.parse(readFileSync(join(root, "apps/web/listen.json"), "utf8"));
export const listenDir = join(root, ".cache/listen", listen.version);

const sha = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (d) => hash.update(d))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });

export async function listenFiles() {
  mkdirSync(listenDir, { recursive: true });
  for (const [name, want] of Object.entries(listen.files)) {
    const file = join(listenDir, name);
    if (existsSync(file)) continue;
    process.stderr.write(`downloading ${name}…\n`);
    const res = await fetch(listen.from + name);
    if (!res.ok) throw new Error(`${name}: ${res.status} from ${listen.from}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
    if ((await sha(`${file}.part`)) !== want) throw new Error(`${name}: not the pinned file (its SHA-256 differs); see apps/web/listen.json`);
    renameSync(`${file}.part`, file);
  }
  return listenDir;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log(await listenFiles());
