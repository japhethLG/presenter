// Slide templates: the look of a presentation made from a document (core/
// document.ts slidesFromPlan) or in the presentation editor: a background, and
// a heading and a body, each with its font, colours and place. A template is a
// theme of kind "presentation", as EasyWorship's presentation themes import:
// its caption box is the heading, its text box the body. A slide knows its kind
// (title, point, text) and which text is its heading and which its body, so a
// template can lay it out again at any time without touching its words.
import type { Fill, Presentation, PresentationSlide, Rect, TextBox, Theme } from "./model.ts";
import { defaultTheme } from "./slides.ts";

const BASE = defaultTheme("song").text!;
const box = (rect: Rect, fontSize: number, bold: boolean, look: Partial<TextBox>): TextBox => ({ ...BASE, rect, fontSize, bold, autoFit: true, outline: false, ...look });
const HEADING: Rect = { x: 0.06, y: 0.07, width: 0.88, height: 0.24 };
const BODY: Rect = { x: 0.06, y: 0.34, width: 0.88, height: 0.58 };

function template(id: string, title: string, background: Fill, heading: Partial<TextBox>, body: Partial<TextBox>): Theme {
  return { id, kind: "presentation", title, background, caption: box(HEADING, 104, true, heading), text: box(BODY, 84, false, body) };
}

/** The templates every library has; an edited one is kept in the library under the same id (themeEdit.ts). */
export const BUILT_IN_TEMPLATES: Theme[] = [
  template("template-plain", "Plain", { kind: "color", color: "#000000" }, { shadow: true }, { shadow: true }),
  template("template-light", "Light", { kind: "color", color: "#f4f1ea" }, { color: "#1f2a44", font: "Georgia", shadow: false }, { color: "#2b2b2b", font: "Georgia", shadow: false }),
  template("template-blue", "Deep blue", { kind: "gradient", angle: 160, stops: [{ color: "#173a63", at: 0 }, { color: "#07131f", at: 1 }] }, { color: "#ffffff", font: "Trebuchet MS", shadow: true }, { color: "#dbe7f5", font: "Trebuchet MS", shadow: true }),
  template("template-warm", "Warm", { kind: "gradient", angle: 160, stops: [{ color: "#4a2814", at: 0 }, { color: "#140b06", at: 1 }] }, { color: "#f4d6a0", font: "Georgia", shadow: true }, { color: "#fff5e6", font: "Georgia", shadow: true }),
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

const scaled = (b: TextBox, by: number): TextBox => (b.fontSize ? { ...b, fontSize: Math.round(b.fontSize * by) } : b);

/**
 * Where a slide's heading and body go, by its kind: a point has them where the
 * template puts them; a title has the heading large in the middle, the body
 * under it; text alone, or a heading alone, takes the room of both.
 */
export function slideBoxes(t: Theme, kind: "title" | "point" | "text", hasHeading: boolean, hasBody: boolean): { heading: TextBox; body: TextBox } {
  const { heading, body } = templateParts(t);
  const top = Math.min(heading.rect.y, body.rect.y);
  const bottom = Math.max(heading.rect.y + heading.rect.height, body.rect.y + body.rect.height);
  const whole: Rect = { x: Math.min(heading.rect.x, body.rect.x), y: top, width: Math.max(heading.rect.width, body.rect.width), height: bottom - top };
  if (kind === "title")
    return {
      heading: scaled({ ...heading, rect: { ...whole, y: top + (bottom - top) * 0.2, height: (bottom - top) * 0.36 } }, 1.2),
      body: scaled({ ...body, rect: { ...whole, y: top + (bottom - top) * 0.6, height: (bottom - top) * 0.3 } }, 0.85),
    };
  if (!hasBody) return { heading: scaled({ ...heading, rect: whole }, 1.15), body };
  if (!hasHeading) return { heading, body: { ...body, rect: whole } };
  return { heading, body };
}

/** A slide of a kind, its heading and body laid out by the template. */
export function templateSlide(t: Theme, kind: "title" | "point" | "text", heading: string[], body: string[]): PresentationSlide {
  const boxes = slideBoxes(t, kind, heading.length > 0, body.length > 0);
  return {
    label: (heading[0] ?? body[0] ?? "").slice(0, 40),
    background: t.background,
    texts: [
      ...(heading.length ? [{ box: boxes.heading, lines: heading, role: "heading" as const }] : []),
      ...(body.length ? [{ box: boxes.body, lines: body, role: "body" as const }] : []),
    ],
    images: [],
    kind,
  };
}

/**
 * A presentation in a template's look. Slides that know their kind (made from
 * a document, or in the editor) are laid out again, keeping their words and
 * their own pictures and extra text boxes; other slides (from PowerPoint) keep
 * their own look.
 */
export function applyTemplate(p: Presentation, t: Theme): Presentation {
  return {
    ...p,
    templateId: t.id,
    slides: p.slides.map((s) => {
      if (!s.kind) return s;
      const heading = s.texts.find((x) => x.role === "heading")?.lines ?? [];
      const body = s.texts.find((x) => x.role === "body")?.lines ?? [];
      const laid = templateSlide(t, s.kind, heading, body);
      return { ...s, background: laid.background, texts: [...laid.texts, ...s.texts.filter((x) => !x.role)] };
    }),
  };
}

/** A font by its family alone: `"Georgia", sans-serif`, as PowerPoint files give it, is Georgia. */
const family = (font: string | undefined) => font?.split(",")[0]!.trim().replace(/^["']|["']$/g, "") || undefined;

/**
 * A template from a presentation's look (a church's own PowerPoint): the
 * first slide with two or more text boxes, else the first slide. Its top text
 * box is the heading, its largest other one the body.
 */
export function templateFromSlides(p: Presentation, id: string): Theme | null {
  const slide = p.slides.find((s) => s.texts.length >= 2) ?? p.slides[0];
  if (!slide) return null;
  const area = (b: TextBox) => b.rect.width * b.rect.height;
  const byTop = [...slide.texts].sort((a, b) => a.box.rect.y - b.box.rect.y);
  const heading = byTop[0]?.box;
  const body = [...slide.texts].filter((x) => x.box !== heading).sort((a, b) => area(b.box) - area(a.box))[0]?.box;
  const plain = BUILT_IN_TEMPLATES[0]!;
  const look = (b: TextBox | undefined, fallback: TextBox): TextBox => (b ? { ...b, font: family(b.font), autoFit: true, fill: undefined, fillOpacity: undefined } : fallback);
  return {
    id,
    kind: "presentation",
    title: `${p.title} look`,
    background: slide.background ?? plain.background,
    caption: look(heading, plain.caption!),
    text: body ? look(body, plain.text!) : heading ? { ...plain.text!, color: heading.color, font: heading.font } : plain.text!,
    edited: true,
  };
}

/** The fonts a template may use: the app's list, which the AI chooses from too. */
export const TEMPLATE_FONTS = ["Arial", "Verdana", "Georgia", "Times New Roman", "Helvetica", "Trebuchet MS", "Gill Sans", "Tahoma"];

/** A template's look as the AI gives it (`/api/ai/template`): colours, fonts and a layout, never anything else. */
export interface TemplateStyle {
  title: string;
  background: { colors: string[]; angle: number };
  heading: { font: string; color: string; align: "left" | "center" | "right" };
  body: { font: string; color: string; align: "left" | "center" | "right" };
  layout: "heading above" | "heading left" | "centered";
  shadow: boolean;
}

/** The template a style describes. */
export function templateFromStyle(style: TemplateStyle, id: string): Theme {
  const [from = "#000000", to] = style.background.colors;
  const background: Fill = to ? { kind: "gradient", angle: style.background.angle, stops: [{ color: from, at: 0 }, { color: to, at: 1 }] } : { kind: "color", color: from };
  const rects: Record<TemplateStyle["layout"], [Rect, Rect]> = {
    "heading above": [HEADING, BODY],
    "heading left": [{ x: 0.05, y: 0.1, width: 0.32, height: 0.8 }, { x: 0.4, y: 0.1, width: 0.55, height: 0.8 }],
    centered: [{ x: 0.1, y: 0.12, width: 0.8, height: 0.22 }, { x: 0.12, y: 0.38, width: 0.76, height: 0.5 }],
  };
  const [h, b] = rects[style.layout];
  const look = (part: TemplateStyle["heading"]) => ({ font: part.font, color: part.color, align: part.align, shadow: style.shadow });
  return {
    id,
    kind: "presentation",
    title: style.title,
    background,
    caption: box(h, style.layout === "heading left" ? 92 : 104, true, look(style.heading)),
    text: box(b, 80, false, look(style.body)),
    edited: true,
  };
}
