// The screens the output and stage display can go on: from Electron in the
// desktop app, from the Window Management API in Chrome and Edge (after the
// operator allows it), and unknown elsewhere (those windows then open on the
// operator's screen, to be dragged across).
import { placeWindow, realScreens, type ScreenInfo, type WindowKind } from "@presenter/core";
import { desktop } from "./platform.ts";
import { device } from "../data/store.ts";

export interface Screens {
  screens: ScreenInfo[];
  /** The screen the operator window is on. */
  operator?: ScreenInfo;
}

interface ScreenDetailed extends ScreenInfo {
  isPrimary: boolean;
}
interface ScreenDetails {
  screens: ScreenDetailed[];
  currentScreen: ScreenDetailed;
}

/** Whether this browser can place windows on other screens at all. */
export const canPlace = () => Boolean(desktop) || "getScreenDetails" in globalThis;

/** Whether there seems to be more than one screen (known without asking). */
export const severalScreens = () =>
  (screen as Screen & { isExtended?: boolean }).isExtended === true;

/**
 * The screens, or null when they can't be known. `ask`: the browser may ask
 * the operator for permission (only from a click).
 */
export async function getScreens(ask: boolean): Promise<Screens | null> {
  if (desktop) return desktop.screens.list();
  if (!canPlace()) return null;
  const state = await navigator.permissions
    .query({ name: "window-management" as PermissionName })
    .then(
      (p) => p.state,
      () => "prompt",
    );
  if (state === "denied" || (state === "prompt" && !ask)) return null;
  try {
    const d = await (
      globalThis as unknown as { getScreenDetails(): Promise<ScreenDetails> }
    ).getScreenDetails();
    const info = (s: ScreenDetailed): ScreenInfo => ({
      label: s.label,
      left: s.left,
      top: s.top,
      width: s.width,
      height: s.height,
      primary: s.isPrimary,
    });
    return { screens: realScreens(d.screens).map(info), operator: info(d.currentScreen) };
  } catch {
    return null;
  }
}

/** Where a window goes now, given this device's choices: a screen, or null for a window here. */
export function placementOf(kind: WindowKind, found: Screens | null): ScreenInfo | null {
  if (!found) return null;
  const d = device();
  return placeWindow(kind, found.screens, found.operator, {
    output: d.outputScreen,
    stage: d.stageScreen,
  });
}
