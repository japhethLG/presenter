import { Play } from "lucide-react";
import type { RemoteState } from "@ewport/protocol";
import { type Run, ICON } from "./parts.ts";
import { useSlides } from "./slides.ts";
import { Monitor } from "./Monitor.tsx";
import { SlideGrid } from "./SlideGrid.tsx";

export function PreviewPanel({ s, run }: { s: RemoteState; run: Run }) {
  const { slides, theme } = useSlides(s.preview?.slides);
  const p = s.preview;
  return (
    <section className="panel preview" aria-label="Preview">
      <header className="panel-head">
        <span className="badge">Preview</span>
        <span className="title">{p?.title ?? "Nothing in Preview"}</span>
        {p && <span className="muted small">{p.inSchedule ? "Schedule" : "Library"}</span>}
      </header>
      <Monitor
        slide={p ? (slides[p.index] ?? null) : null}
        theme={theme}
        empty={p ? undefined : "Pick something in the schedule or the library"}
      />
      <button
        type="button"
        className="primary go-live"
        disabled={!p}
        onClick={() => p && run({ cmd: "go-live", itemId: p.itemId, index: p.index })}
      >
        <Play {...ICON} size={16} />
        Go live
      </button>
      <SlideGrid
        slides={slides}
        theme={theme}
        index={p?.index ?? 0}
        label="Preview's slides"
        onPick={(i) => p && run({ cmd: "preview-slide", itemId: p.itemId, index: i })}
      />
    </section>
  );
}
