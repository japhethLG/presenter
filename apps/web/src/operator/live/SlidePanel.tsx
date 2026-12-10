import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  PAGE_VIEW,
  scrollPage,
  zoomPage,
  type PageView,
  type SlideContent,
  type Theme,
  type Transition,
} from "@presenter/core";
import type { OutputMode } from "../../shared/platform/platform.ts";
import { PageViewContext, SlideView, STAGE_W } from "../../shared/slides/SlideView.tsx";
import { TransitionStage } from "../../shared/slides/TransitionStage.tsx";
import { cn, Eyebrow, Panel, PanelHead, PanelTitle } from "../../shared/ui/index.ts";

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Live's title: red, after a red dot with a soft ring. */
const LIVE_EYEBROW = [
  "text-live inline-flex items-center gap-1.5",
  "before:content-[''] before:w-[7px] before:h-[7px] before:rounded-[50%] before:bg-live",
  "before:[box-shadow:0_0_0_3px_var(--live-soft)]",
].join(" ");

export const THUMB_W = 144;
// one row of thumbnails: the slide, its label strip, the padding around them
const ROW = Math.round((THUMB_W * 9) / 16) + 22 + 16;
const BAR = 40;
const MONITOR_PAD = 12;

/**
 * How big the monitor can be: as large as fits, but always leaving at least
 * one full row of thumbnails, since picking the next slide is the operator's main job.
 */
export function monitorWidth(w: number, h: number) {
  const byHeight = h - BAR - ROW - 2 * MONITOR_PAD;
  const height = Math.max(72, Math.min(byHeight, ((w - 2 * MONITOR_PAD) * 9) / 16, 405));
  return Math.floor((height * 16) / 9);
}

export interface SlidePanelProps {
  kind: "preview" | "live";
  /** The item's title, if there is one. */
  title?: string;
  slides: SlideContent[];
  theme: Theme | null;
  index: number;
  mode?: OutputMode;
  logo?: string;
  onSelect(index: number): void;
  onActivate?(index: number): void;
  /** The controls under the monitor. */
  bar: ReactNode;
  /** What the slide list says when there are no slides. */
  empty: string;
  /** Animate the monitor (Live only). */
  transition?: Transition;
  /** A document's page on the monitor, and how it is scrolled and zoomed (Live only): the wheel scrolls it, a drag moves it, a pinch zooms it. */
  page?: { width: number; height: number };
  pageView?: PageView;
  onPageView?(view: PageView): void;
  /** Controls over the monitor's corner (a live page's scroll and zoom). */
  monitorTools?: ReactNode;
  /** Beside the title: how Live is shown, when that is worth knowing. */
  tag?: ReactNode;
  /** In the title's place (the tab on the output says it): Live's tabs, when there is more than one to switch between. Preview and Live stay level. */
  tabs?: ReactNode;
}

/** A monitor showing one slide, a bar of controls, and thumbnails of all the slides: the Preview and Live panels. */
export function SlidePanel({
  kind,
  title,
  slides,
  theme,
  index,
  mode,
  logo,
  onSelect,
  onActivate,
  bar,
  empty,
  transition,
  page,
  pageView,
  onPageView,
  monitorTools,
  tag,
  tabs,
}: SlidePanelProps) {
  const [bodyRef, body] = useSize<HTMLDivElement>();
  const list = useRef<HTMLOListElement>(null);
  const current = slides[index] ?? null;
  const width = body.w ? monitorWidth(body.w, body.h) : 0;
  // with room for less than two rows the thumbnails become one strip that scrolls sideways
  const thumbsHeight = body.h - BAR - (width * 9) / 16 - 2 * MONITOR_PAD;
  const strip = thumbsHeight < 2 * ROW;

  // one strip: a mouse's wheel scrolls it sideways (a trackpad's sideways swipe does already)
  useEffect(() => {
    const el = list.current;
    if (!el || !strip) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [strip, slides.length === 0]);

  // keep the selected slide in view as it moves (arrow keys, auto-advance)
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index, slides]);

  const live = kind === "live";
  const name = live ? "Live" : "Preview";
  // the monitor's pixels in the stage's units
  const toStage = width ? STAGE_W / width : 1;
  const drag = useRef<{ x: number; y: number } | null>(null);
  const movable = page && pageView && onPageView ? { page, view: pageView, set: onPageView } : null;
  return (
    <Panel aria-label={name}>
      <PanelHead className="gap-2.5">
        <Eyebrow className={cn(live && LIVE_EYEBROW)}>{name}</Eyebrow>
        {tabs ?? <PanelTitle>{title ?? ""}</PanelTitle>}
        {live && mode && mode !== "normal" && (
          <span className="text-xs font-semibold uppercase tracking-[0.06em] py-0.5 px-1.5 rounded-sm bg-live-fill text-white">
            {mode}
          </span>
        )}
        {tag}
      </PanelHead>
      <div className="flex-1 min-h-0 flex flex-col" ref={bodyRef}>
        <div className="flex-none flex justify-center p-3 bg-monitor-well">
          <div
            className={cn(
              "group/monitor relative bg-black [box-shadow:0_0_0_1px_var(--border)]",
              // on air: Live, with something on it
              live && title && "[box-shadow:0_0_0_1px_var(--live)]",
              movable && "cursor-grab touch-none active:cursor-grabbing",
            )}
            data-testid="monitor"
            style={{ width, height: (width * 9) / 16 }}
            title={
              movable ? "Scroll or drag to move the page; pinch or Ctrl-scroll to zoom" : undefined
            }
            onWheel={
              movable
                ? (e) =>
                    movable.set(
                      e.ctrlKey
                        ? zoomPage(movable.page, movable.view, Math.exp(-e.deltaY / 200))
                        : scrollPage(
                            movable.page,
                            movable.view,
                            e.deltaX * toStage,
                            e.deltaY * toStage,
                          ),
                    )
                : undefined
            }
            onPointerDown={
              movable
                ? (e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { x: e.clientX, y: e.clientY };
                  }
                : undefined
            }
            onPointerMove={
              movable
                ? (e) => {
                    if (!drag.current) return;
                    // the page follows the pointer
                    movable.set(
                      scrollPage(
                        movable.page,
                        movable.view,
                        (drag.current.x - e.clientX) * toStage,
                        (drag.current.y - e.clientY) * toStage,
                      ),
                    );
                    drag.current = { x: e.clientX, y: e.clientY };
                  }
                : undefined
            }
            onPointerUp={movable ? () => (drag.current = null) : undefined}
          >
            <PageViewContext.Provider value={pageView ?? PAGE_VIEW}>
              {width > 0 &&
                (transition ? (
                  <TransitionStage
                    state={{ slide: current, theme, mode: mode ?? "normal", logo, transition }}
                    transition={transition}
                    width={width}
                  />
                ) : (
                  <SlideView slide={current} theme={theme} mode={mode} logo={logo} width={width} />
                ))}
            </PageViewContext.Provider>
            {monitorTools && (
              // its clicks are the tools', not a drag of the page under them; a video's span the monitor's foot
              <div
                className="absolute right-2 bottom-2 cursor-default has-[[data-slot=media-controls]]:left-2"
                onPointerDown={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {monitorTools}
              </div>
            )}
          </div>
        </div>
        <div
          data-slot="slide-bar"
          className="flex-none h-10 flex items-center gap-2 px-2 border-y border-y-surface-0 bg-surface-1"
        >
          {bar}
        </div>
        {slides.length === 0 ? (
          <p className="p-4 text-fg-subtle text-sm">{empty}</p>
        ) : (
          <ol
            data-slot="thumbs"
            data-layout={strip ? "strip" : "tiles"}
            className={cn(
              "list-none m-0 p-2 flex-1 min-h-0 flex gap-2",
              strip
                ? "flex-nowrap overflow-x-auto overflow-y-hidden items-start"
                : "flex-wrap content-start overflow-auto",
            )}
            ref={list}
          >
            {slides.map((s, i) => {
              const at = i === index;
              return (
                <li
                  key={i}
                  className="group/thumb flex-none w-36 cursor-pointer select-none"
                  data-testid="slide-thumb"
                  aria-current={at}
                  onClick={() => onSelect(i)}
                  onDoubleClick={() => onActivate?.(i)}
                >
                  <div
                    className={cn(
                      "rounded-[3px] overflow-hidden [transition:box-shadow_var(--ease)]",
                      // the current slide's ring, pointed at or not
                      at
                        ? live
                          ? "[box-shadow:0_0_0_2px_var(--live)]"
                          : "[box-shadow:0_0_0_2px_var(--accent)]"
                        : "[box-shadow:0_0_0_1px_var(--border-strong)] group-hover/thumb:[box-shadow:0_0_0_1px_var(--hover-ring)]",
                    )}
                  >
                    <SlideView slide={s} theme={theme} width={THUMB_W} still />
                  </div>
                  <div className="flex justify-between gap-1.5 h-5.5 items-center px-0.5 text-xs">
                    <span
                      className={cn(
                        "text-fg-muted overflow-hidden text-ellipsis whitespace-nowrap",
                        at && "text-fg font-medium",
                      )}
                      data-testid="slide-label"
                    >
                      {s.label || i + 1}
                    </span>
                    {s.label && <span className="text-fg-subtle tabular-nums">{i + 1}</span>}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Panel>
  );
}
