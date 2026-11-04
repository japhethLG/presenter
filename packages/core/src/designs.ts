// Template designs: how each kind of slide made from a document is laid out
// (its title, a section, a point with its items, text, a quotation, the
// closing), in a family that belongs together. A template (templates.ts) is
// a design and its look: a background, an accent colour, and the fonts and
// colours of its headings, text and small labels. Decorations are boxes with
// a fill and no text, so they survive a PowerPoint file and LibreOffice.
import type { Color, Fill, PresentationSlide, Rect, SlideKind, TextBox } from "./model.ts";

export type TemplateDesign = "modern" | "classic" | "bold" | "minimal";
export const TEMPLATE_DESIGNS: { id: TemplateDesign; title: string }[] = [
  { id: "modern", title: "Modern: left-aligned, an accent rule" },
  { id: "classic", title: "Classic: centred, serif headings, fine rules" },
  { id: "bold", title: "Bold: sections and the title on the accent colour" },
  { id: "minimal", title: "Minimal: type alone, wide margins" },
];

/** A template's look: its design, background, accent, and type. */
export interface TemplateLook {
  design: TemplateDesign;
  /** Every slide's background: a colour, or a picture. */
  background: Fill;
  /** Rules and bars; in Bold, the title's and sections' background. */
  accent: Color;
  heading: { font: string; color: Color };
  body: { font: string; color: Color };
  /** Small labels: the section a point is under, the passage under the title. */
  muted: Color;
}

// ---- contrast (WCAG 2): readable from the back of a church

const channel = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function luminance(hex: string): number {
  const c = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}
/** The contrast ratio of two colours, 1 to 21. */
export function contrast(a: Color, b: Color): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
/** The colour, or white or near-black, whichever reads on `on`, when it doesn't reach `min`. */
export function readable(color: Color, on: Color, min = 4.5): Color {
  if (contrast(color, on) >= min) return color;
  return contrast("#ffffff", on) >= contrast("#111318", on) ? "#ffffff" : "#111318";
}
/** The colour text sits on: the background's, or a picture's (assumed dark, with shadowed text). */
export const groundOf = (f: Fill): Color =>
  f.kind === "color"
    ? f.color
    : f.kind === "gradient"
      ? (f.stops[0]?.color ?? "#000000")
      : "#000000";

/**
 * A look whose colours read on its backgrounds: headings and labels at 3:1
 * (they are large), text at 4.5:1, on the background and, in Bold, on the
 * accent, where the type turns white or dark as it needs.
 */
export function readableLook(look: TemplateLook): TemplateLook {
  const ground = groundOf(look.background);
  return {
    ...look,
    heading: { ...look.heading, color: readable(look.heading.color, ground, 3) },
    body: { ...look.body, color: readable(look.body.color, ground, 4.5) },
    muted: readable(look.muted, ground, 3),
  };
}

// ---- the layouts

/** Type sizes, in stage pixels (1920 wide): large enough for the back of a church. */
const SIZE = {
  title: 128,
  section: 106,
  closing: 100,
  heading: 80,
  body: 66,
  text: 74,
  quote: 74,
  label: 38,
  sub: 54,
};

/** About how tall a heading's lines are, as a fraction of the slide: so what follows sits right under it. */
function headingHeight(lines: string[], size: number, width: number): number {
  const perLine = Math.max(1, Math.floor((width * 1920) / (size * 0.56)));
  const count = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return Math.min(0.4, (count * size * 1.22) / 1080);
}

type Part = PresentationSlide["texts"][number];
const NO_MARGINS = { left: 0, right: 0, top: 0, bottom: 0 };

function text(
  rect: Rect,
  size: number,
  font: string,
  color: Color,
  more: Partial<TextBox> = {},
): TextBox {
  return {
    rect,
    margins: NO_MARGINS,
    align: "left",
    valign: "top",
    fontSize: size,
    autoFit: true,
    shadow: false,
    outline: false,
    color,
    font,
    bold: false,
    italic: false,
    ...more,
  };
}
/** A bar or rule: a box filled with a colour, no text. */
const bar = (rect: Rect, color: Color): TextBox => ({
  ...text(rect, 10, "Inter", color),
  fill: { kind: "color", color },
});
const fixed = (box: TextBox) => ({ box, lines: [] as string[] });

/**
 * How a slide is laid out: a statement on its own (the title, a section or
 * the closing with no text of its own), or a page (a point under its heading,
 * text, a quotation). A section or closing with text is laid out as a point.
 */
export type DesignLayout = SlideKind;
export const DESIGN_LAYOUTS: { id: DesignLayout; title: string }[] = [
  { id: "title", title: "Title" },
  { id: "section", title: "Section" },
  { id: "point", title: "Point" },
  { id: "text", title: "Text" },
  { id: "quote", title: "Quotation" },
  { id: "closing", title: "Closing" },
];
export function designLayout(kind: SlideKind, hasHeading: boolean, hasBody: boolean): DesignLayout {
  if (kind === "title" || ((kind === "section" || kind === "closing") && !hasBody)) return kind;
  if (kind === "quote") return "quote";
  return hasHeading ? "point" : "text";
}

/**
 * What a layout fixes, whatever the slide says: its background, its rules,
 * bars and fixed text (a church's name), its pictures (a logo), and where
 * its heading, text and label go and how they look.
 */
export interface DesignFrame {
  background: Fill | null;
  decorations: { box: TextBox; lines: string[] }[];
  images: { rect: Rect; file: string }[];
  heading?: TextBox;
  body?: TextBox;
  label?: TextBox;
}

/**
 * A layout's frame in a look. Slides are laid out on it (designSlide), and a
 * PowerPoint file's layouts are written from it (pptxWrite.ts), so a slide
 * added in LibreOffice has the same background, rules and type.
 */
export function designFrame(look: TemplateLook, layout: DesignLayout): DesignFrame {
  const l = readableLook(look);
  const shadow = l.background.kind === "image" || l.background.kind === "video";
  const centred = l.design === "classic";
  const align = centred ? ("center" as const) : ("left" as const);
  const X = l.design === "minimal" ? 0.1 : 0.08;
  const W = 1 - 2 * X;
  const H = (rect: Rect, size: number, more: Partial<TextBox> = {}): TextBox =>
    text(rect, size, l.heading.font, l.heading.color, { bold: true, shadow, align, ...more });
  const B = (rect: Rect, size: number, more: Partial<TextBox> = {}): TextBox =>
    text(rect, size, l.body.font, l.body.color, { shadow, align, ...more });

  if (layout === "title" || layout === "section" || layout === "closing") {
    // in Bold, on the accent, with type that reads on it
    const bold = l.design === "bold";
    const ground = bold ? l.accent : groundOf(l.background);
    const end = l.design === "minimal" ? 0.72 : 0.66;
    const size =
      layout === "title" ? SIZE.title : layout === "section" ? SIZE.section : SIZE.closing;
    return {
      background: bold ? { kind: "color", color: l.accent } : l.background,
      decorations: (l.design === "modern"
        ? [bar({ x: X, y: end + 0.03, width: 0.07, height: 0.008 }, l.accent)]
        : centred
          ? [bar({ x: 0.46, y: end + 0.03, width: 0.08, height: 0.004 }, l.accent)]
          : []
      ).map(fixed),
      images: [],
      // the heading's box ends at `end`, its lines sitting on it; room above for a long one
      heading: H({ x: X, y: 0.1, width: W, height: end - 0.1 }, size, {
        valign: "bottom",
        color: bold ? readable("#ffffff", ground, 3) : l.heading.color,
      }),
      body: B(
        { x: X, y: end + 0.07, width: W, height: Math.min(0.16, 0.95 - (end + 0.07)) },
        SIZE.sub,
        { color: bold ? readable("#ffffff", ground, 4.5) : l.muted },
      ),
    };
  }

  // a page: a rule over it, a label, its heading, its text
  const decorations: TextBox[] = [];
  if (l.design === "bold") decorations.push(bar({ x: 0, y: 0, width: 0.012, height: 1 }, l.accent));
  if (l.design === "modern")
    decorations.push(bar({ x: X, y: 0.075, width: 0.05, height: 0.006 }, l.accent));
  if (centred) decorations.push(bar({ x: 0.47, y: 0.075, width: 0.06, height: 0.003 }, l.accent));
  const label = text({ x: X, y: 0.1, width: W, height: 0.055 }, SIZE.label, l.body.font, l.muted, {
    bold: true,
    shadow,
    align,
    valign: "bottom",
  });
  if (layout === "quote") {
    // a quotation, set off by a rule beside it (between fine rules, centred)
    if (centred) decorations.push(bar({ x: 0.47, y: 0.86, width: 0.06, height: 0.003 }, l.accent));
    else decorations.push(bar({ x: X, y: 0.22, width: 0.006, height: 0.56 }, l.accent));
    const rect = centred
      ? { x: X, y: 0.18, width: W, height: 0.64 }
      : { x: X + 0.04, y: 0.18, width: W - 0.04, height: 0.64 };
    return {
      background: l.background,
      decorations: decorations.map(fixed),
      images: [],
      label,
      body: B(rect, SIZE.quote, { italic: true, valign: "middle" }),
    };
  }
  if (layout === "text")
    return {
      background: l.background,
      decorations: decorations.map(fixed),
      images: [],
      label,
      body: B({ x: X, y: 0.18, width: W, height: 0.7 }, SIZE.text, { valign: "middle" }),
    };
  return {
    background: l.background,
    decorations: decorations.map(fixed),
    images: [],
    label,
    heading: H({ x: X, y: 0.17, width: W, height: 0.2 }, SIZE.heading),
    body: B({ x: X, y: 0.41, width: W, height: 0.52 }, SIZE.body),
  };
}

/**
 * A slide of a kind on its layout's frame: the frame's background, rules,
 * bars, pictures and fixed text, its section above (a point's), its heading
 * sized to its lines, its text under it.
 */
export function frameSlide(
  f: DesignFrame,
  kind: SlideKind,
  heading: string[],
  body: string[],
  section?: string,
): Omit<PresentationSlide, "label"> {
  const layout = designLayout(kind, heading.length > 0, body.length > 0);
  const parts: Part[] = f.decorations.map((d) => ({ box: d.box, lines: d.lines }));
  const images = f.images.map((i) => ({ ...i }));
  if (layout === "title" || layout === "section" || layout === "closing") {
    if (heading.length && f.heading)
      parts.push({ box: f.heading, lines: heading, role: "heading" });
    if (body.length && f.body) parts.push({ box: f.body, lines: body, role: "body" });
    return { background: f.background, texts: parts, images, kind };
  }
  const labelled = Boolean(section && f.label && (heading.length || layout !== "point"));
  if (labelled) parts.push({ box: f.label!, lines: [section!], role: "section" });
  if (layout === "point" && f.heading) {
    const h = f.heading;
    const size =
      kind === "section" || kind === "closing"
        ? Math.round((h.fontSize ?? SIZE.heading) * 1.15)
        : (h.fontSize ?? SIZE.heading);
    // without a label, the heading takes its place; its box is as tall as its lines
    const y = labelled || !f.label ? h.rect.y : f.label.rect.y;
    const height = headingHeight(heading, size, h.rect.width);
    parts.push({
      box: { ...h, fontSize: size, rect: { ...h.rect, y, height } },
      lines: heading,
      role: "heading",
    });
    const top = y + height + 0.045;
    if (body.length && f.body) {
      // the text under the heading, down to where the frame's text ends
      const bottom = f.body.rect.y + f.body.rect.height;
      parts.push({
        box: { ...f.body, rect: { ...f.body.rect, y: top, height: Math.max(0.1, bottom - top) } },
        lines: body,
        role: "body",
      });
    }
  } else if (body.length && f.body) parts.push({ box: f.body, lines: body, role: "body" });
  return { background: f.background, texts: parts, images, kind };
}

/** A slide of a kind in a look, on its layout's frame (designFrame). */
export function designSlide(
  look: TemplateLook,
  kind: SlideKind,
  heading: string[],
  body: string[],
  section?: string,
): Omit<PresentationSlide, "label"> {
  return frameSlide(
    designFrame(look, designLayout(kind, heading.length > 0, body.length > 0)),
    kind,
    heading,
    body,
    section,
  );
}
