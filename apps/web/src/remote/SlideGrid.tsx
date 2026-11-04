import type { SlideContent, Theme } from "@ewport/core";
import { useEffect, useRef } from "react";
import { ThumbFrame } from "./Monitor.tsx";

/** A panel's slides, a picture each, in rows: the one shown marked; a tap picks one. */
export function SlideGrid({
  slides,
  theme,
  index,
  onPick,
  label,
  live,
}: {
  slides: SlideContent[];
  theme: Theme | null;
  index: number;
  onPick(i: number): void;
  label: string;
  live?: boolean;
}) {
  const list = useRef<HTMLOListElement>(null);
  // the one shown kept in sight in its panel, where the panel scrolls (a laptop's column); never the page itself
  useEffect(() => {
    const el = list.current?.children[index] as HTMLElement | undefined;
    const box = el?.closest(".panel") as HTMLElement | null;
    if (
      !el ||
      !box ||
      box.scrollHeight <= box.clientHeight ||
      getComputedStyle(box).overflowY === "visible"
    )
      return;
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top) box.scrollTop -= b.top - a.top + 8;
    else if (a.bottom > b.bottom) box.scrollTop += a.bottom - b.bottom + 8;
  }, [index, slides]);
  if (!slides.length) return null;
  return (
    <ol className={`slide-grid${live ? " live" : ""}`} ref={list} aria-label={label}>
      {slides.map((s, i) => (
        <li key={i}>
          <button
            type="button"
            className="thumb"
            aria-current={i === index}
            aria-label={`${s.label || `Slide ${i + 1}`}, ${i + 1} of ${slides.length}`}
            onClick={() => onPick(i)}
          >
            <ThumbFrame slide={s} theme={theme} />
            <span className="thumb-meta">
              <span className="thumb-label">{s.label || `Slide ${i + 1}`}</span>
              <span className="thumb-num">{i + 1}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
