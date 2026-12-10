// Listening for verses, natively: a utility process of Presenter Companion
// (listen.ts), with ONNX Runtime for Node, for the website and the desktop app.
// About six times the speed of a page's WebAssembly, and room for the larger
// models. It holds the models loaded, each by its id:
// - Omnilingual (CTC): reads a piece of sound, answers its words with when
//   each was said (the page cuts the pieces and reads early, as it would itself);
// - a streaming transducer (Nemotron): takes the sound as it comes, a tenth of
//   a second at a time, and answers what was heard of the sentence going on.
// The code that reads them is the web app's own (@presenter/listen: speech.ts, transducer.ts).
//
// Messages (from listen.ts), each with an id, answered with it: WorkerRequest,
// WorkerAnswer.
import {
  decodeWords,
  type Heard,
  normalize,
  type OrtSession,
  readTokens,
  Transducer,
  type TransducerConfig,
  type Word,
} from "@presenter/listen";
import type { InferenceSession } from "onnxruntime-node";
import ort from "onnxruntime-node";

/** A streaming model's settings, as the catalog has them (its tokens come from tokens.txt). */
export type StreamSettings = Omit<TransducerConfig, "tokens">;

/** What the worker is asked (without its id). */
export type WorkerAsk =
  | {
      type: "load";
      model: string;
      family: string;
      stream?: StreamSettings;
      /** Each of the model's files, by name: its path. */
      files: Record<string, string>;
      threads: number;
    }
  | { type: "read"; model: string; sound: Float32Array }
  | { type: "stream"; model: string; sound: Float32Array }
  | { type: "restart"; model: string }
  | { type: "time"; model: string; seconds: number }
  | { type: "unload"; model?: string };

/** A message to the worker: an ask, with its id. */
export type WorkerRequest = WorkerAsk & { id: number };

/** Its answer, with the ask's id: "done" with what it found, or "failed" with why. */
export interface WorkerAnswer {
  id: number;
  type: "done" | "failed";
  message?: string;
  text?: string;
  words?: Word[];
  heard?: Heard[];
  took?: number;
}

/** A CTC model (Omnilingual): its session, and its characters. */
interface CtcModel {
  kind: "ctc";
  session: InferenceSession;
  tokens: string[];
  sessions?: undefined;
  transducer?: undefined;
}
/** A streaming transducer: its three sessions, the transducer of the stream going on, and how to make another. */
interface StreamModel {
  kind: "stream";
  sessions: InferenceSession[];
  fresh: () => Transducer;
  transducer: Transducer;
  session?: undefined;
  tokens?: undefined;
}

/** The models loaded, by id. */
const models = new Map<string, CtcModel | StreamModel>();

/** The graphics card on Windows (DirectML) when it takes the model, else the processor. */
async function open(file: string, threads: number): Promise<InferenceSession> {
  const options: InferenceSession.SessionOptions = {
    intraOpNumThreads: threads,
    graphOptimizationLevel: "all",
  };
  if (process.platform === "win32")
    try {
      return await ort.InferenceSession.create(file, {
        ...options,
        executionProviders: ["dml", "cpu"],
      });
    } catch {}
  return ort.InferenceSession.create(file, { ...options, executionProviders: ["cpu"] });
}

async function release(id: string): Promise<void> {
  const m = models.get(id);
  models.delete(id);
  for (const s of m?.sessions ?? [m?.session]) await s?.release?.().catch(() => {});
}

const loaded = (id: string) => {
  const m = models.get(id);
  if (!m) throw new Error(`the speech model "${id}" isn't loaded`);
  return m;
};

async function handle(m: WorkerRequest): Promise<Omit<WorkerAnswer, "id" | "type">> {
  if (m.type === "load") {
    if (models.has(m.model)) return {};
    const { readFileSync } = await import("node:fs");
    const tokens = readTokens(readFileSync(m.files["tokens.txt"]!, "utf8"));
    if (m.family === "transducer") {
      // the processor: a transducer's many small calls a chunk cost more on a graphics card than they save
      const options: InferenceSession.SessionOptions = {
        intraOpNumThreads: m.threads,
        graphOptimizationLevel: "all",
        executionProviders: ["cpu"],
      };
      const sessions = await Promise.all(
        ["encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"].map((n) =>
          ort.InferenceSession.create(m.files[n]!, options),
        ),
      );
      // (the page's code takes ONNX Runtime's sessions by a shape of its own, web's and Node's alike)
      const [encoder, decoder, joiner] = sessions as unknown as [
        OrtSession,
        OrtSession,
        OrtSession,
      ];
      const fresh = () =>
        new Transducer(ort, encoder, decoder, joiner, {
          ...(m.stream as StreamSettings),
          tokens,
        });
      models.set(m.model, { kind: "stream", sessions, fresh, transducer: fresh() });
    } else
      models.set(m.model, {
        kind: "ctc",
        session: await open(m.files["model.int8.onnx"]!, m.threads),
        tokens,
      });
    return {};
  }
  if (m.type === "read") {
    const { session, tokens } = loaded(m.model);
    const sound = Float32Array.from(m.sound);
    const out = await session!.run({
      x: new ort.Tensor("float32", normalize(sound), [1, sound.length]),
    });
    const logits = out[session!.outputNames[0]!]!;
    const words = decodeWords(logits.data as Float32Array, logits.dims[1]!, tokens!);
    return { text: words.map((w) => w.word).join(" "), words };
  }
  if (m.type === "stream")
    return { heard: await loaded(m.model).transducer!.push(Float32Array.from(m.sound)) };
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
  throw new Error(`no such request: ${(m as { type: string }).type}`);
}

/** Where its messages come from and its answers go. */
interface Parent {
  on(event: "message", listener: (e: { data: WorkerRequest }) => void): unknown;
  postMessage(message: WorkerAnswer): void;
}

// Electron's utility process; outside it (the tests, in Node), a child process
const parent: Parent = process.parentPort ?? {
  on: (_: "message", f: (e: { data: WorkerRequest }) => void) =>
    process.on("message", (data: WorkerRequest) => f({ data })),
  postMessage: (m: WorkerAnswer) => process.send!(m),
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
