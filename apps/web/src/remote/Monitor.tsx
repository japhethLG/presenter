import type { SlideContent, Theme } from "@presenter/core";
import { useEffect, useRef, useState } from "react";
import { SlideView } from "../shared/slides/SlideView.tsx";
import type { RemoteState } from "@presenter/protocol";
import { cn } from "./ui/cn.ts";

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(() => setW(el.clientWidth));
    o.observe(el);
    setW(el.clientWidth);
    return () => o.disconnect();
  }, []);
  return [ref, w] as const;
}

/** A slide as it looks; `empty` says what nothing means there. */
export function Monitor({
  slide,
  theme,
  mode,
  logo,
  live,
  empty,
}: {
  slide: SlideContent | null;
  theme: Theme | null;
  mode?: RemoteState["mode"];
  logo?: string;
  live?: boolean;
  empty?: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  return (
    <div
      data-slot="monitor"
      className={cn(
        "relative w-full aspect-[16/9] max-w-full bg-black rounded-md overflow-hidden",
        live
          ? "[box-shadow:0_0_0_2px_var(--live-fill)]"
          : "[box-shadow:0_0_0_1px_var(--border-strong)]",
      )}
      ref={ref}
    >
      {w > 0 && <SlideView slide={slide} theme={theme} mode={mode} logo={logo} width={w} />}
      {!slide && empty && (
        <span className="absolute inset-0 grid place-items-center p-3 text-center text-md text-fg-subtle">
          {empty}
        </span>
      )}
    </div>
  );
}

/**
 * A slide's picture, as wide as its place in the grid; ringed when it's the one shown (its button,
 * `group/thumb`, aria-current): in the accent, or on Live (`live`) in Live's red.
 */
export function ThumbFrame({
  slide,
  theme,
  live,
}: {
  slide: SlideContent;
  theme: Theme | null;
  live?: boolean;
}) {
  const [ref, w] = useWidth<HTMLSpanElement>();
  return (
    <span
      className={cn(
        "block w-full aspect-[16/9] rounded-md overflow-hidden bg-black [box-shadow:0_0_0_1px_var(--border-strong)]",
        live
          ? "group-aria-current/thumb:[box-shadow:0_0_0_2px_var(--live-fill)]"
          : "group-aria-current/thumb:[box-shadow:0_0_0_2px_var(--accent)]",
      )}
      ref={ref}
    >
      {w > 0 && <SlideView slide={slide} theme={theme} width={w} still />}
    </span>
  );
}
