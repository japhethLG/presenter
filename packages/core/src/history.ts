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
  /** A song's credits, for the usage report. */
  song?: { title: string; author: string; copyright: string; ccli: string };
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

export interface SongUsage {
  title: string;
  author: string;
  copyright: string;
  ccli: string;
  /** How many times it went live in the period, and the last time. */
  times: number;
  last: number;
}

/** The songs shown between two times, for CCLI reporting: one row per song (by CCLI number, else title), most used first. */
export function songUsage(entries: HistoryEntry[], from: number, to: number): SongUsage[] {
  const rows = new Map<string, SongUsage>();
  for (const e of entries) {
    if (!e.song || e.at < from || e.at > to) continue;
    const key = e.song.ccli.trim() || e.song.title.trim().toLowerCase();
    const row = rows.get(key);
    if (row) {
      row.times++;
      row.last = Math.max(row.last, e.at);
    } else rows.set(key, { ...e.song, times: 1, last: e.at });
  }
  return [...rows.values()].sort((a, b) => b.times - a.times || a.title.localeCompare(b.title));
}

/** The report as CSV, quoted where it needs to be. */
export function usageCsv(rows: SongUsage[]): string {
  const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  return [
    ["Title", "Author", "Copyright", "CCLI song number", "Times shown", "Last shown"],
    ...rows.map((r) => [r.title, r.author, r.copyright, r.ccli, r.times, day(r.last)]),
  ].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}
