import { describe, expect, it } from "vitest";
import {
  documentBlocks,
  itemStarts,
  slidesFromPlan,
  songsFromDocument,
  type DocParagraph,
} from "../src/index.ts";

const p = (text: string, kind: DocParagraph["kind"] = "text"): DocParagraph => ({ text, kind });

describe("songs from a lyric sheet", () => {
  it("a bold line or heading starts a song; paragraphs of lines split at blank ones; labels as sheets write them", () => {
    const songs = songsFromDocument(
      [
        p("Amazing Grace", "bold"),
        p("1. Amazing grace, how sweet the sound"),
        p("That saved a wretch like me"),
        p(""),
        p("Chorus:"),
        p("My chains are gone"),
        p(""),
        p("How Great Thou Art", "heading"),
        p("KORO"),
        p("Then sings my soul"),
      ],
      "Sheet",
    );
    expect(songs).toEqual([
      {
        title: "Amazing Grace",
        sections: [
          {
            label: "Verse 1",
            lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
          },
          { label: "Chorus", lines: ["My chains are gone"] },
        ],
      },
      {
        title: "How Great Thou Art",
        sections: [{ label: "Chorus", lines: ["Then sings my soul"] }],
      },
    ]);
  });

  it("stanzas typed as paragraphs with line breaks: each is a slide; no title means one song named after the file", () => {
    const songs = songsFromDocument(
      [
        p("O come, all ye faithful\nJoyful and triumphant"),
        p("O come ye, O come ye\nTo Bethlehem"),
      ],
      "Christmas",
    );
    expect(songs).toEqual([
      {
        title: "Christmas",
        sections: [
          { label: "", lines: ["O come, all ye faithful", "Joyful and triumphant"] },
          { label: "", lines: ["O come ye, O come ye", "To Bethlehem"] },
        ],
      },
    ]);
  });

  it("a bold label is a label, not a title; a title with no words is dropped", () => {
    const songs = songsFromDocument(
      [p("Song", "bold"), p("Chorus", "bold"), p("la la"), p("Empty", "heading")],
      "x",
    );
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
    const deck = slidesFromPlan(
      {
        slides: [
          { kind: "title", heading: 1, section: null, from: 1, to: 1 },
          { kind: "point", heading: 2, section: null, from: 2, to: 4 },
          { kind: "text", heading: null, section: null, from: 5, to: 6 },
        ],
      },
      blocks,
      "ai:x",
      "Grace",
    );
    expect(
      deck.slides.map((s) => [s.kind, s.texts.filter((t) => t.role).map((t) => [t.role, t.lines])]),
    ).toEqual([
      ["title", [["heading", ["Saved by Grace"]]]],
      [
        "point",
        [
          ["heading", ["We are saved through faith."]],
          ["body", ["It is not by works! Gi-ingon ni Pablo nga gasa kini sa Dios."]],
        ],
      ],
      ["text", [["body", ["Faith", "Not by sight"]]]],
    ]);
    expect(deck.slides[1]!.label).toBe("We are saved through faith.");
  });

  it("puts a long run of text on as many slides as it needs, the heading on each", () => {
    const long = [
      p("Point", "heading"),
      p(
        Array.from(
          { length: 12 },
          (_, i) => `Sentence number ${i + 1} is here, with a few more words to make it long.`,
        ).join(" "),
      ),
    ];
    const blocks = documentBlocks(long);
    const deck = slidesFromPlan(
      { slides: [{ kind: "point", heading: 1, section: null, from: 1, to: 13 }] },
      blocks,
      "ai:y",
      "Long",
    );
    expect(deck.slides.length).toBeGreaterThan(2);
    const part = (s: (typeof deck.slides)[number], role: string) =>
      s.texts.find((t) => t.role === role)!;
    for (const s of deck.slides) {
      expect(part(s, "heading").lines).toEqual(["Point"]);
      expect(part(s, "body").lines.join(" ").length).toBeLessThanOrEqual(320);
    }
    // every sentence, once, in order
    expect(deck.slides.flatMap((s) => part(s, "body").lines).join(" ")).toBe(long[1]!.text);
  });

  it("a table's lines are never titles of songs", () => {
    expect(
      songsFromDocument([p("Song", "bold"), p("Item", "table"), p("la la")], "x").map(
        (s) => s.title,
      ),
    ).toEqual(["Song"]);
  });
});

describe("a sermon's outline, as its notes write it", () => {
  // from Decision-Making.docx: a point's items written in one bold paragraph
  const notes = [
    p("I. Never make a decision based solely on circumstantial evidence (v.3-13).", "bold"),
    p("A. Circumstantial evidence is often tainted.", "bold"),
    p(
      '(1) In Joshua’s case, unsaved people deceived them (v.7). They should have asked more questions. (2) (Proverbs 18:13) "He that answereth a matter before he heareth it, it is folly and shame unto him."',
      "bold",
    ),
    p(
      '(1) He commanded Israel. (2) At least 20 times, one example of which is (Exodus 23:32) "Thou shalt make no covenant." [This talks about the Canaanite nations](3) Though the deceivers claimed to be from a far country. (4) We need to be careful.',
      "bold",
    ),
    p(
      "(a) Why did they want a league? (b) How did they know so many details? (c) What will a league benefit Israel?",
      "bold",
    ),
  ];

  it("cuts a paragraph's list at its markers, only where they count up from 1 or a", () => {
    expect(itemStarts("(1) One. (2) Two. (3) Three.")).toEqual([0, 9, 18]);
    expect(itemStarts("(a) One? (b) Two?")).toEqual([0, 9]);
    // not a list: a lone number, a verse, a reference, a count that doesn't start at 1
    expect(
      itemStarts("They accepted it (14). He was deceived (v.7). (Proverbs 18:13) says so."),
    ).toEqual([]);
    expect(itemStarts("Read (2) and (3) again.")).toEqual([]);
    expect(itemStarts("(1) Only one item.")).toEqual([]);
    expect(itemStarts("Romans (1 Thessalonians 5:21-22) and (1) first (2) second")).toEqual([
      37, 47,
    ]);
  });

  it("numbers each item on a line of its own, its sentences together; a label stays with its words", () => {
    const blocks = documentBlocks(notes);
    const lines = new Map<number, string[]>();
    for (const b of blocks) lines.set(b.line, [...(lines.get(b.line) ?? []), b.text]);
    expect([...lines.values()]).toEqual([
      ["I. Never make a decision based solely on circumstantial evidence (v.3-13)."],
      ["A. Circumstantial evidence is often tainted."],
      [
        "(1) In Joshua’s case, unsaved people deceived them (v.7).",
        "They should have asked more questions.",
      ],
      [
        '(2) (Proverbs 18:13) "He that answereth a matter before he heareth it, it is folly and shame unto him."',
      ],
      ["(1) He commanded Israel."],
      [
        '(2) At least 20 times, one example of which is (Exodus 23:32) "Thou shalt make no covenant."',
        "[This talks about the Canaanite nations]",
      ],
      ["(3) Though the deceivers claimed to be from a far country."],
      ["(4) We need to be careful."],
      ["(a) Why did they want a league?"],
      ["(b) How did they know so many details?"],
      ["(c) What will a league benefit Israel?"],
    ]);
  });

  it("a point's slide: its section above, its items as lines, going on between items, never inside one", () => {
    const blocks = documentBlocks([
      ...notes,
      p(
        Array.from(
          { length: 6 },
          (_, i) =>
            `(${i + 1}) Item ${i + 1} has enough words in it to take a good part of a screen by itself.`,
        ).join(" "),
        "bold",
      ),
    ]);
    const deck = slidesFromPlan(
      {
        slides: [
          { kind: "section", heading: 1, section: null, from: 1, to: 1 },
          { kind: "point", heading: 2, section: 1, from: 3, to: blocks.length },
        ],
      },
      blocks,
      "ai:x",
      "Decision-Making",
    );
    expect(deck.slides[0]!.kind).toBe("section");
    const points = deck.slides.slice(1);
    expect(points.length).toBeGreaterThan(1);
    const body = (s: (typeof points)[number]) => s.texts.find((t) => t.role === "body")!.lines;
    for (const s of points) {
      expect(s.texts.filter((t) => t.role).map((t) => t.role)).toEqual([
        "section",
        "heading",
        "body",
      ]);
      expect(s.texts.find((t) => t.role === "section")!.lines).toEqual([
        "I. Never make a decision based solely on circumstantial evidence (v.3-13).",
      ]);
      // each screen's lines are whole items
      for (const line of body(s)) expect(line).toMatch(/^\((\d|[a-z])\) /);
    }
    // everything, once, in order
    expect(points.flatMap(body).join(" ")).toBe(
      blocks
        .slice(2)
        .map((b) => b.text)
        .join(" "),
    );
  });

  it('a verse number after "(v." stays with its sentence', () => {
    expect(
      documentBlocks([
        p(
          "God’s Character (v. 5): He begins by acknowledging God’s greatness. Confession (vv. 6-7) follows.",
        ),
      ]).map((b) => b.text),
    ).toEqual([
      "God’s Character (v. 5): He begins by acknowledging God’s greatness.",
      "Confession (vv. 6-7) follows.",
    ]);
  });

  it("a note left out inside a point isn't shown, and the point stays one slide", () => {
    const blocks = documentBlocks([
      p("A. Ask the Lord for peace.", "bold"),
      p(
        "(1) Seek His will. (2) Trust in the LORD. [Comment on each point.] (3) God's leading is like a lamp.",
        "bold",
      ),
    ]);
    const note = blocks.find((b) => b.text === "[Comment on each point.]")!.id;
    const deck = slidesFromPlan(
      {
        slides: [{ kind: "point", heading: 1, section: null, from: 2, to: blocks.length }],
        left: [{ from: note, to: note, why: "note" }],
      },
      blocks,
      "ai:z",
      "Peace",
    );
    expect(deck.slides.map((s) => s.texts.find((t) => t.role === "body")!.lines)).toEqual([
      ["(1) Seek His will.", "(2) Trust in the LORD.", "(3) God's leading is like a lamp."],
    ]);
  });
});
