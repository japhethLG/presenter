import { describe, expect, it } from "vitest";
import { songFromAbc, syllables } from "./abc.mjs";

const abc = (
  body,
  { copyright = "public domain.", metre = "8 6 8 6" } = {},
) => `%OHCATEGORY CROSS AND COMFORT
%OHMETRICAL ${metre}
X: 1
T: Amazing Grace
C: Words: John Newton, 1779.
C: Music: 'New Britain', 1831.
C: copyright: ${copyright}  This score is a part of the Open Hymnal Project.
V: S1V1 clef=treble
V: S2V1 clef=bass
K: G
${body}`;

const AMAZING = abc(`[V: S1V1] D | G2 B/G/ | B2 A | G2 E | D2 D |
w: 1.~A- maz- ing * grace! How sweet the sound That
w: 2.~'Twas grace that * taught my heart to fear, And
[V: S2V1] G, | D,2 G, |
w: bass words are not the melody's
[V: S1V1] G2 B/G/ | B2 A | d3- | d2 B | (d3/2 B/) d/B/ | G2 D |
w: saved a * wretch like me! * I once * was * lost, but now am found; Was blind, but now I see.
w: grace my * fears re- lieved; * How pre- * cious * did that grace ap- pear The hour I first be- lieved.
W: 3.Through many dangers, toils and snares, I have already come;
W: 'Tis grace hath brought me safe thus far,
W: And grace will lead me home.`);

describe("songFromAbc", () => {
  it("joins each verse's syllables across the music, splits it by the metre, and adds the W: verses", () => {
    const song = songFromAbc(AMAZING, "openhymnal:Amazing_Grace");
    expect(song).toMatchObject({
      id: "openhymnal:Amazing_Grace",
      title: "Amazing Grace",
      author: "John Newton, 1779",
      copyright: "Public Domain",
      tags: "Hymn, Cross and Comfort",
    });
    expect(song.sections).toEqual([
      {
        label: "Verse 1",
        lines: [
          "Amazing grace! How sweet the sound",
          "That saved a wretch like me!",
          "I once was lost, but now am found;",
          "Was blind, but now I see.",
        ],
      },
      {
        label: "Verse 2",
        lines: [
          "'Twas grace that taught my heart to fear,",
          "And grace my fears relieved;",
          "How precious did that grace appear",
          "The hour I first believed.",
        ],
      },
      {
        label: "Verse 3",
        lines: [
          "Through many dangers, toils and snares,",
          "I have already come;",
          "'Tis grace hath brought me safe thus far,",
          "And grace will lead me home.",
        ],
      },
    ]);
  });

  it("makes a refrain a chorus, with its first words taken back from the end of verse 1", () => {
    const song = songFromAbc(
      abc(
        `[V: S1V1] C D E |
w: 1.~Res- cue the per- ish- ing, Snatch them in pi- ty. Res- cue the
w: 2.~Though they are slight- ing Him, Wait- ing pen- i- tent.
[V: S1V1] C D E |
w: per- ish- ing, Je- sus is mer- ci- ful.`,
        { metre: "Irregular" },
      ),
      "x",
    );
    expect(song.sections).toEqual([
      { label: "Verse 1", lines: ["Rescue the perishing,", "Snatch them in pity."] },
      { label: "Chorus", lines: ["Rescue the perishing,", "Jesus is merciful."] },
      { label: "Verse 2", lines: ["Though they are slighting Him,", "Waiting penitent."] },
    ]);
  });

  it("keeps a word split across music lines whole", () => {
    const song = songFromAbc(
      abc(
        `[V: S1V1] C |
w: 1.~Does his suc-
[V: S1V1] C |
w: ces- sive jour- neys run;`,
        { metre: "8" },
      ),
      "x",
    );
    expect(song.sections[0].lines).toEqual(["Does his successive journeys run;"]);
  });

  it("leaves out words that are not in the public domain, and files without words", () => {
    expect(
      songFromAbc(
        abc("w: 1.~La la", {
          copyright: "Words: Copyright 2009, Someone. These lyrics may be freely reproduced.",
        }),
        "x",
      ),
    ).toBeNull();
    expect(songFromAbc(abc("[V: S1V1] C D E |"), "x")).toBeNull();
  });

  it("reads ABC lyric syllables: hyphens, holds, skips, ~ and \\-", () => {
    expect(
      syllables("1.~A- maz- ing * grace_ well\\-known").map((s) => [s.text, s.startsWord]),
    ).toEqual([
      ["A", true],
      ["maz", false],
      ["ing", false],
      ["grace", true],
      ["well-known", true],
    ]);
  });
});
