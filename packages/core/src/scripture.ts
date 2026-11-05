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

/** The books most often read in church, first when a few letters could be several ("jo": John). */
const OFTEN = [
  43, 19, 45, 40, 1, 23, 42, 44, 20, 41, 58, 49, 50, 46, 59, 66, 2, 48, 51, 24, 62, 60, 47, 55, 27,
  5, 6, 18, 21, 9, 10, 11, 12, 7, 8, 26, 4, 3, 52, 53, 54, 56, 57, 61, 63, 64, 65, 28, 29, 30, 31,
  32, 33, 34, 35, 36, 37, 38, 39, 13, 14, 15, 16, 17, 22, 25,
];
/** Where a book comes in OFTEN (the rest after, in the Bible's order). */
export const bookRank = (book: number) => {
  const i = OFTEN.indexOf(book);
  return i === -1 ? OFTEN.length + book : i;
};

function findIn(query: string, books: BibleBook[]): BibleBook | undefined {
  const q = squash(query);
  if (!q) return undefined;
  // a name, also without a leading "Mga", "Mga Taga-" or "Ang" (Cebuano: "Salmo" for "Mga Salmo")
  const names = (b: BibleBook) =>
    [b.name, b.name.replace(/^(\d\s*)?(mga\s+(taga-)?|ang\s+)/i, "$1")].map(squash);
  // a few letters several books begin with, or have in order: the one most often read ("jo", "jn": John)
  const often = [...books].sort((a, b) => bookRank(a.number) - bookRank(b.number));
  return (
    books.find((b) => names(b).includes(q) || squash(b.abbrev) === q) ??
    often.find((b) => names(b).some((n) => n.startsWith(q))) ??
    // "psalm" → "Psalms", "jn" → "John": every character of q appears in order in the name
    often.find((b) =>
      names(b).some((name) => {
        if (name[0] !== q[0]) return false;
        let i = 0;
        for (const ch of name) if (ch === q[i]) i++;
        return i === q.length;
      }),
    )
  );
}

/** A book's name typed a letter or two wrong ("genisis", "mathew"): the one book it's nearest to. */
function nearBook(query: string, books: BibleBook[]): BibleBook | undefined {
  const q = squash(query);
  // short names are too close to each other (and to words) to guess
  if (q.replace(/^\d/, "").length < 4) return undefined;
  const most = q.length >= 6 ? 2 : 1;
  let best: BibleBook | undefined;
  let bestDistance = Infinity;
  let tie = false;
  for (const b of [...books, ...ENGLISH]) {
    const name = squash(b.name);
    if (name[0] !== q[0]) continue;
    const d = distance(q, name);
    if (d > most || d > bestDistance) continue;
    const found = books.find((x) => x.number === b.number);
    if (!found) continue;
    if (d < bestDistance) [best, bestDistance, tie] = [found, d, false];
    else if (found !== best) tie = true;
  }
  return tie ? undefined : best;
}

/** How many letters to add, remove, change or swap to make one word the other (Damerau–Levenshtein). */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  return d[a.length]![b.length]!;
}

/** Words that join a chapter and a verse ("3 verse 16") or two ends of a range ("16 to 18"). */
const VERSE_WORDS = new Set(["v", "vs", "vv", "ver", "verse", "verses"]);
const RANGE_WORDS = new Set(["to", "through", "thru", "until"]);

/**
 * The numbers after a book's name, as chapters and verses: "3:16-18", "3 16-18", "3.16", "3,16",
 * "3v16", "3 verse 16 to 18", "1-2", "23:1-24:2". Any separator but a dash (or "to") goes between
 * a chapter and its verse; three numbers in a row are a chapter and a range of its verses.
 */
function readNumbers(text: string): { from: number[]; to: number[] } | undefined {
  const tokens = text.toLowerCase().match(/\d+|[a-z]+|[-–—]|[^\s\da-z]/g) ?? [];
  const sides: number[][] = [[]];
  for (const t of tokens) {
    if (/^\d+$/.test(t)) sides[sides.length - 1]!.push(Number(t));
    else if (/^[-–—]$/.test(t) || RANGE_WORDS.has(t)) {
      if (sides.length === 2 || !sides[0]!.length) return undefined;
      sides.push([]);
    } else if (!VERSE_WORDS.has(t) && !/^[:.,;]$/.test(t)) return undefined;
  }
  let [from, to = []] = sides as [number[], number[]?];
  if (from.length === 3 && !to.length) [from, to] = [from.slice(0, 2), from.slice(2)];
  if (!from.length || from.length > 2 || to.length > 2 || (sides.length === 2 && !to.length))
    return undefined;
  return { from, to };
}

/**
 * A passage typed or said: a book's name (or abbreviation, or a name a letter or two wrong), then a
 * chapter, and verses: "John 3:16", "jn 3 16-18", "genesis 1 1", "Ps 23", "1 cor 13.4", "Rom 8:28
 * to 30", "Ruth 1:22-2:3", "Jude 3" (a one-chapter book's verse).
 */
export function parsePassage(input: string, books: BibleBook[]): Passage | undefined {
  const m = /^\s*(\d?\s*[^\d\s][^\d]*?)\s*(\d[\s\S]*)$/.exec(input);
  if (!m) return undefined;
  // "John chapter 3 verse 16"
  const name = m[1]!.replace(/\s+(?:chapter|chap|ch)\.?$/i, "");
  const numbers = readNumbers(m[2]!);
  if (!numbers) return undefined;
  const book = findBook(name, books) ?? nearBook(name, books);
  if (!book) return undefined;
  let { from, to } = numbers;
  const chapterCount = (c: number) => book.chapters[c - 1] ?? 0;
  // In one-chapter books (Obadiah, Philemon, 2–3 John, Jude) "Jude 3" means verse 3.
  if (book.chapters.length === 1 && from.length === 1 && to.length <= 1) {
    from = [1, from[0]!];
    to = to.length ? [1, to[0]!] : [];
  }
  const chapter = from[0]!;
  if (!chapterCount(chapter)) return undefined;

  const verse = from[1];
  let end: Passage["to"];
  if (to.length === 2)
    end = { chapter: to[0]!, verse: to[1]! }; // 23:1-24:2
  else if (to.length === 1 && verse !== undefined)
    end = { chapter, verse: to[0]! }; // 3:16-18
  else if (to.length === 1)
    end = { chapter: to[0]!, verse: chapterCount(to[0]!) }; // 1-2
  else end = { chapter, verse: verse ?? chapterCount(chapter) };

  const start = { chapter, verse: verse ?? 1 };
  end = {
    chapter: Math.min(end.chapter, book.chapters.length),
    verse: Math.min(end.verse, chapterCount(end.chapter) || end.verse),
  };
  if (end.chapter < start.chapter || (end.chapter === start.chapter && end.verse < start.verse))
    return undefined;
  return { book: book.number, from: start, to: end };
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
