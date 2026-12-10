// A PowerPoint presentation played by LibreOffice on the output (output/Slideshow.tsx): stepping
// through its clicks, and following what the output says of it.
import { useRef, useState } from "react";
import type { ScheduleItem, SlideContent } from "@presenter/core";
import type { BusMessage, OutputMode } from "../../shared/platform/platform.ts";
import { device } from "../../shared/data/store.ts";
import type { Library } from "./useLibrary.ts";
import type { LiveTabs } from "./useLiveTabs.ts";

export function useSlideshow({
  live,
  setLive,
  mode,
  passive,
  presentations,
  liveSlides,
  move,
  bus,
}: Pick<LiveTabs, "live" | "setLive"> &
  Pick<Library, "presentations"> & {
    mode: OutputMode;
    passive: boolean;
    liveSlides: SlideContent[];
    move: (by: number) => void;
    bus: BroadcastChannel;
  }) {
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

  return { slideshowOf, playing, setPlaying, liveShow, showAt, step, onShow };
}
