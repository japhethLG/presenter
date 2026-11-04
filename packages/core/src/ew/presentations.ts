import type { Database } from "sql.js";
import type { Fill, Presentation, PresentationSlide } from "../model.ts";
import { transitionFromEw } from "../transitions.ts";
import { rtfParagraphs } from "./rtf.ts";
import { num, rows, str } from "./sql.ts";
import { layoutReader } from "./themes.ts";

// Presentations (presentation_type 8) in PresentationLayouts.db: slides of
// elements, like themes, but each slide's text, pictures and background are
// its own. A slide with no background of its own shows its theme's
// (slide.theme_id names the theme presentation).

const ElementType = { Video: 1, Image: 2, Text: 6 } as const;

/**
 * Reads presentations: by default the library's (type 8). An EasyWorship
 * schedule file (readEwScheduleFile) holds every item as one, so it asks for
 * other types too, in schedule order.
 */
export function readEwPresentations(db: Database, types: number[] = [8]): Presentation[] {
  const { fill, properties, textBox } = layoutReader(db);

  /** A presentation's first-slide background: what a theme gives its slides. */
  const themeBackground = new Map<number, Fill | null>();
  const backgroundOfTheme = (themeId: number): Fill | null => {
    if (!themeBackground.has(themeId)) {
      const e = rows(
        db,
        "select e.background_resource_id, e.foreground_resource_id from slide s join element e on e.slide_id = s.rowid where s.presentation_id = ? order by s.order_index, e.order_index limit 1",
        [themeId],
      )[0];
      themeBackground.set(
        themeId,
        e ? (fill(num(e.foreground_resource_id)) ?? fill(num(e.background_resource_id))) : null,
      );
    }
    return themeBackground.get(themeId)!;
  };

  const slideProperties = (slideId: number, group: string) => {
    const out: Record<string, string> = {};
    for (const p of rows(
      db,
      "select p.key, p.value from slide_property p join slide_property_group g on p.group_id = g.rowid where g.link_id = ? and g.group_name = ?",
      [slideId, group],
    ))
      out[str(p.key)] = str(p.value);
    return out;
  };

  const order = "order by group_level, order_index, rowid";
  return rows(
    db,
    `select rowid, presentation_uid, title, looping from presentation where presentation_type in (${types.map(Number).join(",")}) ${order}`,
  ).map((p) => {
    const slides = rows(
      db,
      "select rowid, title, theme_id from slide where presentation_id = ? order by order_index",
      [num(p.rowid)],
    ).map((s, i): PresentationSlide => {
      const elements = rows(
        db,
        "select rowid, element_type, x, y, width, height, background_resource_id, foreground_resource_id from element where slide_id = ? order by order_index",
        [num(s.rowid)],
      );
      const visible = elements.filter(
        (e) => properties(num(e.rowid)).get("Element.Hidden") !== "1",
      );
      const first = elements[0];
      const own = first
        ? (fill(num(first.foreground_resource_id)) ?? fill(num(first.background_resource_id)))
        : null;

      const texts = visible
        .filter((e) => num(e.element_type) === ElementType.Text && e.foreground_resource_id)
        .map((e) => {
          const rtf = str(
            rows(db, "select rtf from resource_text where resource_id = ?", [
              num(e.foreground_resource_id),
            ])[0]?.rtf,
          );
          const box = textBox(e, "main");
          const boxFill = fill(num(e.background_resource_id));
          const opacity = properties(num(e.rowid)).get("Background.Opacity");
          return {
            box: boxFill
              ? { ...box, fill: boxFill, fillOpacity: opacity ? Number(opacity) / 100 : 1 }
              : box,
            lines: rtfParagraphs(rtf)
              .map((l) => l.trim())
              .filter((l, j, all) => l || (j > 0 && j < all.length - 1)),
          };
        })
        .filter((t) => t.lines.length > 0);

      const images = visible.flatMap((e) => {
        if (num(e.element_type) !== ElementType.Image) return [];
        const f = fill(num(e.foreground_resource_id));
        return f && f.kind === "image"
          ? [
              {
                rect: { x: num(e.x), y: num(e.y), width: num(e.width), height: num(e.height) },
                file: f.file,
              },
            ]
          : [];
      });

      const transitionIn = slideProperties(num(s.rowid), "TransitionIn");
      const advance = slideProperties(num(s.rowid), "SlideAdvance");
      return {
        label: str(s.title) || `Slide ${i + 1}`,
        background: own ?? backgroundOfTheme(num(s.theme_id)),
        texts,
        images,
        ...(Object.keys(transitionIn).length ? { transition: transitionFromEw(transitionIn) } : {}),
        ...(advance.Delay && advance.Action !== "0" ? { advanceMs: Number(advance.Delay) } : {}),
      };
    });
    return {
      id: str(p.presentation_uid) || `ew-presentation-${p.rowid}`,
      title: str(p.title).trim(),
      slides,
      looping: num(p.looping) === 1,
    };
  });
}
