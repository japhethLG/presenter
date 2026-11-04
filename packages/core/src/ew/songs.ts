import type { Database } from "sql.js";
import type { Song, SongSection } from "../model.ts";
import { rtfParagraphs } from "./rtf.ts";
import { rows, str } from "./sql.ts";

// Label lines EasyWorship puts at the top of a slide ("Verse 1", "Chorus 2", "Pre-Chorus").
const LABEL =
  /^(verse|chorus|pre-?chorus|bridge|tag|intro|outro|ending|interlude|refrain|vamp|misc|coda)( ?\d+)?$/i;

export function isSectionLabel(line: string): boolean {
  return LABEL.test(line.trim());
}

/**
 * Splits lyrics into slides: a blank paragraph ends a slide; a label line starts
 * its own. A slide without a label continues the section before it (a long
 * chorus split over two slides) and gets that section's label.
 */
export function lyricsSections(paragraphs: string[]): SongSection[] {
  const sections: SongSection[] = [];
  let current: SongSection | null = null;
  let label = "";
  for (const raw of paragraphs) {
    const line = raw.trim();
    if (!line) {
      current = null;
      continue;
    }
    if (isSectionLabel(line)) {
      label = line;
      current = { label, lines: [] };
      sections.push(current);
    } else {
      if (!current) {
        current = { label, lines: [] };
        sections.push(current);
      }
      current.lines.push(line);
    }
  }
  return sections.filter((s) => s.lines.length > 0);
}

/** Reads every song from an EasyWorship profile's Songs.db and SongWords.db. */
export function readEwSongs(songsDb: Database, wordsDb: Database): Song[] {
  const words = new Map<number, string>();
  for (const w of rows(wordsDb, "select song_id, words from word"))
    words.set(Number(w.song_id), str(w.words));

  return rows(
    songsDb,
    "select rowid, song_uid, title, author, copyright, administrator, reference_number, tags from song",
  )
    .map((s) => ({
      id: str(s.song_uid) || `ew-song-${s.rowid}`,
      title: str(s.title),
      author: str(s.author),
      copyright: str(s.copyright),
      administrator: str(s.administrator),
      ccli: str(s.reference_number),
      tags: str(s.tags),
      sections: lyricsSections(rtfParagraphs(words.get(Number(s.rowid)) ?? "")),
    }))
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
}
