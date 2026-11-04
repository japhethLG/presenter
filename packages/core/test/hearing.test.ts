import { describe, expect, it } from "vitest";
import {
  BOOK_NAMES,
  formatRef,
  Hearing,
  VerseIndex,
  type BibleBook,
  type Suggestion,
} from "../src/index.ts";
import { KJV_SOME } from "./fixtures/kjvSome.ts";
import { KJV_VERSES } from "./fixtures/kjvVerses.ts";

const books: BibleBook[] = KJV_VERSES.map((chapters, i) => ({
  number: i + 1,
  name: BOOK_NAMES.en![i]![0],
  abbrev: BOOK_NAMES.en![i]![1],
  chapters,
}));
const index = new VerseIndex(KJV_SOME);

const ref = (s: Suggestion) => {
  const p = s.passage;
  const from = formatRef({ book: p.book, ...p.from }, books);
  return `${s.kind} ${p.to.verse === p.from.verse ? from : `${from}-${p.to.verse}`}`;
};
const quoted = (text: string) =>
  index.find(text).map((q) => formatRef(q.ref, books) + (q.to ? `-${q.to}` : ""));

describe("verses quoted", () => {
  it("finds a verse by its words, as recognition writes them", () => {
    expect(
      quoted("happy is the man that findeth wisdom and the man that getteth understanding"),
    ).toEqual(["Proverbs 3:13"]);
    // a word misheard ("angre") costs a run of three, not the match
    expect(
      quoted("and verse thirteen says he will bless them that fear the lord both small angre"),
    ).toEqual(["Psalms 115:13"]);
    expect(quoted("for in much wisdom is much grief okay which one is it")).toEqual([
      "Ecclesiastes 1:18",
    ]);
    // "everyone", as said, is the KJV's "every one"
    expect(quoted("and he says happy is everyone that retaineth her")).toEqual(["Proverbs 3:18"]);
  });

  it("makes one range of verses quoted on", () => {
    expect(
      quoted(
        "for god so loved the world that he gave his only begotten son for god sent not his son into the world to condemn the world",
      ),
    ).toEqual(["John 3:16-17"]);
  });

  it("doesn't take common words for a verse", () => {
    expect(quoted("the fear of the lord and the lord is good")).toEqual([]);
    expect(quoted("and it came to pass that he said unto them")).toEqual([]);
    expect(quoted("the man that")).toEqual([]);
  });

  it('takes a quote less sure of its verse after "the Bible says"', () => {
    // every run of the quote is in four verses: 2.5 where 3 is wanted
    const texts = [
      "and the light of the morning shall rise upon them",
      ...["sun", "moon", "stars"].map((x) => `the light of the ${x}`),
      ...["come", "be", "pass"].map((x) => `of the morning shall ${x}`),
      ...["again", "early", "late"].map((x) => `morning shall rise ${x}`),
    ];
    const few = new VerseIndex(
      texts.map((text, i) => ({ book: 1, chapter: 1, verse: i + 1, text })),
    );
    const found = (text: string) => few.find(text).map((q) => q.ref.verse);
    expect(found("he lifted up the light of the morning shall rise")).toEqual([]);
    expect(found("the bible says the light of the morning shall rise")).toEqual([1]);
    expect(found("and ang bibliya nag-ingon, the light of the morning shall rise")).toEqual([1]);
  });
});

describe("hearing a sermon, piece by piece", () => {
  it("hears a reference cut between two pieces, once", () => {
    const h = new Hearing(books, index);
    expect(h.add("turn with me to john chapter", 0).map(ref)).toEqual([]);
    expect(h.add("three verse sixteen for god so loved the world", 5).map(ref)).toEqual([
      "reference John 3:16",
    ]);
    // the quote that follows is the same verse, suggested already
    expect(h.add("that he gave his only begotten son", 10).map(ref)).toEqual([]);
  });

  it("takes the passage being read from a quote", () => {
    const h = new Hearing(books, index);
    expect(
      h
        .add("happy is the man that findeth wisdom and the man that getteth understanding", 4)
        .map(ref),
    ).toEqual(["quote Proverbs 3:13"]);
    expect(h.add("look at verse eighteen in the same chapter", 16).map(ref)).toEqual([
      "verse Proverbs 3:18",
    ]);
  });

  it("forgets the passage heard after twenty minutes, and suggests again after two", () => {
    const h = new Hearing(books, index);
    expect(h.add("proverbs chapter fourteen look at verse twenty one", 794).map(ref)).toEqual([
      "chapter Proverbs 14:1-35",
      "verse Proverbs 14:21",
    ]);
    // 25 minutes on, "verse thirteen" isn't Proverbs 14's
    expect(h.add("and verse thirteen says", 2323).map(ref)).toEqual([]);
    expect(h.add("proverbs fourteen twenty one", 2330).map(ref)).toEqual([
      "reference Proverbs 14:21",
    ]);
    expect(h.add("again proverbs fourteen twenty one", 2340).map(ref)).toEqual([]);
  });

  it("suggests a verse again within two minutes once another came since: it may be off the screen", () => {
    const h = new Hearing(books, index);
    // "Honest Conversation": 2:12 named, "let's begin with verse eleven", then 2:12 quoted
    expect(
      h
        .add(
          "proverbs chapter fourteen verse twenty one is our text but let's begin with verse twenty",
          0,
        )
        .map(ref),
    ).toEqual(["reference Proverbs 14:21", "verse Proverbs 14:20"]);
    expect(h.add("now look at verse twenty one", 40).map(ref)).toEqual(["verse Proverbs 14:21"]);
    // the last one suggested, said again within two minutes: not again
    expect(h.add("verse twenty one", 70).map(ref)).toEqual([]);
    expect(h.add("back to verse twenty", 90).map(ref)).toEqual(["verse Proverbs 14:20"]);
    expect(h.add("now look at verse twenty one", 100).map(ref)).toEqual(["verse Proverbs 14:21"]);
    // within half a minute, not even after another
    expect(h.add("verse twenty", 110).map(ref)).toEqual([]);
  });

  it("suggests from a piece read early, and not again when it ends", () => {
    const h = new Hearing(books, index);
    expect(h.add("turn with me to romans", 0, false).map(ref)).toEqual([]);
    expect(h.add("turn with me to romans eight twenty eight", 0, false).map(ref)).toEqual([
      "reference Romans 8:28",
    ]);
    expect(h.add("turn with me to romans eight twenty eight and we know", 0).map(ref)).toEqual([]);
    // the finished piece is the one read with the next
    expect(h.add("verse twenty nine", 9).map(ref)).toEqual(["verse Romans 8:29"]);
  });

  it("takes the passage the operator shows", () => {
    const h = new Hearing(books);
    h.reading({ book: 19, chapter: 23 }, 0);
    expect(h.add("verse two", 30).map(ref)).toEqual(["verse Psalms 23:2"]);
  });

  it("keeps the passage shown however long it's shown, until another is said", () => {
    const h = new Hearing(books, index);
    h.reading({ book: 44, chapter: 14 }, 0);
    // twenty minutes on, still shown: Acts 14
    expect(h.add("and look at verse four", 1200).map(ref)).toEqual(["verse Acts 14:4"]);
    // a verse quoted meanwhile (its words heard) doesn't take its place
    expect(
      h
        .add("happy is the man that findeth wisdom and the man that getteth understanding", 1300)
        .map(ref),
    ).toEqual(["quote Proverbs 3:13"]);
    expect(h.add("now verse five", 1400).map(ref)).toEqual(["verse Acts 14:5"]);
    // a reference said does
    expect(h.add("turn to john three sixteen", 1500).map(ref)).toEqual(["reference John 3:16"]);
    expect(h.add("verse seventeen", 1510).map(ref)).toEqual(["verse John 3:17"]);
    // and once that's forgotten, the passage shown is left
    expect(h.add("verse six", 2800).map(ref)).toEqual(["verse Acts 14:6"]);
  });

  it("takes a chapter named over the passage shown before, its verse said a while later", () => {
    const h = new Hearing(books, index);
    h.reading({ book: 44, chapter: 14 }, 0);
    // the book and chapter first (autopilot never shows a chapter: Acts 14 stays on the screen)
    expect(h.add("so turn with me to romans chapter eight", 60).map(ref)).toEqual([
      "chapter Romans 8:1-39",
    ]);
    // ten minutes of preaching, then the verse alone
    expect(h.add("and look at what verse twenty eight says", 660).map(ref)).toEqual([
      "verse Romans 8:28",
    ]);
    // a song shown meanwhile doesn't take it away
    const g = new Hearing(books, index);
    g.reading({ book: 44, chapter: 14 }, 0);
    g.add("turn with me to romans chapter eight", 60);
    g.reading({ book: 44, chapter: 14 }, 90);
    g.reading(undefined, 120);
    expect(g.add("verse twenty eight", 600).map(ref)).toEqual(["verse Romans 8:28"]);
    // the screen cleared with nothing named since: no passage is being read
    const k = new Hearing(books, index);
    k.reading({ book: 44, chapter: 14 }, 0);
    k.reading(undefined, 30);
    expect(k.add("verse four", 60).map(ref)).toEqual([]);
  });
});
