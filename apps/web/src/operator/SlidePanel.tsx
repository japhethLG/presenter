import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SlideContent, Theme, Transition } from "@ewport/core";
import type { OutputMode } from "../platform.ts";
import { SlideView } from "../SlideView.tsx";
import { TransitionStage } from "../TransitionStage.tsx";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface SlidePanelProps {
  /** The panel's accessible name: Preview or Live. */
  name: string;
  title: string;
  slides: SlideContent[];
  theme: Theme | null;
  index: number;
  mode?: OutputMode;
  logo?: string;
  onSelect(index: number): void;
  onActivate?(index: number): void;
  actions?: ReactNode;
  className?: string;
  /** Animate the large view (Live only). */
  transition?: Transition;
}

/** A large view of one slide above thumbnails of all of them: the Preview and Live panes. */
export function SlidePanel({ name, title, slides, theme, index, mode, logo, onSelect, onActivate, actions, className, transition }: SlidePanelProps) {
  const [mainRef, mainWidth] = useWidth<HTMLDivElement>();
  const current = slides[index] ?? null;
  return (
    <section className={`panel slide-panel ${className ?? ""}`} aria-label={name}>
      <header>
        <h2>{title}</h2>
        <div className="actions">{actions}</div>
      </header>
      <div className="slide-main" ref={mainRef} data-testid="monitor">
        {mainWidth > 0 &&
          (transition ? (
            <TransitionStage state={{ slide: current, theme, mode: mode ?? "normal", logo, transition }} transition={transition} width={Math.min(mainWidth, 720)} />
          ) : (
            <SlideView slide={current} theme={theme} mode={mode} logo={logo} width={Math.min(mainWidth, 720)} />
          ))}
      </div>
      <ol className="thumbs">
        {slides.map((s, i) => (
          <li
            key={i}
            className={i === index ? "selected" : undefined}
            data-testid="slide-thumb"
            aria-current={i === index}
            onClick={() => onSelect(i)}
            onDoubleClick={() => onActivate?.(i)}
          >
            <SlideView slide={s} theme={theme} width={152} still />
            <span className="thumb-label" data-testid="slide-label">{s.label || i + 1}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
