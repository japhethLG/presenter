import { Play } from "lucide-react";
import type { RemoteState } from "@presenter/protocol";
import { type Run, ICON } from "./parts.ts";
import { useSlides } from "./slides.ts";
import { Monitor } from "./Monitor.tsx";
import { SlideGrid } from "./SlideGrid.tsx";
import { Badge } from "./ui/Badge.tsx";
import { Button } from "./ui/Button.tsx";
import { cn } from "./ui/cn.ts";
import { Panel, PanelHead, PanelTitle } from "./ui/Panel.tsx";
import { MUTED, SMALL } from "./ui/text.ts";

export function PreviewPanel({
  s,
  run,
  className,
}: {
  s: RemoteState;
  run: Run;
  className?: string;
}) {
  const { slides, theme } = useSlides(s.preview?.slides);
  const p = s.preview;
  return (
    <Panel className={className} aria-label="Preview">
      <PanelHead>
        <Badge>Preview</Badge>
        <PanelTitle>{p?.title ?? "Nothing in Preview"}</PanelTitle>
        {p && <span className={cn(MUTED, SMALL)}>{p.inSchedule ? "Schedule" : "Library"}</span>}
      </PanelHead>
      <Monitor
        slide={p ? (slides[p.index] ?? null) : null}
        theme={theme}
        empty={p ? undefined : "Pick something in the schedule or the library"}
      />
      <Button
        variant="primary"
        type="button"
        className="min-h-tap w-full"
        disabled={!p}
        onClick={() => p && run({ cmd: "go-live", itemId: p.itemId, index: p.index })}
      >
        <Play {...ICON} size={16} />
        Go live
      </Button>
      <SlideGrid
        slides={slides}
        theme={theme}
        index={p?.index ?? 0}
        label="Preview's slides"
        onPick={(i) => p && run({ cmd: "preview-slide", itemId: p.itemId, index: i })}
      />
    </Panel>
  );
}
