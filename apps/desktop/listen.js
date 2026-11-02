// Listening for verses, run natively (docs/roadmap.md, 9): the operator
// window's listening frame cuts the sound into pieces; a model the desktop app
// runs natively (apps/web/listen.json, "native") reads them here, in a utility
// process (listen-worker.js) with ONNX Runtime for Node: faster than the page's
// WebAssembly (the 1B keeps up word by word here, at the pauses in a page),
// and with room for a model too big for a page. The model's
// files are downloaded from the site the first time, and kept in the profile
// beside the page's copies (main.js keptFile).
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, freemem, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { utilityProcess } from "electron";

const here = fileURLToPath(new URL(".", import.meta.url));
// packaged: beside this file; in development, the web app's own
const catalogFile = [join(here, "listen.json"), join(here, "../web/listen.json")].find(existsSync);
const catalog = JSON.parse(readFileSync(catalogFile, "utf8"));

/** Whether ONNX Runtime for Node has a build for this computer (none for Intel Macs: they use the page's WebAssembly). */
const nativeHere = () => {
  try {
    // where Node finds it: beside this file when packaged (its binaries unpacked from the archive), the repository's in development
    const ort = dirname(createRequire(import.meta.url).resolve("onnxruntime-node/package.json")).replace(/app\.asar(?=[/\\])/, "app.asar.unpacked");
    return existsSync(join(ort, "bin/napi-v6", process.platform, process.arch, "onnxruntime_binding.node"));
  } catch {
    return false;
  }
};

/** `keptFile(folder, version, name)`: a file of the site's, downloaded once, as a path. */
export function createListener({ keptFile }) {
  let child = null;
  let loaded = null;
  let loading = null;
  let next = 0;
  const waiting = new Map();

  function worker() {
    if (child) return child;
    child = utilityProcess.fork(join(here, "listen-worker.js"), [], { serviceName: "Presenter speech model", stdio: "inherit" });
    child.on("message", (m) => {
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.type === "failed") w?.reject(new Error(m.message));
      else w?.resolve(m);
    });
    child.on("exit", () => {
      child = null;
      loaded = null;
      for (const w of waiting.values()) w.reject(new Error("the speech model stopped"));
      waiting.clear();
    });
    return child;
  }

  const ask = (message) =>
    new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve, reject });
      worker().postMessage({ ...message, id });
    });

  async function load(id) {
    if (loaded === id) return;
    const model = catalog.models.find((m) => m.id === id && m.runs.includes("native"));
    if (!model) throw new Error(`"${id}" isn't a model the desktop app runs`);
    if (!nativeHere()) throw new Error("This computer runs the speech models in the page only.");
    loading ??= (async () => {
      // the files first (a gigabyte or more the first time), then the model
      const paths = {};
      for (const name of Object.keys(model.files)) paths[name] = await keptFile("listen", model.folder, name);
      const threads = Math.max(1, Math.min(4, Math.floor(cpus().length / 2)));
      await ask({ type: "load", model: paths["model.int8.onnx"], tokens: paths["tokens.txt"], threads });
      loaded = id;
    })().finally(() => (loading = null));
    await loading;
    if (loaded !== id) await load(id);
  }

  return {
    async read(id, sound) {
      await load(id);
      const { text, words } = await ask({ type: "read", sound });
      return { text, words };
    },
    unload() {
      child?.kill();
      child = null;
      loaded = null;
    },
    system: () => ({
      memoryGB: totalmem() / 2 ** 30,
      freeGB: freemem() / 2 ** 30,
      cpus: cpus().length,
      cpu: cpus()[0]?.model ?? "",
      platform: process.platform,
      arch: process.arch,
      native: nativeHere(),
    }),
  };
}
