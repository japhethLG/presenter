import type { Rect, TextBox, Theme, ThemeKind } from "./model.ts";
import { defaultTheme } from "./slides.ts";
import { BUILT_IN_TEMPLATES } from "./templates.ts";

// Helpers for the theme editor: new themes, copies, and the text box presets.

/** A new theme; a new slide template starts as a copy of Plain. */
export function newTheme(
  kind: ThemeKind,
  title = kind === "presentation" ? "New template" : "New theme",
): Theme {
  const base =
    kind === "presentation" ? structuredClone(BUILT_IN_TEMPLATES[0]!) : defaultTheme(kind);
  return { ...base, id: `theme-${crypto.randomUUID()}`, title, edited: true };
}

const BUILT_IN_IDS = new Set([
  "default-song",
  "default-scripture",
  ...BUILT_IN_TEMPLATES.map((t) => t.id),
]);

/** One of the themes or templates every library has. Editing it keeps the edit in the library under the same id; removing that brings the original back. */
export const isBuiltIn = (theme: Pick<Theme, "id">) => BUILT_IN_IDS.has(theme.id);

/** The themes of a kind to choose from: the built-in ones first, as edited in the library if they were, then the library's own. */
export function themesOf(kind: ThemeKind, themes: Theme[]): Theme[] {
  const builtIn = kind === "presentation" ? BUILT_IN_TEMPLATES : [defaultTheme(kind)];
  return [
    ...builtIn.map((b) => themes.find((t) => t.id === b.id) ?? b),
    ...themes.filter((t) => t.kind === kind && !isBuiltIn(t)),
  ];
}

export function copyTheme(theme: Theme): Theme {
  return {
    ...structuredClone(theme),
    id: `theme-${crypto.randomUUID()}`,
    title: `${theme.title} (copy)`,
    edited: true,
  };
}

/** Where the main text goes; the credit strip, when there is one, stays along the bottom. */
export const TEXT_PRESETS: Record<string, { title: string; rect: Rect }> = {
  full: { title: "Full screen", rect: { x: 0, y: 0, width: 1, height: 1 } },
  lower: { title: "Lower third", rect: { x: 0.05, y: 0.62, width: 0.9, height: 0.28 } },
  upper: { title: "Top", rect: { x: 0.05, y: 0.05, width: 0.9, height: 0.4 } },
  middle: { title: "Middle band", rect: { x: 0, y: 0.3, width: 1, height: 0.4 } },
};

/** Which preset a rectangle is, if any. */
export function presetOf(rect: Rect): string | undefined {
  const near = (a: number, b: number) => Math.abs(a - b) < 0.001;
  return Object.keys(TEXT_PRESETS).find((k) => {
    const r = TEXT_PRESETS[k]!.rect;
    return (
      near(r.x, rect.x) &&
      near(r.y, rect.y) &&
      near(r.width, rect.width) &&
      near(r.height, rect.height)
    );
  });
}

/** Keeps a rectangle on the slide: no negative sizes, nothing past the edges. */
export function clampRect(rect: Rect): Rect {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  const x = c(rect.x),
    y = c(rect.y);
  return {
    x,
    y,
    width: Math.max(0.05, Math.min(1 - x, rect.width)),
    height: Math.max(0.05, Math.min(1 - y, rect.height)),
  };
}

export const withBox = (theme: Theme, part: "text" | "caption", box: TextBox | null): Theme => ({
  ...theme,
  [part]: box,
  edited: true,
});
