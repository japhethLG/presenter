// Listening for verses (docs/roadmap.md, 9): what speech recognition hears,
// piece by piece, turned into suggestions. A reference cut in two between
// pieces is still heard (each piece is read with the one before it); a verse
// quoted, or named, sets the passage being read, which "verse eighteen" alone
// is of, for twenty minutes (a chapter named, its verse said a while later:
// autopilot never shows a chapter, so it isn't on the screen meanwhile); the
// passage the operator shows is, for as long as it's shown. The latest of the
// two counts, but a quote heard doesn't take the place of the passage shown
// (a reference said does). The same suggestion doesn't come again for half a
// minute (a piece read again, a second model), nor for two minutes while it's
// the last verse suggested: once another came since, it may be on the screen
// no longer ("verse twelve… let's begin with verse eleven", then verse twelve
// quoted, 1 Peter 2, "Honest Conversation").
import type { BibleBook } from "./model.ts";
import type { VerseIndex } from "./quoted.ts";
import type { Passage } from "./scripture.ts";
import { findSpoken, type HeardContext } from "./spoken.ts";

export interface Suggestion {
  passage: Passage;
  /** "reference", "chapter" and "verse" as findSpoken; "quote": its words were heard. */
  kind: "reference" | "chapter" | "verse" | "quote";
  /** Seconds since listening began, when the piece it was heard in began. */
  at: number;
  /** The words it was heard in. */
  words: string;
}

export class Hearing {
  private previous = "";
  private previousAt = 0;
  private context?: HeardContext;
  private contextAt = 0;
  /** The passage the operator shows (reading): what "verse four" is of while nothing else has been said since. */
  private shown?: HeardContext;
  private readonly said = new Map<string, number>();
  /** The last verse suggested (not a chapter). */
  private lastVerse?: string;

  private readonly books: BibleBook[];
  private readonly index?: VerseIndex;
  /** Seconds: a passage heard is forgotten; the same suggestion held back while it's the last one; and whatever came since. */
  private readonly options: { forget: number; repeat: number; again: number };

  constructor(
    books: BibleBook[],
    index?: VerseIndex,
    options = { forget: 1200, repeat: 120, again: 30 },
  ) {
    this.books = books;
    this.index = index;
    this.options = options;
  }

  /** The passage being read, as the operator shows it (a verse of it may be said alone next). */
  reading(context: HeardContext | undefined, at: number): void {
    // the same passage told again (the operator's Bibles reloaded): nothing changed
    if (context?.book === this.shown?.book && context?.chapter === this.shown?.chapter) return;
    // nothing shown now (a song, the screen cleared): a passage named since the last one shown stays
    if (context || this.context === this.shown) {
      this.context = context;
      this.contextAt = at;
    }
    this.shown = context;
  }

  /**
   * A piece's text, heard `at` seconds in: what it suggests, in the order said.
   * Not `final`, it is what was heard of the piece so far (read early, as it
   * goes on): what it suggests isn't suggested again once the piece ends.
   */
  add(text: string, at: number, final = true): Suggestion[] {
    if (!text.trim()) {
      if (final) this.previous = "";
      return [];
    }
    // a passage heard is forgotten after a while; the one shown is what's left
    if (this.context && this.context !== this.shown && at - this.contextAt > this.options.forget)
      this.context = this.shown;
    // the piece before, if it was just before (not after a long silence)
    const previous = at - this.previousAt <= 30 ? this.previous : "";
    const both = previous ? `${previous} ${text}` : text;
    const fresh = previous ? previous.length + 1 : 0;
    if (final) {
      this.previous = text;
      this.previousAt = at;
    }

    const out: { start: number; s: Suggestion }[] = [];
    const quoted = this.index?.find(both) ?? [];
    const anchors = quoted.map((q) => ({
      at: q.end,
      context: { book: q.ref.book, chapter: q.ref.chapter },
    }));
    for (const q of quoted)
      if (q.end > fresh)
        out.push({
          start: q.start,
          s: {
            passage: {
              book: q.ref.book,
              from: { chapter: q.ref.chapter, verse: q.ref.verse },
              to: { chapter: q.ref.chapter, verse: q.to ?? q.ref.verse },
            },
            kind: "quote",
            at,
            words: both.slice(q.start, q.end),
          },
        });
    const spoken = findSpoken(both, this.books, this.context, anchors);
    for (const h of spoken.heard)
      if (h.end > fresh)
        out.push({
          start: h.start,
          s: { passage: h.passage, kind: h.kind, at, words: both.slice(h.start, h.end) },
        });
    // what's shown stays the passage being read until a reference is said: a quote alone (perhaps words that only
    // sound like a verse, minutes into the sermon) doesn't take its place
    const said = spoken.heard.some((h) => h.end > fresh);
    const moves =
      spoken.context &&
      (spoken.context.book !== this.context?.book ||
        spoken.context.chapter !== this.context?.chapter ||
        out.length);
    if (spoken.context && moves && (said || !this.shown || this.context !== this.shown)) {
      this.context = spoken.context;
      this.contextAt = at;
    }

    const suggestions: Suggestion[] = [];
    for (const { s } of out.sort((a, b) => a.start - b.start)) {
      const key = `${s.passage.book} ${s.passage.from.chapter}:${s.passage.from.verse}-${s.passage.to.chapter}:${s.passage.to.verse}`;
      const last = this.said.get(key);
      if (
        last !== undefined &&
        (at - last < this.options.again ||
          (at - last < this.options.repeat && key === this.lastVerse))
      )
        continue;
      this.said.set(key, at);
      if (s.kind !== "chapter") this.lastVerse = key;
      suggestions.push(s);
    }
    return suggestions;
  }
}
