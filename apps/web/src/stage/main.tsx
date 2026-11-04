// The stage display (EasyWorship's FoldBack): for the band and the speaker,
// on a screen facing the stage. It shows the live slide whatever the audience
// sees (with a note when that is Black, Clear or Logo), the next slide, a
// clock, and messages sent to the stage only.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { outputBus, type BusMessage, type LiveState } from "../shared/platform/platform.ts";
import { useFillScreen } from "../shared/slides/FillScreen.tsx";
import "../shared/slides/slides.css";

function slideText(s: LiveState["slide"] | undefined): string[] {
  if (!s) return [];
  if (s.custom) return s.custom.texts.flatMap((t) => t.lines);
  if (s.media) return [`(${s.label})`];
  return s.lines;
}

/** Minutes and seconds left; past zero it counts up, marked as over. Redrawn by the clock's tick. */
function Countdown({ endsAt }: { endsAt: number }) {
  const left = Math.ceil((endsAt - Date.now()) / 1000);
  const s = Math.abs(left);
  const text = `${left < 0 ? "+" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <time
      className={`stage-timer ${left < 0 ? "over" : left <= 60 ? "soon" : ""}`}
      aria-label="Countdown"
    >
      {text}
    </time>
  );
}

function Stage() {
  const [state, setState] = useState<LiveState | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const bus = outputBus();
    bus.onmessage = (e: MessageEvent<BusMessage>) =>
      e.data.type === "live" && setState(e.data.state);
    bus.postMessage({ type: "hello" } satisfies BusMessage);
    const tick = setInterval(() => setNow(new Date()), 250);
    return () => {
      bus.close();
      clearInterval(tick);
    };
  }, []);

  const mode = state?.mode ?? "black";
  const fill = useFillScreen();
  return (
    <div className="stage-display" title="Click to toggle full screen" onClick={fill.toggle}>
      {fill.note}
      <header>
        <span className="stage-item">{state?.itemTitle ?? "Nothing live"}</span>
        {mode !== "normal" && (
          <span className={`stage-mode ${mode}`}>{mode.toUpperCase()} on screen</span>
        )}
        {state?.timerEndsAt && <Countdown endsAt={state.timerEndsAt} />}
        <time className="stage-clock">
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}
        </time>
      </header>
      {state?.stageMessage ? <div className="stage-message">{state.stageMessage}</div> : <div />}
      <section className="stage-current" aria-label="Current slide">
        {slideText(state?.slide).map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </section>
      <section className="stage-next" aria-label="Next slide">
        <h2>Next{state?.next?.label ? ` · ${state.next.label}` : ""}</h2>
        {slideText(state?.next).map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Stage />);
