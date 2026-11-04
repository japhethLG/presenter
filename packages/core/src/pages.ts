// A document shown as it is: each page a picture on a slide of its own. A
// portrait page (Word, most PDFs) fills the screen's width, top first, and is
// scrolled and zoomed while it is live; a landscape page (slides saved as PDF)
// is shown whole.
import type { PresentationSlide, Rect } from "./model.ts";

/** How a live page is shown: zoom 1 is the page's usual size; x and y say where it is scrolled, 0 to 1 of what doesn't fit. */
export interface PageView {
  zoom: number;
  x: number;
  y: number;
}

export const PAGE_VIEW: PageView = { zoom: 1, x: 0.5, y: 0 };
export const MAX_ZOOM = 4;

const fits = (w: number, h: number, stageW: number, stageH: number) =>
  Math.min(stageW / w, stageH / h);

/** The zoom that shows all of the page: 1 for a landscape page, less for a portrait one. */
export function wholePageZoom(
  page: { width: number; height: number },
  stageW = 16,
  stageH = 9,
): number {
  if (page.width >= page.height) return 1;
  return (fits(page.width, page.height, stageW, stageH) * page.width) / stageW;
}

/** Where the page's picture goes on the stage, in the stage's units. */
export function pageRect(
  page: { width: number; height: number },
  view: PageView,
  stageW: number,
  stageH: number,
): Rect {
  // usual size: a portrait page the stage's width, a landscape one as large as fits whole
  const base =
    page.width >= page.height ? fits(page.width, page.height, stageW, stageH) * page.width : stageW;
  const width = base * Math.min(MAX_ZOOM, Math.max(wholePageZoom(page, stageW, stageH), view.zoom));
  const height = (width * page.height) / page.width;
  const place = (size: number, room: number, at: number) =>
    size > room ? (room - size) * Math.min(1, Math.max(0, at)) + 0 : (room - size) / 2;
  return { x: place(width, stageW, view.x), y: place(height, stageH, view.y), width, height };
}

/** A slide showing one page; the whole page is also kept as an ordinary picture for versions without pages. */
export function pageSlide(
  file: string,
  width: number,
  height: number,
  label: string,
): PresentationSlide {
  const whole = pageRect({ width, height }, { ...PAGE_VIEW, zoom: 0 }, 1, 9 / 16);
  return {
    label,
    background: { kind: "color", color: "#000000" },
    texts: [],
    images: [
      {
        rect: {
          x: whole.x,
          y: whole.y / (9 / 16),
          width: whole.width,
          height: whole.height / (9 / 16),
        },
        file,
      },
    ],
    page: { file, width, height },
  };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The view moved by dx, dy stage units (a scroll or a drag), within the page. */
export function scrollPage(
  page: { width: number; height: number },
  view: PageView,
  dx: number,
  dy: number,
  stageW = 1920,
  stageH = 1080,
): PageView {
  const r = pageRect(page, view, stageW, stageH);
  return {
    ...view,
    x: r.width > stageW ? clamp01(view.x + dx / (r.width - stageW)) : view.x,
    y: r.height > stageH ? clamp01(view.y + dy / (r.height - stageH)) : view.y,
  };
}

/** The view zoomed by a factor, between the whole page and MAX_ZOOM. */
export function zoomPage(
  page: { width: number; height: number },
  view: PageView,
  factor: number,
): PageView {
  return { ...view, zoom: Math.min(MAX_ZOOM, Math.max(wholePageZoom(page), view.zoom * factor)) };
}
