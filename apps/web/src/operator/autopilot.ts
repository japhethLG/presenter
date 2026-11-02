// Autopilot for listening for verses (Settings, Listening): a verse heard goes
// to Preview or the output by itself, the operator still able to stop it. Only
// a verse said (a reference, or "verse 17" of the passage being read), and a
// verse quoted when asked; never a whole chapter. It waits a moment first, so
// a fuller reference said straight after replaces a hasty one ("Proverbs
// twenty… twenty-eight, verse fourteen"), keeps each verse on the output a
// while before the next, and leaves a song or presentation on the output alone
// unless told otherwise.
import type { Suggestion } from "@ewport/core";

export interface Autopilot {
  on: boolean;
  /** Where a verse heard goes. */
  to: "preview" | "live";
  /** Verses quoted (their words heard) count too, not only references said. */
  quotes: boolean;
  /** Seconds to wait before showing one: a verse heard meanwhile takes its place. */
  wait: number;
  /** Seconds a verse stays on the output before autopilot shows the next. */
  hold: number;
  /** It may replace a song, presentation or anything else on the output; else only a verse, or nothing. */
  interrupt: boolean;
}

// the wait: half a second (two sermons, docs/roadmap.md 9: 2 s put one or two verses in ten up after the speaker was done with them, and a reference corrected as it's said now replaces the one before at once)
export const AUTOPILOT: Autopilot = { on: false, to: "live", quotes: false, wait: 0.5, hold: 10, interrupt: false };
export const autopilotOf = (saved?: Partial<Autopilot>): Autopilot => ({ ...AUTOPILOT, ...saved });

/** Whether autopilot shows a suggestion of this kind. */
export const worthShowing = (s: Pick<Suggestion, "kind">, o: Autopilot) => s.kind === "reference" || s.kind === "verse" || (s.kind === "quote" && o.quotes);

/** What the place it goes to shows: nothing, a verse (its passage), or something else; and since when (ms). */
export interface Screen {
  kind: "nothing" | "verse" | "other";
  passage?: string;
  since: number;
  /** Autopilot put it there. */
  ours?: boolean;
}

/** Seconds after autopilot showed a verse in which another one heard takes its place at once: the reference was corrected as it was said. */
export const CORRECTION = 8;

export type Decision = { do: "show" } | { do: "wait"; until: number } | { do: "drop"; why: string };

/** A verse (`passage`) waiting to be shown from `due` (ms), at `now`, with `screen` showing what it does. */
export function decide(passage: string, due: number, now: number, screen: Screen, o: Autopilot): Decision {
  if (screen.kind === "verse" && screen.passage === passage) return { do: "drop", why: "it is already shown" };
  // Preview isn't seen by the church: no hold, nothing to interrupt
  const output = o.to === "live";
  if (output && screen.kind === "other" && !o.interrupt) return { do: "drop", why: "something else is on the output" };
  const corrected = screen.ours && screen.kind === "verse" && now - screen.since < CORRECTION * 1000;
  const until = Math.max(due, output && screen.kind !== "nothing" && !corrected ? screen.since + o.hold * 1000 : 0);
  return now >= until ? { do: "show" } : { do: "wait", until };
}
