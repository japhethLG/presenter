// Fetches speech models for listening for verses (packages/listen/models.json) into
// .cache/listen/<folder>/, once, and checks each file against its pinned
// SHA-256. The site serves them from there (tools/release/deploy.sh), as do the dev and
// test servers.
//
// usage: node tools/dev/listen-files.mjs [<model id>… | all]   (prints each folder; omni-300m when none is named)
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";

const root = join(import.meta.dirname, "../..");
export const catalog = JSON.parse(readFileSync(join(root, "packages/listen/models.json"), "utf8"));
export const DEFAULT_MODEL = "omni-300m";
export const modelOf = (id) => {
  const model = catalog.models.find((m) => m.id === id);
  if (!model)
    throw new Error(
      `no model "${id}" in packages/listen/models.json (${catalog.models.map((m) => m.id).join(", ")})`,
    );
  return model;
};
export const folderOf = (model) => join(root, ".cache/listen", model.folder);

const sha = (file) =>
  new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file)
      .on("data", (d) => hash.update(d))
      .on("end", () => resolve(hash.digest("hex")))
      .on("error", reject);
  });

/** A model's files, downloaded and checked if they aren't here yet; resolves to its folder. */
export async function listenFiles(id = DEFAULT_MODEL) {
  const model = modelOf(id);
  const dir = folderOf(model);
  for (const [name, want] of Object.entries(model.files)) {
    const file = join(dir, name);
    if (existsSync(file)) continue;
    mkdirSync(dirname(file), { recursive: true });
    process.stderr.write(`downloading ${model.id} ${name}…\n`);
    const res = await fetch(model.source + name);
    if (!res.ok) throw new Error(`${model.id} ${name}: ${res.status} from ${model.source}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(`${file}.part`));
    if ((await sha(`${file}.part`)) !== want.sha256)
      throw new Error(
        `${model.id} ${name}: not the pinned file (its SHA-256 differs); see packages/listen/models.json`,
      );
    renameSync(`${file}.part`, file);
  }
  return dir;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const asked = process.argv.slice(2);
  const ids = asked.includes("all")
    ? catalog.models.map((m) => m.id)
    : asked.length
      ? asked
      : [DEFAULT_MODEL];
  for (const id of ids) console.log(await listenFiles(id));
}
