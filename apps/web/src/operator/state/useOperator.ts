// Everything the operator window knows and does: the library, the schedule,
// what is in Preview and Live, the output and its windows, alerts and the
// phone remote. The components only lay it out.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gunzipSync, gzipSync } from "fflate";
import {
  DEFAULT_TRANSITION,
  isBuiltIn,
  themesOf,
  writePptx,
  framesFromFile,
  lookOfTemplate,
  templateFileOf,
  templateFiles,
  DESIGN_LAYOUTS,
  PAGE_VIEW,
  contentKey,
  pageSlide,
  templateFromSlides,
  templateOf,
  templateSlide,
  defaultTheme,
  embedOf,
  embedSlide,
  mediaSlide,
  snapshotSlides,
  openBible,
  presentationSlides,
  readEwScheduleFile,
  readPptx,
  readZefania,
  packSchedule,
  unpackSchedule,
  parsePassage,
  passageVerses,
  readEwb,
  readEwFiles,
  readEwPackage,
  scriptureSlides,
  songSlides,
  type DocSong,
  type EwBible,
  type Fill,
  type PageView,
  type EwImport,
  type PresentationSlide,
  type HistoryEntry,
  type Presentation,
  type NewScheduleItem,
  type Schedule,
  type ScheduleItem,
  type SlideContent,
  type Song,
  type Theme,
  backLive,
  closeLive,
  liveTabs,
  mapLive,
  NO_LIVE_TABS,
  previousLive,
  putLive,
  regroupLive,
  switchLive,
  type LiveTab,
  type LiveTabsState,
} from "@ewport/core";
import {
  desktop,
  forgetMediaUrl,
  outputBus,
  sqlJs,
  type BusMessage,
  type LiveState,
  type OutputMode,
} from "../../shared/platform/platform.ts";
import {
  device,
  doc,
  docs,
  dropUnusedFiles,
  get,
  getAll,
  putAll,
  putDoc,
  putFile,
  remove,
  removeAll,
  saveDevice,
  sha256,
  sweepFiles,
  saveSettings as storeSettings,
  settings as loadSettings,
  upgraded,
  type Collection,
  type SavedSchedule,
  type Settings,
  type StoredMedia,
} from "../../shared/data/store.ts";
import { fetchLink, getFile, linkInfo, onRemoteChange, startSync } from "../../shared/data/sync.ts";
import {
  companionStatus,
  officePdf,
  type CompanionStatus,
} from "../../shared/platform/companion.ts";
import type { OfficeApps } from "../library/types.ts";
import {
  canPlace,
  getScreens,
  placementOf,
  severalScreens,
} from "../../shared/platform/screens.ts";
import type { SettingsSection } from "../settings/Settings.tsx";
import { newSong } from "../editors/SongEditor.tsx";
import { dragged } from "./drag.ts";
import type { Tone } from "../../shared/ui/index.ts";

/** What draws a PowerPoint deck's slides as pictures. */
type Drawer = "PowerPoint" | "LibreOffice";

const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  webp: "image/webp",
  avif: "image/avif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const mimeOf = (path: string) =>
  MIME[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
/** Pictures and videos the app can add: the ones browsers show. */
export const MEDIA_FILES = /\.(jpe?g|png|gif|bmp|svg|webp|avif|mp4|m4v|mov|webm)$/i;
/** A file is read whole to be stored; past this, a browser tab may run out of memory. */
const MAX_MEDIA = 1024 ** 3;
/** The Web Lock the presenting operator window holds (one per browser). */
const PRESENTING = "presenter-presenting";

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

/** Stores media files here and returns their records. */
async function storeMedia(files: { path: string; bytes: Uint8Array }[]): Promise<StoredMedia[]> {
  const out: StoredMedia[] = [];
  for (const m of files) {
    const type = mimeOf(m.path);
    out.push({ path: m.path, hash: await putFile(m.bytes, type), type, size: m.bytes.length });
  }
  return out;
}

/** A title as a file's name: without the characters file systems refuse. */
const fileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, "-");

/** Every library file a presentation shows or keeps: its pictures, its pages and its original. */
const presentationFiles = (p: Presentation) => [
  ...p.slides.flatMap((s) => [
    ...s.images.map((i) => i.file),
    ...(s.page ? [s.page.file] : []),
    ...(s.drawn ? [s.drawn.file, s.drawn.thumb] : []),
    ...[s.background, ...s.texts.map((t) => t.box.fill)].flatMap((f) =>
      f && (f.kind === "image" || f.kind === "video") ? [f.file] : [],
    ),
  ]),
  ...(p.source ? [p.source] : []),
];

/** A file open in LibreOffice (OfficeEditor.tsx), or in PowerPoint or Word (OfficeAppEditor.tsx), and what its save makes of it. */
export interface EditingFile {
  title: string;
  name: string;
  bytes: ArrayBuffer;
  /** Not kept until saved. */
  isNew?: boolean;
  /** A PDF is saved with it, to draw its pages or slides again from. */
  pdf?: boolean;
  /** Its file as saved, its PDF (empty unless `pdf`), and the Office app that saved them (none: LibreOffice). */
  save(file: ArrayBuffer, pdf: ArrayBuffer, by?: "PowerPoint" | "Word"): Promise<void>;
}

export interface Shown {
  item: ScheduleItem;
  index: number;
}

/**
 * `planner`: the planner page (plan.html) prepares schedules with the same
 * library and schedule, but has no Live: nothing goes live (so no output or
 * stage window opens, and nothing is written to the History), it never speaks
 * on the output channel (the operator's output may be open in this browser),
 * and the keyboard shortcuts are off.
 *
 * Of the operator windows open in one browser, one presents (a Web Lock,
 * PRESENTING): it alone drives the output, opens its windows, writes the
 * History and runs the remote. The others show what it shows, as Live is
 * mirrored to them, and are as the planner until one takes over (`takeOver`),
 * where it is; the presenting one closed, the next takes over by itself.
 */
export function useOperator({ planner = false }: { planner?: boolean } = {}) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [presentations, setPresentations] = useState<Presentation[]>([]);
  const [media, setMedia] = useState<string[]>([]);
  // videos and pages on other sites, kept in the library (StoredMedia under Links/)
  const [links, setLinks] = useState<StoredMedia[]>([]);
  // documents kept from deleted presentations (Media, Documents): their originals, under Files/
  const [files, setFiles] = useState<StoredMedia[]>([]);
  // a presentation about to be deleted, asked about first (DeletePresentation.tsx)
  const [deleting, setDeleting] = useState<Presentation | null>(null);
  const [bibles, setBibles] = useState(new Map<string, EwBible>());
  const [schedule, setSchedule] = useState<SavedSchedule>(currentSchedule);
  const [schedules, setSchedules] = useState<SavedSchedule[]>(() => docs("schedules"));
  const [collections, setCollections] = useState<Collection[]>(() => docs("collections"));
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [toast, setToast] = useState<{ text: string; tone: Tone }>({ text: "", tone: "info" });
  const setStatus = (text: string, tone: Tone = "info") => setToast({ text, tone });

  const [preview, setPreview] = useState<Shown | null>(null);
  // Live's tabs (core/liveTabs.ts): what each kind shows, and which is on the output; `live` is that one's
  const [tabs, setTabs] = useState<LiveTabsState<Shown>>(NO_LIVE_TABS);
  const grouping = settings.liveTabs ?? "words";
  const live = tabs.active ? (tabs.shown[tabs.active] ?? null) : null;
  /** Something live, in its kind's tab, which goes on the output; null (Take off): nothing on the output. */
  const setLive = useCallback(
    (x: Shown | null) => {
      setResumed(false);
      setTabs((t) => putLive(t, x, grouping));
    },
    [grouping],
  );
  /** Live came back to a tab (Back, a tab picked or left on the output by another's closing): its video goes on where it was. */
  const [resumed, setResumed] = useState(false);
  // songs and verses put together or apart in Settings: the tabs as that has them
  useEffect(() => setTabs((t) => regroupLive(t, grouping)), [grouping]);
  const [mode, setMode] = useState<OutputMode>("normal");

  // ---- one presenting window per browser (docs/remote.md, phase 1)
  const [presenting, setPresenting] = useState(!planner && typeof navigator.locks === "undefined");
  /** Not driving the output: the planner, or an operator window while another presents. */
  const passive = planner || !presenting;
  const lock = useRef<{ waiting?: AbortController; release?: () => void; gone?: boolean }>({});
  const acquire = useCallback((steal = false) => {
    if (typeof navigator.locks === "undefined") return;
    // a wait in the queue gives way to taking it now
    lock.current.waiting?.abort();
    const waiting = new AbortController();
    if (!steal) lock.current.waiting = waiting;
    const held = () => {
      lock.current.waiting = undefined;
      setPresenting(true);
      return new Promise<void>((release) => (lock.current.release = release));
    };
    void (
      steal
        ? navigator.locks.request(PRESENTING, { steal: true }, held)
        : navigator.locks.request(PRESENTING, { signal: waiting.signal }, held)
    ).catch(() => {
      // given up for a take-over of this window's own: nothing; taken over by another: waits its turn again
      if (waiting.signal.aborted || lock.current.gone) return;
      setPresenting(false);
      acquire();
    });
  }, []);
  useEffect(() => {
    if (planner) return;
    lock.current.gone = false;
    acquire();
    return () => {
      lock.current.gone = true;
      lock.current.waiting?.abort();
      lock.current.release?.();
    };
  }, [acquire, planner]);
  /** This window presents from now on, where the one presenting was. */
  const takeOver = () => acquire(true);
  const [editing, setEditing] = useState<{ song: Song; isNew: boolean } | null>(null);
  const [editingTheme, setEditingTheme] = useState<{ theme: Theme; isNew: boolean } | null>(null);
  // a file open in LibreOffice (OfficeEditor.tsx): a deck's PowerPoint file, the document a presentation's pages show, a slide template's file
  const [editingFile, setEditingFile] = useState<EditingFile | null>(null);
  // a slide template made by AI from a description (TemplateAi.tsx)
  const [aiTemplateOpen, setAiTemplateOpen] = useState(false);
  const [, setDropTarget] = useState<string | null>(null);
  // alerts on the output, and a message for the stage display
  const [alerts, setAlerts] = useState<{ message?: string; nursery?: string }>({});
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [drafts, setDrafts] = useState({ message: "", nursery: "", stage: "", timer: "" });
  const [stageMessage, setStageMessage] = useState("");
  const [timerEndsAt, setTimerEndsAt] = useState<number | undefined>();
  // the remote's panel (useRemoteHost.ts runs the remote)
  const [remoteOpen, setRemoteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  /** The companion here, as it last said (looked for again when this window is focused): what edits and draws files. */
  const [companion, setCompanion] = useState<CompanionStatus | null>(null);
  useEffect(() => {
    const look = () => void companionStatus(800).then(setCompanion);
    look();
    addEventListener("focus", look);
    return () => removeEventListener("focus", look);
  }, []);
  const officeApps: OfficeApps = {
    editor: (kind) =>
      companion?.editing?.[kind] ? (kind === "docx" ? "Word" : "PowerPoint") : "LibreOffice",
    drawer: companion?.pictures ? "PowerPoint" : "LibreOffice",
  };
  // the Settings dialog, open at a section, or at the one shown last
  const [settingsOpen, setSettingsOpen] = useState<false | true | SettingsSection>(false);
  // what went live, newest first (the schedule panel's History)
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const loadHistory = useCallback(
    () => void getAll("history").then((all) => setHistory(all.sort((a, b) => b.at - a.at))),
    [],
  );
  useEffect(loadHistory, [loadHistory]);
  // slides and verses by AI (DocumentSlides.tsx): open, with the document it was opened for, if any
  const [aiDocument, setAiDocument] = useState<{
    doc?: { name: string; bytes: ArrayBuffer };
  } | null>(null);
  // documents waiting for the operator to say what to make of them: Word, PDF and PowerPoint
  // files (DocumentImport.tsx), and lyric sheets, chosen as such, for songs (LyricSheetImport.tsx)
  const [documents, setDocuments] = useState<{ name: string; bytes: ArrayBuffer; as?: "lyrics" }[]>(
    [],
  );

  // ---- loading and importing

  const reload = useCallback(async () => {
    await upgraded;
    const SQL = await sqlJs();
    const [s, t, b, m, p] = await Promise.all([
      getAll("songs"),
      getAll("themes"),
      getAll("bibles"),
      getAll("media"),
      getAll("presentations"),
    ]);
    setSongs(s.sort((a, b) => a.title.localeCompare(b.title)));
    setThemes(t);
    setPresentations(p.sort((a, b) => a.title.localeCompare(b.title)));
    setMedia(
      m
        .map((x) => x.path)
        .filter((p) => /^(Images|Videos)\//.test(p))
        .sort(),
    );
    setFiles(
      m.filter((x) => x.path.startsWith("Files/")).sort((a, b) => a.path.localeCompare(b.path)),
    );
    setLinks(
      m
        .filter((x) => x.path.startsWith("Links/") && x.url)
        .sort((a, b) => (a.title ?? "").localeCompare(b.title ?? "")),
    );
    // a Bible synced from another device is fetched the first time (a few MB)
    const opened = await Promise.all(
      b.map(async (x) => {
        const file = await getFile(x.hash);
        if (!file) return null;
        const bytes = new Uint8Array(await file.arrayBuffer());
        // one Bible this version can't read (a newer format, a damaged file) leaves the others working
        try {
          if (x.format && x.format !== "ewb" && x.format !== "json")
            throw new Error(`a newer format (${x.format}): update Presenter`);
          return [
            x.id,
            x.format === "json"
              ? openBible(JSON.parse(new TextDecoder().decode(gunzipSync(bytes))))
              : readEwb(new SQL.Database(bytes)),
          ] as const;
        } catch (e) {
          setStatus(`${x.name}: can't open it (${(e as Error).message})`, "error");
          return null;
        }
      }),
    );
    setBibles(new Map(opened.filter((x) => x !== null)));
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);
  // once, a little after the window opens (the library loads first): the files kept here that nothing names any more (store.ts)
  useEffect(() => {
    const timer = setTimeout(() => void upgraded.then(sweepFiles), 10_000);
    return () => clearTimeout(timer);
  }, []);

  // ---- the sync: changes from other devices

  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;
  useEffect(() => {
    startSync();
    return onRemoteChange((stores) => {
      if (
        ["songs", "themes", "presentations", "bibles", "media"].some((s) => stores.has(s as never))
      )
        void reload();
      if (stores.has("settings")) setSettings(loadSettings());
      if (stores.has("collections")) setCollections(docs("collections"));
      if (stores.has("history")) loadHistory();
      if (stores.has("schedules")) {
        setSchedules(docs("schedules"));
        // the open schedule, changed on another device (or deleted there: kept here until it is closed)
        const fresh = doc("schedules", scheduleRef.current.id);
        if (fresh && fresh.updated !== scheduleRef.current.updated) {
          setSchedule(fresh);
          setStatus(`"${fresh.title}" was changed on another computer`);
        }
      }
    });
  }, [reload]);

  async function importFiles(files: FileList) {
    const SQL = await sqlJs();
    const done: string[] = [];
    const pictures = Array.from(files).filter((f) => MEDIA_FILES.test(f.name));
    if (pictures.length) done.push((await addMedia(pictures)).report);
    // Word, PDF and PowerPoint: asked about one by one (pages, slides or passages)
    const papers = Array.from(files).filter((f) => /\.(docx|pdf|pptx)$/i.test(f.name));
    if (papers.length) {
      const read = await Promise.all(
        papers.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() })),
      );
      setDocuments((queue) => [...queue, ...read]);
    }
    for (const file of Array.from(files).filter(
      (f) => !pictures.includes(f) && !papers.includes(f),
    )) {
      setStatus(`Importing ${file.name}…`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.ewpck$/i.test(file.name)) {
        done.push(await store(file.name, readEwPackage(bytes, SQL)));
      } else if (/\.ewb$/i.test(file.name)) {
        const bible = readEwb(new SQL.Database(bytes));
        await putAll("bibles", [
          {
            id: bible.abbrev,
            name: bible.name,
            abbrev: bible.abbrev,
            hash: await putFile(bytes, "application/octet-stream"),
          },
        ]);
        done.push(`${file.name}: ${bible.name}`);
      } else if (/\.xml$/i.test(file.name)) {
        // an open Bible (Zefania XML), kept in the app's own format
        try {
          const bible = readZefania(new TextDecoder().decode(bytes));
          const packed = gzipSync(new TextEncoder().encode(JSON.stringify(bible)), { level: 9 });
          await putAll("bibles", [
            {
              id: bible.abbrev,
              name: bible.name,
              abbrev: bible.abbrev,
              hash: await putFile(packed, "application/gzip"),
              format: "json",
            },
          ]);
          done.push(`${file.name}: ${bible.name}`);
        } catch (e) {
          done.push(`${file.name}: ${(e as Error).message}`);
        }
      } else if (/\.doc$/i.test(file.name)) {
        done.push(
          `${file.name}: not a file this app reads (Word 97–2003): open it in Word or Google Docs and save it as .docx`,
        );
      } else
        done.push(
          `${file.name}: not a picture, video, Word or PDF document, PowerPoint file (.pptx), EasyWorship package (.ewpck) or Bible (.ewb, Zefania .xml)`,
        );
    }
    // the result is shown once the library has reloaded, so it never runs ahead of the lists
    await reload();
    if (done.length)
      setStatus(
        done.join("; "),
        done.some((d) => /: not an? |: too large/.test(d)) ? "error" : "info",
      );
  }

  // ---- Word and PDF documents, once the operator has said what they are

  /** Songs from a lyric sheet; with a collection name, gathered in a new collection. */
  async function addDocumentSongs(list: DocSong[], collection?: string) {
    const made = list.map((s) => ({
      ...newSong(),
      title: s.title,
      sections: s.sections,
      edited: true,
    }));
    await putAll("songs", made);
    if (collection)
      saveCollection({
        id: crypto.randomUUID(),
        title: collection,
        songIds: made.map((s) => s.id),
      });
    await reload();
    setStatus(
      `Added ${made.length} ${made.length === 1 ? "song" : "songs"}${collection ? ` in the collection "${collection}"` : ""}`,
    );
  }

  /** Lyric sheets chosen as such ("Songs from a lyric sheet…"), for LyricSheetImport.tsx. */
  async function importLyricSheets(files: FileList) {
    const read = await Promise.all(
      Array.from(files).map(async (f) => ({
        name: f.name,
        bytes: await f.arrayBuffer(),
        as: "lyrics" as const,
      })),
    );
    setDocuments((queue) => [...queue, ...read]);
  }

  /**
   * Stores a presentation made from a document, with its files, and the
   * original when it is kept. The same file imported again replaces its
   * earlier copy, and the files only that copy used go with it.
   */
  async function addDocumentPresentation(
    p: Presentation,
    files: { path: string; bytes: Uint8Array }[],
    original?: { name: string; bytes: ArrayBuffer },
  ) {
    const folder = `Documents/${p.id.replace(/[^\w.-]+/g, "-")}`;
    const source = original ? `${folder}/${original.name}` : undefined;
    const before = presentations.find((x) => x.id === p.id);
    await putAll(
      "media",
      await storeMedia([
        ...files,
        ...(original && source ? [{ path: source, bytes: new Uint8Array(original.bytes) }] : []),
      ]),
    );
    const made = source ? { ...p, source } : p;
    await putAll("presentations", [made]);
    if (before) await dropFilesOf(before, [made]);
    await reload();
    setStatus(
      `Added the presentation "${p.title}": ${p.slides.length} ${p.slides.length === 1 ? "slide" : "slides"}`,
    );
  }

  /** A document shown as it is: each page a picture on a slide. A Word or PowerPoint file is made a PDF first, by Word or PowerPoint through the companion where it can, else by LibreOffice. */
  async function addPages(name: string, bytes: ArrayBuffer, keep: boolean) {
    const d = await import("../../shared/data/documents.ts");
    const office = async () => {
      setStatus(`Drawing ${name}…`);
      return (
        (await officePdf(name, new Uint8Array(bytes)).catch(() => null)) ??
        (await d.officeToPdf(name, bytes, setStatus))
      );
    };
    const pdf = d.OFFICE_FILES.test(name) ? await office() : bytes;
    await addPagesOf(name, pdf, keep ? { name, bytes } : undefined);
  }

  /** A presentation of a PDF's pages, for a document called `name`; with the original to keep. */
  async function addPagesOf(
    name: string,
    pdf: ArrayBuffer,
    original?: { name: string; bytes: ArrayBuffer },
  ) {
    const d = await import("../../shared/data/documents.ts");
    const pages = await d.pdfPages(pdf, (n, of) => setStatus(`Drawing page ${n} of ${of}…`));
    const id = `pages:${name}`;
    const folder = `Documents/${id.replace(/[^\w.-]+/g, "-")}`;
    const files = pages.map((page, i) => ({
      path: `${folder}/page-${i + 1}.${page.type === "image/webp" ? "webp" : "png"}`,
      bytes: page.bytes,
    }));
    const slides = pages.map((page, i) =>
      pageSlide(files[i]!.path, page.width, page.height, `Page ${i + 1}`),
    );
    await addDocumentPresentation(
      { id, title: name.replace(/\.(pdf|docx|pptx)$/i, ""), slides, looping: false },
      files,
      original,
    );
  }

  /** A library file's bytes, by its path; undefined when it isn't on this computer (yet). */
  async function libraryFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
  }

  /** A presentation as a PowerPoint file (core/pptxWrite.ts), with the pictures its slides show. */
  async function asPptx(p: Presentation) {
    // the template its slides were made in gives the file its master and layouts, for slides added in LibreOffice
    const template = p.templateId ? templateOf(p.templateId, themes) : undefined;
    return writePptx(
      p,
      await picturesOf([...presentationFiles(p), ...(template ? templateFiles(template) : [])]),
      template,
    );
  }

  /** The pictures among library files, to write into a PowerPoint file. */
  async function picturesOf(paths: string[]) {
    const pictures = new Map<string, Uint8Array>();
    for (const path of new Set(paths)) {
      const bytes = /\.(png|jpe?g|gif|bmp|svg|webp)$/i.test(path)
        ? await libraryFile(path)
        : undefined;
      if (bytes) pictures.set(path, bytes);
    }
    return (path: string) => pictures.get(path);
  }

  /**
   * A presentation, open in LibreOffice to edit (OfficeEditor.tsx). A deck is
   * its PowerPoint file, written from its slides the first time (one from
   * EasyWorship, or made before files were kept); a document's pages are the
   * Word or PowerPoint file they show, when it was kept.
   */
  async function editPresentation(p: Presentation) {
    const own = p.source && /\.(docx|pptx)$/i.test(p.source) ? p.source : undefined;
    const pages = p.slides.some((s) => s.page);
    if (pages && !own)
      return setStatus(
        `"${p.title}" shows a document's pages, and the document wasn't kept: import it again, keeping it, to edit it`,
        "error",
      );
    const bytes =
      own && (pages || own.toLowerCase().endsWith(".pptx"))
        ? await libraryFile(own)
        : await asPptx(p);
    if (!bytes) return setStatus(`The file of "${p.title}" isn't on this computer yet`, "error");
    const name =
      own && (pages || own.toLowerCase().endsWith(".pptx"))
        ? own.split("/").pop()!
        : `${fileName(p.title)}.pptx`;
    setEditingFile({
      title: p.title,
      name,
      bytes: bytes.slice().buffer,
      pdf: true,
      save: (file, pdf, by) => saveEditedFile(p, name, file, pdf, by),
    });
  }

  /**
   * A deck as PowerPoint or LibreOffice draws it, asked for: its own
   * PowerPoint file, or for one without (from EasyWorship) its file written
   * first, as editing it would.
   */
  async function drawPresentation(p: Presentation) {
    if (!p.source?.toLowerCase().endsWith(".pptx"))
      return saveDeck(p, `${fileName(p.title)}.pptx`, await asPptx(p), "Saved");
    const bytes = await libraryFile(p.source);
    if (!bytes) return setStatus(`The file of "${p.title}" isn't on this computer yet`, "error");
    const by = await drawer();
    setStatus(`${by} is drawing the slides of "${p.title}"…`);
    drawLater(p, p.source.split("/").pop()!, bytes, "", undefined, by);
  }

  /** What draws a deck's slides: PowerPoint, when the companion can drive it here; else LibreOffice, in the browser. */
  const drawer = async (): Promise<Drawer> => {
    const status = await companionStatus(800);
    setCompanion(status);
    return status?.pictures ? "PowerPoint" : "LibreOffice";
  };

  /** A new presentation: a title slide in the default template, open in LibreOffice; it is kept when saved. */
  async function newPresentation() {
    const template = templateOf(settings.presentationTemplateId, themes);
    const taken = new Set(presentations.map((x) => x.title));
    let title = "New presentation";
    for (let n = 2; taken.has(title); n++) title = `New presentation ${n}`;
    const p: Presentation = {
      id: `deck:${crypto.randomUUID()}`,
      title,
      slides: [templateSlide(template, "title", [title], [])],
      looping: false,
      templateId: template.id,
    };
    const name = `${fileName(title)}.pptx`;
    setEditingFile({
      title,
      name,
      bytes: (await asPptx(p)).slice().buffer,
      isNew: true,
      pdf: true,
      save: (file, pdf, by) => saveEditedFile(p, name, file, pdf, by),
    });
  }

  /**
   * A file saved in LibreOffice, kept as the presentation's own, and the
   * presentation made from it again: a document's pages drawn again from the
   * PDF LibreOffice saved with it, a deck's slides read again.
   */
  async function saveEditedFile(
    p: Presentation,
    name: string,
    file: ArrayBuffer,
    pdf: ArrayBuffer,
    by?: "PowerPoint" | "Word",
  ) {
    if (p.slides.some((s) => s.page)) await addPagesOf(name, pdf, { name, bytes: file });
    else
      await saveDeck(
        p,
        name,
        new Uint8Array(file),
        presentations.some((x) => x.id === p.id) ? "Saved" : "Added",
        pdf.byteLength ? pdf : undefined,
        by === "PowerPoint" ? "PowerPoint" : "LibreOffice",
      );
  }

  /**
   * A PowerPoint file as a presentation: the file is kept as the
   * presentation's own, and its slides are what it shows, as PowerPoint or
   * LibreOffice draws them (drawnSlides), after this: from `pdf`, saved with
   * it in LibreOffice, else by PowerPoint through the companion, else in a
   * hidden LibreOffice; the app's own drawing shows
   * till then (about 20 s for 45 slides, here). Its slides' boxes and pictures are read too, for their words and
   * where LibreOffice can't run; the pictures are the library's own files
   * again, not copies: by the path this app wrote into the file
   * (pptxWrite.ts), else by their content.
   */
  async function saveDeck(
    p: Presentation,
    name: string,
    bytes: Uint8Array,
    done = "Saved",
    pdf?: ArrayBuffer,
    pdfBy: Drawer = "LibreOffice",
  ) {
    const records = await getAll("media");
    const stored = new Set(records.map((m) => m.path));
    const { presentation, media, skipped } = readPptx(bytes, p.id, p.title, (path) =>
      stored.has(path),
    );
    // the library's file with the same content, the Images/ and Videos/ ones first
    const byHash = new Map(
      records
        .sort(
          (a, b) =>
            Number(/^(Images|Videos)\//.test(a.path)) - Number(/^(Images|Videos)\//.test(b.path)),
        )
        .map((m) => [m.hash, m.path]),
    );
    const same = new Map<string, string>();
    for (const m of media) {
      const path = byHash.get(await sha256(m.bytes as BufferSource));
      if (path) same.set(m.path, path);
    }
    const file = (f: string) => same.get(f) ?? f;
    const fill = (f: Fill): Fill =>
      f.kind === "image" || f.kind === "video" ? { ...f, file: file(f.file) } : f;
    const slides = presentation.slides.map((s) => ({
      ...s,
      background: s.background && fill(s.background),
      images: s.images.map((i) => ({ ...i, file: file(i.file) })),
      texts: s.texts.map((t) =>
        t.box.fill ? { ...t, box: { ...t.box, fill: fill(t.box.fill) } } : t,
      ),
    }));
    const source = p.source?.toLowerCase().endsWith(".pptx")
      ? p.source
      : `Documents/${p.id.replace(/[^\w.-]+/g, "-")}/${name}`;
    const made: Presentation = { ...p, slides, source };
    const before = presentations.find((x) => x.id === p.id);
    await putAll(
      "media",
      await storeMedia([...media.filter((m) => !same.has(m.path)), { path: source, bytes }]),
    );
    await putAll("presentations", [made]);
    if (before) await dropFilesOf(before, [made]);
    await reload();
    const count = `${made.slides.length} ${made.slides.length === 1 ? "slide" : "slides"}`;
    const by = pdf ? pdfBy : await drawer();
    setStatus(`${done} the presentation "${p.title}": ${count}; ${by} is drawing them…`);
    drawLater(
      made,
      name,
      bytes,
      skipped.length ? ` (left out: ${skipped.join(", ")})` : "",
      pdf,
      by,
    );
  }

  /**
   * A deck's slides as `by` draws them from its file: from the PDF saved with
   * it, else made by PowerPoint through the companion (companion.ts
   * officePdf), else in a hidden LibreOffice (documents.ts officeToPdf),
   * at 4K with a thumbnail each, under PowerPoint/<id>/. A slide with a video
   * stays as the app draws it. When the PDF's pages aren't the deck's slides,
   * it says so, and the deck stays as it was.
   */
  async function drawnSlides(
    p: Presentation,
    name: string,
    bytes: Uint8Array,
    pdf?: ArrayBuffer,
    by: Drawer = "LibreOffice",
  ) {
    const d = await import("../../shared/data/documents.ts");
    // quietly: the operator has gone on to other things
    const quiet = () => {};
    const office =
      !pdf && by === "PowerPoint"
        ? await officePdf(name, bytes).catch((e: Error) => {
            console.warn(`PowerPoint couldn't draw ${name}:`, e.message);
            return null;
          })
        : null;
    // PowerPoint unable after all: LibreOffice
    const drew: Drawer = pdf || office ? by : "LibreOffice";
    const made = pdf ?? office ?? (await d.officeToPdf(name, bytes.slice().buffer, quiet));
    const pages = await d.pdfPages(made, quiet, d.SLIDE_WIDTH, d.THUMB_WIDTH);
    if (pages.length !== p.slides.length)
      throw new Error(`${drew} drew ${pages.length} slides, not ${p.slides.length}`);
    const folder = `PowerPoint/${p.id.replace(/[^\w.-]+/g, "-")}`;
    const files: { path: string; bytes: Uint8Array }[] = [];
    const video = (s: PresentationSlide) =>
      [s.background, ...s.texts.map((t) => t.box.fill)].some((f) => f?.kind === "video");
    const slides = p.slides.map((s, i): PresentationSlide => {
      const { drawn: _, ...own } = s;
      if (video(s)) return own;
      const page = pages[i]!;
      const ext = page.type === "image/webp" ? "webp" : "png";
      const [file, thumb] = [
        `${folder}/slide-${i + 1}.${ext}`,
        `${folder}/slide-${i + 1}-small.${ext}`,
      ];
      files.push({ path: file, bytes: page.bytes }, { path: thumb, bytes: page.thumb!.bytes });
      return { ...own, drawn: { file, thumb, width: page.width, height: page.height } };
    });
    return { slides, files, drew };
  }

  // decks drawn in a hidden LibreOffice, one at a time (it takes a few hundred megabytes while it runs)
  const drawing = useRef(Promise.resolve());
  /** A deck drawn by `by` after it is kept (from `pdf` when LibreOffice saved one), unless it changed or went meanwhile. */
  function drawLater(
    p: Presentation,
    name: string,
    bytes: Uint8Array,
    left: string,
    pdf?: ArrayBuffer,
    by: Drawer = "LibreOffice",
  ) {
    drawing.current = drawing.current.then(async () => {
      const drawn = await drawnSlides(p, name, bytes, pdf, by).catch((e: Error) => e.message);
      const now = (await getAll("presentations")).find((x) => x.id === p.id);
      if (
        !now ||
        now.source !== p.source ||
        JSON.stringify(now.slides) !== JSON.stringify(p.slides)
      )
        return;
      if (typeof drawn === "string")
        return setStatus(`"${p.title}" is shown as the app draws it${left}: ${drawn}`);
      await putAll("media", await storeMedia(drawn.files));
      await putAll("presentations", [{ ...now, slides: drawn.slides }]);
      await reload();
      setStatus(`${drawn.drew} drew the slides of "${p.title}"`);
    });
  }

  /** A PowerPoint file as slides to show and edit: its text boxes, pictures and backgrounds; the file is the presentation's own. */
  async function addPptxSlides(name: string, bytes: ArrayBuffer) {
    const id = `pptx:${name}`;
    await saveDeck(
      {
        ...(presentations.find((x) => x.id === id) ?? { id, slides: [], looping: false }),
        title: name.replace(/\.pptx$/i, ""),
      },
      name,
      new Uint8Array(bytes),
      "Added",
    );
  }

  /** Slides made by AI from a document (DocumentSlides.tsx), kept as a PowerPoint file to edit in LibreOffice. */
  async function addDeck(p: Presentation) {
    await saveDeck(p, `${fileName(p.title)}.pptx`, await asPptx(p), "Added");
  }

  async function renamePresentation(p: Presentation, title: string) {
    if (!title.trim() || title.trim() === p.title) return;
    const made = { ...p, title: title.trim() };
    await putAll("presentations", [made]);
    setPresentations((list) =>
      list.map((x) => (x.id === p.id ? made : x)).sort((a, b) => a.title.localeCompare(b.title)),
    );
    setStatus(`Renamed the presentation "${made.title}"`);
  }

  /** A library file saved to the computer, under its own name. */
  async function downloadFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    if (!blob) return setStatus(`"${path.split("/").pop()}" isn't on this computer yet`, "error");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = path.split("/").pop()!;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }

  /** The file a presentation is (its PowerPoint file, or the document its pages show), saved to the computer. */
  const downloadOriginal = (p: Presentation) => p.source && downloadFile(p.source);

  /** Slides and verses by AI (DocumentSlides.tsx) from a library file: a document kept with its pages, or in Media, Documents. */
  async function aiFromFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    if (!blob) return setStatus(`"${path.split("/").pop()}" isn't on this computer yet`, "error");
    setAiDocument({ doc: { name: path.split("/").pop()!, bytes: await blob.arrayBuffer() } });
  }

  /** A kept document imported again: the import dialog asks what to make of it (DocumentImport.tsx). */
  async function importFile(path: string) {
    const record = (await getAll("media")).find((m) => m.path === path);
    const blob = record && (await getFile(record.hash));
    if (!blob) return setStatus(`"${path.split("/").pop()}" isn't on this computer yet`, "error");
    const bytes = await blob.arrayBuffer();
    setDocuments((queue) => [...queue, { name: path.split("/").pop()!, bytes }]);
  }

  async function deleteFile(path: string) {
    const name = path.split("/").pop()!;
    if (!confirm(`Delete "${name}"? It isn't kept anywhere else in the library.`)) return;
    const record = (await getAll("media")).find((m) => m.path === path);
    await remove("media", path);
    if (record) await dropUnusedFiles([record.hash]);
    setFiles((all) => all.filter((f) => f.path !== path));
    setStatus(`Deleted "${name}"`);
  }

  /**
   * Adds pictures and videos to the library, under Images/ and Videos/; returns
   * their paths and a line reporting it. A name already taken by another file
   * gets a number ("Sky (2).jpg"): replacing it would change every theme and
   * schedule item that shows it. The same file under the same name is already here.
   */
  async function addMedia(files: File[]): Promise<{ paths: string[]; report: string }> {
    const have = new Map((await getAll("media")).map((m) => [m.path, m.hash]));
    const paths: string[] = [];
    const problems: string[] = [];
    for (const file of files) {
      const type = mimeOf(file.name);
      const folder = type.startsWith("image/")
        ? "Images"
        : type.startsWith("video/")
          ? "Videos"
          : null;
      if (!folder || !MEDIA_FILES.test(file.name)) {
        problems.push(
          `${file.name}: not a picture or video this app can show (JPEG, PNG, GIF, WebP, SVG; MP4, WebM, MOV)`,
        );
        continue;
      }
      if (file.size > MAX_MEDIA) {
        problems.push(`${file.name}: too large (over 1 GB); make a smaller copy`);
        continue;
      }
      setStatus(`Adding ${file.name}…`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const hash = await putFile(bytes, type);
      const dot = file.name.lastIndexOf(".");
      const [stem, ext] =
        dot > 0 ? [file.name.slice(0, dot), file.name.slice(dot)] : [file.name, ""];
      let path = `${folder}/${file.name}`;
      for (let n = 2; have.has(path) && have.get(path) !== hash; n++)
        path = `${folder}/${stem} (${n})${ext}`;
      if (have.get(path) !== hash) {
        await putAll("media", [{ path, hash, type, size: bytes.length }]);
        have.set(path, hash);
      }
      paths.push(path);
    }
    await reload();
    const pictures = paths.filter((p) => p.startsWith("Images/")).length;
    const videos = paths.length - pictures;
    const added = [
      pictures && `${pictures} ${pictures === 1 ? "picture" : "pictures"}`,
      videos && `${videos} ${videos === 1 ? "video" : "videos"}`,
    ]
      .filter(Boolean)
      .join(" and ");
    return { paths, report: [added && `Added ${added}`, ...problems].filter(Boolean).join("; ") };
  }

  /** Adds pictures and videos and says so; returns their paths. */
  async function uploadMedia(files: File[]): Promise<string[]> {
    const { paths, report } = await addMedia(files);
    setStatus(report, paths.length < files.length ? "error" : "info");
    return paths;
  }

  /** Stores an import; returns the line that reports it. */
  async function store(name: string, imported: EwImport): Promise<string> {
    // Songs and themes edited here win over a later import of the same one.
    const edited = new Set((await getAll("songs")).filter((s) => s.edited).map((s) => s.id));
    const fresh = imported.songs.filter((s) => !edited.has(s.id));
    const kept = imported.songs.length - fresh.length;
    await putAll("songs", fresh);
    const editedThemes = new Set((await getAll("themes")).filter((t) => t.edited).map((t) => t.id));
    await putAll(
      "themes",
      imported.themes.filter((t) => !editedThemes.has(t.id)),
    );
    await putAll("presentations", imported.presentations);
    await putAll("media", await storeMedia(imported.media));
    return `${name}: ${imported.songs.length} songs${kept ? ` (${kept} edited here kept)` : ""}, ${imported.themes.length} themes, ${imported.presentations.length} presentations, ${imported.media.length} media files`;
  }

  // ---- songs

  async function saveSong(song: Song) {
    await putAll("songs", [song]);
    setSongs((list) =>
      [...list.filter((s) => s.id !== song.id), song].sort((a, b) =>
        a.title.localeCompare(b.title),
      ),
    );
    // schedule items show the song's title
    if (
      schedule.items.some(
        (x) => x.type === "song" && x.songId === song.id && x.title !== song.title,
      )
    )
      saveSchedule({
        ...schedule,
        items: schedule.items.map((x) =>
          x.type === "song" && x.songId === song.id ? { ...x, title: song.title } : x,
        ),
      });
    setEditing(null);
    setStatus(`Saved "${song.title}"`);
  }

  // ---- themes

  async function saveTheme(theme: Theme) {
    await putAll("themes", [theme]);
    setThemes((list) =>
      list.some((t) => t.id === theme.id)
        ? list.map((t) => (t.id === theme.id ? theme : t))
        : [...list, theme],
    );
    setEditingTheme(null);
    setStatus(
      theme.kind === "presentation"
        ? `Saved the template "${theme.title}"`
        : `Saved theme "${theme.title}"`,
    );
  }

  /** The templates to choose from: the built-in ones, then the library's. */
  const templates = useMemo(() => themesOf("presentation", themes), [themes]);

  /**
   * A template from a presentation's look (a church's own PowerPoint), opened
   * in LibreOffice to finish before it is kept. A background picture of the
   * presentation's own is kept under Images/ too, so the template keeps it
   * when the presentation is deleted.
   */
  async function templateFromPresentation(p: Presentation) {
    const t = templateFromSlides(p, `theme-${crypto.randomUUID()}`);
    if (!t) return;
    const bg = t.look!.background;
    if (bg && (bg.kind === "image" || bg.kind === "video") && !/^(Images|Videos)\//.test(bg.file)) {
      const record = (await getAll("media")).find((m) => m.path === bg.file);
      if (record) {
        const ext = bg.file.split(".").pop();
        const taken = new Set(media);
        let path = `${bg.kind === "image" ? "Images" : "Videos"}/${p.title} background.${ext}`;
        for (let n = 2; taken.has(path); n++)
          path = path.replace(/( \(\d+\))?\.[^.]+$/, ` (${n}).${ext}`);
        await putAll("media", [{ ...record, path }]);
        setMedia((all) => [...all, path].sort());
        const look = { ...t.look!, background: { ...bg, file: path } };
        Object.assign(t, { look, background: look.background });
      }
    }
    await editTemplate(t, true);
  }

  // ---- slide templates, as files edited in LibreOffice (core/templateFile.ts)

  /**
   * A template, open in LibreOffice: its file, or for one never edited there
   * (a built-in one, the AI's) its file as written from its design. `isNew`,
   * it is kept only when saved.
   */
  async function editTemplate(t: Theme, isNew = false) {
    // one made before designs (EasyWorship's) is its look's
    const base = t.look || t.frames ? t : { ...t, look: lookOfTemplate(t) };
    const background = base.look?.background?.kind === "image" ? [base.look.background.file] : [];
    const bytes = t.file
      ? await libraryFile(t.file)
      : templateFileOf(base, await picturesOf([...templateFiles(base), ...background]));
    if (!bytes)
      return setStatus(`The file of the template "${t.title}" isn't on this computer yet`, "error");
    const name = `${fileName(t.title)}.pptx`;
    setEditingFile({
      title: t.title,
      name,
      bytes: bytes.slice().buffer,
      isNew,
      save: (file) => saveTemplateFile(base, new Uint8Array(file)),
    });
  }

  /** A new template: a copy of the default one, open in LibreOffice, kept when saved. */
  async function newTemplate() {
    const taken = new Set(templates.map((t) => t.title));
    let title = "New template";
    for (let n = 2; taken.has(title); n++) title = `New template ${n}`;
    const from = templateOf(settings.presentationTemplateId, themes);
    await editTemplate(
      { ...structuredClone(from), id: `theme-${crypto.randomUUID()}`, title, edited: true },
      true,
    );
  }

  /**
   * A template's file as saved in LibreOffice, kept under Templates/<id>/,
   * and its frames read from it; a box an example lost is the template's
   * own again, and said so.
   */
  async function saveTemplateFile(t: Theme, bytes: Uint8Array) {
    const stored = new Set((await getAll("media")).map((m) => m.path));
    const { frames, fallbacks, media } = framesFromFile(bytes, t, (path) => stored.has(path));
    const file = `Templates/${t.id.replace(/[^\w.-]+/g, "-")}/template.pptx`;
    await putAll("media", await storeMedia([...media, { path: file, bytes }]));
    const made: Theme = { ...t, file, frames, background: frames.point.background, edited: true };
    const before = themes.find((x) => x.id === t.id);
    await putAll("themes", [made]);
    setThemes((list) => (before ? list.map((x) => (x.id === t.id ? made : x)) : [...list, made]));
    if (before) await dropTemplateFiles(before, [made]);
    const lost = fallbacks.map((l) => DESIGN_LAYOUTS.find((d) => d.id === l)!.title.toLowerCase());
    setStatus(
      `${templates.some((x) => x.id === t.id) ? "Saved" : "Added"} the template "${t.title}"${lost.length ? `. A box was missing on the ${lost.join(", ")} ${lost.length === 1 ? "example" : "examples"}: those slides keep the template's earlier one` : ""}`,
      lost.length ? "error" : "info",
    );
  }

  async function renameTemplate(t: Theme, title: string) {
    if (!title.trim() || title.trim() === t.title) return;
    await saveTheme({ ...t, title: title.trim(), edited: true });
  }

  /** Removes the files only template `t` kept, not those another template, one of `kept`, or a presentation uses. */
  async function dropTemplateFiles(t: Theme, kept: Theme[] = []) {
    const others = new Set([
      ...[...themes.filter((x) => x.id !== t.id), ...kept].flatMap(templateFiles),
      ...presentations.flatMap(presentationFiles),
    ]);
    const stored = new Map((await getAll("media")).map((m) => [m.path, m.hash]));
    const own = [...new Set(templateFiles(t))].filter(
      (f) => f.startsWith("Templates/") && !others.has(f) && stored.has(f),
    );
    for (const f of own) await remove("media", f);
    await dropUnusedFiles(own.map((f) => stored.get(f)!));
  }

  async function deleteTheme(theme: Theme) {
    await remove("themes", theme.id);
    setThemes((list) => list.filter((t) => t.id !== theme.id));
    await dropTemplateFiles(theme);
    // a built-in one is back as it came, and stays wherever it was used
    if (isBuiltIn(theme)) return setStatus(`Reset "${theme.title}" to the original`);
    // whatever used it falls back to the default theme of its kind
    if (
      settings.songThemeId === theme.id ||
      settings.scriptureThemeId === theme.id ||
      settings.presentationTemplateId === theme.id
    )
      saveSettings({
        ...settings,
        songThemeId: settings.songThemeId === theme.id ? undefined : settings.songThemeId,
        scriptureThemeId:
          settings.scriptureThemeId === theme.id ? undefined : settings.scriptureThemeId,
        presentationTemplateId:
          settings.presentationTemplateId === theme.id
            ? undefined
            : settings.presentationTemplateId,
      });
    setEditingTheme(null);
    setStatus(
      theme.kind === "presentation"
        ? `Deleted the template "${theme.title}"`
        : `Deleted theme "${theme.title}"`,
    );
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

  // ---- links: videos and pages on other sites, and files to download from them

  /** Keeps a video or page link in the library; returns its record. */
  async function addLink(url: string, title: string): Promise<StoredMedia | null> {
    const embed = embedOf(url);
    if (!embed) return null;
    const info = embed.thumbnail ? {} : await linkInfo(url);
    const record: StoredMedia = {
      path: `Links/${crypto.randomUUID()}`,
      hash: "",
      type: "text/uri-list",
      size: 0,
      url,
      title: title.trim() || embed.site,
      site: embed.site,
      ...(info.thumbnail ? { thumbnail: info.thumbnail } : {}),
    };
    await putAll("media", [record]);
    await reload();
    setStatus(`Added the link "${record.title}"`);
    return record;
  }

  /** A link's schedule item. */
  const linkItem = (l: StoredMedia): NewScheduleItem => ({
    type: "embed",
    url: l.url!,
    title: l.title ?? l.site ?? "Link",
    ...(l.thumbnail ? { thumbnail: l.thumbnail } : {}),
  });

  /** A picture or video at a link, fetched through the server and kept in the library like one added from the computer. */
  async function downloadLink(url: string): Promise<string | null> {
    setStatus("Downloading…");
    try {
      const blob = await fetchLink(url);
      const name = decodeURIComponent(new URL(url).pathname.split("/").pop() || "download");
      const { paths, report } = await addMedia([new File([blob], name, { type: blob.type })]);
      setStatus(report, paths.length ? "info" : "error");
      return paths[0] ?? null;
    } catch (e) {
      const why = (e as Error).message.replace(/^fetch: \d+\s*/, "");
      setStatus(
        why ? `Couldn't download it: ${why}` : "Sign in to an account to download links.",
        "error",
      );
      return null;
    }
  }

  async function deleteLink(l: StoredMedia) {
    const uses = (x: ScheduleItem) => x.type === "embed" && x.url === l.url;
    if (!confirm(`Delete the link "${l.title}"?${liveNote(uses)}${scheduleUses(uses)}`)) return;
    takeOff(uses);
    await remove("media", l.path);
    setLinks((all) => all.filter((x) => x.path !== l.path));
    setStatus(`Deleted the link "${l.title}"`);
  }

  // ---- deleting from the library

  /** Where the schedules use something: "2 schedules", for a confirmation. */
  const scheduleUses = (uses: (x: ScheduleItem) => boolean) => {
    const n = docs("schedules").filter((s) => s.items.some(uses)).length;
    return n
      ? ` It is in ${n === 1 ? "a schedule" : `${n} schedules`}, which will show it as missing.`
      : "";
  };
  /** Something deleted while it is live is taken off the output: the confirmation says so. */
  const liveNote = (uses: (x: ScheduleItem) => boolean) =>
    live && uses(live.item)
      ? " It is live: deleting it takes it off the output."
      : Object.values(tabs.shown).some((x) => uses(x.item))
        ? " It is in one of Live's tabs: deleting it closes that tab."
        : "";
  // out of every tab it is in, not only the one on the output (Back would bring it back)
  const takeOff = (uses: (x: ScheduleItem) => boolean) =>
    setTabs((t) => mapLive(t, (x) => (uses(x.item) ? null : x)));

  async function deleteSongs(list: Song[]) {
    const ids = new Set(list.map((s) => s.id));
    const uses = (x: ScheduleItem) => x.type === "song" && ids.has(x.songId);
    if (!list.length) return;
    const what = list.length === 1 ? `"${list[0]!.title}"` : `${list.length} songs`;
    if (!confirm(`Delete ${what}?${liveNote(uses)}${scheduleUses(uses)}`)) return;
    takeOff(uses);
    for (const s of list) await remove("songs", s.id);
    for (const c of docs("collections"))
      if (c.songIds.some((id) => ids.has(id)))
        putDoc("collections", c.id, { ...c, songIds: c.songIds.filter((id) => !ids.has(id)) });
    setCollections(docs("collections"));
    setSongs((all) => all.filter((s) => !ids.has(s.id)));
    if (preview && uses(preview.item)) setPreview(null);
    if (editing && ids.has(editing.song.id)) setEditing(null);
    setStatus(`Deleted ${what}`);
  }

  /**
   * Removes the files only `p` used (its pictures, pages and original), not the
   * media tab's, nor any another presentation, or one of `kept`, uses.
   */
  async function dropFilesOf(p: Presentation, kept: Presentation[] = []) {
    const others = new Set([
      ...[...presentations.filter((x) => x.id !== p.id), ...kept].flatMap(presentationFiles),
      ...themes.flatMap(templateFiles),
    ]);
    const stored = new Map((await getAll("media")).map((m) => [m.path, m.hash]));
    const own = [...new Set(presentationFiles(p))].filter(
      (f) => !/^(Images|Videos)\//.test(f) && !others.has(f) && stored.has(f),
    );
    for (const f of own) await remove("media", f);
    await dropUnusedFiles(own.map((f) => stored.get(f)!));
  }

  const presentationUses = (p: Presentation) => (x: ScheduleItem) =>
    x.type === "presentation" && x.presentationId === p.id;
  /** What deleting a presentation would also do: take it off the output, leave schedules without it. */
  const deleteNotes = (p: Presentation) =>
    `${liveNote(presentationUses(p))}${scheduleUses(presentationUses(p))}`.trim();

  /**
   * Deletes a presentation, as asked (DeletePresentation.tsx): its file, the
   * document or PowerPoint file it was made from, is kept in Media,
   * Documents, when `keepFile`; else it goes with it.
   */
  async function deletePresentation(p: Presentation, keepFile: boolean) {
    const uses = presentationUses(p);
    setDeleting(null);
    takeOff(uses);
    let kept = "";
    const record =
      keepFile && p.source ? (await getAll("media")).find((m) => m.path === p.source) : undefined;
    if (record) {
      // under its own name; a name taken by another kept file gets a number
      const name = p.source!.split("/").pop()!;
      const taken = new Set(files.map((f) => f.path));
      let path = `Files/${name}`;
      for (let n = 2; taken.has(path); n++)
        path = `Files/${name.replace(/(\.[^.]+)?$/, ` (${n})$1`)}`;
      await putAll("media", [{ ...record, path }]);
      kept = path.split("/").pop()!;
    }
    await remove("presentations", p.id);
    await dropFilesOf(p);
    setPresentations((all) => all.filter((x) => x.id !== p.id));
    if (preview && uses(preview.item)) setPreview(null);
    if (kept) await reload();
    setStatus(
      kept
        ? `Deleted the presentation "${p.title}"; "${kept}" is kept in Media, under Documents`
        : `Deleted the presentation "${p.title}"`,
    );
  }

  async function deleteBible(id: string) {
    const bible = bibles.get(id);
    const record = (await getAll("bibles")).find((b) => b.id === id);
    if (!bible || !record) return;
    const uses = (x: ScheduleItem) => x.type === "scripture" && x.bibleId === id;
    if (!confirm(`Delete the Bible "${bible.name}"?${liveNote(uses)}${scheduleUses(uses)}`)) return;
    takeOff(uses);
    await remove("bibles", id);
    await dropUnusedFiles([record.hash]);
    setBibles((all) => new Map([...all].filter(([k]) => k !== id)));
    if (settings.bibleId === id) saveSettings({ ...settings, bibleId: undefined });
    if (preview && uses(preview.item)) setPreview(null);
    setStatus(`Deleted the Bible "${bible.name}"`);
  }

  async function deleteMedia(path: string) {
    const name = path.split("/").pop()!;
    const uses = (x: ScheduleItem) => x.type === "media" && x.path === path;
    const background = (t: Theme | null) =>
      (t?.background?.kind === "image" || t?.background?.kind === "video") &&
      t.background.file === path;
    // shown, or the background of what is shown
    const onLive = (x: ScheduleItem) => uses(x) || background(themeOf(x));
    const inThemes = themes.filter(background).map((t) => `"${t.title}"`);
    const notes = [
      inThemes.length &&
        ` It is the background of ${inThemes.length === 1 ? "the theme" : "the themes"} ${inThemes.join(", ")}, which will have none.`,
      settings.logo === path && " It is the logo.",
      liveNote(onLive),
      scheduleUses(uses),
    ]
      .filter(Boolean)
      .join("");
    if (!confirm(`Delete "${name}"?${notes}`)) return;
    takeOff(onLive);
    const record = (await getAll("media")).find((m) => m.path === path);
    await remove("media", path);
    forgetMediaUrl(path);
    if (record) await dropUnusedFiles([record.hash]);
    if (settings.logo === path) saveSettings({ ...settings, logo: undefined });
    setMedia((all) => all.filter((m) => m !== path));
    if (preview && uses(preview.item)) setPreview(null);
    setStatus(`Deleted "${name}"`);
  }

  /** An EasyWorship profile folder, e.g. /Users/Shared/Softouch/Easyworship/Default on a Mac. */
  async function importProfile(list: FileList) {
    const SQL = await sqlJs();
    const wanted = Array.from(list).filter(
      (f) =>
        /\/Data\/(Songs|SongWords|PresentationLayouts)\.db$/.test(f.webkitRelativePath) ||
        /\/Resources\/(Images|Videos)\//.test(f.webkitRelativePath),
    );
    const folder = list[0]?.webkitRelativePath.split("/")[0] ?? "folder";
    if (!wanted.some((f) => f.name === "Songs.db"))
      return setStatus(
        `${folder}: no EasyWorship databases found (pick the profile folder, e.g. Easyworship/Default)`,
        "error",
      );
    setStatus(`Importing ${folder}…`);
    const files: Record<string, Uint8Array> = {};
    for (const f of wanted) files[f.webkitRelativePath] = new Uint8Array(await f.arrayBuffer());
    const done = await store(folder, readEwFiles(files, SQL));
    await reload();
    setStatus(done);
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

  // ---- slides and themes for an item

  const currentSlides = useCallback(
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
          return bible && passage
            ? scriptureSlides(passageVerses(passage, bible.bookVerses), bible.books, bible.abbrev)
            : [];
        }
        case "media":
          return [mediaSlide(item.path)];
        case "presentation": {
          const p = presentations.find((x) => x.id === item.presentationId);
          return p ? presentationSlides(p) : [];
        }
        case "embed":
          return [embedSlide(item.url, item.title, item.thumbnail)];
        // a type from a newer version: nothing this one can show
        default:
          return [];
      }
    },
    [songs, bibles, presentations],
  );

  /** An item's slides; one from the history whose song, passage or file is gone shows the words it showed then. */
  const slidesOf = useCallback(
    (item: ScheduleItem | undefined): SlideContent[] => {
      const now = currentSlides(item);
      if (now.length || !item?.id.startsWith("history:")) return now;
      const entry = history.find((e) => `history:${e.id}` === item.id);
      return entry
        ? entry.slides.map((s) => ({ label: s.label, lines: s.lines, caption: s.caption }))
        : [];
    },
    [currentSlides, history],
  );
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

  const themeOf = useCallback(
    (item: ScheduleItem | undefined): Theme | null => {
      if (!item) return null;
      const kind = item.type === "scripture" ? "scripture" : "song";
      const id =
        item.themeId ?? (kind === "song" ? settings.songThemeId : settings.scriptureThemeId);
      return themes.find((t) => t.id === id) ?? themesOf(kind, themes)[0]!;
    },
    [themes, settings],
  );

  const songOf = (item: ScheduleItem | undefined) =>
    item?.type === "song" ? songs.find((s) => s.id === item.songId) : undefined;
  const previewSong = songOf(preview?.item);
  const previewPresentation =
    preview?.item.type === "presentation"
      ? presentations.find(
          (p) => p.id === (preview.item as { presentationId: string }).presentationId,
        )
      : undefined;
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
  const saveSettings = (next: Settings) => {
    setSettings(next);
    storeSettings(next);
  };
  /** The default Bible's abbreviation: the one chosen, while there; else the first. */
  const defaultBible =
    settings.bibleId && bibles.has(settings.bibleId)
      ? settings.bibleId
      : [...bibles.keys()].sort()[0];

  // ---- live output

  // Black, Clear and Logo are toggles: they stay on while slides change underneath.
  /**
   * Something taken live by the operator. The output window opens with it, and
   * the stage display when asked (Settings, Screens): in a browser only while
   * the click or key still counts, as pop-ups need one.
   */
  const goLive = (item: ScheduleItem, index: number) => {
    if (passive) return;
    setLive({ item, index });
    if (!desktop && !navigator.userActivation?.isActive) return;
    const d = device();
    for (const kind of ["output", "stage"] as const)
      if (
        (kind === "output" ? d.outputOnLive !== false : d.stageOnLive) &&
        popups.current[kind]?.closed !== false
      )
        void openWindow(kind);
  };

  /** What Back goes to: the tab on the output before, with what it shows. */
  const backTo = previousLive(tabs) ? tabs.shown[previousLive(tabs)!] : undefined;
  /** Back to the tab on the output before (Backspace, the phone remote's Back), as it was left. */
  // (none of Live's own controls in a window another presents for: what it shows is that one's)
  const back = () => {
    if (passive) return;
    setResumed(true);
    setTabs(backLive);
  };
  /** A tab with something in it on the output, as it was left. */
  const switchTab = (tab: LiveTab) => {
    if (passive) return;
    setResumed(true);
    setTabs((t) => switchLive(t, tab));
  };
  /** A tab emptied (its × in Live): the one before it goes on the output if it was there. */
  const closeTab = (tab: LiveTab) => {
    if (passive) return;
    setResumed(true);
    setTabs((t) => closeLive(t, tab));
  };

  /** Through the live item's slides, and past its end or start into the next or previous item. */
  const move = useCallback(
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

  // ---- a PowerPoint presentation played by LibreOffice on the output (output/Slideshow.tsx)

  /** A presentation the output can play as its PowerPoint file's slideshow: one whose every slide LibreOffice drew from it. */
  const slideshowOf = (
    item: ScheduleItem | undefined,
  ): { file: string; count: number } | undefined => {
    if (item?.type !== "presentation" || device().liveSlideshows === false) return;
    const p = presentations.find((x) => x.id === item.presentationId);
    if (
      !p?.source?.toLowerCase().endsWith(".pptx") ||
      !p.slides.length ||
      !p.slides.every((s) => s.drawn)
    )
      return;
    return { file: p.source, count: p.slides.length };
  };
  /** The presentation file the output has open and plays, as it last said. */
  const [playing, setPlaying] = useState<string | null>(null);
  /** A click sent to the output's slideshow, not answered yet: done the app's way if it isn't soon. */
  const asked = useRef<{ by: number; timer: number } | null>(null);
  const liveShow = live && mode === "normal" ? slideshowOf(live.item) : undefined;
  const liveShowFile = useRef<string | undefined>(undefined);
  liveShowFile.current = liveShow?.file;
  /** Where the output's slideshow said a click took it (its slide, the clicks played on it): for its tab's label. */
  const [showAt, setShowAt] = useState<{ file: string; index: number; click: number } | null>(null);

  /**
   * Next and Previous: the live presentation's own clicks when the output plays
   * it (its animations; it says where it is then), else the next or previous
   * slide.
   */
  const step = (by: number) => {
    if (passive) return;
    if (!liveShow || playing !== liveShow.file) return move(by);
    if (asked.current) return;
    bus.postMessage({
      type: "show-step",
      file: liveShow.file,
      action: by > 0 ? "next" : "prev",
    } satisfies BusMessage);
    const file = liveShow.file;
    asked.current = {
      by,
      timer: window.setTimeout(() => {
        asked.current = null;
        setPlaying(null);
        // (another tab on the output meanwhile: the click was for this one, not that)
        if (liveShowFile.current === file) move(by);
      }, 3000),
    };
  };

  /** What the output says of its slideshow: ready or not, and where a click took it. */
  const onShow = useRef<(m: Extract<BusMessage, { type: "show" }>) => void>(() => {});
  onShow.current = (m) => {
    if (m.index === undefined && !m.past)
      return setPlaying(m.ready ? m.file : (current) => (current === m.file ? null : current));
    const by = asked.current?.by ?? 1;
    if (asked.current) clearTimeout(asked.current.timer);
    asked.current = null;
    if (m.ready && m.index !== undefined && m.click !== undefined)
      setShowAt({ file: m.file, index: m.index, click: m.click });
    // an answer for a presentation no longer on the output (its tab left meanwhile): nothing to move
    if (liveShow?.file !== m.file) return void (m.ready || setPlaying(null));
    if (!m.ready) {
      setPlaying(null);
      return move(by);
    }
    if (m.past) return move(m.past === "end" ? 1 : -1);
    // an answer that came after the wait for it ran out: the output plays it after all, and is followed again
    setPlaying(m.file);
    if (live && liveShow?.file === m.file && m.index! >= 0 && m.index! < liveSlides.length)
      setLive({ ...live, index: m.index! });
  };

  const toggle = (m: OutputMode) => passive || setMode((current) => (current === m ? "normal" : m));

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
    // (the presenting window's to do: the others are shown it)
    if (passive || !live || !advanceMs || mode !== "normal") return;
    const loops =
      live.item.type === "presentation" &&
      presentations.find(
        (p) => live.item.type === "presentation" && p.id === live.item.presentationId,
      )?.looping;
    const next = liveIndex + 1 < liveSlides.length ? liveIndex + 1 : loops ? 0 : -1;
    if (next < 0) return;
    const timer = setTimeout(() => setLive({ ...live, index: next }), advanceMs);
    return () => clearTimeout(timer);
  }, [live, liveIndex, advanceMs, mode, passive]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- history: what went live, with what it showed then (core/history.ts)

  /**
   * One entry while the same thing stays in its tab of Live (core/history.ts contentKey), through all its
   * slides, and through other tabs going on the output meanwhile (a verse in the middle of the sermon): written
   * when it goes live, when a slide is shown for the first time, and when it leaves its tab. Taken live again
   * after something else in its tab, it is a new entry.
   */
  // (`deleted`: the operator deleted its entry while it was live; writes still on their way check it as they run)
  type Showing = { key: string; entry: HistoryEntry; written: Promise<void>; deleted?: boolean };
  const showings = useRef<Partial<Record<LiveTab, Showing>>>({});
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

  // a live video (Media's, or another site's) starts playing, with sound, when it goes live; Live's media controls
  // play, pause, seek and mute it, and the output says where it is (MediaPlayback.ts)
  const liveSlideNow = liveSlides[Math.max(0, live?.index ?? 0)];
  const liveMedia: { key: string; kind: "video" | "embed" } | undefined = !live
    ? undefined
    : liveSlideNow?.embed
      ? { key: liveSlideNow.embed.url, kind: "embed" }
      : liveSlideNow?.media?.kind === "video"
        ? { key: liveSlideNow.media.file, kind: "video" }
        : undefined;
  const [mediaPlaying, setMediaPlaying] = useState(true);
  const [mediaMuted, setMediaMuted] = useState(false);
  const [soundAsk, setSoundAsk] = useState(0);
  /** Sound on: asked again even if it's already wanted, as the output's browser may have refused it. */
  const askSound = () => {
    setMediaMuted(false);
    setSoundAsk((n) => n + 1);
  };
  const [mediaReport, setMediaReport] = useState<
    | (import("../../shared/slides/MediaPlayback.ts").MediaReport & { key: string; when: number })
    | undefined
  >();
  useEffect(() => {
    setMediaPlaying(true);
    setMediaMuted(false);
    setMediaReport(undefined);
  }, [live?.item.id, liveMedia?.key]);
  const mediaKeyRef = useRef(liveMedia?.key);
  mediaKeyRef.current = liveMedia?.key;
  /** The live video to these seconds. */
  const seekMedia = (to: number) => {
    if (passive || !liveMedia) return;
    bus.postMessage({ type: "media-seek", key: liveMedia.key, to } satisfies BusMessage);
    setMediaReport((r) => r && { ...r, at: to, when: Date.now() });
  };

  // a document's page, scrolled and zoomed under Live (core/pages.ts); each page starts full width, at its top
  const [pageView, setPageView] = useState<PageView>(PAGE_VIEW);
  const livePage =
    mode === "normal" || mode === "clear" ? liveSlides[liveIndex]?.custom?.page : undefined;
  useEffect(() => setPageView(PAGE_VIEW), [live?.item.id, liveIndex]);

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
    mediaPlaying,
    mediaMuted,
    mediaSoundAsk: soundAsk,
    ...(livePage ? { pageView } : {}),
    ...(live && slideshowOf(live.item)
      ? { show: { ...slideshowOf(live.item)!, index: liveIndex } }
      : {}),
    ...(heldShow() ? { held: heldShow() } : nextShow() ? { showNext: nextShow() } : {}),
    ...(resumed ? { resume: true } : {}),
  };
  /** The presentation in the Presentations tab while another tab is on the output: its slideshow kept where it was, to go back to. */
  function heldShow() {
    const x = tabs.active !== "presentations" ? tabs.shown.presentations : undefined;
    const s = x && slideshowOf(x.item);
    return s ? { ...s, index: Math.min(x.index, s.count - 1) } : undefined;
  }
  /** The presentation for the output to have ready: in Preview, or next in the schedule, if not the live one. */
  function nextShow() {
    const at = live ? schedule.items.findIndex((x) => x.id === live.item.id) : -1;
    const next =
      slideshowOf(preview?.item) ?? slideshowOf(at >= 0 ? schedule.items[at + 1] : undefined);
    return next && next.file !== (live && slideshowOf(live.item)?.file) ? next : undefined;
  }
  const liveRef = useRef(liveState);
  liveRef.current = liveState;
  const bus = useMemo(outputBus, []);

  useEffect(() => {
    if (passive) return;
    bus.postMessage({ type: "live", state: liveState } satisfies BusMessage);
  }, [bus, passive, JSON.stringify(liveState)]); // eslint-disable-line react-hooks/exhaustive-deps

  // the presenting window tells the others what's live (and the History entries it has open), as it changes
  // (each History entry open, without its write on its way: a promise doesn't cross windows)
  const operatorNote = () =>
    ({
      type: "operator",
      tabs,
      mode,
      showings: Object.fromEntries(
        Object.entries(showings.current).map(([tab, s]) => [tab, { key: s!.key, entry: s!.entry }]),
      ),
    }) satisfies BusMessage;
  const operatorNoteRef = useRef(operatorNote);
  operatorNoteRef.current = operatorNote;
  useEffect(() => {
    if (passive) return;
    bus.postMessage(operatorNote());
  }, [bus, passive, tabs, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  // one opened (or not presenting) asks
  useEffect(() => {
    if (!planner && !presenting) bus.postMessage({ type: "operator-hello" } satisfies BusMessage);
  }, [bus, planner, presenting]);
  const passiveRef = useRef(passive);
  passiveRef.current = passive;

  useEffect(() => {
    bus.onmessage = (e: MessageEvent<BusMessage>) => {
      if (planner) return;
      // another window presents: show what it shows, to take over from there
      if (e.data.type === "operator") {
        if (!passiveRef.current) return;
        setTabs(e.data.tabs as LiveTabsState<Shown>);
        setMode(e.data.mode);
        const open = e.data.showings as Record<string, { key: string; entry: HistoryEntry }>;
        showings.current = Object.fromEntries(
          Object.entries(open).map(([tab, s]) => [tab, { ...s, written: Promise.resolve() }]),
        );
        return;
      }
      if (passiveRef.current) return;
      if (e.data.type === "operator-hello") return void bus.postMessage(operatorNoteRef.current());
      if (e.data.type === "hello") {
        // an output (re)opened: it plays no slideshow yet
        setPlaying(null);
        bus.postMessage({ type: "live", state: liveRef.current } satisfies BusMessage);
      } else if (e.data.type === "show") onShow.current(e.data);
      else if (e.data.type === "media" && e.data.key === mediaKeyRef.current) {
        const { type: _, ...r } = e.data;
        setMediaReport({ ...r, when: Date.now() });
      }
    };
  }, [bus]);

  // The button last pressed with the mouse or a finger. It keeps the focus, but
  // Enter and Space should then drive Live, not press it again. (:focus-visible
  // can't tell: Chrome sets it on any key pressed while a button has the focus.)
  const clicked = useRef<Element | null>(null);
  useEffect(() => {
    const onPointer = (e: PointerEvent) =>
      (clicked.current = e.target instanceof Element ? e.target.closest("button") : null);
    addEventListener("pointerdown", onPointer, true);
    return () => removeEventListener("pointerdown", onPointer, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") clicked.current = null;
      const t = e.target;
      // they work while an editor is open too, except while typing in one of its fields
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLElement && t.isContentEditable) ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      const key = e.key.toLowerCase();
      // a menu's own keys (it handles them first), and Enter or Space on a button
      // reached with the keyboard (not one just clicked: clicking focuses it too)
      if (e.defaultPrevented || (t instanceof Element && t.closest('[role="menu"]'))) return;
      // the planner has no Live, and so no shortcuts; nor a window another presents for
      if (passive) return;
      if (
        (key === "enter" || key === " ") &&
        t instanceof HTMLButtonElement &&
        t !== clicked.current
      )
        return;
      if (["arrowright", "arrowdown", "pagedown", " "].includes(key)) step(1);
      else if (["arrowleft", "arrowup", "pageup"].includes(key)) step(-1);
      else if (key === "b") toggle("black");
      else if (key === "c") toggle("clear");
      else if (key === "l") {
        toggle("logo");
        if (!settings.logo && mode !== "logo")
          setStatus(
            "No logo chosen yet: the output shows black. Choose one in Settings, under Logo.",
            "error",
          );
      } else if (key === "enter" && preview) goLive(preview.item, preview.index);
      else if (key === "backspace") back();
      // 1, 2, 3 (4): Live's tabs, in their order
      else if (/^[1-9]$/.test(key) && liveTabs(grouping)[Number(key) - 1])
        switchTab(liveTabs(grouping)[Number(key) - 1]!);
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
    if (passive) return;
    // one already open is brought forward, not reloaded (that would restart its video)
    const current = popups.current[kind];
    if (current && !current.closed) return current.focus();
    const choice = kind === "output" ? device().outputScreen : device().stageScreen;
    let w: Window | null;
    if (desktop) {
      // the desktop app places it (apps/desktop/main.js), told the choice in the address
      w = open(
        `${kind}.html${choice ? `?screen=${encodeURIComponent(choice)}` : ""}`,
        `presenter-${kind}`,
        "popup,width=960,height=540",
      );
    } else if (!canPlace() || (!severalScreens() && !choice)) {
      // nowhere else to put it, and no screen chosen: opened at once, while the click still
      // counts (Safari and Firefox block a pop-up opened after an await)
      w = open(`${kind}.html`, `presenter-${kind}`, "popup,width=960,height=540");
    } else {
      // the browser asks the operator once, and only when there is another screen to use
      const target = placementOf(kind, await getScreens(true));
      w = target
        ? open(
            `${kind}.html#fill`,
            `presenter-${kind}`,
            `popup,fullscreen,left=${target.left},top=${target.top},width=${target.width},height=${target.height}`,
          )
        : open(`${kind}.html`, `presenter-${kind}`, "popup,width=960,height=540");
    }
    if (!w)
      return setStatus(
        `The browser blocked the ${kind === "output" ? "output" : "stage display"} window. Press the button again, or allow pop-ups for this site.`,
        "error",
      );
    popups.current[kind] = w;
    setOpenWindows((o) => ({ ...o, [kind]: true }));
  }
  // closing the tab or the browser while something is live, or the output is open, asks first
  // (the browser's own "Leave site?"; the desktop app asks in main.js)
  const onAir = Boolean(live) || openWindows.output;
  useEffect(() => {
    if (!onAir) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [onAir]);

  /** The Output and Stage buttons: an open window is closed (what is live stays live), else opened. */
  function toggleWindow(kind: "output" | "stage") {
    const current = popups.current[kind];
    if (!current || current.closed) return void openWindow(kind);
    current.close();
    setOpenWindows((o) => ({ ...o, [kind]: false }));
  }
  // a closed window is noticed within a second (there is no event for it)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = {
        output: popups.current.output?.closed === false,
        stage: popups.current.stage?.closed === false,
      };
      setOpenWindows((w) => (w.output === now.output && w.stage === now.stage ? w : now));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return {
    songs,
    themes,
    presentations,
    media,
    bibles,
    schedule,
    schedules,
    collections,
    saveCollection,
    deleteCollection,
    settings,
    toast,
    setToast,
    preview,
    setPreview,
    live,
    /** A slide of what's live picked (Live's thumbnails); nothing in a window another presents for. */
    setLive: (x: Shown | null) => passive || setLive(x),
    tabs,
    grouping,
    back,
    backTo,
    switchTab,
    closeTab,
    showAt,
    slideshowOf,
    mode,
    toggle,
    editing,
    setEditing,
    editingTheme,
    setEditingTheme,
    editPresentation,
    drawPresentation,
    editingFile,
    officeApps,
    setEditingFile,
    editTemplate,
    newTemplate,
    renameTemplate,
    newPresentation,
    renamePresentation,
    addDeck,
    templates,
    templateFromPresentation,
    aiTemplateOpen,
    setAiTemplateOpen,
    alerts,
    setAlerts,
    alertsOpen,
    setAlertsOpen,
    drafts,
    setDrafts,
    stageMessage,
    setStageMessage,
    timerEndsAt,
    setTimerEndsAt,
    remoteOpen,
    setRemoteOpen,
    helpOpen,
    setHelpOpen,
    settingsOpen,
    setSettingsOpen,
    history,
    historyItem,
    deleteHistory,
    currentSlides,
    openWindows,
    openWindow,
    toggleWindow,
    importFiles,
    importProfile,
    saveSong,
    saveTheme,
    deleteTheme,
    uploadMedia,
    deleteSongs,
    deletePresentation,
    deleteBible,
    deleteMedia,
    documents,
    setDocuments,
    importLyricSheets,
    addDocumentSongs,
    addDocumentPresentation,
    addPages,
    addPptxSlides,
    downloadOriginal,
    files,
    downloadFile,
    importFile,
    deleteFile,
    deleting,
    setDeleting,
    deleteNotes,
    aiFromFile,
    links,
    addLink,
    linkItem,
    downloadLink,
    deleteLink,
    /** The live video, if one is up (a file of Media's, or a site's address), and its playback (MediaPlayback.ts). */
    liveMedia,
    mediaPlaying,
    setMediaPlaying,
    mediaMuted,
    setMediaMuted,
    askSound,
    mediaReport,
    seekMedia,
    livePage,
    pageView,
    setPageView,
    slidesOf,
    themeOf,
    previewSong,
    previewPresentation,
    previewSlides,
    liveSlides,
    liveState,
    planner,
    /** This window drives the output (one per browser); else another does, and this one shows what it shows. */
    presenting: !passive,
    takeOver,
    setNote,
    aiDocument,
    setAiDocument,
    applyPlan,
    saveSchedule,
    addToSchedule,
    addAllToSchedule,
    moveItem,
    removeItem,
    dropOnSchedule,
    applyTheme,
    newSchedule,
    downloadSchedule,
    openSchedule,
    saveSettings,
    defaultBible,
    openScheduleById,
    duplicateSchedule,
    deleteSchedule,
    goLive,
    step,
    setStatus,
    newSong,
    /** The output plays the live presentation in LibreOffice (output/Slideshow.tsx). */
    slideshowPlaying: Boolean(liveShow && playing === liveShow.file),
  };
}

export type Operator = ReturnType<typeof useOperator>;
