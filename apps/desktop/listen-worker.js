// A speech model run natively, for listening for verses: a utility process of
// the desktop app (listen.js), with ONNX Runtime for Node. About four times the
// speed of the page's WebAssembly on an Apple M4, and room for the models too
// big for a page (Omnilingual 1B and 3B). It reads one piece of sound at a time
// and answers with its text.
//
// Messages (from listen.js): { type: "load", id, model, tokens, threads } with
// the files' paths; { type: "read", id, sound } with 16 kHz mono sound. Answers:
// { type: "loaded" | "text" | "failed", id, text?, message? }.
import { readFileSync } from "node:fs";
import ort from "onnxruntime-node";

let session = null;
let tokens = [];

// as apps/web/src/listen/speech.ts: what the model was trained on, and its words out, with when each was said (20 ms a frame)
function normalize(x) {
  let mean = 0;
  for (const v of x) mean += v;
  mean /= x.length || 1;
  let variance = 0;
  for (const v of x) variance += (v - mean) ** 2;
  const sd = Math.sqrt(variance / (x.length || 1)) + 1e-5;
  return x.map((v) => (v - mean) / sd);
}

function decodeWords(logits, frames) {
  const size = logits.length / frames;
  const words = [];
  let word = null;
  let prev = -1;
  for (let f = 0; f < frames; f++) {
    let best = 0;
    let top = -Infinity;
    for (let k = 0, o = f * size; k < size; k++, o++)
      if (logits[o] > top) {
        top = logits[o];
        best = k;
      }
    if (best !== prev && best !== 0) {
      const t = (tokens[best] ?? "").replace(/<[^>]*>/g, "");
      if (/^\s+$/.test(t)) word = null;
      else if (t) {
        if (!word) words.push((word = { word: "", start: f / 50, end: f / 50 }));
        word.word += t.trim();
        word.end = (f + 1) / 50;
      }
    } else if (best === prev && best !== 0 && word) word.end = (f + 1) / 50;
    prev = best;
  }
  return words.filter((w) => w.word);
}

function readTokens(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const i = line.lastIndexOf(" ");
    if (i >= 0) out[Number(line.slice(i + 1))] = line.slice(0, i);
  }
  return out;
}

/** The graphics card on Windows (DirectML) when it takes the model, else the processor. */
async function open(model, threads) {
  const options = { intraOpNumThreads: threads, graphOptimizationLevel: "all" };
  if (process.platform === "win32")
    try {
      return await ort.InferenceSession.create(model, { ...options, executionProviders: ["dml", "cpu"] });
    } catch {}
  return ort.InferenceSession.create(model, { ...options, executionProviders: ["cpu"] });
}

process.parentPort.on("message", async ({ data: m }) => {
  const answer = (message) => process.parentPort.postMessage({ id: m.id, ...message });
  try {
    if (m.type === "load") {
      session = null;
      tokens = readTokens(readFileSync(m.tokens, "utf8"));
      session = await open(m.model, m.threads);
      answer({ type: "loaded" });
    } else if (m.type === "read") {
      if (!session) throw new Error("no speech model loaded");
      const sound = Float32Array.from(m.sound);
      const out = await session.run({ x: new ort.Tensor("float32", normalize(sound), [1, sound.length]) });
      const logits = out[session.outputNames[0]];
      const words = decodeWords(logits.data, logits.dims[1]);
      answer({ type: "text", text: words.map((w) => w.word).join(" "), words });
    }
  } catch (e) {
    answer({ type: "failed", message: e instanceof Error ? e.message : String(e) });
  }
});
