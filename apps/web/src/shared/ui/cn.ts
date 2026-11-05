import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The theme's own scales (app.css), and a page's additions to them (styles/<page>.css). */
export interface ThemeKeys {
  text?: string[];
  spacing?: string[];
  radius?: string[];
  shadow?: string[];
  "font-weight"?: string[];
}

const APP: Required<Pick<ThemeKeys, "text" | "spacing" | "radius" | "shadow">> = {
  text: ["xs", "sm", "md", "lg"],
  spacing: ["control", "head"],
  radius: ["sm", "md"],
  shadow: ["popover"],
};

/**
 * A `cn` for a theme: tailwind-merge told about its scales, or it would take `text-md` for a
 * colour and drop it next to `text-fg`. A page with theme keys of its own (the songs page, the
 * phone remote) makes its own with them.
 */
export function createCn(extra: ThemeKeys = {}) {
  const theme: ThemeKeys = { ...APP };
  for (const [key, values] of Object.entries(extra) as [keyof ThemeKeys, string[]][]) {
    theme[key] = [...new Set([...(theme[key] ?? []), ...values])];
  }
  const merge = extendTailwindMerge({ extend: { theme } });
  /** Class names combined: falsy parts dropped, and a later class winning over one it conflicts with. */
  return (...parts: ClassValue[]): string => merge(clsx(parts));
}

/** Class names combined, for the app's theme. */
export const cn = createCn();
