// Listening for verses, natively: a utility process of Presenter Companion
// (listen.js), with ONNX Runtime for Node, for the website and the desktop app.
// About six times the speed of a page's WebAssembly, and room for the larger
// models. It holds the models loaded, each by its id:
// - Omnilingual (CTC): reads a piece of sound, answers its words with when
//   each was said (the page cuts the pieces and reads early, as it would itself);
// - a streaming transducer (Nemotron): takes the sound as it comes, a tenth of
//   a second at a time, and answers what was heard of the sentence going on.
// The code that reads them is the page's own (apps/web/src/listen/speech.ts,
// transducer.ts): Electron's Node runs TypeScript as it is (packaged: a copy
// in listen-src/).
//
// Messages (from listen.js), each with an id, answered with it: load { model,
// family, files, stream?, threads }; read { model, sound }; stream { model,
// sound }; restart { model }; time { model, seconds }; unload { model? }.
// Answers: { id, type: "done" | "failed", ... }.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ort from "onnxruntime-node";

const here = dirname(fileURLToPath(import.meta.url));
const src = [join(here, "listen-src"), join(here, "../web/src/listen")].find((d) =>
  existsSync(join(d, "speech.ts")),
);
const { decodeWords, normalize, readTokens } = await import(
  pathToFileURL(join(src, "speech.ts")).href
);
const { Transducer } = await import(pathToFileURL(join(src, "transducer.ts")).href);

/** The models loaded, by id: { kind: "ctc", session, tokens } or { kind: "stream", transducer, sessions }. */
const models = new Map();

/** The graphics card on Windows (DirectML) when it takes the model, else the processor. */
async function open(file, threads) {
  const options = { intraOpNumThreads: threads, graphOptimizationLevel: "all" };
  if (process.platform === "win32")
    try {
      return await ort.InferenceSession.create(file, {
        ...options,
        executionProviders: ["dml", "cpu"],
      });
    } catch {}
  return ort.InferenceSession.create(file, { ...options, executionProviders: ["cpu"] });
}

async function release(id) {
  const m = models.get(id);
  models.delete(id);
  for (const s of m?.sessions ?? [m?.session]) await s?.release?.().catch(() => {});
}

const loaded = (id) => {
  const m = models.get(id);
  if (!m) throw new Error(`the speech model "${id}" isn't loaded`);
  return m;
};

async function handle(m) {
  if (m.type === "load") {
    if (models.has(m.model)) return {};
    const { readFileSync } = await import("node:fs");
    const tokens = readTokens(readFileSync(m.files["tokens.txt"], "utf8"));
    if (m.family === "transducer") {
      // the processor: a transducer's many small calls a chunk cost more on a graphics card than they save
      const options = {
        intraOpNumThreads: m.threads,
        graphOptimizationLevel: "all",
        executionProviders: ["cpu"],
      };
      const sessions = await Promise.all(
        ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"].map((n) =>
          ort.InferenceSession.create(m.files[n], options),
        ),
      );
      const [encoder, decoder, joiner] = sessions;
      const fresh = () => new Transducer(ort, encoder, decoder, joiner, { ...m.stream, tokens });
      models.set(m.model, { kind: "stream", sessions, fresh, transducer: fresh() });
    } else
      models.set(m.model, {
        kind: "ctc",
        session: await open(m.files["model.int8.onnx"], m.threads),
        tokens,
      });
    return {};
  }
  if (m.type === "read") {
    const { session, tokens } = loaded(m.model);
    const sound = Float32Array.from(m.sound);
    const out = await session.run({
      x: new ort.Tensor("float32", normalize(sound), [1, sound.length]),
    });
    const logits = out[session.outputNames[0]];
    const words = decodeWords(logits.data, logits.dims[1], tokens);
    return { text: words.map((w) => w.word).join(" "), words };
  }
  if (m.type === "stream")
    return { heard: await loaded(m.model).transducer.push(Float32Array.from(m.sound)) };
  if (m.type === "restart") {
    loaded(m.model).transducer?.restart();
    return {};
  }
  if (m.type === "time") {
    // faint noise, as the page's check times it
    const model = loaded(m.model);
    const sound = Float32Array.from(
      { length: m.seconds * 16000 },
      () => (Math.random() - 0.5) * 0.01,
    );
    const t = performance.now();
    if (model.kind === "stream") {
      // a transducer of its own on the same sessions: a stream going on (listening while Settings checks) is left as it is
      const timing = model.fresh();
      for (let i = 0; i < sound.length; i += 1600) await timing.push(sound.subarray(i, i + 1600));
    } else
      await model.session.run({
        x: new ort.Tensor("float32", normalize(sound), [1, sound.length]),
      });
    return { took: (performance.now() - t) / 1000 };
  }
  if (m.type === "unload") {
    for (const id of m.model ? [m.model] : [...models.keys()]) await release(id);
    return {};
  }
  throw new Error(`no such request: ${m.type}`);
}

// Electron's utility process; outside it (the tests, in Node), a child process
const parent = process.parentPort ?? {
  on: (_, f) => process.on("message", (data) => f({ data })),
  postMessage: (m) => process.send(m),
};

// one at a time, in order: a stream's chunks must be read as they came
let queue = Promise.resolve();
parent.on("message", ({ data: m }) => {
  queue = queue.then(async () => {
    try {
      parent.postMessage({ id: m.id, type: "done", ...(await handle(m)) });
    } catch (e) {
      parent.postMessage({
        id: m.id,
        type: "failed",
        message: e instanceof Error ? e.message : String(e),
      });
    }
  });
});
