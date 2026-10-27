import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_TRANSITION, copyTheme, defaultTheme, mediaSlide, newTheme, presentationSlides, readEwScheduleFile, packSchedule, unpackSchedule, TRANSITIONS, parsePassage, passageVerses, readEwb, readEwFiles, readEwPackage, scriptureSlides, songSlides,
  type EwBible, type EwImport, type Presentation, type NewScheduleItem, type Schedule, type ScheduleItem, type SlideContent, type Song, type Theme, type TransitionKind,
} from "@ewport/core";
import { desktop, outputBus, sqlJs, type BusMessage, type LiveState, type OutputMode, type RemoteCommand, type RemoteStatus } from "../platform.ts";
import { getAll, loadSchedule, loadSettings, putAll, remove, saveSchedule as storeSchedule, saveSettings as storeSettings, type Settings } from "../store.ts";
import { Library } from "./Library.tsx";
import { newSong, SongEditor } from "./SongEditor.tsx";
import { ThemeEditor } from "./ThemeEditor.tsx";
import { accepts, dragged, startDrag } from "./drag.ts";
import { SlidePanel } from "./SlidePanel.tsx";

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg" };
const mimeOf = (path: string) => MIME[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";

interface Shown {
  item: ScheduleItem;
  index: number;
}

export function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [media, setMedia] = useState<string[]>([]);
  const [bibles, setBibles] = useState(new Map<string, EwBible>());
  const [schedule, setSchedule] = useState<Schedule>(loadSchedule);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [status, setStatus] = useState("");

  const [preview, setPreview] = useState<Shown | null>(null);
  const [live, setLive] = useState<Shown | null>(null);
  const [mode, setMode] = useState<OutputMode>("normal");
  const [editing, setEditing] = useState<{ song: Song; isNew: boolean } | null>(null);
  const [editingTheme, setEditingTheme] = useState<{ theme: Theme; isNew: boolean } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  // alerts on the output, and a message for the stage display
  const [alerts, setAlerts] = useState<{ message?: string; nursery?: string }>({});
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [drafts, setDrafts] = useState({ message: "", nursery: "", stage: "" });
  const [stageMessage, setStageMessage] = useState("");
  // the phone remote (desktop app only)
  const [remote, setRemote] = useState<RemoteStatus>({ on: false });
  const [remoteOpen, setRemoteOpen] = useState(false);

  // ---- loading and importing

  const reload = useCallback(async () => {
    const SQL = await sqlJs();
    const [s, t, b, m, p] = await Promise.all([getAll("songs"), getAll("themes"), getAll("bibles"), getAll("media"), getAll("presentations")]);
    setSongs(s.sort((a, b) => a.title.localeCompare(b.title)));
    setThemes(t);
    setPresentations(p.sort((a, b) => a.title.localeCompare(b.title)));
    setMedia(m.map((x) => x.path).filter((p) => /^(Images|Videos)\//.test(p)).sort());
    setBibles(new Map(b.map((x) => [x.id, readEwb(new SQL.Database(x.bytes))])));
  }, []);

  useEffect(() => {
    void reload();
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
        await putAll("bibles", [{ id: bible.abbrev, name: bible.name, abbrev: bible.abbrev, bytes }]);
        done.push(`${file.name}: ${bible.name}`);
      } else done.push(`${file.name}: not an EasyWorship package (.ewpck) or Bible (.ewb)`);
    }
    // the result is shown once the library has reloaded, so it never runs ahead of the lists
    await reload();
    setStatus(done.join("; "));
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
    await putAll("media", imported.media.map((m) => ({ path: m.path, blob: new Blob([m.bytes as BlobPart], { type: mimeOf(m.path) }) })));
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

  async function deleteSong(song: Song) {
    await remove("songs", song.id);
    setSongs((list) => list.filter((s) => s.id !== song.id));
    setEditing(null);
    setStatus(`Deleted "${song.title}"`);
  }

  /** An EasyWorship profile folder, e.g. /Users/Shared/Softouch/Easyworship/Default on a Mac. */
  async function importProfile(list: FileList) {
    const SQL = await sqlJs();
    const wanted = Array.from(list).filter((f) => /\/Data\/(Songs|SongWords|PresentationLayouts)\.db$/.test(f.webkitRelativePath) || /\/Resources\/(Images|Videos)\//.test(f.webkitRelativePath));
    const folder = list[0]?.webkitRelativePath.split("/")[0] ?? "folder";
    if (!wanted.some((f) => f.name === "Songs.db")) return setStatus(`${folder}: no EasyWorship databases found (pick the profile folder, e.g. Easyworship/Default)`);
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
      return setStatus(`${file.name}: ${(e as Error).message}`);
    }
    // its songs join the library unless the library has them already
    await putAll("songs", ew.songs.filter((x) => !songs.some((s) => s.id === x.id)));
    await putAll("presentations", ew.presentations);
    await putAll("media", ew.media.map((m) => ({ path: m.path, blob: new Blob([m.bytes as BlobPart], { type: mimeOf(m.path) }) })));
    const items = ew.items.map((item) => ({ ...item, id: crypto.randomUUID() }) as ScheduleItem);
    saveSchedule({ title: file.name.replace(/\.[^.]+$/, ""), items });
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

  const saveSchedule = (next: Schedule) => {
    setSchedule(next);
    storeSchedule(next);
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

  // ---- schedule files (*.schedule.json, with copies of the songs and themes they use)

  function newSchedule() {
    if (schedule.items.length && !confirm("Start a new, empty schedule? The current one is not kept unless you saved it.")) return;
    saveSchedule({ title: "Untitled schedule", items: [] });
    setPreview(null);
  }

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
      return setStatus(`${file.name}: ${(e as Error).message}`);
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
    saveSchedule(opened.schedule);
    setPreview(null);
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
      setStatus(`Remote: ${(e as Error).message}`);
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (editing || editingTheme || t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable) || e.metaKey || e.ctrlKey) return;
      const key = e.key.toLowerCase();
      if (["arrowright", "arrowdown", "pagedown", " "].includes(key)) step(1);
      else if (["arrowleft", "arrowup", "pageup"].includes(key)) step(-1);
      else if (key === "b") toggle("black");
      else if (key === "c") toggle("clear");
      else if (key === "l") toggle("logo");
      else if (key === "enter" && preview) goLive(preview.item, preview.index);
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  // ---- layout

  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const scheduleInput = useRef<HTMLInputElement>(null);
  return (
    <div className="app">
      <header className="toolbar" data-testid="topbar">
        <h1>Presenter</h1>
        <button onClick={() => fileInput.current?.click()}>Import…</button>
        <input ref={fileInput} aria-label="Import files" type="file" multiple accept=".ewpck,.ewb" hidden onChange={(e) => {
          // reset, so choosing the same file again (a re-import) still triggers this
          const files = e.target.files;
          if (files?.length) void importFiles(files).finally(() => (e.target.value = ""));
        }} />
        <button onClick={() => folderInput.current?.click()} title="An EasyWorship profile folder, e.g. /Users/Shared/Softouch/Easyworship/Default">Import profile folder…</button>
        <input ref={folderInput} aria-label="Import profile folder" type="file" hidden {...{ webkitdirectory: "" }} onChange={(e) => {
          const files = e.target.files;
          if (files?.length) void importProfile(files).finally(() => (e.target.value = ""));
        }} />
        <span className="status">{status}</span>
        <span className="spacer" />
        <label className="transition-picker">
          Transition
          <select
            aria-label="Transition"
            value={`${liveState.transition.kind}:${liveState.transition.direction}`}
            onChange={(e) => {
              const [kind, direction] = e.target.value.split(":") as [TransitionKind, string];
              saveSettings({ ...settings, transition: { ...liveState.transition, kind, direction } });
            }}
          >
            {(Object.keys(TRANSITIONS) as TransitionKind[]).flatMap((kind) => {
              const { title, directions } = TRANSITIONS[kind];
              return (directions.length ? directions : [""]).map((d) => (
                <option key={`${kind}:${d}`} value={`${kind}:${d}`}>{d ? `${title} ${d}` : title}</option>
              ));
            })}
          </select>
          <input
            aria-label="Transition duration (ms)"
            type="number"
            min={0}
            step={100}
            value={liveState.transition.durationMs}
            onChange={(e) => saveSettings({ ...settings, transition: { ...liveState.transition, durationMs: Math.max(0, Number(e.target.value)) } })}
          />
          ms
        </label>
        <button onClick={() => open("output.html", "presenter-output", "popup,width=960,height=540")}>Open output</button>
        <button onClick={() => open("stage.html", "presenter-stage", "popup,width=960,height=540")}>Open stage</button>
        <button className={alerts.message || alerts.nursery || stageMessage ? "on" : undefined} onClick={() => setAlertsOpen((o) => !o)} aria-expanded={alertsOpen}>
          Alerts
        </button>
        {desktop && (
          <button className={remote.on ? "on" : undefined} onClick={() => setRemoteOpen((o) => !o)} aria-expanded={remoteOpen}>
            Remote
          </button>
        )}
        {(["black", "clear", "logo"] as const).map((m) => (
          <button key={m} className={`mode ${mode === m ? "active" : ""}`} aria-pressed={mode === m} onClick={() => toggle(m)} title={`${m} (${m[0]!.toUpperCase()})`}>
            {m[0]!.toUpperCase() + m.slice(1)}
          </button>
        ))}
      </header>

      {remoteOpen && desktop && (
        <div className="alerts-panel" role="dialog" aria-label="Phone remote">
          <h3>Phone remote</h3>
          {remote.on ? (
            <>
              <p className="remote-pin">PIN <strong data-testid="remote-pin">{remote.pin}</strong></p>
              <p className="hint">On a phone on the same network, open:</p>
              <ul className="remote-urls">
                {remote.urls.map((u) => (
                  <li key={u}><code data-testid="remote-url">{u}</code></li>
                ))}
              </ul>
              <button onClick={() => void switchRemote(false)}>Turn off</button>
            </>
          ) : (
            <>
              <p className="hint">Lets a phone on this network change slides, Black/Clear/Logo, and pick schedule items. A new PIN is made each time.</p>
              <button onClick={() => void switchRemote(true)}>Turn on</button>
            </>
          )}
        </div>
      )}

      {alertsOpen && (
        <div className="alerts-panel" role="dialog" aria-label="Alerts">
          <h3>Message on the output</h3>
          <form className="row" onSubmit={(e) => (e.preventDefault(), setAlerts({ ...alerts, message: drafts.message.trim() || undefined }))}>
            <input aria-label="Alert message" placeholder="e.g. The car with plate ABC 123 has its lights on" value={drafts.message} onChange={(e) => setDrafts({ ...drafts, message: e.target.value })} />
            <button type="submit">Show</button>
            <button type="button" disabled={!alerts.message} onClick={() => setAlerts({ ...alerts, message: undefined })}>Hide</button>
          </form>
          <h3>Nursery number</h3>
          <form className="row" onSubmit={(e) => (e.preventDefault(), setAlerts({ ...alerts, nursery: drafts.nursery.trim() || undefined }))}>
            <input aria-label="Nursery number" placeholder="e.g. 123" value={drafts.nursery} onChange={(e) => setDrafts({ ...drafts, nursery: e.target.value })} />
            <button type="submit">Show</button>
            <button type="button" disabled={!alerts.nursery} onClick={() => setAlerts({ ...alerts, nursery: undefined })}>Hide</button>
          </form>
          <h3>Message to the stage display only</h3>
          <form className="row" onSubmit={(e) => (e.preventDefault(), setStageMessage(drafts.stage.trim()))}>
            <input aria-label="Stage message" placeholder="e.g. 5 minutes left" value={drafts.stage} onChange={(e) => setDrafts({ ...drafts, stage: e.target.value })} />
            <button type="submit">Send</button>
            <button type="button" disabled={!stageMessage} onClick={() => setStageMessage("")}>Clear</button>
          </form>
        </div>
      )}

      <section className="panel schedule">
        <header>
          <input
            className="schedule-title"
            aria-label="Schedule title"
            value={schedule.title}
            onChange={(e) => saveSchedule({ ...schedule, title: e.target.value })}
          />
        </header>
        <div className="schedule-actions">
          <button onClick={newSchedule} aria-label="New schedule" title="New schedule">New</button>
          <button onClick={() => scheduleInput.current?.click()} aria-label="Open schedule…">Open…</button>
          <button onClick={downloadSchedule} disabled={schedule.items.length === 0} aria-label="Save schedule…">Save…</button>
          <input ref={scheduleInput} aria-label="Open schedule file" type="file" accept=".json,application/json,.ewsx" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void openSchedule(f);
          }} />
        </div>
        <ol
          data-testid="schedule-list"
          aria-label="Schedule"
          onDragOver={(e) => accepts(e) && (e.preventDefault(), setDropTarget("end"))}
          onDragLeave={(e) => e.currentTarget === e.target && setDropTarget(null)}
          onDrop={(e) => dropOnSchedule(e)}
          className={dropTarget === "end" ? "drop-end" : undefined}
        >
          {schedule.items.map((item) => (
            <li
              draggable
              data-testid="schedule-item"
              data-live={live?.item.id === item.id || undefined}
              data-missing={slidesOf(item).length === 0 || undefined}
              onDragStart={(e) => startDrag(e, { kind: "schedule", id: item.id })}
              onDragOver={(e) => {
                if (!accepts(e)) return;
                e.preventDefault();
                e.stopPropagation();
                setDropTarget(item.id);
              }}
              onDrop={(e) => dropOnSchedule(e, item.id)}
              data-drop={dropTarget === item.id || undefined}
              key={item.id}
              className={[preview?.item.id === item.id && "selected", live?.item.id === item.id && "live", slidesOf(item).length === 0 && "missing"].filter(Boolean).join(" ")}
              title={slidesOf(item).length === 0 ? "Missing: its song, Bible or file is no longer in the library" : undefined}
              onClick={() => setPreview({ item, index: 0 })}
              onDoubleClick={() => goLive(item, 0)}
            >
              <span className={`kind ${item.type}`}>{item.type}</span>
              <span className="title" data-testid="item-title">{item.title}</span>
              <span className="item-actions">
                <button onClick={(e) => (e.stopPropagation(), moveItem(item.id, -1))} title="Move up">↑</button>
                <button onClick={(e) => (e.stopPropagation(), moveItem(item.id, 1))} title="Move down">↓</button>
                <button onClick={(e) => (e.stopPropagation(), removeItem(item.id))} title="Remove">×</button>
              </span>
            </li>
          ))}
        </ol>
        {schedule.items.length === 0 && <p className="empty">Double-click a song, or press Enter on a reference, to add it.</p>}
      </section>

      <SlidePanel
        className="preview"
        name="Preview"
        title={`Preview${preview ? ` · ${preview.item.title}` : ""}`}
        slides={previewSlides}
        theme={themeOf(preview?.item)}
        index={preview?.index ?? 0}
        onSelect={(i) => preview && setPreview({ ...preview, index: i })}
        onActivate={(i) => preview && goLive(preview.item, i)}
        actions={
          <>
            {previewSong && <button onClick={() => setEditing({ song: previewSong, isNew: false })}>Edit song</button>}
            <button disabled={!preview} aria-label="Go live" onClick={() => preview && goLive(preview.item, preview.index)}>Go live ⏎</button>
          </>
        }
      />

      <SlidePanel
        className="live"
        name="Live"
        title={`Live${live ? ` · ${live.item.title}` : ""}`}
        slides={liveSlides}
        theme={liveState.theme}
        index={live?.index ?? 0}
        mode={mode}
        logo={settings.logo}
        transition={liveState.transition}
        onSelect={(i) => live && setLive({ ...live, index: i })}
        actions={
          <>
            <button disabled={!live} onClick={() => step(-1)}>◀</button>
            <button disabled={!live} onClick={() => step(1)}>▶</button>
          </>
        }
      />

      <Library
        songs={songs}
        bibles={bibles}
        media={media}
        themes={themes}
        presentations={presentations}
        settings={settings}
        onPreview={(item) => setPreview({ item: { ...item, id: "library" } as ScheduleItem, index: 0 })}
        onAdd={addToSchedule}
        onSetDefaultTheme={(t) => saveSettings(t.kind === "scripture" ? { ...settings, scriptureThemeId: t.id } : { ...settings, songThemeId: t.id })}
        onApplyTheme={(t) => {
          if (!preview || preview.item.id === "library") return setStatus("Select a schedule item first.");
          applyTheme(preview.item.id, t.id);
        }}
        onSetLogo={(path) => saveSettings({ ...settings, logo: path })}
        onEditSong={(song) => setEditing(song ? { song, isNew: false } : { song: newSong(), isNew: true })}
        onEditTheme={(t) => setEditingTheme(typeof t === "string" ? { theme: newTheme(t), isNew: true } : { theme: t, isNew: false })}
        onCopyTheme={(t) => setEditingTheme({ theme: copyTheme(t), isNew: true })}
      />

      {editingTheme && (
        <ThemeEditor
          theme={editingTheme.theme}
          isNew={editingTheme.isNew}
          media={media}
          onSave={(t) => void saveTheme(t)}
          onDelete={(t) => void deleteTheme(t)}
          onClose={() => setEditingTheme(null)}
        />
      )}

      {editing && (
        <SongEditor
          song={editing.song}
          isNew={editing.isNew}
          theme={themes.find((t) => t.id === settings.songThemeId) ?? defaultTheme("song")}
          onSave={(s) => void saveSong(s)}
          onDelete={(s) => void deleteSong(s)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
