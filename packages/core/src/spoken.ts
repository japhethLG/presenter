// Bible references in speech, as speech recognition writes them down: "John
// chapter three verse sixteen", "Juan tres disisais", "una nga Corinto trese
// kwatro", "Romans 8 28", and "verse fourteen" alone (of the passage being
// read). Used to suggest verses while the preacher speaks (docs/roadmap.md, 9).
//
// The words come from recognition, so they are matched loosely: a book or
// number word may be off by a letter ("beinty tres", "dicisais"). A book name
// alone is never a reference: a number must follow it ("Mark my words" isn't
// Mark), and the chapter and verse must exist in the Bible.
import type { BibleBook } from "./model.ts";
import { BOOK_NAMES } from "./openBible.ts";
import type { Passage } from "./scripture.ts";

export interface Heard {
  passage: Passage;
  /** Where in the text it was said: [start, end) of the words. */
  start: number;
  end: number;
  /** "reference": book, chapter and verse; "chapter": a book and chapter; "verse": a verse of the passage already being read. */
  kind: "reference" | "chapter" | "verse";
}

/** The passage being read, for "verse fourteen" said alone. */
export interface HeardContext {
  book: number;
  chapter: number;
}

// Names people say, besides the English and Cebuano Bibles' own (a "Mga"
// or "Mga Taga-" in front is optional): Spanish and Tagalog forms, and how
// recognition tends to write a few ("som" for Psalm).
const SPOKEN = `psalm psalms salmo salmos sam som|proverb proverbio proverbios panultihon|eclesiastes magwawali|song of songs awit sa mga awit awit ni solomon|lamentation pagbangotan|abdias|miqueas|habakuk habacuc|hageo|zacarias|malaquias|marcos markos|lukas|hechos buhat|roma romanos|corinto korinto corintios|galacia galatia galacias|efeso epeso efesios|filipos pilipos filipense|colosas kolosas colosenses|tesalonica tesalonika tesalonicenses|timoteo|tito|filemon pilemon|hebreohanon hebreo hebreos|santiago|pedro|juan|judas|revelations pinadayag bugna apocalipsis`;
const SPOKEN_BOOKS = [
  19, 20, 21, 22, 25, 31, 33, 35, 37, 38, 39, 41, 42, 44, 45, 46, 48, 49, 50, 51, 52, 54, 56, 57,
  58, 59, 60, 43, 65, 66,
];
// the books that come in twos and threes, by their first number
const NUMBERED = new Map([9, 11, 13, 46, 52, 54, 60, 62].map((n) => [n, n]));
NUMBERED.set(10, 9)
  .set(12, 11)
  .set(14, 13)
  .set(47, 46)
  .set(53, 52)
  .set(55, 54)
  .set(61, 60)
  .set(63, 62)
  .set(64, 62);

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

interface BookName {
  /** The first book of its name ("John" is 43, but with "1" in front 62). */
  book: number;
  words: string[];
}

/** Every way of naming each book, longest first, without the "1"/"2"/"3" of numbered books. */
const NAMES: BookName[] = (() => {
  const out: BookName[] = [];
  const add = (book: number, name: string) => {
    const words = plain(name)
      .replace(/^\d\s*/, "")
      .replace(/^(mga\s+(taga-)?|ang\s+)/, "")
      .split(/[\s-]+/)
      .filter(Boolean);
    // "1 John" adds nothing to "John": an ordinal in front makes it 1 John (bookAt)
    if (words.length && !out.some((n) => n.words.join(" ") === words.join(" ")))
      out.push({ book, words });
  };
  for (const table of [BOOK_NAMES.en!, BOOK_NAMES.ceb!])
    table.forEach(([name], i) => {
      add(NUMBERED.get(i + 1) ?? i + 1, name);
    });
  SPOKEN.split("|").forEach((group, i) => {
    const book = SPOKEN_BOOKS[i]!;
    // multi-word names are written whole; the rest are one word each
    const names =
      group.includes(" of ") || group.includes(" sa ") || group.includes(" ni ")
        ? group.split(/ (?=song|awit)/)
        : group.split(" ");
    for (const name of names) add(book, name);
  });
  add(1, "genesis");
  add(44, "acts");
  add(66, "revelation");
  return out.sort(
    (a, b) => b.words.length - a.words.length || b.words.join("").length - a.words.join("").length,
  );
})();

/** Edit distance, stopping early past `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j]! + 1,
        row[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      best = Math.min(best, row[j]!);
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * Letters recognition (and Cebuano spelling) mixes up, made one: "tles" for
 * "tres", "kuatro" for "kwatro", "bersikulo" or "versiculo", "baynte" or
 * "beinte".
 */
const fold = (w: string) =>
  w
    .replace(/ph/g, "f")
    .replace(/qu/g, "k")
    .replace(/c(?!h)/g, "k")
    .replace(/v/g, "b")
    .replace(/z/g, "s")
    .replace(/w/g, "u")
    .replace(/y/g, "i")
    .replace(/l/g, "r")
    .replace(/(.)\1/g, "$1");

/** A heard word is a known one, as it sounds, allowing a wrong letter in words of five letters or more, two from eight ("ecclesiasitys"). */
function like(heard: string, word: string): boolean {
  if (heard === word) return true;
  const a = fold(heard);
  const b = fold(word);
  if (a === b) return a.length >= 3;
  // misheard, but beginning as said: "else" isn't "verse", nor "even" "seven"
  if (a[0] !== b[0]) return false;
  const max = b.length >= 8 ? 2 : b.length >= 5 ? 1 : 0;
  return max > 0 && a.length >= 4 && distance(a, b, max) <= max;
}

// ---- numbers

const UNITS: Record<string, number> = {};
const TEENS: Record<string, number> = {};
const TENS: Record<string, number> = {};
const words = (table: Record<string, number>, s: string, from: number, step = 1) =>
  s.split("|").forEach((group, i) => {
    for (const w of group.split(" ")) table[w] = from + i * step;
  });
// English; Spanish as said in Cebuano and Tagalog; Cebuano's own
words(
  UNITS,
  "zero|one uno usa|two dos duha|three tres tulo|four kwatro cuatro upat|five singko cinco lima|six sais seis unom|seven siyete siete pito|eight otso ocho walo|nine nuwebe nueve siyam",
  0,
);
words(
  TEENS,
  "ten diyes dies diez napulo|eleven onse once|twelve dose doce|thirteen trese trece|fourteen katorse catorce|fifteen kinse quince|sixteen disisais dieciseis|seventeen disisiyete diecisiete|eighteen disiotso dieciocho|nineteen disinuwebe diecinueve",
  10,
);
words(
  TENS,
  "twenty baynte beinte veinte kawhaan|thirty trenta treinta katloan|forty kwarenta cuarenta kap-atan|fifty singkwenta cincuenta kalim-an|sixty sesenta kan-uman|seventy setenta kapitoan|eighty otsenta ochenta kawaloan|ninety nobenta noventa kasiyaman",
  20,
  10,
);
/** Each number from 1 to 99 as said in English, run together ("sixteen", "twentyone"). */
const SAID: string[] = (() => {
  const ones = "one two three four five six seven eight nine".split(" ");
  const teens =
    "ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const out: string[] = [];
  for (let n = 1; n < 100; n++)
    out[n] =
      n < 10
        ? ones[n - 1]!
        : n < 20
          ? teens[n - 10]!
          : tens[Math.floor(n / 10) - 2]! + (n % 10 ? ones[(n % 10) - 1]! : "");
  return out;
})();
/** Every number word, for a misspelt one to be matched against. */
const NUMBER_WORDS = [...Object.keys(UNITS), ...Object.keys(TEENS), ...Object.keys(TENS)];
const HUNDRED = ["hundred", "siyento", "ciento", "cien", "gatos"];
const AND = ["and", "y", "ug"];

const CHAPTER = ["chapter", "chapters", "kapitulo", "capitulo", "kapitolo", "chap"];
const VERSE = ["verse", "verses", "bersikulo", "versikulo", "versiculo", "bersikulo", "berso", "v"];
const TO = ["to", "through", "thru", "until", "hangtod", "hasta", "ngadto"];
const ORDINAL: Record<string, number> = {};
words(
  ORDINAL,
  "first 1st 1 one i una unang primera primero ikauna|second 2nd 2 two ii ikaduha ikaduhang segunda segundo|third 3rd 3 three iii ikatulo ikatulong tercera tercero",
  1,
);

const lookup = (table: Record<string, number>, w: string): number | undefined => {
  if (w in table) return table[w];
  // a short word only as said: "says" sounds like "sais" (six), "to" like nothing
  if (w.length < 5) return undefined;
  for (const [k, v] of Object.entries(table)) if (like(w, k)) return v;
  return undefined;
};
const isWord = (list: string[], w: string | undefined) =>
  w !== undefined && list.some((k) => like(w, k));

interface Token {
  word: string;
  start: number;
  end: number;
}

/** A number said from token i (words or digits): its value(s) and where it ends. "3:16" and "316" can be two. */
function numberAt(t: Token[], i: number): { values: number[][]; next: number } | undefined {
  const w = t[i]?.word;
  if (w === undefined) return undefined;
  const digits = /^(\d+)(?::(\d+))?$/.exec(w);
  if (digits) {
    if (digits[2]) return { values: [[Number(digits[1]), Number(digits[2])]], next: i + 1 };
    // "316": 316, or 3 and 16, or 31 and 6, whichever the Bible has
    const d = digits[1]!;
    const splits: number[][] = [[Number(d)]];
    for (let k = 1; k < d.length && d.length <= 4; k++)
      if (d[k] !== "0") splits.push([Number(d.slice(0, k)), Number(d.slice(k))]);
    return { values: splits, next: i + 1 };
  }
  let value: number | undefined;
  let next = i;
  // a word as said beats one a letter off ("tres" is three, not "trese"; "eight" not "eighty")
  const exact = w in UNITS || w in TEENS || w in TENS;
  const find = (table: Record<string, number>) => (exact ? table[w] : lookup(table, w));
  const unit = find(UNITS);
  const teen = find(TEENS);
  const ten = find(TENS);
  if (ten !== undefined) {
    value = ten;
    next = i + 1;
    // "twenty three", "baynte tres", "kawhaan ug tulo"
    const skip = isWord(AND, t[next]?.word) ? 1 : 0;
    const u = t[next + skip] && lookup(UNITS, t[next + skip]!.word);
    if (u !== undefined && u > 0) {
      value += u;
      next += skip + 1;
    }
  } else if (teen !== undefined) {
    value = teen;
    next = i + 1;
    // "napulog unom", "napulo ug unom": ten and six
    if (teen === 10 && /^napulog?$/.test(w)) {
      const skip = isWord(AND, t[next]?.word) ? 1 : 0;
      const u = t[next + skip] && lookup(UNITS, t[next + skip]!.word);
      if (u !== undefined && u > 0) {
        value += u;
        next += skip + 1;
      }
    }
  } else if (unit !== undefined) {
    value = unit;
    next = i + 1;
  } else if (w === "a" && isWord(HUNDRED, t[i + 1]?.word)) {
    value = 1;
    next = i + 1;
  }
  if (value === undefined) return undefined;
  // "one hundred nineteen", "a hundred and fifty"
  if (value < 10 && isWord(HUNDRED, t[next]?.word)) {
    value *= 100;
    next++;
    if (isWord(AND, t[next]?.word) && t[next + 1] && numberAt(t, next + 1)) next++;
    const rest = numberAt(t, next);
    if (rest && rest.values[0]!.length === 1 && rest.values[0]![0]! < 100) {
      value += rest.values[0]![0]!;
      next = rest.next;
    }
  }
  return { values: [[value]], next };
}

function tokens(text: string): Token[] {
  const out: Token[] = [];
  // a dash between numbers is "to" ("3:16-18", "3:16–18", as Whisper writes ranges)
  for (const m of text.matchAll(
    /[\p{L}\p{N}]+(?:['’-][\p{L}]+)*(?::\d+)?|(?<=\d\s*)[-–—](?=\s*\d)/gu,
  ))
    out.push({
      word: /^[-–—]$/.test(m[0]) ? "to" : plain(m[0]).replace(/’/g, "'"),
      start: m.index,
      end: m.index + m[0].length,
    });
  // "nag-ingon", "kap-atan" stay whole; "taga-roma" splits; "1eighteen" (a number written twice by recognition) is "eighteen"
  const isNumber = (w: string) => w in UNITS || w in TEENS || w in TENS;
  for (const t of out) {
    const glued = /^(\d+)([a-z]+)$/.exec(t.word);
    if (!glued) continue;
    const [, figures, letters] = glued as unknown as [string, string, string];
    // the number written twice, the second time cut: "16ixten", "5ive" are 16 and 5
    const said = SAID[Number(figures)];
    // a letter of it left over: "chapter 2w again" (the 1B, "two")
    if (said && letters.length === 1 && said.includes(letters)) {
      t.word = figures;
      continue;
    }
    if (
      said &&
      letters.length >= 2 &&
      [-1, 0, 1].some(
        (k) =>
          letters.length + k <= said.length &&
          distance(letters, said.slice(said.length - letters.length - k), 1) <= 1,
      )
    ) {
      t.word = figures;
      continue;
    }
    // the word misspelt too ("1tirteen", "1eigten", "1sixtee"): the number word nearest as written (not as it sounds: "sixtee" isn't "siyete")
    const word = isNumber(letters)
      ? letters
      : NUMBER_WORDS.filter((w) => letters.length >= 5 && like(letters, w)).sort(
          (a, b) => distance(letters, a, 9) - distance(letters, b, 9),
        )[0];
    if (word) t.word = word;
  }
  return out.flatMap((t) => {
    // "chapter" run into the word before it: "xchapter sixteen", "exchapter"
    const chapter = /^([a-z]+)(chapter)$/.exec(t.word);
    if (chapter)
      return [
        { ...t, word: chapter[1]!, end: t.start + chapter[1]!.length },
        { ...t, word: "chapter", start: t.start + chapter[1]!.length },
      ];
    if (/^taga-/.test(t.word))
      return [
        { ...t, word: "taga" },
        { ...t, word: t.word.slice(5) },
      ];
    // a number run into the next word by recognition: "twenty eightand look at verse fourteen", "twentynine", "twenty-nine"
    const run = /^([a-z]+?)(and|ug)$/.exec(t.word) ?? /^([a-z]+?ty)-?([a-z]+)$/.exec(t.word);
    if (run && isNumber(run[1]!) && (run[2] === "and" || run[2] === "ug" || run[2]! in UNITS))
      return [
        { ...t, word: run[1]!, end: t.start + run[1]!.length },
        { ...t, word: run[2]!, start: t.start + run[1]!.length },
      ];
    return [t];
  });
}

/** A book named from token i: "first john", "una nga corinto", "mga taga-roma", "psalm". */
function bookAt(
  t: Token[],
  i: number,
): { book: number; next: number; exact: boolean; bare: boolean } | undefined {
  let j = i;
  let ordinal: number | undefined;
  // "first", "second", "third" a letter off too ("seond peter")
  const w = t[j]?.word;
  const near =
    w && w.length >= 4 ? ["first", "second", "third"].findIndex((x) => like(w, x)) + 1 : 0;
  const o = w === undefined ? undefined : (ORDINAL[w] ?? (near || undefined));
  if (o !== undefined) {
    ordinal = o;
    j++;
    if (t[j]?.word === "nga" || t[j]?.word === "ka") j++;
  }
  // "mga taga-", "ang", "book of", "gospel of", "sulat sa"
  while (
    t[j] &&
    [
      "mga",
      "taga",
      "ang",
      "book",
      "gospel",
      "epistle",
      "letter",
      "of",
      "sa",
      "ni",
      "to",
      "the",
    ].includes(t[j]!.word) &&
    j - i < 4
  )
    j++;
  // names as said first, then a letter off ("psalm" is Psalm, not "psalms" misheard)
  for (const exact of [true, false]) {
    for (const name of NAMES) {
      if (
        !name.words.every(
          (w, k) => t[j + k] && (exact ? t[j + k]!.word === w : like(t[j + k]!.word, w)),
        )
      )
        continue;
      const numbered = [...NUMBERED.values()].includes(name.book) || name.book === 43;
      if (ordinal !== undefined && !numbered) continue;
      const book =
        ordinal === undefined
          ? name.book
          : name.book === 43
            ? 61 + ordinal
            : name.book + ordinal - 1;
      // "Peter" with no number: the first, unless the one being read is another of its name (findSpoken); "John" is the gospel
      return {
        book,
        next: j + name.words.length,
        exact,
        bare: ordinal === undefined && numbered && name.book !== 43,
      };
    }
  }
  // "Acts", which recognition hears as many things, right before "chapter" ("ax chapter sixteen", "tacts chapter")
  if (
    ordinal === undefined &&
    ACTS_HEARD.includes(t[j]?.word ?? "") &&
    isWord(CHAPTER, t[j + 1]?.word)
  )
    return { book: 44, next: j + 1, exact: false, bare: false };
  return undefined;
}

/** "Acts" as recognition writes it: only before "chapter" (not "at", nor "s", which other books' ends are heard as). */
const ACTS_HEARD = ["ax", "axe", "ac", "act", "acs", "acks", "aks", "akts", "tacts", "ex", "x"];

// Names that are also everyday words or people: with a chapter alone ("Mark one", "John two"), not a reference unless "chapter" is said.
const EVERYDAY = new Set([18, 4, 7, 8, 11, 12, 22, 27, 29, 30, 41, 43, 44, 56, 59, 65]);

/**
 * Finds every reference said in `text`, in order. `context` is the passage
 * being read, and is updated by each reference found; `anchors` change it at
 * places in the text (a verse quoted there, VerseIndex).
 */
export function findSpoken(
  text: string,
  books: BibleBook[],
  context?: HeardContext,
  anchors: { at: number; context: HeardContext }[] = [],
): { heard: Heard[]; context?: HeardContext } {
  const t = tokens(text);
  const heard: Heard[] = [];
  const bookOf = (n: number) => books.find((b) => b.number === n);
  const verses = (book: BibleBook, chapter: number) => book.chapters[chapter - 1] ?? 0;
  const pending = [...anchors].sort((a, b) => a.at - b.at);
  // a book just named without a passage heard: "verse fourteen" after it isn't another book's
  let named: { book: number; at: number } | undefined;
  /** Where the last reference heard ended: a number before it is that reference's ("John 3:16, verse 17"). */
  let after = -1;
  let i = 0;
  while (i < t.length) {
    while (pending.length && pending[0]!.at <= t[i]!.start) context = pending.shift()!.context;
    const found = bookAt(t, i);
    // "Peter chapter one" while 2 Peter is being read: 2 Peter
    if (
      found?.bare &&
      context &&
      context.book !== found.book &&
      NUMBERED.get(context.book) === found.book
    )
      found.book = context.book;
    const book = found && bookOf(found.book);
    if (found && book) {
      const r = referenceAfter(
        t,
        found.next,
        book,
        verses,
        found.exact && !EVERYDAY.has(found.book),
        context?.book === book.number ? context.chapter : undefined,
      );
      if (r) {
        heard.push({ ...r.heard, start: t[i]!.start });
        context = { book: book.number, chapter: r.heard.passage.from.chapter };
        i = after = r.next;
        continue;
      }
      if (found.exact) named = { book: book.number, at: i };
    }
    // "verse fourteen", "verses three to five", "chapter four": of the passage being read
    const w = t[i]!.word;
    const elsewhere = named && named.book !== context?.book && i - named.at <= 8;
    if (context && !elsewhere && (isWord(VERSE, w) || isWord(CHAPTER, w))) {
      const book = bookOf(context.book);
      const n = numberAt(t, i + 1);
      if (book && n && n.values[0]!.length === 1) {
        const value = n.values[0]![0]!;
        if (isWord(CHAPTER, w) && verses(book, value)) {
          heard.push({
            passage: {
              book: book.number,
              from: { chapter: value, verse: 1 },
              to: { chapter: value, verse: verses(book, value) },
            },
            start: t[i]!.start,
            end: t[n.next - 1]!.end,
            kind: "chapter",
          });
          context = { book: book.number, chapter: value };
          i = after = n.next;
          continue;
        }
        // "sixteen verse ten": another chapter said, its book not heard ("Luke" lost): not a verse of this one
        let before: number[][] | undefined;
        if (after !== i)
          for (let j = Math.max(0, i - 3); j < i && !before; j++)
            if (numberAt(t, j)?.next === i) before = numberAt(t, j)!.values;
        const chapter = context.chapter;
        const otherChapter = before && !before.some((v) => v.length === 1 && v[0] === chapter);
        // "verse twelve of chapter two": that chapter's, not the one being read (1 Peter 3 read, "…in verse twelve of chapter two")
        const of = n.next;
        const its =
          (t[of]?.word === "of" || t[of]?.word === "in") && isWord(CHAPTER, t[of + 1]?.word)
            ? numberAt(t, of + 2)
            : undefined;
        const ofChapter =
          its && its.values[0]!.length === 1 && value <= verses(book, its.values[0]![0]!)
            ? its.values[0]![0]!
            : undefined;
        if (isWord(VERSE, w) && ofChapter !== undefined) {
          heard.push({
            passage: {
              book: book.number,
              from: { chapter: ofChapter, verse: value },
              to: { chapter: ofChapter, verse: value },
            },
            start: t[i]!.start,
            end: t[its!.next - 1]!.end,
            kind: "verse",
          });
          context = { book: book.number, chapter: ofChapter };
          i = after = its!.next;
          continue;
        }
        // "verses 17" and words after, no more numbers: one through seven run together (as after a book's name, referenceAfter)
        const count = verses(book, context.chapter);
        const runTogether =
          w === "verses" &&
          /^\d\d$/.test(t[i + 1]!.word) &&
          Math.floor(value / 10) < value % 10 &&
          value % 10 <= count &&
          t[n.next] !== undefined &&
          !numberAt(t, n.next) &&
          !rangeEnd(t, n.next, 999, value);
        if (isWord(VERSE, w) && !otherChapter && runTogether) {
          heard.push({
            passage: {
              book: book.number,
              from: { chapter: context.chapter, verse: Math.floor(value / 10) },
              to: { chapter: context.chapter, verse: value % 10 },
            },
            start: t[i]!.start,
            end: t[n.next - 1]!.end,
            kind: "verse",
          });
          i = after = n.next;
          continue;
        }
        if (isWord(VERSE, w) && !otherChapter && value >= 1 && value <= count) {
          const end = rangeEnd(t, n.next, count, value);
          heard.push({
            passage: {
              book: book.number,
              from: { chapter: context.chapter, verse: value },
              to: { chapter: context.chapter, verse: end?.verse ?? value },
            },
            start: t[i]!.start,
            end: t[(end?.next ?? n.next) - 1]!.end,
            kind: "verse",
          });
          i = after = end?.next ?? n.next;
          continue;
        }
      }
    }
    i++;
  }
  // a quote after the last reference is where the reading is
  if (pending.length) context = pending[pending.length - 1]!.context;
  return { heard, context };
}

/** "to eighteen", "through twenty", "12 and 13": the last verse of a range, if said. */
function rangeEnd(
  t: Token[],
  i: number,
  max: number,
  from: number,
): { verse: number; next: number } | undefined {
  const and = isWord(AND, t[i]?.word);
  if (!and && !isWord(TO, t[i]?.word)) return undefined;
  // "verse two to verse four": the word again after "to"
  const n = numberAt(t, isWord(VERSE, t[i + 1]?.word) ? i + 2 : i + 1);
  const v = n?.values.find((x) => x.length === 1)?.[0];
  return n && v !== undefined && v > from && v <= max && (!and || v === from + 1)
    ? { verse: v, next: n.next }
    : undefined;
}

/** After a book's name: "chapter three verse sixteen", "three sixteen", "3:16", "316", "twenty three". */
function referenceAfter(
  t: Token[],
  i: number,
  book: BibleBook,
  verses: (b: BibleBook, c: number) => number,
  chapterAlone: boolean,
  reading?: number,
): { heard: Omit<Heard, "start">; next: number } | undefined {
  let j = i;
  const saidChapter = isWord(CHAPTER, t[j]?.word);
  if (saidChapter) j++;
  const first = numberAt(t, j);
  if (!first) return undefined;
  j = first.next;
  // a verse: "verse sixteen", ": sixteen", or just the next number; "and verse four" after the chapter too
  if (isWord(AND, t[j]?.word) && isWord(VERSE, t[j + 1]?.word)) j++;
  const k = isWord(VERSE, t[j]?.word) ? j + 1 : j;
  const second = numberAt(t, k);
  const oneChapter = book.chapters.length === 1;
  const end = (n: number) => t[n - 1]!.end;
  const passage = (chapter: number, verse: number, to?: number) => ({
    book: book.number,
    from: { chapter, verse },
    to: { chapter, verse: to ?? verse },
  });

  // every reading, most likely first ("28" is 28 before 2 and 8, "316" 3 and 16 where there's no chapter 316); the first the Bible has wins
  const said = second && second.values[0]!.length === 1 ? second.values[0]![0]! : undefined;
  const readings: { chapter: number; verse?: number; to?: number; next: number }[] = [];
  // "verses 14" and words after, no more numbers: "verses one (through) four" run together into digits (one verse isn't "verses");
  // not "verses sixteen" (as said), nor digits a reading may yet add to ("verses 14" at its end)
  const runTogether =
    t[j]?.word === "verses" &&
    said !== undefined &&
    /^\d\d$/.test(t[k]!.word) &&
    Math.floor(said / 10) < said % 10 &&
    t[second!.next] !== undefined &&
    !numberAt(t, second!.next) &&
    !rangeEnd(t, second!.next, 999, said);
  // digits run together lose a chapter's first figure: "proverbs 620" in Proverbs 16 is 16:20
  const run = /^\d{3,4}$/.test(t[saidChapter ? i + 1 : i]?.word ?? "");
  for (const v of first.values) {
    if (
      v.length === 2 &&
      run &&
      reading &&
      reading > v[0]! &&
      String(reading).endsWith(String(v[0]!)) &&
      v[1]! <= verses(book, reading)
    )
      readings.push({ chapter: reading, verse: v[1]!, next: j });
    if (v.length === 2) readings.push({ chapter: v[0]!, verse: v[1]!, next: j });
    else if (said !== undefined) {
      if (runTogether)
        readings.push({
          chapter: v[0]!,
          verse: Math.floor(said / 10),
          to: said % 10,
          next: second!.next,
        });
      readings.push({ chapter: v[0]!, verse: said, next: second!.next });
      // "Psalm one nineteen" is 119, if 1:19 isn't in the Bible
      if (v[0]! < 10 && said >= 10 && said < 100)
        readings.push({ chapter: v[0]! * 100 + said, next: second!.next });
    }
    // a number after that isn't its verse: not a chapter alone either ("John twenty five one")
    else readings.push({ chapter: v[0]!, next: j });
  }
  for (const r of readings) {
    if (r.verse === undefined) {
      // a book and chapter ("Psalm twenty three"); in a one-chapter book, the verse ("Jude three")
      if (oneChapter && !saidChapter && r.chapter >= 1 && r.chapter <= verses(book, 1))
        return {
          heard: { passage: passage(1, r.chapter), end: end(r.next), kind: "reference" },
          next: r.next,
        };
      if (!verses(book, r.chapter) || oneChapter) continue;
      // a chapter there is, but said where it may be just words ("Mark 11 people"): nothing, not 1:1
      if (!(saidChapter || chapterAlone)) return undefined;
      return {
        heard: {
          passage: {
            book: book.number,
            from: { chapter: r.chapter, verse: 1 },
            to: { chapter: r.chapter, verse: verses(book, r.chapter) },
          },
          end: end(r.next),
          kind: "chapter",
        },
        next: r.next,
      };
    }
    const count = verses(book, r.chapter);
    if (!count || r.verse < 1 || r.verse > count) continue;
    if (r.to !== undefined && r.to > count) continue;
    const to =
      r.to !== undefined ? { verse: r.to, next: r.next } : rangeEnd(t, r.next, count, r.verse);
    return {
      heard: {
        passage: passage(r.chapter, r.verse, to?.verse),
        end: end(to?.next ?? r.next),
        kind: "reference",
      },
      next: to?.next ?? r.next,
    };
  }
  return undefined;
}
