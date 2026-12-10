// Live's keyboard shortcuts (layout/Shortcuts.tsx lists them).
import { useEffect, useRef } from "react";
import { liveTabs, type LiveTab, type ScheduleItem } from "@presenter/core";
import type { OutputMode } from "../../shared/platform/platform.ts";
import type { Settings } from "../../shared/data/store.ts";
import type { Dialogs } from "./useDialogs.ts";
import type { LiveTabs } from "./useLiveTabs.ts";
import type { SetStatus } from "./useStatus.ts";

export function useShortcuts({
  passive,
  step,
  toggle,
  settings,
  mode,
  setStatus,
  preview,
  goLive,
  back,
  grouping,
  switchTab,
  setHelpOpen,
}: Pick<LiveTabs, "preview" | "grouping" | "mode"> &
  Pick<Dialogs, "setHelpOpen"> & {
    passive: boolean;
    step: (by: number) => void;
    toggle: (m: OutputMode) => void;
    settings: Settings;
    setStatus: SetStatus;
    goLive: (item: ScheduleItem, index: number) => void;
    back: () => void;
    switchTab: (tab: LiveTab) => void;
  }) {
  // The button last pressed with the mouse or a finger. It keeps the focus, but
  // Enter and Space should then drive Live, not press it again. (:focus-visible
  // can't tell: Chrome sets it on any key pressed while a button has the focus.)
  const clicked = useRef<Element | null>(null);
  useEffect(() => {
    const onPointer = (e: PointerEvent) =>
      (clicked.current = e.target instanceof Element ? e.target.closest("button") : null);
    addEventListener("pointerdown", onPointer, true);
    return () => removeEventListener("pointerdown", onPointer, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") clicked.current = null;
      const t = e.target;
      // they work while an editor is open too, except while typing in one of its fields
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLElement && t.isContentEditable) ||
        e.metaKey ||
        e.ctrlKey
      )
        return;
      const key = e.key.toLowerCase();
      // a menu's own keys (it handles them first), and Enter or Space on a button
      // reached with the keyboard (not one just clicked: clicking focuses it too)
      if (e.defaultPrevented || (t instanceof Element && t.closest('[role="menu"]'))) return;
      // the planner has no Live, and so no shortcuts; nor a window another presents for
      if (passive) return;
      if (
        (key === "enter" || key === " ") &&
        t instanceof HTMLButtonElement &&
        t !== clicked.current
      )
        return;
      if (["arrowright", "arrowdown", "pagedown", " "].includes(key)) step(1);
      else if (["arrowleft", "arrowup", "pageup"].includes(key)) step(-1);
      else if (key === "b") toggle("black");
      else if (key === "c") toggle("clear");
      else if (key === "l") {
        toggle("logo");
        if (!settings.logo && mode !== "logo")
          setStatus(
            "No logo chosen yet: the output shows black. Choose one in Settings, under Logo.",
            "error",
          );
      } else if (key === "enter" && preview) goLive(preview.item, preview.index);
      else if (key === "backspace") back();
      // 1, 2, 3 (4): Live's tabs, in their order
      else if (/^[1-9]$/.test(key) && liveTabs(grouping)[Number(key) - 1])
        switchTab(liveTabs(grouping)[Number(key) - 1]!);
      else if (e.key === "?") setHelpOpen((o) => !o);
      else return;
      e.preventDefault();
      // a button clicked a moment ago still has the focus, and Space would press it
      // again when the key comes up (cancelling the keydown doesn't stop that)
      if (t instanceof HTMLButtonElement) t.blur();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
}
