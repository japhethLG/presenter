// Autopilot, as the operator window runs it (autopilot.ts decides): each new
// verse worth showing waits its moment, then goes to Preview or the output,
// unless a newer one took its place, the operator cancelled it, or the output
// shows something it leaves alone. Its settings are this computer's
// (DeviceSettings.listenAutopilot), changed in Settings or by the Heard strip's
// switch.
import { type EwBible, passageRef, type ScheduleItem } from "@ewport/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { device, saveDevice } from "../store.ts";
import { type Autopilot, autopilotOf, decide, type Screen, worthShowing } from "./autopilot.ts";
import type { Heard, Listening } from "./useListening.ts";
import type { Operator } from "./useOperator.ts";

/** A suggestion as an item to show: the passage in the Bible listening suggests from. */
export function heardItem(s: Heard, bible: EwBible | undefined): ScheduleItem | undefined {
  if (!bible) return undefined;
  const ref = passageRef(s.passage, bible.books);
  return { id: "library", type: "scripture", bibleId: bible.abbrev, passage: ref, title: `${ref} (${bible.abbrev})` } as ScheduleItem;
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
  const lastLive = useRef(op.live);
  if (lastLive.current !== op.live) {
    lastLive.current = op.live;
    now.current.liveSince = Date.now();
  }
  now.current.op = op;
  now.current.bible = listening.bible;

  // the newest verse heard since the last look, if it is one autopilot shows
  const seen = useRef(listening.suggestions[0]?.id ?? -1);
  useEffect(() => {
    const fresh = listening.suggestions.filter((s) => s.id > seen.current);
    if (!fresh.length) return;
    seen.current = fresh[0]!.id;
    const o = autopilotOf(device().listenAutopilot);
    const s = fresh.find((x) => worthShowing(x, o));
    if (!o.on || !s || !listening.bible) return;
    const due = Date.now() + o.wait * 1000;
    setPending({ heard: s, passage: passageRef(s.passage, listening.bible.books), due, until: due });
  }, [listening.suggestions, listening.bible]);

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
          ? { kind: "verse", passage: shown.item.passage, since: liveSince, ours: shown.item.passage === ours.current }
          : { kind: "other", since: liveSince };
      const d = decide(pending.passage, pending.due, Date.now(), screen, o);
      if (d.do === "wait") {
        if (d.until !== pending.until) setPending({ ...pending, until: d.until });
        return;
      }
      setPending(undefined);
      if (d.do === "show") {
        ours.current = pending.passage;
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
