import { describe, expect, it } from "vitest";
import { applyTemplate, BUILT_IN_TEMPLATES, defaultTheme, documentBlocks, isBuiltIn, newSlide, slidesFromPlan, templateFromSlides, templateFromStyle, templateOf, templateParts, themesOf, type Presentation, type Theme } from "../src/index.ts";

const [plain, light] = BUILT_IN_TEMPLATES as [Theme, Theme];
const deck = (): Presentation => {
  const blocks = documentBlocks([{ text: "Grace", kind: "heading" }, { text: "Saved through faith. Not by works.", kind: "text" }]);
  return slidesFromPlan({ slides: [{ kind: "title", heading: 1, from: 1, to: 1 }, { kind: "point", heading: 1, from: 2, to: 3 }, { kind: "text", heading: null, from: 2, to: 2 }] }, blocks, "ai:x", "Grace", plain);
};

describe("slide templates", () => {
  it("lays out slides made from a document by their kind, in the template's look", () => {
    const d = deck();
    expect(d.templateId).toBe("template-plain");
    const [title, point, text] = d.slides;
    expect(point!.texts.map((t) => [t.role, t.box.rect])).toEqual([["heading", plain.caption!.rect], ["body", plain.text!.rect]]);
    // a title: the heading large, in the middle
    expect(title!.texts[0]!.box.fontSize).toBeGreaterThan(plain.caption!.fontSize!);
    expect(title!.texts[0]!.box.rect.y).toBeGreaterThan(plain.caption!.rect.y);
    // text alone takes the room of both
    expect(text!.texts[0]!.box.rect.y).toBe(plain.caption!.rect.y);
  });

  it("applies another template: the same words, its look; PowerPoint slides keep theirs; extra boxes stay", () => {
    const d = deck();
    const pptx = { label: "Slide 1", background: { kind: "color" as const, color: "#123456" }, texts: [{ box: plain.text!, lines: ["Own look"] }], images: [] };
    const extra = { box: plain.text!, lines: ["Added in the editor"] };
    const withBoth = { ...d, slides: [...d.slides.map((s, i) => (i === 1 ? { ...s, texts: [...s.texts, extra] } : s)), pptx] };
    const lit = applyTemplate(withBoth, light);
    expect(lit.templateId).toBe("template-light");
    expect(lit.slides[1]!.background).toEqual(light.background);
    expect(lit.slides[1]!.texts.map((t) => [t.lines, t.box.color])).toEqual([[["Grace"], "#1f2a44"], [["Saved through faith. Not by works."], "#2b2b2b"], [["Added in the editor"], plain.text!.color]]);
    expect(lit.slides.at(-1)).toEqual(pptx);
  });

  it("finds a template by id, else Plain; gives a theme without a heading one", () => {
    expect(templateOf("template-warm", []).title).toBe("Warm");
    expect(templateOf("nope", []).id).toBe("template-plain");
    const ew: Theme = { ...defaultTheme("presentation"), id: "ew", caption: null };
    const { heading, body } = templateParts(ew);
    expect(heading.bold).toBe(true);
    expect(heading.rect.y + heading.rect.height).toBeLessThan(body.rect.y);
  });

  it("a new slide in a templated presentation is a point in its look", () => {
    const s = newSlide(undefined, light);
    expect([s.kind, s.background, s.texts.map((t) => t.role)]).toEqual(["point", light.background, ["heading", "body"]]);
  });

  it("takes a template from a PowerPoint slide: its background, its top box the heading, its largest other the body", () => {
    const box = (y: number, h: number, color: string) => ({ ...plain.text!, rect: { x: 0.1, y, width: 0.8, height: h }, color, font: '"Georgia", sans-serif' });
    const p: Presentation = { id: "pptx:a", title: "Church", looping: false, slides: [
      { label: "1", background: { kind: "image", file: "PowerPoint/a/bg.png" }, texts: [{ box: box(0.6, 0.3, "#bbbbbb"), lines: ["body"] }, { box: box(0.1, 0.15, "#aaaaaa"), lines: ["Title"] }, { box: box(0.9, 0.05, "#cccccc"), lines: ["footer"] }], images: [] },
    ] };
    const t = templateFromSlides(p, "theme-x")!;
    expect([t.kind, t.title, t.background, t.caption!.color, t.text!.color, t.caption!.font]).toEqual(["presentation", "Church look", { kind: "image", file: "PowerPoint/a/bg.png" }, "#aaaaaa", "#bbbbbb", "Georgia"]);
  });

  it("makes a template from the AI's style: only its colours, fonts and a preset layout", () => {
    const t = templateFromStyle({ title: "Advent", background: { colors: ["#1b2a4a", "#000000"], angle: 135 }, heading: { font: "Georgia", color: "#f4d6a0", align: "center" }, body: { font: "Verdana", color: "#ffffff", align: "left" }, layout: "heading left", shadow: true }, "theme-y");
    expect(t.background).toEqual({ kind: "gradient", angle: 135, stops: [{ color: "#1b2a4a", at: 0 }, { color: "#000000", at: 1 }] });
    expect([t.caption!.font, t.caption!.color, t.text!.align]).toEqual(["Georgia", "#f4d6a0", "left"]);
    expect(t.caption!.rect.x + t.caption!.rect.width).toBeLessThan(t.text!.rect.x);
  });
});

describe("built-in themes and templates", () => {
  it("are listed as the library edited them, in their place, before the library's own", () => {
    const song: Theme = { ...defaultTheme("song"), title: "Default (blue)", background: { kind: "color", color: "#002244" }, edited: true };
    const own: Theme = { ...defaultTheme("song"), id: "theme-1", title: "Mine" };
    expect(themesOf("song", [own, song]).map((t) => t.title)).toEqual(["Default (blue)", "Mine"]);
    expect(themesOf("scripture", [own, song]).map((t) => t.id)).toEqual(["default-scripture"]);
    expect(isBuiltIn(song) && !isBuiltIn(own)).toBe(true);
  });

  it("an edited template is the one used, and Plain the fallback as edited", () => {
    const plain: Theme = { ...BUILT_IN_TEMPLATES[0]!, title: "Plain (ours)" };
    expect(themesOf("presentation", [plain]).map((t) => t.title)).toEqual(["Plain (ours)", "Light", "Deep blue", "Warm"]);
    expect(templateOf("template-plain", [plain]).title).toBe("Plain (ours)");
    expect(templateOf("gone", [plain]).title).toBe("Plain (ours)");
    expect(templateOf("template-warm", [plain]).title).toBe("Warm");
  });
});
