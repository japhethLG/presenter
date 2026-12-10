import type { LiveTab } from "@presenter/core";
import { ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import type { RemoteState } from "@presenter/protocol";
import { type Run, ICON } from "./parts.ts";
import { useSlides } from "./slides.ts";
import { Monitor } from "./Monitor.tsx";
import { MediaControls } from "./MediaControls.tsx";
import { SlideGrid } from "./SlideGrid.tsx";
import { Badge } from "./ui/Badge.tsx";
import { Button } from "./ui/Button.tsx";
import { cn } from "./ui/cn.ts";
import { Panel, PanelHead, PanelTitle } from "./ui/Panel.tsx";
import { Segment, Segmented } from "./ui/Segmented.tsx";
import { COUNT } from "./ui/text.ts";

/** Previous and Next, big. */
const STEP = "min-h-15 text-xl font-semibold";
/** Their words, a little smaller on the narrowest phones. */
const STEP_TEXT = "narrower:text-lg";
/** Black, Clear, Logo and Back: pressed, Live's red. */
const MODE = [
  "min-h-tap px-1.5 text-md narrowest:text-sm",
  "aria-pressed:bg-live-fill aria-pressed:border-live-fill aria-pressed:text-white",
].join(" ");

/** Live: what's on the output, as it looks, with the operator's controls (`slides`: its slides under it too). */
export function LivePanel({
  s,
  run,
  slides: withSlides = true,
  className,
}: {
  s: RemoteState;
  run: Run;
  slides?: boolean;
  className?: string;
}) {
  const { slides, theme } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  const shownTabs = s.tabs.filter((t) => t.item);
  return (
    <Panel className={className} aria-label="Live">
      <PanelHead>
        <Badge tone="live">Live</Badge>
        <PanelTitle>{s.live?.title ?? "Nothing live"}</PanelTitle>
        {s.live && slides.length > 0 && (
          <span className={COUNT}>{`${index + 1} / ${slides.length}`}</span>
        )}
      </PanelHead>
      {shownTabs.length > 1 && (
        <Segmented role="tablist" aria-label="Live's tabs">
          {shownTabs.map((t) => (
            <Segment
              key={t.tab}
              type="button"
              role="tab"
              aria-selected={t.active}
              onClick={() => run({ cmd: "tab", tab: t.tab as LiveTab })}
              title={t.item}
            >
              {t.title}
            </Segment>
          ))}
        </Segmented>
      )}
      <Monitor
        slide={slides[index] ?? null}
        theme={theme}
        mode={s.mode}
        logo={s.logo}
        live
        empty={s.live ? undefined : "Nothing on the output"}
      />
      <div className="grid grid-cols-[1fr_1.6fr] gap-2">
        <Button
          type="button"
          className={STEP}
          disabled={!s.live || s.live.canPrev === false}
          aria-label="Previous slide"
          onClick={() => run({ cmd: "prev", at })}
        >
          <ChevronLeft {...ICON} size={22} />
          <span className={STEP_TEXT}>Previous</span>
        </Button>
        <Button
          type="button"
          className={cn(STEP, "bg-surface-3")}
          disabled={!s.live || s.live.canNext === false}
          aria-label="Next slide"
          onClick={() => run({ cmd: "next", at })}
        >
          <span className={STEP_TEXT}>Next</span>
          <ChevronRight {...ICON} size={22} />
        </Button>
      </div>
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="The output">
        {(["black", "clear", "logo"] as const).map((m) => (
          <Button
            key={m}
            type="button"
            className={MODE}
            aria-pressed={s.mode === m}
            onClick={() => run({ cmd: m })}
          >
            {m[0]!.toUpperCase() + m.slice(1)}
          </Button>
        ))}
        <Button
          type="button"
          className={MODE}
          disabled={!s.back}
          aria-label={s.back ? `Back to ${s.back}` : "Back"}
          title={s.back ? `Back to ${s.back}` : "Nothing to go back to"}
          onClick={() => run({ cmd: "back" })}
        >
          <Undo2 {...ICON} size={16} />
          <span>Back</span>
        </Button>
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
    </Panel>
  );
}

/** Away from Live on a phone: what's live, and Previous and Next, kept in reach. */
export function LiveBar({ s, run, onOpen }: { s: RemoteState; run: Run; onOpen(): void }) {
  const { slides } = useSlides(s.live?.slides);
  const index = s.live?.index ?? 0;
  const at = s.live ? { itemId: s.live.itemId, index } : undefined;
  return (
    <div
      className="sticky top-[calc(var(--top)+env(safe-area-inset-top,0px)+8px)] z-5 flex items-center gap-1.5 p-1 bg-surface-2 border border-line-strong rounded-xl [box-shadow:0_6px_18px_rgb(0_0_0/0.4)]"
      role="region"
      aria-label="Live, briefly"
    >
      <Button
        variant="bare"
        type="button"
        className="flex-1 min-w-0 min-h-tap justify-start gap-2 px-2"
        onClick={onOpen}
      >
        <Badge tone="live">Live</Badge>
        <PanelTitle className="text-left">{s.live?.title ?? "Nothing live"}</PanelTitle>
        {s.live && slides.length > 0 && (
          <span className={COUNT}>{`${index + 1}/${slides.length}`}</span>
        )}
      </Button>
      <Button
        size="icon"
        type="button"
        className="w-tap min-h-tap"
        disabled={!s.live || s.live.canPrev === false}
        aria-label="Previous slide"
        onClick={() => run({ cmd: "prev", at })}
      >
        <ChevronLeft {...ICON} />
      </Button>
      {/* (Next stays lighter, under the pointer and pressed too) */}
      <Button
        size="icon"
        type="button"
        className="w-tap min-h-tap bg-surface-3 hover:not-disabled:bg-surface-3 active:not-disabled:bg-surface-3"
        disabled={!s.live || s.live.canNext === false}
        aria-label="Next slide"
        onClick={() => run({ cmd: "next", at })}
      >
        <ChevronRight {...ICON} />
      </Button>
    </div>
  );
}
