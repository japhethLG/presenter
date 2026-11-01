// The listening frame's worker (main.ts): the speech model, run with ONNX
// Runtime's WebAssembly, on threads (the frame is isolated for them). Sound
// comes in as it is heard (from the microphone's AudioWorklet, or `hear`), is
// cut into pieces at the speaker's pauses (speech.ts), and each piece's text
// goes back. While a piece goes on, it is read early, about every second and a
// half, when this computer has time to: a reference shows a second or two
// after it's said, not at the next pause. A piece read too late to matter is
// skipped (`behind`).
import * as ort from "onnxruntime-web/wasm";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import type { ListenReply, WorkerRequest } from "./protocol.ts";
import { decode, normalize, type Piece, Pieces, RATE, readTokens } from "./speech.ts";

const reply = (message: ListenReply) => postMessage(message);

const CACHE = "listen-model";
/** Seconds: a piece that would be suggested later than this after it ended is skipped. */
const TOO_LATE = 30;
/** Seconds between early readings of the piece going on. */
const EARLY = 1.5;

let session: ort.InferenceSession | undefined;
let tokens: string[] = [];
/** Seconds of sound heard so far. */
let heard = 0;
const done: Piece[] = [];
const pieces = new Pieces((p) => {
  done.push(p);
  void pump();
});
let busy = false;
let lastEarly = 0;
/** How long reading takes, per second of sound (the last piece's). */
let pace = 0.5;
let levelSum = 0;
let levelCount = 0;

async function read(sound: Float32Array): Promise<{ text: string; took: number }> {
  const t = performance.now();
  const out = await session!.run({ x: new ort.Tensor("float32", normalize(sound), [1, sound.length]) });
  const logits = out[session!.outputNames[0]!]!;
  const text = decode(logits.data as Float32Array, logits.dims[1]!, tokens);
  return { text, took: (performance.now() - t) / 1000 };
}

async function pump(): Promise<void> {
  if (busy || !session) return;
  busy = true;
  try {
    for (;;) {
      const piece = done.shift();
      if (piece) {
        const end = piece.start + piece.sound.length / RATE;
        if (heard - end + piece.sound.length / RATE * pace > TOO_LATE) {
          reply({ type: "behind" });
          continue;
        }
        const { text, took } = await read(piece.sound);
        pace = took / (piece.sound.length / RATE);
        reply({ type: "heard", text, at: piece.start, final: true, took });
        continue;
      }
      // nothing finished: the piece going on, early, if reading it takes well under the time between readings
      const now = pieces.current();
      if (now && heard - lastEarly >= EARLY && (now.sound.length / RATE) * pace < EARLY * 0.6) {
        lastEarly = heard;
        const { text, took } = await read(now.sound);
        reply({ type: "heard", text, at: now.start, final: false, took });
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
  const parts: Uint8Array[] = [];
  let loaded = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    progress?.(loaded, total);
  }
  const bytes = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) {
    bytes.set(p, o);
    o += p.length;
  }
  if (cache)
    try {
      // an older version's files go first, making room
      for (const req of await cache.keys()) if (!req.url.startsWith(url.slice(0, url.lastIndexOf("/") + 1))) await cache.delete(req);
      await cache.put(url, new Response(bytes, { headers: { "Content-Type": "application/octet-stream" } }));
    } catch (e) {
      // no room (a private window, a full disk): it's used all the same, and downloaded again next time
      console.warn(`the speech model couldn't be kept: ${e instanceof Error ? e.message : e}`);
    }
  return bytes;
}

onmessage = async (e: MessageEvent<WorkerRequest | { type: "port"; port: MessagePort }>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      if (session) return reply({ type: "loaded", threads: ort.env.wasm.numThreads as number });
      ort.env.wasm.wasmPaths = { mjs: new URL(mjsUrl, location.href).href, wasm: new URL(wasmUrl, location.href).href };
      ort.env.wasm.numThreads = m.threads;
      const [model, tokenText] = await Promise.all([fetchFile(m.model, m.keep, (loaded, total) => reply({ type: "progress", loaded, total })), fetchFile(m.tokens, m.keep)]);
      tokens = readTokens(new TextDecoder().decode(tokenText));
      session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
      reply({ type: "loaded", threads: m.threads });
    } else if (m.type === "port") {
      // the microphone's sound, straight from its AudioWorklet
      m.port.onmessage = (ev: MessageEvent<Float32Array>) => hear(ev.data);
    } else if (m.type === "sound") hear(m.sound);
    else if (m.type === "flush") {
      pieces.flush();
      void pump();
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
