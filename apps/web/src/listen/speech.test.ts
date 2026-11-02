import { describe, expect, it } from "vitest";
import { agreed, decodeWords } from "./speech.ts";

/** Logits for a frame-by-frame list of token numbers (0 is CTC's blank). */
function logits(frames: number[], size: number): Float32Array {
  const out = new Float32Array(frames.length * size);
  frames.forEach((t, f) => (out[f * size + t] = 1));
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
});
