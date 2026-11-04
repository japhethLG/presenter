import type { Database } from "sql.js";
import type { Fill, TextBox, Theme, ThemeKind } from "../model.ts";
import { num, rows, str, tcolor, type Row } from "./sql.ts";

// Themes live in PresentationLayouts.db as presentations of type 12–14; their
// first slide holds the background and the text box (docs/formats.md).

const THEME_KINDS: Record<number, ThemeKind> = { 12: "presentation", 13: "song", 14: "scripture" };
// element_style_type of the main text box for each kind (estPresentation, estSong, estScripture)
const TEXT_STYLE: Record<ThemeKind, number> = { presentation: 3, song: 4, scripture: 5 };
const COPYRIGHT_STYLE = 8; // estCopyright: the strip along the bottom of song themes

/**
 * Margins (fractions of the slide) for text boxes whose theme sets none,
 * fitted to EasyWorship's renders (tools/e2e/render.mjs). At its default size
 * it keeps "Only a joy, a few brief years," on one line but wraps "Fill me
 * with love as I recline.", 0.5% wider in Tahoma bold: that puts the side
 * margins between 0.0071 and 0.0096 of the slide.
 */
export const DEFAULT_MARGINS = {
  main: { Left: 0.008, Right: 0.008, Top: 0.02, Bottom: 0.02 },
  caption: { Left: 0.014, Right: 0.014, Top: 0.008, Bottom: 0.008 },
} as const;

// resource_type values (docs/formats.md). A plain object, not an enum, so Node
// can load this file by stripping types (tools/e2e/render.mjs does).
const ResourceType = { Video: 1, Image: 2, Text: 6, Color: 8, Gradient: 9 } as const;

/** `<images>Name.jpg` → `Images/Name.jpg`, the layout of a package's Resources folder. */
export function mediaPath(original: string): string {
  return original.replace(
    /^<(\w+)>/,
    (_, folder: string) => `${folder[0]!.toUpperCase()}${folder.slice(1)}/`,
  );
}

/** Reads the parts presentations are built from: fills, element properties, text boxes. */
export function layoutReader(db: Database) {
  const fill = (resourceId: number | null): Fill | null => {
    if (!resourceId) return null;
    const type = num(
      rows(db, "select resource_type from resource where rowid = ?", [resourceId])[0]
        ?.resource_type,
    );
    switch (type) {
      case ResourceType.Color: {
        const c = rows(db, "select color from resource_color where resource_id = ?", [
          resourceId,
        ])[0];
        return c ? { kind: "color", color: tcolor(num(c.color)) } : null;
      }
      case ResourceType.Gradient: {
        const g = rows(db, "select angle from resource_gradient where resource_id = ?", [
          resourceId,
        ])[0];
        const stops = rows(
          db,
          "select color_from, color_to, percent_from, percent_to from resource_gradient_color where resource_id = ? order by percent_from",
          [resourceId],
        ).flatMap((s) => [
          { color: tcolor(num(s.color_from)), at: num(s.percent_from) },
          { color: tcolor(num(s.color_to)), at: num(s.percent_to) },
        ]);
        return { kind: "gradient", angle: num(g?.angle), stops };
      }
      case ResourceType.Image: {
        const i = rows(db, "select original_filename from resource_image where resource_id = ?", [
          resourceId,
        ])[0];
        return i ? { kind: "image", file: mediaPath(str(i.original_filename)) } : null;
      }
      case ResourceType.Video: {
        const v = rows(db, "select original_filename from resource_video where resource_id = ?", [
          resourceId,
        ])[0];
        return v ? { kind: "video", file: mediaPath(str(v.original_filename)), loop: true } : null;
      }
      default:
        return null;
    }
  };

  const properties = (elementId: number): Map<string, string> => {
    const out = new Map<string, string>();
    for (const p of rows(
      db,
      "select g.group_name, p.key, p.value from element_property p join element_property_group g on p.group_id = g.rowid where g.link_id = ?",
      [elementId],
    ))
      out.set(`${str(p.group_name)}.${str(p.key)}`, str(p.value));
    return out;
  };

  // `role` decides the defaults EasyWorship's renders show for text a theme leaves
  // unstyled: the main text centred, the credit left-aligned; both outlined and shadowed.
  const textBox = (e: Row, role: "main" | "caption"): TextBox => {
    const props = properties(num(e.rowid));
    const rtf = str(
      rows(db, "select rtf from resource_text where resource_id = ?", [
        num(e.foreground_resource_id),
      ])[0]?.rtf,
    );
    const margin = (side: "Left" | "Right" | "Top" | "Bottom") =>
      Number(props.get(`Text_Margins.${side}`) ?? DEFAULT_MARGINS[role][side]);
    const realSize = /\\sdfsreal ([\d.]+)/.exec(rtf);
    return {
      rect: { x: num(e.x), y: num(e.y), width: num(e.width), height: num(e.height) },
      margins: {
        left: margin("Left"),
        right: margin("Right"),
        top: margin("Top"),
        bottom: margin("Bottom"),
      },
      align: /\\ql\b/.test(rtf)
        ? "left"
        : /\\qr\b/.test(rtf)
          ? "right"
          : /\\qc\b/.test(rtf)
            ? "center"
            : role === "caption"
              ? "left"
              : "center",
      fontSize: realSize ? Number(realSize[1]) : null,
      autoFit: rtf === "" || rtf.includes("\\sdfsauto"),
      shadow: props.get("Shadow.Enabled") !== "0",
      outline: props.get("Stroke.Enabled") !== "0",
    };
  };

  return { fill, properties, textBox };
}

export function readEwThemes(db: Database): Theme[] {
  const { fill, properties, textBox } = layoutReader(db);
  const themes: Theme[] = [];
  for (const p of rows(
    db,
    "select rowid, presentation_uid, presentation_type, title from presentation where presentation_type in (12, 13, 14)",
  )) {
    const kind = THEME_KINDS[num(p.presentation_type)]!;
    const slide = rows(
      db,
      "select rowid from slide where presentation_id = ? order by order_index limit 1",
      [num(p.rowid)],
    )[0];
    if (!slide) continue;
    const elements = rows(
      db,
      "select rowid, element_type, element_style_type, x, y, width, height, background_resource_id, foreground_resource_id from element where slide_id = ? order by order_index",
      [num(slide.rowid)],
    );

    // The first element is the background: its foreground (gradient, video) over its background (colour).
    const bg = elements[0];
    const background = bg
      ? (fill(num(bg.foreground_resource_id)) ?? fill(num(bg.background_resource_id)))
      : null;
    const textOf = (style: number) =>
      elements.find(
        (e) =>
          num(e.element_type) === 6 &&
          num(e.element_style_type) === style &&
          properties(num(e.rowid)).get("Element.Hidden") !== "1",
      );
    const text = textOf(TEXT_STYLE[kind]);
    const caption = textOf(COPYRIGHT_STYLE);

    themes.push({
      id: str(p.presentation_uid) || `ew-theme-${p.rowid}`,
      kind,
      title: str(p.title).trim(),
      background,
      text: text ? textBox(text, "main") : null,
      caption: caption ? textBox(caption, "caption") : null,
    });
  }
  return themes;
}
