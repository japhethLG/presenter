import { ArrowDown, ArrowUp, MoveHorizontal, Scan, ZoomIn, ZoomOut } from "lucide-react";
import {
  MAX_ZOOM,
  pageRect,
  scrollPage,
  wholePageZoom,
  zoomPage,
  type PageView,
} from "@presenter/core";
import { cn, IconButton } from "../../shared/ui/index.ts";

/**
 * The tools over the Live monitor (a page's, a video's): a dark bar, quiet until the pointer is on
 * the monitor or a tool has focus.
 */
export const MONITOR_TOOLBAR = cn(
  "flex items-center gap-px p-0.5 rounded-md bg-[rgb(20_21_24/0.86)]",
  "[box-shadow:0_0_0_1px_rgb(255_255_255/0.08),0_4px_12px_rgb(0_0_0/0.35)]",
  "opacity-[0.72] [transition:opacity_var(--ease)] group-hover/monitor:opacity-100 focus-within:opacity-100",
);

/**
 * A tool's button: light on the dark bar; pressed, a lighter background, pointed at or not (the old
 * rule outranked the button's hover and press).
 */
export const MONITOR_TOOL = cn(
  "text-[#e8e9ec]",
  "aria-pressed:bg-[rgb(255_255_255/0.14)] aria-pressed:bg-position-[initial]",
  "aria-pressed:enabled:hover:bg-[rgb(255_255_255/0.14)]",
  "aria-pressed:enabled:active:bg-[rgb(255_255_255/0.14)]",
);

/** A thin line between groups of tools. */
export const MONITOR_SEP = "w-px h-4 mx-[3px] bg-[rgb(255_255_255/0.16)]";

/** A live document page, on the Live monitor: scroll it a third of the screen at a time, zoom it, or show it full width or whole. */
export function PageControls({
  page,
  view,
  onChange,
}: {
  page: { width: number; height: number };
  view: PageView;
  onChange(v: PageView): void;
}) {
  const whole = wholePageZoom(page);
  const step = 1080 / 3;
  const portrait = page.width < page.height;
  return (
    <div className={MONITOR_TOOLBAR} role="toolbar" aria-label="Page">
      <IconButton
        className={MONITOR_TOOL}
        icon={ArrowUp}
        label="Scroll the page up"
        disabled={view.y <= 0}
        onClick={() => onChange(scrollPage(page, view, 0, -step))}
      />
      <IconButton
        className={MONITOR_TOOL}
        icon={ArrowDown}
        label="Scroll the page down"
        disabled={view.y >= 1 || pageRect(page, view, 1920, 1080).height <= 1080}
        onClick={() => onChange(scrollPage(page, view, 0, step))}
      />
      <span className={MONITOR_SEP} />
      <IconButton
        className={MONITOR_TOOL}
        icon={ZoomOut}
        label="Zoom out"
        disabled={view.zoom <= whole + 1e-6}
        onClick={() => onChange(zoomPage(page, view, 1 / 1.25))}
      />
      <span
        className="min-w-10 text-center text-sm tabular-nums text-[#e8e9ec]"
        data-testid="page-zoom"
        title={portrait ? "Zoom (100%: the page fills the width)" : "Zoom"}
      >
        {Math.round(view.zoom * 100)}%
      </span>
      <IconButton
        className={MONITOR_TOOL}
        icon={ZoomIn}
        label="Zoom in"
        disabled={view.zoom >= MAX_ZOOM}
        onClick={() => onChange(zoomPage(page, view, 1.25))}
      />
      <span className={MONITOR_SEP} />
      {portrait && (
        <IconButton
          className={MONITOR_TOOL}
          icon={MoveHorizontal}
          label="Full width"
          aria-pressed={view.zoom === 1}
          onClick={() => onChange({ ...view, zoom: 1, x: 0.5 })}
        />
      )}
      <IconButton
        className={MONITOR_TOOL}
        icon={Scan}
        label="Whole page"
        aria-pressed={Math.abs(view.zoom - whole) < 1e-6}
        onClick={() => onChange({ zoom: whole, x: 0.5, y: 0 })}
      />
    </div>
  );
}
