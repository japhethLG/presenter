import type { SongSection } from "./model.ts";
import { lyricsSections } from "./ew/songs.ts";

// The song editor's plain-text lyrics, the way EasyWorship's editor shows
// them: a label line ("Verse 1"), the slide's lines, a blank line between
// slides. A slide that continues the section before it has no label line.

export function sectionsToText(sections: SongSection[]): string {
  let previous: string | undefined;
  return sections
    .map((s) => {
      const label = s.label && s.label !== previous ? [s.label] : [];
      previous = s.label;
      return [...label, ...s.lines].join("\n");
    })
    .join("\n\n");
}

export function textToSections(text: string): SongSection[] {
  return lyricsSections(text.replace(/\r\n?/g, "\n").split("\n"));
}
