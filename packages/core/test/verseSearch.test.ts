import { describe, expect, it } from "vitest";
import { VerseSearch } from "../src/verseSearch.ts";

const verses = [
  {
    book: 60,
    chapter: 2,
    verse: 11,
    text: "Dearly beloved, I beseech you as strangers and pilgrims, abstain from fleshly lusts, which war against the soul;",
  },
  {
    book: 60,
    chapter: 2,
    verse: 12,
    text: "Having your conversation honest among the Gentiles: that, whereas they speak against you as evildoers…",
  },
  {
    book: 50,
    chapter: 1,
    verse: 27,
    text: "Only let your conversation be as it becometh the gospel of Christ: that whether I come and see you…",
  },
  {
    book: 43,
    chapter: 3,
    verse: 16,
    text: "Kay gihigugma pag-ayo sa Dios ang kalibutan, nga tungod niini gihatag niya ang iyang bugtong nga Anak…",
  },
];
const found = (q: string) =>
  new VerseSearch(verses)
    .find(q)
    .found.map(
      (f) => `${f.verse.book} ${f.verse.chapter}:${f.verse.verse}${f.phrase ? " (phrase)" : ""}`,
    );

describe("searching verses by their words", () => {
  it("every word typed, the phrase first, then the Bible's order", () => {
    expect(found("conversation honest")).toEqual(["60 2:12 (phrase)"]);
    // both have "your conversation": the phrase in each
    expect(found("your conversation")).toEqual(["60 2:12 (phrase)", "50 1:27 (phrase)"]);
    // the words, not in a row: Philippians after the phrase
    expect(found("conversation you")).toEqual(["60 2:12", "50 1:27"]);
  });

  it("the last word still being typed; accents, case and punctuation don't count", () => {
    expect(found("having your conv")).toEqual(["60 2:12 (phrase)"]);
    expect(found("GENTILES: that")).toEqual(["60 2:12 (phrase)"]);
    expect(found("gihigugma pag ayo")).toEqual(["43 3:16 (phrase)"]);
    expect(found("dIós")).toEqual(["43 3:16 (phrase)"]);
  });

  it("a word must be whole, except the last; nothing typed finds nothing", () => {
    expect(found("conv honest")).toEqual([]);
    expect(found("   ")).toEqual([]);
    expect(new VerseSearch(verses).find("you", 1)).toMatchObject({
      total: 3,
      found: [{ verse: { verse: 11 } }],
    });
  });
});
