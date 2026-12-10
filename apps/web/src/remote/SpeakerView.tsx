import { useEffect, useState } from "react";
import { clock } from "../shared/slides/MediaPlayback.ts";
import type { RemoteState } from "@presenter/protocol";
import { useSlides } from "./slides.ts";
import { Monitor } from "./Monitor.tsx";
import { EYEBROW } from "./ui/text.ts";

/** The view's two columns (one on a phone): the slide now, and the time, the countdown and what's next. */
const COLUMN = "flex flex-col gap-gutter min-w-0";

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
    <main
      className="flex-1 min-h-0 grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-[calc(var(--gutter)*1.5)] [align-items:start] pt-gutter pr-edge-r pb-edge-b pl-edge-l in-data-[layout=phone]:grid-cols-[minmax(0,1fr)]"
      aria-label="Speaker view"
    >
      <section className={COLUMN}>
        <Monitor
          slide={slides[index] ?? null}
          theme={theme}
          mode={s.mode}
          logo={s.logo}
          live
          empty={s.live ? undefined : "Nothing on the output"}
        />
        <p data-slot="speaker-title" className="m-0 text-fg-muted">
          {s.live ? `${s.live.title}, ${index + 1} of ${slides.length}` : "Nothing live"}
        </p>
      </section>
      <aside className={COLUMN}>
        <div
          className="text-[length:clamp(40px,7vw,96px)] font-bold tabular-nums leading-none tracking-[-0.02em]"
          data-testid="speaker-clock"
        >
          {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </div>
        {left !== undefined && (
          <div
            className="text-[length:clamp(32px,5.5vw,72px)] font-bold tabular-nums leading-none text-warn data-over:text-live"
            data-over={left === 0 || undefined}
            data-testid="speaker-timer"
          >
            {clock(left)}
          </div>
        )}
        {s.stageMessage && (
          <p className="m-0 px-3.5 py-3 rounded-lg bg-surface-2 border border-line-strong text-[length:clamp(18px,2.4vw,28px)] font-semibold">
            {s.stageMessage}
          </p>
        )}
        <div className="flex flex-col gap-1.5">
          <span className={EYEBROW}>Next</span>
          <Monitor slide={s.next ?? null} theme={theme} empty="Nothing after this" />
        </div>
      </aside>
    </main>
  );
}
