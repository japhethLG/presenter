// Slide templates as PowerPoint files, edited in LibreOffice. A template's
// file is an example slide of each kind (its title, a section, a point, text,
// a quotation, the closing), each on a layout named after its kind. The
// church edits the examples in Impress: their backgrounds, colours, fonts,
// where the heading and text go, a logo or the church's name on them. The
// app reads them back (framesFromFile) as the template's frames, which lay
// out every presentation made in it, and which its PowerPoint file's
// layouts carry, so a slide added in LibreOffice looks the same. The boxes
// are found by their names, which LibreOffice keeps (pptxWrite.ts BOX_NAMES).
import { DESIGN_LAYOUTS, type DesignFrame, type DesignLayout } from "./designs.ts";
import type { MediaFile } from "./ew/package.ts";
import type { Fill, SlideKind, Theme } from "./model.ts";
import { readPptx } from "./pptx.ts";
import { writePptx } from "./pptxWrite.ts";
import { templateFrame, templateSlide } from "./templates.ts";

/** A slide's words, by its kind: its heading, its text, the section it is under. */
export interface TemplateContent {
  kind: SlideKind;
  heading: string[];
  body: string[];
  section?: string;
}

/** The words a template's sample slides and cards show (Decision-Making's). */
export const TEMPLATE_SAMPLE: TemplateContent[] = [
  { kind: "title", heading: ["Decision-Making"], body: ["Joshua 9:3-27"] },
  {
    kind: "section",
    heading: ["I. Never make a decision based solely on circumstantial evidence (v.3-13)."],
    body: [],
  },
  {
    kind: "point",
    heading: ["A. Circumstantial evidence is often tainted."],
    body: [
      "(1) In Joshua’s case, unsaved people deceived them (v.7). They should have asked more questions.",
      '(2) (Proverbs 18:13) "He that answereth a matter before he heareth it, it is folly and shame unto him."',
    ],
    section: "I. Never make a decision based solely on circumstantial evidence (v.3-13).",
  },
  {
    kind: "text",
    heading: [],
    body: [
      "God has a plan for our church and for every one of our lives that He wants us to follow. Following that plan will involve many decisions.",
    ],
  },
  {
    kind: "quote",
    heading: [],
    body: [
      "“Circumstantial evidence refers to indirect evidence that suggests a fact is true but does not directly prove it.”",
    ],
    section: "I. Never make a decision based solely on circumstantial evidence (v.3-13).",
  },
  { kind: "closing", heading: ["Conclusion:"], body: [] },
];

/**
 * A template as its file (the built-in ones, one the AI designs, one edited
 * before): an example slide of each kind, each on its layout, with every box
 * its kind has, the ones the example's words don't fill left empty, so they
 * can be styled too. Edited in LibreOffice, the file becomes the template.
 */
export function templateFileOf(
  t: Theme,
  fileOf: (path: string) => Uint8Array | undefined = () => undefined,
): Uint8Array {
  const slides = TEMPLATE_SAMPLE.map((c, i) => {
    const slide = templateSlide(t, c.kind, c.heading, c.body, c.section);
    const frame = templateFrame(t, DESIGN_LAYOUTS[i]!.id);
    for (const [part, role] of [
      ["heading", "heading"],
      ["body", "body"],
      ["label", "section"],
    ] as const)
      if (frame?.[part] && !slide.texts.some((x) => x.role === role))
        slide.texts.push({ box: frame[part]!, lines: [], role });
    return slide;
  });
  return writePptx(
    { id: t.id, title: t.title, looping: false, slides, templateId: t.id },
    fileOf,
    t,
  );
}

/** The files a template keeps: its file, and the pictures and videos its frames show. */
export function templateFiles(t: Theme): string[] {
  const media = (f: Fill | null | undefined) =>
    f && (f.kind === "image" || f.kind === "video") ? [f.file] : [];
  return [
    ...(t.file ? [t.file] : []),
    ...Object.values(t.frames ?? {}).flatMap((f) => [
      ...media(f.background),
      ...f.images.map((i) => i.file),
      ...f.decorations.flatMap((d) => media(d.box.fill)),
    ]),
  ];
}

/**
 * A template's frames from its file, as edited in LibreOffice: each kind's
 * example (the first slide on a layout of its kind's name, else the slide in
 * its place), its background, pictures, rules, bars and fixed text, and its
 * heading, text and label boxes as they look there. A part the example lost
 * (its box deleted) is the template's own design's, and its kind is in
 * `fallbacks`. The pictures are kept under Templates/<id>/.
 */
export function framesFromFile(
  bytes: Uint8Array,
  base: Theme,
  inLibrary: (path: string) => boolean = () => false,
): { frames: Record<DesignLayout, DesignFrame>; fallbacks: DesignLayout[]; media: MediaFile[] } {
  const read = readPptx(bytes, base.id, base.title, inLibrary);
  const slides = read.presentation.slides;
  const names = read.layouts.map((n) => n.trim().toLowerCase());
  const safe = base.id.replace(/[^\w.-]+/g, "-");
  const from = `PowerPoint/${safe}/`;
  const to = (path: string) =>
    path.startsWith(from) ? `Templates/${safe}/${path.slice(from.length)}` : path;
  const fill = (f: Fill | null): Fill | null =>
    f && (f.kind === "image" || f.kind === "video") ? { ...f, file: to(f.file) } : f;
  const frames = {} as Record<DesignLayout, DesignFrame>;
  const fallbacks: DesignLayout[] = [];
  DESIGN_LAYOUTS.forEach(({ id: layout, title }, place) => {
    const own = templateFrame(base, layout) ?? { background: null, decorations: [], images: [] };
    const at = names.indexOf(title.toLowerCase());
    const slide = slides[at >= 0 ? at : place];
    if (!slide) {
      fallbacks.push(layout);
      frames[layout] = own;
      return;
    }
    const box = (role: "heading" | "body" | "section") => {
      const t = slide.texts.find((x) => x.role === role)?.box;
      return t && { ...t, fill: t.fill && fill(t.fill)!, autoFit: true };
    };
    const frame: DesignFrame = {
      background: fill(slide.background) ?? own.background,
      decorations: slide.texts
        .filter((x) => !x.role)
        .map((x) => ({
          box: { ...x.box, ...(x.box.fill ? { fill: fill(x.box.fill)! } : {}) },
          lines: x.lines,
        })),
      images: slide.images.map((i) => ({ rect: i.rect, file: to(i.file) })),
    };
    let lost = false;
    for (const [part, role] of [
      ["heading", "heading"],
      ["body", "body"],
      ["label", "section"],
    ] as const) {
      const found = box(role);
      if (found) frame[part] = found;
      else if (own[part]) {
        frame[part] = own[part];
        lost = true;
      }
    }
    if (lost) fallbacks.push(layout);
    frames[layout] = frame;
  });
  return { frames, fallbacks, media: read.media.map((m) => ({ ...m, path: to(m.path) })) };
}
