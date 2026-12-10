// History: what went live, with what it showed then (core/history.ts): the schedule panel's
// History, and the entries written as things go live.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  contentKey,
  snapshotSlides,
  type EwBible,
  type HistoryEntry,
  type LiveTab,
  type ScheduleItem,
  type SlideContent,
  type Song,
} from "@presenter/core";
import { get, getAll, putAll, removeAll, type SavedSchedule } from "../../shared/data/store.ts";
import type { LiveTabs } from "./useLiveTabs.ts";

/**
 * The History entry a tab of Live has open. `deleted`: the operator deleted it while it was live;
 * writes still on their way check it as they run.
 */
type Showing = { key: string; entry: HistoryEntry; written: Promise<void>; deleted?: boolean };

export function useHistory({ preview, setPreview }: Pick<LiveTabs, "preview" | "setPreview">) {
  // what went live, newest first (the schedule panel's History)
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const loadHistory = useCallback(
    () => void getAll("history").then((all) => setHistory(all.sort((a, b) => b.at - a.at))),
    [],
  );
  useEffect(loadHistory, [loadHistory]);
  // the entry each of Live's tabs has open (useHistoryRecording); the windows another presents
  // for are told them
  const showings = useRef<Partial<Record<LiveTab, Showing>>>({});
  /** Deletes history entries (one, or all of them): on every computer, as they sync. */
  async function deleteHistory(ids: string[]) {
    // the entry of what is live now isn't written back when it leaves Live
    for (const s of Object.values(showings.current)) if (ids.includes(s.entry.id)) s.deleted = true;
    await removeAll("history", ids);
    setHistory((all) => all.filter((e) => !ids.includes(e.id)));
    if (preview && ids.some((id) => preview.item.id === `history:${id}`)) setPreview(null);
  }
  /** A history entry as an item to preview or take live (the history marks its id). */
  const historyItem = (e: HistoryEntry): ScheduleItem => ({ ...e.item, id: `history:${e.id}` });
  return { history, loadHistory, showings, deleteHistory, historyItem };
}

export type History = ReturnType<typeof useHistory>;

/**
 * One entry while the same thing stays in its tab of Live (core/history.ts contentKey), through all its
 * slides, and through other tabs going on the output meanwhile (a verse in the middle of the sermon): written
 * when it goes live, when a slide is shown for the first time, and when it leaves its tab. Taken live again
 * after something else in its tab, it is a new entry.
 */
export function useHistoryRecording({
  passive,
  tabs,
  live,
  liveSlides,
  schedule,
  songOf,
  bibles,
  showings,
  loadHistory,
}: Pick<LiveTabs, "tabs" | "live"> &
  Pick<History, "showings" | "loadHistory"> & {
    passive: boolean;
    liveSlides: SlideContent[];
    schedule: SavedSchedule;
    songOf: (item: ScheduleItem | undefined) => Song | undefined;
    bibles: Map<string, EwBible>;
  }) {
  useEffect(() => {
    // only the presenting window writes it: the others are shown what it shows
    if (passive) return;
    // the entry as it is when the write runs (after the writes before it), with `patch`
    const write = (s: Showing, patch: Partial<HistoryEntry> = {}) =>
      (s.written = s.written.then(async () => {
        if (s.deleted) return;
        await putAll("history", [{ ...s.entry, ...patch }]);
        loadHistory();
      }));
    // a tab that now shows something else, or nothing: its entry ends
    for (const [tab, s] of Object.entries(showings.current) as [LiveTab, Showing][]) {
      const x = tabs.shown[tab];
      if (!x || contentKey(x.item) !== s.key) {
        write(s, { until: Date.now() });
        delete showings.current[tab];
      }
    }
    // nothing on screen (a missing song, a type from a newer version): nothing to record
    const key = live && liveSlides.length ? contentKey(live.item) : null;
    const tab = tabs.active;
    if (!live || !key || !tab) return;
    if (!showings.current[tab]) {
      const item = live.item;
      const entry: HistoryEntry = {
        id: crypto.randomUUID(),
        at: Date.now(),
        scheduleId: schedule.id,
        scheduleTitle: schedule.title,
        item,
        slides: snapshotSlides(liveSlides),
        shown: [live.index],
        last: live.index,
      };
      const song = songOf(item);
      if (song) entry.song = { title: song.title, author: song.author, copyright: song.copyright };
      const bible = item.type === "scripture" ? bibles.get(item.bibleId) : undefined;
      if (bible) entry.bible = { name: bible.name, abbrev: bible.abbrev };
      const s: Showing = { key, entry, written: Promise.resolve() };
      s.written = (async () => {
        const m = item.type === "media" ? await get("media", item.path) : undefined;
        if (m) s.entry = { ...s.entry, file: { path: m.path, hash: m.hash } };
      })();
      showings.current[tab] = s;
      write(s);
      return;
    }
    // the same thing, another of its slides: the same entry
    const s = showings.current[tab]!;
    const first = !s.entry.shown.includes(live.index);
    s.entry = {
      ...s.entry,
      shown: first ? [...s.entry.shown, live.index] : s.entry.shown,
      last: live.index,
    };
    if (first) write(s);
  }, [tabs]); // eslint-disable-line react-hooks/exhaustive-deps
}
