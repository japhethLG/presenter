import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { directionVector, type Fill, type Transition } from "@presenter/core";
import type { LiveState } from "../platform/platform.ts";
import { backgroundOf, SlideBackground, SlideText, Stage, STAGE_H, STAGE_W } from "./SlideView.tsx";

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

/**
 * Hex Tile: the incoming slide shows through hexagons that each start growing
 * at their own (seeded random) moment until they meet. One clip-path of many
 * hexagon subpaths, sampled at 12 points in time; every frame has the same
 * path commands, so the browser interpolates between them.
 */
function hexTileFrames(): Keyframe[] {
  const r = 90,
    w = Math.sqrt(3) * r,
    rows = Math.ceil(STAGE_H / (1.5 * r)) + 2,
    cols = Math.ceil(STAGE_W / w) + 2;
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const cells: { x: number; y: number; start: number }[] = [];
  for (let row = -1; row < rows; row++)
    for (let col = -1; col < cols; col++)
      cells.push({ x: col * w + (row % 2 ? w / 2 : 0), y: row * 1.5 * r, start: random() * 0.55 });
  const steps = 12;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const path = cells
      .map(({ x, y, start }) => {
        const k = Math.min(1, Math.max(0, (t - start) / 0.45)) * 1.08; // a little overlap, so no seams remain
        const pts = Array.from({ length: 6 }, (_, j) => {
          const a = (Math.PI / 3) * j + Math.PI / 6;
          return `${(x + Math.cos(a) * r * k).toFixed(1)} ${(y + Math.sin(a) * r * k).toFixed(1)}`;
        });
        return `M${pts.join("L")}Z`;
      })
      .join("");
    return { clipPath: `path("${path}")`, offset: t };
  });
}
let hexFrames: Keyframe[] | undefined;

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
      return {
        in: [{ transform: away(-1) }, { transform: "none" }],
        out: [{ transform: "none" }, { transform: away(1) }],
      };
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
        ? {
            in: fadeIn,
            out: [{ clipPath: "circle(75% at 50% 50%)" }, { clipPath: "circle(0% at 50% 50%)" }],
            outOnTop: true,
          }
        : {
            in: [{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }],
            out: fadeOut,
          };
    case "drop":
      return {
        in: [{ transform: "translateY(-100%)" }, { transform: "none" }],
        out: fadeOut,
        easing: "cubic-bezier(0.3, 1.25, 0.6, 1)",
      };
    case "cube": {
      // The slides are two faces of a cube turning about its centre, half a
      // slide behind the screen, in the direction given. Mid-turn the cube
      // backs away (as EasyWorship's cube "unzooms"), so the edge where the
      // faces meet never comes past the screen. rotateY(−) turns a face's
      // centre to the left; rotateX(+) turns it up.
      const horizontal = v.x !== 0;
      const axis = horizontal ? "rotateY" : "rotateX";
      const depth = horizontal ? STAGE_W / 2 : STAGE_H / 2;
      const outAngle = horizontal ? v.x * 90 : -v.y * 90;
      const frame = (angle: number, offset: number, z: number): Keyframe => ({
        transformOrigin: `50% 50% ${-depth}px`,
        transform: `translateZ(${z}px) ${axis}(${angle}deg)`,
        offset,
      });
      const back = -depth * 0.9;
      return {
        in: [frame(-outAngle, 0, 0), frame(-outAngle / 2, 0.5, back), frame(0, 1, 0)],
        out: [frame(0, 0, 0), frame(outAngle / 2, 0.5, back), frame(outAngle, 1, 0)],
      };
    }
    case "hextile":
      hexFrames ??= hexTileFrames();
      return { in: hexFrames, out: fadeOut, easing: "linear" };
    case "pageflip": {
      // the old slide turns over like a page about its far edge, half see-through (pageTransparency 50)
      const fromRight = t.direction !== "right";
      const origin = fromRight ? "left center" : "right center";
      return {
        in: fadeIn,
        out: [
          { transformOrigin: origin, transform: "rotateY(0deg)", opacity: 1 },
          {
            transformOrigin: origin,
            transform: `rotateY(${fromRight ? -90 : 90}deg)`,
            opacity: 0.5,
          },
        ],
        outOnTop: true,
        easing: "ease-in",
      };
    }
  }
}

function LayerView<T>({
  layer,
  animateIn,
  opaque,
  onGone,
  children,
}: {
  layer: Layer<T>;
  animateIn: boolean;
  opaque: boolean;
  onGone(id: number): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const f = frames(layer.transition, opaque);
  const timing = {
    duration: layer.transition.durationMs,
    easing: f.easing ?? "ease-in-out",
    fill: "both" as const,
  };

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
    <div
      ref={ref}
      data-slot="track-layer"
      data-state={layer.leaving ? "leaving" : undefined}
      className="absolute inset-0"
      aria-hidden={layer.leaving || undefined}
      style={{ zIndex: layer.leaving === Boolean(f.outOnTop) ? 2 : 1 }}
    >
      {children}
    </div>
  );
}

function Track<T>({
  contentKey,
  data,
  transition,
  opaque,
  render,
  slot,
}: {
  contentKey: string;
  data: T;
  transition: Transition;
  opaque: boolean;
  render(data: T): ReactNode;
  /** The background's track, under the text's. */
  slot: "track-background" | "track-text";
}) {
  const nextId = useRef(1);
  const [layers, setLayers] = useState<Layer<T>[]>(() => [
    { id: 0, key: contentKey, data, leaving: false, transition },
  ]);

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
    // each track is its own stacking context: its layers' z-index orders them within it only
    <div
      data-slot={slot}
      className={`absolute inset-0 isolate [perspective:2600px] ${slot === "track-text" ? "z-1" : "z-0"}`}
    >
      {layers.map((l) => (
        <LayerView key={l.id} layer={l} animateIn={l.id !== 0} opaque={opaque} onGone={gone}>
          {render(l.data)}
        </LayerView>
      ))}
    </div>
  );
}

/** The slide's own video (Media's), not a theme's background: by its file, as each message from the operator is a new copy. */
const isMediaFill = (fill: Fill | null, state: { slide: { media?: Fill } | null; mode: string }) =>
  fill?.kind === "video" &&
  state.slide?.media?.kind === "video" &&
  fill.file === state.slide.media.file &&
  (state.mode === "normal" || state.mode === "clear");

export function TransitionStage({
  state,
  width,
  transition,
}: {
  state: LiveState;
  width: number;
  transition: Transition;
}) {
  // Black, Clear and Logo fade, with the slide transition's duration.
  const lastMode = useRef(state.mode);
  // A presentation slide's own transition (EasyWorship's TransitionIn) wins over the chosen one.
  const effective: Transition =
    lastMode.current !== state.mode
      ? { kind: "blend", direction: "", durationMs: transition.durationMs }
      : (state.slide?.transition ?? transition);
  useLayoutEffect(() => {
    lastMode.current = state.mode;
  });

  const bg = backgroundOf(state);
  const text = { slide: state.slide, theme: state.theme, mode: state.mode };
  const textKey = JSON.stringify(
    state.slide?.embed && state.mode !== "black" && state.mode !== "logo"
      ? ["embed", state.slide.embed.url]
      : state.mode === "normal" && state.slide && !state.slide.media
        ? state.slide.custom
          ? [state.slide.custom.texts, state.slide.custom.images, state.slide.custom.drawn?.file]
          : [state.slide.lines, state.slide.caption, state.theme?.text, state.theme?.caption]
        : null,
  );
  return (
    <Stage width={width}>
      <Track<Fill | null>
        slot="track-background"
        contentKey={JSON.stringify(bg)}
        data={bg}
        transition={effective}
        opaque
        render={(fill) => <SlideBackground fill={fill} media={isMediaFill(fill, state)} />}
      />
      <Track
        slot="track-text"
        contentKey={textKey}
        data={text}
        transition={effective}
        opaque={false}
        render={(t) => <SlideText {...t} />}
      />
    </Stage>
  );
}
