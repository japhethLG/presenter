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
  it("read on past the passage (1 Peter 2:11 up, 12 read next): the next verse's own words move it there, its ending never does", () => {
    // 1 Peter 2:11 on the screen ("let's begin reading with verse eleven"), 12 and 13 after it; Nemotron's sentences ("Honest Conversation")
    const verses = [
      "Dearly beloved, I beseech you as strangers and pilgrims, abstain from fleshly lusts, which war against the soul;",
      "Having your conversation honest among the Gentiles: that, whereas they speak against you as evildoers, they may by your good works, which they shall behold, glorify God in the day of visitation.",
      "Submit yourselves to every ordinance of man for the Lord's sake: whether it be to the king, as supreme;",
    ].map((t) => [t]);
    const read = (heard: [string, number][]) => {
      const f = new Following(verses, 0, 10, 1);
      f.ahead = true;
      return heard.flatMap(([text, at]) => {
        const moved = f.hear(text, at);
        return moved === undefined ? [] : [[moved, at]];
      });
    };
    expect(
      read([
        ["Dearly beloved I beseech you as strangers and pilgrims", 13],
        ["abstain from fleshly lust", 15],
        ["which war against the soul", 17],
        ["having your", 18.5],
        ["conversation honest among the Gentiles", 21],
      ]),
    ).toEqual([[1, 18.5]]);
    // verse 11 read to its end, then the preaching: ahead doesn't put 12 up
    expect(
      read([
        ["Dearly beloved I beseech you as strangers and pilgrims abstain from fleshly lust", 15],
        ["which war against the soul", 17],
        ["now the soul is what I want to talk about tonight", 20],
      ]),
    ).toEqual([]);
  });

  it("the 1B's pieces as they grew (early readings): each verse as it began", () => {
    expect(
      follow([
        ["verses one through four the bible says simon peter", 9],
        ["a servant and an apostle of jesus christ to them that have obtained", 15],
        ["the righteousness of god and our saviour jesus christ grace", 28],
        ["the righteousness of god and our saviour jesus christ grace and peace be multiplied", 30],
        [
          "grace and peace be multiplied unto you through the knowledge of god and of jesus our lord according as his",
          36,
        ],
        ["hath given unto us all things that pertain unto life and godliness", 41],
        [
          "through the knowledge of him that hath called us to glory and virtue whereby are given",
          48,
        ],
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
    expect(
      follow([
        [
          "grace and peace be multiplied unto you through the knowledge of god and of jesus our lord according as his divine power",
          3,
        ],
      ]),
    ).toEqual([[2, 3]]);
  });

  it("only forward, a verse at a time, on words of the next verse that aren't of this one", () => {
    // "given unto us" is the third verse's and the fourth's: from the first, it's two ahead; from the third, in both
    expect(follow([["hath given unto us all things", 10]])).toEqual([]);
    const f = new Following(KJV, 2, 0);
    expect(f.hear("whereby are given unto us", 1)).toBe(3);
    const g = new Following(KJV, 2, 0);
    expect(g.hear("given unto us", 1)).toBeUndefined();
    // the last verse: nowhere further to go; the first again ("simon peter"): never back
    expect(
      new Following(KJV, 3, 0).hear("simon peter a servant and an apostle", 1),
    ).toBeUndefined();
  });

  it("the sermon gone on past the reading: a phrase of the next verse in passing doesn't move it; the verse being read, heard again, does", () => {
    const f = new Following(KJV, 1, 0);
    expect(f.hear("multiplied unto you through the knowledge", 5)).toBeUndefined();
    // half a minute of other things, then "his divine power" in passing, again and again as a sentence grows
    expect(
      f.hear("we know that his divine power hath given", 5 + READING_GAP + 10),
    ).toBeUndefined();
    expect(
      f.hear("we know that his divine power hath given unto us", 5 + READING_GAP + 11),
    ).toBeUndefined();
    // back to reading: the second verse, then the third
    expect(f.hear("through the knowledge of god and of jesus our lord according as his", 60)).toBe(
      2,
    );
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
        [
          "grace and peace be multiplied unto you through the knowledge of god and of jesus our lord",
          35,
        ],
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
      expect(
        g.hear(
          "through the righteousness of god and our saviour jesus christ",
          2 + READING_GAP + 60,
        ),
      ).toBeUndefined();
      // read again from its beginning: then its ending moves it on
      expect(
        g.hear("to them that have obtained like precious faith with us", 2 + READING_GAP + 70),
      ).toBeUndefined();
      expect(
        g.hear(
          "through the righteousness of god and our saviour jesus christ",
          2 + READING_GAP + 75,
        ),
      ).toBe(1);
    });

    it("one verse at a time, not past the last, and not on an ending the verse before has too", () => {
      const same = [
        "the lord is my light and he shall lead me in the end of all days",
        "the people shall see his glory in the end of all days",
        "and the earth shall rejoice",
      ].map((t) => [t]);
      const f = new Following(same, 0, 0);
      f.ahead = true;
      expect(f.hear("the lord is my light and he shall lead me", 1)).toBeUndefined();
      expect(f.hear("the lord is my light and he shall lead me in the end of all days", 3)).toBe(1);
      // the same words again (a second model): the second verse's ending is the first's too, so it says nothing
      expect(
        f.hear("the lord is my light and he shall lead me in the end of all days", 3.5),
      ).toBeUndefined();
      const last = new Following(KJV, 3, 0);
      last.ahead = true;
      expect(
        last.hear("whereby are given unto us exceeding great and precious promises", 1),
      ).toBeUndefined();
      expect(
        last.hear("having escaped the corruption that is in the world through lust", 3),
      ).toBeUndefined();
    });

    it("the verse just ended, heard again as its piece grows, isn't the verse after next (2 Samuel 23: 'of Israel said' ends verse 1 and begins verse 3)", () => {
      const samuel = [
        "Now these be the last words of David. David the son of Jesse said, and the man who was raised up on high, the anointed of the God of Jacob, and the sweet psalmist of Israel, said,",
        "The Spirit of the LORD spake by me, and his word was in my tongue.",
        "The God of Israel said, the Rock of Israel spake to me, He that ruleth over men must be just, ruling in the fear of God.",
      ].map((t) => [t]);
      // Nemotron's readings (my3bc.com, "The Lord Spake By Me"), each sent again as it grew
      const heard: [string, number][] = [
        ["now these be the last words of david", 38],
        ["david the son of jesse said", 41],
        ["and the man who was raised up on high the anointed of the god of jacob", 46],
        ["and the sweet psalmist of israel said", 48.8],
        ["and the sweet psalmist of israel said", 49.3],
        ["right heres our text the spirit of the lord spake by me", 52.7],
        ["and his word was in my tongue", 56],
        ["the god of israel said the rock of israel spake", 59.5],
      ];
      expect(follow(heard, samuel, true)).toEqual([
        [1, 48.8],
        [2, 56],
      ]);
      expect(follow(heard, samuel)).toEqual([
        [1, 52.7],
        [2, 59.5],
      ]);
    });
  });
});
