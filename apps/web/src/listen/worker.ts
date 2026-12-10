// A listening frame's worker (main.ts; two when two models listen together).
// The speech model runs natively in Presenter Companion: what to ask it goes
// out (`companion`), the frame passes it on to the operator window, which
// holds the connection, and the answer comes back (`companion-answer`). Sound
// comes in as it is heard (from the microphone's AudioWorklet, or `hear`), is
// cut into pieces at the speaker's pauses (speech.ts), and each piece's text
// goes back. While a piece goes on, it is read early, about every second and
// a half, when there is time to: a reference shows a second or two after it's
// said, not at the next pause. A piece read too late to matter is skipped
// (`behind`).
//
// Two families of model (packages/listen/models.json):
// - Meta's Omnilingual (CTC): a character every 20 ms, from sound of any length;
//   its cost grows with the sound read.
// - A streaming transducer (NVIDIA's Nemotron, transducer.ts): the sound as it
//   comes, a tenth of a second at a time, nothing read twice.
import type { CompanionAsk, ListenReply, WorkerRequest } from "@presenter/listen";
import { EarlyReading, heldBack, type Piece, Pieces, RATE, type Word } from "@presenter/listen";
import type { Heard } from "@presenter/listen";

const reply = (message: ListenReply, transfer: Transferable[] = []) =>
  postMessage(message, { transfer });

/** Seconds: a piece that would be suggested later than this after it ended is skipped. */
const TOO_LATE = 30;
/** Seconds between early readings of the piece going on. */
const EARLY = 1.5;

/** The model's reading of some sound: its text, and (Omnilingual) its words with when each was said. */
type Read = (sound: Float32Array) => Promise<{ text: string; words?: Word[] }>;
let read: Read | undefined;
let loaded: string | undefined;
/** The model loaded's id, which what it hears is told with. */
let modelId = "";

/** Seconds of sound heard so far. */
let heard = 0;
const done: Piece[] = [];
const pieces = new Pieces((p) => {
  done.push(p);
  void pump();
});
let busy = false;
let lastEarly = 0;
/** How long reading takes, per second of sound: the last piece's. */
let pace = 0.5;
/** As `pace`, from whole pieces only: steadier than a short early reading's (whose cost is mostly getting started). */
let piecePace = 0.25;
let levelSum = 0;
let levelCount = 0;

/** How long reading this much sound would take, from the last reading. */
const estimate = (seconds: number) => seconds * pace;

async function timed(sound: Float32Array): Promise<{ text: string; words?: Word[]; took: number }> {
  const t = performance.now();
  const out = await read!(sound);
  const took = (performance.now() - t) / 1000;
  pace = took / (sound.length / RATE);
  return { ...out, took };
}

/** The piece going on, read early (speech.ts EarlyReading); Omnilingual alone, which says when each word was. */
const early = new EarlyReading();

/** Where an early reading of the piece going on starts: from the last word settled. */
const earlyFrom = (now: Piece) => early.from(now, piecePace, EARLY * 0.6 * 0.9);

async function readEarly(now: Piece): Promise<void> {
  const from = earlyFrom(now);
  const window = now.sound.subarray(Math.floor(from * RATE));
  const { text, words, took } = await timed(window);
  if (!words)
    return reply({
      type: "heard",
      model: modelId,
      text,
      at: now.start,
      final: false,
      took,
      seconds: window.length / RATE,
    });
  const { settled, shown, sure } = early.take(now, from, words);
  reply({
    type: "heard",
    model: modelId,
    text: shown,
    settled,
    sure,
    at: now.start,
    final: false,
    took,
    seconds: window.length / RATE,
  });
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
        piecePace = pace;
        early.ended(piece.start);
        reply({ type: "heard", model: modelId, text, at: piece.start, final: true, took, seconds });
        continue;
      }
      // nothing finished: the piece going on, early, if reading it takes well under the time between readings
      const now = pieces.current();
      // what an early reading reads: from the last word settled
      const seconds = now ? now.sound.length / RATE - earlyFrom(now) : 0;
      const cost = seconds * piecePace;
      if (now && heard - lastEarly >= EARLY && cost < EARLY * 0.6) {
        lastEarly = heard;
        await readEarly(now);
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

/**
 * A streaming model (transducer.ts, in the companion): the sound goes to it as
 * it comes, and each change of the sentence going on comes back, the last word
 * held back until the sentence ends ("six thirty" may yet be "six thirty-three").
 */
interface Stream {
  push(sound: Float32Array): Promise<Heard[]>;
  restart(): void;
}
let stream: Stream | undefined;
const streamed: Float32Array[] = [];
let streaming = false;
/** Since the sentence going on began: the sound read, and how long it took (the speed seen, for the system check). */
let sentence = { seconds: 0, took: 0 };

async function pumpStream(): Promise<void> {
  if (streaming) return;
  streaming = true;
  try {
    while (stream && streamed.length) {
      // more waiting than is worth reading: this computer can't keep up
      if (streamed.length / 10 > TOO_LATE) {
        streamed.length = 0;
        reply({ type: "behind" });
        break;
      }
      const sound = streamed.shift()!;
      const t = performance.now();
      const out = await stream.push(sound);
      sentence.took += (performance.now() - t) / 1000;
      sentence.seconds += sound.length / RATE;
      pace = sentence.took / sentence.seconds;
      for (const h of out) {
        const settled = h.final ? undefined : heldBack(h.text);
        reply({
          type: "heard",
          model: modelId,
          text: h.text,
          settled,
          at: h.start,
          final: h.final,
          took: sentence.took,
          seconds: sentence.seconds,
        });
        if (h.final) sentence = { seconds: 0, took: 0 };
      }
    }
  } catch (e) {
    reply({ type: "failed", message: e instanceof Error ? e.message : String(e) });
  } finally {
    streaming = false;
  }
}

/** What to ask the companion goes out (`companion`), its answer comes back (`companion-answer`). */
const asked = new Map<
  number,
  { resolve(out: Record<string, unknown>): void; reject(e: Error): void }
>();
let lastAsked = 0;
function ask<T>(question: CompanionAsk): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = ++lastAsked;
    asked.set(id, { resolve: resolve as (out: Record<string, unknown>) => void, reject });
    if ("sound" in question) {
      const sound = question.sound.slice();
      reply({ type: "companion", id, ask: { ...question, sound } }, [sound.buffer]);
    } else reply({ type: "companion", id, ask: question });
  });
}

/** Loaded in the companion (downloaded there the first time, from this site; the desktop app's pages, from the companion's). */
async function companion(m: Extract<WorkerRequest, { type: "load" }>): Promise<void> {
  const model = m.model.id;
  await ask({ cmd: "listen-load", model, base: m.base });
  if (m.model.family === "transducer") {
    stream = {
      push: async (sound) =>
        (await ask<{ heard: Heard[] }>({ cmd: "listen-stream", model, sound })).heard,
      restart: () => void ask({ cmd: "listen-restart", model }).catch(() => {}),
    };
    read = undefined;
  } else {
    stream = undefined;
    read = (sound) => ask({ cmd: "listen-read", model, sound });
  }
}

globalThis.onmessage = async (
  e: MessageEvent<WorkerRequest | { type: "port"; port: MessagePort }>,
) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      // loaded again each time: the companion may have let it go (idle, or restarted)
      read = undefined;
      stream = undefined;
      streamed.length = 0;
      modelId = m.model.id;
      await companion(m);
      pace = 0.5;
      // the models a page ran itself, before 0.16 (and Whisper's, before 0.15): their files, let go
      if (!loaded)
        for (const cache of ["listen-model", "transformers-cache"])
          void caches.delete(cache).catch(() => {});
      loaded = m.model.id;
      reply({ type: "loaded", model: m.model.id });
      void pump();
    } else if (m.type === "port") {
      // the microphone's sound, straight from its AudioWorklet
      m.port.onmessage = (ev: MessageEvent<Float32Array>) => hear(ev.data);
    } else if (m.type === "sound") hear(m.sound);
    else if (m.type === "flush") {
      // a streaming model: a moment of silence ends the sentence going on
      if (stream) {
        streamed.push(new Float32Array(RATE * 1.5));
        void pumpStream();
      }
      pieces.flush();
      void pump();
    } else if (m.type === "time") {
      // the companion times it itself: faint noise (Omnilingual's cost is the sound's length, whatever is said)
      if (!loaded) throw new Error("no speech model loaded");
      const { took } = await ask<{ took: number }>({
        cmd: "listen-time",
        model: modelId,
        seconds: m.seconds,
      });
      reply({ type: "timed", took, seconds: m.seconds });
    } else if (m.type === "companion-answer") {
      const waiting = asked.get(m.id);
      asked.delete(m.id);
      if (m.error !== undefined) waiting?.reject(new Error(m.error));
      else waiting?.resolve(m.result ?? {});
    }
  } catch (err) {
    reply({ type: "failed", message: err instanceof Error ? err.message : String(err) });
  }
};

function hear(sound: Float32Array): void {
  heard += sound.length / RATE;
  if (stream) {
    streamed.push(sound);
    void pumpStream();
  } else pieces.push(sound);
  for (const v of sound) levelSum += v * v;
  levelCount += sound.length;
  if (levelCount >= RATE / 10) {
    // loudness on a scale people read: about -60 dB to 0 dB, as 0–1
    const db = 10 * Math.log10(levelSum / levelCount + 1e-10);
    reply({ type: "level", level: Math.max(0, Math.min(1, (db + 60) / 60)) });
    levelSum = 0;
    levelCount = 0;
  }
  if (!stream) void pump();
}
