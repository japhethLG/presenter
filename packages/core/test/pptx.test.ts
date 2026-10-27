import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseXml, readPptx } from "../src/index.ts";
import { deck } from "./pptxDeck.ts";

describe("parseXml", () => {
  it("reads elements, attributes, text and entities", () => {
    const doc = parseXml(`<?xml version="1.0"?><!-- note --><a x="1 &gt; 0" y='q'><b>T&amp;&#233;&#x41;</b><c/><![CDATA[<raw>]]></a>`);
    const a = doc.children[0]!;
    expect(a.attrs).toEqual({ x: "1 > 0", y: "q" });
    expect(a.children.map((c) => c.name)).toEqual(["b", "c"]);
    expect(a.children[0]!.text).toBe("T&éA");
    expect(a.text).toBe("<raw>");
  });
});

describe("readPptx", () => {
  const { presentation, media, skipped } = readPptx(deck(), "pptx:Sunday.pptx", "Sunday");
  const [first, third] = presentation.slides;

  it("reads the shown slides in order", () => {
    expect(presentation).toMatchObject({ id: "pptx:Sunday.pptx", title: "Sunday", looping: false });
    expect(presentation.slides.map((s) => s.label)).toEqual(["Slide 1", "Slide 3"]);
  });

  it("fills placeholders from the layout and master: position, size, colour, font, bullets", () => {
    // the master's decoration (a bar) first, then the slide's title and body
    const [bar, title, body] = first!.texts;
    expect(bar!.lines).toEqual([]);
    expect(bar!.box.fill).toEqual({ kind: "color", color: "#4472c4" });
    expect(title!.lines).toEqual(["Welcome & Worship"]);
    // the title has no position of its own or in its layout: the master's
    expect(title!.box.rect.x).toBeCloseTo(838200 / 12192000);
    expect(title!.box).toMatchObject({ align: "center", valign: "middle", color: "#1f2a44", font: '"Georgia", sans-serif', bold: false });
    // 44 pt on a 13.33 in slide, as pixels of a 1920-wide one
    expect(title!.box.fontSize).toBeCloseTo((44 * 12700 * 1920) / 12192000);
    expect(body!.lines).toEqual(["• First point", "No bullet", "• Line one", "line two"]);
    expect(body!.box.rect.y).toBeCloseTo(2000000 / 6858000); // the layout's position wins over the master's
    expect(body!.box).toMatchObject({ align: "left", valign: "top", color: "#000000", font: '"Verdana", sans-serif' });
    expect(first!.background).toEqual({ kind: "color", color: "#eeeeee" });
  });

  it("keeps pictures browsers show, and says what it left out", () => {
    expect(first!.images).toEqual([{ rect: { x: 0.75, y: 0, width: 0.25, height: 0.25 }, file: "PowerPoint/pptx-Sunday.pptx/image1.png" }]);
    expect(media.map((m) => m.path)).toEqual(["PowerPoint/pptx-Sunday.pptx/image1.png"]);
    expect(skipped).toEqual(["1 EMF picture", "1 chart"]);
  });

  it("reads transitions and timings", () => {
    expect(first!.transition).toEqual({ kind: "blend", direction: "", durationMs: 300 });
    expect(first!.advanceMs).toBe(5000);
  });

  it("a slide's own background, text formatting and groups", () => {
    expect(third!.background).toEqual({ kind: "gradient", angle: 180, stops: [{ at: 0, color: "#101522" }, { at: 1, color: "#000000" }] });
    const amen = third!.texts.find((t) => t.lines[0] === "Amen")!;
    expect(amen.box).toMatchObject({ align: "right", valign: "bottom", color: "#ffffff", font: '"Arial", sans-serif', bold: true, italic: true });
    expect(amen.box.margins.left).toBe(0);
    // the group doubles its child's size and moves it
    const red = third!.texts.find((t) => t.box.fill?.kind === "color" && t.box.fill.color === "#ff0000")!;
    expect(red.box.rect.x).toBeCloseTo((1000000 + 500000 * 2) / 12192000);
    expect(red.box.rect.width).toBeCloseTo(1000000 / 12192000);
    expect(red.box.fillOpacity).toBe(0.5);
  });

  it("keeps a 4:3 slide's shape, centred on the 16:9 stage", () => {
    const square = readPptx(deck({ width: 9144000, height: 6858000 }), "x", "x");
    const title = square.presentation.slides[0]!.texts[1]!;
    // 4:3 at full height is 1440 of the stage's 1920 pixels: 240 on each side
    expect(title.box.rect.x).toBeCloseTo((240 + (838200 / 6858000) * 1080) / 1920);
  });

  it("refuses what isn't a presentation", () => {
    expect(() => readPptx(new Uint8Array([1, 2, 3]), "x", "x")).toThrow("not a PowerPoint file (not a ZIP file)");
    expect(() => readPptx(zipSync({ "a.txt": new Uint8Array([1]) }), "x", "x")).toThrow("no ppt/presentation.xml");
  });
});
