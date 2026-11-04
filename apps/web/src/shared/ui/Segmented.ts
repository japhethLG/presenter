import { cva } from "class-variance-authority";
import { BG_CLEAR } from "./classes.ts";

/**
 * A choice of a few (`role="radiogroup"`): its choices in a well. Each choice is a `Button` with
 * `segmentVariants()` and `role="radio"` / `aria-checked`.
 */
export const SEGMENTED = "flex p-0.5 gap-0.5 rounded-sm bg-field border border-line-strong";

/**
 * One choice of a segmented control: no border, clear until pointed at, the chosen one raised.
 * The chosen one stays raised under the pointer and pressed: the old checked rule came after the
 * button's hover and pressed rules, at the same specificity.
 * `size`: `md` in Settings and dialogs, `sm` in the library's and History's toolbars.
 */
export const segmentVariants = cva(
  [
    "py-0 px-2.5 border-0 border-none border-current text-fg-muted",
    BG_CLEAR,
    "aria-checked:bg-surface-4 aria-checked:bg-position-[initial] aria-checked:text-fg",
    "aria-checked:enabled:hover:bg-surface-4 aria-checked:enabled:active:bg-surface-4",
  ],
  {
    variants: { size: { md: "h-6.5 text-md", sm: "h-5.5 text-sm" } },
    defaultVariants: { size: "md" },
  },
);
