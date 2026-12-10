import { DEFAULT_TRANSITION, PAGE_VIEW } from "@presenter/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { type BusMessage, type LiveState, outputBus } from "../shared/platform/platform.ts";
import { usePage } from "../shared/routing/page.ts";
import { AlertsOverlay } from "../shared/slides/Alerts.tsx";
import { useFillScreen } from "../shared/slides/FillScreen.tsx";
import { MediaPlaybackContext, type MediaReport } from "../shared/slides/MediaPlayback.ts";
import {
  PageViewContext,
  ResumeVideoContext,
  STAGE_H,
  STAGE_W,
} from "../shared/slides/SlideView.tsx";
import { TransitionStage } from "../shared/slides/TransitionStage.tsx";
import { useSlideshow } from "./Slideshow.tsx";
import "../styles/screens.css";

// The audience screen: shows whatever the operator window broadcasts.
export function Output() {
  // black, nothing scrolls
  usePage("output", "overflow-hidden bg-[#000]");
  const [state, setState] = useState<LiveState>({
    slide: null,
    theme: null,
    mode: "black",
    transition: DEFAULT_TRANSITION,
  });
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const fill = useFillScreen();
  const bus = useMemo(outputBus, []);
  const slideshow = useSlideshow(state, bus);
  const click = useRef(slideshow.click);
  click.current = slideshow.click;
  // the live video: which it is, sought where the operator says, and saying where it is
  const mediaKey =
    state.slide?.embed?.url ??
    (state.slide?.media?.kind === "video" ? state.slide.media.file : undefined);
  const keyRef = useRef(mediaKey);
  keyRef.current = mediaKey;
  const [seek, setSeek] = useState<{ to: number; n: number }>();
  const report = useMemo(
    () => (r: MediaReport) =>
      keyRef.current &&
      bus.postMessage({ type: "media", key: keyRef.current, ...r } satisfies BusMessage),
    [bus],
  );

  useEffect(() => {
    bus.onmessage = (e: MessageEvent<BusMessage>) => {
      if (e.data.type === "live") setState(e.data.state);
      else if (e.data.type === "show-step") click.current(e.data.file, e.data.action);
      else if (e.data.type === "media-seek" && e.data.key === keyRef.current) {
        const to = e.data.to;
        setSeek((s) => ({ to, n: (s?.n ?? 0) + 1 }));
      }
    };
    bus.postMessage({ type: "hello" } satisfies BusMessage);
    const resize = () => setSize({ w: innerWidth, h: innerHeight });
    addEventListener("resize", resize);
    return () => {
      bus.close();
      removeEventListener("resize", resize);
    };
  }, [bus]);

  // Letterbox the 16:9 stage into the window.
  const width = Math.min(size.w, (size.h * STAGE_W) / STAGE_H);
  return (
    <div
      className="flex h-screen w-screen cursor-none items-center justify-center"
      title="Click to toggle full screen"
      onClick={fill.toggle}
    >
      {/* a container of its size: the alerts are sized in cqh, scaling with the output's height */}
      <div
        data-slot="output-frame"
        className="relative [container-type:size]"
        style={{ width, height: (width * STAGE_H) / STAGE_W }}
      >
        <MediaPlaybackContext.Provider
          value={{
            play: true,
            playing: state.mediaPlaying !== false,
            muted: Boolean(state.mediaMuted),
            soundAsk: state.mediaSoundAsk,
            seek,
            report,
          }}
        >
          <PageViewContext.Provider value={state.pageView ?? PAGE_VIEW}>
            <ResumeVideoContext.Provider value={Boolean(state.resume)}>
              {/* under LibreOffice's slideshow, the stage goes black: it fades out as the slideshow fades in, and back */}
              <TransitionStage
                state={slideshow.covering ? { ...state, mode: "black" } : state}
                width={width}
                transition={state.transition}
              />
            </ResumeVideoContext.Provider>
          </PageViewContext.Provider>
        </MediaPlaybackContext.Provider>
        {slideshow.frame}
        <AlertsOverlay alerts={state.alerts} />
      </div>
      {fill.note}
    </div>
  );
}
