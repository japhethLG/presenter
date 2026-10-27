import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { outputBus, type BusMessage, type LiveState } from "../platform.ts";
import { SlideView, STAGE_H, STAGE_W } from "../SlideView.tsx";
import "../styles.css";

// The audience screen: shows whatever the operator window broadcasts.
function Output() {
  const [state, setState] = useState<LiveState>({ slide: null, theme: null, mode: "black" });
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });

  useEffect(() => {
    const bus = outputBus();
    bus.onmessage = (e: MessageEvent<BusMessage>) => e.data.type === "live" && setState(e.data.state);
    bus.postMessage({ type: "hello" } satisfies BusMessage);
    const resize = () => setSize({ w: innerWidth, h: innerHeight });
    addEventListener("resize", resize);
    return () => {
      bus.close();
      removeEventListener("resize", resize);
    };
  }, []);

  // Letterbox the 16:9 stage into the window.
  const width = Math.min(size.w, (size.h * STAGE_W) / STAGE_H);
  return (
    <div
      className="output-root"
      title="Click to toggle full screen"
      onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
    >
      <SlideView {...state} width={width} />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Output />);
