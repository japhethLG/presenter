// A slide template's look from what the church describes (`/api/ai/template`): one of the app's
// design families, and colours and fonts from its list; nothing free-form
// (core/templates.ts templateFromStyle makes the colours readable where they aren't).

/** core/templates.ts TEMPLATE_FONTS */
const FONTS = [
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
/** core/designs.ts TEMPLATE_DESIGNS */
const DESIGNS = ["modern", "classic", "bold", "minimal"];
const hexColor = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
const type = {
  type: "object",
  additionalProperties: false,
  required: ["font", "color"],
  properties: { font: { type: "string", enum: FONTS }, color: hexColor },
};

export const TEMPLATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "design", "background", "accent", "heading", "body", "muted"],
  properties: {
    title: { type: "string" },
    design: { type: "string", enum: DESIGNS },
    background: hexColor,
    accent: hexColor,
    heading: type,
    body: type,
    muted: hexColor,
  },
};

export const TEMPLATE_SYSTEM = `You design the look of a church's slides from what the church describes ("dark blue, calm, for Advent"; "like our logo: gold on maroon"). A template lays out every kind of slide (the sermon's title, its sections, its points with their items, quotations, the closing) in one family, so you choose the family and its colours and type, not slide by slide.

Give:
- title: a short name for the look, in the description's language.
- design: the family.
  - "modern": left-aligned, a short accent rule under headings; clean and contemporary.
  - "classic": centred, a fine accent rule; suits a serif heading and a traditional church.
  - "bold": the title and sections on the accent colour, a bar of it beside each point; strong and energetic.
  - "minimal": type alone with wide margins; quiet and reflective, often on a light background.
- background: one solid colour for every slide. No gradients.
- accent: the colour of rules and bars, and in "bold" the background of the title and sections.
- heading and body: each a font from the list and a colour. Inter is a clean sans-serif, Source Serif 4 a readable serif; prefer them, as the app carries them to every screen. Use at most two fonts.
- muted: the colour of small labels (the section a point is under, the passage under the title).

It is read from the back of a church: the heading and muted colours must contrast with the background at 3:1 or more, the body colour at 4.5:1 or more, and in "bold" white or near-black text must read on the accent. Prefer a dark background with light text for a dark room, a light one for a bright room. Keep it professional and restrained: one accent colour, used sparingly.`;

export interface TemplateLook {
  title: string;
  design: string;
  background: string;
  accent: string;
  heading: { font: string; color: string };
  body: { font: string; color: string };
  muted: string;
}

/** Claude's answer kept to the schema: a known design, known fonts and hex colours, with defaults. */
// biome-ignore lint/suspicious/noExplicitAny: an unchecked answer, read field by field
export function checkedTemplate(output: any): TemplateLook {
  const color = (v: unknown, fallback: string) =>
    typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : fallback;
  // biome-ignore lint/suspicious/noExplicitAny: as above
  const look = (x: any, fallback: string) => ({
    font: FONTS.includes(x?.font) ? x.font : "Inter",
    color: color(x?.color, fallback),
  });
  return {
    title:
      String(output?.title ?? "")
        .trim()
        .slice(0, 60) || "New look",
    design: DESIGNS.includes(output?.design) ? output.design : "modern",
    background: color(output?.background, "#16181d"),
    accent: color(output?.accent, "#d9a441"),
    heading: look(output?.heading, "#ffffff"),
    body: look(output?.body, "#e5e7eb"),
    muted: color(output?.muted, "#9aa3b2"),
  };
}
