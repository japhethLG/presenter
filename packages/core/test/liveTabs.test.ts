import { describe, expect, it } from "vitest";
import {
  backLive,
  closeLive,
  liveTabOf,
  liveTabs,
  mapLive,
  NO_LIVE_TABS,
  previousLive,
  putLive,
  regroupLive,
  switchLive,
  type LiveTabsState,
  type ScheduleItem,
} from "../src/index.ts";

type Shown = { item: ScheduleItem; index: number };
const song: ScheduleItem = { id: "s", type: "song", songId: "g", title: "Amazing Grace" };
const verse: ScheduleItem = {
  id: "v",
  type: "scripture",
  bibleId: "kjv",
  passage: "John 3:16",
  title: "John 3:16",
};
const deck: ScheduleItem = { id: "d", type: "presentation", presentationId: "p", title: "Sermon" };
const deck2: ScheduleItem = {
  id: "d2",
  type: "presentation",
  presentationId: "p2",
  title: "Announcements",
};
const video: ScheduleItem = { id: "m", type: "media", path: "Videos/intro.mp4", title: "Intro" };
const site: ScheduleItem = {
  id: "e",
  type: "embed",
  url: "https://www.youtube.com/watch?v=x",
  title: "Clip",
};
const none = NO_LIVE_TABS as LiveTabsState<Shown>;

describe("live tabs", () => {
  it("puts each kind in its tab: songs and verses together in Words, or apart", () => {
    expect([song, verse, deck, video, site].map((x) => liveTabOf(x))).toEqual([
      "words",
      "words",
      "presentations",
      "media",
      "media",
    ]);
    expect([song, verse].map((x) => liveTabOf(x, "apart"))).toEqual(["songs", "bible"]);
    expect(liveTabs()).toEqual(["words", "presentations", "media"]);
    expect(liveTabs("apart")).toEqual(["songs", "bible", "presentations", "media"]);
  });

  it("keeps the sermon's slide while a verse is live, and Back returns to it (pressed again, back to the verse)", () => {
    let s = putLive(none, { item: deck, index: 3 });
    s = putLive(s, { item: verse, index: 0 });
    expect(s.active).toBe("words");
    expect(s.shown.presentations).toEqual({ item: deck, index: 3 });
    s = backLive(s);
    expect([s.active, previousLive(s)]).toEqual(["presentations", "words"]);
    expect(s.shown.presentations?.index).toBe(3);
    expect(backLive(s).active).toBe("words");
  });

  it("a song after a verse replaces it in Words; another deck replaces the sermon in Presentations", () => {
    let s = putLive(putLive(putLive(none, { item: deck, index: 3 }), { item: verse, index: 0 }), {
      item: song,
      index: 1,
    });
    expect(Object.keys(s.shown).sort()).toEqual(["presentations", "words"]);
    expect(s.shown.words?.item).toBe(song);
    expect(previousLive(s)).toBe("presentations");
    s = putLive(s, { item: deck2, index: 0 });
    expect(s.shown.presentations?.item).toBe(deck2);
    expect(previousLive(s)).toBe("words");
  });

  it("moving within a tab keeps the tab to go back to", () => {
    let s = putLive(putLive(none, { item: deck, index: 0 }), { item: verse, index: 0 });
    s = putLive(s, { item: verse, index: 1 });
    expect([s.active, previousLive(s)]).toEqual(["words", "presentations"]);
  });

  it("switches only to a tab with something in it", () => {
    const s = putLive(none, { item: song, index: 0 });
    expect(switchLive(s, "media")).toBe(s);
    const t = putLive(s, { item: video, index: 0 });
    expect(switchLive(t, "words").active).toBe("words");
  });

  it("Take off empties the tab on the output; Back still goes to the one before", () => {
    let s = putLive(putLive(none, { item: deck, index: 2 }), { item: verse, index: 0 });
    s = putLive(s, null);
    expect(s.active).toBe(null);
    expect(s.shown.words).toBeUndefined();
    s = backLive(s);
    expect(s.active).toBe("presentations");
    expect(s.shown.presentations?.index).toBe(2);
  });

  it("closing the tab on the output puts the one before there, and Back then goes to the one before that", () => {
    const s = putLive(putLive(putLive(none, { item: verse, index: 0 }), { item: deck, index: 2 }), {
      item: video,
      index: 0,
    });
    const c = closeLive(s, "media");
    expect([c.active, previousLive(c)]).toEqual(["presentations", "words"]);
    expect(closeLive(closeLive(c, "presentations"), "words").active).toBe(null);
    // another tab closed: the one on the output stays
    expect(closeLive(s, "presentations")).toEqual({
      shown: { words: { item: verse, index: 0 }, media: { item: video, index: 0 } },
      active: "media",
      recent: ["media", "words"],
    });
  });

  it("an item deleted leaves every tab it was in; one edited changes in them", () => {
    const s = putLive(putLive(none, { item: deck, index: 2 }), { item: verse, index: 0 });
    const gone = mapLive(s, (x) => (x.item.id === "d" ? null : x));
    expect(Object.keys(gone.shown)).toEqual(["words"]);
    expect([gone.active, previousLive(gone)]).toEqual(["words", null]);
    const edited = mapLive(s, (x) =>
      x.item.id === "d" ? { ...x, item: { ...deck, title: "Sermon (2)" } } : x,
    );
    expect(edited.shown.presentations?.item.title).toBe("Sermon (2)");
    expect(mapLive(s, (x) => x)).toBe(s);
    // the one on the output deleted: it comes off, and nothing else goes on
    const off = mapLive(s, (x) => (x.item.id === "v" ? null : x));
    expect([off.active, Object.keys(off.shown)]).toEqual([null, ["presentations"]]);
    expect(backLive(off).active).toBe("presentations");
  });

  it("regroups: apart to together keeps the one on the output; together to apart splits", () => {
    let s = putLive(
      putLive(putLive(none, { item: song, index: 0 }, "apart"), { item: deck, index: 1 }, "apart"),
      { item: verse, index: 0 },
      "apart",
    );
    expect(Object.keys(s.shown).sort()).toEqual(["bible", "presentations", "songs"]);
    const together = regroupLive(s, "words");
    expect(together.shown.words?.item).toBe(verse);
    expect([together.active, previousLive(together)]).toEqual(["words", "presentations"]);
    s = putLive(putLive(none, { item: song, index: 0 }), { item: deck, index: 0 });
    expect(regroupLive(s, "apart")).toEqual({
      shown: { songs: { item: song, index: 0 }, presentations: { item: deck, index: 0 } },
      active: "presentations",
      recent: ["presentations", "songs"],
    });
  });
});
