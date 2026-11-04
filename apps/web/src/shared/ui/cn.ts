import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge, told about the theme's own scales (app.css): without them it would take
 * `text-md` for a colour and drop it next to `text-fg`.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["xs", "sm", "md", "lg"],
      spacing: ["control", "head"],
      radius: ["sm", "md"],
      shadow: ["popover"],
    },
  },
});

/** Class names combined: falsy parts dropped, and a later Tailwind class winning over one it conflicts with. */
export function cn(...parts: ClassValue[]): string {
  return merge(clsx(parts));
}
