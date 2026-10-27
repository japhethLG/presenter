import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { directionVector, type Fill, type Transition } from "@ewport/core";
import type { LiveState } from "./platform.ts";
import { backgroundOf, SlideBackground, SlideText, Stage } from "./SlideView.tsx";

// The animated stage used by the output window and the Live view (never by
// thumbnails or Preview). It has two tracks, the background and the text, so
// a slide change under the same background animates only the text and a video
// background keeps playing (EasyWorship's LockBackground). Each track holds at
// most two layers: the current one and one leaving.

interface Layer<T> {
  id: number;
  key: string;
  data: T;
  leaving: boolean;
  transition: Transition;
}

type Frames = { in?: Keyframe[]; out?: Keyframe[]; outOnTop?: boolean; easing?: string };

/** Keyframes for the incoming and outgoing layer. Opaque tracks (backgrounds) can stay put under a cover; text must fade. */
function frames(t: Transition, opaque: boolean): Frames {
  const v = directionVector(t.direction);
  const away = (k: number) => `translate(${v.x * 100 * k}%, ${v.y * 100 * k}%)`;
  const fadeOut = opaque ? undefined : [{ opacity: 1 }, { opacity: 0 }];
  const fadeIn = opaque ? undefined : [{ opacity: 0 }, { opacity: 1 }];
  switch (t.kind) {
    case "none":
      return {};
    case "blend":
      return { in: [{ opacity: 0 }, { opacity: 1 }], out: [{ opacity: 1 }, { opacity: 0 }] };
    case "push":
      return { in: [{ transform: away(-1) }, { transform: "none" }], out: [{ transform: "none" }, { transform: away(1) }] };
    case "cover":
      return { in: [{ transform: away(-1) }, { transform: "none" }], out: fadeOut };
    case "reveal":
      return { in: fadeIn, out: [{ transform: "none" }, { transform: away(1) }], outOnTop: true };
    case "wipe": {
      // the edge moves in the direction given, uncovering the new slide behind it
      const start = `inset(${v.y < 0 ? 100 : 0}% ${v.x > 0 ? 100 : 0}% ${v.y > 0 ? 100 : 0}% ${v.x < 0 ? 100 : 0}%)`;
      return { in: [{ clipPath: start }, { clipPath: "inset(0% 0% 0% 0%)" }], out: fadeOut };
    }
    case "iris":
      return t.direction === "in"
        ? { in: fadeIn, out: [{ clipPath: "circle(75% at 50% 50%)" }, { clipPath: "circle(0% at 50% 50%)" }], outOnTop: true }
        : { in: [{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }], out: fadeOut };
    case "drop":
      return { in: [{ transform: "translateY(-100%)" }, { transform: "none" }], out: fadeOut, easing: "cubic-bezier(0.3, 1.25, 0.6, 1)" };
  }
}

function LayerView<T>({ layer, animateIn, opaque, onGone, children }: { layer: Layer<T>; animateIn: boolean; opaque: boolean; onGone(id: number): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const f = frames(layer.transition, opaque);
  const timing = { duration: layer.transition.durationMs, easing: f.easing ?? "ease-in-out", fill: "both" as const };

  useLayoutEffect(() => {
    if (animateIn && f.in) ref.current?.animate(f.in, timing);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- on mount only

  useLayoutEffect(() => {
    if (!layer.leaving) return;
    if (layer.transition.kind === "none") return onGone(layer.id);
    // Without out-frames (an opaque background under a cover, wipe, iris or drop)
    // the old layer holds still underneath until the new one has arrived.
    const a = ref.current?.animate(f.out ?? [{ opacity: 1 }, { opacity: 1 }], timing);
    if (!a) return onGone(layer.id);
    a.onfinish = () => onGone(layer.id);
    return () => a.cancel();
  }, [layer.leaving]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={ref} className={`track-layer${layer.leaving ? " leaving" : ""}`} aria-hidden={layer.leaving || undefined} style={{ zIndex: layer.leaving === Boolean(f.outOnTop) ? 2 : 1 }}>
      {children}
    </div>
  );
}

function Track<T>({ contentKey, data, transition, opaque, render, className }: { contentKey: string; data: T; transition: Transition; opaque: boolean; render(data: T): ReactNode; className: string }) {
  const nextId = useRef(1);
  const [layers, setLayers] = useState<Layer<T>[]>(() => [{ id: 0, key: contentKey, data, leaving: false, transition }]);

  useLayoutEffect(() => {
    setLayers((prev) => {
      const current = prev.filter((l) => !l.leaving);
      if (current.length === 1 && current[0]!.key === contentKey) return prev;
      const incoming = { id: nextId.current++, key: contentKey, data, leaving: false, transition };
      if (transition.kind === "none" || transition.durationMs <= 0) return [incoming];
      // any older leaving layer is dropped: never more than two
      return [...current.map((l) => ({ ...l, leaving: true, transition })), incoming];
    });
  }, [contentKey]); // eslint-disable-line react-hooks/exhaustive-deps -- data and transition are read when the key changes

  const gone = (id: number) => setLayers((prev) => prev.filter((l) => l.id !== id));
  return (
    <div className={`track ${className}`}>
      {layers.map((l) => (
        <LayerView key={l.id} layer={l} animateIn={l.id !== 0} opaque={opaque} onGone={gone}>
          {render(l.data)}
        </LayerView>
      ))}
    </div>
  );
}

export function TransitionStage({ state, width, transition }: { state: LiveState; width: number; transition: Transition }) {
  // Black, Clear and Logo fade, with the slide transition's duration.
  const lastMode = useRef(state.mode);
  // A presentation slide's own transition (EasyWorship's TransitionIn) wins over the chosen one.
  const effective: Transition = lastMode.current !== state.mode ? { kind: "blend", direction: "", durationMs: transition.durationMs } : (state.slide?.transition ?? transition);
  useLayoutEffect(() => {
    lastMode.current = state.mode;
  });

  const bg = backgroundOf(state);
  const text = { slide: state.slide, theme: state.theme, mode: state.mode };
  const textKey = JSON.stringify(
    state.mode === "normal" && state.slide && !state.slide.media
      ? state.slide.custom
        ? [state.slide.custom.texts, state.slide.custom.images]
        : [state.slide.lines, state.slide.caption, state.theme?.text, state.theme?.caption]
      : null,
  );
  return (
    <Stage width={width}>
      <Track<Fill | null> className="track-background" contentKey={JSON.stringify(bg)} data={bg} transition={effective} opaque render={(fill) => <SlideBackground fill={fill} />} />
      <Track className="track-text" contentKey={textKey} data={text} transition={effective} opaque={false} render={(t) => <SlideText {...t} />} />
    </Stage>
  );
}
