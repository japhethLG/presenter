import type { BibleBook, Verse, VerseRef } from "./model.ts";

export interface Passage {
  book: number;
  from: { chapter: number; verse: number };
  /** Inclusive. */
  to: { chapter: number; verse: number };
}

const squash = (s: string) => s.toLowerCase().replace(/[\s.]/g, "");

/** Finds a book by name, abbreviation, or an unambiguous-first prefix of either ("jn", "1 cor", "psalm"). */
export function findBook(query: string, books: BibleBook[]): BibleBook | undefined {
  const q = squash(query);
  if (!q) return undefined;
  return (
    books.find((b) => squash(b.name) === q || squash(b.abbrev) === q) ??
    books.find((b) => squash(b.name).startsWith(q)) ??
    // "psalm" → "Psalms", "jn" → "John": every character of q appears in order in the name
    books.find((b) => {
      const name = squash(b.name);
      if (name[0] !== q[0]) return false;
      let i = 0;
      for (const ch of name) if (ch === q[i]) i++;
      return i === q.length;
    })
  );
}

/**
 * Parses "John 3:16", "Jn 3:16-18", "1 Cor 13", "Ps 23:1-24:2", "Gen 1-2".
 * A chapter without verses means the whole chapter.
 */
export function parsePassage(input: string, books: BibleBook[]): Passage | undefined {
  const m = /^\s*(\d?\s*[^\d\s][^\d]*?)\s*(\d+)(?:\s*:\s*(\d+))?(?:\s*-\s*(\d+)(?:\s*:\s*(\d+))?)?\s*$/.exec(input);
  if (!m) return undefined;
  const book = findBook(m[1]!, books);
  if (!book) return undefined;
  const chapterCount = (c: number) => book.chapters[c - 1] ?? 0;
  // In one-chapter books (Obadiah, Philemon, 2–3 John, Jude) "Jude 3" means verse 3.
  if (book.chapters.length === 1 && !m[3] && !m[5]) return parsePassage(`${m[1]} 1:${m[2]}${m[4] ? "-" + m[4] : ""}`, books);
  const chapter = Number(m[2]);
  if (!chapterCount(chapter)) return undefined;

  const verse = m[3] ? Number(m[3]) : undefined;
  let to: Passage["to"];
  if (m[4] && m[5]) to = { chapter: Number(m[4]), verse: Number(m[5]) }; // 23:1-24:2
  else if (m[4] && verse !== undefined) to = { chapter, verse: Number(m[4]) }; // 3:16-18
  else if (m[4]) to = { chapter: Number(m[4]), verse: chapterCount(Number(m[4])) }; // 1-2
  else to = { chapter, verse: verse ?? chapterCount(chapter) };

  const from = { chapter, verse: verse ?? 1 };
  to = { chapter: Math.min(to.chapter, book.chapters.length), verse: Math.min(to.verse, chapterCount(to.chapter) || to.verse) };
  if (to.chapter < from.chapter || (to.chapter === from.chapter && to.verse < from.verse)) return undefined;
  return { book: book.number, from, to };
}

const order = (r: { chapter: number; verse: number }) => r.chapter * 1000 + r.verse;

export function passageVerses(passage: Passage, bookVerses: (book: number) => Verse[]): Verse[] {
  const lo = order(passage.from), hi = order(passage.to);
  return bookVerses(passage.book).filter((v) => order(v) >= lo && order(v) <= hi);
}

export function formatRef(ref: VerseRef, books: BibleBook[]): string {
  const book = books.find((b) => b.number === ref.book);
  return `${book?.name ?? ref.book} ${ref.chapter}:${ref.verse}`;
}
