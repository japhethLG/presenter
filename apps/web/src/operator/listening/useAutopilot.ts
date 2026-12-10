// Autopilot, as the operator window runs it (autopilot.ts decides): each new
// verse worth showing waits its moment, then goes to Preview or the output,
// unless a newer one took its place, the operator cancelled it, or the output
// shows something it leaves alone. Its settings are this computer's
// (DeviceSettings.listenAutopilot), changed in Settings or by the Heard strip's
// switch.
//
// A passage where it shows verses (put there by it or by the operator) is
// followed as it's read (core's Following): the slide moves to each verse as
// the preacher begins it. A verse of it said ("verse two") goes straight to
// its slide, back too; verses of it quoted are the follower's to show, and
// nothing replaces the passage meanwhile. Read on past its end (a verse alone
// up, "let's begin with verse eleven", then twelve read), the passage goes up
// again to the verse being read: "1 Peter 2:11-12", on its last slide.
import {
  type EwBible,
  Following,
  type Passage,
  parsePassage,
  passageRef,
  passageVerses,
  type ScheduleItem,
  type Verse,
  versesAfter,
} from "@presenter/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { device, saveDevice } from "../../shared/data/store.ts";
import {
  type Autopilot,
  autopilotOf,
  decide,
  inPassage,
  type Screen,
  worthShowing,
} from "./autopilot.ts";
import type { Heard, Listening } from "./useListening.ts";
import type { Operator } from "../state/useOperator.ts";
import { shownVerse } from "../state/shownVerse.ts";

/** A suggestion as an item to show: the passage in the Bible listening suggests from. */
export function heardItem(s: Heard, bible: EwBible | undefined): ScheduleItem | undefined {
  if (!bible) return undefined;
  const ref = passageRef(s.passage, bible.books);
  return {
    id: "library",
    type: "scripture",
    bibleId: bible.abbrev,
    passage: ref,
    title: `${ref} (${bible.abbrev})`,
  } as ScheduleItem;
}

export interface Pending {
  heard: Heard;
  passage: string;
  /** When it goes (ms): its wait over, or the verse on the output's hold. */
  until: number;
}

export function useAutopilot(op: Operator, listening: Listening & { bible?: EwBible }) {
  const [, redraw] = useState(0);
  const options = autopilotOf(device().listenAutopilot);
  const set = useCallback((next: Autopilot) => {
    saveDevice({ ...device(), listenAutopilot: next });
    redraw((n) => n + 1);
  }, []);
  const [pending, setPending] = useState<Pending & { due: number }>();
  const cancel = useCallback(() => setPending(undefined), []);

  // what Preview and the output show, and since when, for the timer to read as it is now
  const now = useRef({ op, bible: listening.bible, liveSince: Date.now() });
  /** The passage autopilot showed last: one heard moments after it takes its place at once (autopilot.ts CORRECTION). */
  const ours = useRef<string>(undefined);
  // since the item went live: another slide of it (following the reading, or the operator's) is the same item, its hold and correction as they were
  const lastLive = useRef(op.live?.item);
  if (lastLive.current !== op.live?.item) {
    lastLive.current = op.live?.item;
    now.current.liveSince = Date.now();
  }
  now.current.op = op;
  now.current.bible = listening.bible;

  /** The passage being followed (where autopilot shows verses): its verses (a slide each), the verses after it it may be read on to, and the slide it's on. */
  const follow = useRef<{
    key: string;
    following?: Following;
    passage?: Passage;
    verses: Verse[];
    after: Verse[];
    index: number;
  }>(undefined);
  /** That passage, followed from the slide it's on (a slide moved by hand: from there); undefined when there's none. */
  const followed = useCallback(() => {
    const o = autopilotOf(device().listenAutopilot);
    const { op } = now.current;
    const shown = o.on ? (o.to === "live" ? op.live : op.preview) : null;
    if (shown?.item.type !== "scripture") return undefined;
    const item = shown.item;
    const key = `${item.bibleId}|${item.passage}`;
    const at = Date.now() / 1000;
    if (follow.current?.key !== key) {
      const bible = op.bibles.get(item.bibleId);
      const passage = bible && parsePassage(item.passage, bible.books);
      const verses = passage ? passageVerses(passage, bible.bookVerses) : [];
      const after = passage ? versesAfter(passage, bible.bookVerses) : [];
      // each verse in every Bible of the library: the preacher may read another than the screen shows
      const others = passage
        ? [...op.bibles.values()].filter((b) => b !== bible).map((b) => b.bookVerses(passage.book))
        : [];
      const texts = [...verses, ...after].map((v) => [
        v.text,
        ...others.flatMap(
          (list) => list.find((x) => x.chapter === v.chapter && x.verse === v.verse)?.text ?? [],
        ),
      ]);
      const following =
        verses.length > 1 || after.length
          ? new Following(texts, shown.index, at, verses.length)
          : undefined;
      follow.current = { key, passage, verses, after, index: shown.index, following };
    } else if (shown.index !== follow.current.index) {
      follow.current.following?.goTo(shown.index, at);
      follow.current.index = shown.index;
    }
    if (follow.current.following) follow.current.following.ahead = o.ahead;
    return follow.current.following
      ? {
          ...follow.current,
          item,
          following: follow.current.following,
          passage: follow.current.passage!,
        }
      : undefined;
  }, []);
  /** The followed passage's slide `index`, where autopilot shows verses; past its end, the passage up to that verse. */
  const moveTo = useCallback((item: ScheduleItem, index: number) => {
    const o = autopilotOf(device().listenAutopilot);
    const f = follow.current;
    let to = item;
    if (f?.passage && item.type === "scripture" && index >= f.verses.length) {
      const verse = f.after[index - f.verses.length];
      const bible = now.current.op.bibles.get(item.bibleId);
      if (!verse || !bible) return;
      const ref = passageRef(
        { ...f.passage, to: { chapter: verse.chapter, verse: verse.verse } },
        bible.books,
      );
      to = {
        id: "library",
        type: "scripture",
        bibleId: item.bibleId,
        passage: ref,
        title: `${ref} (${item.bibleId})`,
      } as ScheduleItem;
      ours.current = ref;
      shownVerse(to);
    } else if (f) f.index = index;
    if (o.to === "live") now.current.op.goLive(to, index);
    else now.current.op.setPreview({ item: to, index });
  }, []);

  // following: every reading of what's heard, of each model (the first to hear a verse begin moves the slide)
  const { onWords } = listening;
  useEffect(
    () =>
      onWords((_, text) => {
        const f = followed();
        const moved = f?.following.hear(text, Date.now() / 1000);
        if (f && moved !== undefined && moved !== f.index) moveTo(f.item, moved);
      }),
    [onWords, followed, moveTo],
  );

  // the newest verse heard since the last look, if it is one autopilot shows
  const seen = useRef(listening.suggestions[0]?.id ?? -1);
  useEffect(() => {
    const fresh = listening.suggestions.filter((s) => s.id > seen.current);
    if (!fresh.length) return;
    seen.current = fresh[0]!.id;
    const o = autopilotOf(device().listenAutopilot);
    const s = fresh.find((x) => worthShowing(x, o));
    if (!o.on || !s || !listening.bible) return;
    // in the passage being followed: a verse of it said goes to its slide at once (a quote of it is the follower's); the passage stays
    const f = followed();
    const inside = f ? inPassage(s, f) : { do: "outside" as const };
    if (inside.do === "go") {
      f!.following.goTo(inside.index, Date.now() / 1000);
      setPending(undefined);
      moveTo(f!.item, inside.index);
    }
    if (inside.do !== "outside") return;
    const due = Date.now() + o.wait * 1000;
    setPending({
      heard: s,
      passage: passageRef(s.passage, listening.bible.books),
      due,
      until: due,
    });
  }, [listening.suggestions, listening.bible, followed, moveTo]);

  useEffect(() => {
    if (!pending) return;
    const tick = () => {
      const o = autopilotOf(device().listenAutopilot);
      const { op, bible, liveSince } = now.current;
      const item = heardItem(pending.heard, bible);
      if (!o.on || !item) return setPending(undefined);
      const shown = o.to === "live" ? op.live : op.preview;
      const screen: Screen = !shown
        ? { kind: "nothing", since: liveSince }
        : shown.item.type === "scripture"
          ? {
              kind: "verse",
              passage: shown.item.passage,
              since: liveSince,
              ours: shown.item.passage === ours.current,
            }
          : { kind: "other", since: liveSince };
      const d = decide(pending.passage, pending.due, Date.now(), screen, o);
      if (d.do === "wait") {
        if (d.until !== pending.until) setPending({ ...pending, until: d.until });
        return;
      }
      setPending(undefined);
      if (d.do === "show") {
        ours.current = pending.passage;
        shownVerse(item);
        if (o.to === "live") op.goLive(item, 0);
        else op.setPreview({ item, index: 0 });
      }
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [pending]);

  return { options, set, pending, cancel };
}

export type AutopilotState = ReturnType<typeof useAutopilot>;
