import { describe, expect, it } from "vitest";
import { agreed, decodeWords, EarlyReading, heldBack, RATE } from "./speech.ts";

/** Logits for a frame-by-frame list of token numbers (0 is CTC's blank). */
function logits(frames: number[], size: number): Float32Array {
  const out = new Float32Array(frames.length * size);
  frames.forEach((t, f) => {
    out[f * size + t] = 1;
  });
  return out;
}

describe("speech, word by word", () => {
  const tokens = ["<s>", "<pad>", "</s>", "<unk>", " ", "j", "o", "h", "n", "3"];
  it("decodes words with when each was said", () => {
    // "john 3": j j o h n _ space _ 3 3 (20 ms a frame)
    const words = decodeWords(logits([5, 5, 6, 7, 8, 0, 4, 0, 9, 9], 10), 10, tokens);
    expect(words.map((w) => w.word)).toEqual(["john", "3"]);
    expect(words[0]).toMatchObject({ start: 0, end: 0.1 });
    expect(words[1]).toMatchObject({ start: 0.16, end: 0.2 });
  });

  it("settles the words two readings agree on, from the start", () => {
    expect(agreed(["turn", "to", "john"], ["turn", "to", "john", "chapter"])).toBe(3);
    expect(agreed(["turn", "to", "jon"], ["turn", "to", "john", "chapter"])).toBe(2);
    expect(agreed([], ["turn"])).toBe(0);
  });

  it("early readings: settles what two agree on, and words that slide out of view as last read", () => {
    const early = new EarlyReading();
    const piece = (seconds: number) => ({ start: 0, sound: new Float32Array(seconds * RATE) });
    // words at a second apart: [word, start]
    const words = (list: [string, number][], from = 0) =>
      list.map(([word, at]) => ({ word, start: at - from, end: at - from + 0.5 }));
    // two readings of the whole piece agree on "ang mateo": settled; "six" read differently stays tentative
    early.take(
      piece(4),
      0,
      words([
        ["ang", 0],
        ["mateo", 1],
        ["six", 2],
      ]),
    );
    expect(
      early.take(
        piece(4),
        0,
        words([
          ["ang", 0],
          ["mateo", 1],
          ["sixty", 2],
          ["three", 3],
        ]),
      ).settled,
    ).toBe("ang mateo");
    // the next reading starts at 3.5 s: "sixty three" (2 s, 3 s) is out of its view, never agreed on, and taken as last read
    const taken = early.take(
      piece(8),
      3.5,
      words(
        [
          ["seek", 4],
          ["first", 5],
        ],
        3.5,
      ),
    );
    expect(taken.settled).toBe("ang mateo sixty three");
    expect(taken.shown).toBe("ang mateo sixty three seek first");
  });

  it("holds back, of a sentence still being said, its last word and the numbers before it", () => {
    expect(heldBack("Matthew six thirty")).toBe("Matthew");
    expect(heldBack("Matthew six thirty three seek")).toBe("Matthew six thirty three");
    expect(heldBack("Second Corinthians chapter 8, verse 2 to verse")).toBe(
      "Second Corinthians chapter 8, verse",
    );
    expect(heldBack("Second Corinthians chapter 8, verse 2 to verse 4 that")).toBe(
      "Second Corinthians chapter 8, verse 2 to verse 4",
    );
    expect(heldBack("verses twelve and")).toBe("verses");
  });
});
