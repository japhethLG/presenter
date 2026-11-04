// The sync: changes from other devices, into the library, the settings, the History and the
// schedules.
import { useEffect, useRef } from "react";
import { doc, docs, settings as loadSettings } from "../../shared/data/store.ts";
import { onRemoteChange, startSync } from "../../shared/data/sync.ts";
import type { History } from "./useHistory.ts";
import type { Library } from "./useLibrary.ts";
import type { ScheduleState } from "./useSchedule.ts";
import type { useSettings } from "./useSettings.ts";
import type { SetStatus } from "./useStatus.ts";

export function useSync({
  reload,
  setSettings,
  setCollections,
  loadHistory,
  schedule,
  setSchedule,
  setSchedules,
  setStatus,
}: Pick<Library, "reload" | "setCollections"> &
  Pick<History, "loadHistory"> &
  Pick<ScheduleState, "schedule" | "setSchedule" | "setSchedules"> &
  Pick<ReturnType<typeof useSettings>, "setSettings"> & { setStatus: SetStatus }) {
  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;
  useEffect(() => {
    startSync();
    return onRemoteChange((stores) => {
      if (
        ["songs", "themes", "presentations", "bibles", "media"].some((s) => stores.has(s as never))
      )
        void reload();
      if (stores.has("settings")) setSettings(loadSettings());
      if (stores.has("collections")) setCollections(docs("collections"));
      if (stores.has("history")) loadHistory();
      if (stores.has("schedules")) {
        setSchedules(docs("schedules"));
        // the open schedule, changed on another device (or deleted there: kept here until it is closed)
        const fresh = doc("schedules", scheduleRef.current.id);
        if (fresh && fresh.updated !== scheduleRef.current.updated) {
          setSchedule(fresh);
          setStatus(`"${fresh.title}" was changed on another computer`);
        }
      }
    });
  }, [reload]);
}
