import { isSectionLabel } from "./ew/songs.ts";
import type { Presentation, PresentationSlide, SlideKind, SongSection, Theme } from "./model.ts";
import { BUILT_IN_TEMPLATES, templateSlide } from "./templates.ts";
import { textToSections } from "./songText.ts";

// Word and PDF documents: songs from a lyric sheet, read here because a
// lyric sheet is laid out on purpose; and slides made by AI, which chooses
// the document's own sentences by number (documentBlocks, slidesFromPlan).
// The browser reads the file (apps/web/src/shared/data/documents.ts) into paragraphs.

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
  const t = line
    .trim()
    .replace(/[:.]$/, "")
    .replace(/^(koro|coro)\b/i, "Chorus");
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
    if (
      (p.kind === "heading" || p.kind === "bold") &&
      text &&
      !text.includes("\n") &&
      !label(text)
    ) {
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
      const lines = ps.flatMap((p) =>
        stanzas ? [...lyricLines(p), ""] : p.trim() ? lyricLines(p) : [""],
      );
      return { title, sections: textToSections(lines.join("\n")) };
    })
    .filter((s) => s.sections.length > 0);
}

/**
 * A numbered piece of a document, for the AI: a heading, or one sentence of a
 * line. `line` says which line of the document it is on, so the sentences of
 * one line join again on a slide; each item of a list written in one
 * paragraph ("(1) … (2) …") is a line of its own.
 */
export interface DocBlock {
  id: number;
  line: number;
  text: string;
  kind: "heading" | "bold" | "text";
}

/**
 * Where the items of a list written inline begin: "(1) … (2) …" or
 * "(a) … (b) …", markers counting up from 1 or a. A marker outside such a run
 * isn't one: "(14)", "(v.7)", "(Proverbs 18:13)" stay where they are.
 */
export function itemStarts(text: string): number[] {
  const marks = [...text.matchAll(/(?<=^|[\s\].:;,"”’])\((\d{1,2}|[a-z])\)(?=\s)/g)];
  const starts: number[] = [];
  for (const numbers of [true, false]) {
    let run: number[] = [];
    let next = 1;
    const end = () => {
      if (run.length >= 2) starts.push(...run);
      run = [];
      next = 1;
    };
    for (const m of marks) {
      if (/\d/.test(m[1]!) !== numbers) continue;
      const n = numbers ? Number(m[1]) : m[1]!.charCodeAt(0) - 96;
      if (n === 1 && next !== 1) end();
      if (n === next) {
        run.push(m.index!);
        next++;
      }
    }
    end();
  }
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** An outline's label alone ("I.", "A.", "(1)"), which a sentence splitter cuts from the words it labels. */
const LABEL = /^(\(?([IVXLC]+|[A-Za-z]|\d{1,2})[.)])$/;

/**
 * A document in numbered blocks: each heading whole, every other line split
 * into its items and their sentences. The AI answers with these numbers,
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
      const starts = p.kind === "heading" ? [] : itemStarts(text);
      const cuts = [0, ...starts.filter((i) => i > 0), text.length];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const item = text.slice(cuts[i], cuts[i + 1]).trim();
        if (!item) continue;
        const parts: string[] = [];
        for (const s of p.kind === "heading"
          ? [item]
          : [...sentences.segment(item)].map((x) => x.segment.trim()).filter(Boolean)) {
          // "I." or "A." cut from its words joins them again, and so does what can't start a sentence:
          // a number or a small letter ("(v." then "5): He begins…")
          if (parts.length && (LABEL.test(parts.at(-1)!) || /^[\d\p{Ll}]/u.test(s)))
            parts[parts.length - 1] += ` ${s}`;
          else parts.push(s);
        }
        for (const t of parts) out.push({ id: out.length + 1, line, text: t, kind: p.kind });
        line++;
      }
    }
  }
  return out;
}

export const SLIDE_KINDS: SlideKind[] = ["title", "section", "point", "text", "quote", "closing"];
/** Why a part of the document is on no slide: a cue to the speaker ("Transition:", "The second guideline is"), a note to them ("[Comment on each point.]"), or the same words again. */
export type LeftOutWhy = "cue" | "note" | "repeat";

/**
 * What the AI chose (apps/server/src/ai/slides.ts, `/api/ai/slides`): the document's
 * outline as slides, by block numbers, never words.
 */
export interface DocumentPlan {
  title: string;
  kind: "sermon" | "other";
  /** "document": the outline is the document's own; "proposed": it had none, and the AI grouped its sentences under points. */
  structure: "document" | "proposed";
  /** To the operator, not on a slide: how the outline was made, or what was proposed and why. */
  note: string;
  slides: {
    kind: SlideKind;
    heading: number | null;
    /** The heading of the section a point is under ("I. …"), shown above it. */
    section: number | null;
    from: number;
    to: number;
  }[];
  /** What is on no slide, and why. */
  left: { from: number; to: number; why: LeftOutWhy }[];
  /** Blocks on no slide and not left out: the server's check, for the operator to see. */
  unplaced: number[];
  passages: { ref: string; at: number; how: "cited" | "named" | "quoted" }[];
  songs: { id: string; when: string; reason: string }[];
}

/** About what a slide holds before the app goes on to another with the same heading: three or four sentences. */
const SLIDE_CHARS = 300;

/** Blocks by the line they are on: each line of the document, or item of a list, together. */
function byLine(blocks: DocBlock[]): DocBlock[][] {
  const out: DocBlock[][] = [];
  for (const b of blocks) {
    if (out.at(-1)?.[0]?.line === b.line) out.at(-1)!.push(b);
    else out.push([b]);
  }
  return out;
}

/**
 * A slide's text in screens of about SLIDE_CHARS: whole items and lines
 * where they fit (a list goes on between its items), sentence by sentence
 * where one alone is longer. Each screen is its lines.
 */
function screens(blocks: DocBlock[]): string[][] {
  const out: string[][] = [];
  let size = Infinity;
  const add = (text: string, sameLine: boolean) => {
    if (size + text.length > SLIDE_CHARS && size > 0) {
      out.push([]);
      size = 0;
      sameLine = false;
    }
    const lines = out.at(-1)!;
    if (sameLine) lines[lines.length - 1] += ` ${text}`;
    else lines.push(text);
    size += text.length + 1;
  };
  for (const line of byLine(blocks)) {
    const whole = line.map((b) => b.text).join(" ");
    if (whole.length <= SLIDE_CHARS) add(whole, false);
    else
      line.forEach((b, i) => {
        add(b.text, i > 0);
      });
  }
  return out;
}

/**
 * The AI's plan as a presentation, in the document's own words: each slide's
 * heading and text are the blocks it chose, a point's section above it, less
 * what it left out (a note inside a point). A long text goes on as many
 * screens as it needs, with the heading on each.
 */
export function slidesFromPlan(
  plan: Pick<DocumentPlan, "slides"> & { left?: DocumentPlan["left"] },
  blocks: DocBlock[],
  id: string,
  title: string,
  template: Theme = BUILT_IN_TEMPLATES[0]!,
): Presentation {
  const out = new Set(
    (plan.left ?? []).flatMap((l) =>
      blocks.filter((b) => b.id >= l.from && b.id <= l.to).map((b) => b.id),
    ),
  );
  const byId = new Map(blocks.filter((b) => !out.has(b.id)).map((b) => [b.id, b]));
  const slides: PresentationSlide[] = [];
  for (const s of plan.slides) {
    const heading = s.heading === null ? undefined : byId.get(s.heading)?.text;
    const section =
      s.section === null || s.section === s.heading ? undefined : byId.get(s.section)?.text;
    const body = blocks.filter(
      (b) => b.id >= s.from && b.id <= s.to && b.id !== s.heading && !out.has(b.id),
    );
    for (const lines of body.length ? screens(body) : heading ? [[]] : [])
      slides.push(templateSlide(template, s.kind, heading ? [heading] : [], lines, section));
  }
  return { id, title, slides, looping: false, templateId: template.id };
}
