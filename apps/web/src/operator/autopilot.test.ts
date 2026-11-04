import { describe, expect, it } from "vitest";
import { AUTOPILOT, autopilotOf, decide, inPassage, worthShowing } from "./autopilot.ts";

const live = autopilotOf({ on: true });
const nothing = { kind: "nothing" as const, since: 0 };

describe("autopilot", () => {
  it("shows a verse said, and a quote only when asked; never a chapter", () => {
    expect(worthShowing({ kind: "reference" }, live)).toBe(true);
    expect(worthShowing({ kind: "verse" }, live)).toBe(true);
    expect(worthShowing({ kind: "chapter" }, live)).toBe(false);
    expect(worthShowing({ kind: "quote" }, live)).toBe(false);
    expect(worthShowing({ kind: "quote" }, { ...live, quotes: true })).toBe(true);
  });

  it("waits its moment first", () => {
    expect(AUTOPILOT.wait).toBe(0.5);
    expect(decide("John 3:16", 2000, 1000, nothing, live)).toEqual({ do: "wait", until: 2000 });
    expect(decide("John 3:16", 2000, 2000, nothing, live)).toEqual({ do: "show" });
  });

  it("keeps a verse on the output a while before the next", () => {
    const verse = { kind: "verse" as const, passage: "John 3:16", since: 10_000 };
    expect(decide("John 3:17", 12_000, 12_000, verse, live)).toEqual({
      do: "wait",
      until: 10_000 + AUTOPILOT.hold * 1000,
    });
    expect(decide("John 3:17", 12_000, 20_000, verse, live)).toEqual({ do: "show" });
    // the same verse: nothing to do
    expect(decide("John 3:16", 12_000, 30_000, verse, live).do).toBe("drop");
  });

  it("lets a verse it showed moments ago give way at once: a reference corrected as it's said", () => {
    const shown = { kind: "verse" as const, passage: "Proverbs 20:14", since: 10_000, ours: true };
    expect(decide("Proverbs 28:14", 12_000, 12_000, shown, live)).toEqual({ do: "show" });
    // the operator's own verse keeps its time
    expect(decide("Proverbs 28:14", 12_000, 12_000, { ...shown, ours: false }, live).do).toBe(
      "wait",
    );
  });

  it("leaves a song on the output alone, unless told otherwise", () => {
    const song = { kind: "other" as const, since: 0 };
    expect(decide("John 3:16", 0, 60_000, song, live)).toEqual({
      do: "drop",
      why: "something else is on the output",
    });
    expect(decide("John 3:16", 0, 60_000, song, { ...live, interrupt: true })).toEqual({
      do: "show",
    });
  });

  it("to Preview: no hold, nothing to interrupt", () => {
    const preview = { ...live, to: "preview" as const };
    expect(
      decide("John 3:17", 0, 1, { kind: "verse", passage: "John 3:16", since: 0 }, preview),
    ).toEqual({ do: "show" });
    expect(decide("John 3:17", 0, 1, { kind: "other", since: 0 }, preview)).toEqual({ do: "show" });
  });

  it("a passage being followed (2 Peter 1:1-4): a verse of it said goes to its slide, back too; its quotes and itself again leave it; others are autopilot's as ever", () => {
    const p = (from: number, to = from, book = 61) => ({
      book,
      from: { chapter: 1, verse: from },
      to: { chapter: 1, verse: to },
    });
    const followed = {
      passage: p(1, 4),
      verses: [1, 2, 3, 4].map((verse) => ({ chapter: 1, verse })),
    };
    expect(inPassage({ kind: "verse", passage: p(3) }, followed)).toEqual({ do: "go", index: 2 });
    expect(inPassage({ kind: "reference", passage: p(1) }, followed)).toEqual({
      do: "go",
      index: 0,
    });
    // the follower has the verses quoted ("1:2-3" a moment after the reading had moved on to verse 3)
    expect(inPassage({ kind: "quote", passage: p(2, 3) }, followed)).toEqual({ do: "stay" });
    expect(inPassage({ kind: "reference", passage: p(1, 4) }, followed)).toEqual({ do: "stay" });
    expect(inPassage({ kind: "chapter", passage: p(1, 1) }, followed)).toEqual({ do: "stay" });
    // outside: 2 Peter 1:14, 1 Peter 1:3, the whole chapter
    for (const passage of [p(14), p(3, 3, 60), p(1, 21)])
      expect(inPassage({ kind: "reference", passage }, followed)).toEqual({ do: "outside" });
  });
});
