import { BOOK_NAMES } from "./openBible.ts";
import { findBook, parsePassage } from "./scripture.ts";
import { defaultTheme } from "./slides.ts";
import { isSectionLabel } from "./ew/songs.ts";
import type { BibleBook, Presentation, SongSection, TextBox } from "./model.ts";
import { textToSections } from "./songText.ts";

// Word and PDF documents as songs, slides or Bible passages. The browser reads
// the file (apps/web/src/documents.ts) into paragraphs; this decides what they
// are.

/** A paragraph of a document: a heading, a line all in bold (how lyric sheets set titles), or text. Line breaks inside it are "\n". */
export interface DocParagraph {
  text: string;
  kind: "heading" | "bold" | "text";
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
    if (p.kind !== "text" && text && !text.includes("\n") && !label(text)) {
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

/** Sermon notes as a presentation: a slide for each heading and each paragraph, the headings in bold. */
export function slidesFromDocument(paragraphs: DocParagraph[], id: string, title: string): Presentation {
  const body = defaultTheme("song").text!;
  const box = (heading: boolean): TextBox => ({ ...body, rect: { x: 0.04, y: 0.06, width: 0.92, height: 0.88 }, bold: heading, ...(heading ? {} : { fontSize: 96 }) });
  const slides = paragraphs
    .filter((p) => p.text.trim())
    .map((p, i) => ({
      label: p.kind === "text" ? `Slide ${i + 1}` : p.text.trim().slice(0, 40),
      background: { kind: "color" as const, color: "#000000" },
      texts: [{ box: box(p.kind !== "text"), lines: p.text.trim().split("\n") }],
      images: [],
    }));
  return { id, title, slides, looping: false };
}

/** An outline as slides (a planned sermon's points): each a heading in bold above its lines. */
export function slidesFromOutline(outline: { heading: string; lines: string[] }[], id: string, title: string): Presentation {
  const body = defaultTheme("song").text!;
  const heading: TextBox = { ...body, rect: { x: 0.04, y: 0.08, width: 0.92, height: 0.26 }, bold: true, fontSize: 110 };
  const lines: TextBox = { ...body, rect: { x: 0.04, y: 0.36, width: 0.92, height: 0.56 }, bold: false, fontSize: 88 };
  const slides = outline
    .filter((s) => s.heading.trim() || s.lines.some((l) => l.trim()))
    .map((s) => ({
      label: s.heading.trim().slice(0, 40) || "Slide",
      background: { kind: "color" as const, color: "#000000" },
      // a slide with no lines has its heading in the middle
      texts: s.lines.length ? [{ box: heading, lines: [s.heading.trim()] }, { box: lines, lines: s.lines }] : [{ box: { ...heading, rect: { x: 0.04, y: 0.06, width: 0.92, height: 0.88 } }, lines: [s.heading.trim()] }],
      images: [],
    }));
  return { id, title, slides, looping: false };
}

/** A word of a book's name: letters, with an apostrophe, dot or hyphen ("Taga-Roma"). */
const NAME_WORDS = /^[\p{L}][\p{L}'’.-]*$/u;

/**
 * The Bible references in a text, in order, without repeats, as the Bible
 * names them ("John 3:16-18"). A chapter alone ("Psalm 23") needs the book's
 * name or abbreviation; with a verse ("Jn 3:16") shorter forms count too.
 */
export function findReferences(text: string, books: BibleBook[]): string[] {
  const out: string[] = [];
  // each number (a chapter, or chapter:verse, or chapter:verse-verse) after a space, and the words just before it
  const re = /(?<=[ \t])(\d{1,3})(?:[ \t]*[:.][ \t]*(\d{1,3})(?:[ \t]*[-–—][ \t]*(\d{1,3}))?)?(?![\d:])/gu;
  for (const m of text.matchAll(re)) {
    // brackets and quotes around a word are not part of it: "(Ephesians 2:8)", "“John 3:16”"
    const words = text.slice(Math.max(0, m.index! - 48), m.index!).trimEnd().split(/\s+/).slice(-4).map((w) => w.replace(/^[(\[{“"‘']+/, ""));
    const verse = m[2];
    // the name is the last few words: "turn with me to 1 John 3:16"
    for (let n = words.length; n >= 1; n--) {
      const parts = words.slice(-n);
      const name = parts.join(" ").replace(/[.,;]$/, "");
      if (!parts.every((w, i) => NAME_WORDS.test(w.replace(/[.,;]$/, "")) || (i === 0 && /^[1-3]$/.test(w)))) continue;
      // looser forms ("Jn", "1 Jn") only for one word, or a numbered book, followed by a verse
      const loose = verse && (n === 1 || (n === 2 && /^[1-3]$/.test(parts[0]!)));
      const book = loose ? findBook(name, books) : strictBook(name, books);
      if (!book) continue;
      const ref = `${book.name} ${m[1]}${verse ? `:${verse}` : ""}${verse && m[3] ? `-${m[3]}` : ""}`;
      if (parsePassage(ref, books)) {
        if (!out.includes(ref)) out.push(ref);
        break;
      }
    }
  }
  return out;
}

const squash = (s: string) => s.toLowerCase().replace(/[\s.]/g, "");

/** A book by its name, abbreviation, or a start of its name of three letters or more: no looser guesses. */
function strictBook(name: string, books: BibleBook[]): BibleBook | undefined {
  const q = squash(name);
  if (q.replace(/^\d/, "").length < 2) return undefined;
  const english = BOOK_NAMES.en!;
  for (const b of books) {
    const names = [b.name, b.name.replace(/^(\d\s*)?(mga\s+(taga-)?|ang\s+)/i, "$1"), english[b.number - 1]?.[0] ?? ""].map(squash);
    const abbrevs = [b.abbrev, english[b.number - 1]?.[1] ?? ""].map(squash);
    if (abbrevs.includes(q) || names.includes(q) || (q.replace(/^\d/, "").length >= 3 && names.some((x) => x.startsWith(q)))) return b;
  }
  return undefined;
}
