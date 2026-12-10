// What is in Preview and in Live: Live's tabs, the one on the output, and the output's mode.
import { useCallback, useEffect, useState } from "react";
import {
  NO_LIVE_TABS,
  putLive,
  regroupLive,
  type LiveTabsState,
  type ScheduleItem,
} from "@presenter/core";
import type { OutputMode } from "../../shared/platform/platform.ts";
import type { Settings } from "../../shared/data/store.ts";

export interface Shown {
  item: ScheduleItem;
  index: number;
}

export function useLiveTabs({ settings }: { settings: Settings }) {
  const [preview, setPreview] = useState<Shown | null>(null);
  // Live's tabs (core/liveTabs.ts): what each kind shows, and which is on the output; `live` is that one's
  const [tabs, setTabs] = useState<LiveTabsState<Shown>>(NO_LIVE_TABS);
  const grouping = settings.liveTabs ?? "words";
  const live = tabs.active ? (tabs.shown[tabs.active] ?? null) : null;
  /** Something live, in its kind's tab, which goes on the output; null (Take off): nothing on the output. */
  const setLive = useCallback(
    (x: Shown | null) => {
      setResumed(false);
      setTabs((t) => putLive(t, x, grouping));
    },
    [grouping],
  );
  /** Live came back to a tab (Back, a tab picked or left on the output by another's closing): its video goes on where it was. */
  const [resumed, setResumed] = useState(false);
  // songs and verses put together or apart in Settings: the tabs as that has them
  useEffect(() => setTabs((t) => regroupLive(t, grouping)), [grouping]);
  const [mode, setMode] = useState<OutputMode>("normal");
  return {
    preview,
    setPreview,
    tabs,
    setTabs,
    grouping,
    live,
    setLive,
    resumed,
    setResumed,
    mode,
    setMode,
  };
}

export type LiveTabs = ReturnType<typeof useLiveTabs>;
