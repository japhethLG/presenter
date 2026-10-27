import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Fill, SlideContent, TextBox, Theme } from "@ewport/core";
import { mediaUrl, type OutputMode } from "./platform.ts";

// Every view renders the same 1920×1080 stage and scales it, so text is fitted
// once at stage size and wraps identically in thumbnails, preview and output.
export const STAGE_W = 1920;
export const STAGE_H = 1080;

function useMediaUrl(path: string | undefined) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let live = true;
    setUrl(undefined);
    if (path) void mediaUrl(path).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [path]);
  return url;
}

function Background({ fill, still }: { fill: Fill | null | undefined; still?: boolean }) {
  const url = useMediaUrl(fill && (fill.kind === "image" || fill.kind === "video") ? fill.file : undefined);
  if (!fill) return null;
  switch (fill.kind) {
    case "color":
      return <div className="layer" style={{ background: fill.color }} />;
    case "gradient": {
      // EasyWorship's angle convention is not yet compared with its own renders (docs/formats.md).
      const stops = fill.stops.map((s) => `${s.color} ${Math.round(s.at * 100)}%`).join(", ");
      return <div className="layer" style={{ background: `linear-gradient(${fill.angle}deg, ${stops})` }} />;
    }
    case "image":
      return url ? <div className="layer" style={{ background: `center / cover no-repeat url("${url}")` }} /> : null;
    case "video":
      // Always muted: autoplay with sound is blocked in a window nobody has clicked.
      // Thumbnails show the first frame instead of playing.
      return url ? <video className="layer cover" src={url} autoPlay={!still} preload={still ? "metadata" : "auto"} muted loop={fill.loop} playsInline /> : null;
  }
}

/** Lines in a box, at the largest font size that fits (or the theme's size when it doesn't auto-fit). */
function FitText({ box, lines, maxSize, className }: { box: TextBox; lines: string[]; maxSize: number; className: string }) {
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(maxSize);
  const key = lines.join("\n");

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    if (!box.autoFit && box.fontSize) return setSize(box.fontSize);
    const fits = (s: number) => {
      el.style.fontSize = `${s}px`;
      return el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    };
    let lo = 12, hi = box.fontSize && !box.autoFit ? box.fontSize : maxSize;
    if (fits(hi)) lo = hi;
    else
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
    el.style.fontSize = `${lo}px`;
    setSize(lo);
  }, [key, box, maxSize]);

  const { rect, margins } = box;
  return (
    <div
      className={`text-box ${className}`}
      style={{ left: rect.x * STAGE_W, top: rect.y * STAGE_H, width: rect.width * STAGE_W, height: rect.height * STAGE_H }}
    >
      <div
        ref={inner}
        className={`text-fit${box.shadow ? " shadow" : ""}${box.outline ? " outline" : ""}`}
        style={{
          fontSize: size,
          textAlign: box.align,
          padding: `${margins.top * STAGE_H}px ${margins.right * STAGE_W}px ${margins.bottom * STAGE_H}px ${margins.left * STAGE_W}px`,
        }}
      >
        {lines.map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </div>
    </div>
  );
}

export interface SlideViewProps {
  slide: SlideContent | null;
  theme: Theme | null;
  mode?: OutputMode;
  logo?: string;
  /** Rendered width in CSS pixels; the height follows 16:9. */
  width: number;
  /** Don't play video backgrounds (thumbnails). */
  still?: boolean;
}

/** The theme's text and caption boxes; without a caption box, the caption takes the bottom of the text box. */
function textLayout(theme: Theme | null, caption: boolean): [TextBox | null, TextBox | null] {
  const text = theme?.text ?? null;
  if (!text || theme?.caption || !caption) return [text, theme?.caption ?? null];
  const { rect } = text;
  return [
    { ...text, rect: { ...rect, height: rect.height * 0.86 } },
    { ...text, rect: { ...rect, y: rect.y + rect.height * 0.86, height: rect.height * 0.14 }, margins: { ...text.margins, top: 0 } },
  ];
}

/** The fill behind the text for a given mode: the slide's media, the theme's background, the logo, or nothing (Black). */
export function backgroundOf({ slide, theme, mode = "normal", logo }: Pick<SlideViewProps, "slide" | "theme" | "mode" | "logo">): Fill | null {
  if (mode === "black") return null;
  if (mode === "logo") return logo ? ({ kind: /\.(mp4|mov|webm|m4v)$/i.test(logo) ? "video" : "image", file: logo, loop: true } as Fill) : null;
  return slide?.media ?? theme?.background ?? null;
}

export function SlideBackground({ fill, still }: { fill: Fill | null; still?: boolean }) {
  return <Background fill={fill} still={still} />;
}

/** The text and caption of a slide, positioned on the stage (nothing in Black, Clear or Logo). */
export function SlideText({ slide, theme, mode = "normal" }: Pick<SlideViewProps, "slide" | "theme" | "mode">) {
  if (mode !== "normal" || !slide || slide.media) return null;
  const [textBox, captionBox] = textLayout(theme, Boolean(slide.caption));
  return (
    <>
      {textBox && slide.lines.length > 0 && <FitText box={textBox} lines={slide.lines} maxSize={120} className="main" />}
      {captionBox && slide.caption && <FitText box={captionBox} lines={[slide.caption]} maxSize={40} className="caption" />}
    </>
  );
}

/** The 1920×1080 stage scaled to `width`. */
export function Stage({ width, children }: { width: number; children: ReactNode }) {
  const scale = width / STAGE_W;
  return (
    <div className="stage-frame" style={{ width, height: STAGE_H * scale }}>
      <div className="stage" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

export function SlideView({ slide, theme, mode = "normal", logo, width, still }: SlideViewProps) {
  return (
    <Stage width={width}>
      <SlideBackground fill={backgroundOf({ slide, theme, mode, logo })} still={still} />
      <SlideText slide={slide} theme={theme} mode={mode} />
    </Stage>
  );
}
