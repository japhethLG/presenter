// Everything the operator window knows and does: the library, the schedule,
// what is in Preview and Live, the output and its windows, alerts and the
// phone remote. The components only lay it out.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gunzipSync, gzipSync } from "fflate";
import {
  DEFAULT_TRANSITION, defaultTheme, mediaSlide, openBible, presentationSlides, readEwScheduleFile, readPptx, readZefania, packSchedule, unpackSchedule, parsePassage, passageVerses, readEwb, readEwFiles, readEwPackage, scriptureSlides, songSlides,
  type EwBible, type EwImport, type Presentation, type NewScheduleItem, type Schedule, type ScheduleItem, type SlideContent, type Song, type Theme,
} from "@ewport/core";
import { desktop, outputBus, sqlJs, type BusMessage, type LiveState, type OutputMode, type RemoteCommand, type RemoteStatus } from "../platform.ts";
import { device, doc, docs, getAll, putAll, putDoc, putFile, remove, saveDevice, saveSettings as storeSettings, settings as loadSettings, upgraded, type Collection, type SavedSchedule, type Settings, type StoredMedia } from "../store.ts";
import { getFile, onRemoteChange, startSync } from "../sync.ts";
import { canPlace, getScreens, placementOf, severalScreens } from "../screens.ts";
import { newSong } from "./SongEditor.tsx";
import { dragged } from "./drag.ts";
import type { Tone } from "./ui.tsx";

const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp",
  mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg",
};
const mimeOf = (path: string) => MIME[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";

/** The schedule this device has open: the last one it had, else the latest, else a new one. */
function currentSchedule(): SavedSchedule {
  const open = device().scheduleId;
  const kept = open ? doc("schedules", open) : undefined;
  if (kept) return kept;
  const latest = docs("schedules").sort((a, b) => b.updated - a.updated)[0];
  return latest ?? blankSchedule();
}
const blankSchedule = (): SavedSchedule => ({ id: crypto.randomUUID(), title: "Untitled schedule", items: [], updated: Date.now() });
/** An empty schedule nobody named isn't worth keeping in the list. */
const unused = (s: SavedSchedule) => s.items.length === 0 && s.title === "Untitled schedule";

/** Stores media files here and returns their records. */
async function storeMedia(files: { path: string; bytes: Uint8Array }[]): Promise<StoredMedia[]> {
  const out: StoredMedia[] = [];
  for (const m of files) {
    const type = mimeOf(m.path);
    out.push({ path: m.path, hash: await putFile(m.bytes, type), type, size: m.bytes.length });
  }
  return out;
}

export interface Shown {
  item: ScheduleItem;
  index: number;
}

export function useOperator() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [media, setMedia] = useState<string[]>([]);
  const [bibles, setBibles] = useState(new Map<string, EwBible>());
  const [schedule, setSchedule] = useState<SavedSchedule>(currentSchedule);
  const [schedules, setSchedules] = useState<SavedSchedule[]>(() => docs("schedules"));
  const [collections, setCollections] = useState<Collection[]>(() => docs("collections"));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [toast, setToast] = useState<{ text: string; tone: Tone }>({ text: "", tone: "info" });
  const setStatus = (text: string, tone: Tone = "info") => setToast({ text, tone });

  const [preview, setPreview] = useState<Shown | null>(null);
  const [live, setLive] = useState<Shown | null>(null);
  const [mode, setMode] = useState<OutputMode>("normal");
  const [editing, setEditing] = useState<{ song: Song; isNew: boolean } | null>(null);
  const [editingTheme, setEditingTheme] = useState<{ theme: Theme; isNew: boolean } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // alerts on the output, and a message for the stage display
  const [alerts, setAlerts] = useState<{ message?: string; nursery?: string }>({});
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [drafts, setDrafts] = useState({ message: "", nursery: "", stage: "", timer: "" });
  const [stageMessage, setStageMessage] = useState("");
  const [timerEndsAt, setTimerEndsAt] = useState<number | undefined>();
  // the phone remote (desktop app only)
  const [remote, setRemote] = useState<RemoteStatus>({ on: false });
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // ---- loading and importing

  const reload = useCallback(async () => {
    await upgraded;
    const SQL = await sqlJs();
    const [s, t, b, m, p] = await Promise.all([getAll("songs"), getAll("themes"), getAll("bibles"), getAll("media"), getAll("presentations")]);
    setSongs(s.sort((a, b) => a.title.localeCompare(b.title)));
    setThemes(t);
    setPresentations(p.sort((a, b) => a.title.localeCompare(b.title)));
    setMedia(m.map((x) => x.path).filter((p) => /^(Images|Videos)\//.test(p)).sort());
    // a Bible synced from another device is fetched the first time (a few MB)
    const opened = await Promise.all(b.map(async (x) => {
      const file = await getFile(x.hash);
      if (!file) return null;
      const bytes = new Uint8Array(await file.arrayBuffer());
      // one Bible this version can't read (a newer format, a damaged file) leaves the others working
      try {
        if (x.format && x.format !== "ewb" && x.format !== "json") throw new Error(`a newer format (${x.format}): update Presenter`);
        return [x.id, x.format === "json" ? openBible(JSON.parse(new TextDecoder().decode(gunzipSync(bytes)))) : readEwb(new SQL.Database(bytes))] as const;
      } catch (e) {
        setStatus(`${x.name}: can't open it (${(e as Error).message})`, "error");
        return null;
      }
    }));
    setBibles(new Map(opened.filter((x) => x !== null)));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // ---- the sync: changes from other devices

  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;
  useEffect(() => {
    startSync();
    return onRemoteChange((stores) => {
      if (["songs", "themes", "presentations", "bibles", "media"].some((s) => stores.has(s as never))) void reload();
      if (stores.has("settings")) setSettings(loadSettings());
      if (stores.has("collections")) setCollections(docs("collections"));
      if (stores.has("schedules")) {
        setSchedules(docs("schedules"));
        // the open schedule, changed on another device (or deleted there: kept here until it is closed)
        const fresh = doc("schedules", scheduleRef.current.id);
        if (fresh && fresh.updated !== scheduleRef.current.updated) setSchedule(fresh);
      }
    });
  }, [reload]);

  async function importFiles(files: FileList) {
    const SQL = await sqlJs();
    const done: string[] = [];
    for (const file of Array.from(files)) {
      setStatus(`Importing ${file.name}…`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.ewpck$/i.test(file.name)) {
        done.push(await store(file.name, readEwPackage(bytes, SQL)));
      } else if (/\.ewb$/i.test(file.name)) {
        const bible = readEwb(new SQL.Database(bytes));
        await putAll("bibles", [{ id: bible.abbrev, name: bible.name, abbrev: bible.abbrev, hash: await putFile(bytes, "application/octet-stream") }]);
        done.push(`${file.name}: ${bible.name}`);
      } else if (/\.xml$/i.test(file.name)) {
        // an open Bible (Zefania XML), kept in the app's own format
        try {
          const bible = readZefania(new TextDecoder().decode(bytes));
          const packed = gzipSync(new TextEncoder().encode(JSON.stringify(bible)), { level: 9 });
          await putAll("bibles", [{ id: bible.abbrev, name: bible.name, abbrev: bible.abbrev, hash: await putFile(packed, "application/gzip"), format: "json" }]);
          done.push(`${file.name}: ${bible.name}`);
        } catch (e) {
          done.push(`${file.name}: ${(e as Error).message}`);
        }
      } else if (/\.pptx$/i.test(file.name)) {
        try {
          // the same file imported again replaces its earlier copy
          const { presentation, media, skipped } = readPptx(bytes, `pptx:${file.name}`, file.name.replace(/\.pptx$/i, ""));
          await putAll("media", await storeMedia(media));
          await putAll("presentations", [presentation]);
          done.push(`${file.name}: ${presentation.slides.length} slides${skipped.length ? ` (left out: ${skipped.join(", ")})` : ""}`);
        } catch (e) {
          done.push(`${file.name}: ${(e as Error).message}`);
        }
      } else done.push(`${file.name}: not a PowerPoint file (.pptx), EasyWorship package (.ewpck) or Bible (.ewb, Zefania .xml)`);
    }
    // the result is shown once the library has reloaded, so it never runs ahead of the lists
    await reload();
    setStatus(done.join("; "), done.some((d) => /: not an? /.test(d)) ? "error" : "info");
  }

  /** Stores an import; returns the line that reports it. */
  async function store(name: string, imported: EwImport): Promise<string> {
    // Songs and themes edited here win over a later import of the same one.
    const edited = new Set((await getAll("songs")).filter((s) => s.edited).map((s) => s.id));
    const fresh = imported.songs.filter((s) => !edited.has(s.id));
    const kept = imported.songs.length - fresh.length;
    await putAll("songs", fresh);
    const editedThemes = new Set((await getAll("themes")).filter((t) => t.edited).map((t) => t.id));
    await putAll("themes", imported.themes.filter((t) => !editedThemes.has(t.id)));
    await putAll("presentations", imported.presentations);
    await putAll("media", await storeMedia(imported.media));
    return `${name}: ${imported.songs.length} songs${kept ? ` (${kept} edited here kept)` : ""}, ${imported.themes.length} themes, ${imported.presentations.length} presentations, ${imported.media.length} media files`;
  }

  // ---- songs

  async function saveSong(song: Song) {
    await putAll("songs", [song]);
    setSongs((list) => [...list.filter((s) => s.id !== song.id), song].sort((a, b) => a.title.localeCompare(b.title)));
    // schedule items show the song's title
    if (schedule.items.some((x) => x.type === "song" && x.songId === song.id && x.title !== song.title))
      saveSchedule({ ...schedule, items: schedule.items.map((x) => (x.type === "song" && x.songId === song.id ? { ...x, title: song.title } : x)) });
    setEditing(null);
    setStatus(`Saved "${song.title}"`);
  }

  // ---- themes

  async function saveTheme(theme: Theme) {
    await putAll("themes", [theme]);
    setThemes((list) => (list.some((t) => t.id === theme.id) ? list.map((t) => (t.id === theme.id ? theme : t)) : [...list, theme]));
    setEditingTheme(null);
    setStatus(`Saved theme "${theme.title}"`);
  }

  async function deleteTheme(theme: Theme) {
    await remove("themes", theme.id);
    setThemes((list) => list.filter((t) => t.id !== theme.id));
    // whatever used it falls back to the default theme of its kind
    if (settings.songThemeId === theme.id || settings.scriptureThemeId === theme.id)
      saveSettings({ ...settings, songThemeId: settings.songThemeId === theme.id ? undefined : settings.songThemeId, scriptureThemeId: settings.scriptureThemeId === theme.id ? undefined : settings.scriptureThemeId });
    setEditingTheme(null);
    setStatus(`Deleted theme "${theme.title}"`);
  }

  // ---- collections

  const saveCollection = (c: Collection) => {
    putDoc("collections", c.id, c);
    setCollections(docs("collections"));
  };
  const deleteCollection = (c: Collection) => {
    putDoc("collections", c.id, null);
    setCollections(docs("collections"));
    setStatus(`Deleted the collection "${c.title}"`);
  };

  async function deleteSong(song: Song) {
    await remove("songs", song.id);
    for (const c of docs("collections")) if (c.songIds.includes(song.id)) putDoc("collections", c.id, { ...c, songIds: c.songIds.filter((id) => id !== song.id) });
    setCollections(docs("collections"));
    setSongs((list) => list.filter((s) => s.id !== song.id));
    setEditing(null);
    setStatus(`Deleted "${song.title}"`);
  }

  /** An EasyWorship profile folder, e.g. /Users/Shared/Softouch/Easyworship/Default on a Mac. */
  async function importProfile(list: FileList) {
    const SQL = await sqlJs();
    const wanted = Array.from(list).filter((f) => /\/Data\/(Songs|SongWords|PresentationLayouts)\.db$/.test(f.webkitRelativePath) || /\/Resources\/(Images|Videos)\//.test(f.webkitRelativePath));
    const folder = list[0]?.webkitRelativePath.split("/")[0] ?? "folder";
    if (!wanted.some((f) => f.name === "Songs.db")) return setStatus(`${folder}: no EasyWorship databases found (pick the profile folder, e.g. Easyworship/Default)`, "error");
    setStatus(`Importing ${folder}…`);
    const files: Record<string, Uint8Array> = {};
    for (const f of wanted) files[f.webkitRelativePath] = new Uint8Array(await f.arrayBuffer());
    const done = await store(folder, readEwFiles(files, SQL));
    await reload();
    setStatus(done);
  }

  /** A schedule saved by EasyWorship (docs/formats.md, "Schedules"; not yet tried on a real one). */
  async function openEwSchedule(file: File) {
    let ew;
    try {
      ew = readEwScheduleFile(new Uint8Array(await file.arrayBuffer()), await sqlJs());
    } catch (e) {
      return setStatus(`${file.name}: ${(e as Error).message}`, "error");
    }
    // its songs join the library unless the library has them already
    await putAll("songs", ew.songs.filter((x) => !songs.some((s) => s.id === x.id)));
    await putAll("presentations", ew.presentations);
    await putAll("media", await storeMedia(ew.media));
    const items = ew.items.map((item) => ({ ...item, id: crypto.randomUUID() }) as ScheduleItem);
    openSaved({ ...blankSchedule(), title: file.name.replace(/\.[^.]+$/, ""), items });
    setPreview(null);
    await reload();
    setStatus(`Opened EasyWorship schedule "${file.name}": ${items.length} items, ${ew.songs.length} songs`);
  }

  // ---- slides and themes for an item

  const slidesOf = useCallback(
    (item: ScheduleItem | undefined): SlideContent[] => {
      if (!item) return [];
      switch (item.type) {
        case "song": {
          const song = songs.find((s) => s.id === item.songId);
          return song ? songSlides(song) : [];
        }
        case "scripture": {
          const bible = bibles.get(item.bibleId);
          const passage = bible && parsePassage(item.passage, bible.books);
          return bible && passage ? scriptureSlides(passageVerses(passage, bible.bookVerses), bible.books, bible.abbrev) : [];
        }
        case "media":
          return [mediaSlide(item.path)];
        case "presentation": {
          const p = presentations.find((x) => x.id === item.presentationId);
          return p ? presentationSlides(p) : [];
        }
      }
    },
    [songs, bibles, presentations],
  );

  const themeOf = useCallback(
    (item: ScheduleItem | undefined): Theme | null => {
      if (!item) return null;
      const kind = item.type === "scripture" ? "scripture" : "song";
      const id = item.themeId ?? (kind === "song" ? settings.songThemeId : settings.scriptureThemeId);
      return themes.find((t) => t.id === id) ?? defaultTheme(kind);
    },
    [themes, settings],
  );

  const songOf = (item: ScheduleItem | undefined) => (item?.type === "song" ? songs.find((s) => s.id === item.songId) : undefined);
  const previewSong = songOf(preview?.item);
  const previewSlides = useMemo(() => slidesOf(preview?.item), [preview, slidesOf]);
  const liveSlides = useMemo(() => slidesOf(live?.item), [live, slidesOf]);

  // ---- schedule

  /** Saves the open schedule (every change is saved, on this device and then the server). */
  const saveSchedule = (next: Schedule) => {
    const saved = { ...schedule, ...next, updated: Date.now() };
    setSchedule(saved);
    putDoc("schedules", saved.id, saved);
    setSchedules(docs("schedules"));
    if (device().scheduleId !== saved.id) saveDevice({ ...device(), scheduleId: saved.id });
  };
  const addToSchedule = (item: NewScheduleItem) => {
    const full = { ...item, id: crypto.randomUUID() } as ScheduleItem;
    saveSchedule({ ...schedule, items: [...schedule.items, full] });
    setPreview({ item: full, index: 0 });
  };
  const moveItem = (id: string, by: number) => {
    const items = [...schedule.items];
    const i = items.findIndex((x) => x.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j]!, items[i]!];
    saveSchedule({ ...schedule, items });
  };
  const removeItem = (id: string) => saveSchedule({ ...schedule, items: schedule.items.filter((x) => x.id !== id) });

  /** A drop on the schedule: before item `beforeId`, or at the end when it is undefined. */
  const dropOnSchedule = (e: React.DragEvent, beforeId?: string) => {
    const what = dragged(e);
    if (!what) return;
    e.preventDefault();
    e.stopPropagation();
    setDropTarget(null);
    if (what.kind === "theme") {
      if (!beforeId) return;
      const theme = themes.find((t) => t.id === what.id) ?? [defaultTheme("song"), defaultTheme("scripture")].find((t) => t.id === what.id);
      return applyTheme(beforeId, theme?.id);
    }
    const moving = what.kind === "schedule" ? schedule.items.find((x) => x.id === what.id) : ({ ...what.item, id: crypto.randomUUID() } as ScheduleItem);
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
    if (live?.item.id === itemId) setLive({ ...live, item });
  };

  // ---- saved schedules

  /** Makes a schedule the open one (and saves it). */
  function openSaved(next: SavedSchedule) {
    if (next.id !== schedule.id && unused(schedule) && doc("schedules", schedule.id)) putDoc("schedules", schedule.id, null);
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

  function newSchedule() {
    if (unused(schedule)) return;
    openSaved(blankSchedule());
  }

  function duplicateSchedule(id: string) {
    const s = doc("schedules", id);
    if (!s) return;
    // its items get ids of their own, so the copies never share a live or preview state
    openSaved({ ...s, id: crypto.randomUUID(), title: `${s.title} (copy)`, items: s.items.map((x) => ({ ...x, id: crypto.randomUUID() })), updated: Date.now() });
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
    a.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }));
    a.download = `${schedule.title.replace(/[\\/:*?"<>|]+/g, "-").trim() || "schedule"}.schedule.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setStatus(`Saved "${schedule.title}" (${file.songs.length} songs inside)`);
  }

  async function openSchedule(file: File) {
    if (!/\.json$/i.test(file.name)) return openEwSchedule(file);
    let opened;
    try {
      opened = unpackSchedule(await file.text());
    } catch (e) {
      return setStatus(`${file.name}: ${(e as Error).message}`, "error");
    }
    // the library's own copies win; the file's fill in what this library lacks
    const newSongs = opened.songs.filter((s) => !songs.some((x) => x.id === s.id));
    const newThemes = opened.themes.filter((t) => !themes.some((x) => x.id === t.id));
    const newPresentations = opened.presentations.filter((p) => !presentations.some((x) => x.id === p.id));
    await putAll("songs", newSongs);
    await putAll("themes", newThemes);
    await putAll("presentations", newPresentations);
    setPresentations((list) => [...list, ...newPresentations]);
    setSongs((list) => [...list, ...newSongs].sort((a, b) => a.title.localeCompare(b.title)));
    setThemes((list) => [...list, ...newThemes]);
    openSaved({ ...blankSchedule(), ...opened.schedule });
    setStatus(`Opened "${opened.schedule.title}": ${opened.schedule.items.length} items${newSongs.length ? `, ${newSongs.length} songs added to the library` : ""}`);
  }
  const saveSettings = (next: Settings) => {
    setSettings(next);
    storeSettings(next);
  };

  // ---- live output

  // Black, Clear and Logo are toggles: they stay on while slides change underneath.
  const goLive = (item: ScheduleItem, index: number) => setLive({ item, index });

  const step = useCallback(
    (by: number) => {
      if (!live) return;
      const index = live.index + by;
      if (index >= 0 && index < liveSlides.length) return setLive({ ...live, index });
      // past the end of an item: continue into the next or previous schedule item
      const at = schedule.items.findIndex((x) => x.id === live.item.id);
      const next = schedule.items[at + by];
      if (at >= 0 && next) {
        const count = slidesOf(next).length;
        setLive({ item: next, index: by > 0 ? 0 : Math.max(0, count - 1) });
        setPreview({ item: schedule.items[at + 2 * by] ?? next, index: 0 });
      }
    },
    [live, liveSlides.length, schedule.items, slidesOf],
  );

  const toggle = (m: OutputMode) => setMode((current) => (current === m ? "normal" : m));

  /** What the next press of → would show: for the stage display. */
  function nextSlide(): SlideContent | null {
    if (!live) return null;
    if (live.index + 1 < liveSlides.length) return liveSlides[live.index + 1]!;
    const at = schedule.items.findIndex((x) => x.id === live.item.id);
    return slidesOf(schedule.items[at + 1])[0] ?? null;
  }

  // Auto-advance (a presentation slide's SlideAdvance): on to the next slide of the
  // same item after its delay, back to the first after the last when the presentation
  // loops. It waits while the output shows Black, Clear or Logo.
  const liveIndex = Math.min(live?.index ?? -1, liveSlides.length - 1);
  const advanceMs = liveSlides[liveIndex]?.advanceMs;
  useEffect(() => {
    if (!live || !advanceMs || mode !== "normal") return;
    const loops = live.item.type === "presentation" && presentations.find((p) => live.item.type === "presentation" && p.id === live.item.presentationId)?.looping;
    const next = liveIndex + 1 < liveSlides.length ? liveIndex + 1 : loops ? 0 : -1;
    if (next < 0) return;
    const timer = setTimeout(() => setLive({ ...live, index: next }), advanceMs);
    return () => clearTimeout(timer);
  }, [live, liveIndex, advanceMs, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const liveState: LiveState = {
    // clamped: the live song may have lost slides in the editor
    slide: liveSlides[Math.min(live?.index ?? -1, liveSlides.length - 1)] ?? null,
    theme: themeOf(live?.item),
    mode,
    logo: settings.logo,
    transition: settings.transition ?? DEFAULT_TRANSITION,
    alerts,
    itemTitle: live?.item.title,
    next: nextSlide(),
    stageMessage,
    timerEndsAt,
  };
  const liveRef = useRef(liveState);
  liveRef.current = liveState;
  const bus = useMemo(outputBus, []);

  useEffect(() => {
    bus.postMessage({ type: "live", state: liveState } satisfies BusMessage);
  }, [bus, JSON.stringify(liveState)]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    bus.onmessage = (e: MessageEvent<BusMessage>) => {
      if (e.data.type === "hello") bus.postMessage({ type: "live", state: liveRef.current } satisfies BusMessage);
    };
  }, [bus]);

  // ---- the phone remote: publish what is live, carry out its commands

  useEffect(() => {
    if (!remote.on || !desktop) return;
    desktop.remote.publish({
      itemTitle: live?.item.title,
      liveItem: live?.item.id,
      slideLabel: liveState.slide?.label,
      text: liveState.slide?.custom ? liveState.slide.custom.texts.flatMap((t) => t.lines) : (liveState.slide?.lines ?? []),
      index: live?.index ?? -1,
      slides: liveSlides.map((x, i) => x.label || `Slide ${i + 1}`),
      mode,
      schedule: schedule.items.map(({ id, title }) => ({ id, title })),
    });
  });

  const onRemote = useRef<(c: RemoteCommand) => void>(() => {});
  onRemote.current = (c) => {
    if (c.cmd === "next") step(1);
    else if (c.cmd === "prev") step(-1);
    else if (c.cmd === "go") {
      const item = schedule.items.find((x) => x.id === c.item);
      if (item) goLive(item, Math.max(0, Math.min(c.slide, slidesOf(item).length - 1)));
    } else toggle(c.cmd);
  };
  useEffect(() => desktop?.remote.onCommand((c) => onRemote.current(c)), []);

  async function switchRemote(on: boolean) {
    if (!desktop) return;
    try {
      setRemote(await (on ? desktop.remote.start() : desktop.remote.stop()));
    } catch (e) {
      setStatus(`Remote: ${(e as Error).message}`, "error");
    }
  }

  // The button last pressed with the mouse or a finger. It keeps the focus, but
  // Enter and Space should then drive Live, not press it again. (:focus-visible
  // can't tell: Chrome sets it on any key pressed while a button has the focus.)
  const clicked = useRef<Element | null>(null);
  useEffect(() => {
    const onPointer = (e: PointerEvent) => (clicked.current = e.target instanceof Element ? e.target.closest("button") : null);
    addEventListener("pointerdown", onPointer, true);
    return () => removeEventListener("pointerdown", onPointer, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") clicked.current = null;
      const t = e.target;
      // they work while an editor is open too, except while typing in one of its fields
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable) || e.metaKey || e.ctrlKey) return;
      const key = e.key.toLowerCase();
      // a menu's own keys (it handles them first), and Enter or Space on a button
      // reached with the keyboard (not one just clicked: clicking focuses it too)
      if (e.defaultPrevented || (t instanceof Element && t.closest('[role="menu"]'))) return;
      if ((key === "enter" || key === " ") && t instanceof HTMLButtonElement && t !== clicked.current) return;
      if (["arrowright", "arrowdown", "pagedown", " "].includes(key)) step(1);
      else if (["arrowleft", "arrowup", "pageup"].includes(key)) step(-1);
      else if (key === "b") toggle("black");
      else if (key === "c") toggle("clear");
      else if (key === "l") toggle("logo");
      else if (key === "enter" && preview) goLive(preview.item, preview.index);
      else if (e.key === "?") setHelpOpen((o) => !o);
      else return;
      e.preventDefault();
      // a button clicked a moment ago still has the focus, and Space would press it
      // again when the key comes up (cancelling the keydown doesn't stop that)
      if (t instanceof HTMLButtonElement) t.blur();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // ---- the output and stage display windows (popups; Electron places them on their screens)

  const popups = useRef<Partial<Record<"output" | "stage", Window | null>>>({});
  const [openWindows, setOpenWindows] = useState({ output: false, stage: false });
  async function openWindow(kind: "output" | "stage") {
    // one already open is brought forward, not reloaded (that would restart its video)
    const current = popups.current[kind];
    if (current && !current.closed) return current.focus();
    const choice = kind === "output" ? device().outputScreen : device().stageScreen;
    let w: Window | null;
    if (desktop) {
      // the desktop app places it (apps/desktop/main.js), told the choice in the address
      w = open(`${kind}.html${choice ? `?screen=${encodeURIComponent(choice)}` : ""}`, `presenter-${kind}`, "popup,width=960,height=540");
    } else if (!canPlace() || !severalScreens()) {
      // nowhere else to put it: opened at once, while the click still counts (Safari and
      // Firefox block a pop-up opened after an await)
      w = open(`${kind}.html`, `presenter-${kind}`, "popup,width=960,height=540");
    } else {
      // the browser asks the operator once, and only when there is another screen to use
      const target = placementOf(kind, await getScreens(true));
      w = target
        ? open(`${kind}.html#fill`, `presenter-${kind}`, `popup,fullscreen,left=${target.left},top=${target.top},width=${target.width},height=${target.height}`)
        : open(`${kind}.html`, `presenter-${kind}`, "popup,width=960,height=540");
    }
    if (!w) return setStatus(`The browser blocked the ${kind === "output" ? "output" : "stage display"} window. Press the button again, or allow pop-ups for this site.`, "error");
    popups.current[kind] = w;
    setOpenWindows((o) => ({ ...o, [kind]: true }));
  }
  // a closed window is noticed within a second (there is no event for it)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = { output: popups.current.output?.closed === false, stage: popups.current.stage?.closed === false };
      setOpenWindows((w) => (w.output === now.output && w.stage === now.stage ? w : now));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return {
    songs, themes, presentations, media, bibles, schedule, schedules, collections, saveCollection, deleteCollection, settings, toast, setToast,
    preview, setPreview, live, setLive, mode, toggle, editing, setEditing, editingTheme, setEditingTheme,
    alerts, setAlerts, alertsOpen, setAlertsOpen, drafts, setDrafts, stageMessage, setStageMessage, timerEndsAt, setTimerEndsAt,
    remote, remoteOpen, setRemoteOpen, switchRemote, helpOpen, setHelpOpen, settingsOpen, setSettingsOpen, openWindows, openWindow,
    importFiles, importProfile, saveSong, deleteSong, saveTheme, deleteTheme,
    slidesOf, themeOf, previewSong, previewSlides, liveSlides, liveState,
    saveSchedule, addToSchedule, moveItem, removeItem, dropOnSchedule, applyTheme, newSchedule, downloadSchedule, openSchedule, saveSettings,
    openScheduleById, duplicateSchedule, deleteSchedule,
    goLive, step, setStatus, newSong,
  };
}

export type Operator = ReturnType<typeof useOperator>;
