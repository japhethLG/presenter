import { unzipSync } from "fflate";
import type { SqlJsStatic } from "sql.js";
import type { NewScheduleItem, Presentation } from "../model.ts";
import type { MediaFile } from "./package.ts";
import { readEwPresentations } from "./presentations.ts";
import { num, rows, str } from "./sql.ts";
import { mediaPath } from "./themes.ts";

// EXPERIMENTAL: EasyWorship's own schedule files, read from what the binary
// shows (docs/formats.md, "Schedules"): a ZIP holding main.db, a database with
// the presentation schema, and a media/ folder. Every schedule item is a
// presentation there, ordered by group_level and order_index. Not yet checked
// against a schedule saved by EasyWorship.
//
// Each item comes in as the slides EasyWorship stored for it (its exact text),
// as a presentation; pictures and videos come in as media items.

// presentation_type values (docs/formats.md)
const Type = { Video: 1, Image: 2, Song: 6, Scripture: 7, Presentation: 8 } as const;

export interface EwSchedule {
  items: NewScheduleItem[];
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
    if (!rows(db, "select name from sqlite_master where type = 'table' and name = 'presentation'").length)
      throw new Error("not an EasyWorship schedule (main.db has no presentations)");

    const textTypes = [Type.Song, Type.Scripture, Type.Presentation];
    const presentations = readEwPresentations(db, textTypes);
    const byId = new Map(presentations.map((p) => [p.id, p]));
    const items: NewScheduleItem[] = [];
    for (const r of rows(db, "select rowid, presentation_uid, presentation_type, title from presentation where presentation_type in (1, 2, 6, 7, 8) order by group_level, order_index, rowid")) {
      const id = str(r.presentation_uid) || `ew-presentation-${r.rowid}`;
      const type = num(r.presentation_type);
      if (type === Type.Video || type === Type.Image) {
        const table = type === Type.Video ? "resource_video" : "resource_image";
        const file = rows(db, `select m.original_filename from slide s join element e on e.slide_id = s.rowid join ${table} m on m.resource_id = e.foreground_resource_id where s.presentation_id = ? limit 1`, [num(r.rowid)])[0];
        if (file) items.push({ type: "media", path: mediaPath(str(file.original_filename)), title: str(r.title).trim() });
      } else if (byId.has(id)) items.push({ type: "presentation", presentationId: id, title: str(r.title).trim() || byId.get(id)!.title });
    }

    // packed media: media/<file> → the library's Images/ or Videos/ folder
    const media = Object.entries(files).flatMap(([name, bytes]) => {
      const m = /(?:^|\/)media\/(.+)$/.exec(name);
      if (!m || !bytes.length || m[1]!.endsWith("/")) return [];
      const folder = /\.(mp4|mov|m4v|webm|avi|wmv)$/i.test(m[1]!) ? "Videos" : "Images";
      return [{ path: `${folder}/${m[1]!.split("/").pop()}`, bytes }];
    });
    return { items, presentations, media };
  } finally {
    db.close();
  }
}
