import { describe, expect, it } from "vitest";
import { documentBlocks, slidesFromPlan, songsFromDocument, type DocParagraph } from "../src/index.ts";

const p = (text: string, kind: DocParagraph["kind"] = "text"): DocParagraph => ({ text, kind });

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

describe("a document for the AI, and its slides", () => {
  const doc = [
    p("Saved by Grace", "heading"),
    p("We are saved through faith. It is not by works! Gi-ingon ni Pablo nga gasa kini sa Dios."),
    p("Item\tCost", "table"),
    p(""),
    p("Faith\nNot by sight"),
  ];

  it("numbers each heading and bold line whole, and each sentence of other lines; tables left out", () => {
    expect(documentBlocks(doc)).toEqual([
      { id: 1, line: 0, text: "Saved by Grace", kind: "heading" },
      { id: 2, line: 1, text: "We are saved through faith.", kind: "text" },
      { id: 3, line: 1, text: "It is not by works!", kind: "text" },
      { id: 4, line: 1, text: "Gi-ingon ni Pablo nga gasa kini sa Dios.", kind: "text" },
      { id: 5, line: 2, text: "Faith", kind: "text" },
      { id: 6, line: 3, text: "Not by sight", kind: "text" },
    ]);
  });

  it("makes slides of the blocks chosen, in their own words: a line's sentences together, the heading above", () => {
    const blocks = documentBlocks(doc);
    const deck = slidesFromPlan({ slides: [{ kind: "title", heading: 1, from: 1, to: 1 }, { kind: "point", heading: 2, from: 2, to: 4 }, { kind: "text", heading: null, from: 5, to: 6 }] }, blocks, "ai:x", "Grace");
    expect(deck.slides.map((s) => [s.kind, s.texts.map((t) => [t.role, t.lines])])).toEqual([
      ["title", [["heading", ["Saved by Grace"]]]],
      ["point", [["heading", ["We are saved through faith."]], ["body", ["It is not by works! Gi-ingon ni Pablo nga gasa kini sa Dios."]]]],
      ["text", [["body", ["Faith", "Not by sight"]]]],
    ]);
    expect(deck.slides[1]!.label).toBe("We are saved through faith.");
  });

  it("puts a long run of text on as many slides as it needs, the heading on each", () => {
    const long = [p("Point", "heading"), p(Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} is here, with a few more words to make it long.`).join(" "))];
    const blocks = documentBlocks(long);
    const deck = slidesFromPlan({ slides: [{ kind: "point", heading: 1, from: 1, to: 13 }] }, blocks, "ai:y", "Long");
    expect(deck.slides.length).toBeGreaterThan(2);
    for (const s of deck.slides) {
      expect(s.texts[0]!.lines).toEqual(["Point"]);
      expect(s.texts[1]!.lines.join(" ").length).toBeLessThanOrEqual(320);
    }
    // every sentence, once, in order
    expect(deck.slides.flatMap((s) => s.texts[1]!.lines).join(" ")).toBe(long[1]!.text);
  });

  it("a table's lines are never titles of songs", () => {
    expect(songsFromDocument([p("Song", "bold"), p("Item", "table"), p("la la")], "x").map((s) => s.title)).toEqual(["Song"]);
  });
});
