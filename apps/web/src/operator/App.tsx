import { useRef, useState } from "react";
import { MonitorPlay, ExternalLink, Link2, Pencil, Plus } from "lucide-react";
import {
  copyTheme,
  embedOf,
  isBuiltIn,
  linkName,
  linkSite,
  newTheme,
  themesOf,
  type ScheduleItem,
} from "@presenter/core";
import { useAutopilot } from "./listening/useAutopilot.ts";
import { MediaPlaybackContext } from "../shared/slides/MediaPlayback.ts";
import { useRemoteHost } from "./remote/useRemoteHost.ts";
import { openLink } from "../shared/platform/platform.ts";
import { Settings } from "./settings/Settings.tsx";
import { DeletePresentationDialog } from "./documents/DeletePresentation.tsx";
import { DocumentImport } from "./documents/DocumentImport.tsx";
import { LyricSheetImport } from "./documents/LyricSheetImport.tsx";
import { DocumentSlidesDialog } from "./documents/DocumentSlides.tsx";
import { TemplateAiDialog } from "./editors/TemplateAi.tsx";
import { FileEditor } from "./editors/OfficeAppEditor.tsx";
import { Library } from "./library/Library.tsx";
import { MEDIA_ACCEPT } from "./library/Media.tsx";
import { SongEditor } from "./editors/SongEditor.tsx";
import { ThemeEditor } from "./editors/ThemeEditor.tsx";
import { SlidePanel } from "./live/SlidePanel.tsx";
import {
  Button,
  cn,
  ICON,
  Input,
  Kbd,
  Menu,
  Spacer,
  Toast,
  type MenuEntry,
} from "../shared/ui/index.ts";
import { useOperator } from "./state/useOperator.ts";
import { OperatorProvider } from "./state/OperatorContext.tsx";
import { useListening } from "./listening/useListening.ts";
import { loadLayout, type Layout, LAYOUT_KEY } from "./layout/panelSizes.ts";
import { TopBar } from "./layout/TopBar.tsx";
import { SchedulePanel } from "./schedule/SchedulePanel.tsx";
import { Splitter } from "./layout/Splitter.tsx";
import { HeardStrip } from "./listening/HeardStrip.tsx";
import { LiveControls } from "./live/LiveControls.tsx";
import { LiveTabStrip, SlideshowMark } from "./live/LiveTabStrip.tsx";
import { PageControls } from "./live/PageControls.tsx";
import { MediaControls } from "./live/MediaControls.tsx";
import { Shortcuts } from "./layout/Shortcuts.tsx";

/** Another operator window presents (usePresenting.ts PRESENTING): this one mirrors it. */
const PRESENTING_NOTE = cn(
  "[grid-row:1] flex items-center gap-3 py-1.5 pr-2 pl-3 border-b border-b-line",
  "bg-[color-mix(in_srgb,var(--warn)_12%,var(--surface-1))] text-sm text-fg-muted",
);

const STRONG = "text-fg font-semibold";

/**
 * The Links menu's button has words, not just an icon: a plain button's look (its own background,
 * so the position goes back to the initial one the old `background:` gave).
 */
const LABELLED_TRIGGER =
  "w-auto px-2.5 gap-1.5 bg-surface-2 bg-position-[initial] border-line-strong text-fg";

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
    // the components under it read `op` from the context (useOperatorContext)
    <OperatorProvider value={op}>
      <div className="h-screen flex flex-col">
        <TopBar
          listening={listening}
          remoteHost={remoteHost}
          onImport={() => fileInput.current?.click()}
          onImportFolder={() => folderInput.current?.click()}
          onOpenSchedule={() => scheduleInput.current?.click()}
          onSchedules={() => setPickerOpen(true)}
        />
        <Input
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
        <Input
          ref={lyricsInput}
          aria-label="Import lyric sheets"
          type="file"
          multiple
          accept=".docx"
          hidden
          onChange={(e) => {
            const files = e.target.files;
            if (files?.length)
              void op.importLyricSheets(files).finally(() => (e.target.value = ""));
          }}
        />
        <Input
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
        <Input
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
          className="flex-1 min-h-0 grid"
          style={{ gridTemplateColumns: `${layout.schedule}px 1px minmax(0, 1fr)` }}
        >
          <SchedulePanel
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
              saveLayout({
                ...layout,
                schedule: Math.round(Math.min(440, Math.max(180, e.clientX))),
              })
            }
          />
          <div
            className="grid min-w-0 min-h-0"
            ref={stageArea}
            style={{ gridTemplateRows: `minmax(0, ${top}fr) 1px minmax(0, ${1 - top}fr)` }}
          >
            {/* each in its own row, there or not: alone, an auto row would hold the monitors at their least */}
            <div
              data-slot="monitor-stack"
              className="grid grid-rows-[auto_auto_minmax(0,1fr)] min-h-0"
            >
              {!planner && !op.presenting && (
                // another operator window in this browser drives the output: this one shows what it shows
                <div className={PRESENTING_NOTE} role="status" data-testid="presenting-note">
                  <span className="flex-1 min-w-0">
                    <strong className={STRONG}>Another window is presenting.</strong> This one shows
                    what it shows; Live, the output and the shortcuts are that one&apos;s.
                  </span>
                  <Button type="button" variant="primary" onClick={op.takeOver}>
                    Take over
                  </Button>
                </div>
              )}
              {!planner && listening.state !== "off" && (
                <HeardStrip listening={listening} autopilot={autopilot} />
              )}
              <div
                data-slot="monitors"
                className={cn(
                  "[grid-row:3] grid gap-px bg-surface-0 min-h-0",
                  planner ? "grid-cols-[minmax(0,1fr)]" : "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]",
                )}
              >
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
                        <Button
                          type="button"
                          onClick={() => op.setEditing({ song: op.previewSong!, isNew: false })}
                        >
                          <Pencil {...ICON} aria-hidden /> Edit song
                        </Button>
                      )}
                      {op.previewPresentation && (
                        <Button
                          type="button"
                          onClick={() => void op.editPresentation(op.previewPresentation!)}
                        >
                          <Pencil {...ICON} aria-hidden /> Edit presentation
                        </Button>
                      )}
                      {op.previewSong?.links?.length ? (
                        <Menu
                          label="Links"
                          triggerClassName={LABELLED_TRIGGER}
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
                        <Button
                          type="button"
                          onClick={() => op.addToSchedule(stripId(preview.item))}
                        >
                          <Plus {...ICON} aria-hidden /> Add to schedule
                        </Button>
                      )}
                      <Spacer />
                      {!planner && (
                        <Button
                          type="button"
                          variant="primary"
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
                        </Button>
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
                      bar={<LiveControls />}
                      tabs={liveStrip ? <LiveTabStrip /> : undefined}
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
                          <MediaControls media={op.liveMedia} />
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
        {op.editingFile && (
          <FileEditor {...op.editingFile} onClose={() => op.setEditingFile(null)} />
        )}
        {op.aiTemplateOpen && <TemplateAiDialog onClose={() => op.setAiTemplateOpen(false)} />}
        {op.aiDocument && (
          <DocumentSlidesDialog doc={op.aiDocument.doc} onClose={() => op.setAiDocument(null)} />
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
              doc={op.documents[0]}
              onDone={() => op.setDocuments((q) => q.slice(1))}
            />
          ) : (
            <DocumentImport
              key={op.documents[0].name}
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
    </OperatorProvider>
  );
}

/** A library item shown in Preview carries the placeholder id "library"; the schedule gives it a real one. */
const stripId = ({ id: _, ...item }: ScheduleItem) => item;
