import { ArrowDown, ArrowUp, MoveHorizontal, Scan, ZoomIn, ZoomOut } from "lucide-react";
import {
  MAX_ZOOM,
  pageRect,
  scrollPage,
  wholePageZoom,
  zoomPage,
  type PageView,
} from "@ewport/core";
import { IconButton } from "../../shared/ui/index.ts";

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
    <div className="page-controls" role="toolbar" aria-label="Page">
      <IconButton
        icon={ArrowUp}
        label="Scroll the page up"
        disabled={view.y <= 0}
        onClick={() => onChange(scrollPage(page, view, 0, -step))}
      />
      <IconButton
        icon={ArrowDown}
        label="Scroll the page down"
        disabled={view.y >= 1 || pageRect(page, view, 1920, 1080).height <= 1080}
        onClick={() => onChange(scrollPage(page, view, 0, step))}
      />
      <span className="sep" />
      <IconButton
        icon={ZoomOut}
        label="Zoom out"
        disabled={view.zoom <= whole + 1e-6}
        onClick={() => onChange(zoomPage(page, view, 1 / 1.25))}
      />
      <span
        className="page-zoom"
        data-testid="page-zoom"
        title={portrait ? "Zoom (100%: the page fills the width)" : "Zoom"}
      >
        {Math.round(view.zoom * 100)}%
      </span>
      <IconButton
        icon={ZoomIn}
        label="Zoom in"
        disabled={view.zoom >= MAX_ZOOM}
        onClick={() => onChange(zoomPage(page, view, 1.25))}
      />
      <span className="sep" />
      {portrait && (
        <IconButton
          icon={MoveHorizontal}
          label="Full width"
          aria-pressed={view.zoom === 1}
          onClick={() => onChange({ ...view, zoom: 1, x: 0.5 })}
        />
      )}
      <IconButton
        icon={Scan}
        label="Whole page"
        aria-pressed={Math.abs(view.zoom - whole) < 1e-6}
        onClick={() => onChange({ zoom: whole, x: 0.5, y: 0 })}
      />
    </div>
  );
}
