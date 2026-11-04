// Slide templates: the look of a presentation made from a document (core/
// document.ts slidesFromPlan) and of a new one. A template is a theme of kind
// "presentation". Today's are a design and its look (designs.ts): a layout for
// each kind of slide, its background, accent and type. One without a look
// (made before, or EasyWorship's presentation themes) lays slides out with
// its caption box as the heading and its text box as the body. The slides are
// then written as a PowerPoint file (pptxWrite.ts), whose look LibreOffice
// changes from there.
import {
  designFrame,
  designLayout,
  designSlide,
  frameSlide,
  readableLook,
  type DesignFrame,
  type DesignLayout,
  type TemplateDesign,
  type TemplateLook,
} from "./designs.ts";
import type {
  Fill,
  Presentation,
  PresentationSlide,
  Rect,
  SlideKind,
  TextBox,
  Theme,
} from "./model.ts";
import { defaultTheme } from "./slides.ts";

const BASE = defaultTheme("song").text!;
const box = (rect: Rect, fontSize: number, bold: boolean, look: Partial<TextBox>): TextBox => ({
  ...BASE,
  rect,
  fontSize,
  bold,
  autoFit: true,
  outline: false,
  ...look,
});
const HEADING: Rect = { x: 0.06, y: 0.07, width: 0.88, height: 0.24 };
const BODY: Rect = { x: 0.06, y: 0.34, width: 0.88, height: 0.58 };

/**
 * A template of a look. Its caption and text boxes are a point's heading and
 * text in that look, for what reads a template's boxes (an older version,
 * the theme editor's preview of a box).
 */
export function templateOfLook(id: string, title: string, look: TemplateLook): Theme {
  const point = designSlide(look, "point", ["Heading"], ["Text"]).texts;
  return {
    id,
    kind: "presentation",
    title,
    background: look.background,
    look,
    caption: point.find((t) => t.role === "heading")?.box ?? box(HEADING, 104, true, {}),
    text: point.find((t) => t.role === "body")?.box ?? box(BODY, 84, false, {}),
  };
}

const look = (
  design: TemplateDesign,
  background: string,
  accent: string,
  heading: [string, string],
  body: [string, string],
  muted: string,
): TemplateLook => ({
  design,
  background: { kind: "color", color: background },
  accent,
  heading: { font: heading[0], color: heading[1] },
  body: { font: body[0], color: body[1] },
  muted,
});

/** The templates every library has (the ids are older than their looks); an edited one is kept in the library under the same id (themeEdit.ts). */
export const BUILT_IN_TEMPLATES: Theme[] = [
  templateOfLook(
    "template-plain",
    "Charcoal",
    look("modern", "#16181d", "#d9a441", ["Inter", "#ffffff"], ["Inter", "#d6dae1"], "#9aa3b2"),
  ),
  templateOfLook(
    "template-light",
    "Paper",
    look(
      "minimal",
      "#f6f4ef",
      "#a8442e",
      ["Source Serif 4", "#1b1e23"],
      ["Inter", "#2c3038"],
      "#6a6f78",
    ),
  ),
  templateOfLook(
    "template-blue",
    "Midnight",
    look(
      "classic",
      "#0d1a2c",
      "#c9a75e",
      ["Source Serif 4", "#f4eee1"],
      ["Inter", "#d5dce6"],
      "#93a0b3",
    ),
  ),
  templateOfLook(
    "template-warm",
    "Ember",
    look("bold", "#17120f", "#b3461f", ["Inter", "#ffffff"], ["Inter", "#ece2d9"], "#a99a8e"),
  ),
];

export const DEFAULT_TEMPLATE_ID = "template-plain";

/** A template among the library's (and the built-in ones, as edited there) by its id, else Plain. */
export function templateOf(id: string | undefined, themes: Theme[]): Theme {
  const all = [...themes.filter((t) => t.kind === "presentation"), ...BUILT_IN_TEMPLATES];
  return all.find((t) => t.id === id) ?? all.find((t) => t.id === DEFAULT_TEMPLATE_ID)!;
}

/** A template's heading and body. A theme without a heading (EasyWorship's) gets one: the top of its text box, in bold. */
export function templateParts(t: Theme): { heading: TextBox; body: TextBox } {
  const body = t.text ?? BUILT_IN_TEMPLATES[0]!.text!;
  if (t.caption) return { heading: t.caption, body };
  const r = body.rect;
  return {
    heading: { ...body, bold: true, rect: { ...r, height: r.height * 0.28 } },
    body: { ...body, rect: { ...r, y: r.y + r.height * 0.32, height: r.height * 0.68 } },
  };
}

const scaled = (b: TextBox, by: number): TextBox =>
  b.fontSize ? { ...b, fontSize: Math.round(b.fontSize * by) } : b;

/**
 * Where a slide's heading and body go, by its kind: a point has them where the
 * template puts them; a title, section or closing has the heading large in
 * the middle, the body under it; text alone, or a heading alone, takes the
 * room of both; a quotation is its text, in italics.
 */
export function slideBoxes(
  t: Theme,
  kind: SlideKind,
  hasHeading: boolean,
  hasBody: boolean,
): { heading: TextBox; body: TextBox } {
  const { heading, body } = templateParts(t);
  const top = Math.min(heading.rect.y, body.rect.y);
  const bottom = Math.max(heading.rect.y + heading.rect.height, body.rect.y + body.rect.height);
  const whole: Rect = {
    x: Math.min(heading.rect.x, body.rect.x),
    y: top,
    width: Math.max(heading.rect.width, body.rect.width),
    height: bottom - top,
  };
  if (kind === "title" || kind === "section" || kind === "closing")
    return {
      heading: scaled(
        {
          ...heading,
          rect: { ...whole, y: top + (bottom - top) * 0.2, height: (bottom - top) * 0.36 },
        },
        1.2,
      ),
      body: scaled(
        {
          ...body,
          rect: { ...whole, y: top + (bottom - top) * 0.6, height: (bottom - top) * 0.3 },
        },
        0.85,
      ),
    };
  const italic = kind === "quote" ? { italic: true } : {};
  if (!hasBody) return { heading: scaled({ ...heading, rect: whole }, 1.15), body };
  if (!hasHeading) return { heading, body: { ...body, ...italic, rect: whole } };
  return { heading, body: { ...body, ...italic } };
}

/** A template's frame for a layout: read from its file when it was edited in LibreOffice, else its look's design. */
export function templateFrame(t: Theme, layout: DesignLayout): DesignFrame | undefined {
  return t.frames?.[layout] ?? (t.look ? designFrame(t.look, layout) : undefined);
}

/** A slide of a kind, its heading and body laid out by the template, and the section it is under in small type above. */
export function templateSlide(
  t: Theme,
  kind: SlideKind,
  heading: string[],
  body: string[],
  section?: string,
): PresentationSlide {
  const frame = templateFrame(t, designLayout(kind, heading.length > 0, body.length > 0));
  if (frame)
    return {
      label: (heading[0] ?? body[0] ?? "").slice(0, 40),
      ...frameSlide(frame, kind, heading, body, section),
    };
  const boxes = slideBoxes(t, kind, heading.length > 0, body.length > 0);
  const texts: PresentationSlide["texts"] = [];
  if (section && heading.length) {
    const r = boxes.heading.rect;
    const small: TextBox = {
      ...boxes.body,
      bold: true,
      italic: false,
      fontSize: Math.round((boxes.body.fontSize ?? 84) * 0.55),
      valign: "bottom",
      rect: { ...r, y: Math.max(0, r.y - 0.07), height: 0.065 },
    };
    texts.push({ box: small, lines: [section], role: "section" });
  }
  if (heading.length) texts.push({ box: boxes.heading, lines: heading, role: "heading" });
  if (body.length) texts.push({ box: boxes.body, lines: body, role: "body" });
  return {
    label: (heading[0] ?? body[0] ?? "").slice(0, 40),
    background: t.background,
    texts,
    images: [],
    kind,
  };
}

/** A font by its family alone: `"Georgia", sans-serif`, as PowerPoint files give it, is Georgia. */
const family = (font: string | undefined) =>
  font
    ?.split(",")[0]!
    .trim()
    .replace(/^["']|["']$/g, "") || undefined;

/**
 * A template from a presentation's look (a church's own PowerPoint): the
 * first slide with two or more text boxes, else the first slide. Its top text
 * box gives the headings' font and colour, its largest other one the text's;
 * its background is the template's, in the Modern design.
 */
export function templateFromSlides(p: Presentation, id: string): Theme | null {
  const slide = p.slides.find((s) => s.texts.length >= 2) ?? p.slides[0];
  if (!slide) return null;
  const area = (b: TextBox) => b.rect.width * b.rect.height;
  const byTop = [...slide.texts].sort((a, b) => a.box.rect.y - b.box.rect.y);
  const heading = byTop[0]?.box;
  const body =
    [...slide.texts].filter((x) => x.box !== heading).sort((a, b) => area(b.box) - area(a.box))[0]
      ?.box ?? heading;
  const plain = BUILT_IN_TEMPLATES[0]!.look!;
  const background =
    slide.background && slide.background.kind !== "video" ? slide.background : plain.background;
  const color = (b: TextBox | undefined, fallback: string) =>
    b?.color && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color.toLowerCase() : fallback;
  const look: TemplateLook = readableLook({
    design: "modern",
    background,
    accent: color(heading, plain.accent),
    heading: {
      font: family(heading?.font) ?? plain.heading.font,
      color: color(heading, plain.heading.color),
    },
    body: { font: family(body?.font) ?? plain.body.font, color: color(body, plain.body.color) },
    muted: color(body, plain.muted),
  });
  return { ...templateOfLook(id, `${p.title} look`, look), edited: true };
}

/** A template's look; one made before looks (or EasyWorship's) gets one from its boxes, in the Modern design. */
export function lookOfTemplate(t: Theme): TemplateLook {
  if (t.look) return t.look;
  const { heading, body } = templateParts(t);
  const plain = BUILT_IN_TEMPLATES[0]!.look!;
  const color = (b: TextBox, fallback: string) =>
    b.color && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color.toLowerCase() : fallback;
  return {
    design: "modern",
    background: t.background && t.background.kind !== "video" ? t.background : plain.background,
    accent: color(heading, plain.accent),
    heading: {
      font: family(heading.font) ?? plain.heading.font,
      color: color(heading, plain.heading.color),
    },
    body: { font: family(body.font) ?? plain.body.font, color: color(body, plain.body.color) },
    muted: color(body, plain.muted),
  };
}

/** The fonts a template may use: the two the app carries (on every screen and offline), then common ones. The AI chooses from these too. */
export const TEMPLATE_FONTS = [
  "Inter",
  "Source Serif 4",
  "Arial",
  "Verdana",
  "Georgia",
  "Times New Roman",
  "Helvetica",
  "Trebuchet MS",
  "Gill Sans",
  "Tahoma",
];

/** A template's look as the AI gives it (`/api/ai/template`): a design, colours and fonts from the list, never anything else. */
export interface TemplateStyle {
  title: string;
  design: TemplateDesign;
  background: string;
  accent: string;
  heading: { font: string; color: string };
  body: { font: string; color: string };
  muted: string;
}

/** The template a style describes, its colours made readable where they weren't. */
export function templateFromStyle(style: TemplateStyle, id: string): Theme {
  const look = readableLook({
    design: style.design,
    background: { kind: "color", color: style.background },
    accent: style.accent,
    heading: style.heading,
    body: style.body,
    muted: style.muted,
  });
  return { ...templateOfLook(id, style.title, look), edited: true };
}
