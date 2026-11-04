// Settings' class strings: the old `.settings-section`, `.field`, `.check`, `.row` and
// `.segmented` rules, with Settings' adjustments of them (docs/styling.md). The sections and the
// checkboxes' labels carry `data-slot`s, which tests find them by.
import { BG_CLEAR, cn } from "../../shared/ui/index.ts";

/**
 * A section of Settings (`.settings-section`): a column, with a line above it after another
 * one. Every input in it but a checkbox is as wide as it (also the logo picker's, MediaPicker's).
 */
export const SECTION = cn(
  "flex flex-col gap-2.5",
  "[[data-slot=settings-section]+&]:pt-4 [[data-slot=settings-section]+&]:border-t",
  "[[data-slot=settings-section]+&]:border-t-line",
  "[&_input:not([type=checkbox])]:w-full",
);

/** A section's title (`.settings-section h3`): its scope (SCOPE) beside it. */
export const H3 = "flex items-baseline gap-2 text-md font-semibold";

/** Who a setting is for, beside a section's title (`.settings-section h3 .scope`). */
export const SCOPE = "text-xs font-medium text-fg-subtle";

/** A labelled field (`<label>`, the old `.field`): its small label over the control. */
export const FIELD_LABEL = "flex flex-col gap-1 text-fg-muted text-xs font-medium";

/** A checkbox and its words (`<label>`, the old `.check`), at the start of a section's column. */
export const CHECK = "flex items-center gap-1.5 text-md text-fg cursor-pointer self-start";

/** Controls side by side (the old `.row`). */
export const ROW = "flex gap-2 items-center";

/** Warning words (the old `.warn-text`). */
export const WARN = "text-warn";

/** A choice of a few (the old `.segmented`, `role="radiogroup"`), at the start of a section's column. */
export const SEGMENTED =
  "flex p-0.5 gap-0.5 rounded-sm bg-field border border-line-strong self-start";

/**
 * One choice of a SEGMENTED (`.segmented button` and Settings' size of it), on a Button: no
 * border, clear until pointed at. The chosen one stays so under the pointer and pressed (its rule
 * outranked the button's hover and pressed ones).
 */
export const SEGMENT = cn(
  "h-6.5 py-0 px-2.5 border-0 border-none border-current text-fg-muted text-md",
  BG_CLEAR,
  "aria-checked:bg-surface-4 aria-checked:bg-position-[initial] aria-checked:text-fg",
  "aria-checked:enabled:hover:bg-surface-4 aria-checked:enabled:active:bg-surface-4",
);
