// Driving Live and the output: going live, Back and Live's tabs, stepping through slides and on
// into the next item, auto-advance, the live video and document page, the state the output is
// sent, the bus to the other windows, the keyboard and the output windows.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  backLive,
  closeLive,
  DEFAULT_TRANSITION,
  PAGE_VIEW,
  previousLive,
  switchLive,
  type HistoryEntry,
  type LiveTab,
  type LiveTabsState,
  type PageView,
  type ScheduleItem,
  type SlideContent,
} from "@presenter/core";
import {
  desktop,
  outputBus,
  type BusMessage,
  type LiveState,
  type OutputMode,
} from "../../shared/platform/platform.ts";
import { device, type Settings } from "../../shared/data/store.ts";
import type { Dialogs } from "./useDialogs.ts";
import { useHistoryRecording, type History } from "./useHistory.ts";
import type { Library } from "./useLibrary.ts";
import type { LiveTabs, Shown } from "./useLiveTabs.ts";
import { useMediaPlayback } from "./useMediaPlayback.ts";
import { useOutputWindows } from "./useOutputWindows.ts";
import type { ScheduleState } from "./useSchedule.ts";
import { useShortcuts } from "./useShortcuts.ts";
import { useSlideshow } from "./useSlideshow.ts";
import type { Slides } from "./useSlides.ts";
import type { SetStatus } from "./useStatus.ts";
import type { useAlerts } from "./useAlerts.ts";

export function useLive({
  planner,
  presenting,
  passive,
  settings,
  preview,
  setPreview,
  tabs,
  setTabs,
  live,
  setLive,
  resumed,
  setResumed,
  grouping,
  mode,
  setMode,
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
}: LiveTabs &
  Pick<ReturnType<typeof useAlerts>, "alerts" | "stageMessage" | "timerEndsAt"> &
  Pick<Library, "presentations" | "bibles"> &
  Pick<ScheduleState, "schedule"> &
  Pick<Slides, "liveSlides" | "slidesOf" | "themeOf" | "songOf"> &
  Pick<History, "showings" | "loadHistory"> &
  Pick<Dialogs, "setHelpOpen"> & {
    planner: boolean;
    presenting: boolean;
    passive: boolean;
    settings: Settings;
    setStatus: SetStatus;
  }) {
  // the channel to the output and stage windows, and to the other operator windows (created ahead
  // of what posts on it: the slideshow's clicks and the media controls)
  const bus = useMemo(outputBus, []);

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

  const { slideshowOf, playing, setPlaying, liveShow, showAt, step, onShow } = useSlideshow({
    live,
    setLive,
    mode,
    passive,
    presentations,
    liveSlides,
    move,
    bus,
  });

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

  useHistoryRecording({
    passive,
    tabs,
    live,
    liveSlides,
    schedule,
    songOf,
    bibles,
    showings,
    loadHistory,
  });

  const {
    liveMedia,
    mediaPlaying,
    setMediaPlaying,
    mediaMuted,
    setMediaMuted,
    soundAsk,
    askSound,
    mediaReport,
    setMediaReport,
    mediaKeyRef,
    seekMedia,
  } = useMediaPlayback({ live, liveSlides, passive, bus });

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

  useShortcuts({
    passive,
    step,
    toggle,
    settings,
    mode,
    setStatus,
    preview,
    goLive,
    back,
    grouping,
    switchTab,
    setHelpOpen,
  });

  const { popups, openWindows, openWindow, toggleWindow } = useOutputWindows({
    passive,
    live,
    setStatus,
  });

  /**
   * Whether Next (1) or Previous (-1) would do anything (move, above): another slide of the live
   * item, or the next or previous schedule item. A presentation the output's slideshow plays may
   * have clicks left on any slide: both do something then.
   */
  const canStep = (by: 1 | -1) => {
    if (!live) return false;
    if (liveShow && playing === liveShow.file) return true;
    const index = live.index + by;
    if (index >= 0 && index < liveSlides.length) return true;
    const at = schedule.items.findIndex((x) => x.id === live.item.id);
    return at >= 0 && Boolean(schedule.items[at + by]);
  };

  return {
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
  };
}
