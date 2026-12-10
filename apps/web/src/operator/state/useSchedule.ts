// The schedule open here and the saved ones: their items, opening, saving and sharing them as
// files.
import { useState } from "react";
import {
  defaultTheme,
  mapLive,
  packSchedule,
  readEwScheduleFile,
  unpackSchedule,
  type NewScheduleItem,
  type Schedule,
  type ScheduleItem,
} from "@presenter/core";
import { sqlJs } from "../../shared/platform/platform.ts";
import {
  device,
  doc,
  docs,
  putAll,
  putDoc,
  saveDevice,
  type SavedSchedule,
} from "../../shared/data/store.ts";
import { storeMedia } from "./libraryFiles.ts";
import { dragged } from "./drag.ts";
import type { Library } from "./useLibrary.ts";
import type { LiveTabs } from "./useLiveTabs.ts";
import type { SetStatus } from "./useStatus.ts";

/** The schedule this device has open: the last one it had, else the latest, else a new one. */
function currentSchedule(): SavedSchedule {
  const open = device().scheduleId;
  const kept = open ? doc("schedules", open) : undefined;
  if (kept) return kept;
  const latest = docs("schedules").sort((a, b) => b.updated - a.updated)[0];
  return latest ?? blankSchedule();
}
const blankSchedule = (): SavedSchedule => ({
  id: crypto.randomUUID(),
  title: "Untitled schedule",
  items: [],
  updated: Date.now(),
});
/** An empty schedule nobody named isn't worth keeping in the list. */
const unused = (s: SavedSchedule) => s.items.length === 0 && s.title === "Untitled schedule";

export function useSchedule({
  songs,
  themes,
  presentations,
  setSongs,
  setThemes,
  setPresentations,
  reload,
  preview,
  setPreview,
  setTabs,
  setStatus,
}: Pick<
  Library,
  "songs" | "themes" | "presentations" | "setSongs" | "setThemes" | "setPresentations" | "reload"
> &
  Pick<LiveTabs, "preview" | "setPreview" | "setTabs"> & { setStatus: SetStatus }) {
  const [schedule, setSchedule] = useState<SavedSchedule>(currentSchedule);
  const [schedules, setSchedules] = useState<SavedSchedule[]>(() => docs("schedules"));
  const [, setDropTarget] = useState<string | null>(null);

  /** Saves the open schedule (every change is saved, on this device and then the server). */
  const saveSchedule = (next: Schedule) => {
    const saved = { ...schedule, ...next, updated: Date.now() };
    setSchedule(saved);
    putDoc("schedules", saved.id, saved);
    setSchedules(docs("schedules"));
    if (device().scheduleId !== saved.id) saveDevice({ ...device(), scheduleId: saved.id });
  };
  const addToSchedule = (item: NewScheduleItem) => addAllToSchedule([item]);
  /** Adds items at the end, in one change (one at a time, each would start from the same schedule). */
  const addAllToSchedule = (list: NewScheduleItem[]) => {
    const full = list.map((item) => ({ ...item, id: crypto.randomUUID() }) as ScheduleItem);
    if (!full.length) return;
    saveSchedule({ ...schedule, items: [...schedule.items, ...full] });
    setPreview({ item: full.at(-1)!, index: 0 });
  };
  const moveItem = (id: string, by: number) => {
    const items = [...schedule.items];
    const i = items.findIndex((x) => x.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j]!, items[i]!];
    saveSchedule({ ...schedule, items });
  };
  const removeItem = (id: string) =>
    saveSchedule({ ...schedule, items: schedule.items.filter((x) => x.id !== id) });
  /** A schedule item's note ("Skip verse 3"), for whoever runs the service; empty removes it. */
  const setNote = (id: string, note: string) => {
    const items = schedule.items.map((x) =>
      x.id === id ? { ...x, note: note.trim() || undefined } : x,
    );
    saveSchedule({ ...schedule, items });
    if (preview?.item.id === id) setPreview({ ...preview, item: items.find((x) => x.id === id)! });
  };

  /** A drop on the schedule: before item `beforeId`, or at the end when it is undefined. */
  const dropOnSchedule = (e: React.DragEvent, beforeId?: string) => {
    const what = dragged(e);
    if (!what) return;
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    if (what.kind === "theme") {
      if (!beforeId) return;
      const theme =
        themes.find((t) => t.id === what.id) ??
        [defaultTheme("song"), defaultTheme("scripture")].find((t) => t.id === what.id);
      return applyTheme(beforeId, theme?.id);
    }
    const moving =
      what.kind === "schedule"
        ? schedule.items.find((x) => x.id === what.id)
        : ({ ...what.item, id: crypto.randomUUID() } as ScheduleItem);
    if (!moving || moving.id === beforeId) return;
    const rest = schedule.items.filter((x) => x.id !== moving.id);
    const at = beforeId ? rest.findIndex((x) => x.id === beforeId) : rest.length;
    saveSchedule({ ...schedule, items: [...rest.slice(0, at), moving, ...rest.slice(at)] });
    if (what.kind === "new") setPreview({ item: moving, index: 0 });
  };

  /** Gives one schedule item its own theme. */
  const applyTheme = (itemId: string, themeId: string | undefined) => {
    const items = schedule.items.map((x) => (x.id === itemId ? { ...x, themeId } : x));
    saveSchedule({ ...schedule, items });
    const item = items.find((x) => x.id === itemId)!;
    if (preview?.item.id === itemId) setPreview({ ...preview, item });
    setTabs((t) => mapLive(t, (x) => (x.item.id === itemId ? { ...x, item } : x)));
  };

  // ---- saved schedules

  /** Makes a schedule the open one (and saves it). */
  function openSaved(next: SavedSchedule) {
    if (next.id !== schedule.id && unused(schedule) && doc("schedules", schedule.id))
      putDoc("schedules", schedule.id, null);
    const saved = { ...next, updated: next.updated || Date.now() };
    if (!doc("schedules", saved.id)) putDoc("schedules", saved.id, saved);
    saveDevice({ ...device(), scheduleId: saved.id });
    setSchedule(saved);
    setSchedules(docs("schedules"));
    setPreview(null);
  }

  /** Opens a saved schedule by id. */
  const openScheduleById = (id: string) => {
    const s = doc("schedules", id);
    if (s) openSaved(s);
  };

  /** A planned service (DocumentSlides.tsx): as a new schedule, or added to the open one. */
  function applyPlan(title: string, items: NewScheduleItem[], asNew: boolean) {
    const full = items.map((item) => ({ ...item, id: crypto.randomUUID() }) as ScheduleItem);
    if (asNew) openSaved({ ...blankSchedule(), title, items: full });
    else saveSchedule({ ...schedule, items: [...schedule.items, ...full] });
    setStatus(
      `${asNew ? `Made the schedule "${title}"` : "Added the plan to the schedule"}: ${full.length} ${full.length === 1 ? "item" : "items"}`,
    );
  }

  function newSchedule() {
    if (unused(schedule)) return;
    openSaved(blankSchedule());
  }

  function duplicateSchedule(id: string) {
    const s = doc("schedules", id);
    if (!s) return;
    // its items get ids of their own, so the copies never share a live or preview state
    openSaved({
      ...s,
      id: crypto.randomUUID(),
      title: `${s.title} (copy)`,
      items: s.items.map((x) => ({ ...x, id: crypto.randomUUID() })),
      updated: Date.now(),
    });
    setStatus(`Made a copy of "${s.title}"`);
  }

  function deleteSchedule(id: string) {
    const s = doc("schedules", id);
    if (!s) return;
    putDoc("schedules", id, null);
    const rest = docs("schedules");
    setSchedules(rest);
    if (id === schedule.id) {
      const latest = rest.sort((a, b) => b.updated - a.updated)[0];
      openSaved(latest ?? blankSchedule());
    }
    setStatus(`Deleted the schedule "${s.title}"`);
  }

  // ---- schedule files (*.schedule.json, with copies of the songs and themes they use)

  function downloadSchedule() {
    const file = packSchedule(schedule, songs, themes, presentations);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }),
    );
    a.download = `${schedule.title.replace(/[\\/:*?"<>|]+/g, "-").trim() || "schedule"}.schedule.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setStatus(`Saved "${schedule.title}" (${file.songs.length} songs inside)`);
  }

  async function openSchedule(file: File) {
    if (!/\.json$/i.test(file.name)) return openEwSchedule(file);
    let opened: ReturnType<typeof unpackSchedule>;
    try {
      opened = unpackSchedule(await file.text());
    } catch (e) {
      return setStatus(`${file.name}: ${(e as Error).message}`, "error");
    }
    // the library's own copies win; the file's fill in what this library lacks
    const newSongs = opened.songs.filter((s) => !songs.some((x) => x.id === s.id));
    const newThemes = opened.themes.filter((t) => !themes.some((x) => x.id === t.id));
    const newPresentations = opened.presentations.filter(
      (p) => !presentations.some((x) => x.id === p.id),
    );
    await putAll("songs", newSongs);
    await putAll("themes", newThemes);
    await putAll("presentations", newPresentations);
    setPresentations((list) => [...list, ...newPresentations]);
    setSongs((list) => [...list, ...newSongs].sort((a, b) => a.title.localeCompare(b.title)));
    setThemes((list) => [...list, ...newThemes]);
    openSaved({ ...blankSchedule(), ...opened.schedule });
    setStatus(
      `Opened "${opened.schedule.title}": ${opened.schedule.items.length} items${newSongs.length ? `, ${newSongs.length} songs added to the library` : ""}`,
    );
  }

  /** A schedule saved by EasyWorship (docs/formats.md, "Schedules"; not yet tried on a real one). */
  async function openEwSchedule(file: File) {
    let ew: ReturnType<typeof readEwScheduleFile>;
    try {
      ew = readEwScheduleFile(new Uint8Array(await file.arrayBuffer()), await sqlJs());
    } catch (e) {
      return setStatus(`${file.name}: ${(e as Error).message}`, "error");
    }
    // its songs join the library unless the library has them already
    await putAll(
      "songs",
      ew.songs.filter((x) => !songs.some((s) => s.id === x.id)),
    );
    await putAll("presentations", ew.presentations);
    await putAll("media", await storeMedia(ew.media));
    const items = ew.items.map((item) => ({ ...item, id: crypto.randomUUID() }) as ScheduleItem);
    openSaved({ ...blankSchedule(), title: file.name.replace(/\.[^.]+$/, ""), items });
    setPreview(null);
    await reload();
    setStatus(
      `Opened EasyWorship schedule "${file.name}": ${items.length} items, ${ew.songs.length} songs`,
    );
  }

  return {
    schedule,
    setSchedule,
    schedules,
    setSchedules,
    saveSchedule,
    addToSchedule,
    addAllToSchedule,
    moveItem,
    removeItem,
    setNote,
    dropOnSchedule,
    applyTheme,
    openScheduleById,
    applyPlan,
    newSchedule,
    duplicateSchedule,
    deleteSchedule,
    downloadSchedule,
    openSchedule,
  };
}

export type ScheduleState = ReturnType<typeof useSchedule>;
