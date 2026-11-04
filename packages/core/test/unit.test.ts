import { describe, expect, it } from "vitest";
import {
  clampRect,
  copyTheme,
  newTheme,
  presetOf,
  TEXT_PRESETS,
  defaultTheme,
  directionVector,
  packSchedule,
  unpackSchedule,
  transitionFromEw,
  lyricsSections,
  mediaPath,
  mediaSlide,
  sectionsToText,
  textToSections,
  parsePassage,
  rtfParagraphs,
  scriptureSlides,
  songSlides,
  tcolor,
  type BibleBook,
} from "../src/index.ts";

describe("rtfParagraphs", () => {
  it("reads EasyWorship lyrics RTF", () => {
    const rtf = String.raw`{\rtf1\ansi\deff0{\fonttbl{\f0\fnil\fcharset0 Arial;}}{\colortbl\red0\green0\blue0;}{\*\pnseclvl1\pnucrm{\pntxtb}{\pntxta{.}}}
{\pard\li0\fi0 \plain\f1\fntnamaut Verse 1\par
\li0 \plain\f1 Amazing grace\par
\li0 \par
\li0 \plain\f1 Chorus\par
}}`;
    expect(rtfParagraphs(rtf)).toEqual(["Verse 1", "Amazing grace", "", "Chorus"]);
  });

  it("decodes escapes", () => {
    expect(rtfParagraphs(String.raw`{\rtf1 caf\'e9 \u233?t\u233? a\{b\}\par}`)).toEqual([
      "café été a{b}",
    ]);
  });

  it("reads \\'hh as Windows-1252", () => {
    expect(
      rtfParagraphs(String.raw`{\rtf1\ansi There\'92s \'93joy\'94 \'96 more\'85\par}`),
    ).toEqual(["There’s “joy” – more…"]);
  });
});

describe("lyricsSections", () => {
  it("splits on labels and blank lines", () => {
    expect(lyricsSections(["Verse 1", "a", "b", "", "Chorus", "c", "", "d"])).toEqual([
      { label: "Verse 1", lines: ["a", "b"] },
      { label: "Chorus", lines: ["c"] },
      { label: "Chorus", lines: ["d"] },
    ]);
  });

  it("leaves unlabelled lyrics unlabelled", () => {
    expect(lyricsSections(["a", "", "b"])).toEqual([
      { label: "", lines: ["a"] },
      { label: "", lines: ["b"] },
    ]);
  });
});

describe("colours and paths", () => {
  it("reads Delphi TColor as BGR", () => {
    expect(tcolor(0xa02723)).toBe("#2327a0"); // "Cobalt Abyss": blue
  });
  it("maps EasyWorship media folders", () => {
    expect(mediaPath("<images>Sky.jpg")).toBe("Images/Sky.jpg");
  });
});

describe("parsePassage", () => {
  const books: BibleBook[] = [
    {
      number: 19,
      name: "Psalms",
      abbrev: "Ps",
      chapters: [6, 12, 8, ...Array(19).fill(10), 6, 10],
    },
    { number: 43, name: "John", abbrev: "Jn", chapters: [51, 25, 36] },
    {
      number: 46,
      name: "1 Corinthians",
      abbrev: "1Co",
      chapters: [31, 16, 23, 21, 13, 20, 40, 13, 27, 33, 34, 31, 13],
    },
  ];
  it.each([
    ["John 3:16", { book: 43, from: { chapter: 3, verse: 16 }, to: { chapter: 3, verse: 16 } }],
    ["jn 3:16-18", { book: 43, from: { chapter: 3, verse: 16 }, to: { chapter: 3, verse: 18 } }],
    ["1 Cor 13", { book: 46, from: { chapter: 13, verse: 1 }, to: { chapter: 13, verse: 13 } }],
    ["1co 13:4-7", { book: 46, from: { chapter: 13, verse: 4 }, to: { chapter: 13, verse: 7 } }],
    [
      "psalm 23:1-24:2",
      { book: 19, from: { chapter: 23, verse: 1 }, to: { chapter: 24, verse: 2 } },
    ],
    ["John 1-2", { book: 43, from: { chapter: 1, verse: 1 }, to: { chapter: 2, verse: 25 } }],
  ])("%s", (input, expected) => expect(parsePassage(input, books)).toEqual(expected));

  it("rejects what doesn't exist", () => {
    expect(parsePassage("John 30:1", books)).toBeUndefined();
    expect(parsePassage("Hezekiah 1:1", books)).toBeUndefined();
    expect(parsePassage("John 3:18-16", books)).toBeUndefined();
  });
});

describe("slides", () => {
  const song = {
    id: "s",
    title: "T",
    author: "A",
    copyright: "PD",
    administrator: "",
    ccli: "123",
    tags: "",
    sections: [
      { label: "Verse 1", lines: ["a"] },
      { label: "Chorus", lines: ["b", "c"] },
    ],
  };
  it("makes one slide per section, each with EasyWorship's two-line credit", () => {
    expect(songSlides(song)).toEqual([
      { label: "Verse 1", lines: ["a"], caption: "T - A\nPD · CCLI #123" },
      { label: "Chorus", lines: ["b", "c"], caption: "T - A\nPD · CCLI #123" },
    ]);
    expect(songSlides({ ...song, author: "", copyright: "", ccli: "" })[0]!.caption).toBe("T");
  });
  it("numbers verses and captions the reference", () => {
    const books: BibleBook[] = [{ number: 43, name: "John", abbrev: "Jn", chapters: [51, 25, 36] }];
    expect(
      scriptureSlides([{ book: 43, chapter: 3, verse: 16, text: "For God" }], books, "KJV"),
    ).toEqual([{ label: "John 3:16", lines: ["16 For God"], caption: "John 3:16 (KJV)" }]);
  });
  it("shows media full screen", () => {
    expect(mediaSlide("Videos/a b.mp4").media).toEqual({
      kind: "video",
      file: "Videos/a b.mp4",
      loop: true,
    });
    expect(mediaSlide("Images/x.JPG").media).toEqual({ kind: "image", file: "Images/x.JPG" });
  });
});

describe("theme defaults", () => {
  it("outline and shadow the text, and left-align the credit, unless a theme says otherwise", () => {
    const t = defaultTheme("song");
    expect([t.text?.outline, t.text?.shadow, t.text?.align, t.caption?.align]).toEqual([
      true,
      true,
      "center",
      "left",
    ]);
  });
});

describe("song text", () => {
  it("writes a label only when it changes", () => {
    const sections = [
      { label: "Verse 1", lines: ["a", "b"] },
      { label: "Chorus", lines: ["c"] },
      { label: "Chorus", lines: ["d"] },
    ];
    expect(sectionsToText(sections)).toBe("Verse 1\na\nb\n\nChorus\nc\n\nd");
    expect(textToSections(sectionsToText(sections))).toEqual(sections);
  });
  it("tolerates Windows line endings and extra blank lines", () => {
    expect(textToSections("Verse 1\r\na\r\n\r\n\r\nChorus\r\nb\r\n")).toEqual([
      { label: "Verse 1", lines: ["a"] },
      { label: "Chorus", lines: ["b"] },
    ]);
  });
});

describe("transitions", () => {
  it("reads EasyWorship's TransitionIn properties", () => {
    // the demo package's slide: UID sdDXCover, Duration 750, Value-Direction 3
    expect(transitionFromEw({ UID: "sdDXCover", Duration: "750", "Value-Direction": "3" })).toEqual(
      { kind: "cover", direction: "up", durationMs: 750 },
    );
    expect(transitionFromEw({ UID: "sdDXBlend", Duration: "1000" })).toEqual({
      kind: "blend",
      direction: "",
      durationMs: 1000,
    });
    expect(transitionFromEw({ UID: "sdCube", "Value-Direction": "2" })).toEqual({
      kind: "cube",
      direction: "down",
      durationMs: 500,
    });
    expect(transitionFromEw({ UID: "sdPageFlip", "Value-Direction": "1" }).direction).toBe("right");
    expect(transitionFromEw({ UID: "sdSomethingNew" }).kind).toBe("blend");
  });
  it("maps directions to motion", () => {
    expect(directionVector("left")).toEqual({ x: -1, y: 0 });
    expect(directionVector("right-up")).toEqual({ x: 1, y: -1 });
    expect(directionVector("")).toEqual({ x: 0, y: 0 });
  });
});

describe("schedule files", () => {
  const song = {
    id: "s1",
    title: "T",
    author: "",
    copyright: "",
    administrator: "",
    ccli: "",
    tags: "",
    sections: [{ label: "Verse 1", lines: ["a"] }],
  };
  const other = { ...song, id: "s2", title: "Other" };
  const theme = { ...defaultTheme("song"), id: "th1", title: "Blue" };
  const schedule = {
    title: "Sunday",
    items: [
      { id: "i1", title: "T", type: "song" as const, songId: "s1", themeId: "th1" },
      {
        id: "i2",
        title: "Jn 3:16",
        type: "scripture" as const,
        bibleId: "KJV",
        passage: "Jn 3:16",
      },
      { id: "i3", title: "x.jpg", type: "media" as const, path: "Images/x.jpg" },
    ],
  };
  it("carries only the songs and themes its items use, and round-trips", () => {
    const file = packSchedule(schedule, [song, other], [theme, defaultTheme("scripture")]);
    expect(file.songs.map((s) => s.id)).toEqual(["s1"]);
    expect(file.themes.map((t) => t.id)).toEqual(["th1"]);
    expect(file.presentations).toEqual([]);
    expect(unpackSchedule(JSON.stringify(file))).toEqual(file);
  });
  it("says what is wrong with a bad file", () => {
    expect(() => unpackSchedule("{")).toThrow("not JSON");
    expect(() => unpackSchedule("{}")).toThrow("not a schedule file");
    expect(() =>
      unpackSchedule(JSON.stringify({ format: "presenter-schedule", version: 2 })),
    ).toThrow("newer than this app");
    const broken = {
      ...packSchedule(schedule, [song], [theme]),
      schedule: { title: "x", items: [{ id: "a", title: "b", type: "song" }] },
    };
    expect(() => unpackSchedule(JSON.stringify(broken))).toThrow("item 1 is damaged");
  });
});

describe("theme editing", () => {
  it("makes new themes and copies with their own ids, marked as edited", () => {
    const a = newTheme("song", "Mine");
    const b = copyTheme(a);
    expect(a.id).not.toBe(b.id);
    expect([a.title, b.title, a.edited, b.edited]).toEqual(["Mine", "Mine (copy)", true, true]);
    b.text!.rect.x = 0.5;
    expect(a.text!.rect.x).toBe(0); // a deep copy
  });
  it("recognises presets and keeps boxes on the slide", () => {
    expect(presetOf(TEXT_PRESETS.lower!.rect)).toBe("lower");
    expect(presetOf({ x: 0.1, y: 0.1, width: 0.2, height: 0.2 })).toBeUndefined();
    expect(clampRect({ x: -0.2, y: 0.9, width: 2, height: 0.5 })).toEqual({
      x: 0,
      y: 0.9,
      width: 1,
      height: 0.09999999999999998,
    });
  });
});
