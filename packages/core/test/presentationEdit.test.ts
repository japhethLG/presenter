import { describe, expect, it } from "vitest";
import { edited, MIN_BOX, moveRect, moveSlide, newSlide, resizeRect, slideLabel, type Presentation, type PresentationSlide } from "../src/index.ts";

const r = { x: 0.2, y: 0.2, width: 0.4, height: 0.3 };
const round = (x: object) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, +v.toFixed(6)]));
const slide = (label: string): PresentationSlide => ({ label, background: null, texts: [], images: [] });

describe("editing a presentation", () => {
  it("moves a box, but not off the slide", () => {
    expect(round(moveRect(r, 0.1, -0.05))).toEqual({ ...r, x: 0.3, y: 0.15 });
    expect(moveRect(r, 5, 5)).toEqual({ ...r, x: 0.6, y: 0.7 });
    expect(moveRect(r, -5, -5)).toEqual({ ...r, x: 0, y: 0 });
  });

  it("resizes from a handle: only its edges move, never smaller than the least, never past the slide", () => {
    expect(round(resizeRect(r, "se", 0.1, 0.1))).toEqual({ x: 0.2, y: 0.2, width: 0.5, height: 0.4 });
    const nw = resizeRect(r, "nw", 0.1, 0.1);
    expect([nw.x, nw.y, nw.x + nw.width, nw.y + nw.height].map((v) => +v.toFixed(6))).toEqual([0.3, 0.3, 0.6, 0.5]);
    expect(resizeRect(r, "e", -1, 0).width).toBeCloseTo(MIN_BOX);
    expect(resizeRect(r, "s", 0, 5).height).toBeCloseTo(0.8);
    expect(resizeRect(r, "n", 0, 0.5).height).toBeCloseTo(MIN_BOX);
  });

  it("adds a slide like the one before it, and moves slides", () => {
    const s = newSlide({ ...slide("a"), background: { kind: "color", color: "#123456" } });
    expect(s.background).toEqual({ kind: "color", color: "#123456" });
    expect(s.texts).toHaveLength(1);
    const p: Presentation = { id: "p", title: "P", looping: false, slides: [slide("a"), slide("b"), slide("c")] };
    expect(moveSlide(p, 0, 2).slides.map((x) => x.label)).toEqual(["b", "c", "a"]);
    expect(moveSlide(p, 2, 0).slides.map((x) => x.label)).toEqual(["c", "a", "b"]);
  });

  it("marks a slide made from a document as changed; labels a slide by its words", () => {
    expect(edited({ ...slide("x"), kind: "point" }).edited).toBe(true);
    expect(edited(slide("x")).edited).toBeUndefined();
    expect(slideLabel({ ...slide(""), texts: [{ box: newSlide(undefined).texts[0]!.box, lines: ["Grace alone", "through faith"] }] })).toBe("Grace alone through faith");
  });
});
