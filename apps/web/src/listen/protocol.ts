// What the operator window and the listening frame (listen.html, main.ts)
// say to each other with postMessage, and the frame to its worker (worker.ts).
import catalog from "../../listen.json";
import type { Word } from "./speech.ts";

/** A speech model of apps/web/listen.json. */
export interface ListenModel {
  id: string;
  /** omnilingual (CTC, read in pieces), whisper (30 s readings), transducer (streaming: transducer.ts). */
  family: "omnilingual" | "whisper" | "transducer";
  name: string;
  folder: string;
  languages: string;
  files: Record<string, { sha256: string; bytes: number }>;
  /** Whisper's files' kind: "quantized" (8-bit), "q4f16". */
  dtype?: string;
  /** A streaming transducer's shape (transducer.ts TransducerConfig, less its tokens). */
  stream?: Omit<import("./transducer.ts").TransducerConfig, "tokens">;
  /** Where it can run: browser (WebAssembly), native (the desktop app), gpu (WebGPU). */
  runs: ("browser" | "native" | "gpu")[];
  /** Measured on an Apple M4: seconds of work per second of speech (Omnilingual) or per reading (Whisper), and memory. */
  m4: Partial<Record<"browser" | "native" | "gpu", { perSecond?: number; perReading?: number | null; memoryGB: number }>>;
}
export const MODELS = catalog.models as unknown as ListenModel[];
export const DEFAULT_MODEL = "omni-300m";
export const modelBytes = (m: ListenModel) => Object.values(m.files).reduce((n, f) => n + f.bytes, 0);

/** How a model is run: WebAssembly in the frame, WebGPU in the frame, or natively by the desktop app. */
export type ListenDevice = "wasm" | "webgpu" | "native";

export type ListenRequest =
  /** Get a model ready: downloaded (kept for next time) and loaded. Whisper is told its language (en, tl). */
  | { type: "load"; model: string; device: ListenDevice; language?: string }
  /** Listen to a microphone (the default one without `device`). */
  | { type: "start"; device?: string }
  | { type: "stop" }
  /** The microphones there are (their names once listening was allowed). */
  | { type: "devices" }
  /** Sound to hear as if from the microphone: 16 kHz mono (tests, and trying a recording). */
  | { type: "hear"; sound: Float32Array }
  /** The desktop app's reading of a piece (`read` asked for it), for a model run natively. */
  | { type: "read-text"; id: number; text?: string; words?: Word[]; error?: string }
  /** The system check's speed test: the loaded model reads this many seconds of sound (`timed`). */
  | { type: "time"; seconds: number };

export type ListenReply =
  /** The frame is up; "unsupported" in a browser without what it needs (WebAssembly, AudioWorklet). */
  | { type: "listen"; state: "ready" | "unsupported"; gpu: boolean }
  | { type: "progress"; loaded: number; total: number }
  | { type: "loaded"; model: string; device: ListenDevice; threads: number }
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
  | { type: "heard"; text: string; at: number; final: boolean; took: number; seconds: number; settled?: string; sure?: string }
  /** Pieces came faster than this computer could read them; some were skipped. */
  | { type: "behind" }
  /** A model run natively: the desktop app is asked to read this piece (the operator window passes it on). */
  | { type: "read"; id: number; sound: Float32Array }
  /** The speed test's answer: seconds the model took to read `seconds` of sound. */
  | { type: "timed"; took: number; seconds: number }
  | { type: "failed"; message: string };

/** The frame to its worker. */
export type WorkerRequest =
  | { type: "load"; model: ListenModel; base: string; keep: boolean; threads: number; device: ListenDevice; language?: string }
  | { type: "sound"; sound: Float32Array }
  | { type: "flush" }
  | { type: "read-text"; id: number; text?: string; words?: Word[]; error?: string }
  | { type: "time"; seconds: number };
