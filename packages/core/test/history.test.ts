import { describe, expect, it } from "vitest";
import { historyStatus, snapshotSlides, songUsage, usageCsv, type HistoryEntry, type SlideContent } from "../src/index.ts";

const slides: SlideContent[] = [
  { label: "Verse 1", lines: ["Amazing grace, how sweet the sound"], caption: "Amazing Grace" },
  { label: "", lines: [], caption: "", custom: { background: null, images: [], texts: [{ box: {} as never, lines: ["Welcome"] }, { box: {} as never, lines: ["to worship"] }] } },
];
const entry = (over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: "h", at: Date.UTC(2026, 9, 25, 9), scheduleId: "s", scheduleTitle: "Sunday", item: { id: "i", type: "song", songId: "g", title: "Amazing Grace" },
  slides: snapshotSlides(slides), shown: [0], song: { title: "Amazing Grace", author: "John Newton", copyright: "Public Domain", ccli: "22025" }, ...over,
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

  it("counts songs for the usage report, by CCLI number, in the period", () => {
    const later = Date.UTC(2026, 10, 1, 9);
    const rows = songUsage([
      entry(),
      entry({ id: "2", at: later }),
      entry({ id: "3", song: { title: "How Great Thou Art", author: "Carl Boberg", copyright: "1949 Stuart Hine", ccli: "" } }),
      entry({ id: "4", at: Date.UTC(2025, 0, 1), song: { title: "Old", author: "", copyright: "", ccli: "1" } }),
      entry({ id: "5", song: undefined }),
    ], Date.UTC(2026, 0, 1), Date.UTC(2026, 11, 31));
    expect(rows.map((r) => [r.title, r.times])).toEqual([["Amazing Grace", 2], ["How Great Thou Art", 1]]);
    expect(rows[0]!.last).toBe(later);
    expect(usageCsv(rows)).toBe(
      "Title,Author,Copyright,CCLI song number,Times shown,Last shown\r\n" +
      "Amazing Grace,John Newton,Public Domain,22025,2,2026-11-01\r\n" +
      "How Great Thou Art,Carl Boberg,1949 Stuart Hine,,1,2026-10-25\r\n",
    );
    expect(usageCsv([{ title: 'A "quoted", title', author: "", copyright: "", ccli: "", times: 1, last: 0 }]).split("\r\n")[1]).toBe('"A ""quoted"", title",,,,1,1970-01-01');
  });
});
