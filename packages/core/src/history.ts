import type { ScheduleItem, SlideContent } from "./model.ts";

// What went live, and what it showed at the time. An entry keeps its own copy
// of the words, so a song edited or deleted later doesn't change the past:
// the history says "changed since" or "deleted", and still shows the words.

/** A slide as the history keeps it: its label, the words on it, and its credit line. */
export interface ShownSlide {
  label: string;
  lines: string[];
  caption: string;
}

export interface HistoryEntry {
  id: string;
  /** When it went live, and when it left Live (absent if the window closed first), in ms since 1970. */
  at: number;
  until?: number;
  scheduleId: string;
  scheduleTitle: string;
  /** The item as it was in the schedule, to find its song, Bible or file again. */
  item: ScheduleItem;
  /** Every slide the item had then, and which of them were on screen. */
  slides: ShownSlide[];
  shown: number[];
  /** A song's credits as they were. */
  song?: { title: string; author: string; copyright: string };
  /** A passage's Bible. */
  bible?: { name: string; abbrev: string };
  /** A picture's or video's file, by its hash. */
  file?: { path: string; hash: string };
}

/** The words of slides, as the history keeps them (a presentation slide's text boxes, top to bottom). */
export const snapshotSlides = (slides: SlideContent[]): ShownSlide[] =>
  slides.map((s) => ({ label: s.label, lines: s.custom ? s.custom.texts.flatMap((t) => t.lines) : s.lines, caption: s.caption }));

/** Whether the item still shows what it showed then: its slides now, or null when its song, Bible or file is gone. */
export function historyStatus(entry: HistoryEntry, now: SlideContent[] | null): "same" | "changed" | "deleted" {
  if (!now || now.length === 0) return "deleted";
  const words = (slides: ShownSlide[]) => JSON.stringify(slides.map((s) => [s.label, s.lines]));
  return words(snapshotSlides(now)) === words(entry.slides) ? "same" : "changed";
}
