import { describe, expect, it } from "vitest";
import {
  BUILT_IN_TEMPLATES,
  contrast,
  defaultTheme,
  documentBlocks,
  isBuiltIn,
  slidesFromPlan,
  templateFromSlides,
  templateFromStyle,
  templateOf,
  templateParts,
  templateSlide,
  themesOf,
  type Presentation,
  type Theme,
} from "../src/index.ts";

const [plain] = BUILT_IN_TEMPLATES as [Theme];
const deck = (): Presentation => {
  const blocks = documentBlocks([
    { text: "Grace", kind: "heading" },
    { text: "Saved through faith. Not by works.", kind: "text" },
  ]);
  return slidesFromPlan(
    {
      slides: [
        { kind: "title", heading: 1, section: null, from: 1, to: 1 },
        { kind: "point", heading: 1, section: null, from: 2, to: 3 },
        { kind: "text", heading: null, section: null, from: 2, to: 2 },
      ],
    },
    blocks,
    "ai:x",
    "Grace",
    plain,
  );
};

describe("slide templates", () => {
  it("lays out slides made from a document by their kind, in the template's design", () => {
    const d = deck();
    expect(d.templateId).toBe("template-plain");
    const [title, point, text] = d.slides;
    // a title: one large statement; a point: its heading, a rule under it, its text
    expect(title!.texts.filter((t) => t.lines.length).map((t) => t.role)).toEqual(["heading"]);
    expect(point!.texts.map((t) => t.role ?? "rule")).toEqual(["rule", "heading", "body"]);
    const heading = (s: typeof title) => s!.texts.find((t) => t.role === "heading")!.box.fontSize!;
    expect(heading(title)).toBeGreaterThan(heading(point));
    // text alone: in the middle of the slide
    expect(text!.texts.filter((t) => t.role).map((t) => [t.role, t.box.valign])).toEqual([
      ["body", "middle"],
    ]);
    expect(d.slides.every((s) => s.background?.kind === "color")).toBe(true);
  });

  it("finds a template by id, else the first; gives a theme without a heading one", () => {
    expect(templateOf("template-warm", []).title).toBe("Ember");
    expect(templateOf("nope", []).id).toBe("template-plain");
    const ew: Theme = { ...defaultTheme("presentation"), id: "ew", caption: null };
    const { heading, body } = templateParts(ew);
    expect(heading.bold).toBe(true);
    expect(heading.rect.y + heading.rect.height).toBeLessThan(body.rect.y);
  });

  it("a template without a look (EasyWorship's, an older one) lays slides out with its own boxes", () => {
    const old: Theme = {
      ...defaultTheme("presentation"),
      id: "old",
      caption: { ...defaultTheme("song").text!, rect: { x: 0.1, y: 0.1, width: 0.8, height: 0.2 } },
    };
    const s = templateSlide(old, "point", ["Grace"], ["Saved"]);
    expect(s.texts.map((t) => [t.role, t.box.rect.y])).toEqual([
      ["heading", 0.1],
      ["body", old.text!.rect.y],
    ]);
  });

  it("every built-in template reads on every kind of slide: headings and labels 3:1, text 4.5:1 (WCAG AA)", () => {
    const kinds = ["title", "section", "point", "text", "quote", "closing"] as const;
    for (const t of BUILT_IN_TEMPLATES)
      for (const kind of kinds)
        for (const withBody of [true, false]) {
          const s = templateSlide(
            t,
            kind,
            ["IV. Never make a decision without thoroughly considering the consequences (v.16)."],
            withBody ? ["(1) They could not destroy them as God had commanded."] : [],
            "I. Never make a decision based solely on circumstantial evidence",
          );
          const ground = s.background?.kind === "color" ? s.background.color : "#000000";
          for (const part of s.texts.filter((x) => x.lines.length)) {
            const need = part.role === "body" && kind !== "title" ? 4.5 : 3;
            expect(
              contrast(part.box.color!, ground),
              `${t.title} ${kind} ${part.role}`,
            ).toBeGreaterThanOrEqual(need);
          }
          // nothing off the slide
          for (const part of s.texts)
            expect(
              part.box.rect.x + part.box.rect.width <= 1.0001 &&
                part.box.rect.y + part.box.rect.height <= 1.0001,
              `${t.title} ${kind}`,
            ).toBe(true);
        }
  });

  it("takes a template from a PowerPoint slide: its background, its top box's type for headings, its largest other's for text", () => {
    const box = (y: number, h: number, color: string) => ({
      ...plain.text!,
      rect: { x: 0.1, y, width: 0.8, height: h },
      color,
      font: '"Georgia", sans-serif',
    });
    const p: Presentation = {
      id: "pptx:a",
      title: "Church",
      looping: false,
      slides: [
        {
          label: "1",
          background: { kind: "image", file: "PowerPoint/a/bg.png" },
          texts: [
            { box: box(0.6, 0.3, "#bbbbbb"), lines: ["body"] },
            { box: box(0.1, 0.15, "#aaaaaa"), lines: ["Title"] },
            { box: box(0.9, 0.05, "#cccccc"), lines: ["footer"] },
          ],
          images: [],
        },
      ],
    };
    const t = templateFromSlides(p, "theme-x")!;
    expect([
      t.kind,
      t.title,
      t.background,
      t.look!.heading,
      t.look!.body.color,
      t.look!.design,
    ]).toEqual([
      "presentation",
      "Church look",
      { kind: "image", file: "PowerPoint/a/bg.png" },
      { font: "Georgia", color: "#aaaaaa" },
      "#bbbbbb",
      "modern",
    ]);
  });

  it("makes a template from the AI's style: a design, its colours and fonts, made readable where they weren't", () => {
    const t = templateFromStyle(
      {
        title: "Advent",
        design: "classic",
        background: "#1b2a4a",
        accent: "#c9a75e",
        heading: { font: "Source Serif 4", color: "#f4d6a0" },
        body: { font: "Inter", color: "#203050" },
        muted: "#8899aa",
      },
      "theme-y",
    );
    expect([t.look!.design, t.background, t.look!.heading.color]).toEqual([
      "classic",
      { kind: "color", color: "#1b2a4a" },
      "#f4d6a0",
    ]);
    // dark blue text on dark blue: white instead
    expect(t.look!.body.color).toBe("#ffffff");
    expect(
      templateSlide(t, "point", ["Hope"], ["He comes"]).texts.find((x) => x.role === "heading")!.box
        .align,
    ).toBe("center");
  });
});

describe("built-in themes and templates", () => {
  it("are listed as the library edited them, in their place, before the library's own", () => {
    const song: Theme = {
      ...defaultTheme("song"),
      title: "Default (blue)",
      background: { kind: "color", color: "#002244" },
      edited: true,
    };
    const own: Theme = { ...defaultTheme("song"), id: "theme-1", title: "Mine" };
    expect(themesOf("song", [own, song]).map((t) => t.title)).toEqual(["Default (blue)", "Mine"]);
    expect(themesOf("scripture", [own, song]).map((t) => t.id)).toEqual(["default-scripture"]);
    expect(isBuiltIn(song) && !isBuiltIn(own)).toBe(true);
  });

  it("an edited template is the one used, and Plain the fallback as edited", () => {
    const plain: Theme = { ...BUILT_IN_TEMPLATES[0]!, title: "Plain (ours)" };
    expect(themesOf("presentation", [plain]).map((t) => t.title)).toEqual([
      "Plain (ours)",
      "Paper",
      "Midnight",
      "Ember",
    ]);
    expect(templateOf("template-plain", [plain]).title).toBe("Plain (ours)");
    expect(templateOf("gone", [plain]).title).toBe("Plain (ours)");
    expect(templateOf("template-warm", [plain]).title).toBe("Ember");
  });
});
