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
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number];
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
export const groundOf = (f: Fill): Color => (f.kind === "color" ? f.color : f.kind === "gradient" ? (f.stops[0]?.color ?? "#000000") : "#000000");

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
const SIZE = { title: 128, section: 106, closing: 100, heading: 80, body: 66, text: 74, quote: 74, label: 38, sub: 54 };

/** About how tall a heading's lines are, as a fraction of the slide: so what follows sits right under it. */
function headingHeight(lines: string[], size: number, width: number): number {
  const perLine = Math.max(1, Math.floor((width * 1920) / (size * 0.56)));
  const count = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
  return Math.min(0.4, (count * size * 1.22) / 1080);
}

type Part = { box: TextBox; lines: string[]; role?: "heading" | "body" | "section" };
const NO_MARGINS = { left: 0, right: 0, top: 0, bottom: 0 };

function text(rect: Rect, size: number, font: string, color: Color, more: Partial<TextBox> = {}): TextBox {
  return { rect, margins: NO_MARGINS, align: "left", valign: "top", fontSize: size, autoFit: true, shadow: false, outline: false, color, font, bold: false, italic: false, ...more };
}
/** A bar or rule: a box filled with a colour, no text. */
const bar = (rect: Rect, color: Color): Part => ({ box: { ...text(rect, 10, "Inter", color), fill: { kind: "color", color } }, lines: [] });

/**
 * A slide of a kind in a look: its section above (a point's), its heading,
 * its text, and the design's rules and bars.
 */
export function designSlide(look: TemplateLook, kind: SlideKind, heading: string[], body: string[], section?: string): Omit<PresentationSlide, "label"> {
  const l = readableLook(look);
  const shadow = l.background.kind === "image" || l.background.kind === "video";
  const H = (rect: Rect, size: number, more: Partial<TextBox> = {}): TextBox => text(rect, size, l.heading.font, l.heading.color, { bold: true, shadow, ...more });
  const B = (rect: Rect, size: number, more: Partial<TextBox> = {}): TextBox => text(rect, size, l.body.font, l.body.color, { shadow, ...more });
  const M = (rect: Rect, size: number, more: Partial<TextBox> = {}): TextBox => text(rect, size, l.body.font, l.muted, { bold: true, shadow, ...more });
  const parts: Part[] = [];
  let background: Fill | null = l.background;
  const centred = l.design === "classic";
  const align = centred ? ("center" as const) : ("left" as const);
  const X = l.design === "minimal" ? 0.1 : 0.08;
  const W = 1 - 2 * X;
  // a big statement on its own: the title (its passage under it), or a section or the closing with no text of its own
  const statement = kind === "title" || ((kind === "section" || kind === "closing") && !body.length);

  if (statement) {
    // in Bold, on the accent, with type that reads on it
    let headColor = l.heading.color;
    let subColor = l.muted;
    if (l.design === "bold") {
      background = { kind: "color", color: l.accent };
      headColor = readable("#ffffff", l.accent, 3);
      subColor = readable("#ffffff", l.accent, 4.5);
    }
    const size = kind === "title" ? SIZE.title : kind === "section" ? SIZE.section : SIZE.closing;
    // the heading's box ends at `end`, its lines sitting on it; room above for a long one
    const end = l.design === "minimal" ? 0.72 : 0.66;
    if (heading.length) parts.push({ box: H({ x: X, y: 0.1, width: W, height: end - 0.1 }, size, { align, valign: "bottom", color: headColor }), lines: heading, role: "heading" });
    if (l.design === "modern") parts.push(bar({ x: X, y: end + 0.03, width: 0.07, height: 0.008 }, l.accent));
    if (l.design === "classic") parts.push(bar({ x: 0.46, y: end + 0.03, width: 0.08, height: 0.004 }, l.accent));
    if (body.length) parts.push({ box: B({ x: X, y: end + 0.07, width: W, height: Math.min(0.16, 0.95 - (end + 0.07)) }, SIZE.sub, { align, color: subColor }), lines: body, role: "body" });
    if (!heading.length && !body.length) background = l.background;
    return { background, texts: parts, images: [], kind };
  }

  // a page of text under a heading: a section with its text, a point, text, a quotation
  let top = 0.08;
  if (l.design === "bold") parts.push(bar({ x: 0, y: 0, width: 0.012, height: 1 }, l.accent));
  if (section && heading.length) {
    parts.push({ box: M({ x: X, y: top, width: W, height: 0.06 }, SIZE.label, { align, valign: "bottom" }), lines: [section], role: "section" });
    top += 0.075;
  }
  if (heading.length) {
    const size = kind === "section" || kind === "closing" ? Math.round(SIZE.heading * 1.15) : SIZE.heading;
    const height = headingHeight(heading, size, W);
    parts.push({ box: H({ x: X, y: top, width: W, height }, size, { align }), lines: heading, role: "heading" });
    top += height + 0.025;
    if (l.design === "modern") parts.push(bar({ x: X, y: top, width: 0.05, height: 0.006 }, l.accent));
    if (l.design === "classic") parts.push(bar({ x: 0.47, y: top, width: 0.06, height: 0.003 }, l.accent));
    top += 0.045;
  }
  if (body.length) {
    const quote = kind === "quote";
    const rect: Rect = heading.length ? { x: X, y: top, width: W, height: 0.93 - top } : { x: X, y: Math.max(top, 0.14), width: W, height: 0.86 - Math.max(top, 0.14) };
    if (quote && !centred) {
      // a quotation, set off by a rule beside it
      parts.push(bar({ x: X, y: rect.y + 0.02, width: 0.006, height: rect.height - 0.04 }, l.accent));
      parts.push({ box: B({ ...rect, x: X + 0.04, width: W - 0.04 }, SIZE.quote, { italic: true, valign: heading.length ? "top" : "middle" }), lines: body, role: "body" });
    } else {
      parts.push({ box: B(rect, quote ? SIZE.quote : heading.length ? SIZE.body : SIZE.text, { align, italic: quote, valign: heading.length ? "top" : "middle" }), lines: body, role: "body" });
    }
  }
  return { background, texts: parts, images: [], kind };
}
