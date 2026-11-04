import { unzipSync } from "fflate";
import type { SqlJsStatic } from "sql.js";
import type { NewScheduleItem, Presentation, Song } from "../model.ts";
import type { MediaFile } from "./package.ts";
import { readEwPresentations } from "./presentations.ts";
import { rtfParagraphs } from "./rtf.ts";
import { lyricsSections } from "./songs.ts";
import { num, rows, str } from "./sql.ts";
import { mediaPath } from "./themes.ts";

// EasyWorship's own schedule files (.ewsx): a ZIP holding main.db, a database
// with the presentation schema, and media/ (docs/formats.md, "Schedules").
// Every schedule item is a presentation there, ordered by group_level and
// order_index. This agrees with OpenLP's EasyWorship importer, which opens
// main.db at the root of the ZIP, takes presentation_type 6 as songs and their
// text from the element_type 6 / element_style_type 4 elements' RTF in slide
// order, and skips the ZIP's CRC check (EasyWorship writes a bad one for
// main.db). Not yet tried on a schedule saved by EasyWorship.
//
// Songs come in as songs (into the library); scripture and presentations as
// the slides EasyWorship stored for them; pictures and videos as media items,
// their packed files found through the file table.

// presentation_type values (docs/formats.md)
const Type = { Video: 1, Image: 2, Song: 6, Scripture: 7, Presentation: 8 } as const;

export interface EwSchedule {
  items: NewScheduleItem[];
  songs: Song[];
  presentations: Presentation[];
  media: MediaFile[];
}

export function readEwScheduleFile(zip: Uint8Array, SQL: SqlJsStatic): EwSchedule {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip);
  } catch {
    throw new Error("not an EasyWorship schedule (not a ZIP file)");
  }
  const main = Object.keys(files).find((p) => p === "main.db" || p.endsWith("/main.db"));
  if (!main) throw new Error("not an EasyWorship schedule (no main.db inside)");
  const db = new SQL.Database(files[main]);
  try {
    if (
      !rows(db, "select name from sqlite_master where type = 'table' and name = 'presentation'")
        .length
    )
      throw new Error("not an EasyWorship schedule (main.db has no presentations)");

    const presentations = readEwPresentations(db, [Type.Scripture, Type.Presentation]);
    const byId = new Map(presentations.map((p) => [p.id, p]));
    const packed = (name: string) =>
      Object.keys(files).find((p) => p === `media/${name}` || p.endsWith(`/media/${name}`));
    const songs: Song[] = [];
    const items: NewScheduleItem[] = [];
    const media: MediaFile[] = [];

    for (const r of rows(
      db,
      "select rowid, presentation_uid, presentation_type, title, author, copyright, administrator, reference_number from presentation where presentation_type in (1, 2, 6, 7, 8) order by group_level, order_index, rowid",
    )) {
      const id = str(r.presentation_uid) || `ew-presentation-${r.rowid}`;
      const type = num(r.presentation_type);
      const title = str(r.title).trim();
      if (type === Type.Song) {
        // as OpenLP reads them: each slide's song text box, in slide order
        const sections = rows(
          db,
          "select rt.rtf from element e join slide s on e.slide_id = s.rowid join resource_text rt on rt.resource_id = e.foreground_resource_id where e.element_type = 6 and e.element_style_type = 4 and s.presentation_id = ? order by s.order_index",
          [num(r.rowid)],
        ).flatMap((t) => lyricsSections(rtfParagraphs(str(t.rtf))));
        if (!sections.length) continue;
        songs.push({
          id,
          title,
          author: str(r.author),
          copyright: str(r.copyright),
          administrator: str(r.administrator),
          ccli: str(r.reference_number),
          tags: "",
          sections,
        });
        items.push({ type: "song", songId: id, title });
      } else if (type === Type.Video || type === Type.Image) {
        const table = type === Type.Video ? "resource_video" : "resource_image";
        const file = rows(
          db,
          `select m.original_filename, f.filename, f.shared_filename from slide s join element e on e.slide_id = s.rowid join ${table} m on m.resource_id = e.foreground_resource_id left join file f on f.rowid = m.file_id where s.presentation_id = ? limit 1`,
          [num(r.rowid)],
        )[0];
        if (!file) continue;
        const path = mediaPath(str(file.original_filename));
        // the packed copy is named in the file table; else after the original
        const inZip = [str(file.filename), str(file.shared_filename), path.split("/").pop()!]
          .filter(Boolean)
          .map(packed)
          .find(Boolean);
        if (inZip) media.push({ path, bytes: files[inZip]! });
        items.push({ type: "media", path, title });
      } else if (byId.has(id))
        items.push({
          type: "presentation",
          presentationId: id,
          title: title || byId.get(id)!.title,
        });
    }
    return { items, songs, presentations, media };
  } finally {
    db.close();
  }
}
