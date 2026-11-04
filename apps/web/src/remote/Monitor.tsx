import type { SlideContent, Theme } from "@ewport/core";
import { useEffect, useRef, useState } from "react";
import { SlideView } from "../shared/slides/SlideView.tsx";
import type { RemoteState } from "@ewport/protocol";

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
    <div className={`monitor${live ? " on-air" : ""}`} ref={ref}>
      {w > 0 && <SlideView slide={slide} theme={theme} mode={mode} logo={logo} width={w} />}
      {!slide && empty && <span className="monitor-empty">{empty}</span>}
    </div>
  );
}

/** A slide's picture, as wide as its place in the grid. */
export function ThumbFrame({ slide, theme }: { slide: SlideContent; theme: Theme | null }) {
  const [ref, w] = useWidth<HTMLSpanElement>();
  return (
    <span className="thumb-frame" ref={ref}>
      {w > 0 && <SlideView slide={slide} theme={theme} width={w} still />}
    </span>
  );
}
