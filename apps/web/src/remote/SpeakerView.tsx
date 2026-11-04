import { useEffect, useState } from "react";
import { clock } from "../shared/slides/MediaPlayback.ts";
import type { RemoteState } from "@ewport/protocol";
import { useSlides } from "./slides.ts";
import { Monitor } from "./Monitor.tsx";

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * The speaker view: for the stage, the pulpit or the band, as the stage
 * display has it: the live slide large, the next one, the time, the
 * countdown and the stage message. Nothing to press.
 */
export function SpeakerView({ s }: { s: RemoteState }) {
  const { slides, theme } = useSlides(s.live?.slides);
  const now = useClock();
  const index = s.live?.index ?? 0;
  const left = s.timerEndsAt
    ? Math.max(0, Math.round((s.timerEndsAt - now.getTime()) / 1000))
    : undefined;
  return (
    <main className="speaker" aria-label="Speaker view">
      <section className="speaker-now">
        <Monitor
          slide={slides[index] ?? null}
          theme={theme}
          mode={s.mode}
          logo={s.logo}
          live
          empty={s.live ? undefined : "Nothing on the output"}
        />
        <p className="speaker-title">
          {s.live ? `${s.live.title}, ${index + 1} of ${slides.length}` : "Nothing live"}
        </p>
      </section>
      <aside className="speaker-side">
        <div className="speaker-clock" data-testid="speaker-clock">
          {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </div>
        {left !== undefined && (
          <div className={`speaker-timer${left === 0 ? " over" : ""}`} data-testid="speaker-timer">
            {clock(left)}
          </div>
        )}
        {s.stageMessage && <p className="speaker-message">{s.stageMessage}</p>}
        <div className="speaker-next">
          <span className="eyebrow">Next</span>
          <Monitor slide={s.next ?? null} theme={theme} empty="Nothing after this" />
        </div>
      </aside>
    </main>
  );
}
