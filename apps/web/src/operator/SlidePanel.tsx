import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SlideContent, Theme } from "@ewport/core";
import type { OutputMode } from "../platform.ts";
import { SlideView } from "../SlideView.tsx";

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
}

/** A large view of one slide above thumbnails of all of them: the Preview and Live panes. */
export function SlidePanel({ title, slides, theme, index, mode, logo, onSelect, onActivate, actions, className }: SlidePanelProps) {
  const [mainRef, mainWidth] = useWidth<HTMLDivElement>();
  const current = slides[index] ?? null;
  return (
    <section className={`panel slide-panel ${className ?? ""}`}>
      <header>
        <h2>{title}</h2>
        <div className="actions">{actions}</div>
      </header>
      <div className="slide-main" ref={mainRef}>
        {mainWidth > 0 && <SlideView slide={current} theme={theme} mode={mode} logo={logo} width={Math.min(mainWidth, 720)} />}
      </div>
      <ol className="thumbs">
        {slides.map((s, i) => (
          <li
            key={i}
            className={i === index ? "selected" : undefined}
            onClick={() => onSelect(i)}
            onDoubleClick={() => onActivate?.(i)}
          >
            <SlideView slide={s} theme={theme} width={152} still />
            <span className="thumb-label">{s.label || i + 1}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
