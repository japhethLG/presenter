// Everything the operator window knows and does: the library, the schedule,
// what is in Preview and Live, the output and its windows, alerts and the
// phone remote. The components only lay it out, reading it from
// OperatorContext.tsx. Each part is a hook of its own beside this file; this
// one calls them in order (effects run in the order the hooks are called) and
// returns what they make, as one object.
import { newSong } from "../editors/SongEditor.tsx";
import { operatorActions } from "./actions.ts";
import { useAlerts } from "./useAlerts.ts";
import { useCompanion } from "./useCompanion.ts";
import { useDecks } from "./useDecks.ts";
import { useDialogs } from "./useDialogs.ts";
import { useHistory } from "./useHistory.ts";
import { useImports } from "./useImports.ts";
import { useLibrary } from "./useLibrary.ts";
import { useLive } from "./useLive.ts";
import { type Shown, useLiveTabs } from "./useLiveTabs.ts";
import { usePresenting } from "./usePresenting.ts";
import { useSchedule } from "./useSchedule.ts";
import { useSettings } from "./useSettings.ts";
import { useSlides } from "./useSlides.ts";
import { useStatus } from "./useStatus.ts";
import { useSync } from "./useSync.ts";

export { MEDIA_FILES } from "./libraryFiles.ts";
export type { EditingFile } from "./useDialogs.ts";
export type { Shown } from "./useLiveTabs.ts";

/**
 * `planner`: the planner page (/plan) prepares schedules with the same
 * library and schedule, but has no Live: nothing goes live (so no output or
 * stage window opens, and nothing is written to the History), it never speaks
 * on the output channel (the operator's output may be open in this browser),
 * and the keyboard shortcuts are off.
 *
 * Of the operator windows open in one browser, one presents (usePresenting.ts).
 */
export function useOperator({ planner = false }: { planner?: boolean } = {}) {
  // The order is that of the effects, which run in the order their hooks are called (and keep
  // the order they had as one hook): Live's tabs regroup and the presenting lock is asked for;
  // the companion is looked for; the History and the library load; the sync starts; then Live's
  // own (auto-advance, History entries, media, the bus, the keyboard, the windows). Each hook
  // gets what it needs of the ones before it.
  const { toast, setToast, setStatus } = useStatus();
  const { settings, setSettings, saveSettings } = useSettings();
  const liveTabs = useLiveTabs({ settings });
  const { preview, setPreview, tabs, setTabs, grouping, live, setLive, mode } = liveTabs;
  const { presenting, passive, takeOver } = usePresenting({ planner });
  const {
    editing,
    setEditing,
    editingTheme,
    setEditingTheme,
    editingFile,
    setEditingFile,
    aiTemplateOpen,
    setAiTemplateOpen,
    remoteOpen,
    setRemoteOpen,
    helpOpen,
    setHelpOpen,
    settingsOpen,
    setSettingsOpen,
    aiDocument,
    setAiDocument,
    deleting,
    setDeleting,
  } = useDialogs();
  const {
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
  } = useAlerts();
  const { officeApps, setCompanion } = useCompanion();
  const { history, loadHistory, showings, deleteHistory, historyItem } = useHistory({
    preview,
    setPreview,
  });

  const library = useLibrary({ settings, saveSettings, setStatus, setEditingTheme });
  const {
    songs,
    themes,
    presentations,
    media,
    links,
    files,
    bibles,
    collections,
    setCollections,
    reload,
    downloadFile,
    downloadOriginal,
    deleteFile,
    addMedia,
    uploadMedia,
    saveTheme,
    templates,
    deleteTheme,
    saveCollection,
    deleteCollection,
    addLink,
    linkItem,
    downloadLink,
    defaultBible,
  } = library;

  const {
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
  } = useSchedule({ ...library, preview, setPreview, setTabs, setStatus });
  useSync({
    reload,
    setSettings,
    setCollections,
    loadHistory,
    schedule,
    setSchedule,
    setSchedules,
    setStatus,
  });

  const {
    addDocumentPresentation,
    addPages,
    editPresentation,
    drawPresentation,
    newPresentation,
    addPptxSlides,
    addDeck,
    renamePresentation,
    templateFromPresentation,
    editTemplate,
    newTemplate,
    renameTemplate,
  } = useDecks({ ...library, settings, setEditingFile, setCompanion, setStatus });
  const {
    documents,
    setDocuments,
    importFiles,
    addDocumentSongs,
    importLyricSheets,
    aiFromFile,
    importFile,
    importProfile,
  } = useImports({ addMedia, reload, saveCollection, setAiDocument, setStatus });

  const {
    currentSlides,
    slidesOf,
    themeOf,
    songOf,
    previewSong,
    previewPresentation,
    previewSlides,
    liveSlides,
  } = useSlides({ songs, bibles, presentations, themes, settings, history, preview, live });
  const {
    saveSong,
    deleteSongs,
    deleteLink,
    deleteNotes,
    deletePresentation,
    deleteBible,
    deleteMedia,
  } = operatorActions({
    ...library,
    schedule,
    saveSchedule,
    preview,
    setPreview,
    live,
    tabs,
    setTabs,
    editing,
    setEditing,
    setDeleting,
    themeOf,
    settings,
    saveSettings,
    setStatus,
  });

  const {
    goLive,
    backTo,
    back,
    switchTab,
    closeTab,
    step,
    canStep,
    showAt,
    slideshowOf,
    liveShow,
    playing,
    toggle,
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
    liveState,
    openWindows,
    openWindow,
    toggleWindow,
  } = useLive({
    ...liveTabs,
    planner,
    presenting,
    passive,
    settings,
    alerts,
    stageMessage,
    timerEndsAt,
    presentations,
    bibles,
    schedule,
    liveSlides,
    slidesOf,
    themeOf,
    songOf,
    showings,
    loadHistory,
    setHelpOpen,
    setStatus,
  });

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
    /** Whether Next (1) or Previous (-1) would do anything (the remote's buttons). */
    canStep,
    setStatus,
    newSong,
    /** The output plays the live presentation in LibreOffice (output/Slideshow.tsx). */
    slideshowPlaying: Boolean(liveShow && playing === liveShow.file),
  };
}

export type Operator = ReturnType<typeof useOperator>;
