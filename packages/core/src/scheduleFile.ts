import type { Presentation, Schedule, ScheduleItem, Song, Theme } from "./model.ts";

// The app's own schedule file (`*.schedule.json`). It carries copies of the
// songs and themes its items use, so it opens on another computer whose
// library lacks them. Media files are referenced by path, not embedded.

export const SCHEDULE_FORMAT = "presenter-schedule";

export interface ScheduleFile {
  format: typeof SCHEDULE_FORMAT;
  version: 1;
  schedule: Schedule;
  songs: Song[];
  themes: Theme[];
  presentations: Presentation[];
}

export function packSchedule(
  schedule: Schedule,
  songs: Song[],
  themes: Theme[],
  presentations: Presentation[] = [],
): ScheduleFile {
  const songIds = new Set(schedule.items.flatMap((i) => (i.type === "song" ? [i.songId] : [])));
  const themeIds = new Set(schedule.items.flatMap((i) => (i.themeId ? [i.themeId] : [])));
  const presentationIds = new Set(
    schedule.items.flatMap((i) => (i.type === "presentation" ? [i.presentationId] : [])),
  );
  return {
    format: SCHEDULE_FORMAT,
    version: 1,
    schedule,
    songs: songs.filter((s) => songIds.has(s.id)),
    themes: themes.filter((t) => themeIds.has(t.id)),
    presentations: presentations.filter((p) => presentationIds.has(p.id)),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function validItem(i: unknown): i is ScheduleItem {
  if (!isObject(i) || typeof i.id !== "string" || typeof i.title !== "string") return false;
  switch (i.type) {
    case "song":
      return typeof i.songId === "string";
    case "scripture":
      return typeof i.bibleId === "string" && typeof i.passage === "string";
    case "media":
      return typeof i.path === "string";
    case "presentation":
      return typeof i.presentationId === "string";
    default:
      return false;
  }
}

/** Parses a schedule file's text; throws an Error saying what is wrong with it. */
export function unpackSchedule(text: string): ScheduleFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("not a schedule file (not JSON)");
  }
  if (!isObject(data) || data.format !== SCHEDULE_FORMAT) throw new Error("not a schedule file");
  if (data.version !== 1)
    throw new Error(`schedule file version ${String(data.version)} is newer than this app`);
  const s = data.schedule;
  if (!isObject(s) || typeof s.title !== "string" || !Array.isArray(s.items))
    throw new Error("schedule file has no schedule");
  const bad = s.items.findIndex((i) => !validItem(i));
  if (bad >= 0) throw new Error(`schedule item ${bad + 1} is damaged`);
  return {
    format: SCHEDULE_FORMAT,
    version: 1,
    schedule: { title: s.title, items: s.items as ScheduleItem[] },
    songs: Array.isArray(data.songs)
      ? (data.songs as Song[]).filter(
          (x) => isObject(x) && typeof x.id === "string" && Array.isArray(x.sections),
        )
      : [],
    themes: Array.isArray(data.themes)
      ? (data.themes as Theme[]).filter((x) => isObject(x) && typeof x.id === "string")
      : [],
    presentations: Array.isArray(data.presentations)
      ? (data.presentations as Presentation[]).filter(
          (x) => isObject(x) && typeof x.id === "string" && Array.isArray(x.slides),
        )
      : [],
  };
}
