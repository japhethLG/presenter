import type { LiveTab } from "@ewport/core";
import { ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import type { RemoteState } from "@ewport/protocol";
import { type Run, ICON } from "./parts.ts";
import { useSlides } from "./slides.ts";
import { Monitor } from "./Monitor.tsx";
import { MediaControls } from "./MediaControls.tsx";
import { SlideGrid } from "./SlideGrid.tsx";

/** Live: what's on the output, as it looks, with the operator's controls (`slides`: its slides under it too). */
export function LivePanel({
  s,
  run,
  slides: withSlides = true,
}: {
  s: RemoteState;
  run: Run;
  slides?: boolean;
}) {
  const { slides, theme } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  const shownTabs = s.tabs.filter((t) => t.item);
  return (
    <section className="panel live" aria-label="Live">
      <header className="panel-head">
        <span className="badge live-badge">Live</span>
        <span className="title">{s.live?.title ?? "Nothing live"}</span>
        {s.live && slides.length > 0 && (
          <span className="count">{`${index + 1} / ${slides.length}`}</span>
        )}
      </header>
      {shownTabs.length > 1 && (
        <div className="segmented" role="tablist" aria-label="Live's tabs">
          {shownTabs.map((t) => (
            <button
              key={t.tab}
              type="button"
              role="tab"
              aria-selected={t.active}
              onClick={() => run({ cmd: "tab", tab: t.tab as LiveTab })}
              title={t.item}
            >
              {t.title}
            </button>
          ))}
        </div>
      )}
      <Monitor
        slide={slides[index] ?? null}
        theme={theme}
        mode={s.mode}
        logo={s.logo}
        live
        empty={s.live ? undefined : "Nothing on the output"}
      />
      <div className="step">
        <button
          type="button"
          className="prev"
          disabled={!s.live}
          aria-label="Previous slide"
          onClick={() => run({ cmd: "prev", at })}
        >
          <ChevronLeft {...ICON} size={22} />
          <span>Previous</span>
        </button>
        <button
          type="button"
          className="next"
          disabled={!s.live}
          aria-label="Next slide"
          onClick={() => run({ cmd: "next", at })}
        >
          <span>Next</span>
          <ChevronRight {...ICON} size={22} />
        </button>
      </div>
      <div className="modes" role="group" aria-label="The output">
        {(["black", "clear", "logo"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={s.mode === m} onClick={() => run({ cmd: m })}>
            {m[0]!.toUpperCase() + m.slice(1)}
          </button>
        ))}
        <button
          type="button"
          className="back"
          disabled={!s.back}
          aria-label={s.back ? `Back to ${s.back}` : "Back"}
          title={s.back ? `Back to ${s.back}` : "Nothing to go back to"}
          onClick={() => run({ cmd: "back" })}
        >
          <Undo2 {...ICON} size={16} />
          <span>Back</span>
        </button>
      </div>
      {s.media && <MediaControls media={s.media} run={run} />}
      {withSlides && (
        <SlideGrid
          slides={slides}
          theme={theme}
          index={index}
          label="Live's slides"
          live
          onPick={(i) => s.live && run({ cmd: "live-slide", itemId: s.live.itemId, index: i })}
        />
      )}
    </section>
  );
}

/** Away from Live on a phone: what's live, and Previous and Next, kept in reach. */
export function LiveBar({ s, run, onOpen }: { s: RemoteState; run: Run; onOpen(): void }) {
  const { slides } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  return (
    <div className="live-bar" role="region" aria-label="Live, briefly">
      <button type="button" className="live-bar-text" onClick={onOpen}>
        <span className="badge live-badge">Live</span>
        <span className="title">{s.live?.title ?? "Nothing live"}</span>
        {s.live && slides.length > 0 && (
          <span className="count">{`${index + 1}/${slides.length}`}</span>
        )}
      </button>
      <button
        type="button"
        className="icon"
        disabled={!s.live}
        aria-label="Previous slide"
        onClick={() => run({ cmd: "prev", at })}
      >
        <ChevronLeft {...ICON} />
      </button>
      <button
        type="button"
        className="icon next"
        disabled={!s.live}
        aria-label="Next slide"
        onClick={() => run({ cmd: "next", at })}
      >
        <ChevronRight {...ICON} />
      </button>
    </div>
  );
}
