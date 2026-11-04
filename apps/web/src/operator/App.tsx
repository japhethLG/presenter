import { useEffect, useRef, useState } from "react";
import {
  Mic,
  ArrowDown,
  ArrowUp,
  BookOpen,
  BookOpenText,
  CalendarRange,
  CircleHelp,
  MonitorPlay,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Play,
  Sparkles,
  StickyNote,
  ExternalLink,
  Link2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  FilePlus,
  FileUp,
  Film,
  FolderOpen,
  FolderInput,
  ImageIcon,
  Keyboard,
  ListMusic,
  Megaphone,
  Laptop,
  Menu as MenuIcon,
  Monitor,
  MonitorUp,
  MoreHorizontal,
  Music,
  Pencil,
  Plus,
  Presentation,
  Settings as SettingsIcon,
  MoveHorizontal,
  Scan,
  Smartphone,
  Trash2,
  TriangleAlert,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  LIVE_TAB_TITLES,
  liveTabs,
  type LiveTab,
  copyTheme,
  embedOf,
  isBuiltIn,
  isKnownItem,
  linkName,
  linkSite,
  MAX_ZOOM,
  newTheme,
  pageRect,
  scrollPage,
  themesOf,
  TRANSITIONS,
  wholePageZoom,
  zoomPage,
  type PageView,
  type ScheduleItem,
  type TransitionKind,
  passageRef,
} from "@ewport/core";
import { type AutopilotState, heardItem, useAutopilot } from "./useAutopilot.ts";
import { shownVerse } from "./shownVerse.ts";
import { clock, followedAt, MediaPlaybackContext } from "../MediaPlayback.ts";
import { RemotePanel } from "./RemotePanel.tsx";
import { type RemoteHost, useRemoteHost } from "./useRemoteHost.ts";
import { desktop, openLink, type DesktopUpdate, type OutputMode } from "../platform.ts";
import { SyncButton } from "./Account.tsx";
import { applyUpdate, useUpdateReady } from "../offline.ts";
import { account, isDesktop, plannerUrl, songsPageUrl } from "../sync.ts";
import { Settings } from "./Settings.tsx";
import { HistorySection } from "./History.tsx";
import { DeletePresentationDialog } from "./DeletePresentation.tsx";
import { DocumentImport } from "./DocumentImport.tsx";
import { LyricSheetImport } from "./LyricSheetImport.tsx";
import { DocumentSlidesDialog } from "./DocumentSlides.tsx";
import { TemplateAiDialog } from "./TemplateAi.tsx";
import { FileEditor } from "./OfficeAppEditor.tsx";
import { Library, MEDIA_ACCEPT } from "./Library.tsx";
import { SongEditor } from "./SongEditor.tsx";
import { ThemeEditor } from "./ThemeEditor.tsx";
import { SlidePanel } from "./SlidePanel.tsx";
import { accepts, startDrag } from "./drag.ts";
import { Empty, ICON, IconButton, Kbd, Menu, Popover, Toast, type MenuEntry } from "./ui.tsx";
import { useOperator, type Operator } from "./useOperator.ts";
import { useListening, type Listening, type Heard } from "./useListening.ts";

// ---- panel sizes the operator can drag, remembered between sessions

interface Layout {
  /** Width of the schedule column, px. */
  schedule: number;
  /** Share of the height for Preview and Live; the library gets the rest. */
  top: number;
  /** The schedule panel's History: open or not, and its share of the panel's height. */
  history: boolean;
  historyShare: number;
}
const LAYOUT_KEY = "presenter.layout";
function loadLayout(): Layout {
  try {
    return {
      schedule: 248,
      top: 0.58,
      history: false,
      historyShare: 0.5,
      ...JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}"),
    };
  } catch {
    return { schedule: 248, top: 0.58, history: false, historyShare: 0.5 };
  }
}

/** A 1 px divider with a wider grab area; dragging it reports the pointer position. */
function Splitter({
  axis,
  label,
  onMove,
}: {
  axis: "x" | "y";
  label: string;
  onMove(e: PointerEvent): void;
}) {
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className={`splitter ${axis} ${dragging ? "dragging" : ""}`}
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        setDragging(true);
        const move = (ev: PointerEvent) => onMove(ev);
        const up = () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerup", up);
          setDragging(false);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerup", up);
      }}
    />
  );
}

const MODES: { mode: Exclude<OutputMode, "normal">; label: string; key: string }[] = [
  { mode: "black", label: "Black", key: "B" },
  { mode: "clear", label: "Clear", key: "C" },
  { mode: "logo", label: "Logo", key: "L" },
];

/** The operator window, or with `planner` the planner page: the schedule, the library and Preview, with no Live. */
export function App({ planner = false }: { planner?: boolean }) {
  const op = useOperator({ planner });
  const [layout, setLayout] = useState(loadLayout);
  const saveLayout = (next: Layout) => {
    setLayout(next);
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
    } catch {
      // the sizes are a convenience; losing them is fine
    }
  };
  const stageArea = useRef<HTMLDivElement>(null);

  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const lyricsInput = useRef<HTMLInputElement>(null);
  const scheduleInput = useRef<HTMLInputElement>(null);
  const { preview, live } = op;
  const listening = useListening({
    bibles: op.bibles,
    defaultBible: op.defaultBible,
    liveBible: live?.item.type === "scripture" ? live.item.bibleId : undefined,
    livePassage: live?.item.type === "scripture" ? live.item.passage : undefined,
  });
  const autopilot = useAutopilot(op, listening);
  // the remote, on the local network through Presenter Companion (docs/remote.md)
  const remoteHost = useRemoteHost(op);
  /** Live's tabs show when there is more than one to switch between (or some, and none on the output). */
  const liveStrip =
    Object.keys(op.tabs.shown).length > 1 || (!live && Object.keys(op.tabs.shown).length > 0);
  const [pickerOpen, setPickerOpen] = useState(false);
  // an editor takes the library's place, with more of the height
  const editorOpen = Boolean(op.editing || op.editingTheme);
  const top = editorOpen ? Math.min(layout.top, 0.45) : layout.top;

  return (
    <div className="app">
      <TopBar
        op={op}
        listening={listening}
        remoteHost={remoteHost}
        onImport={() => fileInput.current?.click()}
        onImportFolder={() => folderInput.current?.click()}
        onOpenSchedule={() => scheduleInput.current?.click()}
        onSchedules={() => setPickerOpen(true)}
      />
      <input
        ref={fileInput}
        aria-label="Import files"
        type="file"
        multiple
        accept={`.ewpck,.ewb,.pptx,.xml,.docx,.pdf,${MEDIA_ACCEPT}`}
        hidden
        onChange={(e) => {
          // reset, so choosing the same file again (a re-import) still triggers this
          const files = e.target.files;
          if (files?.length) void op.importFiles(files).finally(() => (e.target.value = ""));
        }}
      />
      <input
        ref={lyricsInput}
        aria-label="Import lyric sheets"
        type="file"
        multiple
        accept=".docx"
        hidden
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) void op.importLyricSheets(files).finally(() => (e.target.value = ""));
        }}
      />
      <input
        ref={folderInput}
        aria-label="Import profile folder"
        type="file"
        hidden
        {...{ webkitdirectory: "" }}
        onChange={(e) => {
          const files = e.target.files;
          if (files?.length) void op.importProfile(files).finally(() => (e.target.value = ""));
        }}
      />
      <input
        ref={scheduleInput}
        aria-label="Open schedule file"
        type="file"
        accept=".json,application/json,.ewsx"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void op.openSchedule(f);
        }}
      />

      <main
        className="workspace"
        style={{ gridTemplateColumns: `${layout.schedule}px 1px minmax(0, 1fr)` }}
      >
        <SchedulePanel
          op={op}
          onImportFile={() => scheduleInput.current?.click()}
          pickerOpen={pickerOpen}
          setPickerOpen={setPickerOpen}
          layout={layout}
          saveLayout={saveLayout}
        />
        <Splitter
          axis="x"
          label="Resize the schedule"
          onMove={(e) =>
            saveLayout({ ...layout, schedule: Math.round(Math.min(440, Math.max(180, e.clientX))) })
          }
        />
        <div
          className="stage-area"
          ref={stageArea}
          style={{ gridTemplateRows: `minmax(0, ${top}fr) 1px minmax(0, ${1 - top}fr)` }}
        >
          <div className="monitor-stack">
            {!planner && !op.presenting && (
              // another operator window in this browser drives the output: this one shows what it shows
              <div className="presenting-note" role="status" data-testid="presenting-note">
                <span>
                  <strong>Another window is presenting.</strong> This one shows what it shows; Live,
                  the output and the shortcuts are that one&apos;s.
                </span>
                <button type="button" className="primary" onClick={op.takeOver}>
                  Take over
                </button>
              </div>
            )}
            {!planner && listening.state !== "off" && (
              <HeardStrip op={op} listening={listening} autopilot={autopilot} />
            )}
            <div className={`monitors ${planner ? "single" : ""}`}>
              <SlidePanel
                kind="preview"
                title={preview?.item.title}
                slides={op.previewSlides}
                theme={op.themeOf(preview?.item)}
                index={preview?.index ?? 0}
                onSelect={(i) => preview && op.setPreview({ ...preview, index: i })}
                onActivate={planner ? undefined : (i) => preview && op.goLive(preview.item, i)}
                empty="Select an item in the schedule or the library to preview it."
                bar={
                  <>
                    {op.previewSong && (
                      <button
                        type="button"
                        onClick={() => op.setEditing({ song: op.previewSong!, isNew: false })}
                      >
                        <Pencil {...ICON} aria-hidden /> Edit song
                      </button>
                    )}
                    {op.previewPresentation && (
                      <button
                        type="button"
                        onClick={() => void op.editPresentation(op.previewPresentation!)}
                      >
                        <Pencil {...ICON} aria-hidden /> Edit presentation
                      </button>
                    )}
                    {op.previewSong?.links?.length ? (
                      <Menu
                        label="Links"
                        className="labelled-menu"
                        trigger={
                          <>
                            <Link2 {...ICON} aria-hidden /> Links
                          </>
                        }
                        entries={[
                          ...op.previewSong.links.map(
                            (l): MenuEntry => ({
                              label: linkName(l),
                              hint: l.label.trim() ? linkSite(l.url) : undefined,
                              icon: ExternalLink,
                              onSelect: () => openLink(l.url),
                            }),
                          ),
                          // a video can be played on the output, from the schedule
                          ...(op.previewSong.links.some((l) => !embedOf(l.url)?.page)
                            ? ["separator" as const]
                            : []),
                          ...op.previewSong.links
                            .filter((l) => !embedOf(l.url)?.page)
                            .map(
                              (l): MenuEntry => ({
                                label: `Add “${linkName(l)}” to the schedule`,
                                icon: MonitorPlay,
                                onSelect: () =>
                                  op.addToSchedule({
                                    type: "embed",
                                    url: l.url,
                                    title: `${op.previewSong!.title}: ${linkName(l)}`,
                                  }),
                              }),
                            ),
                        ]}
                      />
                    ) : null}
                    {(preview?.item.id === "library" ||
                      (preview?.item.id.startsWith("history:") &&
                        op.currentSlides(preview.item).length > 0)) && (
                      <button type="button" onClick={() => op.addToSchedule(stripId(preview.item))}>
                        <Plus {...ICON} aria-hidden /> Add to schedule
                      </button>
                    )}
                    <span className="spacer" />
                    {!planner && (
                      <button
                        type="button"
                        className="primary"
                        disabled={!preview || !op.presenting}
                        title={
                          op.presenting
                            ? undefined
                            : "Another window is presenting: take over to go live from here"
                        }
                        aria-label="Go live"
                        aria-keyshortcuts="Enter"
                        onClick={() => preview && op.goLive(preview.item, preview.index)}
                      >
                        Go live <Kbd>⏎</Kbd>
                      </button>
                    )}
                  </>
                }
              />
              {!planner && (
                // Live's monitor: a live video there follows where the output says it is, muted
                <MediaPlaybackContext.Provider
                  value={{
                    play: false,
                    playing: op.mediaPlaying,
                    muted: true,
                    follow: op.mediaReport,
                  }}
                >
                  <SlidePanel
                    kind="live"
                    title={live?.item.title}
                    slides={op.liveSlides}
                    theme={op.liveState.theme}
                    index={live?.index ?? 0}
                    mode={op.mode}
                    logo={op.settings.logo}
                    transition={op.liveState.transition}
                    onSelect={(i) => live && op.setLive({ ...live, index: i })}
                    empty="Nothing is live. Press Go live, or double-click an item."
                    bar={<LiveControls op={op} />}
                    tabs={liveStrip ? <LiveTabStrip op={op} /> : undefined}
                    // the strip's tab says it, where there is a strip
                    tag={op.slideshowPlaying && !liveStrip && <SlideshowMark />}
                    page={op.livePage}
                    pageView={op.pageView}
                    onPageView={op.setPageView}
                    monitorTools={
                      op.livePage ? (
                        <PageControls
                          page={op.livePage}
                          view={op.pageView}
                          onChange={op.setPageView}
                        />
                      ) : op.liveMedia && op.mode !== "black" && op.mode !== "logo" ? (
                        <MediaControls op={op} media={op.liveMedia} />
                      ) : undefined
                    }
                  />
                </MediaPlaybackContext.Provider>
              )}
            </div>
          </div>
          <Splitter
            axis="y"
            label="Resize the library"
            onMove={(e) => {
              const r = stageArea.current!.getBoundingClientRect();
              saveLayout({
                ...layout,
                top: Math.min(0.8, Math.max(0.3, (e.clientY - r.top) / r.height)),
              });
            }}
          />
          {op.editing && (
            <SongEditor
              key={op.editing.song.id}
              song={op.editing.song}
              isNew={op.editing.isNew}
              theme={
                op.themes.find((t) => t.id === op.settings.songThemeId) ??
                themesOf("song", op.themes)[0]!
              }
              onSave={(s) => void op.saveSong(s)}
              // asks first, and refuses while the song is live
              onDelete={(s) => void op.deleteSongs([s])}
              onClose={() => op.setEditing(null)}
            />
          )}
          {op.editingTheme && !op.editing && (
            <ThemeEditor
              key={op.editingTheme.theme.id}
              theme={op.editingTheme.theme}
              isNew={op.editingTheme.isNew}
              media={op.media}
              onUpload={op.uploadMedia}
              onSave={(t) => void op.saveTheme(t)}
              onDelete={(t) => void op.deleteTheme(t)}
              onClose={() => op.setEditingTheme(null)}
            />
          )}
          <Library
            hidden={editorOpen}
            songs={op.songs}
            bibles={op.bibles}
            media={op.media}
            themes={op.themes}
            presentations={op.presentations}
            settings={op.settings}
            collections={op.collections}
            onSaveCollection={op.saveCollection}
            onDeleteCollection={op.deleteCollection}
            onDeleteSongs={(list) => void op.deleteSongs(list)}
            onDeletePresentation={(p) => op.setDeleting(p)}
            files={op.files}
            onDownloadFile={(path) => void op.downloadFile(path)}
            onImportFile={(path) => void op.importFile(path)}
            onDeleteFile={(path) => void op.deleteFile(path)}
            onAiFromFile={(path) => void op.aiFromFile(path)}
            onDownloadOriginal={(p) => void op.downloadOriginal(p)}
            onEditPresentation={(p) => void op.editPresentation(p)}
            onDrawPresentation={(p) => void op.drawPresentation(p)}
            officeApps={op.officeApps}
            onRenamePresentation={(p) => {
              const title = prompt("The presentation's name", p.title);
              if (title) void op.renamePresentation(p, title);
            }}
            onNewPresentation={() => void op.newPresentation()}
            onDeleteBible={(id) => void op.deleteBible(id)}
            onDeleteMedia={(path) => void op.deleteMedia(path)}
            onDeleteTheme={(t) =>
              confirm(
                isBuiltIn(t)
                  ? `Reset "${t.title}" to the original? Your changes to it are lost.`
                  : `Delete the ${t.kind === "presentation" ? "template" : "theme"} "${t.title}"?`,
              ) && void op.deleteTheme(t)
            }
            onUploadMedia={op.uploadMedia}
            links={op.links}
            linkItem={op.linkItem}
            onDownloadLink={op.downloadLink}
            onAddLink={op.addLink}
            onDeleteLink={(l) => void op.deleteLink(l)}
            onNewThemeWith={(kind, path) =>
              op.setEditingTheme({
                theme: {
                  ...newTheme(
                    kind,
                    path
                      .split("/")
                      .pop()!
                      .replace(/\.[^.]+$/, ""),
                  ),
                  background: path.startsWith("Videos/")
                    ? { kind: "video", file: path, loop: true }
                    : { kind: "image", file: path },
                },
                isNew: true,
              })
            }
            onPreview={(item) =>
              op.setPreview({ item: { ...item, id: "library" } as ScheduleItem, index: 0 })
            }
            onAdd={op.addToSchedule}
            onAddAll={op.addAllToSchedule}
            defaultBible={op.defaultBible}
            onSetDefaultBible={(bibleId) => op.saveSettings({ ...op.settings, bibleId })}
            onSetDefaultTheme={(t) =>
              op.saveSettings(
                t.kind === "presentation"
                  ? { ...op.settings, presentationTemplateId: t.id }
                  : t.kind === "scripture"
                    ? { ...op.settings, scriptureThemeId: t.id }
                    : { ...op.settings, songThemeId: t.id },
              )
            }
            onTemplateByAi={() => op.setAiTemplateOpen(true)}
            onTemplateFrom={(p) => void op.templateFromPresentation(p)}
            onEditTemplate={(t) => void (t === "new" ? op.newTemplate() : op.editTemplate(t))}
            onRenameTemplate={(t) => {
              const title = prompt("The template's name", t.title);
              if (title) void op.renameTemplate(t, title);
            }}
            onApplyTheme={(t) => {
              if (!preview || preview.item.id === "library")
                return op.setStatus("Select a schedule item first.", "error");
              op.applyTheme(preview.item.id, t.id);
            }}
            onSetLogo={
              op.planner ? undefined : (path) => op.saveSettings({ ...op.settings, logo: path })
            }
            onEditSong={(song) =>
              op.setEditing(song ? { song, isNew: false } : { song: op.newSong(), isNew: true })
            }
            onEditTheme={(t) =>
              op.setEditingTheme(
                typeof t === "string"
                  ? { theme: newTheme(t), isNew: true }
                  : { theme: t, isNew: false },
              )
            }
            // a template's copy is kept at once, to rename and edit in LibreOffice
            onCopyTheme={(t) =>
              t.kind === "presentation"
                ? void op.saveTheme(copyTheme(t))
                : op.setEditingTheme({ theme: copyTheme(t), isNew: true })
            }
            onImport={() => fileInput.current?.click()}
            onImportFolder={() => folderInput.current?.click()}
            onImportLyrics={() => lyricsInput.current?.click()}
          />
        </div>
      </main>

      {op.helpOpen && <Shortcuts onClose={() => op.setHelpOpen(false)} />}
      {op.editingFile && <FileEditor {...op.editingFile} onClose={() => op.setEditingFile(null)} />}
      {op.aiTemplateOpen && (
        <TemplateAiDialog op={op} onClose={() => op.setAiTemplateOpen(false)} />
      )}
      {op.aiDocument && (
        <DocumentSlidesDialog
          op={op}
          doc={op.aiDocument.doc}
          onClose={() => op.setAiDocument(null)}
        />
      )}
      {op.deleting && (
        <DeletePresentationDialog
          presentation={op.deleting}
          notes={op.deleteNotes(op.deleting)}
          onDelete={(keep) => void op.deletePresentation(op.deleting!, keep)}
          onClose={() => op.setDeleting(null)}
        />
      )}
      {op.documents[0] &&
        (op.documents[0].as === "lyrics" ? (
          <LyricSheetImport
            key={op.documents[0].name}
            op={op}
            doc={op.documents[0]}
            onDone={() => op.setDocuments((q) => q.slice(1))}
          />
        ) : (
          <DocumentImport
            key={op.documents[0].name}
            op={op}
            doc={op.documents[0]}
            onDone={() => op.setDocuments((q) => q.slice(1))}
          />
        ))}
      {op.settingsOpen && (
        <Settings
          planner={op.planner}
          section={op.settingsOpen === true ? undefined : op.settingsOpen}
          logo={op.settings.logo}
          media={op.media}
          onLogo={(logo) => op.saveSettings({ ...op.settings, logo })}
          onUpload={op.uploadMedia}
          liveTabs={op.grouping}
          onLiveTabs={(liveTabs) => op.saveSettings({ ...op.settings, liveTabs })}
          listening={listening}
          bibles={[...op.bibles.values()].map((b) => ({ id: b.abbrev, name: b.name }))}
          defaultBible={op.defaultBible}
          onDefaultBible={(bibleId) => op.saveSettings({ ...op.settings, bibleId })}
          live={Boolean(op.live)}
          onClose={() => op.setSettingsOpen(false)}
        />
      )}
      <Toast
        text={op.toast.text}
        tone={op.toast.tone}
        onDone={() => op.setToast({ text: "", tone: "info" })}
      />
    </div>
  );
}

/** A schedule item's note, typed in place: Enter or leaving keeps it, Escape drops the change. */
function NoteInput({ initial, onDone }: { initial: string; onDone(note: string | null): void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      className="item-note-input"
      aria-label="Note"
      placeholder="A note for whoever runs the service"
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") onDone(null);
      }}
    />
  );
}

/** A newer version of the desktop app (updates.js), as it says: staged, or to download by hand. */
function useDesktopUpdate(): DesktopUpdate | null {
  const [update, setUpdate] = useState<DesktopUpdate | null>(null);
  useEffect(() => {
    if (!desktop?.updates) return;
    void desktop.updates.status().then((u) => u && setUpdate(u));
    return desktop.updates.onReady(setUpdate);
  }, []);
  return update;
}

/**
 * Shown once a newer version has been fetched; it goes in when pressed, never by itself: the web app's (a reload),
 * the desktop app's (a restart; quit meanwhile, it goes in anyway, and the next start is the new one).
 */
function UpdateButton({ live }: { live: boolean }) {
  const web = useUpdateReady();
  const app = useDesktopUpdate();
  if (app?.manual)
    return (
      <button
        type="button"
        className="bar-btn update-btn"
        title={`Presenter ${app.version} is out. This copy can't update itself (it runs from its disk image, or can't be written to): download it from the website.`}
        onClick={() =>
          openLink(new URL("/presenter/", "https://bigclawdprojects.crabdance.com").href)
        }
      >
        <Download {...ICON} aria-hidden /> {app.version} is out
      </button>
    );
  if (app)
    return (
      <button
        type="button"
        className="bar-btn update-btn"
        title={`Presenter ${app.version} is ready. Restart to use it; quitting puts it in too.`}
        onClick={() =>
          (!live ||
            confirm("Restarting takes what is live off the output for a moment. Restart now?")) &&
          void desktop?.updates?.install()
        }
      >
        <Download {...ICON} aria-hidden /> Restart to update
      </button>
    );
  if (!web) return null;
  return (
    <button
      type="button"
      className="bar-btn update-btn"
      title="A new version of Presenter is ready. Reload to use it."
      onClick={() =>
        (!live ||
          confirm("Reloading takes what is live off the output for a moment. Reload now?")) &&
        applyUpdate()
      }
    >
      <Download {...ICON} aria-hidden /> Update ready
    </button>
  );
}

/** A library item shown in Preview carries the placeholder id "library"; the schedule gives it a real one. */
const stripId = ({ id: _, ...item }: ScheduleItem) => item;

// ---- top bar: the main menu, the output windows, alerts, the phone remote

function TopBar({
  op,
  listening,
  remoteHost,
  onImport,
  onImportFolder,
  onOpenSchedule,
  onSchedules,
}: {
  op: Operator;
  listening: Listening;
  remoteHost: RemoteHost;
  onImport(): void;
  onImportFolder(): void;
  onOpenSchedule(): void;
  onSchedules(): void;
}) {
  const alertsButton = useRef<HTMLButtonElement>(null);
  const remoteButton = useRef<HTMLButtonElement>(null);
  const alertsOn = Boolean(
    op.alerts.message || op.alerts.nursery || op.stageMessage || op.timerEndsAt,
  );
  return (
    <header className="topbar" data-testid="topbar">
      <Menu
        label="Main menu"
        trigger={<MenuIcon {...ICON} aria-hidden />}
        entries={[
          {
            label: "Import files…",
            icon: Download,
            hint: ".pptx .docx .pdf .ewpck",
            onSelect: onImport,
          },
          { label: "Import profile folder…", icon: FolderInput, onSelect: onImportFolder },
          "separator",
          { label: "New schedule", icon: FilePlus, onSelect: op.newSchedule },
          { label: "Saved schedules…", icon: FolderOpen, onSelect: onSchedules },
          {
            label: "Import schedule file…",
            icon: FileUp,
            hint: ".json .ewsx",
            onSelect: onOpenSchedule,
          },
          {
            label: "Export schedule file…",
            icon: FileDown,
            disabled: op.schedule.items.length === 0,
            onSelect: op.downloadSchedule,
          },
          "separator",
          ...(op.planner
            ? []
            : ([
                {
                  label: op.openWindows.output ? "Close output window" : "Open output window",
                  icon: Monitor,
                  onSelect: () => op.toggleWindow("output"),
                },
                {
                  label: op.openWindows.stage ? "Close stage display" : "Open stage display",
                  icon: MonitorUp,
                  onSelect: () => op.toggleWindow("stage"),
                },
                // the desktop app's own pages can't open in a browser: the planner is the server's
                {
                  label: "Open the planner",
                  icon: CalendarRange,
                  hint: isDesktop && !account() ? "sign in first" : "for pastors",
                  disabled: isDesktop && !account(),
                  onSelect: () => openLink(plannerUrl()),
                },
                {
                  label: "Open the songs page",
                  icon: BookOpenText,
                  hint: isDesktop && !account() ? "sign in first" : "for the choir",
                  disabled: isDesktop && !account(),
                  onSelect: () => openLink(songsPageUrl()),
                },
                "separator",
              ] satisfies MenuEntry[])),
          {
            label: "Slides and verses from a document…",
            icon: Sparkles,
            hint: "AI",
            onSelect: () => op.setAiDocument({}),
          },
          { label: "Settings…", icon: SettingsIcon, onSelect: () => op.setSettingsOpen(true) },
          // the planner has no Live: no shortcuts, and PowerPoint and Word are the operator's computer's
          ...(op.planner
            ? []
            : ([
                {
                  label: "Companion app…",
                  icon: Laptop,
                  hint: "PowerPoint, Word",
                  onSelect: () => op.setSettingsOpen("companion"),
                },
                {
                  label: "Keyboard shortcuts",
                  icon: Keyboard,
                  hint: "?",
                  onSelect: () => op.setHelpOpen(true),
                },
              ] satisfies MenuEntry[])),
        ]}
      />
      <span className="wordmark">Presenter</span>
      {op.planner && <span className="mode-label">Planner</span>}
      <span className="spacer" />
      {!op.planner && (
        <>
          <button
            type="button"
            className="bar-btn"
            aria-label={op.openWindows.output ? "Close output" : "Open output"}
            data-open={op.openWindows.output || undefined}
            title={
              op.openWindows.output
                ? "Close the output window (what is live stays live)"
                : "Open the output window (the audience screen)"
            }
            disabled={!op.presenting}
            onClick={() => op.toggleWindow("output")}
          >
            <Monitor {...ICON} aria-hidden /> Output <StatusDot on={op.openWindows.output} />
          </button>
          <button
            type="button"
            className="bar-btn"
            aria-label={op.openWindows.stage ? "Close stage display" : "Open stage display"}
            data-open={op.openWindows.stage || undefined}
            title={
              op.openWindows.stage
                ? "Close the stage display"
                : "Open the stage display (for the band and speaker)"
            }
            disabled={!op.presenting}
            onClick={() => op.toggleWindow("stage")}
          >
            <MonitorUp {...ICON} aria-hidden /> Stage <StatusDot on={op.openWindows.stage} />
          </button>
          <button
            type="button"
            className="bar-btn"
            aria-label={listening.state === "off" ? "Listen for verses" : "Stop listening"}
            aria-pressed={listening.state !== "off"}
            data-open={listening.state === "listening" || undefined}
            // the speech models run in Presenter Companion: without it, no listening, and the button says why
            disabled={listening.state === "off" && Boolean(listening.unavailable)}
            title={
              listening.state === "off"
                ? (listening.unavailable ?? "Listen to the preacher and suggest the verses heard")
                : "Stop listening"
            }
            onClick={() => (listening.state === "off" ? listening.start() : listening.stop())}
          >
            <Mic {...ICON} aria-hidden /> Listen <StatusDot on={listening.state === "listening"} />
          </button>
          <button
            type="button"
            ref={remoteButton}
            className="bar-btn"
            aria-label="Remote"
            aria-expanded={op.remoteOpen}
            onClick={() => op.setRemoteOpen((o) => !o)}
          >
            <Smartphone {...ICON} aria-hidden /> Remote{" "}
            <StatusDot on={remoteHost.status.phase === "ready"} />
          </button>
        </>
      )}
      <UpdateButton live={Boolean(op.live)} />
      <span className="topbar-sep" />
      <SyncButton onAccountSettings={() => op.setSettingsOpen("account")} />
      {!op.planner && (
        <button
          type="button"
          ref={alertsButton}
          className={`bar-btn ${alertsOn ? "attention" : ""}`}
          aria-label="Alerts"
          aria-expanded={op.alertsOpen}
          onClick={() => op.setAlertsOpen((o) => !o)}
        >
          <Megaphone {...ICON} aria-hidden /> Alerts {alertsOn && <span className="badge">On</span>}
        </button>
      )}
      {!op.planner && (
        <IconButton
          icon={Keyboard}
          label="Keyboard shortcuts"
          onClick={() => op.setHelpOpen((o) => !o)}
        />
      )}
      <IconButton icon={SettingsIcon} label="Settings" onClick={() => op.setSettingsOpen(true)} />

      <Popover
        label="Alerts"
        open={op.alertsOpen}
        onClose={() => op.setAlertsOpen(false)}
        anchor={alertsButton}
      >
        <AlertsForm op={op} />
      </Popover>
      {!op.planner && (
        <Popover
          label="Remote"
          open={op.remoteOpen}
          onClose={() => op.setRemoteOpen(false)}
          anchor={remoteButton}
        >
          <RemotePanel host={remoteHost} presenting={op.presenting} />
        </Popover>
      )}
    </header>
  );
}

const StatusDot = ({ on }: { on: boolean }) => <span className={`status-dot ${on ? "on" : ""}`} />;

// ---- listening for verses: what was heard, as verses to preview

const KIND_LABEL: Record<Heard["kind"], string> = {
  reference: "said",
  chapter: "chapter",
  verse: "verse",
  quote: "quoted",
};

function HeardStrip({
  op,
  listening,
  autopilot,
}: {
  op: Operator;
  listening: Listening & { bible?: import("@ewport/core").EwBible };
  autopilot: AutopilotState;
}) {
  const { bible } = listening;
  const item = (s: Heard) => heardItem(s, bible);
  const { state, progress } = listening;
  const { options, pending } = autopilot;
  // the countdown to the verse autopilot shows next
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(t);
  }, [pending]);
  return (
    <div className="heard-strip" role="region" aria-label="Heard">
      <span className="heard-status">
        {state === "listening" ? (
          <span
            className="heard-level"
            title={listening.microphone || "Microphone"}
            aria-label="Microphone level"
          >
            <span style={{ width: `${Math.round(listening.level * 100)}%` }} />
          </span>
        ) : state === "loading" ? (
          <span className="hint">
            {progress?.total
              ? `Downloading the speech model… ${Math.round((progress.loaded / progress.total) * 100)}%`
              : "Getting ready to listen…"}
          </span>
        ) : (
          <span className="hint warn">{listening.message ?? "Listening stopped."}</span>
        )}
      </span>
      <div className="heard-list" role="list" aria-label="Verses heard">
        {listening.suggestions.length === 0 && state === "listening" && (
          <span className="hint heard-words" title={listening.words}>
            {listening.words ? `“…${listening.words.slice(-90)}”` : "Listening…"}
          </span>
        )}
        {listening.suggestions.map((s) => {
          const it = item(s);
          return (
            <button
              key={s.id}
              type="button"
              role="listitem"
              className="heard-chip"
              title={`Heard: “${s.words}”. Click to preview; double-click to go live.`}
              disabled={!it}
              onClick={() => {
                if (it) {
                  op.setPreview({ item: it, index: 0 });
                  shownVerse(it);
                }
              }}
              onDoubleClick={() => {
                if (it) {
                  op.goLive(it, 0);
                  shownVerse(it);
                }
              }}
            >
              <span className="heard-ref">{bible ? passageRef(s.passage, bible.books) : ""}</span>
              <span className="heard-kind">{KIND_LABEL[s.kind]}</span>
            </button>
          );
        })}
      </div>
      {pending && (
        <span className="heard-next" role="status">
          {pending.passage} {options.to === "live" ? "to the output" : "to Preview"} in{" "}
          {Math.max(0, Math.ceil((pending.until - clock) / 1000))} s
          <button type="button" className="bar-btn" onClick={autopilot.cancel}>
            Cancel
          </button>
        </span>
      )}
      <button
        type="button"
        className={`bar-btn heard-autopilot ${options.on ? "on" : ""}`}
        aria-pressed={options.on}
        title={
          options.on
            ? `Autopilot: verses said go ${options.to === "live" ? "to the output" : "to Preview"} by themselves. Click to pause.`
            : "Autopilot is off: verses heard wait for a click. Click to turn it on."
        }
        onClick={() => autopilot.set({ ...options, on: !options.on })}
      >
        Autopilot
      </button>
      {listening.behind && (
        <span className="hint warn" title="Some speech was skipped: this computer couldn't keep up">
          Falling behind
        </span>
      )}
      {listening.suggestions.length > 0 && (
        <button type="button" className="bar-btn" onClick={listening.clear}>
          Clear
        </button>
      )}
      {state === "failed" && (
        <button type="button" className="bar-btn" onClick={listening.start}>
          Try again
        </button>
      )}
      <IconButton icon={X} label="Stop listening" onClick={listening.stop} />
    </div>
  );
}

function AlertsForm({ op }: { op: Operator }) {
  const {
    alerts,
    setAlerts,
    drafts,
    setDrafts,
    stageMessage,
    setStageMessage,
    timerEndsAt,
    setTimerEndsAt,
  } = op;
  return (
    <div className="popover-body">
      <section>
        <h3>Message on the output</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            setAlerts({ ...alerts, message: drafts.message.trim() || undefined });
          }}
        >
          <input
            aria-label="Alert message"
            placeholder="The car ABC 123 has its lights on"
            value={drafts.message}
            onChange={(e) => setDrafts({ ...drafts, message: e.target.value })}
          />
          <button type="submit">Show</button>
          <button
            type="button"
            disabled={!alerts.message}
            onClick={() => setAlerts({ ...alerts, message: undefined })}
          >
            Hide
          </button>
        </form>
      </section>
      <section>
        <h3>Nursery number</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            setAlerts({ ...alerts, nursery: drafts.nursery.trim() || undefined });
          }}
        >
          <input
            aria-label="Nursery number"
            placeholder="123"
            value={drafts.nursery}
            onChange={(e) => setDrafts({ ...drafts, nursery: e.target.value })}
          />
          <button type="submit">Show</button>
          <button
            type="button"
            disabled={!alerts.nursery}
            onClick={() => setAlerts({ ...alerts, nursery: undefined })}
          >
            Hide
          </button>
        </form>
      </section>
      <section>
        <h3>Message to the stage display only</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            setStageMessage(drafts.stage.trim());
          }}
        >
          <input
            aria-label="Stage message"
            placeholder="5 minutes left"
            value={drafts.stage}
            onChange={(e) => setDrafts({ ...drafts, stage: e.target.value })}
          />
          <button type="submit">Send</button>
          <button type="button" disabled={!stageMessage} onClick={() => setStageMessage("")}>
            Clear
          </button>
        </form>
      </section>
      <section>
        <h3>Countdown on the stage display</h3>
        <form
          className="field-row"
          onSubmit={(e) => {
            e.preventDefault();
            if (Number(drafts.timer) > 0)
              setTimerEndsAt(Date.now() + Number(drafts.timer) * 60_000);
          }}
        >
          <label className="suffix-input grow">
            <input
              aria-label="Countdown minutes"
              type="number"
              min={1}
              step={1}
              placeholder="5"
              value={drafts.timer}
              onChange={(e) => setDrafts({ ...drafts, timer: e.target.value })}
            />
            <span>min</span>
          </label>
          <button type="submit">Start</button>
          <button type="button" disabled={!timerEndsAt} onClick={() => setTimerEndsAt(undefined)}>
            Stop
          </button>
        </form>
        {timerEndsAt && (
          <p className="muted">
            Ends at{" "}
            {new Date(timerEndsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </section>
    </div>
  );
}

// ---- schedule

const TYPE_ICON = {
  song: Music,
  scripture: BookOpen,
  presentation: Presentation,
  embed: MonitorPlay,
} as const;
const typeIcon = (item: ScheduleItem) =>
  item.type === "media"
    ? /\.(mp4|mov|webm|m4v)$/i.test(item.path)
      ? Film
      : ImageIcon
    : (TYPE_ICON[item.type as keyof typeof TYPE_ICON] ?? CircleHelp);

function SchedulePanel({
  op,
  onImportFile,
  pickerOpen,
  setPickerOpen,
  layout,
  saveLayout,
}: {
  op: Operator;
  onImportFile(): void;
  pickerOpen: boolean;
  setPickerOpen(open: boolean): void;
  layout: Layout;
  saveLayout(next: Layout): void;
}) {
  const { schedule, preview, live } = op;
  const panel = useRef<HTMLElement>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [noting, setNoting] = useState<string | null>(null);
  const pickerButton = useRef<HTMLButtonElement>(null);
  const drop = (e: React.DragEvent, beforeId?: string) => {
    setDropTarget(null);
    op.dropOnSchedule(e, beforeId);
  };
  return (
    <section className="panel schedule" ref={panel}>
      <header className="panel-head">
        <input
          className="schedule-title"
          aria-label="Schedule title"
          value={schedule.title}
          onChange={(e) => op.saveSchedule({ ...schedule, title: e.target.value })}
        />
        <IconButton icon={FilePlus} label="New schedule" onClick={op.newSchedule} />
        <IconButton
          ref={pickerButton}
          icon={FolderOpen}
          label="Saved schedules"
          aria-expanded={pickerOpen}
          onClick={() => setPickerOpen(!pickerOpen)}
        />
      </header>
      <Popover
        label="Saved schedules"
        className="schedule-picker"
        align="start"
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        anchor={pickerButton}
      >
        <SchedulePicker
          op={op}
          onImportFile={() => {
            setPickerOpen(false);
            onImportFile();
          }}
          onDone={() => setPickerOpen(false)}
        />
      </Popover>
      <ol
        className={`schedule-list ${dropTarget === "end" ? "drop-end" : ""}`}
        data-testid="schedule-list"
        aria-label="Schedule"
        onDragOver={(e) => {
          if (accepts(e)) {
            e.preventDefault();
            setDropTarget("end");
          }
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDropTarget(null)}
        onDrop={(e) => drop(e)}
      >
        {schedule.items.map((item) => {
          const newer = !isKnownItem(item);
          const missing = !newer && op.slidesOf(item).length === 0;
          const isLive = live?.item.id === item.id;
          const Icon = missing ? TriangleAlert : typeIcon(item);
          return (
            <li
              key={item.id}
              draggable={noting !== item.id}
              data-testid="schedule-item"
              data-live={isLive || undefined}
              data-missing={missing || undefined}
              data-newer={newer || undefined}
              data-drop={dropTarget === item.id || undefined}
              aria-selected={preview?.item.id === item.id}
              className="schedule-item"
              title={
                newer
                  ? "Made with a newer version of Presenter: update this one to show it."
                  : missing
                    ? "Missing: its song, Bible or file is not in this library. Import it, or remove this item."
                    : undefined
              }
              onDragStart={(e) => startDrag(e, { kind: "schedule", id: item.id })}
              onDragOver={(e) => {
                if (!accepts(e)) return;
                e.preventDefault();
                e.stopPropagation();
                setDropTarget(item.id);
              }}
              onDrop={(e) => drop(e, item.id)}
              onClick={() => op.setPreview({ item, index: 0 })}
              onDoubleClick={() =>
                op.planner ? op.setPreview({ item, index: 0 }) : op.goLive(item, 0)
              }
            >
              <Icon className="item-icon" size={15} strokeWidth={1.75} aria-hidden />
              <span className="item-text">
                <span className="item-title" data-testid="item-title">
                  {item.title}
                </span>
                {noting === item.id ? (
                  <NoteInput
                    initial={item.note ?? ""}
                    onDone={(note) => {
                      setNoting(null);
                      if (note !== null) op.setNote(item.id, note);
                    }}
                  />
                ) : (
                  item.note && (
                    <span className="item-note" data-testid="item-note">
                      {item.note}
                    </span>
                  )
                )}
              </span>
              {isLive && <span className="live-tag">Live</span>}
              <span className="item-actions">
                <IconButton
                  icon={StickyNote}
                  label={item.note ? "Edit the note" : "Add a note"}
                  onClick={(e) => {
                    e.stopPropagation();
                    setNoting(item.id);
                  }}
                />
                <IconButton
                  icon={ArrowUp}
                  label="Move up"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.moveItem(item.id, -1);
                  }}
                />
                <IconButton
                  icon={ArrowDown}
                  label="Move down"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.moveItem(item.id, 1);
                  }}
                />
                <IconButton
                  icon={X}
                  label="Remove"
                  onClick={(e) => {
                    e.stopPropagation();
                    op.removeItem(item.id);
                  }}
                />
              </span>
            </li>
          );
        })}
      </ol>
      {schedule.items.length === 0 && (
        <Empty icon={ListMusic} title="The schedule is empty">
          Double-click a song, passage or picture in the library, or drag it here.
        </Empty>
      )}
      {schedule.items.length > 0 && (
        <footer className="panel-foot">
          {schedule.items.length} {schedule.items.length === 1 ? "item" : "items"}
        </footer>
      )}
      {layout.history && !op.planner && (
        <Splitter
          axis="y"
          label="Resize the history"
          onMove={(e) => {
            const r = panel.current!.getBoundingClientRect();
            // between 120 px for each, as a share of the panel (so it holds when the window is resized)
            const height = Math.min(r.height - 120, Math.max(120, r.bottom - e.clientY));
            saveLayout({ ...layout, historyShare: Math.round((height / r.height) * 1000) / 1000 });
          }}
        />
      )}
      {/* what went live: the operator's, and the planner has no Live */}
      {!op.planner && (
        <div
          className="history-holder"
          style={layout.history ? { height: `${layout.historyShare * 100}%` } : undefined}
        >
          <HistorySection
            op={op}
            open={layout.history}
            onToggle={() => saveLayout({ ...layout, history: !layout.history })}
          />
        </div>
      )}
    </section>
  );
}

const when = (at: number) => {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString()
    ? `today ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : d.toLocaleDateString([], {
        month: "short",
        day: "numeric",
        year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
      });
};

/** Every saved schedule, newest first: open one, copy it or delete it. Changes are saved as they are made. */
function SchedulePicker({
  op,
  onImportFile,
  onDone,
}: {
  op: Operator;
  onImportFile(): void;
  onDone(): void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = [...op.schedules]
    .sort((a, b) => b.updated - a.updated)
    .filter((s) => !q || s.title.toLowerCase().includes(q));
  return (
    <div className="popover-body">
      <section>
        <input
          type="search"
          aria-label="Find a schedule"
          placeholder="Find a schedule"
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className="saved-schedules" data-testid="saved-schedules">
          {list.map((s) => (
            <li
              key={s.id}
              className="saved-schedule"
              data-testid="saved-schedule"
              aria-current={s.id === op.schedule.id}
            >
              <button
                type="button"
                onClick={() => {
                  op.openScheduleById(s.id);
                  onDone();
                }}
              >
                <span className="saved-title">{s.title || "Untitled schedule"}</span>
                <span className="saved-meta">
                  {s.items.length} {s.items.length === 1 ? "item" : "items"} · {when(s.updated)}
                </span>
              </button>
              <Menu
                label={`Actions for ${s.title}`}
                className="icon-menu"
                align="end"
                trigger={<MoreHorizontal {...ICON} aria-hidden />}
                entries={[
                  {
                    label: "Duplicate",
                    icon: Copy,
                    onSelect: () => {
                      op.duplicateSchedule(s.id);
                      onDone();
                    },
                  },
                  {
                    label: "Delete",
                    icon: Trash2,
                    danger: true,
                    onSelect: () =>
                      confirm(`Delete the schedule "${s.title}"?`) && op.deleteSchedule(s.id),
                  },
                ]}
              />
            </li>
          ))}
          {list.length === 0 && (
            <li className="muted saved-none">
              {q ? "No schedule by that name." : "No saved schedules yet."}
            </li>
          )}
        </ul>
      </section>
      <section className="picker-foot">
        <button type="button" onClick={onImportFile}>
          <FileUp {...ICON} aria-hidden /> Import file…
        </button>
        <button
          type="button"
          disabled={op.schedule.items.length === 0}
          onClick={() => {
            op.downloadSchedule();
            onDone();
          }}
        >
          <FileDown {...ICON} aria-hidden /> Export this one…
        </button>
      </section>
    </div>
  );
}

// ---- live controls: stepping, Black/Clear/Logo, the transition

/**
 * A live video's controls, on the Live monitor (as a document's page tools
 * are): play and pause, back to its start, where it is (dragged to seek) and
 * how long it is, and its sound. The output says where it is; a site's player
 * that can't be told (Facebook, TikTok…) can only be taken off the output.
 */
function MediaControls({
  op,
  media,
}: {
  op: Operator;
  media: { key: string; kind: "video" | "embed" };
}) {
  const controllable = media.kind === "video" || Boolean(embedOf(media.key)?.control);
  const r = op.mediaReport;
  // where it is now, between the output's reports
  const [, tick] = useState(0);
  useEffect(() => {
    if (!r?.playing) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [r?.playing, r?.when]);
  const [dragged, setDragged] = useState<number>();
  const seekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const at = dragged ?? (r ? followedAt(r) : 0);
  const duration = r?.duration ?? 0;
  const muted = r ? r.muted : op.mediaMuted;
  const known = Boolean(r && duration > 0);
  const seek = (to: number) => {
    setDragged(to);
    clearTimeout(seekTimer.current);
    seekTimer.current = setTimeout(() => {
      op.seekMedia(to);
      setDragged(undefined);
    }, 150);
  };
  const why = !controllable
    ? "This site's player can't be told what to do from here: take it off the output instead"
    : undefined;
  return (
    <div className="page-controls media-controls" role="toolbar" aria-label="Video" title={why}>
      <IconButton
        icon={op.mediaPlaying ? Pause : Play}
        label={op.mediaPlaying ? "Pause" : "Play"}
        disabled={!controllable}
        onClick={() => op.setMediaPlaying(!op.mediaPlaying)}
      />
      <IconButton
        icon={RotateCcw}
        label="Back to the start"
        disabled={!controllable}
        onClick={() => {
          op.seekMedia(0);
          op.setMediaPlaying(true);
        }}
      />
      <span className="media-time" data-testid="media-at">
        {known ? clock(at) : "–:––"}
      </span>
      <input
        type="range"
        className="media-seek"
        aria-label="Where the video is"
        min={0}
        max={known ? duration : 1}
        step={0.1}
        value={known ? Math.min(at, duration) : 0}
        disabled={!controllable || !known}
        title={
          known
            ? undefined
            : controllable
              ? "Where the video is shows once the output plays it"
              : why
        }
        onChange={(e) => seek(Number(e.target.value))}
      />
      <span className="media-time" data-testid="media-duration">
        {known ? clock(duration) : "–:––"}
      </span>
      <span className="sep" />
      <IconButton
        icon={muted ? VolumeX : Volume2}
        label={muted ? "Turn the sound on" : "Mute"}
        aria-pressed={muted}
        disabled={!controllable}
        // muted by the output's browser, not by the operator: it plays sound only once its window has been clicked
        {...(muted && !op.mediaMuted
          ? {
              title:
                "The browser kept the sound off: click the output window once, then turn the sound on",
            }
          : {})}
        onClick={() => (muted ? op.askSound() : op.setMediaMuted(true))}
      />
    </div>
  );
}

/** A live document page, on the Live monitor: scroll it a third of the screen at a time, zoom it, or show it full width or whole. */
function PageControls({
  page,
  view,
  onChange,
}: {
  page: { width: number; height: number };
  view: PageView;
  onChange(v: PageView): void;
}) {
  const whole = wholePageZoom(page);
  const step = 1080 / 3;
  const portrait = page.width < page.height;
  return (
    <div className="page-controls" role="toolbar" aria-label="Page">
      <IconButton
        icon={ArrowUp}
        label="Scroll the page up"
        disabled={view.y <= 0}
        onClick={() => onChange(scrollPage(page, view, 0, -step))}
      />
      <IconButton
        icon={ArrowDown}
        label="Scroll the page down"
        disabled={view.y >= 1 || pageRect(page, view, 1920, 1080).height <= 1080}
        onClick={() => onChange(scrollPage(page, view, 0, step))}
      />
      <span className="sep" />
      <IconButton
        icon={ZoomOut}
        label="Zoom out"
        disabled={view.zoom <= whole + 1e-6}
        onClick={() => onChange(zoomPage(page, view, 1 / 1.25))}
      />
      <span
        className="page-zoom"
        data-testid="page-zoom"
        title={portrait ? "Zoom (100%: the page fills the width)" : "Zoom"}
      >
        {Math.round(view.zoom * 100)}%
      </span>
      <IconButton
        icon={ZoomIn}
        label="Zoom in"
        disabled={view.zoom >= MAX_ZOOM}
        onClick={() => onChange(zoomPage(page, view, 1.25))}
      />
      <span className="sep" />
      {portrait && (
        <IconButton
          icon={MoveHorizontal}
          label="Full width"
          aria-pressed={view.zoom === 1}
          onClick={() => onChange({ ...view, zoom: 1, x: 0.5 })}
        />
      )}
      <IconButton
        icon={Scan}
        label="Whole page"
        aria-pressed={Math.abs(view.zoom - whole) < 1e-6}
        onClick={() => onChange({ zoom: whole, x: 0.5, y: 0 })}
      />
    </div>
  );
}

/**
 * Live's tabs (core/liveTabs.ts): each kind's last item, where it was left (a
 * presentation's slide, and the click on it its slideshow had played), the one
 * on the output marked. A tab's number is its key.
 */
const TAB_ICONS: Record<LiveTab, typeof Music> = {
  words: Type,
  songs: Music,
  bible: BookOpen,
  presentations: Presentation,
  media: ImageIcon,
};

/** The output plays the live presentation as its own slideshow (PowerPoint's, or LibreOffice's): an icon, not words, in Live's title bar or its tab. */
function SlideshowMark() {
  return (
    <span
      className="slideshow-mark"
      role="img"
      aria-label="Slideshow"
      title="The output plays this presentation's own slideshow, with its animations: Next plays its next animation, or goes on to its next slide"
    >
      <MonitorPlay size={14} strokeWidth={1.75} aria-hidden />
    </span>
  );
}

function LiveTabStrip({ op }: { op: Operator }) {
  const order = liveTabs(op.grouping);
  return (
    <div className="live-tabs" role="tablist" aria-label="Live's tabs">
      {order.map((tab, i) => {
        const x = op.tabs.shown[tab];
        if (!x) return null;
        const on = op.tabs.active === tab;
        const count = op.slidesOf(x.item).length;
        const show = op.slideshowOf(x.item);
        const click =
          show && op.showAt?.file === show.file && op.showAt.index === x.index
            ? op.showAt.click
            : 0;
        const at = count > 1 ? `${x.index + 1}/${count}${click ? ` · click ${click}` : ""}` : "";
        const Icon = TAB_ICONS[tab];
        return (
          <div key={tab} className="live-tab" data-on={on || undefined}>
            <button
              type="button"
              role="tab"
              aria-selected={on}
              aria-label={`${LIVE_TAB_TITLES[tab]} tab: ${x.item.title}${at ? `, ${at}` : ""}`}
              aria-keyshortcuts={String(i + 1)}
              title={`${LIVE_TAB_TITLES[tab]}: ${x.item.title}${at ? ` (${at})` : ""}. Key ${i + 1}`}
              onClick={() => op.switchTab(tab)}
            >
              {on && tab === "presentations" && op.slideshowPlaying ? (
                <SlideshowMark />
              ) : (
                <Icon className="live-tab-icon" size={14} strokeWidth={1.75} aria-hidden />
              )}
              <span className="live-tab-item">{x.item.title}</span>
              {at && <span className="live-tab-at">{at}</span>}
            </button>
            <IconButton
              icon={X}
              className="live-tab-close"
              label={`Close the ${LIVE_TAB_TITLES[tab]} tab`}
              onClick={() => op.closeTab(tab)}
            />
          </div>
        );
      })}
    </div>
  );
}

function LiveControls({ op }: { op: Operator }) {
  const t = op.liveState.transition;
  return (
    <>
      <div className="button-group">
        <IconButton
          icon={ChevronLeft}
          label="Previous slide"
          disabled={!op.live || !op.presenting}
          onClick={() => op.step(-1)}
        />
        <IconButton
          icon={ChevronRight}
          label="Next slide"
          disabled={!op.live || !op.presenting}
          onClick={() => op.step(1)}
        />
      </div>
      <div className="button-group modes">
        {MODES.map(({ mode, label, key }) => (
          <button
            key={mode}
            type="button"
            className="mode-btn"
            disabled={!op.presenting}
            aria-label={label}
            aria-pressed={op.mode === mode}
            aria-keyshortcuts={key}
            title={
              mode === "logo" && !op.settings.logo
                ? `${label} (${key}): no logo chosen yet; click to choose one`
                : `${label} (${key})`
            }
            // with no logo to show, the button leads to where one is chosen
            onClick={() =>
              mode === "logo" && !op.settings.logo && op.mode !== "logo"
                ? op.setSettingsOpen("logo")
                : op.toggle(mode)
            }
          >
            {label} <Kbd>{key}</Kbd>
          </button>
        ))}
      </div>
      {/* Live empty: the output shows nothing, without having to show something else first */}
      <IconButton
        icon={X}
        label="Take off: Live is empty"
        disabled={!op.live}
        onClick={() => op.setLive(null)}
      />
      <IconButton
        icon={Undo2}
        label={
          op.backTo
            ? `Back to ${op.backTo.item.title}, as it was left (Backspace)`
            : "Back: to the tab on the output before (Backspace)"
        }
        aria-keyshortcuts="Backspace"
        disabled={!op.backTo}
        onClick={op.back}
      />
      <span className="spacer" />
      <div className="transition-picker">
        <select
          aria-label="Transition"
          title="Transition"
          value={`${t.kind}:${t.direction}`}
          onChange={(e) => {
            const [kind, direction] = e.target.value.split(":") as [TransitionKind, string];
            op.saveSettings({ ...op.settings, transition: { ...t, kind, direction } });
          }}
        >
          {(Object.keys(TRANSITIONS) as TransitionKind[]).flatMap((kind) => {
            const { title, directions } = TRANSITIONS[kind];
            return (directions.length ? directions : [""]).map((d) => (
              <option key={`${kind}:${d}`} value={`${kind}:${d}`}>
                {d ? `${title} ${d}` : title}
              </option>
            ));
          })}
        </select>
        <label className="suffix-input" title="Transition duration">
          <input
            aria-label="Transition duration (ms)"
            type="number"
            min={0}
            step={100}
            value={t.durationMs}
            onChange={(e) =>
              op.saveSettings({
                ...op.settings,
                transition: { ...t, durationMs: Math.max(0, Number(e.target.value)) },
              })
            }
          />
          <span>ms</span>
        </label>
      </div>
    </>
  );
}

// ---- keyboard shortcuts

const SHORTCUTS: [string, string[]][] = [
  ["Next slide", ["→", "↓", "Space", "Page Down"]],
  ["Previous slide", ["←", "↑", "Page Up"]],
  ["Put the preview live", ["Enter"]],
  ["Back to the tab on the output before", ["Backspace"]],
  ["Live's tabs (Words, Presentations, Media)", ["1", "2", "3"]],
  ["Black", ["B"]],
  ["Clear the text", ["C"]],
  ["Logo", ["L"]],
  ["Show these shortcuts", ["?"]],
];

function Shortcuts({ onClose }: { onClose(): void }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal shortcuts"
        role="dialog"
        aria-label="Keyboard shortcuts"
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header>
          <h2>Keyboard shortcuts</h2>
          <span className="spacer" />
          <IconButton icon={X} label="Close" autoFocus onClick={onClose} />
        </header>
        <dl>
          {SHORTCUTS.map(([what, keys]) => (
            <div key={what}>
              <dt>{what}</dt>
              <dd>
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </dd>
            </div>
          ))}
        </dl>
        <p className="muted">The shortcuts work anywhere except while typing in a text field.</p>
      </div>
    </div>
  );
}
