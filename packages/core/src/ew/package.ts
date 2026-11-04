import { unzipSync } from "fflate";
import type { SqlJsStatic } from "sql.js";
import type { Presentation, Song, Theme } from "../model.ts";
import { readEwPresentations } from "./presentations.ts";
import { readEwSongs } from "./songs.ts";
import { readEwThemes } from "./themes.ts";

// EasyWorship keeps the same files in two layouts (docs/formats.md):
//   a package (.ewpck, a stored ZIP):  Data/Songs.db …            Resources/Images/…
//   a profile folder (Default/):        v6.1/Databases/Data/Songs.db …  Resources/Images/…

export interface MediaFile {
  /** `Images/Sky.jpg`: the path themes and media items refer to. */
  path: string;
  bytes: Uint8Array;
}

export interface EwImport {
  songs: Song[];
  themes: Theme[];
  presentations: Presentation[];
  media: MediaFile[];
}

/** Reads songs, themes and media from EasyWorship files keyed by their path in a package or profile. */
export function readEwFiles(files: Record<string, Uint8Array>, SQL: SqlJsStatic): EwImport {
  const paths = Object.keys(files).map((p) => p.replace(/\\/g, "/"));
  const find = (name: string) => {
    const path = paths.find((p) => p === `Data/${name}` || p.endsWith(`/Data/${name}`));
    return path ? new SQL.Database(files[path]) : null;
  };

  const songsDb = find("Songs.db"),
    wordsDb = find("SongWords.db"),
    layoutsDb = find("PresentationLayouts.db");
  const result: EwImport = {
    songs: songsDb && wordsDb ? readEwSongs(songsDb, wordsDb) : [],
    themes: layoutsDb ? readEwThemes(layoutsDb) : [],
    presentations: layoutsDb ? readEwPresentations(layoutsDb) : [],
    media: Object.entries(files).flatMap(([name, bytes]) => {
      const m = /(?:^|\/)Resources\/(.+)$/.exec(name.replace(/\\/g, "/"));
      return m && bytes.length > 0 && !m[1]!.endsWith("/") ? [{ path: m[1]!, bytes }] : [];
    }),
  };
  for (const d of [songsDb, wordsDb, layoutsDb]) d?.close();
  return result;
}

export function readEwPackage(zip: Uint8Array, SQL: SqlJsStatic): EwImport {
  return readEwFiles(unzipSync(zip), SQL);
}
