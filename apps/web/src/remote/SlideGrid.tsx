import type { SlideContent, Theme } from "@presenter/core";
import { useEffect, useRef } from "react";
import { ThumbFrame } from "./Monitor.tsx";
import { Button } from "./ui/Button.tsx";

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
    const box = el?.closest('[data-slot="panel"]') as HTMLElement | null;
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
    <ol
      className="list-none m-0 p-0.5 grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2.5"
      ref={list}
      aria-label={label}
    >
      {slides.map((s, i) => (
        <li key={i}>
          <Button
            variant="bare"
            type="button"
            className={[
              "group/thumb w-full min-h-0 p-0 flex flex-col items-stretch gap-1 whitespace-normal",
              "hover:not-disabled:bg-transparent active:not-disabled:bg-transparent active:not-disabled:opacity-85",
            ].join(" ")}
            aria-current={i === index}
            aria-label={`${s.label || `Slide ${i + 1}`}, ${i + 1} of ${slides.length}`}
            onClick={() => onPick(i)}
          >
            <ThumbFrame slide={s} theme={theme} live={live} />
            <span className="flex justify-between gap-1.5 text-sm text-fg-muted">
              <span className="truncate group-aria-current/thumb:text-fg group-aria-current/thumb:font-semibold">
                {s.label || `Slide ${i + 1}`}
              </span>
              <span className="flex-none tabular-nums text-fg-subtle">{i + 1}</span>
            </span>
          </Button>
        </li>
      ))}
    </ol>
  );
}
