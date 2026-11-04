// Which screen the output and the stage display go on. Shared by the web
// version (the Window Management API) and the desktop app (Electron's screen
// module), so both decide alike. Plain, erasable TypeScript: the desktop app's
// main process imports this file as it is.

export interface ScreenInfo {
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  primary: boolean;
}

export type WindowKind = "output" | "stage";

/**
 * The screen the desktop app makes for PowerPoint's slideshow while it plays
 * one (apps/companion/native/capture-window --display): unseen, off a
 * corner of the real ones. Never a place for the output or the stage display.
 */
export const SLIDESHOW_SCREEN = "Presenter Slideshow";
export const realScreens = <S extends { label: string }>(screens: S[]) =>
  screens.filter((s) => s.label !== SLIDESHOW_SCREEN);

/**
 * A saved choice: absent for automatic, "window" for a window on the
 * operator's screen, or a screen's key. Screen ids change between sessions and
 * between the browser and the desktop app, so a screen is known by its name
 * and where it sits.
 */
export type ScreenChoice = string | undefined;

export const screenKey = (s: ScreenInfo) => `${s.label}|${s.left},${s.top},${s.width}x${s.height}`;

/** Finds a saved screen: the same name and place, else the same name (it moved), else none. */
function find(screens: ScreenInfo[], key: string): ScreenInfo | undefined {
  return (
    screens.find((s) => screenKey(s) === key) ?? screens.find((s) => s.label === key.split("|")[0])
  );
}

const same = (a: ScreenInfo, b: ScreenInfo) => screenKey(a) === screenKey(b);

/**
 * Where a window goes: a screen to fill, or null for a window on the
 * operator's screen.
 *
 * Automatic means: the output on the first screen that isn't the operator's
 * (left to right), and the stage display on the next one. With two screens the
 * stage display has none of its own, so it opens in a window. `operator` is
 * the screen the operator window is on; when it is unknown, the primary one.
 */
export function placeWindow(
  kind: WindowKind,
  screens: ScreenInfo[],
  operator: ScreenInfo | undefined,
  choices: { output?: ScreenChoice; stage?: ScreenChoice },
): ScreenInfo | null {
  const choice = choices[kind];
  if (choice === "window") return null;
  if (choice) {
    const chosen = find(screens, choice);
    if (chosen) return chosen;
  }
  const mine = operator ?? screens.find((s) => s.primary);
  const others = screens
    .filter((s) => !mine || !same(s, mine))
    .sort((a, b) => a.left - b.left || a.top - b.top);
  if (kind === "output") return others[0] ?? null;
  // the stage display avoids the output's screen
  const output = placeWindow("output", screens, operator, choices);
  return others.find((s) => !output || !same(s, output)) ?? null;
}

/** How a screen is named in a list: its own name, or its number and size. */
export const screenName = (s: ScreenInfo, i: number) =>
  `${s.label || `Screen ${i + 1}`} (${s.width}×${s.height})`;
