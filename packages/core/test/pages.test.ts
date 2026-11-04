import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  PAGE_VIEW,
  pageRect,
  pageSlide,
  presentationSlides,
  scrollPage,
  wholePageZoom,
  zoomPage,
} from "../src/index.ts";

const A4 = { width: 2480, height: 3508 };
const WIDE = { width: 1920, height: 1080 };

describe("pages", () => {
  it("shows a portrait page full width, top first", () => {
    const r = pageRect(A4, PAGE_VIEW, 1920, 1080);
    expect(r.x).toBe(0);
    expect(r.width).toBe(1920);
    expect(r.y).toBe(0);
    expect(r.height).toBeCloseTo((1920 * 3508) / 2480);
  });

  it("scrolls to the bottom and no further", () => {
    const r = pageRect(A4, { ...PAGE_VIEW, y: 1 }, 1920, 1080);
    expect(r.y + r.height).toBeCloseTo(1080);
    expect(pageRect(A4, { ...PAGE_VIEW, y: 7 }, 1920, 1080).y).toBeCloseTo(r.y);
  });

  it("zooms out to the whole page, centred, and no smaller", () => {
    const whole = wholePageZoom(A4);
    const r = pageRect(A4, { ...PAGE_VIEW, zoom: whole }, 1920, 1080);
    expect(r.height).toBeCloseTo(1080);
    expect(r.x).toBeCloseTo((1920 - r.width) / 2);
    expect(pageRect(A4, { ...PAGE_VIEW, zoom: 0.01 }, 1920, 1080).height).toBeCloseTo(1080);
  });

  it("shows a landscape page whole, and zooms into it", () => {
    expect(wholePageZoom(WIDE)).toBe(1);
    expect(pageRect(WIDE, PAGE_VIEW, 1920, 1080)).toEqual({
      x: 0,
      y: 0,
      width: 1920,
      height: 1080,
    });
    const zoomed = pageRect(WIDE, { zoom: 2, x: 0.5, y: 0.5 }, 1920, 1080);
    expect(zoomed).toEqual({ x: -960, y: -540, width: 3840, height: 2160 });
  });

  it("keeps the whole page as a picture for versions without pages", () => {
    const s = pageSlide("Pages/x/page-1.webp", A4.width, A4.height, "Page 1");
    const [img] = s.images;
    expect(img!.rect.height).toBeCloseTo(1);
    expect(img!.rect.x + img!.rect.width / 2).toBeCloseTo(0.5);
    expect(
      presentationSlides({ id: "p", title: "P", looping: false, slides: [s] })[0]!.custom!.page,
    ).toEqual({ file: "Pages/x/page-1.webp", ...A4 });
  });

  it("gives a slide's picture, drawn by LibreOffice, to what shows it", () => {
    const drawn = {
      file: "PowerPoint/p/slide-1.webp",
      thumb: "PowerPoint/p/slide-1-small.webp",
      width: 3840,
      height: 2160,
    };
    const [shown] = presentationSlides({
      id: "p",
      title: "P",
      looping: false,
      slides: [{ label: "", background: null, texts: [], images: [], drawn }],
    });
    expect(shown!.custom!.drawn).toEqual(drawn);
  });

  it("scrolls by stage units, within the page", () => {
    const over = (1920 * 3508) / 2480 - 1080;
    expect(scrollPage(A4, PAGE_VIEW, 0, over / 2).y).toBeCloseTo(0.5);
    expect(scrollPage(A4, PAGE_VIEW, 0, -50).y).toBe(0);
    expect(scrollPage(A4, PAGE_VIEW, 0, 1e6).y).toBe(1);
    // full width: nothing to scroll sideways
    expect(scrollPage(A4, PAGE_VIEW, 300, 0).x).toBe(0.5);
  });

  it("zooms between the whole page and the most", () => {
    expect(zoomPage(A4, PAGE_VIEW, 0.01).zoom).toBeCloseTo(wholePageZoom(A4));
    expect(zoomPage(A4, PAGE_VIEW, 100).zoom).toBe(MAX_ZOOM);
    expect(zoomPage(WIDE, PAGE_VIEW, 0.5).zoom).toBe(1);
  });
});
