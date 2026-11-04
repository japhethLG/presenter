// Live's tabs: one for each kind of thing that goes live (by default Words,
// Presentations and Media), each keeping what it showed last and where. Going
// live puts the item in its kind's tab and makes that tab the one on the
// output; the others stay as they were, so a verse shown in the middle of a
// sermon's slides leaves the slides where they were, to go back to (Back: the
// tab on the output before, as Alt+Tab does).
import type { ScheduleItem } from "./model.ts";

export type LiveTab = "words" | "songs" | "bible" | "presentations" | "media";
/** Songs and verses in one tab (Words), or in a tab each (Songs, Bible). */
export type LiveTabGrouping = "words" | "apart";

export const LIVE_TAB_TITLES: Record<LiveTab, string> = {
  words: "Words",
  songs: "Songs",
  bible: "Bible",
  presentations: "Presentations",
  media: "Media",
};

/** The tabs, in their order. */
export const liveTabs = (grouping: LiveTabGrouping = "words"): LiveTab[] =>
  grouping === "apart"
    ? ["songs", "bible", "presentations", "media"]
    : ["words", "presentations", "media"];

/** The tab an item goes live in: songs and verses, presentations (PowerPoint, PDFs, documents' pages), pictures and videos (another site's too). */
export function liveTabOf(item: ScheduleItem, grouping: LiveTabGrouping = "words"): LiveTab {
  switch (item.type) {
    case "song":
      return grouping === "apart" ? "songs" : "words";
    case "scripture":
      return grouping === "apart" ? "bible" : "words";
    case "presentation":
      return "presentations";
    case "media":
    case "embed":
      return "media";
  }
}

/** What each tab shows (an item, at one of its slides), the tab on the output, and the tabs with something in them, the last on the output first. */
export interface LiveTabsState<T extends { item: ScheduleItem }> {
  shown: Partial<Record<LiveTab, T>>;
  active: LiveTab | null;
  recent: LiveTab[];
}

export const NO_LIVE_TABS: LiveTabsState<never> = { shown: {}, active: null, recent: [] };

/** The tab Back goes to: the one on the output last before this one. */
export const previousLive = <T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
): LiveTab | null => s.recent.find((t) => t !== s.active && s.shown[t]) ?? null;

function without<T>(shown: Partial<Record<LiveTab, T>>, tab: LiveTab): Partial<Record<LiveTab, T>> {
  const out = { ...shown };
  delete out[tab];
  return out;
}

/** `tab` on the output, first among the recent. */
function activate<T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
  tab: LiveTab,
): LiveTabsState<T> {
  if (s.active === tab && s.recent[0] === tab) return s;
  return { ...s, active: tab, recent: [tab, ...s.recent.filter((t) => t !== tab)] };
}

/**
 * Something live: in its kind's tab, which goes on the output. Nothing (Take
 * off): the tab on the output empties, and nothing is on the output; Back
 * goes to the tab on it before.
 */
export function putLive<T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
  x: T | null,
  grouping: LiveTabGrouping = "words",
): LiveTabsState<T> {
  if (!x) {
    if (!s.active) return s;
    return {
      shown: without(s.shown, s.active),
      active: null,
      recent: s.recent.filter((t) => t !== s.active),
    };
  }
  const tab = liveTabOf(x.item, grouping);
  return activate({ ...s, shown: { ...s.shown, [tab]: x } }, tab);
}

/** A tab with something in it on the output, as it was left. */
export function switchLive<T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
  tab: LiveTab,
): LiveTabsState<T> {
  return s.shown[tab] ? activate(s, tab) : s;
}

/** Back to the tab on the output before this one (pressed again, back here). */
export function backLive<T extends { item: ScheduleItem }>(s: LiveTabsState<T>): LiveTabsState<T> {
  const tab = previousLive(s);
  return tab ? activate(s, tab) : s;
}

/** A tab emptied; if it was on the output, the one on it before goes there (or nothing, if there is none). */
export function closeLive<T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
  tab: LiveTab,
): LiveTabsState<T> {
  if (!s.shown[tab]) return s;
  const out = {
    shown: without(s.shown, tab),
    active: s.active,
    recent: s.recent.filter((t) => t !== tab),
  };
  if (s.active !== tab) return out;
  return { ...out, active: out.recent.find((t) => out.shown[t]) ?? null };
}

/**
 * Every tab's item changed by `f` (an item edited: its new self; deleted:
 * null, and its tab emptied). A deleted item that was on the output comes off
 * it, as Take off does: nothing else goes on in its place.
 */
export function mapLive<T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
  f: (x: T) => T | null,
): LiveTabsState<T> {
  let out = s;
  for (const [tab, x] of Object.entries(s.shown) as [LiveTab, T][]) {
    const y = f(x);
    if (y === x) continue;
    out = y
      ? { ...out, shown: { ...out.shown, [tab]: y } }
      : out.active === tab
        ? putLive(out, null)
        : closeLive(out, tab);
  }
  return out;
}

/** The tabs as another grouping has them: each item in its tab there (where two land in one tab, the one on the output more recently keeps it). */
export function regroupLive<T extends { item: ScheduleItem }>(
  s: LiveTabsState<T>,
  grouping: LiveTabGrouping,
): LiveTabsState<T> {
  const tabOf = (tab: LiveTab) => liveTabOf(s.shown[tab]!.item, grouping);
  // the least recent first, so the more recent overwrite them
  const order = [
    ...(Object.keys(s.shown) as LiveTab[]).filter((t) => !s.recent.includes(t)),
    ...[...s.recent].reverse().filter((t) => s.shown[t]),
  ];
  const shown: Partial<Record<LiveTab, T>> = {};
  for (const tab of order) shown[tabOf(tab)] = s.shown[tab];
  const recent = [...new Set(s.recent.filter((t) => s.shown[t]).map(tabOf))];
  return { shown, active: s.active && s.shown[s.active] ? tabOf(s.active) : null, recent };
}
