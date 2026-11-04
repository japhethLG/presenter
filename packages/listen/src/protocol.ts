// What the operator window and the listening frame (listen.html, main.ts)
// say to each other with postMessage, and the frame to its workers (worker.ts).
//
// The speech models run natively in Presenter Companion (apps/companion/
// listen.ts), never in the page: the page hears the microphone and cuts the
// sound; the workers ask the companion to read it, by way of the operator
// window, which holds the connections to it. Without the companion, no
// listening.
import catalog from "../models.json" with { type: "json" };

/** A speech model of packages/listen/models.json. */
export interface ListenModel {
  id: string;
  /** omnilingual (CTC, read in pieces), transducer (streaming: transducer.ts); both: two models listening together (`parts`). */
  family: "omnilingual" | "transducer" | "both";
  /** Its group in the model picker, when not its family's: light, the smaller streaming English models. */
  group?: "light";
  name: string;
  folder: string;
  languages: string;
  files: Record<string, { sha256: string; bytes: number }>;
  /** A streaming transducer's shape (transducer.ts TransducerConfig, less its tokens). */
  stream?: Omit<import("./transducer.ts").TransducerConfig, "tokens">;
  /** Measured on an Apple M4, in the companion: seconds of work per second of speech, and memory. */
  m4: { perSecond: number; memoryGB: number };
  /** "both": the models listening together; the first to suggest a verse shows it. */
  parts?: string[];
}
/** The catalog's models (packages/listen/models.json). */
export const MODELS = catalog.models as unknown as ListenModel[];
export const DEFAULT_MODEL = "omni-300m";
const byId = (id: string) => MODELS.find((m) => m.id === id)!;

/**
 * Omnilingual 1B and Nemotron, together, in the companion: Nemotron streams
 * English word by word, the 1B hears Cebuano (and English) a moment later.
 * Over our sermons, together they found every verse a key had, in time.
 */
export const BOTH: ListenModel = (() => {
  const parts = [byId("omni-1b"), byId("nemotron-en")];
  const sum = (f: (m: ListenModel) => number) => parts.reduce((n, m) => n + f(m), 0);
  return {
    id: "both",
    family: "both",
    name: "Omnilingual 1B and Nemotron, together",
    folder: "",
    languages: "Nemotron hears English as it's said; the 1B, Cebuano and English, a moment later",
    files: Object.assign(
      {},
      ...parts.map((m) =>
        Object.fromEntries(Object.entries(m.files).map(([name, f]) => [`${m.folder}/${name}`, f])),
      ),
    ),
    m4: { perSecond: sum((m) => m.m4.perSecond), memoryGB: sum((m) => m.m4.memoryGB) },
    parts: parts.map((m) => m.id),
  };
})();
/** What can be chosen to listen with: the catalog's models, and two together. */
export const CHOICES = [...MODELS, BOTH];
/** The models a choice is: itself, or the two of "both". */
export const partsOf = (m: ListenModel): ListenModel[] => (m.parts ? m.parts.map(byId) : [m]);
export const modelBytes = (m: ListenModel) =>
  Object.values(m.files).reduce((n, f) => n + f.bytes, 0);

/** What a worker asks of the companion, by way of the operator window (which holds its connections): its `cmd`s, apps/companion/companion.js. */
export type CompanionAsk =
  | { cmd: "listen-load"; model: string; base?: string }
  | { cmd: "listen-read" | "listen-stream"; model: string; sound: Float32Array }
  | { cmd: "listen-restart"; model: string }
  | { cmd: "listen-time"; model: string; seconds: number };

export type ListenRequest =
  /** Get a model ready in the companion: downloaded there (kept for next time) and loaded. */
  | { type: "load"; model: string }
  /** Listen to a microphone (the default one without `device`). */
  | { type: "start"; device?: string }
  | { type: "stop" }
  /** The microphones there are (their names once listening was allowed). */
  | { type: "devices" }
  /** Sound to hear as if from the microphone: 16 kHz mono (tests, and trying a recording). */
  | { type: "hear"; sound: Float32Array }
  /** The companion's answer to what a worker asked (`companion`). */
  | { type: "companion-answer"; id: number; result?: Record<string, unknown>; error?: string }
  /** The speed test: the loaded model (of "both", this one) reads this many seconds of sound (`timed`). */
  | { type: "time"; seconds: number; model?: string };

export type ListenReply =
  /** The frame is up; "unsupported" in a browser without what it needs (an AudioWorklet). */
  | { type: "listen"; state: "ready" | "unsupported" }
  | { type: "progress"; loaded: number; total: number }
  /** The model ready (of "both", each of its two). */
  | { type: "loaded"; model: string }
  | { type: "listening"; device: string }
  | { type: "stopped" }
  | { type: "devices"; devices: { id: string; name: string }[] }
  /** How loud the microphone is, 0–1, about ten times a second. */
  | { type: "level"; level: number }
  /**
   * A piece's text: `final` once the speaker paused, else what was heard of it
   * so far (read again as it goes on). `at` is when the piece began, seconds
   * since listening began; `took` how long the model took, in seconds.
   * `settled`: of what was heard so far, the words two readings agreed on.
   */
  | {
      type: "heard";
      model: string;
      text: string;
      at: number;
      final: boolean;
      took: number;
      seconds: number;
      settled?: string;
      sure?: string;
    }
  /** Pieces came faster than this computer could read them; some were skipped. */
  | { type: "behind" }
  /** A model the companion runs: what to ask it (the operator window passes it on; its answer comes back as `companion-answer`). */
  | { type: "companion"; id: number; ask: CompanionAsk }
  /** The speed test's answer: seconds the model took to read `seconds` of sound. */
  | { type: "timed"; took: number; seconds: number }
  | { type: "failed"; message: string };

/** The frame to its worker. */
export type WorkerRequest =
  /** `base`: where the companion downloads it from, a website's own site (the desktop app's pages: none, the companion's own). */
  | { type: "load"; model: ListenModel; base?: string }
  | { type: "sound"; sound: Float32Array }
  | { type: "flush" }
  | { type: "companion-answer"; id: number; result?: Record<string, unknown>; error?: string }
  | { type: "time"; seconds: number };
