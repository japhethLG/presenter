import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  PAGE_VIEW,
  scrollPage,
  zoomPage,
  type PageView,
  type SlideContent,
  type Theme,
  type Transition,
} from "@ewport/core";
import type { OutputMode } from "../../shared/platform/platform.ts";
import { PageViewContext, SlideView, STAGE_W } from "../../shared/slides/SlideView.tsx";
import { TransitionStage } from "../../shared/slides/TransitionStage.tsx";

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

  const name = kind === "live" ? "Live" : "Preview";
  // the monitor's pixels in the stage's units
  const toStage = width ? STAGE_W / width : 1;
  const drag = useRef<{ x: number; y: number } | null>(null);
  const movable = page && pageView && onPageView ? { page, view: pageView, set: onPageView } : null;
  return (
    <section className={`panel slide-panel ${kind}`} aria-label={name}>
      <header className="panel-head">
        <span className="eyebrow">{name}</span>
        {tabs ?? <span className="panel-title">{title ?? ""}</span>}
        {kind === "live" && mode && mode !== "normal" && <span className="mode-tag">{mode}</span>}
        {tag}
      </header>
      <div className="slide-body" ref={bodyRef}>
        <div className="monitor-wrap">
          <div
            className={`monitor ${title ? "on-air" : ""}${movable ? " movable" : ""}`}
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
              // its clicks are the tools', not a drag of the page under them
              <div
                className="monitor-tools"
                onPointerDown={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
              >
                {monitorTools}
              </div>
            )}
          </div>
        </div>
        <div className="slide-bar">{bar}</div>
        {slides.length === 0 ? (
          <p className="thumbs-empty">{empty}</p>
        ) : (
          <ol className={`thumbs ${strip ? "strip" : "tiles"}`} ref={list}>
            {slides.map((s, i) => (
              <li
                key={i}
                className="thumb"
                data-testid="slide-thumb"
                aria-current={i === index}
                onClick={() => onSelect(i)}
                onDoubleClick={() => onActivate?.(i)}
              >
                <div className="thumb-frame">
                  <SlideView slide={s} theme={theme} width={THUMB_W} still />
                </div>
                <div className="thumb-meta">
                  <span className="thumb-label" data-testid="slide-label">
                    {s.label || i + 1}
                  </span>
                  {s.label && <span className="thumb-num">{i + 1}</span>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
