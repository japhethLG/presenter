import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * shared/ui/cn.ts for the songs page: tailwind-merge told about this page's theme keys too
 * (songs/styles.css), so `text-meta` is a size, not a colour that would drop `text-fg`.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["xs", "sm", "md", "lg", "meta", "body"],
      "font-weight": ["title"],
      spacing: ["control", "head"],
    },
  },
});

/** Class names combined: falsy parts dropped, and a later Tailwind class winning over one it conflicts with. */
export function cn(...parts: ClassValue[]): string {
  return merge(clsx(parts));
}
