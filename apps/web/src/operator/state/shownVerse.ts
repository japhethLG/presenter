// The passage last shown from elsewhere than the Scripture tab (listening:
// autopilot, a heard verse clicked; the History), for the Scripture tab to
// have typed in, so the verse before or after is a click away there. Only a
// scripture item; the tab takes it only if its Bible is in the library and
// the passage is one that Bible has (library/Scripture.tsx).
import type { ScheduleItem } from "@presenter/core";

export interface ShownVerse {
  bibleId: string;
  passage: string;
}

let last: ShownVerse | undefined;
const listeners = new Set<(shown: ShownVerse) => void>();

/** A scripture item put in Preview or on the output from elsewhere than the Scripture tab; anything else is ignored. */
export function shownVerse(item: ScheduleItem | undefined) {
  if (item?.type !== "scripture") return;
  last = { bibleId: item.bibleId, passage: item.passage };
  for (const listener of listeners) listener(last);
}

/** What the Scripture tab typed itself: kept as the latest, so it's still there after another tab. */
export function typedVerse(shown: ShownVerse) {
  last = shown;
}

export const lastShownVerse = () => last;

export function onShownVerse(listener: (shown: ShownVerse) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
