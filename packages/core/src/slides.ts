import type {
  BibleBook,
  Fill,
  Presentation,
  SlideContent,
  Song,
  Theme,
  ThemeKind,
  Verse,
} from "./model.ts";
import { DEFAULT_MARGINS } from "./ew/themes.ts";
import { formatRef } from "./scripture.ts";

/**
 * One slide per lyric section. Every slide carries the credit as EasyWorship
 * renders it: "Title - Author", then the copyright on a second line
 * (tools/e2e/render.mjs compares with its renders). Where the CCLI number goes
 * is not yet seen in a render; it follows the copyright for now.
 */
export function songSlides(song: Song): SlideContent[] {
  const credit = [
    [song.title, song.author].filter(Boolean).join(" - "),
    [song.copyright, song.ccli && `CCLI #${song.ccli}`].filter(Boolean).join(" · "),
  ]
    .filter(Boolean)
    .join("\n");
  return song.sections.map((s) => ({ label: s.label, lines: s.lines, caption: credit }));
}

/** One slide per verse, numbered, with the reference and translation as the caption. */
export function scriptureSlides(
  verses: Verse[],
  books: BibleBook[],
  translation: string,
): SlideContent[] {
  return verses.map((v) => {
    const ref = formatRef(v, books);
    return { label: ref, lines: [`${v.verse} ${v.text}`], caption: `${ref} (${translation})` };
  });
}

export function presentationSlides(p: Presentation): SlideContent[] {
  return p.slides.map((s) => ({
    label: s.label,
    lines: [],
    caption: "",
    custom: {
      background: s.background,
      texts: s.texts,
      images: s.images,
      ...(s.page ? { page: s.page } : {}),
      ...(s.drawn ? { drawn: s.drawn } : {}),
    },
    ...(s.transition ? { transition: s.transition } : {}),
    ...(s.advanceMs ? { advanceMs: s.advanceMs } : {}),
  }));
}

/** A video or page from another site: played on the output by its site's player. */
export const embedSlide = (url: string, title: string, thumbnail?: string): SlideContent => ({
  label: title,
  lines: [],
  caption: "",
  embed: { url, ...(thumbnail ? { thumbnail } : {}) },
});

export function mediaSlide(path: string): SlideContent {
  const name = path.split("/").pop() ?? path;
  const media: Fill = /\.(mp4|mov|m4v|webm)$/i.test(path)
    ? { kind: "video", file: path, loop: true }
    : { kind: "image", file: path };
  return { label: name, lines: [], caption: "", media };
}

/** Used until themes are imported: white text on black. */
export function defaultTheme(kind: ThemeKind): Theme {
  const box = (y: number, height: number, align: "center" | "left") => {
    const m = DEFAULT_MARGINS[align === "left" ? "caption" : "main"];
    return {
      rect: { x: 0, y, width: 1, height },
      margins: { left: m.Left, right: m.Right, top: m.Top, bottom: m.Bottom },
      align,
      fontSize: null,
      autoFit: true,
      shadow: true,
      outline: true,
    };
  };
  return {
    id: `default-${kind}`,
    kind,
    title: "Default",
    background: { kind: "color", color: "#000000" },
    text: box(0, kind === "song" ? 0.92 : 1, "center"),
    caption: kind === "song" ? box(0.92, 0.08, "left") : null,
  };
}
