import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_FONT_SIZE,
  PAGE_VIEW,
  pageRect,
  type Fill,
  type PageView,
  type SlideContent,
  type TextBox,
  type Theme,
} from "@ewport/core";
import { knownMediaUrl, mediaUrl, type OutputMode } from "../platform/platform.ts";
import { onMediaChange } from "../data/store.ts";
import { EmbedLayer } from "./Embed.tsx";
import { followedAt, MediaPlaybackContext } from "./MediaPlayback.ts";
import "./fonts.css";

// Every view renders the same stage, 1920×1080 by default, and scales it, so
// text is fitted once at stage size and wraps identically in thumbnails,
// preview and output. The size is a context so the render check
// (tools/e2e/render.mjs) can match the square stage of EasyWorship's renders.
export const STAGE_W = 1920;
export const STAGE_H = 1080;
export interface StageSize {
  w: number;
  h: number;
}
const StageSizeContext = createContext<StageSize>({ w: STAGE_W, h: STAGE_H });
/** How a live document page is zoomed and scrolled (core/pages.ts); everywhere else it shows full width, at its top. */
export const PageViewContext = createContext<PageView>(PAGE_VIEW);
/**
 * A video goes on where it was when it went off the output, rather than from its start: true on the output
 * when Live came back to a tab (Back, a tab picked), as a window brought back is as it was left.
 */
export const ResumeVideoContext = createContext(false);
/** Where each video was when it went off the output, by its file. */
const videoTimes = new Map<string, number>();

/** A layer of the stage: the whole of it (data-slot="layer"). */
const LAYER = "absolute inset-0";
/** A layer that is a video or picture: filling the stage, cropped to it. */
const COVER = "absolute inset-0 h-full w-full object-cover";

/*
 * A text box's text. The outline is a ring of hard shadows, not -webkit-text-stroke: a stroke
 * this thick leaves spikes at sharp corners (Chrome has no round line joins for it). The ring
 * and the drop shadow are each a variable, so either can be off.
 */
const TEXT_FIT =
  "relative flex flex-1 flex-col justify-center overflow-hidden text-white font-bold [overflow-wrap:break-word] [font-family:var(--slide-font,_Tahoma,_Verdana,_'DejaVu_Sans',_sans-serif)] [text-shadow:var(--outline),_var(--drop)]";
const OUTLINE =
  "[--outline:0.055em_0em_0_#000,_0.051em_0.021em_0_#000,_0.039em_0.039em_0_#000,_0.021em_0.051em_0_#000,_0em_0.055em_0_#000,_-0.021em_0.051em_0_#000,_-0.039em_0.039em_0_#000,_-0.051em_0.021em_0_#000,_-0.055em_0em_0_#000,_-0.051em_-0.021em_0_#000,_-0.039em_-0.039em_0_#000,_-0.021em_-0.051em_0_#000,_-0em_-0.055em_0_#000,_0.021em_-0.051em_0_#000,_0.039em_-0.039em_0_#000,_0.051em_-0.021em_0_#000]";
const NO_OUTLINE = "[--outline:0_0_transparent]";
const DROP = "[--drop:0.08em_0.08em_0.06em_rgba(0,_0,_0,_0.9)]";
const NO_DROP = "[--drop:0_0_transparent]";

function useMediaUrl(path: string | undefined) {
  const [url, setUrl] = useState(() => (path ? knownMediaUrl(path) : undefined));
  useEffect(() => {
    let live = true;
    setUrl(path ? knownMediaUrl(path) : undefined);
    if (!path) return;
    const look = () => void mediaUrl(path).then((u) => live && setUrl(u));
    look();
    // its file replaced under the same path: the new one
    const stop = onMediaChange(look);
    return () => {
      live = false;
      stop();
    };
  }, [path]);
  return url;
}

/**
 * A video of the library's shown as a slide (not a theme's background): on
 * the output, played, paused, sought and muted as the operator says, and
 * saying where it is; on Live's monitor, following where the output is,
 * muted (MediaPlayback.ts). It tries to play with sound; where the browser
 * won't (a window nobody has clicked), muted, and it says so.
 */
function MediaVideo({ url, fill }: { url: string; fill: Extract<Fill, { kind: "video" }> }) {
  const ctx = useContext(MediaPlaybackContext);
  const resume = useContext(ResumeVideoContext);
  const video = useRef<HTMLVideoElement>(null);
  const output = Boolean(ctx.report);
  const lastReport = useRef(0);
  const report = (force = false) => {
    const v = video.current;
    if (!v || !ctx.report || (!force && performance.now() - lastReport.current < 250)) return;
    lastReport.current = performance.now();
    ctx.report({
      at: v.currentTime,
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      playing: !v.paused,
      muted: v.muted,
    });
  };
  // play or pause, with sound when allowed
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    // Live's monitor: as the output is; with no output saying, as the operator asked
    const playing = output ? ctx.playing : (ctx.follow?.playing ?? ctx.playing);
    v.muted = output ? ctx.muted : true;
    if (!playing) {
      v.pause();
      report(true);
      return;
    }
    v.play().catch(() => {
      // sound refused: muted, then
      v.muted = true;
      void v.play().catch(() => undefined);
      report(true);
    });
  }, [output, ctx.playing, ctx.muted, ctx.soundAsk, ctx.follow?.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  // each seek asked for once, and none asked for before this video came up
  const sought = useRef(ctx.seek?.n);
  useEffect(() => {
    if (!video.current || !ctx.seek || ctx.seek.n === sought.current) return;
    sought.current = ctx.seek.n;
    video.current.currentTime = ctx.seek.to;
    report(true);
  }, [ctx.seek?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  // Live's monitor: back to where the output is, when it's a moment off
  useEffect(() => {
    const v = video.current;
    if (!v || !ctx.follow) return;
    const at = followedAt(ctx.follow);
    if (Math.abs(v.currentTime - at) > 0.8) v.currentTime = at;
  }, [ctx.follow]);
  return (
    <video
      ref={video}
      data-slot="layer"
      className={COVER}
      src={url}
      preload="auto"
      loop={fill.loop}
      playsInline
      data-media-video=""
      onLoadedMetadata={(e) => {
        const at = resume && videoTimes.get(fill.file);
        if (at) e.currentTarget.currentTime = at;
        report(true);
      }}
      onTimeUpdate={(e) => {
        videoTimes.set(fill.file, e.currentTarget.currentTime);
        report();
      }}
      onPlay={() => report(true)}
      onPause={() => report(true)}
      onVolumeChange={() => report(true)}
    />
  );
}

function Background({
  fill,
  still,
  media,
}: {
  fill: Fill | null | undefined;
  still?: boolean;
  media?: boolean;
}) {
  const url = useMediaUrl(
    fill && (fill.kind === "image" || fill.kind === "video") ? fill.file : undefined,
  );
  const resume = useContext(ResumeVideoContext);
  if (!fill) return null;
  if (fill.kind === "video" && media && !still)
    return url ? <MediaVideo url={url} fill={fill} /> : null;
  switch (fill.kind) {
    case "color":
      return <div data-slot="layer" className={LAYER} style={{ background: fill.color }} />;
    case "gradient": {
      // EasyWorship's angle convention is not yet compared with its own renders (docs/formats.md).
      const stops = fill.stops.map((s) => `${s.color} ${Math.round(s.at * 100)}%`).join(", ");
      return (
        <div
          data-slot="layer"
          className={LAYER}
          style={{ background: `linear-gradient(${fill.angle}deg, ${stops})` }}
        />
      );
    }
    case "image":
      return url ? (
        <div
          data-slot="layer"
          className={LAYER}
          style={{ background: `center / cover no-repeat url("${url}")` }}
        />
      ) : null;
    case "video":
      // Always muted: autoplay with sound is blocked in a window nobody has clicked.
      // Thumbnails show a still a second in (many backgrounds fade in from black) instead of playing.
      return url ? (
        <video
          data-slot="layer"
          className={COVER}
          src={url}
          autoPlay={!still}
          preload={still ? "metadata" : "auto"}
          muted
          loop={fill.loop}
          playsInline
          onLoadedMetadata={
            still
              ? (e) => (e.currentTarget.currentTime = Math.min(1, e.currentTarget.duration / 10))
              : (e) => {
                  const at = resume && videoTimes.get(fill.file);
                  if (at) e.currentTarget.currentTime = at;
                }
          }
          onTimeUpdate={
            still ? undefined : (e) => videoTimes.set(fill.file, e.currentTarget.currentTime)
          }
        />
      ) : null;
  }
}

/**
 * Lines in a box at the theme's font size (EasyWorship's default when it has
 * none), shrunk until they fit when the box auto-fits, as EasyWorship does: it
 * never grows text to fill the box. Sizes are pixels of a 1920-wide slide.
 */
function FitText({
  box,
  lines,
  defaultSize,
  kind,
  filled,
}: {
  box: TextBox;
  lines: string[];
  defaultSize: number;
  /** The slide's text, its caption, or a presentation's other boxes: data-kind, for the tests. */
  kind: "main" | "caption" | "secondary";
  /** A presentation's own box: its lines filled, as PowerPoint and LibreOffice do. */
  filled?: boolean;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const stage = useContext(StageSizeContext);
  const maxSize = ((box.fontSize ?? defaultSize) * stage.w) / STAGE_W;
  const [size, setSize] = useState(maxSize);
  const key = lines.join("\n");

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    if (!box.autoFit) return setSize(maxSize);
    // measured from the top: text aligned to the bottom overflows upwards, where scrollHeight doesn't see it
    const align = el.style.justifyContent;
    el.style.justifyContent = "flex-start";
    const fits = (s: number) => {
      el.style.fontSize = `${s}px`;
      return el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1;
    };
    let lo = Math.min(maxSize, (12 * stage.w) / STAGE_W),
      hi = maxSize;
    if (fits(hi)) lo = hi;
    else
      while (hi - lo > 0.5) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
    el.style.fontSize = `${lo}px`;
    el.style.justifyContent = align;
    setSize(lo);
  }, [key, box, maxSize]);

  const { rect, margins } = box;
  return (
    <div
      data-slot="text-box"
      data-kind={kind}
      className="absolute flex"
      style={{
        left: rect.x * stage.w,
        top: rect.y * stage.h,
        width: rect.width * stage.w,
        height: rect.height * stage.h,
      }}
    >
      {box.fill && (
        <div className="absolute inset-0" style={{ opacity: box.fillOpacity ?? 1 }}>
          <Background fill={box.fill} still />
        </div>
      )}
      <div
        ref={inner}
        data-slot="text-fit"
        className={[
          TEXT_FIT,
          kind === "caption" ? "leading-[1.3]" : "leading-[1.2]",
          box.outline ? OUTLINE : NO_OUTLINE,
          box.shadow ? DROP : NO_DROP,
        ].join(" ")}
        style={{
          fontSize: size,
          textAlign: box.align,
          justifyContent:
            box.valign === "top" ? "flex-start" : box.valign === "bottom" ? "flex-end" : undefined,
          fontWeight: box.bold === false ? 400 : undefined,
          fontStyle: box.italic ? "italic" : undefined,
          color: box.color,
          fontFamily: box.font,
          padding: `${margins.top * stage.h}px ${margins.right * stage.w}px ${margins.bottom * stage.h}px ${margins.left * stage.w}px`,
        }}
      >
        {lines.map((l, i) => (
          // EasyWorship splits a line too long for the box into balanced halves rather than filling greedily
          <div key={i} className={filled ? "text-pretty" : "text-balance"}>
            {l}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The credit and reference line, measured from EasyWorship's renders (tools/e2e/render.mjs). */
const CAPTION_FONT_SIZE = 48;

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

/**
 * The theme's text and caption boxes. A scripture theme without a caption box
 * puts the reference in the bottom of the text box; a song theme without one
 * shows no credit (turned off in the theme editor, or hidden in EasyWorship).
 */
function textLayout(theme: Theme | null, caption: boolean): [TextBox | null, TextBox | null] {
  const text = theme?.text ?? null;
  if (text && theme?.caption && caption) {
    // The main text keeps clear of the credit strip it overlaps, as EasyWorship's
    // renders show (the lyrics centre at 0.46, the middle of 0–0.92, not 0.5).
    const { rect } = text,
      top = theme.caption.rect.y;
    if (rect.y < top && rect.y + rect.height > top)
      return [{ ...text, rect: { ...rect, height: top - rect.y } }, theme.caption];
  }
  if (!text || theme?.caption || !caption || theme?.kind === "song")
    return [text, theme?.caption ?? null];
  const { rect } = text;
  return [
    { ...text, rect: { ...rect, height: rect.height * 0.86 } },
    {
      ...text,
      rect: { ...rect, y: rect.y + rect.height * 0.86, height: rect.height * 0.14 },
      margins: { ...text.margins, top: 0 },
    },
  ];
}

/** The fill behind the text for a given mode: the slide's media, the theme's background, the logo, or nothing (Black). */
export function backgroundOf({
  slide,
  theme,
  mode = "normal",
  logo,
}: Pick<SlideViewProps, "slide" | "theme" | "mode" | "logo">): Fill | null {
  if (mode === "black") return null;
  if (mode === "logo")
    return logo
      ? ({
          kind: /\.(mp4|mov|webm|m4v)$/i.test(logo) ? "video" : "image",
          file: logo,
          loop: true,
        } as Fill)
      : null;
  // a video from another site plays over black
  if (slide?.embed) return { kind: "color", color: "#000000" };
  // a slide LibreOffice drew is its picture, over black where it isn't 16:9
  if (slide?.custom?.drawn) return { kind: "color", color: "#000000" };
  if (slide?.custom) return slide.custom.background ?? theme?.background ?? null;
  return slide?.media ?? theme?.background ?? null;
}

/** `media`: the slide's own video (Media), played as the operator says; not a theme's background. */
export function SlideBackground({
  fill,
  still,
  media,
}: {
  fill: Fill | null;
  still?: boolean;
  media?: boolean;
}) {
  return <Background fill={fill} still={still} media={media} />;
}

/** The text and caption of a slide, positioned on the stage (nothing in Black, Clear or Logo). */
export function SlideText({
  slide,
  theme,
  mode = "normal",
  still,
}: Pick<SlideViewProps, "slide" | "theme" | "mode" | "still">) {
  // like a picture, a video from another site stays through Clear
  if (slide?.embed && (mode === "normal" || mode === "clear"))
    return (
      <EmbedLayer url={slide.embed.url} title={slide.label} thumbnail={slide.embed.thumbnail} />
    );
  if (mode !== "normal" || !slide || slide.media) return null;
  if (slide.custom?.drawn) return <DrawnSlide drawn={slide.custom.drawn} still={still} />;
  if (slide.custom) return <CustomSlide parts={slide.custom} />;
  const [textBox, captionBox] = textLayout(theme, Boolean(slide.caption));
  return (
    <>
      {textBox && slide.lines.length > 0 && (
        <FitText box={textBox} lines={slide.lines} defaultSize={DEFAULT_FONT_SIZE} kind="main" />
      )}
      {captionBox && slide.caption && (
        <FitText
          box={captionBox}
          lines={slide.caption.split("\n")}
          defaultSize={CAPTION_FONT_SIZE}
          kind="caption"
        />
      )}
    </>
  );
}

/** A document's page: full width or whole (core/pages.ts), where the operator has scrolled it. */
function PageImage({ page }: { page: NonNullable<NonNullable<SlideContent["custom"]>["page"]> }) {
  const stage = useContext(StageSizeContext);
  const r = pageRect(page, useContext(PageViewContext), stage.w, stage.h);
  return (
    // a page glides as the operator scrolls and zooms it
    <div
      data-slot="slide-image"
      className="absolute [transition:left_0.18s_ease-out,_top_0.18s_ease-out,_width_0.18s_ease-out,_height_0.18s_ease-out] motion-reduce:[transition:none]"
      data-testid="page-image"
      style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
    >
      <Background fill={{ kind: "image", file: page.file }} />
    </div>
  );
}

/** A slide as LibreOffice drew it, whole on the stage; a thumbnail shows its small picture. */
function DrawnSlide({
  drawn,
  still,
}: {
  drawn: NonNullable<NonNullable<SlideContent["custom"]>["drawn"]>;
  still?: boolean;
}) {
  const stage = useContext(StageSizeContext);
  const scale = Math.min(stage.w / drawn.width, stage.h / drawn.height);
  const [width, height] = [drawn.width * scale, drawn.height * scale];
  return (
    <div
      data-slot="slide-image"
      className="absolute"
      data-testid="drawn-slide"
      style={{ left: (stage.w - width) / 2, top: (stage.h - height) / 2, width, height }}
    >
      <Background fill={{ kind: "image", file: still ? drawn.thumb : drawn.file }} />
    </div>
  );
}

/** A presentation slide's own pictures and text boxes, in their order; a document's page instead of its pictures. */
function CustomSlide({ parts }: { parts: NonNullable<SlideContent["custom"]> }) {
  const stage = useContext(StageSizeContext);
  return (
    <>
      {parts.page && <PageImage page={parts.page} />}
      {!parts.page &&
        parts.images.map((img, i) => (
          <div
            key={`i${i}`}
            data-slot="slide-image"
            className="absolute"
            style={{
              left: img.rect.x * stage.w,
              top: img.rect.y * stage.h,
              width: img.rect.width * stage.w,
              height: img.rect.height * stage.h,
            }}
          >
            <Background fill={{ kind: "image", file: img.file }} />
          </div>
        ))}
      {parts.texts.map((t, i) => (
        <FitText
          key={`t${i}`}
          box={t.box}
          lines={t.lines}
          defaultSize={DEFAULT_FONT_SIZE}
          kind={i === 0 ? "main" : "secondary"}
          filled
        />
      ))}
    </>
  );
}

/**
 * The stage (1920×1080 unless `size` says otherwise) scaled to `width`: black behind the slide,
 * unless `transparent` (the render check, which compares the text alone).
 */
export function Stage({
  width,
  size = { w: STAGE_W, h: STAGE_H },
  transparent,
  children,
}: {
  width: number;
  size?: StageSize;
  transparent?: boolean;
  children: ReactNode;
}) {
  const scale = width / size.w;
  return (
    <StageSizeContext.Provider value={size}>
      {/* the class "stage-frame" styles nothing here: operator/legacy/11-editors.css (.theme-preview .stage-frame) still finds it by it */}
      <div
        data-slot="stage-frame"
        className={`stage-frame relative isolate flex-none overflow-hidden ${transparent ? "m-0 bg-transparent" : "bg-black"}`}
        style={{ width, height: size.h * scale }}
      >
        <div
          data-slot="stage"
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: size.w, height: size.h, transform: `scale(${scale})` }}
        >
          {children}
        </div>
      </div>
    </StageSizeContext.Provider>
  );
}

export function SlideView({ slide, theme, mode = "normal", logo, width, still }: SlideViewProps) {
  return (
    <Stage width={width}>
      <SlideBackground
        fill={backgroundOf({ slide, theme, mode, logo })}
        still={still}
        media={Boolean(slide?.media) && (mode === "normal" || mode === "clear")}
      />
      <SlideText slide={slide} theme={theme} mode={mode} still={still} />
    </Stage>
  );
}
