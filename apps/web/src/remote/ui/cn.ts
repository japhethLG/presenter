import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * shared/ui/cn.ts for the remote: tailwind-merge told about the remote's theme keys too
 * (remote/styles.css), so `min-h-tap` replaces `min-h-10` and `p-gutter` replaces `p-3`.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["xs", "sm", "md", "lg", "xl"],
      spacing: ["control", "head", "tap", "gutter", "top", "tabbar", "edge-r", "edge-b", "edge-l"],
      radius: ["sm", "md", "lg", "xl"],
    },
  },
});

/** Class names combined: falsy parts dropped, and a later Tailwind class winning over one it conflicts with. */
export function cn(...parts: ClassValue[]): string {
  return merge(clsx(parts));
}
