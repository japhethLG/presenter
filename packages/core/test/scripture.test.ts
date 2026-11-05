// Reading a typed reference, and completing what is typed (scripture.ts, complete.ts).
import { describe, expect, it } from "vitest";
import {
  type BibleBook,
  BOOK_NAMES,
  completeBook,
  completeTitle,
  completionOf,
  parsePassage,
  passageRef,
} from "../src/index.ts";

/** The 66 books in English, each 50 chapters of 30 verses but the one-chapter books. */
const ONE_CHAPTER = new Set([31, 57, 63, 64, 65]);
const books: BibleBook[] = BOOK_NAMES.en!.map(([name, abbrev], i) => ({
  number: i + 1,
  name,
  abbrev,
  chapters: ONE_CHAPTER.has(i + 1) ? [25] : Array(50).fill(30),
}));
const read = (text: string) => {
  const p = parsePassage(text, books);
  return p && passageRef(p, books);
};

describe("parsePassage", () => {
  it.each([
    ["John 3:16", "John 3:16"],
    ["jn 3:16-18", "John 3:16-18"],
    ["Ps 23", "Psalms 23"],
    ["Ruth 1:22-2:3", "Ruth 1:22-2:3"],
    ["Jude 3", "Jude 1:3"],
    ["Jude 3-5", "Jude 1:3-5"],
    ["jhn 3", "John 3"],
    ["jo 3:16", "John 3:16"],
  ])("reads %s as before", (text, ref) => expect(read(text)).toBe(ref));

  it.each([
    ["genesis 1 1", "Genesis 1:1"],
    ["gen 1.1", "Genesis 1:1"],
    ["gen 1,1", "Genesis 1:1"],
    ["gen 1;1", "Genesis 1:1"],
    ["jn 3 16-18", "John 3:16-18"],
    ["jn 3 16 - 18", "John 3:16-18"],
    ["jn 3 16 18", "John 3:16-18"],
    ["jn 3:16–18", "John 3:16-18"],
    ["rom 8 28 to 30", "Romans 8:28-30"],
    ["ps 23 v 4", "Psalms 23:4"],
    ["ps 23v4", "Psalms 23:4"],
    ["John chapter 3 verse 16", "John 3:16"],
    ["1 cor 13 4", "1 Corinthians 13:4"],
    ["1co 13.4-7", "1 Corinthians 13:4-7"],
    ["gen 1 3-2 4", "Genesis 1:3-2:4"],
  ])("reads %s, a space or another mark between chapter and verse", (text, ref) =>
    expect(read(text)).toBe(ref),
  );

  it.each([
    ["genisis 1 1", "Genesis 1:1"],
    ["mathew 5 3", "Matthew 5:3"],
    ["revelations 21", "Revelation 21"],
    ["phillipians 4 13", "Philippians 4:13"],
  ])("reads %s: a book's name a letter or two wrong", (text, ref) => expect(read(text)).toBe(ref));

  it.each(["love one another", "1 1", "jn 3:16-", "jn 3 16 x", "gen 1 1 - 2 3 4", "jn 3:18-16"])(
    "doesn't read %s",
    (text) => expect(read(text)).toBeUndefined(),
  );
});

describe("completion", () => {
  it("adds what a candidate has after the typed letters, without case or accents", () => {
    expect(completionOf("gen", "Genesis")).toBe("esis");
    expect(completionOf("1co", "1 Corinthians")).toBe("rinthians");
    expect(completionOf("cafe", "Café du Monde")).toBe(" du Monde");
    expect(completionOf("john", "John")).toBeUndefined();
    expect(completionOf("jhn", "John")).toBeUndefined();
  });

  it("completes a book, the one most often read when several begin so", () => {
    expect(completeBook("gen", books)).toBe("Genesis");
    expect(completeBook("jo", books)).toBe("John");
    expect(completeBook("job", books)).toBeUndefined(); // a whole name: nothing to add
    expect(completeBook("ph", books)).toBe("Philippians");
    expect(completeBook("1 co", books)).toBe("1 Corinthians");
    expect(completeBook("gen 1", books)).toBeUndefined();
    expect(completeBook("", books)).toBeUndefined();
  });

  it("completes a book of another language's Bible, by its own name or the English one", () => {
    const ceb = books.map((b) => (b.number === 19 ? { ...b, name: "Mga Salmo" } : b));
    expect(completeBook("sal", ceb)).toBe("Salmo");
    expect(completeBook("mga s", ceb)).toBe("Mga Salmo");
    expect(completeBook("psa", ceb)).toBe("Psalms");
  });

  it("completes a song's title: the shortest that begins so", () => {
    const titles = ["Amazing Grace (My Chains Are Gone)", "Amazing Grace", "A Mighty Fortress"];
    expect(completeTitle("amaz", titles)).toBe("Amazing Grace");
    expect(completeTitle("a m", titles)).toBe("A Mighty Fortress");
    expect(completeTitle("a", titles)).toBeUndefined();
    expect(completeTitle("zz", titles)).toBeUndefined();
  });
});
