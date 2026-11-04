// The output and stage display windows (popups; Electron places them on their screens).
import { useEffect, useRef, useState } from "react";
import { desktop } from "../../shared/platform/platform.ts";
import { device } from "../../shared/data/store.ts";
import {
  canPlace,
  getScreens,
  placementOf,
  severalScreens,
} from "../../shared/platform/screens.ts";
import type { LiveTabs } from "./useLiveTabs.ts";
import type { SetStatus } from "./useStatus.ts";

export function useOutputWindows({
  passive,
  live,
  setStatus,
}: Pick<LiveTabs, "live"> & { passive: boolean; setStatus: SetStatus }) {
  const popups = useRef<Partial<Record<"output" | "stage", Window | null>>>({});
  const [openWindows, setOpenWindows] = useState({ output: false, stage: false });
  async function openWindow(kind: "output" | "stage") {
    if (passive) return;
    // one already open is brought forward, not reloaded (that would restart its video)
    const current = popups.current[kind];
    if (current && !current.closed) return current.focus();
    const choice = kind === "output" ? device().outputScreen : device().stageScreen;
    let w: Window | null;
    if (desktop) {
      // the desktop app places it (apps/desktop/main.js), told the choice in the address
      w = open(
        `${kind}.html${choice ? `?screen=${encodeURIComponent(choice)}` : ""}`,
        `presenter-${kind}`,
        "popup,width=960,height=540",
      );
    } else if (!canPlace() || (!severalScreens() && !choice)) {
      // nowhere else to put it, and no screen chosen: opened at once, while the click still
      // counts (Safari and Firefox block a pop-up opened after an await)
      w = open(`${kind}.html`, `presenter-${kind}`, "popup,width=960,height=540");
    } else {
      // the browser asks the operator once, and only when there is another screen to use
      const target = placementOf(kind, await getScreens(true));
      w = target
        ? open(
            `${kind}.html#fill`,
            `presenter-${kind}`,
            `popup,fullscreen,left=${target.left},top=${target.top},width=${target.width},height=${target.height}`,
          )
        : open(`${kind}.html`, `presenter-${kind}`, "popup,width=960,height=540");
    }
    if (!w)
      return setStatus(
        `The browser blocked the ${kind === "output" ? "output" : "stage display"} window. Press the button again, or allow pop-ups for this site.`,
        "error",
      );
    popups.current[kind] = w;
    setOpenWindows((o) => ({ ...o, [kind]: true }));
  }
  // closing the tab or the browser while something is live, or the output is open, asks first
  // (the browser's own "Leave site?"; the desktop app asks in main.js)
  const onAir = Boolean(live) || openWindows.output;
  useEffect(() => {
    if (!onAir) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    addEventListener("beforeunload", ask);
    return () => removeEventListener("beforeunload", ask);
  }, [onAir]);

  /** The Output and Stage buttons: an open window is closed (what is live stays live), else opened. */
  function toggleWindow(kind: "output" | "stage") {
    const current = popups.current[kind];
    if (!current || current.closed) return void openWindow(kind);
    current.close();
    setOpenWindows((o) => ({ ...o, [kind]: false }));
  }
  // a closed window is noticed within a second (there is no event for it)
  useEffect(() => {
    const timer = setInterval(() => {
      const now = {
        output: popups.current.output?.closed === false,
        stage: popups.current.stage?.closed === false,
      };
      setOpenWindows((w) => (w.output === now.output && w.stage === now.stage ? w : now));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return { popups, openWindows, openWindow, toggleWindow };
}
