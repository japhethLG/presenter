import { describe, expect, it } from "vitest";
import { historyStatus, snapshotSlides, type HistoryEntry, type SlideContent } from "../src/index.ts";

const slides: SlideContent[] = [
  { label: "Verse 1", lines: ["Amazing grace, how sweet the sound"], caption: "Amazing Grace" },
  { label: "", lines: [], caption: "", custom: { background: null, images: [], texts: [{ box: {} as never, lines: ["Welcome"] }, { box: {} as never, lines: ["to worship"] }] } },
];
const entry = (over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: "h", at: Date.UTC(2026, 9, 25, 9), scheduleId: "s", scheduleTitle: "Sunday", item: { id: "i", type: "song", songId: "g", title: "Amazing Grace" },
  slides: snapshotSlides(slides), shown: [0], song: { title: "Amazing Grace", author: "John Newton", copyright: "Public Domain" }, ...over,
});

describe("history", () => {
  it("keeps a slide's words, a presentation slide's text boxes included", () => {
    expect(snapshotSlides(slides)).toEqual([
      { label: "Verse 1", lines: ["Amazing grace, how sweet the sound"], caption: "Amazing Grace" },
      { label: "", lines: ["Welcome", "to worship"], caption: "" },
    ]);
  });

  it("says whether the item still shows the same words", () => {
    expect(historyStatus(entry(), slides)).toBe("same");
    // the credit line alone changing doesn't count
    expect(historyStatus(entry(), [{ ...slides[0]!, caption: "other" }, slides[1]!])).toBe("same");
    expect(historyStatus(entry(), [{ ...slides[0]!, lines: ["Amazing grace! How sweet the sound"] }, slides[1]!])).toBe("changed");
    expect(historyStatus(entry(), null)).toBe("deleted");
    expect(historyStatus(entry(), [])).toBe("deleted");
  });
});
