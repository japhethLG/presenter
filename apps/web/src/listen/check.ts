// The system check for listening for verses (Settings, Listening): which
// speech models this computer can run, in Presenter Companion (natively; a
// page runs none), from what it is (memory, the companion and the models it
// runs) and how fast it read: the Omnilingual 300M times a few seconds of sound
// once in the companion, and each model's cost is scaled from what it costs on
// an Apple M4 (packages/listen/models.json `m4`). Speed seen while listening, when
// there is some, counts over the estimate.
import { type ListenModel, partsOf } from "@presenter/listen";

export interface Machine {
  /** Memory, in GB (the companion's word for it). */
  memoryGB?: number;
  cpus: number;
  /** Presenter Companion, running here: the models it runs (an older one, none), and whether it can at all (not on an Intel Mac). */
  companion?: { models: string[]; native: boolean };
  /** This computer's speed against an M4's, in the companion (1: as fast; 0.3: a third as fast). */
  speed?: number;
}

export type Status = "recommended" | "works" | "slow" | "memory" | "unavailable";
export interface Verdict {
  model: ListenModel;
  status: Status;
  /** Seconds of work per second of speech, estimated or seen. */
  cost?: number;
  why: string;
}

/** What the 300M took on the M4 in the companion: the yardstick for the speed test. */
export const YARDSTICK = 0.042;

/** Why listening can't happen here, if it can't: no companion, an old one, one that can't run models (an Intel Mac). */
export function companionLacks(
  companion: Machine["companion"],
  model?: ListenModel,
): string | undefined {
  if (!companion)
    return "Listening needs Presenter Companion running on this computer (Settings, Companion app).";
  if (!companion.native) return "Presenter Companion can't run speech models on this computer.";
  if (!companion.models.length) return "Update Presenter Companion to listen.";
  if (model && !partsOf(model).every((m) => companion.models.includes(m.id)))
    return "Update Presenter Companion to run this model.";
  return undefined;
}

export function judge(model: ListenModel, machine: Machine, measured?: number): Verdict {
  const v = (status: Status, why: string, cost?: number): Verdict => ({ model, status, why, cost });
  const lacks = companionLacks(machine.companion, model);
  if (lacks) return v("unavailable", lacks);
  const memory = model.m4.memoryGB;
  if (machine.memoryGB !== undefined && memory > machine.memoryGB * 0.6)
    return v(
      "memory",
      `Needs about ${memory.toFixed(1)} GB of memory; this computer has ${Math.round(machine.memoryGB)} GB.`,
    );
  const cost = measured ?? (machine.speed ? model.m4.perSecond / machine.speed : undefined);
  if (cost === undefined) return v("works", "Run the check to see how fast.");
  // Omnilingual: with early readings it reads about twice as much as it hears. A streaming model reads each second once:
  // it keeps up while it reads faster than it hears, with room to spare.
  const [fast, ok] = model.family === "transducer" ? [0.6, 0.85] : [0.35, 0.7];
  const said = `${cost.toFixed(2)} s per second of speech`;
  if (cost <= fast) return v("works", `Keeps up, a second or two after the words (${said}).`, cost);
  if (cost <= ok) return v("works", `Keeps up at the speaker's pauses (${said}).`, cost);
  return v("slow", `Too slow for this computer (${said}).`, cost);
}

/** Speed seen while listening: two models together, the two added up (they share the computer). */
const seen = (m: ListenModel, measured: (model: string) => number | undefined) => {
  const each = partsOf(m).map((x) => measured(x.id));
  return each.every((x) => x !== undefined) ? each.reduce((a, b) => a! + b!, 0) : undefined;
};

/** Each model's verdict, and the one recommended. */
export function verdicts(
  models: ListenModel[],
  machine: Machine,
  measured: (model: string) => number | undefined,
): Verdict[] {
  const out = models.map((m) => judge(m, machine, seen(m, measured)));
  // recommended: the largest that hears Cebuano and English, mixed, and keeps up within a second or two: the 1B with Nemotron, where it can
  const keepsUp = (x: Verdict) => x.status === "works" && x.cost !== undefined && x.cost <= 0.35;
  const best = out
    .filter((x) => x.model.family !== "transducer" && keepsUp(x))
    .sort((a, b) => b.model.m4.memoryGB - a.model.m4.memoryGB)[0];
  if (best) best.status = "recommended";
  return out;
}
