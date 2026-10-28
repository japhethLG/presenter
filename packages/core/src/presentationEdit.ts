// Editing a presentation's slides (apps/web/src/operator/PresentationEditor.tsx):
// moving and resizing their boxes, and adding, copying, moving and removing
// slides. Pure functions over the model, so they are tested here.
import type { Fill, Presentation, PresentationSlide, Rect, TextBox, Theme } from "./model.ts";
import { defaultTheme } from "./slides.ts";
import { templateSlide } from "./templates.ts";

/** The smallest a box can be made, as a fraction of the slide. */
export const MIN_BOX = 0.03;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A box moved by dx, dy (fractions of the slide), kept on the slide. */
export function moveRect(r: Rect, dx: number, dy: number): Rect {
  return { ...r, x: clamp(r.x + dx, Math.min(0, r.x), Math.max(1 - r.width, r.x)), y: clamp(r.y + dy, Math.min(0, r.y), Math.max(1 - r.height, r.y)) };
}

/** Which edges a resize handle moves: "nw" the top and left, "e" the right. */
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** A box resized from one of its handles by dx, dy, no smaller than MIN_BOX and not past the slide's edges. */
export function resizeRect(r: Rect, handle: Handle, dx: number, dy: number): Rect {
  let { x, y } = r;
  let right = r.x + r.width, bottom = r.y + r.height;
  if (handle.includes("w")) x = clamp(x + dx, Math.min(0, r.x), right - MIN_BOX);
  if (handle.includes("e")) right = clamp(right + dx, x + MIN_BOX, Math.max(1, right));
  if (handle.includes("n")) y = clamp(y + dy, Math.min(0, r.y), bottom - MIN_BOX);
  if (handle.includes("s")) bottom = clamp(bottom + dy, y + MIN_BOX, Math.max(1, bottom));
  return { x, y, width: right - x, height: bottom - y };
}

/** A new text box in the middle of the slide, white on the slide's background, shrinking to fit. */
export function newTextBox(): TextBox {
  return { ...defaultTheme("song").text!, rect: { x: 0.1, y: 0.38, width: 0.8, height: 0.24 }, fontSize: 88, bold: false };
}

/**
 * A new slide after another. In a presentation with a template (made from a
 * document, or new here), a point in its look, with a heading and text to type
 * over; otherwise the other slide's background and one text box.
 */
export function newSlide(like: PresentationSlide | undefined, template?: Theme): PresentationSlide {
  if (template) return templateSlide(template, "point", ["Heading"], ["Text"]);
  const background: Fill = like?.background ?? { kind: "color", color: "#000000" };
  return { label: "", background, texts: [{ box: newTextBox(), lines: [""] }], images: [] };
}

/** The slide at `from` moved to `to`. */
export function moveSlide(p: Presentation, from: number, to: number): Presentation {
  const slides = [...p.slides];
  const [s] = slides.splice(from, 1);
  slides.splice(clamp(to, 0, slides.length), 0, s!);
  return { ...p, slides };
}

/** A slide whose words or boxes were changed here: made from a document, it isn't the document's words any more. */
export const edited = (s: PresentationSlide): PresentationSlide => (s.kind ? { ...s, edited: true } : s);

/** A slide's label for its thumbnail: its first words, unless it was given one. */
export function slideLabel(s: PresentationSlide): string {
  const words = s.texts.flatMap((t) => t.lines).join(" ").trim();
  return words.slice(0, 40) || (s.page ? s.label : s.images.length ? "Picture" : "Blank");
}
