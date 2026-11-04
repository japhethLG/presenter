import { describe, expect, it } from "vitest";
import {
  BOOK_NAMES,
  findSpoken,
  formatRef,
  parsePassage,
  passageRef,
  type BibleBook,
  type HeardContext,
} from "../src/index.ts";
import { KJV_VERSES } from "./fixtures/kjvVerses.ts";

const books: BibleBook[] = KJV_VERSES.map((chapters, i) => ({
  number: i + 1,
  name: BOOK_NAMES.en![i]![0],
  abbrev: BOOK_NAMES.en![i]![1],
  chapters,
}));

/** What was heard, as "John 3:16", "John 3:16-18", or "Psalms 23" for a chapter. */
function heard(text: string, context?: HeardContext): string[] {
  return findSpoken(text, books, context).heard.map(({ passage: p }) => {
    const from = formatRef({ book: p.book, ...p.from }, books);
    if (
      p.from.verse === 1 &&
      p.to.verse === books[p.book - 1]!.chapters[p.from.chapter - 1] &&
      p.from.chapter === p.to.chapter
    )
      return from.replace(/:1$/, "");
    return p.to.verse === p.from.verse ? from : `${from}-${p.to.verse}`;
  });
}

describe("references in speech", () => {
  it('a passage announced as recognition ran it together (a preacher, read fast: "second peter chapter one verses one through four")', () => {
    // "seond": a letter off; "verses 14" and nothing more: one through four
    expect(heard("seond peter chapter 1 verses 14 simon peter a servant")).toEqual([
      "2 Peter 1:1-4",
    ]);
    expect(heard("second peter chapter one verses one through four")).toEqual(["2 Peter 1:1-4"]);
    // one verse, or a range said in full: as said
    expect(heard("second peter chapter one verse 14")).toEqual(["2 Peter 1:14"]);
    expect(heard("second peter chapter one verses 14 and 15")).toEqual(["2 Peter 1:14-15"]);
    // as said in words, or digits at the end of what's heard so far (a reading may yet add "and 15"): the verse
    expect(heard("second peter chapter one verses sixteen he says")).toEqual(["2 Peter 1:16"]);
    expect(heard("second peter chapter one verses 14")).toEqual(["2 Peter 1:14"]);
    // four to one isn't a range, and there's no 1:41
    expect(heard("second peter chapter one verses 41")).toEqual([]);
  });

  it("a book with others of its name, without its number: the one being read, else the first", () => {
    expect(heard("peter chapter one verse three", { book: 61, chapter: 1 })).toEqual([
      "2 Peter 1:3",
    ]);
    expect(heard("peter chapter one verse three")).toEqual(["1 Peter 1:3"]);
    expect(heard("corinthians thirteen four", { book: 47, chapter: 5 })).toEqual([
      "2 Corinthians 13:4",
    ]);
    // John is the gospel, whatever epistle is being read
    expect(heard("john three sixteen", { book: 62, chapter: 1 })).toEqual(["John 3:16"]);
  });

  it("hears English, as recognition writes it", () => {
    expect(
      heard(
        "please turn with me to the gospel of john chapter three verse sixteen for god so loved the world",
      ),
    ).toEqual(["John 3:16"]);
    expect(heard("and in first corinthians thirteen four love is patient")).toEqual([
      "1 Corinthians 13:4",
    ]);
    expect(heard("romans eight twenty eight")).toEqual(["Romans 8:28"]);
    expect(heard("psalm one hundred nineteen verse one hundred five")).toEqual(["Psalms 119:105"]);
    expect(heard("let's read psalm twenty three")).toEqual(["Psalms 23"]);
    expect(heard("proverbs three thirteen through eighteen")).toEqual(["Proverbs 3:13-18"]);
    expect(heard("second timothy three sixteen and first john one nine")).toEqual([
      "2 Timothy 3:16",
      "1 John 1:9",
    ]);
    expect(heard("jude three")).toEqual(["Jude 1:3"]);
  });

  it("hears digits, with or without the colon", () => {
    expect(heard("john 3:16")).toEqual(["John 3:16"]);
    expect(heard("john 3 16")).toEqual(["John 3:16"]);
    expect(heard("john 316")).toEqual(["John 3:16"]);
    expect(heard("psalm 119 105")).toEqual(["Psalms 119:105"]);
    // a whole number is a chapter, where the book has it; split where it hasn't
    expect(heard("proverbs chapter 14")).toEqual(["Proverbs 14"]);
    expect(heard("turn to proverbs 28")).toEqual(["Proverbs 28"]);
    expect(heard("proverbs 1620")).toEqual(["Proverbs 16:20"]);
    expect(heard("mark 11 people came")).toEqual([]);
    // as Whisper writes them: capitals, punctuation, digits, ranges with a dash
    expect(heard("Turn with me to Romans 8:28-30.")).toEqual(["Romans 8:28-30"]);
    expect(heard("John 3:16–18, the Gospel.")).toEqual(["John 3:16-18"]);
    expect(heard("And in First Corinthians 13:4, love is patient.")).toEqual([
      "1 Corinthians 13:4",
    ]);
    expect(heard("Psalm 119, verse 105.")).toEqual(["Psalms 119:105"]);
    expect(heard("in 1 John 1:9 we read")).toEqual(["1 John 1:9"]);
    expect(heard("we have 3 - 4 people")).toEqual([]);
    // a number recognition wrote twice, digits and word
    expect(heard("first peter 1 verse 1eight")).toEqual(["1 Peter 1:8"]);
  });

  it("hears Cebuano: Spanish numbers, its own, and the books' Cebuano names", () => {
    expect(heard("ablihi ang inyong biblia sa juan kapitulo tres bersikulo disisais")).toEqual([
      "John 3:16",
    ]);
    expect(heard("atong basahon ang salmo kapitulo baynte tres")).toEqual(["Psalms 23"]);
    expect(heard("sa roma otso bersikulo baynte otso")).toEqual(["Romans 8:28"]);
    expect(heard("karon adto ta sa lukas tres bersikulo kwatro")).toEqual(["Luke 3:4"]);
    expect(heard("sa genesis kapitulo usa bersikulo usa")).toEqual(["Genesis 1:1"]);
    expect(heard("basaha ang una nga corinto kapitulo trese bersikulo kwatro")).toEqual([
      "1 Corinthians 13:4",
    ]);
    expect(heard("sa mga taga-efeso dos otso hangtod nuwebe")).toEqual(["Ephesians 2:8-9"]);
    expect(heard("mateo napulog unom bersikulo baynte kwatro")).toEqual(["Matthew 16:24"]);
  });

  it("forgives a letter wrong", () => {
    expect(heard("katong basahon ang salmo kapitulo beinty tres")).toEqual(["Psalms 23"]);
    expect(heard("juan kapitulo tres berso dicisais")).toEqual(["John 3:16"]);
    expect(heard("first corintheans thirteen four")).toEqual(["1 Corinthians 13:4"]);
    // as recognition hears Cebuano: l for r, u for w
    expect(heard("una nga korinto kapitulo trese belsikulo kuato")).toEqual(["1 Corinthians 13:4"]);
    // but a word must begin as the one it's taken for
    expect(heard("psalms one fifteen and else even")).toEqual(["Psalms 115"]);
    expect(heard("katong basahon ang sarmo kapitulo baynty tres")).toEqual(["Psalms 23"]);
  });

  it("hears a verse alone as one of the passage being read", () => {
    const { heard: found, context } = findSpoken("our text is proverbs three thirteen", books);
    expect(found).toHaveLength(1);
    expect(heard("now look at verse fourteen", context)).toEqual(["Proverbs 3:14"]);
    expect(heard("verses fifteen to seventeen", context)).toEqual(["Proverbs 3:15-17"]);
    expect(heard("okay second corinthians chapter eight verse two to verse four")).toEqual([
      "2 Corinthians 8:2-4",
    ]);
    expect(heard("sa bersikulo disiotso", context)).toEqual(["Proverbs 3:18"]);
    expect(heard("then chapter four", context)).toEqual(["Proverbs 4"]);
    // "verse N of chapter M": that chapter's, not the one being read (1 Peter 3 read: "verse twelve of chapter two", 1 Peter 2:12)
    expect(heard("notice what he says in verse twelve of chapter two again", context)).toEqual([
      "Proverbs 2:12",
    ]);
    expect(findSpoken("in verse 12 of chapter 2", books, context).context).toEqual({
      book: 20,
      chapter: 2,
    });
    expect(heard("notice what he says in verse 12 of chapter 2w again", context)).toEqual([
      "Proverbs 2:12",
    ]);
    // "verses one through seven" as the 1B ran it together: 1-7, not 17 (2 Samuel 23, "The Lord Spake By Me"); "verses 17" at a reading's end may yet go on
    expect(
      heard("our text is verse 2 but we'll read verses 17 when we do read it", context),
    ).toEqual(["Proverbs 3:2", "Proverbs 3:1-7"]);
    expect(heard("we'll read verses 17", context)).toEqual(["Proverbs 3:17"]);
    // recognition's slips (a sermon, docs/roadmap.md 9): "16:20" with its first figure lost, "eight" run into "and", "says" isn't "sais"
    const sixteen = findSpoken(
      "turn with me to proverbs chapter 16 and look at verse 20",
      books,
    ).context;
    expect(heard("extend mercy to the poor and then this proverbs 620", sixteen)).toEqual([
      "Proverbs 16:20",
    ]);
    expect(heard("proverbs 620")).toEqual(["Proverbs 6:20"]);
    expect(heard("proverbs twenty eightand look at verse 1fourteen")).toEqual([
      "Proverbs 28",
      "Proverbs 28:14",
    ]);
    // a figure and a misspelt word for one number: "1tirteen", "1eigten"
    expect(heard("proverb chapter three verse 1tirteen says")).toEqual(["Proverbs 3:13"]);
    expect(heard("but in ecclesiasities one verse 1eigten he said")).toEqual(["Ecclesiastes 1:18"]);
    expect(heard("turn to Proverbs twenty-eight and look at verse fourteen", sixteen)).toEqual([
      "Proverbs 28",
      "Proverbs 28:14",
    ]);
    // a book named, its number not heard: its verse isn't the last passage's
    const hebrews = findSpoken("hebrews eleven six", books).context;
    expect(heard("turn to proverbs twenty-ate and look at verse fourteen", hebrews)).toEqual([]);
    expect(
      heard("one more thing proverbs twentynine eihteen proverbs chapter twentynine verse eigteen"),
    ).toEqual(["Proverbs 29:18", "Proverbs 29:18"]);
    expect(
      heard("listen to what psalm 115 says i'm going to read it to you verses 12 and 13"),
    ).toEqual(["Psalms 115", "Psalms 115:12-13"]);
    // without a passage, "verse fourteen" is nothing
    expect(heard("now look at verse fourteen")).toEqual([]);
    // "and verse" after the chapter: one reference
    expect(heard("acts chapter 16 and verse 4 and 5")).toEqual(["Acts 16:4-5"]);
    expect(heard("acts 16 and verse 4")).toEqual(["Acts 16:4"]);
    expect(heard("john 3 and 4")).toEqual([]);
    // "Acts" as the models wrote it (synthesised voices): before "chapter" only
    expect(heard("ax chapter 16ixteen and verse four and five")).toEqual(["Acts 16:4-5"]);
    expect(heard("exchapter 16 ind verse four and 5ive")).toEqual(["Acts 16", "Acts 16:4-5"]);
    expect(heard("xchapter sixteen and verse four and five")).toEqual(["Acts 16:4-5"]);
    expect(heard("tacts chapter sixteen and verse four and five")).toEqual(["Acts 16:4-5"]);
    expect(heard("lets turn to acts chapter 1sixtee and verse four and five")).toEqual([
      "Acts 16:4-5",
    ]);
    expect(heard("look at chapter three")).toEqual([]);
    expect(heard("an ax for the tree")).toEqual([]);
    // another chapter said before it, its book lost ("Luke sixteen verse ten" without "Luke"): not this chapter's verse
    const matthew = findSpoken("matthew six thirty three", books).context;
    expect(heard("sixteen verse ten", matthew)).toEqual([]);
    expect(heard("look sixteen verse ten", matthew)).toEqual([]);
    // this chapter said again: its verse
    expect(heard("six verse ten", matthew)).toEqual(["Matthew 6:10"]);
    // a reference's own verse before it: "John three sixteen, verse seventeen"
    expect(heard("john three sixteen verse seventeen", matthew)).toEqual([
      "John 3:16",
      "John 3:17",
    ]);
  });

  it("doesn't take everyday words for books", () => {
    expect(heard("mark my words")).toEqual([]);
    expect(heard("mark one thing")).toEqual([]);
    expect(heard("he lost his job two years ago")).toEqual([]);
    expect(heard("john said one thing")).toEqual([]);
    expect(heard("the acts of kindness")).toEqual([]);
    expect(heard("in the numbers")).toEqual([]);
    // but with "chapter", or a verse, they are
    expect(heard("mark chapter one")).toEqual(["Mark 1"]);
    expect(heard("mark one one")).toEqual(["Mark 1:1"]);
  });

  it("only hears chapters and verses the Bible has", () => {
    expect(heard("john twenty five one")).toEqual([]);
    expect(heard("genesis one forty")).toEqual([]);
    // "one nineteen" is 119 where 1:19 isn't
    expect(heard("psalm one nineteen")).toEqual(["Psalms 119"]);
    expect(heard("jude thirty")).toEqual([]);
  });

  it("says where each was heard", () => {
    const text = "Today, John 3:16. Then Romans eight twenty eight!";
    const found = findSpoken(text, books).heard;
    expect(found.map((h) => text.slice(h.start, h.end))).toEqual([
      "John 3:16",
      "Romans eight twenty eight",
    ]);
  });

  it("writes what it heard as a reference the app reads back, in English and Cebuano Bibles", () => {
    const cebuano: BibleBook[] = KJV_VERSES.map((chapters, i) => ({
      number: i + 1,
      name: BOOK_NAMES.ceb![i]![0],
      abbrev: BOOK_NAMES.ceb![i]![1],
      chapters,
    }));
    for (const bible of [books, cebuano])
      for (const text of [
        "john three sixteen",
        "psalm twenty three",
        "una nga hari tres kwatro",
        "song of solomon two one",
        "proverbs three thirteen to eighteen",
        "jude three",
      ]) {
        const [h] = findSpoken(text, bible).heard;
        const ref = passageRef(h!.passage, bible);
        expect(parsePassage(ref, bible), ref).toEqual(h!.passage);
      }
    expect(
      passageRef(findSpoken("una nga hari tres kwatro", cebuano).heard[0]!.passage, cebuano),
    ).toBe("1 Mga Hari 3:4");
    expect(passageRef(findSpoken("psalm twenty three", cebuano).heard[0]!.passage, cebuano)).toBe(
      "Mga Salmo 23",
    );
    expect(
      passageRef(findSpoken("song of solomon two one", cebuano).heard[0]!.passage, cebuano),
    ).toBe("Ang Awit ni Salomon 2:1");
  });
});
