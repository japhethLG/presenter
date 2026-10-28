import { defaultTheme } from "./slides.ts";
import { isSectionLabel } from "./ew/songs.ts";
import type { Presentation, PresentationSlide, SongSection, TextBox } from "./model.ts";
import { textToSections } from "./songText.ts";

// Word and PDF documents: songs from a lyric sheet, read here because a
// lyric sheet is laid out on purpose; and slides made by AI, which chooses
// the document's own sentences by number (documentBlocks, slidesFromPlan).
// The browser reads the file (apps/web/src/documents.ts) into paragraphs.

/**
 * A paragraph of a document: a heading, a line all in bold (how lyric sheets
 * set titles), text, or a paragraph in a table. Line breaks inside it are "\n".
 */
export interface DocParagraph {
  text: string;
  kind: "heading" | "bold" | "text" | "table";
}

export interface DocSong {
  title: string;
  sections: SongSection[];
}

/** A label line as lyric sheets write it: "Chorus:", "CHORUS", "Koro", "Refrain 2". */
function label(line: string): string | null {
  const t = line.trim().replace(/[:.]$/, "").replace(/^(koro|coro)\b/i, "Chorus");
  return isSectionLabel(t) ? t[0]!.toUpperCase() + t.slice(1).toLowerCase() : null;
}

/** A lyric sheet's lines, with labels made plain and numbered verses ("1. Amazing grace") given a label. */
function lyricLines(text: string): string[] {
  return text.split("\n").flatMap((line) => {
    const l = label(line);
    if (l) return [l];
    const numbered = /^\s*(\d{1,2})[.)]\s+(.*)$/.exec(line);
    return numbered ? [`Verse ${numbered[1]}`, numbered[2]!] : [line.trim()];
  });
}

/**
 * Songs from a lyric sheet: a heading or a line all in bold starts a song and
 * is its title (unless it is a label such as "Chorus"); the lines after it are
 * its words. A paragraph with line breaks in it is one slide; paragraphs of
 * single lines make slides at blank lines, as in the song editor. With no
 * titles, the whole document is one song called `fallbackTitle`.
 */
export function songsFromDocument(paragraphs: DocParagraph[], fallbackTitle: string): DocSong[] {
  const songs: { title: string; paragraphs: string[] }[] = [];
  for (const p of paragraphs) {
    const text = p.text.trim();
    if ((p.kind === "heading" || p.kind === "bold") && text && !text.includes("\n") && !label(text)) {
      songs.push({ title: text, paragraphs: [] });
      continue;
    }
    if (!songs.length) songs.push({ title: fallbackTitle, paragraphs: [] });
    songs.at(-1)!.paragraphs.push(p.text);
  }
  return songs
    .map(({ title, paragraphs: ps }) => {
      // stanzas as paragraphs (line breaks inside): each ends a slide
      const stanzas = ps.some((p) => p.includes("\n"));
      const lines = ps.flatMap((p) => (stanzas ? [...lyricLines(p), ""] : p.trim() ? lyricLines(p) : [""]));
      return { title, sections: textToSections(lines.join("\n")) };
    })
    .filter((s) => s.sections.length > 0);
}

/**
 * A numbered piece of a document, for the AI: a heading, a bold line, or one
 * sentence of a paragraph. `line` says which line of the document it is on,
 * so the sentences of one line join again on a slide.
 */
export interface DocBlock {
  id: number;
  line: number;
  text: string;
  kind: "heading" | "bold" | "text";
}

/**
 * A document in numbered blocks: each heading and bold line whole, every
 * other line split into its sentences. The AI answers with these numbers,
 * never with words, so slides keep the document's own wording. Tables aren't
 * blocks: the AI leaves them to the document's pages.
 */
export function documentBlocks(paragraphs: DocParagraph[]): DocBlock[] {
  const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
  const out: DocBlock[] = [];
  let line = 0;
  for (const p of paragraphs) {
    if (p.kind === "table") continue;
    for (const raw of p.text.split("\n")) {
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text) continue;
      const parts = p.kind === "text" ? [...sentences.segment(text)].map((s) => s.segment.trim()).filter(Boolean) : [text];
      for (const t of parts) out.push({ id: out.length + 1, line, text: t, kind: p.kind });
      line++;
    }
  }
  return out;
}

/** What the AI chose (apps/server/server.js, `/api/ai/slides`): blocks by number, never words. */
export interface DocumentPlan {
  title: string;
  kind: "sermon" | "other";
  slides: { kind: "title" | "point" | "text"; heading: number | null; from: number; to: number }[];
  passages: { ref: string; at: number; how: "cited" | "named" | "quoted" }[];
  songs: { id: string; when: string; reason: string }[];
}

/** About what a slide holds before the app goes on to another with the same heading: three or four sentences. */
const SLIDE_CHARS = 300;

/** The blocks' words as lines: sentences of one line of the document together again. */
function linesOf(blocks: DocBlock[]): string[] {
  const out: string[] = [];
  let last = -1;
  for (const b of blocks) {
    if (b.line === last) out[out.length - 1] += ` ${b.text}`;
    else out.push(b.text);
    last = b.line;
  }
  return out;
}

/** Blocks in runs of about SLIDE_CHARS, at least one block each. */
function runs(blocks: DocBlock[]): DocBlock[][] {
  const out: DocBlock[][] = [];
  let size = Infinity;
  for (const b of blocks) {
    if (size + b.text.length > SLIDE_CHARS) (out.push([]), (size = 0));
    out.at(-1)!.push(b);
    size += b.text.length + 1;
  }
  return out;
}

// The plain look AI slides start with: white on black, the heading above.
const PLAIN = defaultTheme("song").text!;
const box = (y: number, height: number, fontSize: number, bold: boolean): TextBox => ({ ...PLAIN, rect: { x: 0.06, y, width: 0.88, height }, fontSize, bold });
const LAYOUT = {
  title: { heading: box(0.24, 0.32, 128, true), body: box(0.58, 0.24, 72, false) },
  point: { heading: box(0.07, 0.24, 104, true), body: box(0.34, 0.58, 84, false) },
  text: { heading: box(0.07, 0.24, 104, true), body: box(0.1, 0.8, 88, false) },
};

/**
 * The AI's plan as a presentation, in the document's own words: each slide's
 * heading and text are the blocks it chose. A long run of text goes on as many
 * slides as it needs, with the heading on each.
 */
export function slidesFromPlan(plan: Pick<DocumentPlan, "slides">, blocks: DocBlock[], id: string, title: string): Presentation {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const slides: PresentationSlide[] = [];
  for (const s of plan.slides) {
    const heading = s.heading === null ? undefined : byId.get(s.heading)?.text;
    const body = blocks.filter((b) => b.id >= s.from && b.id <= s.to && b.id !== s.heading);
    const kind = s.kind === "text" && heading ? "point" : s.kind;
    const layout = LAYOUT[kind];
    for (const run of body.length ? runs(body) : heading ? [[]] : []) {
      const lines = linesOf(run);
      const texts: PresentationSlide["texts"] = [
        ...(heading ? [{ box: lines.length || kind === "title" ? layout.heading : box(0.08, 0.84, 120, true), lines: [heading], role: "heading" as const }] : []),
        ...(lines.length ? [{ box: heading ? layout.body : LAYOUT.text.body, lines, role: "body" as const }] : []),
      ];
      slides.push({ label: (heading ?? lines[0] ?? "").slice(0, 40), background: { kind: "color", color: "#000000" }, texts, images: [], kind });
    }
  }
  return { id, title, slides, looping: false };
}
