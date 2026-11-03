import { describe, expect, it } from "vitest";
import { Following, READING_GAP } from "../src/following.ts";

// 2 Peter 1:1-4, as the King James has it, and as a preacher read it (my3bc.com, "Partakers of the Divine Nature of God")
const KJV = [
  "Simon Peter, a servant and an apostle of Jesus Christ, to them that have obtained like precious faith with us through the righteousness of God and our Saviour Jesus Christ:",
  "Grace and peace be multiplied unto you through the knowledge of God, and of Jesus our Lord,",
  "According as his divine power hath given unto us all things that pertain unto life and godliness, through the knowledge of him that hath called us to glory and virtue:",
  "Whereby are given unto us exceeding great and precious promises: that by these ye might be partakers of the divine nature, having escaped the corruption that is in the world through lust.",
].map((t) => [t]);

/** What a follower said, hearing these (text, seconds) in turn: the verse it moved to, and when. */
function follow(heard: [string, number][], verses = KJV, ahead = false) {
  const f = new Following(verses, 0, 0);
  f.ahead = ahead;
  return heard.flatMap(([text, at]) => {
    const moved = f.hear(text, at);
    return moved === undefined ? [] : [[moved, at]];
  });
}

describe("following the reading", () => {
  it("the 1B's pieces as they grew (early readings): each verse as it began", () => {
    expect(
      follow([
        ["verses one through four the bible says simon peter", 9],
        ["a servant and an apostle of jesus christ to them that have obtained", 15],
        ["the righteousness of god and our saviour jesus christ grace", 28],
        ["the righteousness of god and our saviour jesus christ grace and peace be multiplied", 30],
        ["grace and peace be multiplied unto you through the knowledge of god and of jesus our lord according as his", 36],
        ["hath given unto us all things that pertain unto life and godliness", 41],
        ["through the knowledge of him that hath called us to glory and virtue whereby are given", 48],
        ["that by these ye might be partakers of the divine nature", 57],
      ]),
    ).toEqual([
      [1, 30],
      [2, 36],
      [3, 48],
    ]);
  });

  it("Nemotron's sentences, misheard words and all", () => {
    expect(
      follow([
        ["And our Saviour Jesus Christ", 26],
        ["Peace be multiplied", 29.8],
        ["Peace be multiplied unto you", 30.2],
        ["The knowledge of God", 32],
        ["Jesus our Lord according as", 34.8],
        // "whereby are given unto us": in verse three too, so it says nothing
        ["Buy or given unto us", 49],
        ["Promises", 51],
        ["That by these ye might be", 54.5],
      ]),
    ).toEqual([
      [1, 29.8],
      [2, 34.8],
      [3, 54.5],
    ]);
  });

  it("a long piece read late, holding two verses' beginnings: on to the second", () => {
    expect(follow([["grace and peace be multiplied unto you through the knowledge of god and of jesus our lord according as his divine power", 3]])).toEqual([[2, 3]]);
  });

  it("only forward, a verse at a time, on words of the next verse that aren't of this one", () => {
    // "given unto us" is the third verse's and the fourth's: from the first, it's two ahead; from the third, in both
    expect(follow([["hath given unto us all things", 10]])).toEqual([]);
    const f = new Following(KJV, 2, 0);
    expect(f.hear("whereby are given unto us", 1)).toBe(3);
    const g = new Following(KJV, 2, 0);
    expect(g.hear("given unto us", 1)).toBeUndefined();
    // the last verse: nowhere further to go; the first again ("simon peter"): never back
    expect(new Following(KJV, 3, 0).hear("simon peter a servant and an apostle", 1)).toBeUndefined();
  });

  it("the sermon gone on past the reading: a phrase of the next verse in passing doesn't move it; the verse being read, heard again, does", () => {
    const f = new Following(KJV, 1, 0);
    expect(f.hear("multiplied unto you through the knowledge", 5)).toBeUndefined();
    // half a minute of other things, then "his divine power" in passing, again and again as a sentence grows
    expect(f.hear("we know that his divine power hath given", 5 + READING_GAP + 10)).toBeUndefined();
    expect(f.hear("we know that his divine power hath given unto us", 5 + READING_GAP + 11)).toBeUndefined();
    // back to reading: the second verse, then the third
    expect(f.hear("through the knowledge of god and of jesus our lord according as his", 60)).toBe(2);
  });

  it("in either of two Bibles: the screen shows one, the preacher reads another", () => {
    const both = [
      ["Ako si Simon Pedro, alagad ug apostol ni Jesu-Cristo", KJV[0]![0]!],
      ["Ang grasya ug kalinaw madugangan unta kaninyo", KJV[1]![0]!],
    ];
    expect(follow([["ang grasya ug kalinaw madugangan", 3]], both)).toEqual([[1, 3]]);
    expect(follow([["grace and peace be multiplied", 3]], both)).toEqual([[1, 3]]);
  });

  describe("ahead: on to the next verse as one ends", () => {
    it("the 1B's pieces: the second verse up as the first ends, not once the second's words are heard", () => {
      const pieces: [string, number][] = [
        ["verses one through four the bible says simon peter", 9],
        ["a servant and an apostle of jesus christ to them that have obtained", 15],
        ["the righteousness of god and our saviour jesus christ", 27],
        ["the righteousness of god and our saviour jesus christ grace and peace be multiplied", 30],
        ["grace and peace be multiplied unto you through the knowledge of god and of jesus our lord", 35],
        ["hath given unto us all things that pertain unto life and godliness", 41],
        ["through the knowledge of him that hath called us to glory and virtue", 47],
        ["whereby are given unto us exceeding great and precious promises", 50],
      ];
      expect(follow(pieces, KJV, true)).toEqual([
        [1, 27],
        [2, 35],
        [3, 47],
      ]);
      // without it, as before
      expect(follow(pieces)).toEqual([
        [1, 30],
        [2, 41],
        [3, 50],
      ]);
    });

    it("not on its ending heard alone (quoted), nor after a pause until the verse is read again", () => {
      const f = new Following(KJV, 0, 0);
      f.ahead = true;
      expect(f.hear("as he says our saviour jesus christ", 5)).toBeUndefined();
      const g = new Following(KJV, 0, 0);
      g.ahead = true;
      expect(g.hear("simon peter a servant and an apostle", 2)).toBeUndefined();
      // the sermon goes on; minutes later its ending in passing
      expect(g.hear("through the righteousness of god and our saviour jesus christ", 2 + READING_GAP + 60)).toBeUndefined();
      // read again from its beginning: then its ending moves it on
      expect(g.hear("to them that have obtained like precious faith with us", 2 + READING_GAP + 70)).toBeUndefined();
      expect(g.hear("through the righteousness of god and our saviour jesus christ", 2 + READING_GAP + 75)).toBe(1);
    });

    it("one verse at a time, not past the last, and not on an ending the verse before has too", () => {
      const same = ["the lord is my light and he shall lead me in the end of all days", "the people shall see his glory in the end of all days", "and the earth shall rejoice"].map((t) => [t]);
      const f = new Following(same, 0, 0);
      f.ahead = true;
      expect(f.hear("the lord is my light and he shall lead me", 1)).toBeUndefined();
      expect(f.hear("the lord is my light and he shall lead me in the end of all days", 3)).toBe(1);
      // the same words again (a second model): the second verse's ending is the first's too, so it says nothing
      expect(f.hear("the lord is my light and he shall lead me in the end of all days", 3.5)).toBeUndefined();
      const last = new Following(KJV, 3, 0);
      last.ahead = true;
      expect(last.hear("whereby are given unto us exceeding great and precious promises", 1)).toBeUndefined();
      expect(last.hear("having escaped the corruption that is in the world through lust", 3)).toBeUndefined();
    });
  });
});
