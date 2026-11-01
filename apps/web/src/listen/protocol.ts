// What the operator window and the listening frame (listen.html, main.ts)
// say to each other with postMessage, and the frame to its worker (worker.ts).

export type ListenRequest =
  /** Get the model ready: downloaded (kept for next time) and loaded. */
  | { type: "load" }
  /** Listen to a microphone (the default one without `device`). */
  | { type: "start"; device?: string }
  | { type: "stop" }
  /** The microphones there are (their names once listening was allowed). */
  | { type: "devices" }
  /** Sound to hear as if from the microphone: 16 kHz mono (tests, and trying a recording). */
  | { type: "hear"; sound: Float32Array };

export type ListenReply =
  /** The frame is up; "unsupported" in a browser without what it needs (WebAssembly, AudioWorklet). */
  | { type: "listen"; state: "ready" | "unsupported" }
  | { type: "progress"; loaded: number; total: number }
  | { type: "loaded"; threads: number }
  | { type: "listening"; device: string }
  | { type: "stopped" }
  | { type: "devices"; devices: { id: string; name: string }[] }
  /** How loud the microphone is, 0–1, about ten times a second. */
  | { type: "level"; level: number }
  /**
   * A piece's text: `final` once the speaker paused, else what was heard of it
   * so far (read again as it goes on). `at` is when the piece began, seconds
   * since listening began; `took` how long the model took, in seconds.
   */
  | { type: "heard"; text: string; at: number; final: boolean; took: number }
  /** Pieces came faster than this computer could read them; some were skipped. */
  | { type: "behind" }
  | { type: "failed"; message: string };

/** The frame to its worker: the model's files, and sound. */
export type WorkerRequest =
  | { type: "load"; model: string; tokens: string; keep: boolean; threads: number }
  | { type: "sound"; sound: Float32Array }
  | { type: "flush" };
