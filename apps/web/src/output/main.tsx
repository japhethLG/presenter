import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { outputBus, type BusMessage, type LiveState } from "../platform.ts";
import { PageViewContext, ResumeVideoContext, STAGE_H, STAGE_W } from "../SlideView.tsx";
import { TransitionStage } from "../TransitionStage.tsx";
import { AlertsOverlay } from "../Alerts.tsx";
import { EmbedPlayback } from "../Embed.tsx";
import { useFillScreen } from "../FillScreen.tsx";
import { useSlideshow } from "./Slideshow.tsx";
import { DEFAULT_TRANSITION, PAGE_VIEW } from "@ewport/core";
import "../slides.css";

// The audience screen: shows whatever the operator window broadcasts.
function Output() {
  const [state, setState] = useState<LiveState>({ slide: null, theme: null, mode: "black", transition: DEFAULT_TRANSITION });
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  const fill = useFillScreen();
  const bus = useMemo(outputBus, []);
  const slideshow = useSlideshow(state, bus);
  const click = useRef(slideshow.click);
  click.current = slideshow.click;

  useEffect(() => {
    bus.onmessage = (e: MessageEvent<BusMessage>) => {
      if (e.data.type === "live") setState(e.data.state);
      else if (e.data.type === "show-step") click.current(e.data.file, e.data.action);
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
    <div className="output-root" title="Click to toggle full screen" onClick={fill.toggle}>
      <div className="output-frame" style={{ width, height: (width * STAGE_H) / STAGE_W }}>
        <EmbedPlayback.Provider value={{ play: true, playing: state.embedPlaying !== false }}>
          <PageViewContext.Provider value={state.pageView ?? PAGE_VIEW}>
            <ResumeVideoContext.Provider value={Boolean(state.resume)}>
              {/* under LibreOffice's slideshow, the stage goes black: it fades out as the slideshow fades in, and back */}
              <TransitionStage state={slideshow.covering ? { ...state, mode: "black" } : state} width={width} transition={state.transition} />
            </ResumeVideoContext.Provider>
          </PageViewContext.Provider>
        </EmbedPlayback.Provider>
        {slideshow.frame}
        <AlertsOverlay alerts={state.alerts} />
      </div>
      {fill.note}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Output />);
