import { unzipSync } from "fflate";
import type { SqlJsStatic } from "sql.js";
import type { Song, Theme } from "../model.ts";
import { readEwSongs } from "./songs.ts";
import { readEwThemes } from "./themes.ts";

// An .ewpck package is a stored ZIP: Data/*.db plus Resources/<Kind>/<file>
// (docs/formats.md, "Packages").

export interface MediaFile {
  /** `Images/Sky.jpg`: the path themes and media items refer to. */
  path: string;
  bytes: Uint8Array;
}

export interface EwImport {
  songs: Song[];
  themes: Theme[];
  media: MediaFile[];
}

export function readEwPackage(zip: Uint8Array, SQL: SqlJsStatic): EwImport {
  const files = unzipSync(zip);
  const db = (name: string) => (files[`Data/${name}`] ? new SQL.Database(files[`Data/${name}`]) : null);

  const songsDb = db("Songs.db"), wordsDb = db("SongWords.db"), layoutsDb = db("PresentationLayouts.db");
  const result: EwImport = {
    songs: songsDb && wordsDb ? readEwSongs(songsDb, wordsDb) : [],
    themes: layoutsDb ? readEwThemes(layoutsDb) : [],
    media: Object.entries(files)
      .filter(([name, bytes]) => name.startsWith("Resources/") && bytes.length > 0)
      .map(([name, bytes]) => ({ path: name.slice("Resources/".length), bytes })),
  };
  for (const d of [songsDb, wordsDb, layoutsDb]) d?.close();
  return result;
}
