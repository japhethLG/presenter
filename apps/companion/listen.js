// Listening for verses, natively, for the website and the desktop app
// (docs/roadmap.md, 9): the page hears the microphone, cuts the sound and
// makes the suggestions; the speech models run here, a utility process each
// (listen-worker.js, so two can read at once and PowerPoint's commands aren't
// kept waiting), with ONNX Runtime for Node. The models' files are downloaded
// from where the page says the first time, each checked against the SHA-256
// in this app's own catalog (listen.json), and kept in its user data.
import { fork } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { cpus, totalmem } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

// Electron's (the app); outside it (the tests, in Node), a child process stands in, and nothing keeps the computer awake
const electron = await import("electron").catch(() => ({}));
const { powerSaveBlocker = null, utilityProcess = null } =
  typeof electron === "object" ? electron : {};

const here = dirname(fileURLToPath(import.meta.url));
// packaged: beside this file; in development, the web app's own
const catalogFile = [join(here, "listen.json"), join(here, "../web/listen.json")].find(existsSync);
const catalog = catalogFile ? JSON.parse(readFileSync(catalogFile, "utf8")) : { models: [] };

/** Whether ONNX Runtime for Node has a build for this computer (none for Intel Macs). */
export function nativeHere() {
  try {
    const ort = dirname(
      createRequire(import.meta.url).resolve("onnxruntime-node/package.json"),
    ).replace(/app\.asar(?=[/\\])/, "app.asar.unpacked");
    return existsSync(
      join(ort, "bin/napi-v6", process.platform, process.arch, "onnxruntime_binding.node"),
    );
  } catch {
    return false;
  }
}

/** A child process of Node, as a utility process is used: postMessage, "message", "exit", kill. */
function nodeChild(file) {
  const child = fork(file, [], { stdio: "inherit", serialization: "advanced" });
  return {
    postMessage: (m) => child.send(m),
    on: (event, f) => child.on(event, f),
    kill: () => child.kill(),
  };
}

/**
 * A model no page holds (its connection closed) and unused this long is let
 * go: its memory back (a gigabyte or two). One a page still holds stays
 * loaded however quiet the room (PRESENTER_LISTEN_IDLE_MS: the tests).
 */
const IDLE_MS = Number(process.env.PRESENTER_LISTEN_IDLE_MS) || 15 * 60_000;

export function createListening({ dataDir }) {
  /** A utility process for each model loaded, by its id. */
  const workers = new Map();
  let next = 0;
  let idle = null;
  // a Mac naps an app with no window (this one, in the menu bar): its speech models would read several times slower
  let awake = null;

  const touch = () => {
    clearTimeout(idle);
    idle = setTimeout(idleOut, IDLE_MS);
    if (awake === null && powerSaveBlocker)
      awake = powerSaveBlocker.start("prevent-app-suspension");
  };
  /** The models no page holds let go; the computer let nap once none is loaded. */
  function idleOut() {
    for (const [id, w] of workers)
      if (!w.holders.size) {
        workers.delete(id);
        w.child.kill();
      }
    if (workers.size) touch();
    else unload();
  }

  function worker(id) {
    const existing = workers.get(id);
    if (existing) return existing;
    const file = join(here, "listen-worker.js");
    const child = utilityProcess
      ? utilityProcess.fork(file, [], {
          serviceName: `Presenter speech model (${id})`,
          stdio: "inherit",
        })
      : nodeChild(file);
    /** `holders`: the pages (their connections) that loaded it. */
    const w = { child, waiting: new Map(), loaded: null, holders: new Set() };
    child.on("message", (m) => {
      const ask = w.waiting.get(m.id);
      w.waiting.delete(m.id);
      if (m.type === "failed") ask?.reject(new Error(m.message));
      else ask?.resolve(m);
    });
    child.on("exit", () => {
      workers.delete(id);
      for (const ask of w.waiting.values()) ask.reject(new Error("the speech model stopped"));
    });
    workers.set(id, w);
    return w;
  }

  const ask = (id, message) =>
    new Promise((resolve, reject) => {
      const w = worker(id);
      const n = ++next;
      w.waiting.set(n, { resolve, reject });
      w.child.postMessage({ ...message, id: n });
    });

  /** A file of a model, kept: checked once against the catalog's SHA-256 (a marker beside it says so), else downloaded again. */
  async function file(model, name, base, progress) {
    const { sha256, bytes } = model.files[name];
    const dir = join(dataDir, model.folder);
    const path = join(dir, name);
    const marker = `${path}.sha256`;
    if (
      existsSync(path) &&
      existsSync(marker) &&
      readFileSync(marker, "utf8") === sha256 &&
      statSync(path).size === bytes
    ) {
      progress(bytes);
      return path;
    }
    mkdirSync(dir, { recursive: true });
    const res = await fetch(new URL(`${model.folder}/${name}`, base));
    if (!res.ok || !res.body) throw new Error(`${name} couldn't be downloaded (${res.status})`);
    const hash = createHash("sha256");
    let got = 0;
    const part = `${path}.part`;
    await pipeline(
      Readable.fromWeb(res.body),
      async function* (chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          got += chunk.length;
          progress(got);
          yield chunk;
        }
      },
      createWriteStream(part),
    );
    if (hash.digest("hex") !== sha256) {
      rmSync(part, { force: true });
      throw new Error(`${name} isn't the file it should be (its checksum differs)`);
    }
    renameSync(part, path);
    writeFileSync(marker, sha256);
    return path;
  }

  /** Whether a model's files are all here, each checked when it was downloaded (its marker) and its size as the catalog says: no download needed. */
  function downloaded(model) {
    return Object.entries(model.files).every(([name, { sha256, bytes }]) => {
      const path = join(dataDir, model.folder, name);
      try {
        return readFileSync(`${path}.sha256`, "utf8") === sha256 && statSync(path).size === bytes;
      } catch {
        return false;
      }
    });
  }

  /**
   * The models this computer can run here (the catalog's, where ONNX Runtime
   * has a build), those of them downloaded already (0.20 and later), those
   * loaded now, ready to listen (0.22), and the computer, for the page's
   * system check.
   */
  function status() {
    const ok = nativeHere();
    const models = ok ? catalog.models : [];
    const loaded = [...workers].filter(([, w]) => w.loaded).map(([id]) => id);
    return {
      native: ok,
      models: models.map((m) => m.id),
      downloaded: models.filter(downloaded).map((m) => m.id),
      loaded,
      memoryGB: totalmem() / 2 ** 30,
      cpus: cpus().length,
    };
  }

  /** A model ready to read: its files (downloaded from `base` the first time), then loaded. `progress(loaded, total)`; `holder`: the page's connection, which keeps it loaded. */
  async function load(id, base, progress = () => {}, holder = null) {
    const model = catalog.models.find((m) => m.id === id);
    if (!model)
      throw new Error(`"${id}" isn't a speech model this companion runs: it may need updating`);
    if (!nativeHere()) throw new Error("This computer can't run the speech models natively.");
    touch();
    const w = worker(id);
    if (holder) w.holders.add(holder);
    if (w.loaded) return w.loaded;
    w.loading ??= (async () => {
      const total = Object.values(model.files).reduce((n, f) => n + f.bytes, 0);
      const got = {};
      const files = {};
      for (const name of Object.keys(model.files))
        files[name] = await file(model, name, base, (n) => {
          got[name] = n;
          progress(
            Object.values(got).reduce((a, b) => a + b, 0),
            total,
          );
        });
      const threads = Math.max(1, Math.min(4, Math.floor(cpus().length / 2)));
      await ask(id, {
        type: "load",
        model: id,
        family: model.family,
        stream: model.stream,
        files,
        threads,
      });
      w.loaded = { model: id, threads };
      return w.loaded;
    })().finally(() => (w.loading = null));
    return w.loading;
  }

  async function read(id, sound) {
    touch();
    const { text, words } = await ask(id, { type: "read", model: id, sound });
    return { text, words };
  }

  async function stream(id, sound) {
    touch();
    return (await ask(id, { type: "stream", model: id, sound })).heard;
  }

  const restart = (id) => ask(id, { type: "restart", model: id });
  const time = async (id, seconds) => (await ask(id, { type: "time", model: id, seconds })).took;

  /** A page gone (its connection closed): what it loaded may be let go, once unused a while. */
  function drop(holder) {
    for (const w of workers.values()) w.holders.delete(holder);
    if (workers.size) touch();
  }

  /** Every model let go (quitting, or none left). */
  async function unload() {
    clearTimeout(idle);
    if (awake !== null) powerSaveBlocker?.stop(awake);
    awake = null;
    for (const w of [...workers.values()]) w.child.kill();
    workers.clear();
  }

  return { status, load, read, stream, restart, time, drop, unload };
}
