import type { BibleBook, Fill, SlideContent, Song, Theme, ThemeKind, Verse } from "./model.ts";
import { formatRef } from "./scripture.ts";

/** One slide per lyric section; the copyright line shows on the first slide only. */
export function songSlides(song: Song): SlideContent[] {
  const credit = [song.author, song.copyright, song.ccli && `CCLI #${song.ccli}`].filter(Boolean).join(" · ");
  return song.sections.map((s, i) => ({ label: s.label, lines: s.lines, caption: i === 0 ? credit : "" }));
}

/** One slide per verse, numbered, with the reference and translation as the caption. */
export function scriptureSlides(verses: Verse[], books: BibleBook[], translation: string): SlideContent[] {
  return verses.map((v) => {
    const ref = formatRef(v, books);
    return { label: ref, lines: [`${v.verse} ${v.text}`], caption: `${ref} (${translation})` };
  });
}

export function mediaSlide(path: string): SlideContent {
  const name = path.split("/").pop() ?? path;
  const media: Fill = /\.(mp4|mov|m4v|webm)$/i.test(path) ? { kind: "video", file: path, loop: true } : { kind: "image", file: path };
  return { label: name, lines: [], caption: "", media };
}

/** Used until themes are imported: white text on black. */
export function defaultTheme(kind: ThemeKind): Theme {
  const box = (y: number, height: number) => ({
    rect: { x: 0, y, width: 1, height },
    margins: { left: 0.04, right: 0.04, top: 0.05, bottom: 0.05 },
    align: "center" as const,
    fontSize: null,
    autoFit: true,
    shadow: true,
    outline: false,
  });
  return {
    id: `default-${kind}`,
    kind,
    title: "Default",
    background: { kind: "color", color: "#000000" },
    text: box(0, kind === "song" ? 0.92 : 1),
    caption: kind === "song" ? box(0.92, 0.08) : null,
  };
}
