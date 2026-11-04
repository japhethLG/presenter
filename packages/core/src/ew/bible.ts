import { unzlibSync } from "fflate";
import type { Database } from "sql.js";
import type { BibleBook, Verse, VerseRef } from "../model.ts";
import { bytes, num, rows, str } from "./sql.ts";

// An EasyWorship .ewb Bible (docs/formats.md, "Bibles"). Each book's text is
// one zlib stream; books.verse_info indexes it with 8 bytes per verse.

export interface EwBible {
  name: string;
  abbrev: string;
  language: string;
  copyright: string;
  books: BibleBook[];
  /** Every verse of a book, in order. Decompressed on first use. */
  bookVerses(book: number): Verse[];
  verse(ref: VerseRef): Verse | undefined;
}

export function decodeRef(ref: number): VerseRef {
  return { book: (ref >>> 18) & 0x7f, chapter: (ref >>> 10) & 0xff, verse: (ref >>> 2) & 0xff };
}

// The highest verse number of each chapter, from the verse index. books.book_info
// also lists them (a chapter count, then a byte per chapter), but in the bundled
// HCSB it has stray bytes, so the index is the source of truth.
function chapterSizes(index: Uint8Array): number[] {
  const view = new DataView(index.buffer, index.byteOffset, index.byteLength);
  const sizes: number[] = [];
  for (let i = 0; i + 8 <= index.byteLength; i += 8) {
    const { chapter, verse } = decodeRef(view.getUint32(i + 4, true));
    while (sizes.length < chapter) sizes.push(0);
    sizes[chapter - 1] = Math.max(sizes[chapter - 1]!, verse);
  }
  return sizes;
}

export function readEwb(db: Database): EwBible {
  const header = rows(db, "select name, abbrev_name, lang_code, copyright from header")[0] ?? {};
  const bookRows = rows(
    db,
    "select rowid, name, abbrev_name, verse_info from books order by rowid",
  );
  const books: BibleBook[] = bookRows.map((b) => ({
    number: num(b.rowid),
    name: str(b.name),
    abbrev: str(b.abbrev_name),
    chapters: chapterSizes(bytes(b.verse_info)),
  }));

  const cache = new Map<number, Verse[]>();
  const bookVerses = (book: number): Verse[] => {
    let verses = cache.get(book);
    if (verses) return verses;
    const r = rows(
      db,
      "select b.verse_info, s.stream from books b join streams s on s.rowid = b.rowid where b.rowid = ?",
      [book],
    )[0];
    verses = [];
    if (r) {
      // UTF-8 on disk; offsets count UTF-16 code units, which is what JS strings index by.
      const text = new TextDecoder().decode(unzlibSync(bytes(r.stream)));
      const index = bytes(r.verse_info);
      const view = new DataView(index.buffer, index.byteOffset, index.byteLength);
      for (let i = 0; i + 8 <= index.byteLength; i += 8) {
        const packed = view.getUint32(i, true);
        const start = 2 + (packed >>> 10);
        verses.push({
          ...decodeRef(view.getUint32(i + 4, true)),
          text: text.slice(start, start + (packed & 0x3ff)).trim(),
        });
      }
    }
    cache.set(book, verses);
    return verses;
  };

  return {
    name: str(header.name),
    abbrev: str(header.abbrev_name),
    language: str(header.lang_code),
    copyright: str(header.copyright),
    books,
    bookVerses,
    verse: (ref) =>
      bookVerses(ref.book).find((v) => v.chapter === ref.chapter && v.verse === ref.verse),
  };
}
