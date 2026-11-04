import { describe, expect, it } from "vitest";
import {
  contentKey,
  historyStatus,
  lastShown,
  shownLabels,
  snapshotSlides,
  type HistoryEntry,
  type SlideContent,
} from "../src/index.ts";

const slides: SlideContent[] = [
  { label: "Verse 1", lines: ["Amazing grace, how sweet the sound"], caption: "Amazing Grace" },
  {
    label: "",
    lines: [],
    caption: "",
    custom: {
      background: null,
      images: [],
      texts: [
        { box: {} as never, lines: ["Welcome"] },
        { box: {} as never, lines: ["to worship"] },
      ],
    },
  },
];
const entry = (over: Partial<HistoryEntry> = {}): HistoryEntry => ({
  id: "h",
  at: Date.UTC(2026, 9, 25, 9),
  scheduleId: "s",
  scheduleTitle: "Sunday",
  item: { id: "i", type: "song", songId: "g", title: "Amazing Grace" },
  slides: snapshotSlides(slides),
  shown: [0],
  song: { title: "Amazing Grace", author: "John Newton", copyright: "Public Domain" },
  ...over,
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
    expect(
      historyStatus(entry(), [
        { ...slides[0]!, lines: ["Amazing grace! How sweet the sound"] },
        slides[1]!,
      ]),
    ).toBe("changed");
    expect(historyStatus(entry(), null)).toBe("deleted");
    expect(historyStatus(entry(), [])).toBe("deleted");
  });

  it("one entry per thing shown: by what it shows, not where it was taken live from", () => {
    const song = { type: "song" as const, songId: "g", title: "Amazing Grace" };
    expect(contentKey({ ...song, id: "in-a-schedule" })).toBe(
      contentKey({ ...song, id: "library", themeId: "dark" }),
    );
    expect(contentKey({ ...song, id: "history:1" })).toBe("song:g");
    expect(
      contentKey({ id: "x", type: "scripture", bibleId: "KJV", passage: "John 3:16", title: "" }),
    ).toBe("scripture:KJV:John 3:16");
    expect(
      contentKey({ id: "x", type: "scripture", bibleId: "KJV", passage: "John 3:17", title: "" }),
    ).not.toBe("scripture:KJV:John 3:16");
  });

  it("the slides shown, in order, and the one to show it again at", () => {
    const e = entry({
      slides: [
        { label: "Verse 1", lines: [], caption: "" },
        { label: "Chorus", lines: [], caption: "" },
        { label: "Verse 2", lines: [], caption: "" },
      ],
      shown: [0, 1, 2],
      last: 1,
    });
    expect(shownLabels(e)).toEqual(["Verse 1", "Chorus", "Verse 2"]);
    expect(lastShown(e)).toBe(1);
    // entries from before `last`: the last of those shown
    expect(lastShown({ ...e, last: undefined })).toBe(2);
    // one slide: nothing to name
    expect(
      shownLabels(entry({ slides: [{ label: "Sky.jpg", lines: [], caption: "" }], shown: [0] })),
    ).toEqual([]);
  });
});
