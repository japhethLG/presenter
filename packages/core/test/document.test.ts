import { describe, expect, it } from "vitest";
import { findReferences, slidesFromDocument, slidesFromOutline, songsFromDocument, type BibleBook, type DocParagraph } from "../src/index.ts";
import { BOOK_NAMES } from "../src/openBible.ts";

const p = (text: string, kind: DocParagraph["kind"] = "text"): DocParagraph => ({ text, kind });
// every book with 50 chapters of 50 verses: enough to parse any reference
const bible = (lang: string): BibleBook[] => BOOK_NAMES[lang]!.map(([name, abbrev], i) => ({ number: i + 1, name, abbrev, chapters: Array(i === 64 ? 1 : 50).fill(50) }));

describe("songs from a lyric sheet", () => {
  it("a bold line or heading starts a song; paragraphs of lines split at blank ones; labels as sheets write them", () => {
    const songs = songsFromDocument([
      p("Amazing Grace", "bold"),
      p("1. Amazing grace, how sweet the sound"), p("That saved a wretch like me"), p(""),
      p("Chorus:"), p("My chains are gone"), p(""),
      p("How Great Thou Art", "heading"),
      p("KORO"), p("Then sings my soul"),
    ], "Sheet");
    expect(songs).toEqual([
      { title: "Amazing Grace", sections: [{ label: "Verse 1", lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"] }, { label: "Chorus", lines: ["My chains are gone"] }] },
      { title: "How Great Thou Art", sections: [{ label: "Chorus", lines: ["Then sings my soul"] }] },
    ]);
  });

  it("stanzas typed as paragraphs with line breaks: each is a slide; no title means one song named after the file", () => {
    const songs = songsFromDocument([p("O come, all ye faithful\nJoyful and triumphant"), p("O come ye, O come ye\nTo Bethlehem")], "Christmas");
    expect(songs).toEqual([{ title: "Christmas", sections: [{ label: "", lines: ["O come, all ye faithful", "Joyful and triumphant"] }, { label: "", lines: ["O come ye, O come ye", "To Bethlehem"] }] }]);
  });

  it("a bold label is a label, not a title; a title with no words is dropped", () => {
    const songs = songsFromDocument([p("Song", "bold"), p("Chorus", "bold"), p("la la"), p("Empty", "heading")], "x");
    expect(songs).toEqual([{ title: "Song", sections: [{ label: "Chorus", lines: ["la la"] }] }]);
  });
});

describe("slides from notes", () => {
  it("a slide per heading and paragraph, headings in bold", () => {
    const deck = slidesFromDocument([p("Grace", "heading"), p(""), p("Saved by grace\nthrough faith")], "docx:Notes.docx", "Notes");
    expect(deck.slides.map((s) => [s.label, s.texts[0]!.lines, s.texts[0]!.box.bold])).toEqual([["Grace", ["Grace"], true], ["Slide 2", ["Saved by grace", "through faith"], false]]);
  });
});

describe("slides from an outline", () => {
  it("one slide per point: its heading in bold above its lines, or alone in the middle", () => {
    const deck = slidesFromOutline([{ heading: "Saved by grace", lines: ["Not by works"] }, { heading: "Through faith", lines: [] }, { heading: " ", lines: [] }], "ai:x", "Grace");
    expect(deck.slides.map((s) => s.texts.map((t) => [t.lines, t.box.bold]))).toEqual([[[["Saved by grace"], true], [["Not by works"], false]], [[["Through faith"], true]]]);
  });
});

describe("references in a text", () => {
  it("finds them in prose, in order, once, named as the Bible names them", () => {
    const text = "Turn with me to John 3:16-18. Then Rom 8:28, and 1 Cor 13:4; again John 3:16-18. Read Psalm 23 tonight, and Jude 3 (Ephesians 2:8) “Gen 1:1”.";
    expect(findReferences(text, bible("en"))).toEqual(["John 3:16-18", "Romans 8:28", "1 Corinthians 13:4", "Psalms 23", "Jude 3", "Ephesians 2:8", "Genesis 1:1"]);
  });

  it("doesn't take ordinary words for books", () => {
    expect(findReferences("See page 3, chapter 5 and verse 2. In 2023 we met 12 times; the 3 of us went to room 4:15.", bible("en"))).toEqual([]);
  });

  it("Cebuano names in a Cebuano Bible, English ones too", () => {
    expect(findReferences("Basaha ang Juan 3:16 ug Mga Salmo 23:1, ug John 1:1.", bible("ceb"))).toEqual(["Juan 3:16", "Mga Salmo 23:1", "Juan 1:1"]);
  });
});
