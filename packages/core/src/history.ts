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
  /** Every slide the item had then; which of them were on screen, in the order first shown; and the one on screen last. */
  slides: ShownSlide[];
  shown: number[];
  last?: number;
  /** A song's credits as they were. */
  song?: { title: string; author: string; copyright: string };
  /** A passage's Bible. */
  bible?: { name: string; abbrev: string };
  /** A picture's or video's file, by its hash. */
  file?: { path: string; hash: string };
}

/**
 * What an item shows, whatever schedule, library or history it was taken live
 * from: one entry lasts while the same thing stays live, through its slides.
 */
export function contentKey(item: ScheduleItem): string {
  switch (item.type) {
    case "song":
      return `song:${item.songId}`;
    case "scripture":
      return `scripture:${item.bibleId}:${item.passage}`;
    case "media":
      return `media:${item.path}`;
    case "presentation":
      return `presentation:${item.presentationId}`;
    case "embed":
      return `embed:${item.url}`;
    default: {
      const { id: _, themeId: __, ...rest } = item as ScheduleItem;
      return JSON.stringify(rest);
    }
  }
}

/** The labels of the slides an entry showed, in order ("Verse 1", "Chorus"); none for an item of one slide. */
export function shownLabels(entry: HistoryEntry): string[] {
  if (entry.slides.length < 2) return [];
  return entry.shown
    .map((i) => entry.slides[i]?.label || `Slide ${i + 1}`)
    .filter((l, i, all) => all.indexOf(l) === i);
}

/** The slide to show an entry at again: the one on screen when it left Live. */
export const lastShown = (entry: HistoryEntry) =>
  Math.min(entry.last ?? entry.shown.at(-1) ?? 0, Math.max(0, entry.slides.length - 1));

/** The words of slides, as the history keeps them (a presentation slide's text boxes, top to bottom). */
export const snapshotSlides = (slides: SlideContent[]): ShownSlide[] =>
  slides.map((s) => ({
    label: s.label,
    lines: s.custom ? s.custom.texts.flatMap((t) => t.lines) : s.lines,
    caption: s.caption,
  }));

/** Whether the item still shows what it showed then: its slides now, or null when its song, Bible or file is gone. */
export function historyStatus(
  entry: HistoryEntry,
  now: SlideContent[] | null,
): "same" | "changed" | "deleted" {
  if (!now || now.length === 0) return "deleted";
  const words = (slides: ShownSlide[]) => JSON.stringify(slides.map((s) => [s.label, s.lines]));
  return words(snapshotSlides(now)) === words(entry.slides) ? "same" : "changed";
}
