// The listening frame's worker (main.ts): the speech model, run with ONNX
// Runtime in the frame (WebAssembly on threads, the frame being isolated for
// them, or WebGPU), or natively by the desktop app (`read`: the frame passes the
// piece on through the operator window). Sound comes in as it is heard (from the
// microphone's AudioWorklet, or `hear`), is cut into pieces at the speaker's
// pauses (speech.ts), and each piece's text goes back. While a piece goes on,
// it is read early, about every second and a half, when this computer has time
// to: a reference shows a second or two after it's said, not at the next pause.
// A piece read too late to matter is skipped (`behind`).
//
// Two families of model (apps/web/listen.json):
// - Meta's Omnilingual (CTC): a character every 20 ms, from sound of any length;
//   its cost grows with the sound read.
// - OpenAI's Whisper, through Transformers.js: it reads 30 s each time (shorter
//   sound is padded), so each reading costs about the same.
import * as ort from "onnxruntime-web/webgpu";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs?url";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url";
import type { ListenModel, ListenReply, WorkerRequest } from "./protocol.ts";
import { decode, normalize, type Piece, Pieces, RATE, readTokens } from "./speech.ts";

const reply = (message: ListenReply, transfer: Transferable[] = []) => postMessage(message, { transfer });

const CACHE = "listen-model";
/** Seconds: a piece that would be suggested later than this after it ended is skipped. */
const TOO_LATE = 30;
/** Seconds between early readings of the piece going on. */
const EARLY = 1.5;

/** The model's reading of some sound: its text. */
type Read = (sound: Float32Array) => Promise<string>;
let read: Read | undefined;
let family: ListenModel["family"] = "omnilingual";
let loaded: { model: string; device: string; threads: number } | undefined;

/** Seconds of sound heard so far. */
let heard = 0;
const done: Piece[] = [];
const pieces = new Pieces((p) => {
  done.push(p);
  void pump();
});
let busy = false;
let lastEarly = 0;
/** How long reading takes: per second of sound (Omnilingual), per reading (Whisper); the last piece's. */
let pace = 0.5;
let levelSum = 0;
let levelCount = 0;

/** How long reading this much sound would take, from the last reading. */
const estimate = (seconds: number) => (family === "whisper" ? pace : seconds * pace);

async function timed(sound: Float32Array): Promise<{ text: string; took: number }> {
  const t = performance.now();
  const text = await read!(sound);
  const took = (performance.now() - t) / 1000;
  pace = family === "whisper" ? took : took / (sound.length / RATE);
  return { text, took };
}

async function pump(): Promise<void> {
  if (busy || !read) return;
  busy = true;
  try {
    for (;;) {
      const piece = done.shift();
      if (piece) {
        const seconds = piece.sound.length / RATE;
        if (heard - (piece.start + seconds) + estimate(seconds) > TOO_LATE) {
          reply({ type: "behind" });
          continue;
        }
        const { text, took } = await timed(piece.sound);
        reply({ type: "heard", text, at: piece.start, final: true, took, seconds });
        continue;
      }
      // nothing finished: the piece going on, early, if reading it takes well under the time between readings
      const now = pieces.current();
      const seconds = now ? now.sound.length / RATE : 0;
      if (now && heard - lastEarly >= EARLY && estimate(seconds) < EARLY * 0.6) {
        lastEarly = heard;
        const { text, took } = await timed(now.sound);
        reply({ type: "heard", text, at: now.start, final: false, took, seconds });
        continue;
      }
      break;
    }
  } catch (e) {
    reply({ type: "failed", message: e instanceof Error ? e.message : String(e) });
  } finally {
    busy = false;
  }
}

/** A file of the model, from the kept copy, else downloaded (and kept, with `keep`), telling how far along. */
async function fetchFile(url: string, keep: boolean, progress?: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const cache = keep ? await caches.open(CACHE) : undefined;
  const kept = await cache?.match(url);
  if (kept) return new Uint8Array(await kept.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`the speech model couldn't be downloaded (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  // straight into one buffer when the size is known: a second copy of a large model is memory it may not have
  let bytes = new Uint8Array(total);
  let loaded = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.length > bytes.length) {
      const bigger = new Uint8Array(Math.max(bytes.length * 2, loaded + value.length));
      bigger.set(bytes.subarray(0, loaded));
      bytes = bigger;
    }
    bytes.set(value, loaded);
    loaded += value.length;
    progress?.(loaded, total);
  }
  if (loaded !== bytes.length) bytes = bytes.slice(0, loaded);
  if (cache)
    try {
      // an older version's files go first, making room
      for (const req of await cache.keys()) if (!req.url.startsWith(url.slice(0, url.lastIndexOf("/") + 1)) && req.url.includes("/listen/omniasr-")) await cache.delete(req);
      await cache.put(url, new Response(bytes, { headers: { "Content-Type": "application/octet-stream" } }));
    } catch (e) {
      // no room (a private window, a full disk): it's used all the same, and downloaded again next time
      console.warn(`the speech model couldn't be kept: ${e instanceof Error ? e.message : e}`);
    }
  return bytes;
}

/** Omnilingual in this worker: ONNX Runtime, on WebAssembly's threads or WebGPU. */
async function omnilingual(m: Extract<WorkerRequest, { type: "load" }>): Promise<Read> {
  const url = (name: string) => `${m.base}${m.model.folder}/${name}`;
  const [bytes, tokenText] = await Promise.all([fetchFile(url("model.int8.onnx"), m.keep, (loaded, total) => reply({ type: "progress", loaded, total })), fetchFile(url("tokens.txt"), m.keep)]);
  const tokens = readTokens(new TextDecoder().decode(tokenText));
  const session = await ort.InferenceSession.create(bytes, { executionProviders: [m.device === "webgpu" ? "webgpu" : "wasm"], graphOptimizationLevel: "all" });
  return async (sound) => {
    const out = await session.run({ x: new ort.Tensor("float32", normalize(sound), [1, sound.length]) });
    const logits = out[session.outputNames[0]!]!;
    return decode(logits.data as Float32Array, logits.dims[1]!, tokens);
  };
}

/** Whisper in this worker: Transformers.js (on the same ONNX Runtime), from our own copies of its files, never the internet's. */
async function whisper(m: Extract<WorkerRequest, { type: "load" }>): Promise<Read> {
  const { env, pipeline } = await import("@huggingface/transformers");
  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.remoteHost = m.base;
  env.remotePathTemplate = "{model}/";
  // the browser keeps them in Transformers.js's cache; the desktop app keeps them itself
  env.useBrowserCache = m.keep;
  const sizes = new Map<string, [number, number]>();
  const asr = await pipeline("automatic-speech-recognition", m.model.folder, {
    device: m.device === "webgpu" ? "webgpu" : "wasm",
    dtype: (m.model.dtype === "quantized" ? "q8" : m.model.dtype) as "q8" | "q4f16",
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status !== "progress" || !p.file) return;
      sizes.set(p.file, [p.loaded ?? 0, p.total ?? 0]);
      const all = [...sizes.values()];
      reply({ type: "progress", loaded: all.reduce((n, [l]) => n + l, 0), total: all.reduce((n, [, t]) => n + t, 0) });
    },
  });
  const language = m.language ?? "en";
  return async (sound) => {
    const out = (await asr(sound, { language, task: "transcribe" })) as { text: string };
    return out.text.trim();
  };
}

/** A model the desktop app runs natively: each piece goes to it (`read`), its text comes back (`read-text`). */
const asked = new Map<number, { resolve(text: string): void; reject(e: Error): void }>();
let lastAsked = 0;
function native(): Read {
  return (sound) =>
    new Promise<string>((resolve, reject) => {
      const id = ++lastAsked;
      asked.set(id, { resolve, reject });
      const copy = sound.slice();
      reply({ type: "read", id, sound: copy }, [copy.buffer]);
    });
}

onmessage = async (e: MessageEvent<WorkerRequest | { type: "port"; port: MessagePort }>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      if (loaded?.model === m.model.id && loaded.device === m.device) return reply({ type: "loaded", model: m.model.id, device: m.device, threads: loaded.threads });
      read = undefined;
      family = m.model.family;
      ort.env.wasm.wasmPaths = { mjs: new URL(mjsUrl, location.href).href, wasm: new URL(wasmUrl, location.href).href };
      // threads are set once, before the first session
      if (!loaded) ort.env.wasm.numThreads = m.threads;
      read = m.device === "native" ? native() : m.model.family === "whisper" ? await whisper(m) : await omnilingual(m);
      pace = family === "whisper" ? 1 : 0.5;
      loaded = { model: m.model.id, device: m.device, threads: ort.env.wasm.numThreads as number };
      reply({ type: "loaded", model: m.model.id, device: m.device, threads: loaded.threads });
      void pump();
    } else if (m.type === "port") {
      // the microphone's sound, straight from its AudioWorklet
      m.port.onmessage = (ev: MessageEvent<Float32Array>) => hear(ev.data);
    } else if (m.type === "sound") hear(m.sound);
    else if (m.type === "flush") {
      pieces.flush();
      void pump();
    } else if (m.type === "read-text") {
      const waiting = asked.get(m.id);
      asked.delete(m.id);
      if (m.error !== undefined) waiting?.reject(new Error(m.error));
      else waiting?.resolve(m.text ?? "");
    }
  } catch (err) {
    reply({ type: "failed", message: err instanceof Error ? err.message : String(err) });
  }
};

function hear(sound: Float32Array): void {
  heard += sound.length / RATE;
  pieces.push(sound);
  for (const v of sound) levelSum += v * v;
  levelCount += sound.length;
  if (levelCount >= RATE / 10) {
    // loudness on a scale people read: about -60 dB to 0 dB, as 0–1
    const db = 10 * Math.log10(levelSum / levelCount + 1e-10);
    reply({ type: "level", level: Math.max(0, Math.min(1, (db + 60) / 60)) });
    levelSum = 0;
    levelCount = 0;
  }
  void pump();
}
