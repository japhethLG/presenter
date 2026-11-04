// Verses by their words, as typed in the Scripture tab ("having your
// conversation honest", "pinalangga sa dios"): every word typed is in the
// verse, the last one perhaps still being typed (a word's beginning), accents
// and punctuation not counting. The words as typed, in a row, come first; then
// the rest in the Bible's order. Listening's quote finder (quoted.ts) is for
// speech, misheard words and all; this is for what the operator types.
import type { Verse } from "./model.ts";

/** Text as compared: no accents, lower case, letters and digits only, one space between words. */
export const searchText = (s: string) =>
  ` ${s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

export interface FoundVerse {
  verse: Verse;
  /** The words as typed, in a row. */
  phrase: boolean;
}

/** A Bible's verses made ready to search, once. */
export class VerseSearch {
  private readonly verses: Verse[];
  private readonly texts: string[];

  constructor(verses: Verse[]) {
    this.verses = verses;
    this.texts = verses.map((v) => searchText(v.text));
  }

  /**
   * The verses with every word of `query` (the last as a beginning), the
   * phrase first, at most `limit`; and how many there are in all.
   */
  find(query: string, limit = 50): { found: FoundVerse[]; total: number } {
    const words = searchText(query).trim().split(" ").filter(Boolean);
    if (!words.length) return { found: [], total: 0 };
    const whole = words.slice(0, -1).map((w) => ` ${w} `);
    const last = ` ${words.at(-1)}`;
    const phrase = ` ${words.join(" ")}`;
    const first: FoundVerse[] = [];
    const rest: FoundVerse[] = [];
    for (let i = 0; i < this.texts.length; i++) {
      const t = this.texts[i]!;
      if (!t.includes(last) || !whole.every((w) => t.includes(w))) continue;
      (t.includes(phrase) ? first : rest).push({
        verse: this.verses[i]!,
        phrase: t.includes(phrase),
      });
    }
    const all = [...first, ...rest];
    return { found: all.slice(0, limit), total: all.length };
  }
}
