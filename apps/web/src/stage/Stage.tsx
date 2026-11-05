// The stage display (EasyWorship's FoldBack): for the band and the speaker,
// on a screen facing the stage. It shows the live slide whatever the audience
// sees (with a note when that is Black, Clear or Logo), the next slide, a
// clock, and messages sent to the stage only.
import { useEffect, useState } from "react";
import { type BusMessage, type LiveState, outputBus } from "../shared/platform/platform.ts";
import { usePage } from "../shared/routing/page.ts";
import { useFillScreen } from "../shared/slides/FillScreen.tsx";
import "../styles/screens.css";

function slideText(s: LiveState["slide"] | undefined): string[] {
  if (!s) return [];
  if (s.custom) return s.custom.texts.flatMap((t) => t.lines);
  if (s.media) return [`(${s.label})`];
  return s.lines;
}

/** The clock and the countdown. */
const BIG_NUMBERS = "text-[5vh] [font-variant-numeric:tabular-nums]";

/** Minutes and seconds left; past zero it counts up, marked as over. Redrawn by the clock's tick. */
function Countdown({ endsAt }: { endsAt: number }) {
  const left = Math.ceil((endsAt - Date.now()) / 1000);
  const s = Math.abs(left);
  const text = `${left < 0 ? "+" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return (
    <time
      data-slot="stage-timer"
      data-state={left < 0 ? "over" : left <= 60 ? "soon" : undefined}
      className={`${BIG_NUMBERS} rounded-[0.6vh] bg-[#1f2a1f] px-[1.2vw] py-0 text-[#7ee2a8] data-[state=over]:bg-[#b3261e] data-[state=over]:text-white data-[state=soon]:bg-[#3a2c12] data-[state=soon]:text-[#ffc65c]`}
      aria-label="Countdown"
    >
      {text}
    </time>
  );
}

export function Stage() {
  // black, nothing scrolls (white text)
  usePage("stage", "m-0 overflow-hidden bg-[#000] text-[#fff]");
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
    <div
      className="grid h-screen grid-rows-[auto_auto_1fr_auto] [font-family:Tahoma,_Verdana,_sans-serif]"
      title="Click to toggle full screen"
      onClick={fill.toggle}
    >
      {fill.note}
      <header className="flex items-center gap-[2vw] bg-[#111] px-[2vw] py-[1vh] text-[3vh]">
        <span className="flex-1 text-[#bbb]">{state?.itemTitle ?? "Nothing live"}</span>
        {mode !== "normal" && (
          <span
            data-slot="stage-mode"
            data-mode={mode}
            className="rounded-[4px] bg-[#b3261e] px-[1vw] py-[0.2vh] text-[2.4vh]"
          >
            {mode.toUpperCase()} on screen
          </span>
        )}
        {state?.timerEndsAt && <Countdown endsAt={state.timerEndsAt} />}
        <time data-slot="stage-clock" className={BIG_NUMBERS}>
          {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}
        </time>
      </header>
      {state?.stageMessage ? (
        <div
          data-slot="stage-message"
          className="bg-[#b3261e] px-[2vw] py-[1vh] text-center text-[5vh] font-bold"
        >
          {state.stageMessage}
        </div>
      ) : (
        <div />
      )}
      <section
        className="flex flex-col justify-center px-[3vw] py-[2vh] text-center text-[6.5vh] leading-[1.25] font-bold"
        aria-label="Current slide"
      >
        {slideText(state?.slide).map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </section>
      <section
        className="px-[3vw] pt-[1.5vh] pb-[2vh] text-center text-[3.6vh] text-[#9a9a9a] [border-top:2px_solid_#333]"
        aria-label="Next slide"
      >
        <h2 className="text-[2.2vh] tracking-[0.08em] text-[#e6b800] uppercase [margin:0_0_0.6vh]">
          Next{state?.next?.label ? ` · ${state.next.label}` : ""}
        </h2>
        {slideText(state?.next).map((l, i) => (
          <div key={i}>{l}</div>
        ))}
      </section>
    </div>
  );
}
