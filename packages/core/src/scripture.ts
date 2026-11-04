import type { BibleBook, Verse, VerseRef } from "./model.ts";
import { BOOK_NAMES } from "./openBible.ts";

export interface Passage {
  book: number;
  from: { chapter: number; verse: number };
  /** Inclusive. */
  to: { chapter: number; verse: number };
}

const squash = (s: string) => s.toLowerCase().replace(/[\s.]/g, "");

/** Finds a book by name, abbreviation, or an unambiguous-first prefix of either ("jn", "1 cor", "psalm"). */
export function findBook(query: string, books: BibleBook[]): BibleBook | undefined {
  const found = findIn(query, books);
  if (found) return found;
  // the English name, in a Bible of another language ("John 3:16" in a Cebuano Bible)
  const english = findIn(query, ENGLISH);
  return english && books.find((b) => b.number === english.number);
}

const ENGLISH: BibleBook[] = BOOK_NAMES.en!.map(([name, abbrev], i) => ({
  number: i + 1,
  name,
  abbrev,
  chapters: [],
}));

function findIn(query: string, books: BibleBook[]): BibleBook | undefined {
  const q = squash(query);
  if (!q) return undefined;
  // a name, also without a leading "Mga", "Mga Taga-" or "Ang" (Cebuano: "Salmo" for "Mga Salmo")
  const names = (b: BibleBook) =>
    [b.name, b.name.replace(/^(\d\s*)?(mga\s+(taga-)?|ang\s+)/i, "$1")].map(squash);
  return (
    books.find((b) => names(b).includes(q) || squash(b.abbrev) === q) ??
    books.find((b) => names(b).some((n) => n.startsWith(q))) ??
    // "psalm" → "Psalms", "jn" → "John": every character of q appears in order in the name
    books.find((b) =>
      names(b).some((name) => {
        if (name[0] !== q[0]) return false;
        let i = 0;
        for (const ch of name) if (ch === q[i]) i++;
        return i === q.length;
      }),
    )
  );
}

export function parsePassage(input: string, books: BibleBook[]): Passage | undefined {
  const m =
    /^\s*(\d?\s*[^\d\s][^\d]*?)\s*(\d+)(?:\s*:\s*(\d+))?(?:\s*-\s*(\d+)(?:\s*:\s*(\d+))?)?\s*$/.exec(
      input,
    );
  if (!m) return undefined;
  const book = findBook(m[1]!, books);
  if (!book) return undefined;
  const chapterCount = (c: number) => book.chapters[c - 1] ?? 0;
  // In one-chapter books (Obadiah, Philemon, 2–3 John, Jude) "Jude 3" means verse 3.
  if (book.chapters.length === 1 && !m[3] && !m[5])
    return parsePassage(`${m[1]} 1:${m[2]}${m[4] ? `-${m[4]}` : ""}`, books);
  const chapter = Number(m[2]);
  if (!chapterCount(chapter)) return undefined;

  const verse = m[3] ? Number(m[3]) : undefined;
  let to: Passage["to"];
  if (m[4] && m[5])
    to = { chapter: Number(m[4]), verse: Number(m[5]) }; // 23:1-24:2
  else if (m[4] && verse !== undefined)
    to = { chapter, verse: Number(m[4]) }; // 3:16-18
  else if (m[4])
    to = { chapter: Number(m[4]), verse: chapterCount(Number(m[4])) }; // 1-2
  else to = { chapter, verse: verse ?? chapterCount(chapter) };

  const from = { chapter, verse: verse ?? 1 };
  to = {
    chapter: Math.min(to.chapter, book.chapters.length),
    verse: Math.min(to.verse, chapterCount(to.chapter) || to.verse),
  };
  if (to.chapter < from.chapter || (to.chapter === from.chapter && to.verse < from.verse))
    return undefined;
  return { book: book.number, from, to };
}

const order = (r: { chapter: number; verse: number }) => r.chapter * 1000 + r.verse;

export function passageVerses(passage: Passage, bookVerses: (book: number) => Verse[]): Verse[] {
  const lo = order(passage.from),
    hi = order(passage.to);
  return bookVerses(passage.book).filter((v) => order(v) >= lo && order(v) <= hi);
}

/** The verses after a passage, in its last chapter, at most `count`: those a preacher may read on to without saying so (core's Following). */
export function versesAfter(
  passage: Passage,
  bookVerses: (book: number) => Verse[],
  count = 3,
): Verse[] {
  const hi = order(passage.to);
  return bookVerses(passage.book)
    .filter((v) => v.chapter === passage.to.chapter && order(v) > hi)
    .slice(0, count);
}

export function formatRef(ref: VerseRef, books: BibleBook[]): string {
  const book = books.find((b) => b.number === ref.book);
  return `${book?.name ?? ref.book} ${ref.chapter}:${ref.verse}`;
}

/** A passage as a reference parsePassage reads back: "John 3:16", "John 3:16-18", "Psalms 23" (a whole chapter), "Ruth 1:22-2:3". */
export function passageRef(p: Passage, books: BibleBook[]): string {
  const book = books.find((b) => b.number === p.book);
  const name = book?.name ?? String(p.book);
  if (p.from.chapter !== p.to.chapter)
    return `${name} ${p.from.chapter}:${p.from.verse}-${p.to.chapter}:${p.to.verse}`;
  if (p.from.verse === 1 && p.to.verse === book?.chapters[p.from.chapter - 1])
    return `${name} ${p.from.chapter}`;
  return p.from.verse === p.to.verse
    ? `${name} ${p.from.chapter}:${p.from.verse}`
    : `${name} ${p.from.chapter}:${p.from.verse}-${p.to.verse}`;
}
