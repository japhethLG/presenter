// The system check for listening for verses (Settings, Listening): which
// speech models this computer can run, and how, from what it is (memory, a
// graphics chip, the desktop app's native runtime) and how fast it read: the
// Omnilingual 300M times a few seconds of sound once in the page (and natively,
// in the desktop app), and the other models' costs are scaled from what they
// cost on an Apple M4 (apps/web/listen.json `m4`). Speed seen while listening,
// when there is some, counts over the estimate.
import { type ListenDevice, type ListenModel, modelBytes } from "./protocol.ts";

export interface Machine {
  /** Memory, in GB: the desktop app knows it; a browser says only "at least" (Chrome stops at 8). */
  memoryGB?: number;
  memoryAtLeastGB?: number;
  cpus: number;
  /** WebGPU there (the graphics chip, for Whisper large). */
  gpu: boolean;
  /** The desktop app can run models natively here. */
  native: boolean;
  /** This computer's speed against an M4's, by way of running (1: as fast; 0.3: a third as fast). */
  speed: Partial<Record<"wasm" | "native", number>>;
}

export type Status = "recommended" | "works" | "slow" | "memory" | "unavailable";
export interface Verdict {
  model: ListenModel;
  device: ListenDevice;
  status: Status;
  /** Seconds of work per second of speech (Omnilingual) or per reading (Whisper), estimated or seen. */
  cost?: number;
  why: string;
}

/** What 300M took on the M4, by way of running: the yardstick for the speed test. */
export const YARDSTICK = { wasm: 0.22, native: 0.04 } as const;
/** A page can't load a model file past this: ONNX's limit for one file, and WebAssembly's memory stops at 4 GB. */
const PAGE_LIMIT_BYTES = 2e9;

const kind = (device: ListenDevice) => (device === "native" ? "native" : device === "webgpu" ? "gpu" : "browser");

export function judge(model: ListenModel, device: ListenDevice, machine: Machine, measured?: number): Verdict {
  const v = (status: Status, why: string, cost?: number): Verdict => ({ model, device, status, why, cost });
  if (device === "native" && (!machine.native || !model.runs.includes("native"))) return v("unavailable", machine.native ? "Not run natively." : "Only in the desktop app (and not on Intel Macs).");
  if (device === "webgpu" && !machine.gpu) return v("unavailable", "This computer's browser has no WebGPU.");
  if (device === "wasm" && !model.runs.includes("browser")) return v("unavailable", "Doesn't run in a page.");
  // only where it was seen to run there (Omnilingual's int8 isn't)
  if (device === "webgpu" && !model.runs.includes("gpu")) return v("unavailable", "Not on the graphics chip.");

  const m4 = model.m4[kind(device)] ?? model.m4.browser;
  const memory = m4?.memoryGB ?? 1;
  if (device !== "native" && modelBytes(model) > PAGE_LIMIT_BYTES) return v("unavailable", "Too big for a page: the desktop app runs it natively.");
  const total = machine.memoryGB ?? machine.memoryAtLeastGB;
  if (total !== undefined && memory > total * 0.6 && !(machine.memoryGB === undefined && total >= 8))
    return v("memory", `Needs about ${memory.toFixed(1)} GB of memory; this computer has ${machine.memoryGB ? `${Math.round(total)} GB` : `at least ${total} GB`}.`);

  const whisper = model.family === "whisper";
  const base = whisper ? m4?.perReading : m4?.perSecond;
  const factor = device === "native" ? machine.speed.native : device === "wasm" ? machine.speed.wasm : undefined;
  const cost = measured ?? (base != null && factor ? base / factor : undefined);
  if (cost === undefined) return v("works", device === "webgpu" ? "On the graphics chip: its speed shows once it has listened." : "Run the check to see how fast.");
  // Omnilingual: per second of speech; with early readings it reads about twice as much. Whisper: per reading, and a piece comes every few seconds.
  // A streaming model reads each second once: it keeps up while it reads faster than it hears, with room to spare.
  const [fast, ok] = whisper ? [0.9, 3] : model.family === "transducer" ? [0.6, 0.85] : [0.35, 0.7];
  const said = whisper ? `${cost.toFixed(1)} s a reading` : `${cost.toFixed(2)} s per second of speech`;
  if (cost <= fast) return v("works", `Keeps up, a second or two after the words (${said}).`, cost);
  if (cost <= ok) return v("works", `Keeps up at the speaker's pauses (${said}).`, cost);
  return v("slow", `Too slow for this computer (${said}).`, cost);
}

/** Each model, run the best way this computer can. */
export function verdicts(models: ListenModel[], machine: Machine, measured: (model: string, device: ListenDevice) => number | undefined): Verdict[] {
  const order: Status[] = ["recommended", "works", "slow", "memory", "unavailable"];
  const out = models.map((m) => {
    const ways = (["native", "webgpu", "wasm"] as ListenDevice[]).map((d) => judge(m, d, machine, measured(m.id, d)));
    // the way that works, the fastest of those
    return ways.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (a.cost ?? 9) - (b.cost ?? 9))[0]!;
  });
  // recommended: the largest Omnilingual (Cebuano and English, mixed) that keeps up within a second or two
  const keepsUp = (x: Verdict) => x.status === "works" && x.cost !== undefined && x.cost <= 0.35;
  const best = out.filter((x) => x.model.family === "omnilingual" && keepsUp(x)).sort((a, b) => (b.model.m4.native?.memoryGB ?? 0) - (a.model.m4.native?.memoryGB ?? 0))[0];
  if (best) best.status = "recommended";
  return out;
}
